import { Inject, Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateVoiceSchema,
  UpdateMyVoiceSchema,
  VOICE_ISSUES,
  VOICE_KINDS,
  VOICE_KIND_INFO,
  VOICE_SECTIONS,
  VOICE_STATUS_LABELS,
  VOICE_TEMPLATE_DEFAULTS,
  VoiceListQuerySchema,
  VoicePrefsSchema,
  VoiceRatingSchema,
  VoiceReplySchema,
  VoiceUploadSchema,
  featureHelp,
  isVoiceDone,
  notificationLink,
  stripFormatting,
  voiceCategories,
  voiceFileRefusal,
  voiceTemplate,
  type SupportTopic,
  type UploadTicket,
  type VoiceEventKind,
  type VoiceFile,
  type VoiceHome,
  type VoiceKind,
  type VoicePage,
  type VoicePrefs,
  type VoiceRoute,
  type VoiceSide,
  type VoiceStatus,
  type VoiceSubmission,
  type VoiceSummary,
  type VoiceTemplateKind,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { SupportQueryDoc, VoiceFileDoc } from '../database/documents.js';
import { voiceRef } from '../database/migrations/158-your-voice.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { MailerService } from '../mail/mailer.service.js';
import { LinkedIdentity } from '../network/linked-identity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { VoiceIdeasService } from './voice-ideas.service.js';
import { VoiceSettingsService } from './voice-settings.service.js';
import { voiceMail } from './voice.mail.js';

export const VOICE_PAGE = 30;
const REPLIES_MAX = 500;
/** The same words from the same person within this time are the same submission. */
const SAME_WITHIN_MS = 10 * 60_000;
const ACTIVE: VoiceStatus[] = ['open', 'in_progress', 'needs_info', 'answered'];

const TOPIC: Record<VoiceKind, SupportTopic> = {
  question: 'question',
  issue: 'problem',
  idea: 'idea',
  feedback: 'other',
  kudos: 'other',
};

const draftScope = (userId: string) => `voice-draft:${userId}`;

export type NewVoice = ReturnType<typeof CreateVoiceSchema.parse> & { topic?: SupportTopic };
type Event = SupportQueryDoc['events'][number];

/**
 * Your Voice submissions (docs/your-voice.md): sending, following up, tracking and rating one's
 * own, and the parts shared with the team's desk (voice-desk.service.ts) and the Help center's
 * older routes (support/support.service.ts). A submission is only ever read by its author and the
 * team it went to.
 */
@Injectable()
export class VoiceService {
  private readonly log = new Logger('Voice');

  constructor(
    private readonly db: TenantDb,
    private readonly settings: VoiceSettingsService,
    private readonly ideas: VoiceIdeasService,
    private readonly linked: LinkedIdentity,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly mailer: MailerService,
    private readonly mail: AccountMailService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  // ── The person writing ──

  async home(ctx: TenantContext): Promise<VoiceHome> {
    const t = this.db.for(ctx.tenantId);
    const routes = await this.settings.routes(ctx);
    const [user, tenant, rows, standing, ideas, ...rules] = await Promise.all([
      t.users.findOne(
        { _id: ctx.userId },
        { projection: { displayName: 1, email: 1, department: 1, voiceEmail: 1 } },
      ),
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }),
      this.db.supportQueriesAllTenants
        .aggregate<{
          _id: { kind: VoiceKind; done: boolean };
          count: number;
          responses: number;
          unread: number;
        }>([
          { $match: await this.theirs(ctx) },
          {
            $group: {
              _id: { kind: '$kind', done: { $in: ['$status', ['resolved', 'closed']] } },
              count: { $sum: 1 },
              responses: {
                $sum: {
                  $size: {
                    $filter: {
                      input: '$replies',
                      cond: { $ne: ['$$this.side', 'requester'] },
                    },
                  },
                },
              },
              unread: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ['$lastReplySide', ['org', 'platform']] },
                        { $gt: ['$lastReplyAt', '$requesterReadAt'] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      this.settings.standing(ctx),
      this.ideas.visible(ctx),
      ...routes.map((r) => this.settings.rules(ctx, r)),
    ]);
    if (!user) throw notFound('Account');
    const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
    return {
      me: {
        name: user.displayName,
        email: user.email,
        workspace: routes.includes('org') ? (tenant?.name ?? null) : null,
        department: user.department ?? null,
      },
      routes,
      rules: Object.fromEntries(routes.map((r, i) => [r, rules[i]])),
      counts: {
        total: sum((r) => r.count),
        byKind: Object.fromEntries(
          VOICE_KINDS.map((k) => [k, sum((r) => (r._id.kind === k ? r.count : 0))]),
        ) as Record<VoiceKind, number>,
        open: sum((r) => (r._id.done ? 0 : r.count)),
        resolved: sum((r) => (r._id.done ? r.count : 0)),
        responses: sum((r) => r.responses),
        unread: sum((r) => r.unread),
      },
      desk: standing.desk,
      manage: standing.manage,
      deskOpen: standing.desk
        ? await t.support_queries.countDocuments({
            $or: [{ route: 'org' }, { viaOrg: true }],
            status: { $in: ['open', 'in_progress'] },
          })
        : 0,
      ideas,
      prefs: { email: user.voiceEmail !== false },
    };
  }

  /**
   * Someone's own submissions, from their work and their personal account alike: it is one person,
   * and "My Voice" is one list whichever account the app has on screen.
   */
  private async theirs(ctx: TenantContext): Promise<Filter<SupportQueryDoc>> {
    const ids = await this.linked.of(ctx);
    return { $or: ids.map((i) => ({ tenantId: i.tenantId, requesterId: i.userId })) };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<VoicePrefs> {
    const p = parse(VoicePrefsSchema, body);
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { voiceEmail: p.email } });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'voice:changed', { area: 'settings' });
    return p;
  }

  /** A file for a submission or reply that isn't sent yet. Only its uploader can use it. */
  async upload(ctx: TenantContext, body: unknown, route?: VoiceRoute): Promise<UploadTicket> {
    const f = parse(VoiceUploadSchema, body);
    const to = route ?? f.route;
    const { files } = await this.settings.get(this.settings.key(to, ctx.tenantId));
    const refused = voiceFileRefusal(f, files);
    if (refused) throw new AppError('VALIDATION_FAILED', refused, { reason: 'file-rules' });
    return this.attachments.createScopedUpload(ctx, draftScope(ctx.userId), f);
  }

  /** Takes a file out again before sending. */
  async dropUpload(ctx: TenantContext, id: string): Promise<void> {
    const a = await this.db
      .for(ctx.tenantId)
      .attachments.findOne({ _id: id, conversationId: draftScope(ctx.userId) });
    if (a && !a.deletedAt) await this.attachments.erase(ctx.tenantId, a, ctx.userId);
  }

  /** The files a message names, tied to its submission so they can't be used anywhere else. */
  private async claim(
    ctx: TenantContext,
    submissionId: string,
    ids: string[],
  ): Promise<VoiceFileDoc[]> {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return [];
    const t = this.db.for(ctx.tenantId);
    const rows = await t.attachments
      .find({
        _id: { $in: wanted },
        uploaderId: ctx.userId,
        conversationId: { $in: [draftScope(ctx.userId), `voice:${submissionId}`] },
        status: 'ready',
        deletedAt: null,
      })
      .toArray();
    if (rows.length !== wanted.length)
      throw new AppError('VALIDATION_FAILED', 'A file isn’t ready. Add it again.');
    await t.attachments.updateMany(
      { _id: { $in: wanted } },
      { $set: { conversationId: `voice:${submissionId}` } },
    );
    return wanted.map((id) => {
      const a = rows.find((r) => r._id === id)!;
      return {
        tenantId: ctx.tenantId,
        attachmentId: a._id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
      };
    });
  }

  async create(ctx: TenantContext, body: unknown): Promise<VoiceSubmission> {
    return this.view((await this.add(ctx, parse(CreateVoiceSchema, body))).doc);
  }

  async add(ctx: TenantContext, b: NewVoice): Promise<{ doc: SupportQueryDoc; fresh: boolean }> {
    const t = this.db.for(ctx.tenantId);
    const same = await t.support_queries.findOne({
      requesterId: ctx.userId,
      $or: [
        { clientId: b.clientId },
        {
          subject: b.title,
          body: b.body,
          categoryId: b.categoryId,
          createdAt: { $gt: new Date(Date.now() - SAME_WITHIN_MS) },
        },
      ],
    });
    // Sent twice (an offline retry, a double tap): the first one stands.
    if (same) return { doc: same, fresh: false };
    await this.rateLimit.consume('voice_submit', `${ctx.tenantId}:${ctx.userId}`);
    const routes = await this.settings.routes(ctx);
    const route = routes.includes(b.route) ? b.route : 'platform';
    const [rules, user] = await Promise.all([
      this.settings.rules(ctx, route),
      t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1, email: 1 } }),
    ]);
    if (!user) throw notFound('Account');
    if (!rules.canSubmit)
      throw forbidden('This team isn’t taking submissions from your account right now');
    const category = rules.categories.find((c) => c.id === b.categoryId);
    if (!category) throw new AppError('VALIDATION_FAILED', 'Choose one of the categories');
    if (!b.body && category.kind !== 'kudos')
      throw new AppError('VALIDATION_FAILED', 'Add a few words of detail');
    const issue = category.kind === 'issue';
    const share = category.kind === 'idea' || category.kind === 'kudos' ? b.share : 'private';
    const id = newId();
    // Words meant for everyone are checked before anything is saved.
    if (share !== 'private') await this.ideas.check(ctx, [b.title, b.body], id);
    const files = await this.claim(ctx, id, b.attachmentIds);
    const now = new Date();
    const base = {
      _id: id,
      clientId: b.clientId,
      requesterId: ctx.userId,
      kind: category.kind,
      categoryId: category.id,
      subject: b.title,
      body: b.body,
      topic: b.topic ?? TOPIC[category.kind],
      featureId: b.featureId && featureHelp(b.featureId) ? b.featureId : null,
      sectionId: VOICE_SECTIONS.some((s) => s.id === b.sectionId) ? b.sectionId! : null,
      issueType: issue ? (b.issueType ?? null) : null,
      errorText: issue ? b.errorText || null : null,
      device: issue ? (b.device ?? null) : null,
      priority: b.priority,
      escalated: false,
      assigneeId: null,
      files,
      notes: [],
      events: [
        {
          kind: 'submitted' as const,
          side: 'requester' as const,
          byId: ctx.userId,
          byName: user.displayName,
          to: null,
          at: now,
        },
      ],
      share,
      ideaId: null,
      mergedInto: null,
      rating: null,
      viaOrg: false,
      route,
      status: 'open' as const,
      replies: [],
      createdAt: now,
      updatedAt: now,
      lastReplyAt: null,
      lastReplySide: null,
      firstReplyAt: null,
      resolvedAt: null,
      requesterReadAt: now,
      teamReadAt: null,
    };
    for (let tries = 0; ; tries++) {
      const ref = voiceRef(VOICE_KIND_INFO[category.kind].ref);
      try {
        const doc = await t.support_queries.insertOne({
          ...base,
          ref,
          search: [ref, b.title, user.displayName, user.email].join(' ').toLowerCase(),
        });
        const saved = share === 'private' ? doc : await this.syncIdea(doc);
        this.live(saved);
        void this.tellTeam(saved, 'New submission');
        void this.tellAuthor(saved, 'received', ctx.userId, null);
        return { doc: saved, fresh: true };
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        const existing = await t.support_queries.findOne({
          requesterId: ctx.userId,
          clientId: b.clientId,
        });
        if (existing) return { doc: existing, fresh: false };
        if (tries > 4) throw e;
      }
    }
  }

  async mine(ctx: TenantContext, q: unknown): Promise<VoicePage<VoiceSummary>> {
    const f = parse(VoiceListQuerySchema, q ?? {});
    const filter: Filter<SupportQueryDoc> = {};
    if (f.kind) filter.kind = f.kind;
    Object.assign(filter, statusFilter(f.status));
    if (f.q) filter.search = { $regex: escapeRe(f.q.toLowerCase()) } as never;
    return this.page({ $and: [await this.theirs(ctx), filter] }, f.cursor, 'requester');
  }

  /** Newest change first, by a key that doesn't skip or repeat rows while things move. */
  async page(
    filter: Filter<SupportQueryDoc>,
    cursor: string | undefined,
    viewer: 'requester' | 'team',
  ): Promise<VoicePage<VoiceSummary>> {
    const and: Filter<SupportQueryDoc>[] = [filter];
    if (cursor) {
      const [at, id] = cursor.split('_');
      const d = new Date(Number(at));
      if (!id || Number.isNaN(d.getTime()))
        throw new AppError('VALIDATION_FAILED', 'That page is gone. Open the list again.');
      and.push({ $or: [{ updatedAt: { $lt: d } }, { updatedAt: d, _id: { $lt: id } }] });
    }
    const rows = await this.db.supportQueriesAllTenants
      .find({ $and: and } as Filter<SupportQueryDoc>)
      .sort({ updatedAt: -1, _id: -1 })
      .limit(VOICE_PAGE + 1)
      .toArray();
    const page = rows.slice(0, VOICE_PAGE);
    const last = page.at(-1);
    return {
      items: await this.summaries(page, viewer),
      next: rows.length > VOICE_PAGE && last ? `${last.updatedAt.getTime()}_${last._id}` : null,
    };
  }

  private async own(ctx: TenantContext, id: string): Promise<SupportQueryDoc> {
    const doc = await this.db.supportQueriesAllTenants.findOne({
      $and: [{ _id: id }, await this.theirs(ctx)],
    } as Filter<SupportQueryDoc>);
    if (!doc) throw notFound('Submission');
    return doc;
  }

  async get(ctx: TenantContext, id: string): Promise<VoiceSubmission> {
    return this.view(await this.own(ctx, id));
  }

  async read(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const doc = await this.own(ctx, id);
    await this.markRead(doc, 'requesterReadAt');
    return { ok: true };
  }

  async markRead(doc: SupportQueryDoc, field: 'requesterReadAt' | 'teamReadAt'): Promise<void> {
    if (doc[field] && doc[field]! >= doc.updatedAt) return;
    const next = await this.db
      .for(doc.tenantId)
      .support_queries.findOneAndUpdate(
        { _id: doc._id },
        { $set: { [field]: new Date() } as Partial<SupportQueryDoc> },
        { returnDocument: 'after' },
      );
    if (next) this.live(next);
  }

  async reply(ctx: TenantContext, id: string, body: unknown): Promise<VoiceSubmission> {
    const b = parse(VoiceReplySchema, body);
    const doc = await this.own(ctx, id);
    return this.view(await this.addReply(ctx, doc, 'requester', { ...b, needsInfo: false }));
  }

  /** Shared by the author, the team's desk and the Help center's older routes. */
  async addReply(
    ctx: TenantContext,
    doc: SupportQueryDoc,
    side: VoiceSide,
    b: { clientId: string; text: string; attachmentIds: string[]; needsInfo: boolean },
  ): Promise<SupportQueryDoc> {
    // A retried reply (same clientId) is added once.
    if (doc.replies.some((r) => r.clientId === b.clientId)) return doc;
    if (doc.mergedInto)
      throw new AppError('CONFLICT', `This was joined with ${doc.mergedInto.ref}. Reply there.`);
    if (doc.replies.length >= REPLIES_MAX)
      throw new AppError('CONFLICT', 'This conversation is full. Please start a new submission.');
    await this.rateLimit.consume('voice_submit', `reply:${ctx.tenantId}:${ctx.userId}`);
    const files = await this.claim(ctx, doc._id, b.attachmentIds);
    const byName = await this.nameOf(ctx, side);
    const now = new Date();
    // An answer moves it to "answered"; the person writing again puts it back with the team.
    const status: VoiceStatus =
      side !== 'requester'
        ? b.needsInfo
          ? 'needs_info'
          : 'answered'
        : doc.status === 'in_progress'
          ? 'in_progress'
          : 'open';
    const events: Event[] = [{ kind: 'reply', side, byId: ctx.userId, byName, to: null, at: now }];
    if (status !== doc.status)
      events.push({
        kind: 'status',
        side,
        byId: ctx.userId,
        byName,
        to: VOICE_STATUS_LABELS[status],
        at: now,
      });
    const t = this.db.for(doc.tenantId);
    const next = await t.support_queries.findOneAndUpdate(
      { _id: doc._id, 'replies.clientId': { $ne: b.clientId } },
      {
        $push: {
          replies: {
            _id: newId(),
            clientId: b.clientId,
            side,
            authorId: ctx.userId,
            authorName: byName,
            text: b.text,
            files,
            helpful: null,
            createdAt: now,
          },
          events: { $each: events },
        },
        $set: {
          updatedAt: now,
          lastReplyAt: now,
          lastReplySide: side,
          status,
          resolvedAt: null,
          ...(side === 'requester' ? { requesterReadAt: now } : { teamReadAt: now }),
          ...(side !== 'requester' && !doc.firstReplyAt ? { firstReplyAt: now } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (!next) {
      const now2 = await t.support_queries.findOne({ _id: doc._id });
      if (!now2) throw notFound('Submission');
      return now2;
    }
    this.live(next);
    if (side === 'requester') void this.tellTeam(next, 'New follow-up');
    else void this.tellAuthor(next, 'reply', ctx.userId, byName);
    return next;
  }

  /** The author closes or reopens it, or changes their mind about the public copy. */
  async update(ctx: TenantContext, id: string, body: unknown): Promise<VoiceSubmission> {
    const b = parse(UpdateMyVoiceSchema, body);
    let doc = await this.own(ctx, id);
    if (b.status && b.status !== doc.status) {
      if (doc.mergedInto) throw new AppError('CONFLICT', 'This was joined with another submission');
      doc = await this.setStatus(ctx, doc, b.status, 'requester');
    }
    if (b.share && b.share !== doc.share) {
      if (doc.kind !== 'idea' && doc.kind !== 'kudos')
        throw new AppError('VALIDATION_FAILED', 'Only ideas and thank-yous can be made public');
      if (b.share !== 'private') await this.ideas.check(ctx, [doc.subject, doc.body], id);
      doc = (await this.db
        .for(doc.tenantId)
        .support_queries.findOneAndUpdate(
          { _id: id },
          { $set: { share: b.share, updatedAt: new Date() } },
          { returnDocument: 'after' },
        ))!;
      doc = await this.syncIdea(doc);
      this.live(doc);
    }
    return this.view(doc);
  }

  async setStatus(
    ctx: TenantContext,
    doc: SupportQueryDoc,
    status: VoiceStatus,
    side: VoiceSide,
  ): Promise<SupportQueryDoc> {
    const now = new Date();
    const byName = await this.nameOf(ctx, side);
    const next = await this.db.for(doc.tenantId).support_queries.findOneAndUpdate(
      { _id: doc._id },
      {
        $set: {
          status,
          updatedAt: now,
          resolvedAt: isVoiceDone(status) ? (doc.resolvedAt ?? now) : null,
          ...(side === 'requester' ? { requesterReadAt: now } : { teamReadAt: now }),
        },
        $push: {
          events: {
            kind: 'status',
            side,
            byId: ctx.userId,
            byName,
            to: VOICE_STATUS_LABELS[status],
            at: now,
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (!next) throw notFound('Submission');
    this.live(next);
    if (side !== 'requester') void this.tellAuthor(next, 'status', ctx.userId, byName);
    else if (status === 'open') void this.tellTeam(next, 'Reopened');
    return next;
  }

  async rate(ctx: TenantContext, id: string, body: unknown): Promise<VoiceSubmission> {
    const r = parse(VoiceRatingSchema, body);
    const doc = await this.own(ctx, id);
    if (!isVoiceDone(doc.status) || doc.mergedInto)
      throw new AppError('CONFLICT', 'You can rate this once it is resolved');
    const settings = await this.settings.get(this.settings.key(doc.route, doc.tenantId));
    if (!settings.askRating) throw new AppError('CONFLICT', 'Ratings are switched off');
    const now = new Date();
    const next = await this.db.for(doc.tenantId).support_queries.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          rating: {
            stars: r.stars,
            helpful: r.helpful ?? null,
            solved: r.solved ?? null,
            comment: r.comment,
            suggestion: r.suggestion,
            at: now,
          },
        },
        ...(doc.rating
          ? {}
          : {
              $push: {
                events: {
                  kind: 'rated' as const,
                  side: 'requester' as const,
                  byId: ctx.userId,
                  byName: await this.nameOf(ctx, 'requester'),
                  to: `${r.stars} of 5`,
                  at: now,
                },
              },
            }),
      },
      { returnDocument: 'after' },
    );
    if (!next) throw notFound('Submission');
    this.live(next);
    return this.view(next);
  }

  async markHelpful(
    ctx: TenantContext,
    id: string,
    replyId: string,
    body: unknown,
  ): Promise<VoiceSubmission> {
    const helpful = (body as { helpful?: unknown } | null)?.helpful;
    if (typeof helpful !== 'boolean' && helpful !== null)
      throw new AppError('VALIDATION_FAILED', 'Say if it was helpful');
    const doc = await this.own(ctx, id);
    if (!doc.replies.some((r) => r._id === replyId && r.side !== 'requester'))
      throw notFound('Reply');
    const next = await this.db
      .for(doc.tenantId)
      .support_queries.findOneAndUpdate(
        { _id: id, 'replies._id': replyId },
        { $set: { 'replies.$.helpful': helpful } as never },
        { returnDocument: 'after' },
      );
    if (!next) throw notFound('Reply');
    this.live(next);
    return this.view(next);
  }

  // ── Shared with the desk ──

  /** Makes, changes or removes the public copy to match what the author allows. */
  private async syncIdea(doc: SupportQueryDoc): Promise<SupportQueryDoc> {
    const ideaId = await this.ideas.sync(doc);
    if (ideaId === doc.ideaId) return doc;
    return (
      (await this.db
        .for(doc.tenantId)
        .support_queries.findOneAndUpdate(
          { _id: doc._id },
          { $set: { ideaId } },
          { returnDocument: 'after' },
        )) ?? doc
    );
  }

  /** People outside SampConnect's team only ever see "SampConnect team", never a person. */
  async nameOf(ctx: TenantContext, side: VoiceSide): Promise<string> {
    if (side === 'platform') return 'SampConnect support';
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Someone';
  }

  /** Live to the author's devices, the workspace's team if it is theirs, and SampConnect's. */
  live(doc: SupportQueryDoc): void {
    const e = { queryId: doc._id, tenantId: doc.tenantId };
    void this.linked.of({ tenantId: doc.tenantId, userId: doc.requesterId }).then((ids) => {
      for (const i of ids) this.realtime.toUser(i.tenantId, i.userId, 'support:changed', e);
    });
    if (doc.route === 'platform') this.realtime.toPlatform('support:changed', e);
    if (doc.route === 'org' || doc.viaOrg)
      void this.settings
        .team(doc.tenantId)
        .then((ids) => {
          for (const id of ids)
            if (id !== doc.requesterId)
              this.realtime.toUser(doc.tenantId, id, 'support:changed', e);
        })
        .catch((err: Error) => this.log.warn(`live update failed: ${err.message}`));
  }

  /** The workspace's team (or the person looking after it). SampConnect's team has the console. */
  private async tellTeam(doc: SupportQueryDoc, title: string): Promise<void> {
    if (doc.route !== 'org') return;
    try {
      const s = await this.settings.get(doc.tenantId);
      if (!s.notify.team) return;
      const team = await this.settings.team(doc.tenantId);
      const to = (doc.assigneeId && team.includes(doc.assigneeId) ? [doc.assigneeId] : team).filter(
        (id) => id !== doc.requesterId,
      );
      const who = doc.events[0]?.byName ?? null;
      await this.notifications.notifyEvent(doc.tenantId, to, {
        kind: 'voice_new',
        key: `voice:${doc._id}`,
        voiceId: doc._id,
        actorId: doc.requesterId,
        actorName: who,
        preview: `${title}: ${doc.subject}`,
        push: {
          title: `${title} in Your Voice`,
          body: doc.subject,
          data: { type: 'work', kind: 'voice_new', voiceId: doc._id, actorId: doc.requesterId },
        },
      });
    } catch (e) {
      this.log.warn(`team notice failed: ${(e as Error).message}`);
    }
  }

  async tellAuthor(
    doc: SupportQueryDoc,
    what: VoiceTemplateKind,
    actorId: string,
    byName: string | null,
  ): Promise<void> {
    try {
      const s = await this.settings.get(this.settings.key(doc.route, doc.tenantId));
      const status = VOICE_STATUS_LABELS[doc.status];
      const user = await this.db
        .for(doc.tenantId)
        .users.findOne(
          { _id: doc.requesterId },
          { projection: { displayName: 1, email: 1, voiceEmail: 1, status: 1 } },
        );
      if (!user || user.status !== 'active') return;
      const text = voiceTemplate(s.templates[what] || VOICE_TEMPLATE_DEFAULTS[what], {
        name: user.displayName,
        ref: doc.ref,
        title: doc.subject,
        status,
      });
      const kind = what === 'reply' ? 'voice_reply' : 'voice_status';
      if (s.notify[what])
        await this.notifications.notifyEvent(doc.tenantId, [doc.requesterId], {
          kind,
          key: `voice:${doc._id}`,
          voiceId: doc._id,
          // SampConnect's team lives in another organization: never name an unknown account.
          actorId: doc.route === 'platform' ? doc.requesterId : actorId,
          actorName: what === 'received' || !byName ? 'Your Voice' : byName,
          preview: text,
          push: {
            title: 'Your Voice',
            body: text,
            data: { type: 'work', kind, voiceId: doc._id },
          },
        });
      if (
        s.email[what] &&
        user.voiceEmail !== false &&
        (await this.mailer.enabled(doc.tenantId, 'voice'))
      ) {
        const tenant = await this.db.tenants.findOne({ _id: doc.tenantId });
        await this.mailer.deliver(
          doc.tenantId,
          voiceMail({
            to: { name: user.displayName, email: user.email },
            brand: await this.mail.brand(tenant),
            kind: what,
            text,
            ref: doc.ref,
            title: doc.subject,
            status,
            link: `${(this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '')}${notificationLink({ kind, voiceId: doc._id })}`,
          }),
          {
            category: 'voice',
            userId: doc.requesterId,
            retry: true,
            validUntil: new Date(Date.now() + 2 * 86_400_000),
          },
        );
      }
    } catch (e) {
      this.log.warn(`author notice failed: ${(e as Error).message}`);
    }
  }

  // ── Views ──

  async summaries(docs: SupportQueryDoc[], viewer: 'requester' | 'team'): Promise<VoiceSummary[]> {
    const names = await this.names(docs);
    const labels = await this.labels(docs);
    return docs.map((d) => this.summary(d, viewer, names, labels));
  }

  /** Names of the people involved: authors by their workspace, assignees wherever they are. */
  private async names(docs: SupportQueryDoc[]): Promise<Map<string, string>> {
    const ids = [...new Set(docs.flatMap((d) => [d.requesterId, d.assigneeId ?? '']))].filter(
      Boolean,
    );
    if (!ids.length) return new Map();
    const rows = await this.db.raw
      .collection<{ _id: string; displayName: string }>('users')
      .find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  /** Category names, own ones included and switched-off ones too: old submissions keep theirs. */
  private async labels(docs: SupportQueryDoc[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const key of new Set(docs.map((d) => this.settings.key(d.route, d.tenantId)))) {
      const s = await this.settings.get(key);
      for (const c of voiceCategories({ ...s, hiddenCategories: [] }))
        out.set(`${key}:${c.id}`, c.label);
    }
    return out;
  }

  private summary(
    d: SupportQueryDoc,
    viewer: 'requester' | 'team',
    names: Map<string, string>,
    labels: Map<string, string>,
  ): VoiceSummary {
    const last = d.replies.at(-1);
    const newer = (at: Date | null, seen: Date | null) => !!at && (!seen || at > seen);
    return {
      id: d._id,
      ref: d.ref,
      clientId: d.clientId,
      kind: d.kind,
      categoryId: d.categoryId,
      categoryLabel:
        labels.get(`${this.settings.key(d.route, d.tenantId)}:${d.categoryId}`) ?? 'Other',
      title: d.subject,
      excerpt: stripFormatting(d.body).replace(/\s+/g, ' ').slice(0, 180),
      sectionId: d.sectionId,
      route: d.route,
      status: d.status,
      priority: d.priority,
      escalated: viewer === 'team' && d.escalated,
      requesterId: d.requesterId,
      requesterName: names.get(d.requesterId) ?? 'Former member',
      assigneeName: !d.assigneeId
        ? null
        : viewer === 'requester' && d.route === 'platform'
          ? 'SampConnect team'
          : (names.get(d.assigneeId) ?? null),
      replyCount: d.replies.length,
      latestReply: last
        ? {
            side: last.side,
            authorName: last.authorName,
            text: stripFormatting(last.text).replace(/\s+/g, ' ').slice(0, 160),
            createdAt: last.createdAt.toISOString(),
          }
        : null,
      unread:
        viewer === 'requester'
          ? d.lastReplySide !== 'requester' && newer(d.lastReplyAt, d.requesterReadAt)
          : !isVoiceDone(d.status) &&
            newer(
              d.lastReplySide === 'requester' ? d.lastReplyAt : d.lastReplyAt ? null : d.createdAt,
              d.teamReadAt,
            ),
      stars: d.rating?.stars ?? null,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  }

  private async files(list: VoiceFileDoc[] | undefined): Promise<VoiceFile[]> {
    return Promise.all(
      (list ?? []).map(async (f) => ({
        attachmentId: f.attachmentId,
        fileName: f.fileName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        url: (await this.attachments.signedUrlUnchecked(f.tenantId, f.attachmentId))?.url ?? null,
      })),
    );
  }

  async view(
    d: SupportQueryDoc,
    viewer: 'requester' | 'team' = 'requester',
  ): Promise<VoiceSubmission> {
    const settings = await this.settings.get(this.settings.key(d.route, d.tenantId));
    const [summary] = await this.summaries([d], viewer);
    const idea = d.ideaId
      ? await this.db.voice.ideas.findOne({ _id: d.ideaId }, { projection: { state: 1, stage: 1 } })
      : null;
    // What the team does among itself is not the author's business.
    const hidden: VoiceEventKind[] = ['priority', 'category', 'escalated'];
    return {
      ...summary!,
      body: d.body,
      issueType: VOICE_ISSUES.some((i) => i.id === d.issueType) ? d.issueType : null,
      errorText: d.errorText,
      device: d.device,
      featureId: d.featureId,
      files: await this.files(d.files),
      replies: await Promise.all(
        d.replies.map(async (r) => ({
          replyId: r._id,
          side: r.side,
          authorId: viewer === 'requester' && r.side === 'platform' ? '' : r.authorId,
          authorName: r.authorName,
          text: r.text,
          files: await this.files(r.files),
          helpful: r.helpful ?? null,
          createdAt: r.createdAt.toISOString(),
        })),
      ),
      events: d.events
        .filter((e) => viewer === 'team' || !hidden.includes(e.kind))
        .map((e) => ({
          kind: e.kind,
          side: e.side,
          byName: e.byName,
          to:
            e.kind === 'assigned' && viewer === 'requester' && d.route === 'platform'
              ? e.to && 'SampConnect team'
              : e.to,
          at: e.at.toISOString(),
        })),
      share: d.share,
      idea: idea && d.ideaId ? { ideaId: d.ideaId, state: idea.state, stage: idea.stage } : null,
      // The author of a joined duplicate learns its reference, not what is in the other one.
      mergedInto:
        d.mergedInto && viewer === 'requester' ? { id: '', ref: d.mergedInto.ref } : d.mergedInto,
      rating: d.rating ? { ...d.rating, at: d.rating.at.toISOString() } : null,
      canRate: settings.askRating && isVoiceDone(d.status) && !d.mergedInto,
      seenAt: (viewer === 'requester' ? d.teamReadAt : d.requesterReadAt)?.toISOString() ?? null,
      responseTime: settings.responseTime || null,
    };
  }
}

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function statusFilter(s: VoiceStatus | 'active' | 'done' | 'all'): Filter<SupportQueryDoc> {
  if (s === 'all') return {};
  if (s === 'active') return { status: { $in: ACTIVE } };
  if (s === 'done') return { status: { $in: ['resolved', 'closed'] } };
  return { status: s };
}
