import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubPostSchema,
  HUB_ADMIN_KINDS,
  HUB_ANNOUNCEMENTS,
  HUB_FILES_MAX,
  HUB_IDEA_STATES,
  HUB_POST_KIND_INFO,
  HUB_REMIND_EVERY_MS,
  HUB_SCHEDULED_MAX,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  HUB_URGENT_DAYS,
  HubFeedQuerySchema,
  HubIdeaAnswerSchema,
  HubPostActionSchema,
  HubPostMeSchema,
  HubReadersQuerySchema,
  HubSeenSchema,
  PostUploadSchema,
  UpdateHubPostSchema,
  checkPostFile,
  hashtagsOf,
  hubAnnouncement,
  hubCampaignState,
  hubHotness,
  hubPostProblem,
  hubReaction,
  hubScheduleProblem,
  isUrgentAnnouncement,
  type HubFile,
  type HubIdeaView,
  type HubListPage,
  type HubPost,
  type HubReaction,
  type HubReaders,
  type HubRule,
  type HubSocialLink,
  type HubUrgent,
  type WorldEvent,
  type UploadTicket,
} from '@sampledge/contracts';
import type { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { WorldEventsService } from '../calendy/world-events.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { runJob } from '../health/jobs.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubCampaignDoc, HubPostDoc, SocialPostDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ContentPolicyService } from '../posts/content-policy.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';
import { HubGuardService } from './hub-guard.service.js';

const PAGE = 15;
const DAY = 86_400_000;
const PINS_MAX = 3;
const SWEEP_MS = 20_000;
const READERS_PAGE = 50;
/** Popular and Most discussed look back this far, so old favourites don't sit on top for ever. */
const POPULAR_DAYS = 90;

/** Published posts that belong to a campaign: its ideas, and posts with its hashtag while it runs. */
export const campaignPosts = (
  c: Pick<HubCampaignDoc, '_id' | 'hashtag' | 'channelIds' | 'startsAt' | 'endsAt'>,
): Filter<HubPostDoc> =>
  ({
    status: 'published',
    channelId: { $in: c.channelIds },
    publishedAt: { $gte: c.startsAt, ...(c.endsAt ? { $lte: c.endsAt } : {}) },
    $or: [{ campaignId: c._id }, { hashtags: c.hashtag }],
  }) as Filter<HubPostDoc>;

const uploadScope = (userId: string) => `hub:${userId}`;
const NO_COUNTS = { reactions: 0, byReaction: {}, comments: 0, reposts: 0, views: 0 };
const isDuplicate = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/** The parts of a post its words come from, before it is saved. */
type Content = Pick<
  HubPostDoc,
  | 'kind'
  | 'title'
  | 'text'
  | 'media'
  | 'poll'
  | 'peopleIds'
  | 'mentionIds'
  | 'channelIds'
  | 'repostOf'
  | 'announcement'
  | 'target'
  | 'eventId'
  | 'campaignId'
>;
type Parsed = z.output<typeof CreateHubPostSchema>;
/** Still in its author's hands: nobody else has seen it. */
const URGENT_CATEGORIES = HUB_ANNOUNCEMENTS.filter((a) => a.tone === 'urgent').map((a) => a.id);
const unpublished = (p: Pick<HubPostDoc, 'status'>) =>
  p.status === 'draft' || p.status === 'scheduled';
const current = (now = new Date()) =>
  ({
    $or: [{ 'announcement.expiresAt': null }, { 'announcement.expiresAt': { $gt: now } }],
  }) as Filter<HubPostDoc>;

/**
 * The company feed (docs/community-hub.md → The feed). A post lives in one channel and is only
 * ever read through it: every method starts from the channels the caller can read.
 */
@Injectable()
export class HubPostsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('CommunityHub');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly guard: HubGuardService,
    private readonly attachments: AttachmentsService,
    private readonly policy: ContentPolicyService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly world: WorldEventsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call publishDue() directly
    this.timer = setInterval(
      () => void runJob('hub.publishDue', () => this.publishDue()),
      SWEEP_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ─── finding a post ──────────────────────────────────────────────────────

  /** A post the caller can read, with its channel. Drafts and removed posts have few readers. */
  async one(ctx: TenantContext, id: string): Promise<{ post: HubPostDoc; x: Chan }> {
    const post = await this.db.for(ctx.tenantId).hub_posts.findOne({ _id: id });
    if (!post) throw notFound('Post');
    const x = await this.channels.one(ctx, post.channelId).catch(() => {
      throw notFound('Post');
    });
    const mine = post.authorId === ctx.userId;
    if (unpublished(post) && !mine) throw notFound('Post');
    if (post.status === 'removed' && !mine && !x.admin) throw notFound('Post');
    if (post.target && !mine && !x.admin) {
      const teams = post.target.groupIds.length ? await this.channels.teamsOf(ctx) : [];
      const forMe =
        post.target.userIds.includes(ctx.userId) ||
        post.target.groupIds.some((g) => teams.includes(g));
      if (!forMe) throw notFound('Post');
    }
    return { post, x };
  }

  /** A post people can take part in now. */
  async live(ctx: TenantContext, id: string) {
    const r = await this.one(ctx, id);
    if (r.post.status !== 'published') throw notFound('Post');
    if (r.x.c.archivedAt) throw forbidden('This channel is archived');
    return r;
  }

  async get(ctx: TenantContext, id: string): Promise<HubPost> {
    const { post, x } = await this.one(ctx, id);
    return (await this.views(ctx, [post], new Map([[x.c._id, x]])))[0]!;
  }

  async feed(ctx: TenantContext, q: unknown): Promise<HubListPage<HubPost>> {
    const f = parse(HubFeedQuerySchema, q ?? {});
    const t = this.db.for(ctx.tenantId);
    const scope = await this.channels.scope(ctx);
    if (f.channelId && !scope.has(f.channelId)) throw notFound('Channel');
    const readable = f.channelId ? [f.channelId] : [...scope.keys()];
    const and: Filter<HubPostDoc>[] = [];
    if (f.tag) and.push({ hashtags: f.tag.replace(/^#/, '').toLowerCase() });
    if (f.kind) and.push({ kind: f.kind });
    if (f.campaignId) {
      const c = await t.hub_campaigns.findOne({ _id: f.campaignId });
      if (!c || !c.channelIds.some((id) => scope.has(id))) throw notFound('Campaign');
      and.push(campaignPosts(c));
    }
    const forMe = await this.channels.forMe(ctx, scope);

    if (f.view === 'saved') {
      const offset = Number(f.cursor) || 0;
      const saves = await t.hub_saves
        .find({ userId: ctx.userId }, { sort: { at: -1, _id: -1 }, skip: offset, limit: PAGE + 1 })
        .toArray();
      const page = saves.slice(0, PAGE).map((s) => s.postId);
      const rows = await t.hub_posts
        .find({
          $and: [
            ...and,
            forMe,
            { _id: { $in: page }, status: 'published', channelId: { $in: readable } },
          ],
        })
        .toArray();
      rows.sort((a, b) => page.indexOf(a._id) - page.indexOf(b._id));
      return {
        items: await this.views(ctx, rows, scope),
        next: saves.length > PAGE ? String(offset + PAGE) : null,
      };
    }

    let sort: Record<string, 1 | -1> = { publishedAt: -1, _id: -1 };
    let by: 'publishedAt' | 'updatedAt' | null = 'publishedAt';
    let pinned: HubPostDoc[] = [];
    const following = () => readable.filter((id) => this.channels.following(ctx, scope.get(id)!));
    if (f.view === 'drafts' || f.view === 'mine' || f.view === 'scheduled') {
      and.push({
        authorId: ctx.userId,
        channelId: { $in: readable },
        status:
          f.view === 'drafts'
            ? 'draft'
            : f.view === 'scheduled'
              ? 'scheduled'
              : { $in: ['published', 'removed'] },
      });
      if (f.view === 'scheduled') {
        sort = { publishAt: 1, _id: 1 };
        by = null;
      }
      if (f.view === 'drafts') {
        sort = { updatedAt: -1, _id: -1 };
        by = 'updatedAt';
      }
    } else {
      and.push({ status: 'published' }, forMe);
      let ids = readable;
      if (f.view === 'announcements') {
        and.push({ kind: 'notice' });
        if (f.category)
          and.push(
            f.category === 'important'
              ? // Notices from before there were categories.
                { $or: [{ 'announcement.category': 'important' }, { announcement: null }] }
              : { 'announcement.category': f.category },
          );
        if (f.state === 'waiting')
          and.push({ _id: { $in: await this.channels.waiting(ctx, scope) } });
      }
      and.push(
        f.view === 'announcements' && f.state === 'past'
          ? { 'announcement.expiresAt': { $lte: new Date() } }
          : current(),
      );
      if (f.view === 'ideas') {
        and.push({ kind: 'idea' });
        sort = { 'idea.votes': -1, publishedAt: -1, _id: -1 };
        by = null;
      } else if (f.campaignId) and.push({ kind: { $ne: 'idea' } });
      if (f.view === 'following') ids = following();
      if (f.view === 'foryou') {
        const mine = following().filter((id) => scope.get(id)!.follow?.level !== 'muted');
        // Following nothing yet: everything open to them, so the first visit isn't empty.
        ids = mine.length ? mine : readable;
        sort = { hot: -1, _id: -1 };
        by = null;
      }
      if (f.view === 'popular' || f.view === 'discussed') {
        const field = f.view === 'popular' ? 'score' : 'counts.comments';
        and.push({
          [field]: { $gt: 0 },
          publishedAt: { $gt: new Date(Date.now() - POPULAR_DAYS * DAY) },
        } as Filter<HubPostDoc>);
        sort = { [field]: -1, publishedAt: -1, _id: -1 };
        by = null;
      }
      if (f.view === 'important')
        and.push({ $or: [{ kind: 'notice' }, { pinnedAt: { $ne: null } }] });
      if (f.channelId && f.view === 'latest' && !f.tag && !f.kind) {
        if (!f.cursor)
          pinned = await t.hub_posts
            .find(
              {
                $and: [
                  { channelId: f.channelId, status: 'published', pinnedAt: { $ne: null } },
                  forMe,
                  current(),
                ],
              },
              { sort: { pinnedAt: -1 } },
            )
            .toArray();
        and.push({ pinnedAt: null });
      }
      and.push({ channelId: { $in: ids } });
    }

    let skip = 0;
    if (f.cursor && by) {
      const [at, id] = f.cursor.split('_');
      const d = new Date(Number(at));
      if (!id || Number.isNaN(d.getTime()))
        throw new AppError('VALIDATION_FAILED', 'That page is gone. Open the feed again.');
      and.push({
        $or: [{ [by]: { $lt: d } }, { [by]: d, _id: { $lt: id } }],
      } as Filter<HubPostDoc>);
    } else if (f.cursor) skip = Math.min(Number(f.cursor) || 0, 1000);
    const rows = await t.hub_posts.find({ $and: and }, { sort, skip, limit: PAGE + 1 }).toArray();
    const page = rows.slice(0, PAGE);
    const last = page.at(-1);
    return {
      items: await this.views(ctx, [...pinned, ...page], scope),
      next:
        rows.length <= PAGE || !last
          ? null
          : by
            ? `${last[by]!.getTime()}_${last._id}`
            : String(skip + PAGE),
    };
  }

  // ─── writing ─────────────────────────────────────────────────────────────

  async upload(ctx: TenantContext, body: unknown): Promise<UploadTicket> {
    const f = parse(PostUploadSchema, body);
    const bad = checkPostFile(await this.policy.get(), f);
    if (bad) throw new AppError('VALIDATION_FAILED', bad);
    return this.attachments.createScopedUpload(ctx, uploadScope(ctx.userId), f);
  }

  /** Files the caller just uploaded, as a post or the library keeps them. */
  async claim(
    ctx: TenantContext,
    media: { attachmentId: string; alt: string }[],
  ): Promise<HubPostDoc['media']> {
    if (!media.length) return [];
    const ids = media.map((m) => m.attachmentId);
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'The same file is in the post twice');
    const [rows, policy] = await Promise.all([
      this.db
        .for(ctx.tenantId)
        .attachments.find({
          _id: { $in: ids },
          uploaderId: ctx.userId,
          conversationId: uploadScope(ctx.userId),
          status: 'ready',
          deletedAt: null,
        })
        .toArray(),
      this.policy.get(),
    ]);
    return media.map((m) => {
      const a = rows.find((r) => r._id === m.attachmentId);
      if (!a) throw new AppError('VALIDATION_FAILED', 'A file isn’t ready. Add it again.');
      const bad = checkPostFile(policy, a);
      if (bad) throw new AppError('VALIDATION_FAILED', bad);
      return {
        attachmentId: a._id,
        alt: m.alt,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
      };
    });
  }

  /**
   * Everything a published post must meet; drafts may be half done. Answers with the community
   * rule a moderator should look at, if any.
   */
  private async assertReady(
    ctx: TenantContext,
    id: string,
    x: Chan,
    c: Content,
    at?: Date,
  ): Promise<HubRule | null> {
    if (c.kind === 'idea') await this.ideaPlace(ctx, c.campaignId ?? null, x);
    else if (!this.channels.can(ctx, x).post)
      throw forbidden(
        x.c.archivedAt
          ? 'This channel is archived'
          : x.limited
            ? 'A moderator stopped you from posting here'
            : 'You can’t post in this channel',
      );
    if (HUB_ADMIN_KINDS.includes(c.kind) && !x.powers.announce)
      throw forbidden(
        x.admin
          ? 'Only the people who manage Community Hub can post an announcement'
          : 'Only the people who run this channel can post an announcement',
      );
    if (isUrgentAnnouncement(c.announcement?.category) && !x.powers.urgent)
      throw forbidden('Only the people who manage Community Hub can send an urgent notice');
    const until = c.announcement?.expiresAt;
    if (until && until.getTime() <= (at ?? new Date()).getTime())
      throw new AppError('VALIDATION_FAILED', 'The announcement would end before it goes out');
    const problem = hubPostProblem({
      ...c,
      files: c.media.length,
      people: c.peopleIds.length,
      repost: !!c.repostOf,
      event: !!c.eventId,
    });
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    await this.safety.check(ctx, {
      surface: 'post',
      texts: [c.title, c.text, ...(c.poll?.options ?? []), ...c.media.map((m) => m.alt)],
      files: c.media.map((m) => ({ name: m.fileName, type: m.mimeType, size: m.sizeBytes })),
      target: { type: 'submission', id },
    });
    return this.guard.check(ctx, [
      c.title,
      c.text,
      ...(c.poll?.options ?? []),
      ...c.media.flatMap((m) => [m.alt, m.fileName]),
    ]);
  }

  /** The campaign an idea is for, while it takes ideas from this person in this channel. */
  private async ideaPlace(
    ctx: TenantContext,
    campaignId: string | null,
    x: Chan,
  ): Promise<HubCampaignDoc> {
    const c = campaignId
      ? await this.db.for(ctx.tenantId).hub_campaigns.findOne({ _id: campaignId })
      : null;
    if (!c || c.channelIds[0] !== x.c._id) throw notFound('Campaign');
    if (!this.mayShareIdea(ctx, x))
      throw forbidden(
        x.limited ? 'A moderator stopped you from posting here' : 'You can’t share an idea here',
      );
    if (!c.ideas) throw new AppError('CONFLICT', 'This campaign doesn’t collect ideas');
    const state = hubCampaignState(c);
    if (state !== 'running')
      throw new AppError(
        'CONFLICT',
        state === 'over' ? 'This campaign is over' : 'This campaign hasn’t started yet',
      );
    return c;
  }

  /** Ideas are welcome from everyone who can read the channel, also where only admins post. */
  mayShareIdea(ctx: TenantContext, x: Chan): boolean {
    return !x.c.archivedAt && !x.limited && (!!x.role || ctx.role !== 'guest');
  }

  /** The channels a post names that its author can open. */
  private async named(ctx: TenantContext, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const scope = await this.channels.scope(ctx);
    return [...new Set(ids)].filter((id) => scope.has(id));
  }

  /** The people named in a post who can really read it. */
  private async readers(
    ctx: TenantContext,
    x: Chan,
    ids: string[],
    target: HubPostDoc['target'] = null,
  ) {
    if (!ids.length) return [];
    const { canRead } = await this.channels.audience(ctx.tenantId, x, {
      target,
      authorId: ctx.userId,
    });
    return [...new Set(ids)].filter(canRead);
  }

  /** The announcement as it is kept, and who it is for. */
  private async announcementOf(ctx: TenantContext, x: Chan, a: Parsed['announcement']) {
    const v = a ?? { category: 'general' as const, expiresAt: null, mustAck: false, target: null };
    let target: HubPostDoc['target'] = null;
    if (v.target) {
      const groupIds = [...new Set(v.target.groupIds)];
      const found = groupIds.length
        ? await this.db.for(ctx.tenantId).member_groups.countDocuments({ _id: { $in: groupIds } })
        : 0;
      if (found !== groupIds.length)
        throw new AppError('VALIDATION_FAILED', 'One of the teams no longer exists');
      const userIds = await this.readers(ctx, x, v.target.userIds);
      if (!groupIds.length && !userIds.length)
        throw new AppError('VALIDATION_FAILED', 'Nobody you chose can see this channel');
      target = { groupIds, userIds };
    }
    return {
      announcement: {
        category: v.category,
        expiresAt: v.expiresAt ? new Date(v.expiresAt) : null,
        mustAck: v.mustAck,
        remindedAt: null,
      },
      target,
    };
  }

  /** An event a post may show: one the author organizes, or whose organizer lets others share it. */
  private async eventFor(ctx: TenantContext, id: string | null): Promise<string | null> {
    if (!id) return null;
    const e = (await this.world.some(ctx, [id])).get(id);
    if (!e) throw notFound('Event');
    if (!e.canEdit && !e.options.sharing)
      throw forbidden('Its organizer keeps this event from being shared');
    return id;
  }

  /** The moment a post is planned for, once it is sure it can wait until then. */
  private async planned(ctx: TenantContext, at: string | null): Promise<Date | null> {
    if (!at) return null;
    const when = new Date(at);
    const bad = hubScheduleProblem(when);
    if (bad) throw new AppError('VALIDATION_FAILED', bad);
    const n = await this.db
      .for(ctx.tenantId)
      .hub_posts.countDocuments({ authorId: ctx.userId, status: 'scheduled' });
    if (n >= HUB_SCHEDULED_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can have up to ${HUB_SCHEDULED_MAX} scheduled posts`,
      );
    return when;
  }

  private pollOf(p: z.output<typeof CreateHubPostSchema>['poll'], live: boolean) {
    return (
      p && {
        options: p.options,
        multiple: p.multiple,
        days: p.days,
        closesAt: live && p.days ? new Date(Date.now() + p.days * DAY) : null,
      }
    );
  }

  /** What a repost may point at: something the caller can read, from an open channel. */
  private async shareable(ctx: TenantContext, id: string): Promise<HubPostDoc> {
    const { post, x } = await this.live(ctx, id);
    if (post.target) throw forbidden('This announcement is only for the people it was sent to');
    if (x.c.kind !== 'channel_public')
      throw forbidden('Posts from a private channel stay in that channel');
    // Sharing a plain share means sharing what it shows.
    return post.repostOf && !post.title && !post.text && !post.media.length
      ? this.shareable(ctx, post.repostOf)
      : post;
  }

  async create(ctx: TenantContext, body: unknown): Promise<HubPost> {
    const b = parse(CreateHubPostSchema, body);
    const t = this.db.for(ctx.tenantId);
    const sent = () => t.hub_posts.findOne({ authorId: ctx.userId, clientId: b.clientId });
    // Sent twice (an offline retry, a double tap): the first one stands.
    const same = await sent();
    if (same) return this.get(ctx, same._id);
    const x = await this.channels.one(ctx, b.channelId);
    await this.rateLimit.consume('hub_post', `${ctx.tenantId}:${ctx.userId}`);
    const original = b.repostOf ? await this.shareable(ctx, b.repostOf) : null;
    const id = newId();
    const now = new Date();
    const when = b.draft ? null : await this.planned(ctx, b.publishAt);
    const waits = b.draft || !!when;
    const notice =
      b.kind === 'notice'
        ? await this.announcementOf(ctx, x, b.announcement)
        : { announcement: null, target: null };
    if (b.kind === 'idea') {
      if (when) throw new AppError('VALIDATION_FAILED', 'An idea can’t be scheduled');
      await this.ideaPlace(ctx, b.campaignId, x);
    }
    const content: Content = {
      ...notice,
      campaignId: b.kind === 'idea' ? b.campaignId : null,
      eventId: b.kind === 'event' ? await this.eventFor(ctx, b.eventId) : null,
      kind: b.kind,
      title: b.title,
      text: b.text,
      media: await this.claim(ctx, b.media),
      poll: b.kind === 'poll' ? this.pollOf(b.poll, !waits) : null,
      peopleIds: b.kind === 'appreciation' ? await this.readers(ctx, x, b.peopleIds) : [],
      mentionIds: await this.readers(ctx, x, b.mentionIds, notice.target),
      channelIds: await this.named(ctx, b.channelIds),
      repostOf: original?._id ?? null,
    };
    const rule = b.draft ? null : await this.assertReady(ctx, id, x, content, when ?? undefined);
    let post: HubPostDoc;
    try {
      post = await t.hub_posts.insertOne({
        _id: id,
        clientId: b.clientId,
        channelId: b.channelId,
        authorId: ctx.userId,
        ...content,
        ...(b.kind === 'idea' ? { idea: { votes: 0, state: 'new' as const, answer: '' } } : {}),
        status: b.draft ? 'draft' : when ? 'scheduled' : 'published',
        publishAt: when,
        failed: null,
        hashtags: hashtagsOf(`${b.title}\n${b.text}`),
        commentsOn: b.comments,
        pinnedAt: null,
        counts: { ...NO_COUNTS },
        score: 0,
        hot: waits ? 0 : hubHotness(NO_COUNTS, now),
        createdAt: now,
        updatedAt: now,
        publishedAt: waits ? null : now,
        editedAt: null,
        removed: null,
      });
    } catch (e) {
      if (!isDuplicate(e)) throw e;
      return this.get(ctx, (await sent())!._id);
    }
    if (waits) this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
    else await this.wentOut(ctx, post, x, rule);
    return this.get(ctx, id);
  }

  /** After a post is published: counts, everyone's screens, and the people it concerns. */
  private async wentOut(ctx: TenantContext, post: HubPostDoc, x: Chan, rule: HubRule | null) {
    if (rule) await this.guard.flag(ctx, x, post, null, rule);
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    this.channels.changed(x, {
      area: 'post',
      channelId: post.channelId,
      postId: post._id,
      list: true,
    });
    void this.tellReaders(ctx, post, x).catch((e) =>
      this.log.warn(`post ${post._id} not announced: ${String(e)}`),
    );
  }

  private async tellReaders(ctx: TenantContext, post: HubPostDoc, x: Chan) {
    const [a, person] = await Promise.all([
      this.channels.audience(ctx.tenantId, x, post),
      this.channels.people(ctx, [ctx.userId]),
    ]);
    const name = person(ctx.userId).name;
    const where = x.c.name ?? 'a channel';
    const words = post.title || post.text || (post.media.length ? 'Shared files' : 'Shared a post');
    const base = { preview: words, channelId: post.channelId, postId: post._id };
    const told = new Set([ctx.userId]);
    const urgent = isUrgentAnnouncement(post.announcement?.category);
    const always = urgent || !!post.announcement?.mustAck;
    const send = async (
      kind: 'hub_mention' | 'hub_repost' | 'hub_notice' | 'hub_post' | 'hub_idea',
      ids: Iterable<string>,
      title: string,
      body: string,
    ) => {
      // What is urgent or must be confirmed also reaches people who muted the channel.
      const to = [...ids].filter((id) => !told.has(id) && (a.level(id) !== 'muted' || always));
      for (const id of to) told.add(id);
      await this.channels.tell(ctx, to, {
        ...base,
        kind,
        key: `hub:post:${post._id}`,
        title,
        body,
        urgent,
      });
    };
    await send(
      'hub_mention',
      [...post.mentionIds, ...post.peopleIds].filter(a.canRead),
      name,
      post.kind === 'appreciation' ? `Thanked you in ${where}` : `Mentioned you in ${where}`,
    );
    if (post.repostOf) {
      const original = await this.db
        .for(ctx.tenantId)
        .hub_posts.findOne({ _id: post.repostOf }, { projection: { authorId: 1 } });
      if (original && a.canRead(original.authorId))
        await send('hub_repost', [original.authorId], name, `Shared your post in ${where}`);
    }
    const loud = [...a.followers];
    if (post.kind === 'idea') {
      // Only the person behind the campaign: a hundred ideas aren't a hundred pop-ups for all.
      const c = await this.db.for(ctx.tenantId).hub_campaigns.findOne({ _id: post.campaignId! });
      if (c && a.canRead(c.ownerId))
        await send('hub_idea', [c.ownerId], `${name} · ${c.title}`, `New idea: ${words}`);
    } else if (post.kind === 'notice')
      await send(
        'hub_notice',
        loud.filter((id) => a.level(id) !== 'mentions' || always || !!post.target),
        `${hubAnnouncement(post.announcement?.category ?? 'important').label} · ${where}`,
        words.slice(0, 200),
      );
    else
      await send(
        'hub_post',
        loud.filter((id) => a.level(id) === 'all'),
        `${name} in ${where}`,
        words.slice(0, 200),
      );
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(UpdateHubPostSchema, body);
    const { post, x } = await this.one(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const mine = post.authorId === ctx.userId;
    const { pinned, publish, closePoll, expiresAt, publishAt, ...words } = b;
    const rewrites = Object.keys(words).length > 0;
    if ((rewrites || publish || publishAt !== undefined) && !mine)
      throw forbidden('Only its author can change a post');
    if (pinned !== undefined || closePoll || expiresAt !== undefined) {
      if (!(mine && pinned === undefined) && !x.admin)
        throw forbidden('Only the people who run this channel can do that');
      if (pinned !== undefined && !x.powers.pin)
        throw forbidden('Only the people who manage Community Hub can keep posts on top');
      if (post.status !== 'published') throw notFound('Post');
    }
    if (post.status === 'removed') throw forbidden('This post was removed');
    if (x.c.archivedAt) throw forbidden('This channel is archived');
    const draft = unpublished(post);
    if (publish && !draft) return this.get(ctx, id);
    if (expiresAt !== undefined && !post.announcement)
      throw new AppError('VALIDATION_FAILED', 'Only an announcement can end');
    if (
      !draft &&
      (b.channelId ||
        b.kind ||
        b.poll ||
        b.peopleIds ||
        b.media ||
        b.announcement ||
        b.eventId ||
        publishAt)
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'Once a post is out, only its words and comments setting can change',
      );

    if (b.comments && post.commentsHeld && !x.admin)
      throw forbidden('A moderator turned off the comments of this post');

    const to =
      b.channelId && b.channelId !== post.channelId ? await this.channels.one(ctx, b.channelId) : x;
    const kind = b.kind ?? post.kind;
    if ((kind === 'idea') !== (post.kind === 'idea') || (kind === 'idea' && publishAt))
      throw new AppError('VALIDATION_FAILED', 'Ideas are shared inside their campaign');
    const kept = new Map(post.media.map((m) => [m.attachmentId, m]));
    const notice =
      kind !== 'notice'
        ? { announcement: null, target: null }
        : draft && (b.announcement !== undefined || !post.announcement || to !== x)
          ? await this.announcementOf(
              ctx,
              to,
              b.announcement ?? (post.announcement ? inputOf(post) : null),
            )
          : { announcement: post.announcement ?? null, target: post.target ?? null };
    if (expiresAt !== undefined && notice.announcement)
      notice.announcement = {
        ...notice.announcement,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      };
    const content: Content = {
      ...notice,
      campaignId: post.campaignId ?? null,
      eventId:
        kind !== 'event'
          ? null
          : b.eventId !== undefined && b.eventId !== post.eventId
            ? await this.eventFor(ctx, b.eventId)
            : (post.eventId ?? null),
      kind,
      title: b.title ?? post.title,
      text: b.text ?? post.text,
      media: b.media ? await this.claim(ctx, b.media) : post.media,
      poll: kind !== 'poll' ? null : b.poll !== undefined ? this.pollOf(b.poll, false) : post.poll,
      peopleIds:
        kind === 'appreciation' ? await this.readers(ctx, to, b.peopleIds ?? post.peopleIds) : [],
      mentionIds: b.mentionIds
        ? await this.readers(ctx, to, b.mentionIds, notice.target)
        : post.mentionIds,
      channelIds: b.channelIds ? await this.named(ctx, b.channelIds) : (post.channelIds ?? []),
      repostOf: post.repostOf,
    };
    // An author who can no longer post here can still correct or hide their words, not add new.
    const status = publish
      ? ('published' as const)
      : draft && publishAt !== undefined
        ? publishAt
          ? ('scheduled' as const)
          : ('draft' as const)
        : post.status;
    const when =
      status !== 'scheduled'
        ? null
        : publishAt
          ? await this.planned(ctx, publishAt)
          : (post.publishAt ?? null);
    let rule: HubRule | null = null;
    if (publish || status === 'scheduled')
      rule = await this.assertReady(ctx, id, to, content, when ?? undefined);
    else if (!draft && (b.title !== undefined || b.text !== undefined)) {
      const problem = hubPostProblem({
        ...content,
        files: content.media.length,
        people: content.peopleIds.length,
        repost: !!content.repostOf,
        event: !!content.eventId,
      });
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      await this.safety.check(ctx, {
        surface: 'post',
        texts: [content.title, content.text],
        target: { type: 'submission', id },
      });
      if (content.title !== post.title || content.text !== post.text)
        rule = await this.guard.check(ctx, [content.title, content.text]);
    }
    if (pinned && !post.pinnedAt) {
      const pins = await t.hub_posts.countDocuments({
        channelId: post.channelId,
        pinnedAt: { $ne: null },
        ...current(),
      });
      if (pins >= PINS_MAX)
        throw new AppError(
          'VALIDATION_FAILED',
          `A channel can have ${PINS_MAX} pinned posts. Unpin one first.`,
        );
    }
    const now = new Date();
    const edited =
      !draft && (content.title !== post.title || content.text !== post.text) ? now : post.editedAt;
    if (closePoll && content.poll) content.poll = { ...content.poll, closesAt: now };
    if (publish && content.poll?.days)
      content.poll = {
        ...content.poll,
        closesAt: new Date(now.getTime() + content.poll.days * DAY),
      };
    const saved = await t.hub_posts.findOneAndUpdate(
      // Published on another device meanwhile: that one stands.
      { _id: id, status: post.status },
      {
        $set: {
          ...content,
          channelId: to.c._id,
          hashtags: hashtagsOf(`${content.title}\n${content.text}`),
          commentsOn: b.comments ?? post.commentsOn,
          commentsHeld: b.comments ? false : !!post.commentsHeld,
          updatedAt: now,
          editedAt: edited,
          ...(pinned === undefined ? {} : { pinnedAt: pinned ? (post.pinnedAt ?? now) : null }),
          ...(draft ? { status, publishAt: when, failed: null } : {}),
          ...(publish ? { publishedAt: now, hot: hubHotness(NO_COUNTS, now) } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (saved) {
      if (b.media)
        for (const m of kept.keys())
          if (!content.media.some((n) => n.attachmentId === m)) await this.dropFile(ctx, m);
      if (publish) await this.wentOut(ctx, saved, to, rule);
      else if (draft) this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
      else {
        if (rule) await this.guard.flag(ctx, x, saved, null, rule);
        this.channels.changed(x, {
          area: 'post',
          channelId: post.channelId,
          postId: id,
          ...(pinned === undefined && expiresAt === undefined ? {} : { list: true }),
        });
      }
    }
    return this.get(ctx, id);
  }

  /**
   * A company post that is out on social media, shown to the people who follow the channel
   * (docs/company-social.md). It is posted once, as its author, with the rights they have now.
   */
  async fromSocial(p: SocialPostDoc): Promise<void> {
    const t = this.db.for(p.tenantId);
    const ctx = await this.asAuthor({ tenantId: p.tenantId, authorId: p.userId });
    if (!ctx || !p.hubChannelId) return;
    const x = await this.channels.one(ctx, p.hubChannelId);
    const id = newId();
    const now = new Date();
    const tags = p.hashtags.map((h) => `#${h.replace(/^#/, '')}`).join(' ');
    const text = [p.caption, p.link && !p.caption.includes(p.link) ? p.link : '', tags]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, HUB_TEXT_MAX);
    const files = await t.attachments
      .find({ _id: { $in: p.media.map((m) => m.attachmentId) }, status: 'ready', deletedAt: null })
      .toArray();
    const content: Content = {
      kind: 'update',
      title: p.title.slice(0, HUB_TITLE_MAX),
      text,
      media: p.media.slice(0, HUB_FILES_MAX).flatMap((m) => {
        const a = files.find((f) => f._id === m.attachmentId);
        return a
          ? {
              attachmentId: a._id,
              alt: '',
              fileName: a.fileName,
              mimeType: a.mimeType,
              sizeBytes: a.sizeBytes,
              width: a.width ?? m.width,
              height: a.height ?? m.height,
            }
          : [];
      }),
      poll: null,
      peopleIds: [],
      mentionIds: [],
      channelIds: [],
      repostOf: null,
      announcement: null,
      target: null,
      eventId: null,
      campaignId: null,
    };
    const rule = await this.assertReady(ctx, id, x, content);
    let post: HubPostDoc;
    try {
      post = await t.hub_posts.insertOne({
        _id: id,
        clientId: `social:${p._id}`,
        channelId: x.c._id,
        authorId: ctx.userId,
        ...content,
        socialPostId: p._id,
        status: 'published',
        publishAt: null,
        failed: null,
        hashtags: hashtagsOf(`${content.title}\n${text}`),
        commentsOn: true,
        pinnedAt: null,
        counts: { ...NO_COUNTS },
        score: 0,
        hot: hubHotness(NO_COUNTS, now),
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        editedAt: null,
        removed: null,
      });
    } catch (e) {
      if (isDuplicate(e)) return;
      throw e;
    }
    await t.social_posts.updateOne({ _id: p._id }, { $set: { hubPostId: id } });
    await this.wentOut(ctx, post, x, rule);
  }

  /** Where these posts are on social media. */
  private async socialLinks(ctx: TenantContext, posts: HubPostDoc[]) {
    const ids = posts.flatMap((p) => p.socialPostId ?? []);
    const out = new Map<string, HubSocialLink[]>();
    if (!ids.length) return out;
    const t = this.db.for(ctx.tenantId);
    const rows = await t.social_deliveries
      .find({ postId: { $in: ids }, status: 'published' }, { sort: { publishedAt: 1 } })
      .toArray();
    const accounts = new Map(
      (
        await t.social_accounts
          .find({ _id: { $in: rows.map((d) => d.accountId) } }, { projection: { name: 1 } })
          .toArray()
      ).map((a) => [a._id, a.name]),
    );
    for (const d of rows)
      out.set(d.postId, [
        ...(out.get(d.postId) ?? []),
        { platform: d.platform, account: accounts.get(d.accountId) ?? '', url: d.remoteUrl },
      ]);
    return out;
  }

  /** For the company page: what matters now in channels everyone can open. */
  async featured(ctx: TenantContext, scope: Map<string, Chan>): Promise<HubPost[]> {
    const open = [...scope.values()].filter(
      (x) => x.c.kind === 'channel_public' && !x.c.archivedAt,
    );
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_posts.find(
        {
          $and: [
            { kind: 'notice', status: 'published', channelId: { $in: open.map((x) => x.c._id) } },
            {
              $or: [
                { pinnedAt: { $ne: null } },
                { 'announcement.category': { $in: ['important', 'emergency'] } },
              ],
            },
            await this.channels.forMe(ctx, scope),
            current(),
          ],
        } as Filter<HubPostDoc>,
        { sort: { publishedAt: -1, _id: -1 }, limit: 3 },
      )
      .toArray();
    return this.views(ctx, rows, scope);
  }

  /** The clock: scheduled posts whose moment has come (every 20 s; tests call it directly). */
  async publishDue(now = new Date()): Promise<number> {
    const posts = this.db.raw.collection<HubPostDoc>('hub_posts');
    let done = 0;
    for (;;) {
      // Claimed one at a time, so two servers never publish the same post twice.
      const p = await posts.findOneAndUpdate(
        { status: 'scheduled', publishAt: { $lte: now } },
        {
          $set: {
            status: 'draft',
            publishAt: null,
            failed: 'It was interrupted. Please post it again.',
            updatedAt: new Date(),
          },
        },
        { sort: { publishAt: 1 }, returnDocument: 'before' },
      );
      if (!p) return done;
      const ctx = await this.asAuthor(p);
      if (!ctx) continue;
      const about = {
        key: `hub:planned:${p._id}`,
        preview: p.title || p.text || HUB_POST_KIND_INFO[p.kind].label,
        channelId: p.channelId,
        postId: p._id,
        system: true,
      };
      const name =
        (await this.db.for(p.tenantId).conversations.findOne({ _id: p.channelId }))?.name ??
        'Community Hub';
      try {
        await this.update(ctx, p._id, { publish: true });
        done++;
        void this.channels.tell(ctx, [p.authorId], {
          ...about,
          kind: 'hub_published',
          title: name,
          body: 'Your scheduled post is out',
        });
      } catch (e) {
        const failed = e instanceof AppError ? e.message : 'Something went wrong on our side';
        if (!(e instanceof AppError)) this.log.error(`scheduled post ${p._id}: ${String(e)}`);
        await posts.updateOne({ _id: p._id, status: 'draft' }, { $set: { failed } });
        this.channels.changedForMe(ctx, { area: 'post', postId: p._id, list: true });
        void this.channels.tell(ctx, [p.authorId], {
          ...about,
          kind: 'hub_failed',
          title: name,
          body: `Your scheduled post didn’t go out: ${failed}`,
        });
      }
    }
  }

  /** The author as they are today: with the role they have now, or not at all when they left. */
  async asAuthor(p: Pick<HubPostDoc, 'tenantId' | 'authorId'>): Promise<TenantContext | null> {
    const t = this.db.for(p.tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId: p.authorId }),
      t.users.findOne({ _id: p.authorId, status: 'active' }, { projection: { _id: 1 } }),
    ]);
    return m && u
      ? {
          tenantId: p.tenantId,
          userId: p.authorId,
          sessionId: 'hub',
          deviceId: 'hub',
          role: m.role,
          workspaceId: m.workspaceId,
        }
      : null;
  }

  // ─── who read an announcement ────────────────────────────────────────────

  /** An announcement whose readers the caller may follow up on. */
  private async tracked(ctx: TenantContext, id: string) {
    const { post, x } = await this.live(ctx, id);
    if (post.kind !== 'notice') throw notFound('Announcement');
    if (post.authorId !== ctx.userId && !x.admin)
      throw forbidden('Only its author and the people who run this channel can see who read it');
    const t = this.db.for(ctx.tenantId);
    const [a, views, acks] = await Promise.all([
      this.channels.audience(ctx.tenantId, x, post),
      t.hub_views.find({ postId: id }).toArray(),
      t.hub_acks.find({ postId: id }).toArray(),
    ]);
    const asked = new Set([...a.followers].filter((u) => u !== post.authorId));
    const of = (rows: { userId: string; at: Date }[]) =>
      new Map(rows.filter((r) => asked.has(r.userId)).map((r) => [r.userId, r.at]));
    return { post, x, asked, read: of(views), confirmed: of(acks) };
  }

  async readersOf(ctx: TenantContext, id: string, q: unknown): Promise<HubReaders> {
    const f = parse(HubReadersQuerySchema, q ?? {});
    const { post, asked, read, confirmed } = await this.tracked(ctx, id);
    const from = f.list === 'read' ? read : f.list === 'confirmed' ? confirmed : null;
    const not = f.list === 'waiting' ? confirmed : read;
    const ids = from ? [...from.keys()] : [...asked].filter((u) => !not.has(u));
    const offset = Number(f.cursor) || 0;
    const rows = await this.db
      .for(ctx.tenantId)
      .users.find(
        {
          _id: { $in: ids },
          ...(f.q
            ? { displayName: { $regex: f.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
            : {}),
        },
        { sort: { displayName: 1, _id: 1 }, skip: offset, limit: READERS_PAGE + 1 },
      )
      .toArray();
    const last = post.announcement?.remindedAt;
    const again = last ? last.getTime() + HUB_REMIND_EVERY_MS : 0;
    return {
      items: rows.slice(0, READERS_PAGE).map((u) => ({
        ...this.channels.toPerson(u),
        at: from?.get(u._id)?.toISOString() ?? null,
      })),
      next: rows.length > READERS_PAGE ? String(offset + READERS_PAGE) : null,
      counts: { asked: asked.size, read: read.size, confirmed: confirmed.size },
      mustAck: !!post.announcement?.mustAck,
      remindAgainAt: again > Date.now() ? new Date(again).toISOString() : null,
    };
  }

  /** Tells the ones who still have to confirm (or read) it. */
  async remind(ctx: TenantContext, id: string): Promise<{ sent: number }> {
    const { post, x, asked, read, confirmed } = await this.tracked(ctx, id);
    const until = post.announcement?.expiresAt;
    if (until && until.getTime() <= Date.now())
      throw new AppError('CONFLICT', 'This announcement is over');
    const mustAck = !!post.announcement?.mustAck;
    const to = [...asked].filter((u) => !(mustAck ? confirmed : read).has(u));
    if (!to.length) return { sent: 0 };
    const now = new Date();
    const mine = await this.db.for(ctx.tenantId).hub_posts.updateOne(
      {
        _id: id,
        $or: [
          { 'announcement.remindedAt': null },
          { 'announcement.remindedAt': { $lte: new Date(now.getTime() - HUB_REMIND_EVERY_MS) } },
        ],
      } as Filter<HubPostDoc>,
      {
        $set: (post.announcement
          ? { 'announcement.remindedAt': now }
          : {
              announcement: {
                category: 'important',
                expiresAt: null,
                mustAck: false,
                remindedAt: now,
              },
            }) as never,
      },
    );
    if (!mine.matchedCount)
      throw new AppError('CONFLICT', 'A reminder went out within the last hour');
    const words = post.title || post.text;
    await this.channels.tell(ctx, to, {
      kind: 'hub_remind',
      key: `hub:remind:${id}:${now.getTime()}`,
      preview: words,
      title: `Reminder · ${x.c.name ?? 'Channel'}`,
      body: mustAck ? `Please confirm: ${words.slice(0, 160)}` : words.slice(0, 200),
      channelId: post.channelId,
      postId: id,
    });
    return { sent: to.length };
  }

  /** The author deletes it for good; someone who runs the channel takes it down. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { post, x } = await this.one(ctx, id);
    if (post.authorId === ctx.userId) return this.erase(ctx, post, x);
    if (!x.admin) throw forbidden();
    await this.takeDown(ctx, post, x, { reason: '' });
  }

  private async erase(ctx: TenantContext, post: HubPostDoc, x: Chan) {
    const t = this.db.for(ctx.tenantId);
    const postId = post._id;
    const answers = await t.hub_comments
      .find(
        {
          postId,
          $or: [{ 'media.0': { $exists: true } }, { 'hidden.media.0': { $exists: true } }],
        } as never,
        { projection: { media: 1, hidden: 1 } },
      )
      .toArray();
    await t.hub_posts.deleteMany({ _id: postId });
    for (const c of [
      t.hub_comments,
      t.hub_reactions,
      t.hub_saves,
      t.hub_votes,
      t.hub_views,
      t.hub_acks,
      t.hub_reports,
    ] as { deleteMany(f: { postId: string }): Promise<unknown> }[])
      await c.deleteMany({ postId });
    // The files of a social media post stay with that post.
    if (!post.socialPostId) for (const m of post.media) await this.dropFile(ctx, m.attachmentId);
    for (const c of answers)
      for (const m of [...(c.media ?? []), ...(c.hidden?.media ?? [])])
        await this.dropFile(ctx, m.attachmentId);
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    if (unpublished(post))
      return this.channels.changedForMe(ctx, { area: 'post', postId, list: true });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.post_deleted',
      target: { type: 'hub_post', id: postId },
      metadata: { channelId: post.channelId },
    });
    this.channels.changed(x, { area: 'post', channelId: post.channelId, postId, list: true });
  }

  /**
   * Out of sight for everyone but its author and moderators, with who did it and why. `hidden`:
   * only until somebody decides. `auto`: the workspace's own rules did it, not the caller.
   */
  async takeDown(
    ctx: TenantContext,
    post: HubPostDoc,
    x: Chan,
    o: { reason: string; hidden?: boolean; auto?: boolean },
  ) {
    const waits = post.status === 'removed' && !!post.removed?.hidden;
    if (post.status !== 'published' && !(waits && !o.hidden)) return;
    const byName = o.auto
      ? 'Community rules'
      : (await this.channels.people(ctx, [ctx.userId]))(ctx.userId).name;
    const byId = o.auto ? '' : ctx.userId;
    const r = await this.db.for(ctx.tenantId).hub_posts.updateOne(
      { _id: post._id, status: post.status },
      {
        $set: {
          status: 'removed',
          pinnedAt: null,
          updatedAt: new Date(),
          removed: { byId, byName, reason: o.reason, at: new Date(), hidden: !!o.hidden },
        },
      },
    );
    if (!r.modifiedCount) return;
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    await this.guard.log(ctx, {
      action: o.hidden ? 'hide' : 'remove',
      target: 'post',
      channelId: post.channelId,
      postId: post._id,
      userId: post.authorId,
      excerpt: post.title || post.text,
      reason: o.reason,
      auto: o.auto,
    });
    this.channels.changed(x, {
      area: 'post',
      channelId: post.channelId,
      postId: post._id,
      list: true,
    });
    const said = o.hidden
      ? 'Your post is hidden until a moderator decides'
      : 'Your post was removed';
    void this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_removed',
      key: `hub:${o.hidden ? 'hidden' : 'removed'}:${post._id}`,
      preview: o.reason || post.title || post.text,
      title: x.c.name ?? 'Channel',
      body: o.reason ? `${said}: ${o.reason}` : said,
      channelId: post.channelId,
      postId: post._id,
      // A report did it: who reported is never named.
      ...(o.auto ? { system: true } : {}),
    });
  }

  /** Back in the channel, where it was. */
  async bringBack(ctx: TenantContext, post: HubPostDoc, x: Chan, reason: string) {
    if (post.status !== 'removed') return;
    const r = await this.db
      .for(ctx.tenantId)
      .hub_posts.updateOne(
        { _id: post._id, status: 'removed' },
        { $set: { status: 'published', removed: null, updatedAt: new Date() } },
      );
    if (!r.modifiedCount) return;
    if (post.repostOf) await this.recount(ctx, post.repostOf);
    await this.guard.log(ctx, {
      action: 'restore',
      target: 'post',
      channelId: post.channelId,
      postId: post._id,
      userId: post.authorId,
      excerpt: post.title || post.text,
      reason,
    });
    const at = { channelId: post.channelId, postId: post._id };
    this.channels.changed(x, { area: 'post', ...at, list: true });
    void this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_removed',
      key: `hub:back:${post._id}:${Date.now()}`,
      preview: post.title || post.text,
      title: x.c.name ?? 'Channel',
      body: 'Your post is back',
      ...at,
    });
  }

  /** What a moderator does with a post. */
  async moderate(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(HubPostActionSchema, body);
    const { post, x } = await this.one(ctx, id);
    if (!x.admin) throw forbidden('Only the people who run this channel can do that');
    if (x.c.archivedAt) throw forbidden('This channel is archived');
    if (b.action === 'restore') await this.bringBack(ctx, post, x, b.reason);
    else if (b.action === 'hide' || b.action === 'remove')
      await this.takeDown(ctx, post, x, { reason: b.reason, hidden: b.action === 'hide' });
    if (b.action === 'hide' || b.action === 'remove' || b.action === 'restore')
      await this.guard.acted(ctx, x, post, null, b.action, b.reason);
    else {
      const on = b.action === 'comments_on';
      if (post.status !== 'published') throw notFound('Post');
      if (post.commentsOn !== on) {
        await this.db
          .for(ctx.tenantId)
          .hub_posts.updateOne(
            { _id: id },
            { $set: { commentsOn: on, commentsHeld: !on, updatedAt: new Date() } },
          );
        await this.guard.log(ctx, {
          action: b.action,
          target: 'post',
          channelId: post.channelId,
          postId: id,
          userId: post.authorId,
          excerpt: post.title || post.text,
          reason: b.reason,
        });
        this.channels.changed(x, { area: 'post', channelId: post.channelId, postId: id });
      }
    }
    return this.get(ctx, id);
  }

  /** Gone for good, unless a post or a channel's library still shows it. */
  async dropFile(ctx: TenantContext, attachmentId: string) {
    const t = this.db.for(ctx.tenantId);
    const [a, used, answered, kept] = await Promise.all([
      t.attachments.findOne({ _id: attachmentId }),
      t.hub_posts.countDocuments({ 'media.attachmentId': attachmentId } as Filter<HubPostDoc>),
      t.hub_comments.countDocuments({
        $or: [
          { 'media.attachmentId': attachmentId },
          { 'hidden.media.attachmentId': attachmentId },
        ],
      } as never),
      t.hub_library.countDocuments({ 'source.attachmentId': attachmentId } as never),
    ]);
    if (a && !a.deletedAt && !used && !answered && !kept)
      await this.attachments.erase(ctx.tenantId, a, ctx.userId);
  }

  // ─── taking part ─────────────────────────────────────────────────────────

  async setMe(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(HubPostMeSchema, body);
    const { post, x } = await this.live(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const me = { postId: id, userId: ctx.userId };
    if ((b.vote !== undefined || b.reaction) && !this.channels.can(ctx, x).react)
      throw forbidden('A moderator suspended you from this channel');
    await this.rateLimit.consume('hub_engage', `${ctx.tenantId}:${ctx.userId}`);
    if (b.saved === false) await t.hub_saves.deleteMany(me);
    if (b.saved) await upsert(() => t.hub_saves.updateOne(me, onInsert(me), { upsert: true }));
    if (b.saved !== undefined)
      this.channels.changedForMe(ctx, { area: 'post', postId: id, list: true });
    if (b.vote !== undefined) await this.vote(ctx, post, b.vote);
    if (b.ack) {
      if (!post.announcement?.mustAck)
        throw new AppError('VALIDATION_FAILED', 'This post doesn’t ask to be confirmed');
      await upsert(() => t.hub_acks.updateOne(me, onInsert(me), { upsert: true }));
      await this.viewed(ctx, post);
      const e = { area: 'post' as const, channelId: post.channelId, postId: id };
      this.channels.changedForMe(ctx, { ...e, list: true });
      this.channels.changedFor(ctx.tenantId, post.authorId, e);
    }
    if (b.reaction !== undefined) {
      const key = { targetId: id, userId: ctx.userId };
      const had = await t.hub_reactions.findOne(key);
      if (b.reaction === null) await t.hub_reactions.deleteMany(key);
      else
        await upsert(() =>
          t.hub_reactions.updateOne(
            key,
            {
              $set: { reaction: b.reaction!, at: new Date() },
              $setOnInsert: { ...key, postId: id, channelId: post.channelId } as never,
            },
            { upsert: true },
          ),
        );
      await this.recount(ctx, id);
      if (b.reaction && !had) void this.tellReaction(ctx, post, x, b.reaction);
    }
    if (b.vote !== undefined || b.reaction !== undefined)
      this.channels.changed(x, { area: 'post', channelId: post.channelId, postId: id });
    return this.get(ctx, id);
  }

  private async tellReaction(ctx: TenantContext, post: HubPostDoc, x: Chan, r: HubReaction) {
    if (post.authorId === ctx.userId) return;
    const [a, person] = await Promise.all([
      this.channels.audience(ctx.tenantId, x, post),
      this.channels.people(ctx, [ctx.userId]),
    ]);
    const level = a.level(post.authorId);
    if (level === 'muted' || level === 'mentions' || !a.canRead(post.authorId)) return;
    const words = post.title || post.text || HUB_POST_KIND_INFO[post.kind].label;
    await this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_reaction',
      key: `hub:react:${post._id}:${ctx.userId}`,
      preview: `${hubReaction(r)!.emoji} ${words}`,
      title: person(ctx.userId).name,
      body: `Reacted ${hubReaction(r)!.emoji} to your post`,
      channelId: post.channelId,
      postId: post._id,
    });
  }

  private async voteIdea(ctx: TenantContext, post: HubPostDoc, on: boolean) {
    const t = this.db.for(ctx.tenantId);
    const c = await t.hub_campaigns.findOne({ _id: post.campaignId ?? '' });
    if (!c?.voting || hubCampaignState(c) !== 'running')
      throw new AppError('CONFLICT', 'Voting is closed');
    if (post.authorId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t vote for your own idea');
    const me = { postId: post._id, userId: ctx.userId };
    if (!on) await t.hub_votes.deleteMany(me);
    else {
      const r = await upsert(() =>
        t.hub_votes.updateOne(
          me,
          {
            $setOnInsert: {
              ...me,
              channelId: post.channelId,
              campaignId: c._id,
              choices: [0],
              at: new Date(),
            } as never,
          },
          { upsert: true },
        ),
      );
      // Counted after it is in, so two devices at once can't get past the limit.
      if (r?.upsertedCount && c.votesEach && (await this.votesUsed(ctx, c._id)) > c.votesEach) {
        await t.hub_votes.deleteMany(me);
        throw new AppError(
          'CONFLICT',
          `You have ${c.votesEach} ${c.votesEach === 1 ? 'vote' : 'votes'} in this campaign. Take one back first.`,
        );
      }
    }
    const votes = await t.hub_votes.countDocuments({ postId: post._id });
    await t.hub_posts.updateOne({ _id: post._id }, { $set: { 'idea.votes': votes } as never });
  }

  /** The caller's votes on ideas of this campaign that are still there. */
  async votesUsed(ctx: TenantContext, campaignId: string): Promise<number> {
    const t = this.db.for(ctx.tenantId);
    const mine = await t.hub_votes.find({ campaignId, userId: ctx.userId }).toArray();
    return mine.length
      ? t.hub_posts.countDocuments({
          _id: { $in: mine.map((v) => v.postId) },
          status: 'published',
        })
      : 0;
  }

  /** What came of an idea, from the people who run its channel. */
  async answerIdea(ctx: TenantContext, id: string, body: unknown): Promise<HubPost> {
    const b = parse(HubIdeaAnswerSchema, body);
    const { post, x } = await this.live(ctx, id);
    if (post.kind !== 'idea') throw notFound('Idea');
    if (!x.admin) throw forbidden('Only the people who run this channel can do that');
    if (b.answer)
      await this.safety.check(ctx, {
        surface: 'comment',
        texts: [b.answer],
        target: { type: 'submission', id },
      });
    const had = post.idea;
    if (had?.state === b.state && had.answer === b.answer) return this.get(ctx, id);
    await this.db.for(ctx.tenantId).hub_posts.updateOne(
      { _id: id },
      {
        $set: { 'idea.state': b.state, 'idea.answer': b.answer, updatedAt: new Date() } as never,
      },
    );
    this.channels.changed(x, { area: 'post', channelId: post.channelId, postId: id });
    const state = HUB_IDEA_STATES.find((s) => s.id === b.state)!.label;
    void this.channels.tell(ctx, [post.authorId], {
      kind: 'hub_idea',
      key: `hub:idea:${id}:${Date.now()}`,
      preview: b.answer || state,
      title: `Your idea: ${post.title}`,
      body: b.answer ? `${state}. ${b.answer.slice(0, 160)}` : state,
      channelId: post.channelId,
      postId: id,
    });
    return this.get(ctx, id);
  }

  private async vote(ctx: TenantContext, post: HubPostDoc, picked: number[]) {
    if (post.kind === 'idea') return this.voteIdea(ctx, post, picked.length > 0);
    const poll = post.poll;
    if (!poll) throw new AppError('VALIDATION_FAILED', 'This post has no poll');
    if (poll.closesAt && poll.closesAt.getTime() <= Date.now())
      throw new AppError('CONFLICT', 'This poll is closed');
    const choices = [...new Set(picked)].sort((a, b) => a - b);
    if (choices.some((c) => c >= poll.options.length) || (!poll.multiple && choices.length > 1))
      throw new AppError('VALIDATION_FAILED', 'Choose one of the options');
    const votes = this.db.for(ctx.tenantId).hub_votes;
    const me = { postId: post._id, userId: ctx.userId };
    if (!choices.length) await votes.deleteMany(me);
    else
      await upsert(() =>
        votes.updateOne(
          me,
          {
            $set: { choices, at: new Date() },
            $setOnInsert: { ...me, channelId: post.channelId } as never,
          },
          { upsert: true },
        ),
      );
  }

  /** Posts that were on screen. One view per person, never the author's own. */
  async seen(ctx: TenantContext, body: unknown): Promise<void> {
    const { postIds } = parse(HubSeenSchema, body);
    const t = this.db.for(ctx.tenantId);
    const scope = await this.channels.scope(ctx);
    const rows = await t.hub_posts
      .find(
        {
          _id: { $in: postIds },
          status: 'published',
          authorId: { $ne: ctx.userId },
          channelId: { $in: [...scope.keys()] },
          ...(await this.channels.forMe(ctx, scope)),
        },
        { projection: { _id: 1, authorId: 1, channelId: 1, announcement: 1 } },
      )
      .toArray();
    for (const p of rows) await this.viewed(ctx, p);
    const urgent = rows.find((p) => isUrgentAnnouncement(p.announcement?.category));
    if (urgent) this.channels.changedForMe(ctx, { area: 'urgent', postId: urgent._id });
  }

  /** Urgent announcements for this person that they haven't read, or confirmed when it asks. */
  async urgent(ctx: TenantContext): Promise<HubUrgent> {
    const t = this.db.for(ctx.tenantId);
    const scope = await this.channels.scope(ctx);
    const followed = [...scope.values()].filter((x) => this.channels.following(ctx, x));
    const rows = await t.hub_posts
      .find(
        {
          kind: 'notice',
          status: 'published',
          'announcement.category': { $in: URGENT_CATEGORIES },
          authorId: { $ne: ctx.userId },
          channelId: { $in: [...scope.keys()] },
          $and: [
            {
              $or: [
                { target: null, channelId: { $in: followed.map((x) => x.c._id) } },
                { 'target.userIds': ctx.userId },
                { 'target.groupIds': { $in: await this.channels.teamsOf(ctx) } },
              ],
            },
            {
              $or: [
                { 'announcement.expiresAt': { $gt: new Date() } },
                {
                  'announcement.expiresAt': null,
                  publishedAt: { $gt: new Date(Date.now() - HUB_URGENT_DAYS * DAY) },
                },
              ],
            },
          ],
        } as Filter<HubPostDoc>,
        { sort: { publishedAt: -1 }, limit: 20 },
      )
      .toArray();
    if (!rows.length) return { items: [] };
    const mine = { userId: ctx.userId, postId: { $in: rows.map((p) => p._id) } };
    const [views, acks] = await Promise.all([
      t.hub_views.find(mine).toArray(),
      t.hub_acks.find(mine).toArray(),
    ]);
    const done = (p: HubPostDoc) =>
      (p.announcement?.mustAck ? acks : views).some((r) => r.postId === p._id);
    return {
      items: await this.views(
        ctx,
        rows.filter((p) => !done(p)),
        scope,
      ),
    };
  }

  private async viewed(
    ctx: TenantContext,
    post: Pick<HubPostDoc, '_id' | 'authorId' | 'channelId'>,
  ) {
    if (post.authorId === ctx.userId) return;
    const t = this.db.for(ctx.tenantId);
    const me = { postId: post._id, userId: ctx.userId };
    const row = onInsert({ ...me, channelId: post.channelId });
    const r = await upsert(() => t.hub_views.updateOne(me, row, { upsert: true }));
    if (r?.upsertedCount)
      await t.hub_posts.updateOne({ _id: post._id }, { $inc: { 'counts.views': 1 } as never });
  }

  /** Numbers come from the rows themselves, so they can't drift. */
  async recount(ctx: Pick<TenantContext, 'tenantId'>, id: string): Promise<void> {
    const t = this.db.for(ctx.tenantId);
    const [post, reactions, comments, reposts] = await Promise.all([
      t.hub_posts.findOne({ _id: id }, { projection: { publishedAt: 1 } }),
      t.hub_reactions
        .aggregate<{ _id: HubReaction; n: number }>([
          { $match: { targetId: id } },
          { $group: { _id: '$reaction', n: { $sum: 1 } } },
        ])
        .toArray(),
      t.hub_comments.countDocuments({ postId: id, goneAt: null }),
      t.hub_posts.countDocuments({ repostOf: id, status: 'published' }),
    ]);
    if (!post) return;
    const total = reactions.reduce((n, r) => n + r.n, 0);
    await t.hub_posts.updateOne(
      { _id: id },
      {
        $set: {
          'counts.reactions': total,
          'counts.byReaction': Object.fromEntries(reactions.map((r) => [r._id, r.n])),
          'counts.comments': comments,
          'counts.reposts': reposts,
          score: total + 2 * comments + 3 * reposts,
          hot: post.publishedAt
            ? hubHotness({ reactions: total, comments, reposts }, post.publishedAt)
            : 0,
        } as never,
      },
    );
  }

  // ─── posts as the apps show them ─────────────────────────────────────────

  async views(
    ctx: TenantContext,
    posts: HubPostDoc[],
    scope: Map<string, Chan>,
    nested = false,
  ): Promise<HubPost[]> {
    if (!posts.length) return [];
    const t = this.db.for(ctx.tenantId);
    const ids = posts.map((p) => p._id);
    const polls = posts.filter((p) => p.poll).map((p) => p._id);
    const ideas = posts.filter((p) => p.kind === 'idea');
    const mine = { userId: ctx.userId, postId: { $in: ids } };
    const eventIds = posts.flatMap((p) => p.eventId ?? []);
    const mustAck = posts.filter((p) => p.announcement?.mustAck).map((p) => p._id);
    const quoted = nested ? [] : posts.flatMap((p) => p.repostOf ?? []);
    const [
      person,
      urls,
      reactions,
      saves,
      reports,
      votes,
      originals,
      events,
      acks,
      asked,
      targets,
      socials,
      campaigns,
      ideaVotes,
    ] = await Promise.all([
      this.channels.people(
        ctx,
        posts.flatMap((p) => [p.authorId, ...p.peopleIds, ...p.mentionIds]),
      ),
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        posts.flatMap((p) => p.media.map((m) => m.attachmentId)),
      ),
      t.hub_reactions.find({ userId: ctx.userId, targetId: { $in: ids } }).toArray(),
      t.hub_saves.find(mine).toArray(),
      t.hub_reports.find({ reporterId: ctx.userId, targetId: { $in: ids } }).toArray(),
      polls.length ? t.hub_votes.find({ postId: { $in: polls } }).toArray() : [],
      quoted.length
        ? t.hub_posts.find({ _id: { $in: quoted }, status: 'published' }).toArray()
        : [],
      this.world.some(ctx, eventIds).catch(() => new Map<string, WorldEvent>()),
      mustAck.length
        ? t.hub_acks.find({ userId: ctx.userId, postId: { $in: mustAck } }).toArray()
        : [],
      mustAck.length ? this.channels.waiting(ctx, await this.channels.scope(ctx)) : [],
      this.targetNames(ctx, posts),
      this.socialLinks(ctx, posts),
      ideas.length
        ? t.hub_campaigns.find({ _id: { $in: ideas.map((p) => p.campaignId ?? '') } }).toArray()
        : [],
      ideas.length
        ? t.hub_votes
            .find({ userId: ctx.userId, postId: { $in: ideas.map((p) => p._id) } })
            .toArray()
        : [],
    ]);
    const campaignOf = new Map(campaigns.map((c) => [c._id, c]));
    const votedFor = new Set(ideaVotes.map((v) => v.postId));
    const acked = new Set(acks.map((a) => a.postId));
    const waits = new Set(asked);
    // A shared post shows only to people who can read the channel it came from.
    const missing = originals.map((o) => o.channelId).filter((id) => !scope.has(id));
    const wide = missing.length ? await this.channels.scope(ctx) : scope;
    const names = posts.flatMap((p) => p.channelIds ?? []);
    const readable = names.every((id) => wide.has(id)) ? wide : await this.channels.scope(ctx);
    const shown = await this.views(
      ctx,
      originals.filter((o) => wide.has(o.channelId)),
      wide,
      true,
    );
    const quote = new Map(shown.map((p) => [p.postId, p]));
    const reaction = new Map(reactions.map((r) => [r.targetId, r.reaction]));
    const saved = new Set(saves.map((s) => s.postId));
    const reported = new Set(reports.map((r) => r.targetId));
    return posts.map((p): HubPost => {
      const x = scope.get(p.channelId)!;
      const can = this.channels.can(ctx, x);
      const own = p.authorId === ctx.userId;
      const live = p.status === 'published' && !x.c.archivedAt;
      return {
        postId: p._id,
        clientId: p.clientId,
        channel: this.channels.brief(x),
        author: person(p.authorId),
        kind: p.kind,
        status: p.status,
        publishAt: p.publishAt?.toISOString() ?? null,
        failed: own ? (p.failed ?? null) : null,
        announcement:
          p.kind === 'notice'
            ? {
                category: p.announcement?.category ?? 'important',
                expiresAt: p.announcement?.expiresAt?.toISOString() ?? null,
                expired: !!p.announcement?.expiresAt && p.announcement.expiresAt <= new Date(),
                mustAck: !!p.announcement?.mustAck,
                ack: acked.has(p._id) ? 'done' : waits.has(p._id) ? 'waiting' : 'none',
                target: p.target ? targets(p.target, own || x.admin) : null,
              }
            : null,
        event: (p.eventId && events.get(p.eventId)) || null,
        eventGone: !!p.eventId && !events.has(p.eventId),
        title: p.title,
        text: p.text,
        media: p.media.map((m): HubFile => ({ ...m, url: urls.get(m.attachmentId)?.url ?? null })),
        poll:
          p.poll &&
          this.pollView(
            ctx,
            p.poll,
            votes.filter((v) => v.postId === p._id),
          ),
        people: p.peopleIds.map(person),
        mentions: p.mentionIds.map(person),
        channels: (p.channelIds ?? []).flatMap((id) => {
          const to = readable.get(id);
          return to ? [{ channelId: id, name: to.c.name ?? 'Channel' }] : [];
        }),
        hashtags: p.hashtags,
        repost: (p.repostOf && quote.get(p.repostOf)) || null,
        repostGone: !nested && !!p.repostOf && !quote.has(p.repostOf),
        idea:
          p.kind === 'idea'
            ? this.ideaView(p, campaignOf.get(p.campaignId ?? ''), votedFor.has(p._id), {
                vote: live && can.react && !own,
                answer: live && x.admin,
              })
            : null,
        social: p.socialPostId ? (socials.get(p.socialPostId) ?? []) : null,
        pinned: !!p.pinnedAt,
        createdAt: p.createdAt.toISOString(),
        publishedAt: p.publishedAt?.toISOString() ?? null,
        editedAt: p.editedAt?.toISOString() ?? null,
        counts: p.counts,
        me: {
          reaction: reaction.get(p._id) ?? null,
          saved: saved.has(p._id),
          mine: own,
          reported: reported.has(p._id),
        },
        can: {
          comment: live && p.commentsOn && can.comment,
          react: live && can.react,
          edit: own && p.status !== 'removed' && !x.c.archivedAt,
          delete: own || (x.admin && p.status === 'published'),
          pin: can.pin && live,
          repost: live && x.c.kind === 'channel_public' && !p.target,
          keep: live && can.post && !p.target && p.media.length > 0,
          readers: live && p.kind === 'notice' && (own || x.admin),
          moderate: x.admin && !x.c.archivedAt && (live || p.status === 'removed'),
        },
        commentsOn: p.commentsOn,
        removed: p.removed && {
          byName: p.removed.byName,
          reason: p.removed.reason,
          at: p.removed.at.toISOString(),
          hidden: !!p.removed.hidden,
        },
      };
    });
  }

  /** The teams an announcement is for, by name, and how many people were chosen one by one. */
  private async targetNames(ctx: TenantContext, posts: HubPostDoc[]) {
    const ids = [...new Set(posts.flatMap((p) => p.target?.groupIds ?? []))];
    const rows = ids.length
      ? await this.db
          .for(ctx.tenantId)
          .member_groups.find({ _id: { $in: ids } }, { projection: { name: 1 } })
          .toArray()
      : [];
    const name = new Map(rows.map((g) => [g._id, g.name]));
    return (t: NonNullable<HubPostDoc['target']>, full: boolean) => ({
      names: t.groupIds.flatMap((g) => name.get(g) ?? []),
      people: t.userIds.length,
      ...(full ? t : {}),
    });
  }

  private ideaView(
    p: HubPostDoc,
    c: HubCampaignDoc | undefined,
    voted: boolean,
    can: { vote: boolean; answer: boolean },
  ): HubIdeaView {
    return {
      campaignId: p.campaignId ?? '',
      campaign: c?.title ?? null,
      state: p.idea?.state ?? 'new',
      answer: p.idea?.answer ?? '',
      votes: p.idea?.votes ?? 0,
      voted,
      canVote: can.vote && !!c?.voting && hubCampaignState(c) === 'running',
      canAnswer: can.answer,
    };
  }

  private pollView(
    ctx: TenantContext,
    poll: NonNullable<HubPostDoc['poll']>,
    votes: { userId: string; choices: number[] }[],
  ): NonNullable<HubPost['poll']> {
    const mine = votes.find((v) => v.userId === ctx.userId)?.choices ?? [];
    const closed = !!poll.closesAt && poll.closesAt.getTime() <= Date.now();
    const show = closed || mine.length > 0;
    return {
      options: poll.options.map((text, i) => ({
        text,
        votes: show ? votes.filter((v) => v.choices.includes(i)).length : null,
      })),
      multiple: poll.multiple,
      closesAt: poll.closesAt?.toISOString() ?? null,
      closed,
      voters: votes.length,
      mine,
    };
  }
}

/** What was kept, as the app would send it again. */
const inputOf = (p: HubPostDoc): Parsed['announcement'] =>
  p.announcement
    ? {
        category: p.announcement.category,
        expiresAt: p.announcement.expiresAt?.toISOString() ?? null,
        mustAck: p.announcement.mustAck,
        target: p.target ?? null,
      }
    : null;

const onInsert = (key: Record<string, string>) => ({
  $setOnInsert: { ...key, at: new Date() } as never,
});

/** Two devices at once: the unique index lets one through, and the other already has its wish. */
async function upsert<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (e) {
    if (!isDuplicate(e)) throw e;
    return null;
  }
}
