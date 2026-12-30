import { Injectable, Logger } from '@nestjs/common';
import type { Filter, Sort } from 'mongodb';
import type { z } from 'zod';
import {
  AnswerApplicationSchema,
  ApplicationMessageSchema,
  ApplySchema,
  DEFAULT_JOB_SETTINGS,
  JOB_DOCUMENTS_MAX,
  JOB_MAX_DAYS,
  JOB_TYPES,
  JobAdminQuerySchema,
  JobCommentSchema,
  JobOptionsQuerySchema,
  JobQuerySchema,
  JobRemovalSchema,
  JobSettingsSchema,
  SaveJobSchema,
  UpdateJobSettingsSchema,
  WORK_MODES,
  countryByCode,
  jobFileType,
  readSearch,
  singular,
  withoutContact,
  type ApplicationStatus,
  type Job,
  type JobAdminPage,
  type JobApplication,
  type JobCard,
  type JobComment,
  type JobComments,
  type JobFile,
  type JobPage,
  type JobSettings,
  type JobSetup,
  type JobState,
  type JobType,
  type MyJobs,
  type NetworkPerson,
  type NotificationKind,
  type PeopleOption,
} from '@sampledge/contracts';
import { TextGuard } from '../safety/text-guard.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  JobApplicationDoc,
  JobCommentDoc,
  JobDoc,
  JobFileDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { STRANGER, plainWords } from '../network/discovery-index.js';
import { NetworkSettingsService } from '../network/network-settings.service.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RateLimitService } from '../redis/redis.module.js';

const DAY = 86_400_000;
const SETTINGS_TTL_MS = 10_000;
const COMMENTS_PAGE = 30;
/** So many people at most hear of one job. */
const ALERT_MOST = 300;
const ID = /^[a-f0-9]{24}$/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The end of a day everywhere on earth, so nobody is cut off early. */
const endOf = (day: string) => new Date(Date.parse(`${day}T23:59:59.999Z`) + 12 * 3_600_000);
const stateOf = (j: JobDoc, now = new Date()): JobState =>
  j.removedAt ? 'removed' : j.closedAt ? 'closed' : j.closesAt <= now ? 'expired' : 'open';
const OPEN = () => ({ removedAt: null, closedAt: null, closesAt: { $gt: new Date() } });
const low = (v: string) => v.trim().toLowerCase();

/** What a badge says somebody looks for, and the kinds of job that fit it. */
const LOOKS_FOR: Record<string, JobType[]> = {
  open_to_work: ['full_time', 'part_time', 'contract', 'temporary'],
  full_time: ['full_time'],
  part_time: ['part_time', 'temporary'],
  freelance: ['freelance', 'contract'],
  internship: ['internship'],
};

/**
 * Jobs (docs/jobs.md): post one, look through them, apply with a CV, comment. Everything is checked
 * here, for SampConnect's own app and for the panels alike; MADP holds the switches.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger(JobsService.name);
  private cached: { at: number; value: JobSettings } | null = null;

  constructor(
    private readonly network: NetworkService,
    private readonly console: NetworkSettingsService,
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly guard: TextGuard,
  ) {}

  // ─── what MADP decides ──────────────────────────────────────────────────────

  async settings(): Promise<JobSettings> {
    if (this.cached && Date.now() - this.cached.at < SETTINGS_TTL_MS) return this.cached.value;
    const net = await this.network.net();
    const doc = await net.job_settings.findOne({});
    const value = JobSettingsSchema.parse({ ...DEFAULT_JOB_SETTINGS, ...(doc?.settings ?? {}) });
    this.cached = { at: Date.now(), value };
    return value;
  }
  async saveSettings(body: unknown, by: string): Promise<JobSettings> {
    const patch = parse(UpdateJobSettingsSchema, body);
    const net = await this.network.net();
    const settings = { ...(await this.settings()), ...patch };
    await net.job_settings.updateOne({}, { $set: { settings } }, { upsert: true });
    this.cached = null;
    await this.record('jobs.settings_updated', 'settings', { by, ...patch });
    return this.settings();
  }
  private async record(action: string, id: string, metadata: Record<string, unknown>) {
    const { tenantId } = await this.network.ids();
    await this.audit.record({
      tenantId,
      actorId: null,
      action,
      target: { type: 'job', id },
      metadata,
    });
  }

  /** The section is on for this person; the panels' own switch is checked at the door. */
  private async open(ctx: TenantContext): Promise<{ net: ScopedDb; s: JobSettings }> {
    const [net, s] = await Promise.all([
      this.network.assertNetwork(ctx),
      this.settings(),
      this.console.assertPart(ctx.userId, 'discovery'),
    ]);
    if (!s.enabled) throw forbidden('Jobs are switched off');
    return { net, s };
  }

  async setup(ctx: TenantContext): Promise<JobSetup> {
    await this.network.assertNetwork(ctx);
    const s = await this.settings();
    const on = await this.console.assertPart(ctx.userId, 'discovery').then(
      () => true,
      () => false,
    );
    const { posting, applications, cv, documents, comments, maxFileMb } = s;
    return {
      enabled: s.enabled && on,
      posting,
      applications,
      cv,
      documents,
      comments,
      maxFileMb,
    };
  }

  // ─── finding ────────────────────────────────────────────────────────────────

  async list(ctx: TenantContext, query: unknown): Promise<JobPage> {
    const q = parse(JobQuerySchema, query);
    const { net } = await this.open(ctx);
    await this.rateLimit.consume('network_typeahead', ctx.userId);
    const hidden = await this.network.hiddenFor(ctx.userId);
    const words = this.wordsOf(q.q);
    const base: Filter<JobDoc>[] = [
      OPEN(),
      ...(hidden.size ? [{ creatorId: { $nin: [...hidden] } }] : []),
      ...(q.by ? [{ creatorId: q.by }] : []),
      ...words,
      ...(q.countries.length ? [{ country: { $in: q.countries } }] : []),
      ...(q.states.length ? [{ stateKey: { $in: q.states.map(low) } }] : []),
      ...(q.cities.length ? [{ cityKey: { $in: q.cities.map(low) } }] : []),
      ...(q.types.length ? [{ type: { $in: q.types } }] : []),
      ...(q.modes.length ? [{ mode: { $in: q.modes } }] : []),
      ...(q.experience.length ? [{ experience: { $in: [...q.experience, 'any' as const] } }] : []),
      ...(q.days ? [{ createdAt: { $gt: new Date(Date.now() - q.days * DAY) } }] : []),
      ...(q.paid ? [{ salary: { $ne: null } }] : []),
    ];
    const sort: Sort = q.sort === 'deadline' ? { closesAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };
    const at = q.cursor ? Number(/^(\d{1,5})$/.exec(q.cursor)?.[1] ?? NaN) : 0;
    if (Number.isNaN(at))
      throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
    const where = { $and: base } as Filter<JobDoc>;
    const [rows, total] = await Promise.all([
      net.jobs.find(where, { sort, skip: at, limit: q.limit + 1 }).toArray(),
      at ? null : net.jobs.countDocuments(where),
    ]);
    let page = rows.slice(0, q.limit);
    // On the first page a job whose title says it stands before one that only mentions it.
    if (q.sort === 'best' && !at && q.q) {
      const said = plainWords(q.q).map(singular);
      const score = (j: JobDoc) =>
        said.filter((w) => plainWords(j.title).some((x) => x.startsWith(w))).length;
      page = page
        .map((j, i) => ({ j, i, s: score(j) }))
        .sort((a, b) => b.s - a.s || a.i - b.i)
        .map((x) => x.j);
    }
    return {
      items: await this.cards(net, ctx.userId, page),
      total,
      next: rows.length > q.limit ? String(at + q.limit) : null,
    };
  }

  /** "remote designer jobs in india": every part has to be found in the job. */
  private wordsOf(text: string): Filter<JobDoc>[] {
    return readSearch(text).terms.flatMap((t): Filter<JobDoc>[] => {
      // Every job is somebody hiring.
      if (t.status === 'hiring' || t.status === 'open_to_work') return [];
      const words = t.words
        .flatMap(plainWords)
        .map(singular)
        .map((w): Filter<JobDoc> => ({ words: new RegExp(`^${escapeRe(w)}`) }));
      if (!words.length) return t.country ? [{ country: t.country }] : [];
      return [t.country ? { $or: [{ country: t.country }, { $and: words }] } : { $and: words }];
    });
  }

  async options(ctx: TenantContext, query: unknown): Promise<PeopleOption[]> {
    const q = parse(JobOptionsQuerySchema, query);
    const { net } = await this.open(ctx);
    if (q.field !== 'countries' && !q.countries.length) return [];
    const [key, label] = (
      {
        countries: ['country', 'country'],
        states: ['stateKey', 'state'],
        cities: ['cityKey', 'city'],
      } as const
    )[q.field];
    const rows = await net.jobs
      .aggregate<{ _id: string; label: string; n: number }>([
        {
          $match: {
            ...OPEN(),
            ...(q.countries.length ? { country: { $in: q.countries } } : {}),
            ...(q.field === 'cities' && q.states.length
              ? { stateKey: { $in: q.states.map(low) } }
              : {}),
          },
        },
        { $group: { _id: `$${key}`, label: { $first: `$${label}` }, n: { $sum: 1 } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: 300 },
      ])
      .toArray();
    return rows
      .filter((r) => r._id)
      .map((r) => ({
        value: r._id,
        label: q.field === 'countries' ? (countryByCode(r._id)?.name ?? r._id) : r.label,
        count: r.n,
      }));
  }

  /** How many jobs these people have open right now ("View jobs" on their card). */
  async openOf(userIds: string[]): Promise<Map<string, number>> {
    if (!userIds.length || !(await this.settings()).enabled) return new Map();
    const net = await this.network.net();
    const rows = await net.jobs
      .aggregate<{ _id: string; n: number }>([
        { $match: { creatorId: { $in: userIds }, ...OPEN() } },
        { $group: { _id: '$creatorId', n: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.n]));
  }

  /** The job as this person may see it: open, or their own, or one they applied to. */
  private async visible(ctx: TenantContext, id: string) {
    const { net, s } = await this.open(ctx);
    const j = ID.test(id) ? await net.jobs.findOne({ _id: id }) : null;
    if (!j) throw notFound('Job');
    if (j.creatorId === ctx.userId) return { net, s, j };
    if (j.removedAt || (await this.network.hiddenFor(ctx.userId)).has(j.creatorId))
      throw notFound('Job');
    if (stateOf(j) !== 'open') {
      const mine = await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId });
      if (!mine) throw notFound('Job');
    }
    const by = await net.network_profiles.findOne({ userId: j.creatorId });
    if (!by || by.suspendedAt) throw notFound('Job');
    return { net, s, j };
  }
  private async own(ctx: TenantContext, id: string) {
    const x = await this.visible(ctx, id);
    if (x.j.creatorId !== ctx.userId) throw notFound('Job');
    return x;
  }

  async get(ctx: TenantContext, id: string): Promise<Job> {
    const { net, s, j } = await this.visible(ctx, id);
    const [card] = await this.cards(net, ctx.userId, [j]);
    if (!card) throw notFound('Job');
    const mine = card.mine;
    return {
      ...card,
      description: j.description,
      documents: j.documents,
      commentsOn: s.comments && j.commentsOn,
      canApply:
        s.applications &&
        !mine &&
        card.status === 'open' &&
        (card.applied === null || card.applied === 'withdrawn'),
      applications: mine
        ? await net.job_applications.countDocuments({ jobId: id, status: { $ne: 'withdrawn' } })
        : null,
    };
  }

  private async people(net: ScopedDb, meId: string, ids: string[]) {
    const [rows, links] = await Promise.all([
      net.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray(),
      net.network_connections.find({ userId: meId, otherUserId: { $in: ids } }).toArray(),
    ]);
    const near = new Set(links.map((l) => l.otherUserId));
    const map = new Map<string, NetworkPerson>();
    for (const p of rows)
      if (!p.suspendedAt || p.userId === meId)
        map.set(
          p.userId,
          toPerson(
            p,
            { ...STRANGER, self: p.userId === meId, connection: near.has(p.userId) },
            meId,
          ),
        );
    return map;
  }

  private async cards(net: ScopedDb, meId: string, jobs: JobDoc[]): Promise<JobCard[]> {
    if (!jobs.length) return [];
    const [people, mine] = await Promise.all([
      this.people(
        net,
        meId,
        jobs.map((j) => j.creatorId),
      ),
      net.job_applications
        .find(
          { applicantId: meId, jobId: { $in: jobs.map((j) => j._id) } },
          { projection: { jobId: 1, status: 1 } },
        )
        .toArray(),
    ]);
    const status = new Map(mine.map((a) => [a.jobId, a.status]));
    return jobs.flatMap((j): JobCard[] => {
      const by = people.get(j.creatorId);
      if (!by) return [];
      return [
        {
          jobId: j._id,
          title: j.title,
          company: j.company,
          type: j.type,
          mode: j.mode,
          country: j.country,
          state: j.state,
          city: j.city,
          experience: j.experience,
          openings: j.openings,
          skills: j.skills,
          salary: j.salary,
          deadline: j.deadline,
          postedAt: j.createdAt.toISOString(),
          by,
          status: stateOf(j),
          mine: j.creatorId === meId,
          applied: status.get(j._id) ?? null,
          comments: j.commentCount,
        },
      ];
    });
  }

  // ─── posting ────────────────────────────────────────────────────────────────

  private fields(input: unknown) {
    const { clientActionId, comments, ...v } = parse(SaveJobSchema, input);
    const ends = endOf(v.deadline);
    const today = new Date().toISOString().slice(0, 10);
    const wrong = (message: string) =>
      new AppError('VALIDATION_FAILED', message, {
        fieldErrors: { deadline: [message] },
      });
    if (Number.isNaN(ends.getTime())) throw wrong('Choose a day');
    if (v.deadline < today) throw wrong('This day is over');
    if (ends.getTime() > Date.now() + (JOB_MAX_DAYS + 2) * DAY)
      throw wrong(`A job can be open for ${JOB_MAX_DAYS} days at most`);
    const country = countryByCode(v.country)?.name ?? '';
    const words = [
      v.title,
      v.company,
      ...v.skills,
      v.state,
      v.city,
      country,
      JOB_TYPES[v.type],
      WORK_MODES[v.mode],
      v.experience === 'fresher' ? 'fresher entry level' : '',
    ].flatMap(plainWords);
    return {
      clientActionId,
      doc: {
        ...v,
        commentsOn: comments,
        stateKey: low(v.state),
        cityKey: low(v.city),
        closesAt: ends,
        words: [...new Set(words)].slice(0, 80),
      },
    };
  }

  /** The other lines of the form; title and description are read before the request gets here. */
  private assertSendable(
    ctx: TenantContext,
    j: { company: string; skills: string[]; state: string; city: string },
  ) {
    return this.guard.check(ctx, {
      surface: 'other',
      texts: [j.company, ...j.skills, j.state, j.city],
    });
  }

  async post(ctx: TenantContext, input: unknown): Promise<Job> {
    const { net, s } = await this.open(ctx);
    if (!s.posting) throw forbidden('Posting jobs is switched off');
    const { clientActionId, doc } = this.fields(input);
    await this.assertSendable(ctx, doc);
    const me = await this.network.requireProfile(ctx.userId);
    const make = async () => {
      const today = await net.jobs.countDocuments({
        creatorId: ctx.userId,
        createdAt: { $gt: new Date(Date.now() - DAY) },
      });
      if (today >= s.postsPerDay)
        throw new AppError('RATE_LIMITED', `You can post ${s.postsPerDay} jobs a day`);
      const now = new Date();
      const j = await net.jobs.insertOne({
        ...doc,
        creatorId: ctx.userId,
        documents: [],
        commentCount: 0,
        createdAt: now,
        updatedAt: now,
        closedAt: null,
        removedAt: null,
        removedReason: null,
        alertedAt: null,
      });
      void this.alert(net, j, me, s).catch((e) => this.log.warn(`job alerts: ${String(e)}`));
      return j._id;
    };
    const id = clientActionId ? await this.network.once(ctx, clientActionId, make) : await make();
    return this.get(ctx, id);
  }

  async edit(ctx: TenantContext, id: string, input: unknown): Promise<Job> {
    const { net, j } = await this.own(ctx, id);
    if (j.removedAt) throw forbidden('This job was taken down');
    const { doc } = this.fields(input);
    await this.assertSendable(ctx, doc);
    await net.jobs.updateOne({ _id: id }, { $set: { ...doc, updatedAt: new Date() } });
    return this.get(ctx, id);
  }

  /** Closed: nobody finds it or applies any more; who applied keeps seeing it. */
  async setOpen(ctx: TenantContext, id: string, open: boolean): Promise<Job> {
    const { net, j } = await this.own(ctx, id);
    if (j.removedAt) throw forbidden('This job was taken down');
    if (open && j.closesAt <= new Date())
      throw new AppError('VALIDATION_FAILED', 'Choose a later last day first');
    await net.jobs.updateOne({ _id: id }, { $set: { closedAt: open ? null : new Date() } });
    return this.get(ctx, id);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { net } = await this.own(ctx, id);
    await this.erase(net, id);
  }
  private async erase(net: ScopedDb, jobId: string) {
    await Promise.all([
      net.job_files.deleteMany({ jobId }),
      net.job_applications.deleteMany({ jobId }),
      net.job_comments.deleteMany({ jobId }),
    ]);
    await net.jobs.deleteMany({ _id: jobId });
  }

  // ─── files ──────────────────────────────────────────────────────────────────

  private async store(
    net: ScopedDb,
    s: JobSettings,
    rawName: unknown,
    bytes: Buffer,
    of: Pick<JobFileDoc, 'ownerId' | 'jobId' | 'kind'>,
  ): Promise<JobFile> {
    await this.rateLimit.consume('support_file', of.ownerId);
    if (!bytes.length || bytes.length > s.maxFileMb * 1024 * 1024)
      throw new AppError('VALIDATION_FAILED', `Files can be up to ${s.maxFileMb} MB`);
    const name =
      String(rawName ?? '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g, '_')
        .trim()
        .slice(-120) || 'file';
    const cv = of.kind === 'cv';
    const mimeType = jobFileType(bytes, name, cv);
    if (!mimeType)
      throw new AppError(
        'VALIDATION_FAILED',
        cv ? 'Use a PDF or Word (.docx) file' : 'Use a PDF, JPG or PNG file',
      );
    // A paper that wants to run something is no paper.
    const inside = bytes.toString('latin1');
    if (
      mimeType === 'application/pdf'
        ? /\/(?:JavaScript|Launch)\b/.test(inside)
        : mimeType.includes('word') && (/vbaProject/i.test(inside) || !inside.includes('word/'))
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'This file has a program in it. Save it as a plain PDF.',
      );
    const d = await net.job_files.insertOne({
      ...of,
      name,
      mimeType,
      size: bytes.length,
      bytes,
      createdAt: new Date(),
    });
    return { fileId: d._id, name, size: bytes.length, mimeType };
  }

  /** Only who made the job adds documents to it. */
  async addDocument(ctx: TenantContext, id: string, name: unknown, bytes: Buffer): Promise<Job> {
    const { net, s, j } = await this.own(ctx, id);
    if (!s.documents) throw forbidden('Documents are switched off');
    if (j.documents.length >= JOB_DOCUMENTS_MAX)
      throw new AppError('VALIDATION_FAILED', `A job has ${JOB_DOCUMENTS_MAX} documents at most`);
    const file = await this.store(net, s, name, bytes, {
      ownerId: ctx.userId,
      jobId: id,
      kind: 'document',
    });
    await net.jobs.updateOne({ _id: id }, { $push: { documents: file } } as never);
    return this.get(ctx, id);
  }
  async dropDocument(ctx: TenantContext, id: string, fileId: string): Promise<Job> {
    const { net } = await this.own(ctx, id);
    await net.job_files.deleteMany({ _id: fileId, jobId: id, kind: 'document' });
    await net.jobs.updateOne({ _id: id }, { $pull: { documents: { fileId } } } as never);
    return this.get(ctx, id);
  }
  async document(ctx: TenantContext, id: string, fileId: string): Promise<JobFileDoc> {
    const { net } = await this.visible(ctx, id);
    const f = ID.test(fileId)
      ? await net.job_files.findOne({ _id: fileId, jobId: id, kind: 'document' })
      : null;
    if (!f) throw notFound('File');
    return f;
  }
  /** A CV waits for the application it belongs to; one that never came is gone after a day. */
  async addCv(ctx: TenantContext, name: unknown, bytes: Buffer): Promise<JobFile> {
    const { net, s } = await this.open(ctx);
    if (!s.cv || !s.applications) throw forbidden('CVs are switched off');
    await net.job_files.deleteMany({
      ownerId: ctx.userId,
      kind: 'cv',
      jobId: null,
      createdAt: { $lt: new Date(Date.now() - DAY) },
    });
    return this.store(net, s, name, bytes, { ownerId: ctx.userId, jobId: null, kind: 'cv' });
  }

  // ─── applying ───────────────────────────────────────────────────────────────

  async apply(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { net, s, j } = await this.visible(ctx, id);
    const req = parse(ApplySchema, input);
    if (!s.applications) throw forbidden('Applying is switched off');
    if (j.creatorId === ctx.userId) throw forbidden('This is your own job');
    if (stateOf(j) !== 'open') throw forbidden('This job is closed');
    const before = await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId });
    if (before && before.status !== 'withdrawn') return this.applicationOf(net, ctx.userId, before);
    const today = await net.job_applications.countDocuments({
      applicantId: ctx.userId,
      createdAt: { $gt: new Date(Date.now() - DAY) },
    });
    if (today >= s.applicationsPerDay)
      throw new AppError('RATE_LIMITED', `You can apply ${s.applicationsPerDay} times a day`);
    let cv: JobFile | null = null;
    if (req.cvId) {
      if (!s.cv) throw forbidden('CVs are switched off');
      const f = ID.test(req.cvId)
        ? await net.job_files.findOneAndUpdate(
            { _id: req.cvId, ownerId: ctx.userId, kind: 'cv', jobId: null },
            { $set: { jobId: id } },
          )
        : null;
      if (!f) throw new AppError('VALIDATION_FAILED', 'Add your CV again');
      cv = { fileId: f._id, name: f.name, size: f.size, mimeType: f.mimeType };
    }
    const now = new Date();
    const fresh = {
      jobCreatorId: j.creatorId,
      note: req.note,
      cv,
      status: 'sent' as const,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    await net.job_applications.updateOne(
      { jobId: id, applicantId: ctx.userId },
      { $set: fresh },
      { upsert: true },
    );
    const a = (await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId }))!;
    await this.tell(net, 'job_application', a._id, id, ctx.userId, j.creatorId, j.title);
    return this.applicationOf(net, ctx.userId, a);
  }

  /** Taken back: the CV and the words are gone at once, for the other side too. */
  async withdraw(ctx: TenantContext, id: string): Promise<void> {
    const { net } = await this.open(ctx);
    const a = await net.job_applications.findOne({ jobId: id, applicantId: ctx.userId });
    if (!a) return;
    await net.job_files.deleteMany({ ownerId: ctx.userId, jobId: id, kind: 'cv' });
    await net.job_applications.updateOne(
      { _id: a._id },
      { $set: { status: 'withdrawn', cv: null, note: '', messages: [], updatedAt: new Date() } },
    );
  }

  /** An application is for two people: who sent it and who posted the job. */
  private async application(ctx: TenantContext, id: string) {
    const { net, s } = await this.open(ctx);
    const a = ID.test(id)
      ? await net.job_applications.findOne({
          _id: id,
          $or: [{ applicantId: ctx.userId }, { jobCreatorId: ctx.userId }],
        })
      : null;
    if (!a) throw notFound('Application');
    const poster = a.jobCreatorId === ctx.userId;
    if (poster && a.status === 'withdrawn') throw notFound('Application');
    const other = poster ? a.applicantId : a.jobCreatorId;
    if ((await this.network.hiddenFor(ctx.userId)).has(other)) throw notFound('Application');
    return { net, s, a, poster, other };
  }
  private async applicationOf(
    net: ScopedDb,
    meId: string,
    a: JobApplicationDoc,
  ): Promise<JobApplication> {
    const [x] = await this.applicationsOf(net, meId, [a]);
    if (!x) throw notFound('Application');
    return x;
  }
  private async applicationsOf(
    net: ScopedDb,
    meId: string,
    rows: JobApplicationDoc[],
  ): Promise<JobApplication[]> {
    if (!rows.length) return [];
    const poster = (a: JobApplicationDoc) => a.jobCreatorId === meId;
    const [people, jobs] = await Promise.all([
      this.people(
        net,
        meId,
        rows.map((a) => (poster(a) ? a.applicantId : a.jobCreatorId)),
      ),
      net.jobs.find({ _id: { $in: rows.map((a) => a.jobId) } }).toArray(),
    ]);
    const byId = new Map(jobs.map((j) => [j._id, j]));
    return rows.flatMap((a): JobApplication[] => {
      const person = people.get(poster(a) ? a.applicantId : a.jobCreatorId);
      const j = byId.get(a.jobId);
      if (!person || !j) return [];
      return [
        {
          applicationId: a._id,
          job: { jobId: j._id, title: j.title, company: j.company, status: stateOf(j) },
          person,
          note: a.note,
          cv: a.cv,
          status: a.status,
          at: a.createdAt.toISOString(),
          messages: a.messages.map((m) => ({ ...m, at: m.at.toISOString() })),
          poster: poster(a),
        },
      ];
    });
  }

  async applications(ctx: TenantContext, id: string): Promise<JobApplication[]> {
    const { net } = await this.own(ctx, id);
    const hidden = await this.network.hiddenFor(ctx.userId);
    const rows = await net.job_applications
      .find({ jobId: id, status: { $ne: 'withdrawn' } }, { sort: { createdAt: -1 }, limit: 300 })
      .toArray();
    return this.applicationsOf(
      net,
      ctx.userId,
      rows.filter((a) => !hidden.has(a.applicantId)),
    );
  }

  /** Opened by who posted the job: the applicant sees that it was looked at. */
  async openApplication(ctx: TenantContext, id: string): Promise<JobApplication> {
    const { net, a, poster } = await this.application(ctx, id);
    if (poster && a.status === 'sent') {
      await net.job_applications.updateOne(
        { _id: id, status: 'sent' },
        { $set: { status: 'seen' } },
      );
      a.status = 'seen';
    }
    return this.applicationOf(net, ctx.userId, a);
  }

  async answer(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { status } = parse(AnswerApplicationSchema, input);
    const { net, a, poster, other } = await this.application(ctx, id);
    if (!poster) throw notFound('Application');
    if (a.status !== status) {
      await net.job_applications.updateOne(
        { _id: id },
        { $set: { status, updatedAt: new Date() } },
      );
      const title = (await net.jobs.findOne({ _id: a.jobId }))?.title ?? '';
      await this.tell(net, 'job_answer', id, a.jobId, ctx.userId, other, title);
    }
    return this.applicationOf(net, ctx.userId, { ...a, status: status as ApplicationStatus });
  }

  /** Words about this application only; it opens no chat between the two. */
  async write(ctx: TenantContext, id: string, input: unknown): Promise<JobApplication> {
    const { text } = parse(ApplicationMessageSchema, input);
    const { net, a, poster, other } = await this.application(ctx, id);
    if (a.status === 'withdrawn') throw forbidden('This application was taken back');
    await this.rateLimit.consume('support_message', `job:${ctx.userId}`);
    // Who applied answers; the first word belongs to who posted the job.
    if (!poster && !a.messages.some((m) => m.from === 'poster'))
      throw forbidden('You can write here after they answered');
    if (a.messages.length >= 200) throw forbidden('This conversation is full');
    const m = { from: poster ? ('poster' as const) : ('applicant' as const), text, at: new Date() };
    await net.job_applications.updateOne({ _id: id }, {
      $push: { messages: m },
      $set: { updatedAt: m.at, ...(poster && a.status === 'sent' ? { status: 'seen' } : {}) },
    } as never);
    const title = (await net.jobs.findOne({ _id: a.jobId }))?.title ?? '';
    const kind = poster ? 'job_answer' : 'job_application';
    await this.tell(net, kind, id, a.jobId, ctx.userId, other, title);
    return this.applicationOf(net, ctx.userId, (await net.job_applications.findOne({ _id: id }))!);
  }

  async cv(ctx: TenantContext, id: string): Promise<JobFileDoc> {
    const { net, a } = await this.application(ctx, id);
    const f = a.cv && (await net.job_files.findOne({ _id: a.cv.fileId, kind: 'cv' }));
    if (!f) throw notFound('File');
    return f;
  }

  async mine(ctx: TenantContext): Promise<MyJobs> {
    const { net } = await this.open(ctx);
    const [jobs, sent] = await Promise.all([
      net.jobs.find({ creatorId: ctx.userId }, { sort: { createdAt: -1 }, limit: 100 }).toArray(),
      net.job_applications
        .find(
          { applicantId: ctx.userId, status: { $ne: 'withdrawn' } },
          { sort: { updatedAt: -1 }, limit: 100 },
        )
        .toArray(),
    ]);
    const [cards, counts, applied] = await Promise.all([
      this.cards(net, ctx.userId, jobs),
      net.job_applications
        .aggregate<{ _id: string; n: number; waiting: number }>([
          { $match: { jobId: { $in: jobs.map((j) => j._id) }, status: { $ne: 'withdrawn' } } },
          {
            $group: {
              _id: '$jobId',
              n: { $sum: 1 },
              waiting: { $sum: { $cond: [{ $eq: ['$status', 'sent'] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      this.applicationsOf(net, ctx.userId, sent),
    ]);
    const of = new Map(counts.map((c) => [c._id, c]));
    return {
      posted: cards.map((c) => ({
        ...c,
        applications: of.get(c.jobId)?.n ?? 0,
        waiting: of.get(c.jobId)?.waiting ?? 0,
      })),
      applied,
    };
  }

  // ─── comments ───────────────────────────────────────────────────────────────

  async comments(ctx: TenantContext, id: string, before?: string): Promise<JobComments> {
    const { net, s, j } = await this.visible(ctx, id);
    if (!s.comments || !j.commentsOn) return { items: [], total: 0, next: null };
    const hidden = await this.network.hiddenFor(ctx.userId);
    const rows = await net.job_comments
      .find(
        {
          jobId: id,
          replyTo: null,
          ...(before && ID.test(before) ? { _id: { $lt: before } } : {}),
        } as never,
        { sort: { _id: -1 }, limit: COMMENTS_PAGE + 1 },
      )
      .toArray();
    const page = rows.slice(0, COMMENTS_PAGE);
    const replies = await net.job_comments
      .find(
        { jobId: id, replyTo: { $in: page.map((c) => c._id) } },
        { sort: { _id: 1 }, limit: 300 },
      )
      .toArray();
    const people = await this.people(
      net,
      ctx.userId,
      [...page, ...replies].map((c) => c.authorId),
    );
    const show = (c: JobCommentDoc, first?: JobCommentDoc): JobComment[] => {
      const person = people.get(c.authorId);
      if (!person || hidden.has(c.authorId)) return [];
      // Contact details are between who wrote them and who posted the job.
      const between = [
        ctx.userId === c.authorId,
        ctx.userId === j.creatorId,
        ctx.userId === first?.authorId,
      ].some(Boolean);
      const { text, found } = withoutContact(c.text);
      return [
        {
          commentId: c._id,
          person,
          text: between ? c.text : text,
          interested: c.interested,
          at: c.createdAt.toISOString(),
          masked: found && !between,
          contact: found && between,
          canDelete: c.authorId === ctx.userId || j.creatorId === ctx.userId,
          poster: c.authorId === j.creatorId,
          replies: first
            ? []
            : replies.filter((r) => r.replyTo === c._id).flatMap((r) => show(r, c)),
        },
      ];
    };
    return {
      items: page.flatMap((c) => show(c)),
      total: j.commentCount,
      next: rows.length > COMMENTS_PAGE ? page.at(-1)!._id : null,
    };
  }

  async comment(ctx: TenantContext, id: string, input: unknown): Promise<JobComments> {
    const { net, s, j } = await this.visible(ctx, id);
    const req = parse(JobCommentSchema, input);
    if (!s.comments || !j.commentsOn) throw forbidden('Comments are switched off here');
    if (stateOf(j) !== 'open') throw forbidden('This job is closed');
    const mine = await net.job_comments
      .find(
        { authorId: ctx.userId, createdAt: { $gt: new Date(Date.now() - 3_600_000) } },
        { sort: { _id: -1 }, limit: s.commentsPerHour },
      )
      .toArray();
    if (mine.length >= s.commentsPerHour)
      throw new AppError('RATE_LIMITED', 'That is a lot of comments. Try again later.');
    if (mine.some((c) => low(c.text) === low(req.text)))
      throw new AppError('VALIDATION_FAILED', 'You already wrote this');
    let to = j.creatorId;
    if (req.replyTo) {
      if (j.creatorId !== ctx.userId) throw forbidden('Only who posted the job answers here');
      const first = await net.job_comments.findOne({ _id: req.replyTo, jobId: id, replyTo: null });
      if (!first) throw notFound('Comment');
      to = first.authorId;
    }
    const c = await net.job_comments.insertOne({
      jobId: id,
      jobCreatorId: j.creatorId,
      authorId: ctx.userId,
      text: req.text,
      interested: req.interested && j.creatorId !== ctx.userId,
      replyTo: req.replyTo,
      createdAt: new Date(),
    });
    await net.jobs.updateOne({ _id: id }, { $inc: { commentCount: 1 } });
    await this.tell(net, 'job_comment', c._id, id, ctx.userId, to, j.title);
    return this.comments(ctx, id);
  }

  async dropComment(ctx: TenantContext, commentId: string): Promise<void> {
    const { net } = await this.open(ctx);
    const c = ID.test(commentId) ? await net.job_comments.findOne({ _id: commentId }) : null;
    if (!c) return;
    if (c.authorId !== ctx.userId && c.jobCreatorId !== ctx.userId) throw notFound('Comment');
    await this.takeComment(net, c);
  }
  private async takeComment(net: ScopedDb, c: JobCommentDoc) {
    const r = await net.job_comments.deleteMany({ $or: [{ _id: c._id }, { replyTo: c._id }] });
    if (r.deletedCount)
      await net.jobs.updateOne({ _id: c.jobId }, { $inc: { commentCount: -r.deletedCount } });
  }

  // ─── telling people ─────────────────────────────────────────────────────────

  /** In the bell and as a push: that something happened, never what somebody wrote. */
  private async tell(
    net: ScopedDb,
    kind: Extract<NotificationKind, `job_${string}`>,
    about: string,
    jobId: string,
    actorId: string,
    toId: string,
    title: string,
  ) {
    if (actorId === toId) return;
    const p = await net.network_profiles.findOne({ userId: actorId });
    if (!p) return;
    const by = toPerson(p, STRANGER, toId);
    const said = {
      job_match: `New job for you: ${title}`,
      job_application: `Is interested in your job: ${title}`,
      job_answer: `Answered your application: ${title}`,
      job_comment: `Wrote about ${title}`,
    }[kind];
    const { tenantId } = await this.network.ids();
    const key = `job:${jobId}:${about}`;
    await this.notifications
      .notifyEvent(tenantId, [toId], {
        kind,
        key,
        actorId,
        actorName: by.displayName,
        actorAvatarUrl: by.avatarUrl ?? null,
        preview: title,
        push: {
          title: by.displayName,
          body: said,
          data: { type: 'network', space: 'network', kind, messageId: key, actorId },
        },
      })
      .catch((e) => this.log.warn(`${kind}: ${String(e)}`));
  }

  /**
   * People whose badge says that they look for work hear of a new job that fits: the kind of work,
   * the country (or remote) and at least one word of what they do. A few a day at most.
   */
  private async alert(net: ScopedDb, j: JobDoc, by: NetworkProfileDoc, s: JobSettings) {
    if (!s.alerts) return;
    const wanted = Object.entries(LOOKS_FOR)
      .filter(([, types]) => types.includes(j.type))
      .map(([m]) => m);
    const words = [...new Set([j.title, ...j.skills].flatMap(plainWords).map(singular))].filter(
      (w) => w.length > 2,
    );
    if (!words.length) return;
    const now = new Date();
    const hidden = await this.network.hiddenFor(by.userId);
    const people = await net.network_profiles
      .find(
        {
          userId: { $nin: [by.userId, ...hidden] },
          suspendedAt: null,
          $and: [
            {
              // From the list, in own words, or on the work profile.
              $or: [
                { 'discovery.badge.meanings': { $in: wanted } },
                {
                  'directory.words': {
                    $in: [
                      ...wanted.map((m) => `:b:${m}`),
                      ...(wanted.includes('open_to_work') ? [':w:open_to_work'] : []),
                    ],
                  },
                },
              ],
            },
            {
              $or: [{ 'discovery.badge.until': null }, { 'discovery.badge.until': { $gt: now } }],
            },
            {
              'directory.words': {
                $in: words.slice(0, 20).flatMap((w) => [new RegExp(`^[ti]:${escapeRe(w)}`)]),
              },
            },
            ...(j.mode === 'remote'
              ? []
              : [{ $or: [{ 'discovery.country': j.country }, { 'discovery.country': null }] }]),
          ],
        } as never,
        { projection: { userId: 1 }, limit: ALERT_MOST },
      )
      .toArray();
    if (!people.length) return;
    const { tenantId } = await this.network.ids();
    const had = await net.notifications
      .aggregate<{ _id: string; n: number }>([
        {
          $match: {
            userId: { $in: people.map((p) => p.userId) },
            kind: 'job_match',
            createdAt: { $gt: new Date(Date.now() - DAY) },
          },
        },
        { $group: { _id: '$userId', n: { $sum: 1 } } },
      ])
      .toArray();
    const full = new Set(had.filter((x) => x.n >= s.alertsPerDay).map((x) => x._id));
    const to = people.map((p) => p.userId).filter((id) => !full.has(id));
    if (!to.length) return;
    const person = toPerson(by, STRANGER);
    const key = `job:${j._id}:match`;
    await this.notifications.notifyEvent(tenantId, to, {
      kind: 'job_match',
      key,
      actorId: by.userId,
      actorName: person.displayName,
      actorAvatarUrl: person.avatarUrl ?? null,
      preview: j.title,
      push: {
        title: 'New job for you',
        body: j.title,
        data: { type: 'network', space: 'network', kind: 'job_match', messageId: key },
      },
    });
    await net.jobs.updateOne({ _id: j._id }, { $set: { alertedAt: new Date() } });
  }

  // ─── reports and MADP ───────────────────────────────────────────────────────

  /** For a report: whose it is and what it said. */
  async reported(ctx: TenantContext, type: 'job' | 'job_comment', id: string) {
    const { net } = await this.open(ctx);
    if (type === 'job') {
      const { j } = await this.visible(ctx, id);
      return {
        subjectUserId: j.creatorId,
        snapshot: [j.title, j.company, j.description].filter(Boolean).join(' · '),
      };
    }
    const c = ID.test(id) ? await net.job_comments.findOne({ _id: id }) : null;
    if (!c) throw notFound('Comment');
    await this.visible(ctx, c.jobId);
    return { subjectUserId: c.authorId, snapshot: withoutContact(c.text).text };
  }
  /** Which of these are still there. */
  async alive(net: ScopedDb, jobs: string[], comments: string[]): Promise<Set<string>> {
    const [a, b] = await Promise.all([
      net.jobs.find({ _id: { $in: jobs }, removedAt: null }, { projection: { _id: 1 } }).toArray(),
      net.job_comments.find({ _id: { $in: comments } }, { projection: { _id: 1 } }).toArray(),
    ]);
    return new Set([...a, ...b].map((x) => x._id));
  }
  async takeDown(net: ScopedDb, type: 'job' | 'job_comment', id: string, reason: string) {
    if (type === 'job')
      await net.jobs.updateOne(
        { _id: id, removedAt: null },
        { $set: { removedAt: new Date(), removedReason: reason } },
      );
    else {
      const c = await net.job_comments.findOne({ _id: id });
      if (c) await this.takeComment(net, c);
    }
  }

  async adminList(query: unknown): Promise<JobAdminPage> {
    const q = parse(JobAdminQuerySchema, query);
    const net = await this.network.net();
    const reports = await net.network_reports
      .aggregate<{ _id: string; n: number }>([
        { $match: { targetType: 'job', status: 'open' } },
        { $group: { _id: '$targetId', n: { $sum: 1 } } },
        { $limit: 1000 },
      ])
      .toArray();
    const told = new Map(reports.map((r) => [r._id, r.n]));
    const now = new Date();
    const by: Record<z.output<typeof JobAdminQuerySchema>['status'], Filter<JobDoc>> = {
      open: OPEN(),
      closed: { removedAt: null, $or: [{ closedAt: { $ne: null } }, { closesAt: { $lte: now } }] },
      removed: { removedAt: { $ne: null } },
      reported: { removedAt: null, _id: { $in: [...told.keys()] } },
    };
    const where = {
      $and: [
        by[q.status],
        ...plainWords(q.q).map((w) => ({ words: new RegExp(`^${escapeRe(w)}`) })),
      ],
    } as Filter<JobDoc>;
    const size = 25;
    const [rows, total, open, closed, removed, reported] = await Promise.all([
      net.jobs
        .find(where, { sort: { createdAt: -1 }, skip: (q.page - 1) * size, limit: size })
        .toArray(),
      net.jobs.countDocuments(where),
      ...(['open', 'closed', 'removed', 'reported'] as const).map((k) =>
        net.jobs.countDocuments(by[k]),
      ),
    ]);
    const [names, counts] = await Promise.all([
      net.network_profiles
        .find(
          { userId: { $in: rows.map((j) => j.creatorId) } },
          { projection: { userId: 1, displayName: 1 } },
        )
        .toArray(),
      net.job_applications
        .aggregate<{ _id: string; n: number }>([
          { $match: { jobId: { $in: rows.map((j) => j._id) }, status: { $ne: 'withdrawn' } } },
          { $group: { _id: '$jobId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const nameOf = new Map(names.map((p) => [p.userId, p.displayName]));
    const applied = new Map(counts.map((c) => [c._id, c.n]));
    return {
      items: rows.map((j) => ({
        jobId: j._id,
        title: j.title,
        company: j.company,
        place: [j.city, j.state, countryByCode(j.country)?.name].filter(Boolean).join(', '),
        type: j.type,
        by: { userId: j.creatorId, name: nameOf.get(j.creatorId) ?? 'Somebody' },
        status: stateOf(j),
        postedAt: j.createdAt.toISOString(),
        deadline: j.deadline,
        applications: applied.get(j._id) ?? 0,
        comments: j.commentCount,
        reports: told.get(j._id) ?? 0,
        removedReason: j.removedReason,
      })),
      total,
      counts: { open: open!, closed: closed!, removed: removed!, reported: reported! },
    };
  }

  async adminRemove(id: string, input: unknown, by: string): Promise<void> {
    const { reason } = parse(JobRemovalSchema, input);
    const net = await this.network.net();
    const j = ID.test(id) ? await net.jobs.findOne({ _id: id }) : null;
    if (!j) throw notFound('Job');
    await this.takeDown(net, 'job', id, reason);
    await net.network_reports.updateMany(
      { targetType: 'job', targetId: id, status: 'open' },
      {
        $set: {
          status: 'actioned',
          resolution: { action: 'remove_content', note: reason, byName: by, at: new Date() },
        },
      },
    );
    await this.record('jobs.removed', id, { by, reason });
  }
  async adminRestore(id: string, by: string): Promise<void> {
    const net = await this.network.net();
    const r = ID.test(id)
      ? await net.jobs.updateOne({ _id: id }, { $set: { removedAt: null, removedReason: null } })
      : null;
    if (!r?.matchedCount) throw notFound('Job');
    await this.record('jobs.restored', id, { by });
  }
}
