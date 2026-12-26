import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  ModerateIdeaSchema,
  VOICE_MODERATION_VIEWS,
  VOICE_REACTIONS,
  VOICE_STAGE_LABELS,
  VoiceCommentSchema,
  VoiceIdeaMeSchema,
  VoiceIdeasQuerySchema,
  VoiceReportSchema,
  voicePublicText,
  type VoiceComment,
  type VoiceIdea,
  type VoiceModerationItem,
  type VoiceModerationView,
  type VoicePage,
  type VoiceReaction,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  SupportQueryDoc,
  VoiceCommentDoc,
  VoiceIdeaDoc,
  VoiceIdeaPersonDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { LinkedIdentity } from '../network/linked-identity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { VoiceSettingsService, type VoiceDesk } from './voice-settings.service.js';

const PAGE = 20;
const COMMENTS = 50;
const WEEK = 7 * 86_400_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Support against age: ten times the support is worth a week of being newer. */
const hotness = (votes: number, comments: number, createdAt: Date) =>
  Math.log10(1 + votes + comments / 2) + createdAt.getTime() / WEEK;

interface Reader {
  /** The same for someone's work and personal account, so one person has one vote. */
  person: string;
  persons: string[];
  /** Workspaces whose own ideas they may see. */
  tenants: string[];
}

/**
 * IdeaSphere (docs/your-voice.md → Public ideas): the cleaned copies of ideas and thank-yous
 * their authors allowed and the team approved. Reads only the copies, never a submission.
 */
@Injectable()
export class VoiceIdeasService {
  private readonly log = new Logger('VoiceIdeas');

  constructor(
    private readonly db: TenantDb,
    private readonly settings: VoiceSettingsService,
    private readonly linked: LinkedIdentity,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly platformAudit: PlatformAudit,
  ) {}

  private get col() {
    return this.db.voice;
  }

  /** The words people are about to make public. */
  check(ctx: Pick<TenantContext, 'tenantId' | 'userId'>, texts: string[], id: string) {
    return this.safety.check(ctx, { surface: 'post', texts, target: { type: 'submission', id } });
  }

  // ── The copy of a submission ──

  /** Follows what the author allows now: made (waiting for the team), renamed or removed. */
  async sync(doc: SupportQueryDoc): Promise<string | null> {
    const had = await this.col.ideas.findOne({ submissionId: doc._id });
    if (doc.share === 'private') {
      if (had) await this.erase(had);
      return null;
    }
    const authorName =
      doc.share === 'named' ? await this.nameOf(doc.tenantId, doc.requesterId) : null;
    if (had) {
      await this.col.ideas.updateOne({ _id: had._id }, { $set: { authorName } });
      if (had.state === 'live') this.changed(had);
      return had._id;
    }
    const now = new Date();
    const idea: VoiceIdeaDoc = {
      _id: newId(),
      submissionId: doc._id,
      ref: doc.ref,
      type: doc.kind === 'kudos' ? 'kudos' : 'idea',
      scope: doc.route === 'platform' ? 'all' : 'org',
      tenantId: doc.tenantId,
      authorId: doc.requesterId,
      authorName,
      title: voicePublicText(doc.subject),
      description: voicePublicText(doc.body),
      sectionId: doc.sectionId,
      state: 'review',
      stage: 'new',
      teamNote: '',
      votes: 0,
      followers: 0,
      comments: 0,
      reactions: {},
      hot: hotness(0, 0, now),
      createdAt: now,
      stageAt: now,
    };
    await this.col.ideas.insertOne(idea);
    this.realtimeTeam(idea);
    return idea._id;
  }

  private async erase(idea: VoiceIdeaDoc): Promise<void> {
    await this.col.ideas.deleteOne({ _id: idea._id });
    await Promise.all([
      this.col.people.deleteMany({ ideaId: idea._id }),
      this.col.comments.deleteMany({ ideaId: idea._id }),
      this.col.reports.deleteMany({ ideaId: idea._id }),
    ]);
    this.changed(idea);
  }

  /** An account is erased: its public copies, comments, votes and reports go with it. */
  async forget(tenantId: string, userId: string): Promise<void> {
    const who = { tenantId, userId };
    for (const i of await this.col.ideas.find({ tenantId, authorId: userId }).toArray())
      await this.erase(i);
    const person = `${tenantId}:${userId}`;
    const touched = new Set<string>([
      ...((await this.col.people.distinct('ideaId', who)) as string[]),
      ...((await this.col.comments.distinct('ideaId', who)) as string[]),
    ]);
    await Promise.all([
      this.col.people.deleteMany(who),
      this.col.comments.deleteMany(who),
      this.col.reports.deleteMany({ person }),
    ]);
    for (const id of touched) await this.recount(id);
  }

  /** A duplicate's supporters move to the idea it was joined with; nobody counts twice. */
  async merge(fromSubmission: string, intoSubmission: string): Promise<void> {
    const [from, into] = await Promise.all([
      this.col.ideas.findOne({ submissionId: fromSubmission }),
      this.col.ideas.findOne({ submissionId: intoSubmission }),
    ]);
    if (!from || !into || from.scope !== into.scope) return;
    for await (const p of this.col.people.find({ ideaId: from._id })) {
      const { _id, ideaId, person, vote, follow, ...rest } = p;
      void _id;
      void ideaId;
      await this.col.people.updateOne(
        { ideaId: into._id, person },
        {
          $setOnInsert: { _id: newId(), ...rest },
          ...(vote || follow
            ? { $set: { ...(vote ? { vote } : {}), ...(follow ? { follow } : {}) } }
            : {}),
        },
        { upsert: true },
      );
    }
    await this.erase(from);
    await this.recount(into._id);
  }

  // ── Reading ──

  /** Off when the workspace, or SampConnect for everyone's ideas, switched it off. */
  async visible(ctx: TenantContext): Promise<boolean> {
    return (await this.settings.get(ctx.tenantId)).ideas;
  }

  private async reader(ctx: TenantContext): Promise<Reader> {
    const ids = await this.linked.of(ctx);
    const persons = ids.map((i) => `${i.tenantId}:${i.userId}`);
    return {
      person: persons[0]!,
      persons,
      tenants: ctx.role === 'guest' ? [] : [ctx.tenantId],
    };
  }

  private async scope(ctx: TenantContext, r: Reader): Promise<Filter<VoiceIdeaDoc>> {
    if (!(await this.visible(ctx))) throw forbidden('IdeaSphere is switched off here');
    const all = (await this.settings.get('platform')).ideas;
    return {
      state: 'live',
      $or: [
        { scope: 'org', tenantId: { $in: r.tenants } },
        ...(all ? [{ scope: 'all' as const }] : []),
      ],
    };
  }

  async list(ctx: TenantContext, query: unknown): Promise<VoicePage<VoiceIdea>> {
    const q = parse(VoiceIdeasQuerySchema, query ?? {});
    const r = await this.reader(ctx);
    const and: Filter<VoiceIdeaDoc>[] = [await this.scope(ctx, r), { type: q.type }];
    if (q.sectionId) and.push({ sectionId: q.sectionId });
    if (q.q) {
      const like = { $regex: escapeRe(q.q), $options: 'i' };
      and.push({ $or: [{ title: like }, { description: like }] });
    }
    let sort: Record<string, 1 | -1> = { hot: -1, _id: 1 };
    if (q.view === 'top') sort = { votes: -1, createdAt: -1, _id: 1 };
    if (q.view === 'recent') sort = { createdAt: -1, _id: 1 };
    if (q.view === 'review') and.push({ stage: 'under_review' });
    if (q.view === 'planned')
      and.push({ stage: { $in: ['planned', 'in_development', 'testing'] } });
    if (q.view === 'released') {
      and.push({ stage: 'released' });
      sort = { stageAt: -1, _id: 1 };
    }
    if (q.view === 'following') {
      const mine = await this.col.people
        .find({ person: { $in: r.persons }, follow: true }, { projection: { ideaId: 1 } })
        .limit(1000)
        .toArray();
      and.push({ _id: { $in: mine.map((m) => m.ideaId) } });
      sort = { stageAt: -1, _id: 1 };
    }
    const skip = Math.max(0, Math.min(5_000, Number(q.cursor) || 0));
    const rows = await this.col.ideas
      .find({ $and: and })
      .sort(sort)
      .skip(skip)
      .limit(PAGE + 1)
      .toArray();
    return {
      items: await this.views(rows.slice(0, PAGE), r),
      next: rows.length > PAGE ? String(skip + PAGE) : null,
    };
  }

  private async open(ctx: TenantContext, id: string): Promise<{ idea: VoiceIdeaDoc; r: Reader }> {
    const r = await this.reader(ctx);
    const idea = await this.col.ideas.findOne({ $and: [{ _id: id }, await this.scope(ctx, r)] });
    if (!idea) throw notFound('Idea');
    return { idea, r };
  }

  async get(ctx: TenantContext, id: string): Promise<VoiceIdea> {
    const { idea, r } = await this.open(ctx, id);
    return (await this.views([idea], r))[0]!;
  }

  private async views(rows: VoiceIdeaDoc[], r: Reader | null): Promise<VoiceIdea[]> {
    if (!rows.length) return [];
    const mine = r
      ? await this.col.people
          .find({ ideaId: { $in: rows.map((i) => i._id) }, person: { $in: r.persons } })
          .toArray()
      : [];
    const comments = new Map<string, boolean>();
    for (const i of rows) {
      const key = i.scope === 'all' ? 'platform' : i.tenantId;
      if (!comments.has(key)) comments.set(key, (await this.settings.get(key)).comments);
    }
    return rows.map((i) => {
      const me = mine.find((p) => p.ideaId === i._id);
      return {
        ideaId: i._id,
        type: i.type,
        scope: i.scope,
        title: i.title,
        description: i.description,
        sectionId: i.sectionId,
        authorName: i.authorName,
        mine: !!r?.persons.includes(`${i.tenantId}:${i.authorId}`),
        stage: i.stage,
        teamNote: i.teamNote,
        votes: i.votes,
        followers: i.followers,
        comments: i.comments,
        reactions: i.reactions,
        me: {
          vote: me?.vote ?? false,
          follow: me?.follow ?? false,
          reaction: me?.reaction ?? null,
        },
        createdAt: i.createdAt.toISOString(),
        stageAt: i.stageAt.toISOString(),
        canComment: comments.get(i.scope === 'all' ? 'platform' : i.tenantId) ?? true,
      };
    });
  }

  // ── Taking part ──

  /** Vote, follow, react: always the state the person wants, so a retry changes nothing. */
  async setMe(ctx: TenantContext, id: string, body: unknown): Promise<VoiceIdea> {
    const b = parse(VoiceIdeaMeSchema, body);
    const { idea, r } = await this.open(ctx, id);
    await this.rateLimit.consume('voice_engage', r.person);
    const set: Partial<VoiceIdeaPersonDoc> = { updatedAt: new Date() };
    if (b.vote !== undefined) set.vote = b.vote;
    if (b.follow !== undefined) set.follow = b.follow;
    if (b.reaction !== undefined) set.reaction = b.reaction;
    await this.put(idea._id, r.person, ctx, set);
    const next = await this.recount(idea._id);
    if (!next) throw notFound('Idea');
    this.changed(next);
    return (await this.views([next], r))[0]!;
  }

  private async put(
    ideaId: string,
    person: string,
    who: { tenantId: string; userId: string },
    set: Partial<VoiceIdeaPersonDoc>,
  ): Promise<void> {
    const start = {
      _id: newId(),
      tenantId: who.tenantId,
      userId: who.userId,
      vote: false,
      follow: false,
      reaction: null,
      updatedAt: new Date(),
    };
    const insert = Object.fromEntries(Object.entries(start).filter(([k]) => !(k in set)));
    const run = () =>
      this.col.people.updateOne(
        { ideaId, person },
        { $set: set, $setOnInsert: insert as Partial<VoiceIdeaPersonDoc> },
        { upsert: true },
      );
    try {
      await run();
    } catch (e) {
      // Two taps at once: the other one made the row.
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      await run();
    }
  }

  /** Counted from what people really did, never added up on the way. */
  private async recount(ideaId: string): Promise<VoiceIdeaDoc | null> {
    const idea = await this.col.ideas.findOne({ _id: ideaId }, { projection: { createdAt: 1 } });
    if (!idea) return null;
    const [[sums], comments] = await Promise.all([
      this.col.people
        .aggregate<{ votes: number; followers: number; reactions: (VoiceReaction | null)[] }>([
          { $match: { ideaId } },
          {
            $group: {
              _id: null,
              votes: { $sum: { $cond: ['$vote', 1, 0] } },
              followers: { $sum: { $cond: ['$follow', 1, 0] } },
              reactions: { $push: '$reaction' },
            },
          },
        ])
        .toArray(),
      this.col.comments.countDocuments({ ideaId }),
    ]);
    const reactions: Partial<Record<VoiceReaction, number>> = {};
    for (const x of sums?.reactions ?? [])
      if (x && VOICE_REACTIONS.includes(x)) reactions[x] = (reactions[x] ?? 0) + 1;
    const votes = sums?.votes ?? 0;
    return this.col.ideas.findOneAndUpdate(
      { _id: ideaId },
      {
        $set: {
          votes,
          followers: sums?.followers ?? 0,
          reactions,
          comments,
          hot: hotness(votes, comments, idea.createdAt),
        },
      },
      { returnDocument: 'after' },
    );
  }

  async comments(
    ctx: TenantContext,
    id: string,
    cursor: unknown,
  ): Promise<VoicePage<VoiceComment>> {
    const { idea, r } = await this.open(ctx, id);
    return this.commentPage(idea._id, r, cursor);
  }

  private async commentPage(
    ideaId: string,
    r: Reader | null,
    cursor: unknown,
  ): Promise<VoicePage<VoiceComment>> {
    const skip = Math.max(0, Math.min(10_000, Number(cursor) || 0));
    const rows = await this.col.comments
      .find({ ideaId })
      .sort({ createdAt: 1, _id: 1 })
      .skip(skip)
      .limit(COMMENTS + 1)
      .toArray();
    return {
      items: rows.slice(0, COMMENTS).map((c) => this.comment(c, r)),
      next: rows.length > COMMENTS ? String(skip + COMMENTS) : null,
    };
  }

  private comment(c: VoiceCommentDoc, r: Reader | null): VoiceComment {
    return {
      commentId: c._id,
      authorName: c.authorName,
      team: c.team,
      mine: !!r?.persons.includes(c.person),
      text: c.text,
      createdAt: c.createdAt.toISOString(),
    };
  }

  async addComment(ctx: TenantContext, id: string, body: unknown): Promise<VoiceComment> {
    const b = parse(VoiceCommentSchema, body);
    const { idea, r } = await this.open(ctx, id);
    const { comments } = await this.settings.get(idea.scope === 'all' ? 'platform' : idea.tenantId);
    if (!comments) throw forbidden('Comments are switched off');
    const had = await this.col.comments.findOne({ person: r.person, clientId: b.clientId });
    if (had) return this.comment(had, r);
    await this.rateLimit.consume('voice_engage', r.person);
    await this.safety.check(ctx, {
      surface: 'comment',
      texts: [b.text],
      target: { type: 'submission', id },
    });
    const c = await this.saveComment(idea, {
      clientId: b.clientId,
      person: r.person,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      authorName: await this.nameOf(ctx.tenantId, ctx.userId),
      team: false,
      text: voicePublicText(b.text),
    });
    if (!r.persons.includes(`${idea.tenantId}:${idea.authorId}`))
      void this.tell(
        idea,
        [{ tenantId: idea.tenantId, userId: idea.authorId }],
        `${c.authorName} commented on “${idea.title}”`,
      );
    return this.comment(c, r);
  }

  private async saveComment(
    idea: VoiceIdeaDoc,
    c: Omit<VoiceCommentDoc, '_id' | 'ideaId' | 'createdAt'>,
  ): Promise<VoiceCommentDoc> {
    const doc: VoiceCommentDoc = { _id: newId(), ideaId: idea._id, createdAt: new Date(), ...c };
    try {
      await this.col.comments.insertOne(doc);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const had = await this.col.comments.findOne({ person: c.person, clientId: c.clientId });
      if (!had) throw e;
      return had;
    }
    await this.recount(idea._id);
    this.changed(idea);
    return doc;
  }

  async removeComment(ctx: TenantContext, id: string, commentId: string): Promise<void> {
    const r = await this.reader(ctx);
    const { deletedCount } = await this.col.comments.deleteOne({
      _id: commentId,
      ideaId: id,
      person: { $in: r.persons },
    });
    if (!deletedCount) return;
    await this.col.reports.deleteMany({ ideaId: id, commentId });
    const idea = await this.recount(id);
    if (idea) this.changed(idea);
  }

  async report(ctx: TenantContext, id: string, body: unknown): Promise<{ ok: true }> {
    const b = parse(VoiceReportSchema, body);
    const { idea, r } = await this.open(ctx, id);
    await this.rateLimit.consume('voice_engage', r.person);
    const commentId = b.commentId ?? null;
    if (commentId && !(await this.col.comments.findOne({ _id: commentId, ideaId: id })))
      throw notFound('Comment');
    await this.col.reports.updateOne(
      { ideaId: id, person: r.person, commentId },
      { $set: { reason: b.reason }, $setOnInsert: { _id: newId(), createdAt: new Date() } },
      { upsert: true },
    );
    this.realtimeTeam(idea);
    return { ok: true };
  }

  // ── The team ──

  private deskFilter(desk: VoiceDesk): Filter<VoiceIdeaDoc> {
    return desk.scope === 'platform'
      ? { scope: 'all' }
      : { scope: 'org', tenantId: desk.ctx.tenantId };
  }

  async moderation(
    desk: VoiceDesk,
    q: { view?: unknown; cursor?: unknown },
  ): Promise<VoicePage<VoiceModerationItem> & { counts: Record<VoiceModerationView, number> }> {
    const mine = this.deskFilter(desk);
    const reportedIds = (await this.col.reports.distinct('ideaId')) as string[];
    const by: Record<VoiceModerationView, Filter<VoiceIdeaDoc>> = {
      review: { state: 'review' },
      live: { state: 'live' },
      reported: { state: 'live', _id: { $in: reportedIds } },
      hidden: { state: 'hidden' },
    };
    const view = VOICE_MODERATION_VIEWS.find((v) => v === q.view) ?? 'review';
    const skip = Math.max(0, Math.min(5_000, Number(q.cursor) || 0));
    const [rows, ...counts] = await Promise.all([
      this.col.ideas
        .find({ $and: [mine, by[view]] })
        .sort({ createdAt: view === 'review' ? 1 : -1, _id: 1 })
        .skip(skip)
        .limit(PAGE + 1)
        .toArray(),
      ...VOICE_MODERATION_VIEWS.map((v) =>
        this.col.ideas.countDocuments({ $and: [mine, by[v]] }, { limit: 10_000 }),
      ),
    ]);
    return {
      items: await this.items(rows.slice(0, PAGE)),
      next: rows.length > PAGE ? String(skip + PAGE) : null,
      counts: Object.fromEntries(VOICE_MODERATION_VIEWS.map((v, i) => [v, counts[i]!])) as Record<
        VoiceModerationView,
        number
      >,
    };
  }

  private async items(rows: VoiceIdeaDoc[]): Promise<VoiceModerationItem[]> {
    const ids = rows.map((r) => r._id);
    const [views, reports] = await Promise.all([
      this.views(rows, null),
      this.col.reports
        .find({ ideaId: { $in: ids } })
        .limit(500)
        .toArray(),
    ]);
    const said = await this.col.comments
      .find({ _id: { $in: reports.map((r) => r.commentId).filter((x): x is string => !!x) } })
      .toArray();
    return Promise.all(
      rows.map(async (i, n) => ({
        idea: views[n]!,
        state: i.state,
        submissionId: i.submissionId,
        ref: i.ref,
        requesterName: await this.nameOf(i.tenantId, i.authorId),
        reports: reports
          .filter((r) => r.ideaId === i._id)
          .map((r) => {
            const c = said.find((x) => x._id === r.commentId);
            return { reason: r.reason, comment: c ? { commentId: c._id, text: c.text } : null };
          }),
      })),
    );
  }

  private async deskIdea(desk: VoiceDesk, id: string): Promise<VoiceIdeaDoc> {
    const idea = await this.col.ideas.findOne({ $and: [{ _id: id }, this.deskFilter(desk)] });
    if (!idea) throw notFound('Idea');
    return idea;
  }

  async moderate(
    desk: VoiceDesk,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<{ item: VoiceModerationItem; before: VoiceIdeaDoc; after: VoiceIdeaDoc }> {
    const b = parse(ModerateIdeaSchema, body);
    const before = await this.deskIdea(desk, id);
    const set: Partial<VoiceIdeaDoc> = {};
    if (b.state) set.state = b.state;
    if (b.stage && b.stage !== before.stage) {
      set.stage = b.stage;
      set.stageAt = new Date();
    }
    if (b.teamNote !== undefined) set.teamNote = b.teamNote;
    if (b.title !== undefined) set.title = b.title;
    if (b.description !== undefined) set.description = b.description;
    if (b.clearReports || b.state === 'hidden') await this.col.reports.deleteMany({ ideaId: id });
    const after = Object.keys(set).length
      ? await this.col.ideas.findOneAndUpdate(
          { _id: id },
          { $set: set },
          { returnDocument: 'after' },
        )
      : before;
    if (!after) throw notFound('Idea');
    // The author hears about every step of their idea without having to follow it.
    if (before.state === 'review' && after.state === 'live')
      await this.put(
        id,
        await this.personOf(after),
        { tenantId: after.tenantId, userId: after.authorId },
        { follow: true },
      );
    const fresh = (await this.recount(id)) ?? after;
    const label = `${fresh.ref}: ${[b.state, b.stage && VOICE_STAGE_LABELS[b.stage]].filter(Boolean).join(', ') || 'edited'}`;
    if (desk.scope === 'platform')
      await this.platformAudit.record({
        ctx: desk.ctx,
        action: 'platform.voice_idea_changed',
        target: { type: 'voice_idea', id, label },
        ip,
      });
    else
      await this.audit.record({
        tenantId: desk.ctx.tenantId,
        actorId: desk.ctx.userId,
        action: 'voice.idea_changed',
        target: { type: 'voice_idea', id },
        ip,
        metadata: { change: label },
      });
    this.changed(fresh);
    this.realtimeTeam(fresh);
    if (fresh.state === 'live') {
      if (before.state !== 'live')
        void this.tell(
          fresh,
          [{ tenantId: fresh.tenantId, userId: fresh.authorId }],
          `“${fresh.title}” is now in IdeaSphere`,
        );
      else if (before.stage !== fresh.stage)
        void this.tellFollowers(
          fresh,
          `“${fresh.title}” is now: ${VOICE_STAGE_LABELS[fresh.stage]}`,
        );
    }
    return { item: (await this.items([fresh]))[0]!, before, after: fresh };
  }

  async deskComments(desk: VoiceDesk, id: string, cursor: unknown) {
    return this.commentPage((await this.deskIdea(desk, id))._id, null, cursor);
  }

  async deskComment(
    desk: VoiceDesk,
    id: string,
    body: unknown,
    authorName: string,
  ): Promise<VoiceComment> {
    const b = parse(VoiceCommentSchema, body);
    const idea = await this.deskIdea(desk, id);
    if (idea.state !== 'live') throw new AppError('CONFLICT', 'Approve the idea first');
    const c = await this.saveComment(idea, {
      clientId: b.clientId,
      person: `team:${desk.ctx.tenantId}:${desk.ctx.userId}`,
      tenantId: desk.ctx.tenantId,
      userId: desk.ctx.userId,
      authorName,
      team: true,
      text: b.text,
    });
    void this.tellFollowers(idea, `The team commented on “${idea.title}”`);
    return this.comment(c, null);
  }

  async deskRemoveComment(desk: VoiceDesk, id: string, commentId: string): Promise<void> {
    const idea = await this.deskIdea(desk, id);
    await this.col.comments.deleteOne({ _id: commentId, ideaId: id });
    await this.col.reports.deleteMany({ ideaId: id, commentId });
    await this.recount(id);
    this.changed(idea);
    this.realtimeTeam(idea);
  }

  top(desk: VoiceDesk, limit: number): Promise<VoiceIdeaDoc[]> {
    return this.col.ideas
      .find({ $and: [this.deskFilter(desk), { type: 'idea', state: 'live', votes: { $gt: 0 } }] })
      .sort({ votes: -1, createdAt: -1 })
      .limit(limit)
      .toArray();
  }

  // ── Telling people ──

  private async personOf(i: VoiceIdeaDoc): Promise<string> {
    const [first] = await this.linked.of({ tenantId: i.tenantId, userId: i.authorId });
    return `${first!.tenantId}:${first!.userId}`;
  }

  private async tellFollowers(idea: VoiceIdeaDoc, text: string): Promise<void> {
    const rows = await this.col.people
      .find({ ideaId: idea._id, follow: true }, { projection: { tenantId: 1, userId: 1 } })
      .limit(20_000)
      .toArray();
    await this.tell(idea, rows, text);
  }

  private async tell(
    idea: VoiceIdeaDoc,
    to: { tenantId: string; userId: string }[],
    text: string,
  ): Promise<void> {
    try {
      const s = await this.settings.get(idea.scope === 'all' ? 'platform' : idea.tenantId);
      if (!s.notify.ideas) return;
      const byTenant = new Map<string, string[]>();
      for (const p of to) byTenant.set(p.tenantId, [...(byTenant.get(p.tenantId) ?? []), p.userId]);
      for (const [tenantId, ids] of byTenant)
        for (let i = 0; i < ids.length; i += 500) {
          const part = ids.slice(i, i + 500);
          await this.notifications.notifyEvent(tenantId, part, {
            kind: 'voice_idea',
            key: `voice:${idea._id}`,
            voiceId: idea._id,
            // Never who: an anonymous author must not show up here.
            actorId: part[0]!,
            actorName: 'IdeaSphere',
            preview: text,
            push: {
              title: 'IdeaSphere',
              body: text,
              data: { type: 'work', kind: 'voice_idea', voiceId: idea._id },
            },
          });
        }
    } catch (e) {
      this.log.warn(`idea notice failed: ${(e as Error).message}`);
    }
  }

  private changed(idea: VoiceIdeaDoc): void {
    const e = { area: 'ideas' as const, ideaId: idea._id };
    if (idea.scope === 'org') this.realtime.toTenant(idea.tenantId, 'voice:changed', e);
    else this.realtime.toEveryone('voice:changed', e);
  }

  private realtimeTeam(idea: VoiceIdeaDoc): void {
    const e = { area: 'ideas' as const, ideaId: idea._id };
    if (idea.scope === 'all') this.realtime.toPlatform('voice:changed', e);
    else
      void this.settings
        .team(idea.tenantId)
        .then((ids) =>
          ids.forEach((id) => this.realtime.toUser(idea.tenantId, id, 'voice:changed', e)),
        )
        .catch(() => undefined);
  }

  private async nameOf(tenantId: string, userId: string): Promise<string> {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Former member';
  }
}
