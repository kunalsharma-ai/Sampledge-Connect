import { randomBytes, randomInt } from 'node:crypto';
import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import {
  APPLICATION_STATUS,
  AnswerApplicationSchema,
  ApplicantQuerySchema,
  ApplicationMessageSchema,
  ApplicationNoteSchema,
  ApplicationTagsSchema,
  ApplySchema,
  InterviewInviteSchema,
  InterviewReplySchema,
  applyProblems,
  type ApplicantPage,
  type Application,
  type ApplicationStatus,
  type JobApplication,
  type MyJobs,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { JobApplicationDoc, JobDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { NetworkService } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { JobsService, isId, low, stateOf } from './jobs.service.js';

const DAY = 86_400_000;
const PAGE = 25;
/** Kept with the application, so the answer still makes sense when the job changes. */
type Sealed = Omit<Application, 'questions'> & {
  questions: { id: string; text: string; answer: string }[];
};
const newRef = () =>
  `SC-${Array.from({ length: 6 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('')}`;
const newId = () => randomBytes(8).toString('hex');

/**
 * Applications (docs/jobs.md → Applying): the answers are encrypted and read by two people only, who
 * wrote them and who posted the job. Notes and tags are for who posted the job alone.
 */
@Injectable()
export class JobApplicationsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger(JobApplicationsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly jobs: JobsService,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
  ) {}
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(
      () => void this.sweep().catch((e) => this.log.warn(`old applications: ${String(e)}`)),
      6 * 3_600_000,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── who applies ────────────────────────────────────────────────────────────

  async apply(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { net, s, j } = await this.jobs.visible(ctx, id);
    const req = parse(ApplySchema, input);
    if (!s.applications) throw forbidden('Applying is switched off');
    if (j.creatorId === ctx.userId) throw forbidden('This is your own job');
    if (stateOf(j) !== 'open') throw forbidden('This job is closed');
    if (!j.direct) throw forbidden('Write a comment under this job instead');
    const before = await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId });
    if (before && before.status !== 'withdrawn') return this.one(net, ctx.userId, before);
    // Only what this job asks is kept.
    const answers = Object.fromEntries(
      Object.entries(req.answers).filter(([k, v]) => k in j.ask && v),
    ) as Application['answers'];
    const problems = applyProblems(j, { answers, questions: req.questions });
    const wrong = Object.entries(problems);
    if (wrong.length)
      throw new AppError('VALIDATION_FAILED', 'Some answers are missing or wrong', {
        fieldErrors: Object.fromEntries(wrong.map(([k, v]) => [k, [v]])),
      });
    const today = await net.job_applications.countDocuments({
      applicantId: ctx.userId,
      createdAt: { $gt: new Date(Date.now() - DAY) },
    });
    if (today >= s.applicationsPerDay)
      throw new AppError('RATE_LIMITED', `You can apply ${s.applicationsPerDay} times a day`);
    const sealed: Sealed = {
      basics: req.basics,
      answers,
      questions: j.questions.flatMap((q) => {
        const v = req.questions[q.id];
        const answer = Array.isArray(v)
          ? v.join(', ')
          : q.kind === 'yesno' && v
            ? v === 'yes'
              ? 'Yes'
              : 'No'
            : (v ?? '');
        return answer ? [{ id: q.id, text: q.text, answer }] : [];
      }),
    };
    const now = new Date();
    await net.job_applications.updateOne(
      { jobId: id, applicantId: ctx.userId },
      {
        $set: {
          jobCreatorId: j.creatorId,
          ref: before?.ref ?? newRef(),
          sealed: encryptSecret(JSON.stringify(sealed)),
          note: '',
          status: 'new',
          steps: [{ status: 'new', at: now }],
          messages: [],
          interviews: [],
          notes: [],
          tags: [],
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    const a = (await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId }))!;
    if (j.notify)
      await this.jobs.tell(net, 'job_application', a._id, id, ctx.userId, j.creatorId, j.title);
    if (j.confirm)
      await this.jobs.tell(net, 'job_sent', a._id, id, j.creatorId, ctx.userId, j.title);
    return this.one(net, ctx.userId, a);
  }

  /** Taken back: the answers and the conversation are gone at once, for the other side too. */
  async withdraw(ctx: TenantContext, id: string): Promise<void> {
    const { net } = await this.jobs.open(ctx);
    const a = isId(id)
      ? await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId })
      : null;
    if (!a || a.status === 'withdrawn') return;
    const now = new Date();
    await net.job_applications.updateOne({ _id: a._id }, {
      $set: {
        status: 'withdrawn',
        sealed: null,
        note: '',
        messages: [],
        interviews: [],
        notes: [],
        updatedAt: now,
      },
      $push: { steps: { status: 'withdrawn', at: now } },
    } as never);
    // A CV from before 2026-12-30 goes with it, as members were told then.
    await net.job_files.deleteMany({ ownerId: ctx.userId, jobId: id });
  }

  async mine(ctx: TenantContext): Promise<MyJobs> {
    const { net } = await this.jobs.open(ctx);
    const [jobs, sent] = await Promise.all([
      net.jobs.find({ creatorId: ctx.userId }, { sort: { createdAt: -1 }, limit: 200 }).toArray(),
      net.job_applications
        .find({ applicantId: ctx.userId }, { sort: { updatedAt: -1 }, limit: 200 })
        .toArray(),
    ]);
    const [cards, counts, applied] = await Promise.all([
      this.jobs.cards(net, ctx.userId, jobs),
      net.job_applications
        .aggregate<{ _id: { j: string; s: ApplicationStatus }; n: number }>([
          { $match: { jobId: { $in: jobs.map((j) => j._id) } } },
          { $group: { _id: { j: '$jobId', s: '$status' }, n: { $sum: 1 } } },
        ])
        .toArray(),
      this.many(net, ctx.userId, sent),
    ]);
    const byId = new Map(jobs.map((j) => [j._id, j]));
    return {
      posted: cards.map((c) => {
        const of = counts.filter((x) => x._id.j === c.jobId);
        const j = byId.get(c.jobId)!;
        return {
          ...c,
          views: j.views,
          counts: Object.fromEntries(of.map((x) => [x._id.s, x.n])),
          waiting: of.find((x) => x._id.s === 'new')?.n ?? 0,
          reason: j.removedReason,
        };
      }),
      applied,
    };
  }

  // ─── who posted the job ─────────────────────────────────────────────────────

  async list(ctx: TenantContext, query: unknown): Promise<ApplicantPage> {
    const q = parse(ApplicantQuerySchema, query);
    const { net } = q.jobId ? await this.jobs.own(ctx, q.jobId) : await this.jobs.open(ctx);
    const hidden = [...(await this.network.hiddenFor(ctx.userId))];
    const where = {
      jobCreatorId: ctx.userId,
      ...(q.jobId ? { jobId: q.jobId } : {}),
      ...(hidden.length ? { applicantId: { $nin: hidden } } : {}),
    };
    const rows = await net.job_applications
      .find(where, { sort: { createdAt: -1 }, limit: 5000 })
      .toArray();
    const counts = Object.fromEntries(
      Object.keys(APPLICATION_STATUS).map((k) => [k, 0]),
    ) as ApplicantPage['counts'];
    for (const a of rows) counts[a.status]++;
    const tags = [...new Set(rows.flatMap((a) => a.tags))].sort();
    let left = rows.filter(
      (a) =>
        (!q.status.length || q.status.includes(a.status)) && (!q.tag || a.tags.includes(q.tag)),
    );
    // The answers are encrypted, so words are looked for here and not in the database.
    const said = new Map<string, Sealed | null>();
    if (q.q || q.sort === 'name') for (const a of left) said.set(a._id, this.unseal(a));
    if (q.q) {
      const words = low(q.q).split(/\s+/);
      left = left.filter((a) => {
        const v = said.get(a._id);
        const text = low(
          [
            a.ref,
            a.note,
            ...a.tags,
            ...Object.values(v?.basics ?? {}),
            ...Object.values(v?.answers ?? {}),
            ...(v?.questions ?? []).map((x) => x.answer),
          ].join(' '),
        );
        return words.every((w) => text.includes(w));
      });
    }
    if (q.sort === 'oldest') left.reverse();
    else if (q.sort === 'updated') left.sort((a, b) => +b.updatedAt - +a.updatedAt);
    else if (q.sort === 'name')
      left.sort((a, b) =>
        (said.get(a._id)?.basics.name ?? '').localeCompare(said.get(b._id)?.basics.name ?? ''),
      );
    return {
      items: await this.many(net, ctx.userId, left.slice((q.page - 1) * PAGE, q.page * PAGE)),
      total: left.length,
      pages: Math.max(1, Math.ceil(left.length / PAGE)),
      counts,
      tags,
    };
  }

  /** Opened by who posted the job: whoever applied sees that it was looked at, never before. */
  async get(ctx: TenantContext, id: string): Promise<JobApplication> {
    const { net, a, poster } = await this.application(ctx, id);
    if (poster && a.status === 'new') await this.step(net, a, 'viewed');
    return this.one(net, ctx.userId, a);
  }
  private async step(net: ScopedDb, a: JobApplicationDoc, status: ApplicationStatus) {
    const at = new Date();
    await net.job_applications.updateOne({ _id: a._id, status: a.status }, {
      $set: { status, updatedAt: at },
      $push: { steps: { $each: [{ status, at }], $slice: -40 } },
    } as never);
    a.status = status;
    a.updatedAt = at;
    a.steps = [...a.steps, { status, at }];
  }

  async answer(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { status } = parse(AnswerApplicationSchema, input);
    const { net, a, poster } = await this.application(ctx, id);
    if (!poster) throw notFound('Application');
    await this.set(net, ctx.userId, a, status);
    return this.one(net, ctx.userId, a);
  }
  /** The same answer for several at once; what is not theirs or was taken back is left out. */
  async answerMany(ctx: TenantContext, input: unknown): Promise<{ changed: number }> {
    const { status, ids } = parse(AnswerApplicationSchema, input);
    const { net } = await this.jobs.open(ctx);
    const rows = await net.job_applications
      .find({
        _id: { $in: (ids ?? []).filter(isId) },
        jobCreatorId: ctx.userId,
        status: { $nin: ['withdrawn', status] },
      })
      .toArray();
    for (const a of rows) await this.set(net, ctx.userId, a, status);
    return { changed: rows.length };
  }
  private async set(
    net: ScopedDb,
    meId: string,
    a: JobApplicationDoc,
    status: ApplicationStatus,
  ): Promise<void> {
    if (a.status === 'withdrawn') throw forbidden('This application was taken back');
    if (a.status === status) return;
    await this.step(net, a, status);
    await this.tellOther(net, 'job_answer', a, meId);
  }
  private async tellOther(
    net: ScopedDb,
    kind: 'job_answer' | 'job_application' | 'job_interview',
    a: JobApplicationDoc,
    meId: string,
  ) {
    const title = (await net.jobs.findOne({ _id: a.jobId }))?.title ?? '';
    const to = a.jobCreatorId === meId ? a.applicantId : a.jobCreatorId;
    await this.jobs.tell(net, kind, a._id, a.jobId, meId, to, title);
  }

  async addNote(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { text } = parse(ApplicationNoteSchema, input);
    const { net, a } = await this.asPoster(ctx, id);
    if (a.notes.length >= 100) throw forbidden('There are enough notes here');
    a.notes.push({ noteId: newId(), text, at: new Date() });
    await net.job_applications.updateOne({ _id: id }, { $set: { notes: a.notes } });
    return this.one(net, ctx.userId, a);
  }
  async dropNote(ctx: TenantContext, id: string, noteId: string): Promise<JobApplication> {
    const { net, a } = await this.asPoster(ctx, id);
    a.notes = a.notes.filter((n) => n.noteId !== noteId);
    await net.job_applications.updateOne({ _id: id }, { $set: { notes: a.notes } });
    return this.one(net, ctx.userId, a);
  }
  async setTags(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { tags } = parse(ApplicationTagsSchema, input);
    const { net, a } = await this.asPoster(ctx, id);
    a.tags = [...new Set(tags)];
    await net.job_applications.updateOne({ _id: id }, { $set: { tags: a.tags } });
    return this.one(net, ctx.userId, a);
  }
  private async asPoster(ctx: TenantContext, id: string) {
    const x = await this.application(ctx, id);
    if (!x.poster) throw notFound('Application');
    return x;
  }

  // ─── interviews ─────────────────────────────────────────────────────────────

  async invite(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const v = parse(InterviewInviteSchema, input);
    const { net, a } = await this.asPoster(ctx, id);
    if (a.status === 'withdrawn') throw forbidden('This application was taken back');
    const at = new Date(v.at);
    if (at.getTime() < Date.now()) throw new AppError('VALIDATION_FAILED', 'This time is over');
    if (at.getTime() > Date.now() + 366 * DAY)
      throw new AppError('VALIDATION_FAILED', 'Choose a time in the next year');
    if (a.interviews.length >= 20) throw forbidden('There were enough interviews here');
    // A new time takes the place of the one that is still open.
    for (const x of a.interviews)
      if (x.state !== 'declined' && +x.at > Date.now()) x.state = 'cancelled';
    a.interviews.push({ interviewId: newId(), ...v, at, state: 'asked', reply: '' });
    await net.job_applications.updateOne({ _id: id }, { $set: { interviews: a.interviews } });
    if (a.status !== 'interview') await this.step(net, a, 'interview');
    await this.tellOther(net, 'job_interview', a, ctx.userId);
    return this.one(net, ctx.userId, a);
  }
  async replyInvite(
    ctx: TenantContext,
    id: string,
    interviewId: string,
    input: unknown,
  ): Promise<JobApplication> {
    const v = parse(InterviewReplySchema, input);
    const { net, a, poster } = await this.application(ctx, id);
    const x = a.interviews.find((i) => i.interviewId === interviewId);
    if (poster || !x || x.state === 'cancelled') throw notFound('Interview');
    if (+x.at < Date.now()) throw forbidden('This time is over');
    x.state = v.reply;
    x.reply = v.note;
    await this.keepInterviews(net, a);
    await this.tellOther(net, 'job_interview', a, ctx.userId);
    return this.one(net, ctx.userId, a);
  }
  async cancelInvite(ctx: TenantContext, id: string, interviewId: string): Promise<JobApplication> {
    const { net, a } = await this.asPoster(ctx, id);
    const x = a.interviews.find((i) => i.interviewId === interviewId);
    if (!x) throw notFound('Interview');
    if (x.state !== 'cancelled') {
      x.state = 'cancelled';
      await this.keepInterviews(net, a);
      await this.tellOther(net, 'job_interview', a, ctx.userId);
    }
    return this.one(net, ctx.userId, a);
  }
  private async keepInterviews(net: ScopedDb, a: JobApplicationDoc) {
    a.updatedAt = new Date();
    await net.job_applications.updateOne(
      { _id: a._id },
      { $set: { interviews: a.interviews, updatedAt: a.updatedAt } },
    );
  }

  /** Words about this application only; it opens no chat between the two. */
  async write(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { text } = parse(ApplicationMessageSchema, input);
    const { net, a, poster } = await this.application(ctx, id);
    if (a.status === 'withdrawn') throw forbidden('This application was taken back');
    await this.rateLimit.consume('support_message', `job:${ctx.userId}`);
    // Who applied answers; the first word belongs to who posted the job.
    if (!poster && !a.messages.some((m) => m.from === 'poster'))
      throw forbidden('You can write here after they answered');
    if (a.messages.length >= 200) throw forbidden('This conversation is full');
    if (poster && a.status === 'new') await this.step(net, a, 'viewed');
    const m = { from: poster ? ('poster' as const) : ('applicant' as const), text, at: new Date() };
    await net.job_applications.updateOne({ _id: id }, {
      $push: { messages: m },
      $set: { updatedAt: m.at },
    } as never);
    a.messages.push(m);
    await this.tellOther(net, poster ? 'job_answer' : 'job_application', a, ctx.userId);
    return this.one(net, ctx.userId, a);
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  /** An application is for two people: who sent it and who posted the job. */
  private async application(ctx: TenantContext, id: string) {
    const { net } = await this.jobs.open(ctx);
    const a = isId(id)
      ? await net.job_applications.findOne({
          _id: id,
          $or: [{ applicantId: ctx.userId }, { jobCreatorId: ctx.userId }],
        })
      : null;
    if (!a) throw notFound('Application');
    const poster = a.jobCreatorId === ctx.userId;
    const other = poster ? a.applicantId : a.jobCreatorId;
    if ((await this.network.hiddenFor(ctx.userId)).has(other)) throw notFound('Application');
    return { net, a, poster };
  }
  private unseal(a: JobApplicationDoc): Sealed | null {
    if (!a.sealed) return null;
    try {
      return JSON.parse(decryptSecret(a.sealed)) as Sealed;
    } catch (e) {
      this.log.error(`application ${a._id} can't be read: ${String(e)}`);
      return null;
    }
  }
  private async one(net: ScopedDb, meId: string, a: JobApplicationDoc): Promise<JobApplication> {
    const [x] = await this.many(net, meId, [a]);
    if (!x) throw notFound('Application');
    return x;
  }
  private async many(
    net: ScopedDb,
    meId: string,
    rows: JobApplicationDoc[],
  ): Promise<JobApplication[]> {
    if (!rows.length) return [];
    const isPoster = (a: JobApplicationDoc) => a.jobCreatorId === meId;
    const [people, jobs] = await Promise.all([
      this.jobs.people(
        net,
        meId,
        rows.map((a) => (isPoster(a) ? a.applicantId : a.jobCreatorId)),
      ),
      net.jobs.find({ _id: { $in: rows.map((a) => a.jobId) } }).toArray(),
    ]);
    const cards = new Map(
      (await this.jobs.cards(net, meId, jobs)).map((c) => [c.jobId, c] as const),
    );
    const byId = new Map<string, JobDoc>(jobs.map((j) => [j._id, j]));
    return rows.flatMap((a): JobApplication[] => {
      const poster = isPoster(a);
      const person = people.get(poster ? a.applicantId : a.jobCreatorId);
      const j = byId.get(a.jobId);
      const c = cards.get(a.jobId);
      if (!person || !j || !c) return [];
      const said = this.unseal(a);
      return [
        {
          applicationId: a._id,
          ref: a.ref,
          job: {
            jobId: j._id,
            title: j.title,
            company: c.company,
            brand: c.brand,
            status: c.status,
            category: j.category,
          },
          person,
          basics: said?.basics ?? null,
          answers: said?.answers ?? {},
          questions: said?.questions ?? [],
          note: a.note,
          status: a.status,
          steps: a.steps.map((x) => ({ status: x.status, at: x.at.toISOString() })),
          at: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
          interviews: a.interviews.map((x) => ({ ...x, at: x.at.toISOString() })),
          messages: a.messages.map((m) => ({ ...m, at: m.at.toISOString() })),
          poster,
          notes: poster ? a.notes.map((n) => ({ ...n, at: n.at.toISOString() })) : null,
          tags: poster ? a.tags : null,
        },
      ];
    });
  }

  /** Applications go when MADP set a time for it and their job ended that long ago. */
  async sweep(): Promise<number> {
    const { keepDays } = await this.jobs.settings();
    if (!keepDays) return 0;
    const net = await this.network.net();
    const until = new Date(Date.now() - keepDays * DAY);
    const over = await net.jobs
      .find(
        { $or: [{ closedAt: { $lt: until } }, { closesAt: { $lt: until } }] },
        { projection: { _id: 1 }, limit: 5000 },
      )
      .toArray();
    if (!over.length) return 0;
    const r = await net.job_applications.deleteMany({
      jobId: { $in: over.map((j) => j._id) },
      updatedAt: { $lt: until },
    });
    return r.deletedCount;
  }
}
