import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubCampaignSchema,
  HubCampaignListSchema,
  UpdateHubCampaignSchema,
  hubCampaignState,
  todayIn,
  type HubCampaign,
  type HubCampaignCounts,
  type HubCampaignList,
  type HubCampaignResults,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { HubCampaignDoc, HubPostDoc, SocialPostDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { CompanySocialService } from './company-social.service.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';
import { HubGuardService } from './hub-guard.service.js';
import { HubPostsService, campaignPosts } from './hub-posts.service.js';

const PAGE = 12;
const SWEEP_MS = 60_000;
const MIN_LENGTH_MS = 3_600_000;
/** A hashtag can come back years later; older company posts don't belong to this campaign. */
const SOCIAL_BEFORE_MS = 60 * 86_400_000;

interface Took {
  userId: string;
  at: Date;
}
interface Activity {
  posts: Pick<HubPostDoc, '_id' | 'authorId' | 'kind' | 'publishedAt' | 'counts' | 'idea'>[];
  took: Took[];
  counts: HubCampaignCounts;
}

/**
 * Campaigns (docs/community-hub.md → Campaigns): a goal, a hashtag and some channels. Posts
 * with the hashtag and the ideas people share belong to it; the numbers are counted from them.
 * The company's posts on social media with the same hashtag stand next to them, in their own
 * numbers.
 */
@Injectable()
export class HubCampaignsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('CommunityHub');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly guard: HubGuardService,
    private readonly company: CompanySocialService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call started() directly
    this.timer = setInterval(() => void runJob('hub.campaigns', () => this.started()), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ─── reading ─────────────────────────────────────────────────────────────

  /** A campaign with a channel the caller can open. */
  private async one(ctx: TenantContext, id: string) {
    const [c, scope] = await Promise.all([
      this.db.for(ctx.tenantId).hub_campaigns.findOne({ _id: id }),
      this.channels.scope(ctx),
    ]);
    if (!c || !c.channelIds.some((x) => scope.has(x))) throw notFound('Campaign');
    return { c, scope };
  }

  private async run(ctx: TenantContext, id: string) {
    const r = await this.one(ctx, id);
    if (!r.scope.get(r.c.channelIds[0]!)?.admin)
      throw forbidden('Only the people who run its first channel can do that');
    return r;
  }

  async get(ctx: TenantContext, id: string): Promise<HubCampaign> {
    const { c, scope } = await this.one(ctx, id);
    return (await this.views(ctx, [c], scope))[0]!;
  }

  async list(ctx: TenantContext, q: unknown): Promise<HubCampaignList> {
    const f = parse(HubCampaignListSchema, q ?? {});
    const scope = await this.channels.scope(ctx);
    if (f.channelId && !scope.has(f.channelId)) throw notFound('Channel');
    const now = new Date();
    const offset = Number(f.cursor) || 0;
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_campaigns.find(
        {
          channelIds: { $in: f.channelId ? [f.channelId] : [...scope.keys()] },
          ...(f.state === 'over'
            ? { endsAt: { $lte: now, $ne: null } }
            : { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }),
        } as Filter<HubCampaignDoc>,
        {
          sort: f.state === 'over' ? { endsAt: -1, _id: -1 } : { startsAt: -1, _id: -1 },
          skip: offset,
          limit: PAGE + 1,
        },
      )
      .toArray();
    return {
      items: await this.views(ctx, rows.slice(0, PAGE), scope),
      next: rows.length > PAGE ? String(offset + PAGE) : null,
      canCreate: [...scope.values()].some((x) => x.admin && !x.c.archivedAt),
    };
  }

  /** Running now, for the panel beside the feed. */
  async running(ctx: TenantContext): Promise<HubCampaign[]> {
    const scope = await this.channels.scope(ctx);
    const now = new Date();
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_campaigns.find({
        channelIds: { $in: [...scope.keys()] },
        startsAt: { $lte: now },
        $or: [{ endsAt: null }, { endsAt: { $gt: now } }],
      } as Filter<HubCampaignDoc>)
      .toArray();
    const end = (c: HubCampaignDoc) => c.endsAt?.getTime() ?? Infinity;
    rows.sort((a, b) => (end(a) === end(b) ? 0 : end(a) - end(b)));
    return this.views(ctx, rows.slice(0, 3), scope);
  }

  /** What happened in a campaign, in the channels the reader can open. */
  private async activity(
    ctx: TenantContext,
    c: HubCampaignDoc,
    scope: Map<string, Chan>,
  ): Promise<Activity> {
    const t = this.db.for(ctx.tenantId);
    const posts = await t.hub_posts
      .find(
        {
          $and: [
            campaignPosts({ ...c, channelIds: c.channelIds.filter((id) => scope.has(id)) }),
            await this.channels.forMe(ctx, scope),
          ],
        },
        { projection: { authorId: 1, kind: 1, publishedAt: 1, counts: 1, idea: 1 } },
      )
      .toArray();
    const on = { postId: { $in: posts.map((p) => p._id) } };
    const [comments, reactions, votes] = posts.length
      ? await Promise.all([
          t.hub_comments
            .find({ ...on, goneAt: null }, { projection: { authorId: 1, createdAt: 1 } })
            .toArray(),
          t.hub_reactions
            .find(on, { projection: { userId: 1, at: 1, targetId: 1, postId: 1 } })
            .toArray(),
          t.hub_votes.find(on, { projection: { userId: 1, at: 1 } }).toArray(),
        ])
      : [[], [], []];
    const took: Took[] = [
      ...posts.map((p) => ({ userId: p.authorId, at: p.publishedAt! })),
      ...comments.map((x) => ({ userId: x.authorId, at: x.createdAt })),
      ...reactions,
      ...votes,
    ];
    const ideas = posts.filter((p) => p.kind === 'idea').length;
    return {
      posts,
      took,
      counts: {
        people: new Set(took.map((x) => x.userId)).size,
        posts: posts.length - ideas,
        ideas,
        votes: votes.length,
        comments: comments.length,
        reactions: reactions.filter((r) => r.targetId === r.postId).length,
        views: posts.reduce((n, p) => n + p.counts.views, 0),
      },
    };
  }

  private async views(
    ctx: TenantContext,
    rows: HubCampaignDoc[],
    scope: Map<string, Chan>,
  ): Promise<HubCampaign[]> {
    const person = await this.channels.people(
      ctx,
      rows.map((c) => c.ownerId),
    );
    return Promise.all(
      rows.map(async (c): Promise<HubCampaign> => {
        const home = scope.get(c.channelIds[0]!);
        const state = hubCampaignState(c);
        const [a, used] = await Promise.all([
          this.activity(ctx, c, scope),
          c.votesEach && state === 'running' ? this.posts.votesUsed(ctx, c._id) : 0,
        ]);
        return {
          campaignId: c._id,
          kind: c.kind,
          title: c.title,
          goal: c.goal,
          about: c.about,
          hashtag: c.hashtag,
          cover: c.cover,
          channels: c.channelIds.flatMap((id) => {
            const x = scope.get(id);
            return x ? [this.channels.brief(x)] : [];
          }),
          homeId: c.channelIds[0]!,
          startsAt: c.startsAt.toISOString(),
          endsAt: c.endsAt?.toISOString() ?? null,
          state,
          ideas: c.ideas,
          voting: c.voting,
          votesEach: c.votesEach,
          votesLeft: c.votesEach === null ? null : Math.max(0, c.votesEach - used),
          targets: c.targets,
          counts: a.counts,
          owner: person(c.ownerId),
          can: {
            manage: !!home?.admin,
            idea: !!home && c.ideas && state === 'running' && this.posts.mayShareIdea(ctx, home),
          },
        };
      }),
    );
  }

  /** Who took part, day by day and team by team, and the same hashtag on social media. */
  async results(ctx: TenantContext, id: string): Promise<HubCampaignResults> {
    const { c, scope } = await this.run(ctx, id);
    const t = this.db.for(ctx.tenantId);
    const [a, teams, people, { publisher }] = await Promise.all([
      this.activity(ctx, c, scope),
      t.member_groups.find({}, { sort: { name: 1 } }).toArray(),
      this.channels.activePeople(ctx.tenantId),
      this.company.forMenu(ctx),
    ]);
    const did = new Set(a.took.map((x) => x.userId));
    const best = [...a.posts]
      .map((p) => ({ p, n: (p.idea?.votes ?? 0) + p.counts.reactions + 2 * p.counts.comments }))
      .filter((x) => x.n > 0)
      .sort((x, y) => y.n - x.n)
      .slice(0, 5)
      .map((x) => x.p._id);
    const top = await t.hub_posts.find({ _id: { $in: best } }).toArray();
    top.sort((x, y) => best.indexOf(x._id) - best.indexOf(y._id));
    return {
      days: [...Map.groupBy(a.took, (x) => todayIn('UTC', x.at))]
        .map(([day, rows]) => ({
          day,
          people: new Set(rows.map((r) => r.userId)).size,
          actions: rows.length,
        }))
        .sort((x, y) => x.day.localeCompare(y.day)),
      departments: teams.map((g) => {
        const active = g.memberIds.filter((m) => people.staff.has(m));
        return {
          name: g.name,
          people: active.length,
          active: active.filter((m) => did.has(m)).length,
        };
      }),
      topPosts: await this.posts.views(ctx, top, scope),
      social: publisher ? await this.social(ctx, c) : null,
    };
  }

  private async social(
    ctx: TenantContext,
    c: HubCampaignDoc,
  ): Promise<NonNullable<HubCampaignResults['social']>> {
    const t = this.db.for(ctx.tenantId);
    // Letters, numbers and _ only (CreateHubCampaignSchema), so it is safe inside an expression.
    const tag = { $regex: `^#?${c.hashtag}$`, $options: 'i' };
    const said = { $regex: `#${c.hashtag}(?![\\p{L}\\p{N}_])`, $options: 'i' };
    const rows = await t.social_posts
      .find(
        {
          company: true,
          $or: [{ hashtags: tag }, { caption: said }],
          createdAt: {
            $gte: new Date(c.startsAt.getTime() - SOCIAL_BEFORE_MS),
            ...(c.endsAt ? { $lte: c.endsAt } : {}),
          },
        } as Filter<SocialPostDoc>,
        { sort: { createdAt: -1 }, limit: 50 },
      )
      .toArray();
    const sent = rows.length
      ? await t.social_deliveries.find({ postId: { $in: rows.map((p) => p._id) } }).toArray()
      : [];
    const names = new Map(
      (
        await t.social_accounts
          .find({ _id: { $in: sent.map((d) => d.accountId) } }, { projection: { name: 1 } })
          .toArray()
      ).map((a) => [a._id, a.name]),
    );
    return rows.map((p) => ({
      socialPostId: p._id,
      text: (p.title || p.caption).slice(0, 200),
      status: p.status,
      at: (p.publishedAt ?? p.scheduledAt)?.toISOString() ?? null,
      accounts: sent
        .filter((d) => d.postId === p._id)
        .map((d) => ({
          platform: d.platform,
          account: names.get(d.accountId) ?? '',
          status: d.status,
          url: d.remoteUrl,
          metrics: d.metrics,
        })),
    }));
  }

  // ─── running one ─────────────────────────────────────────────────────────

  /** Every channel must be one the caller runs; ones it already had may stay. */
  private async place(ctx: TenantContext, ids: string[], had: string[] = []) {
    const scope = await this.channels.scope(ctx);
    for (const id of ids) {
      const x = scope.get(id);
      if (had.includes(id)) continue;
      if (!x) throw notFound('Channel');
      if (!x.admin) throw forbidden(`You don’t run ${x.c.name ?? 'this channel'}`);
      if (x.c.archivedAt) throw forbidden('This channel is archived');
    }
  }

  private when(startsAt: Date, endsAt: Date | null) {
    if (endsAt && endsAt.getTime() - startsAt.getTime() < MIN_LENGTH_MS)
      throw new AppError('VALIDATION_FAILED', 'It has to end at least an hour after it starts');
  }

  private async words(ctx: TenantContext, id: string, texts: string[]) {
    await this.safety.check(ctx, { surface: 'post', texts, target: { type: 'submission', id } });
    // Campaigns come from people who run channels, so only what is never published stops them.
    await this.guard.check(ctx, texts);
  }

  private async free(ctx: TenantContext, hashtag: string, id?: string) {
    const other = await this.db.for(ctx.tenantId).hub_campaigns.findOne({
      hashtag,
      ...(id ? { _id: { $ne: id } } : {}),
      $or: [{ endsAt: null }, { endsAt: { $gt: new Date() } }],
    } as Filter<HubCampaignDoc>);
    if (other)
      throw new AppError(
        'CONFLICT',
        `#${hashtag} is taken by another campaign. Choose another one.`,
      );
  }

  async create(ctx: TenantContext, body: unknown): Promise<HubCampaign> {
    const { clientId, tell, ...b } = parse(CreateHubCampaignSchema, body);
    const t = this.db.for(ctx.tenantId);
    // Sent twice (an offline retry, a double tap): the first one stands.
    const sent = () => t.hub_campaigns.findOne({ ownerId: ctx.userId, clientId });
    const same = await sent();
    if (same) return this.get(ctx, same._id);
    await this.place(ctx, b.channelIds);
    await this.rateLimit.consume('hub_campaign', `${ctx.tenantId}:${ctx.userId}`);
    const now = new Date();
    const startsAt = b.startsAt ? new Date(b.startsAt) : now;
    const endsAt = b.endsAt ? new Date(b.endsAt) : null;
    this.when(startsAt, endsAt);
    if (endsAt && endsAt <= now)
      throw new AppError('VALIDATION_FAILED', 'Choose an end that is still to come');
    await this.free(ctx, b.hashtag);
    const id = newId();
    await this.words(ctx, id, [b.title, b.goal, b.about, `#${b.hashtag}`]);
    try {
      await t.hub_campaigns.insertOne({
        _id: id,
        clientId,
        ownerId: ctx.userId,
        ...b,
        startsAt,
        endsAt,
        voting: b.ideas && b.voting,
        targets: targetsOf(b.targets),
        tell,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return this.get(ctx, (await sent())!._id);
    }
    await this.audited(ctx, 'community.campaign_created', id, b.title);
    await this.changed(ctx, b.channelIds, id);
    if (tell && startsAt <= now) await this.started();
    return this.get(ctx, id);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubCampaign> {
    const { end, ...b } = parse(UpdateHubCampaignSchema, body);
    const { c } = await this.run(ctx, id);
    const home = c.channelIds[0]!;
    if (b.channelIds) {
      if (!b.channelIds.includes(home))
        throw new AppError(
          'VALIDATION_FAILED',
          'Its ideas are in the first channel, so that one stays',
        );
      b.channelIds = [home, ...b.channelIds.filter((x) => x !== home)];
      await this.place(ctx, b.channelIds, c.channelIds);
    }
    const now = new Date();
    const startsAt = b.startsAt ? new Date(b.startsAt) : c.startsAt;
    let endsAt = b.endsAt === undefined ? c.endsAt : b.endsAt ? new Date(b.endsAt) : null;
    if (end) {
      if (hubCampaignState(c, now) === 'over') return this.get(ctx, id);
      endsAt = now;
    } else if (b.startsAt || b.endsAt !== undefined) this.when(startsAt, endsAt);
    if (b.hashtag && b.hashtag !== c.hashtag) await this.free(ctx, b.hashtag, id);
    const texts = [b.title, b.goal, b.about, b.hashtag && `#${b.hashtag}`].flatMap((x) => x || []);
    if (texts.length) await this.words(ctx, id, texts);
    const { targets, ...rest } = b;
    const ideas = b.ideas ?? c.ideas;
    await this.db.for(ctx.tenantId).hub_campaigns.updateOne(
      { _id: id },
      {
        $set: {
          ...rest,
          startsAt,
          endsAt,
          ideas,
          voting: ideas && (b.voting ?? c.voting),
          ...(targets ? { targets: targetsOf({ ...c.targets, ...targets }) } : {}),
          ...(end ? { tell: false } : {}),
          updatedAt: now,
        },
      },
    );
    await this.audited(
      ctx,
      end ? 'community.campaign_ended' : 'community.campaign_updated',
      id,
      b.title ?? c.title,
    );
    await this.changed(ctx, [...new Set([...c.channelIds, ...(b.channelIds ?? [])])], id);
    return this.get(ctx, id);
  }

  /** Only the campaign goes. Its posts and ideas are people's own and stay in their channel. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { c } = await this.run(ctx, id);
    await this.db.for(ctx.tenantId).hub_campaigns.deleteMany({ _id: id });
    await this.audited(ctx, 'community.campaign_deleted', id, c.title);
    await this.changed(ctx, c.channelIds, id);
  }

  private audited(ctx: TenantContext, action: string, id: string, title: string) {
    return this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type: 'hub_campaign', id },
      metadata: { title },
    });
  }

  private async changed(ctx: Pick<TenantContext, 'tenantId'>, channelIds: string[], id: string) {
    const rows = await this.db
      .for(ctx.tenantId)
      .conversations.find({ _id: { $in: channelIds } })
      .toArray();
    for (const c of rows)
      this.channels.changed({ c }, { area: 'campaigns', channelId: c._id, postId: id, list: true });
  }

  /** Tells the followers about campaigns that just started (every minute, and when one is made). */
  async started(now = new Date()): Promise<number> {
    const rows = this.db.raw.collection<HubCampaignDoc>('hub_campaigns');
    let done = 0;
    for (;;) {
      // Claimed one at a time, so two servers never tell anyone twice.
      const c = await rows.findOneAndUpdate(
        { tell: true, startsAt: { $lte: now } },
        { $set: { tell: false } },
        { sort: { startsAt: 1 } },
      );
      if (!c) return done;
      if (c.endsAt && c.endsAt <= now) continue;
      done++;
      await this.announce(c).catch((e) => this.log.warn(`campaign ${c._id}: ${String(e)}`));
    }
  }

  private async announce(c: HubCampaignDoc) {
    const ctx = await this.posts.asAuthor({ tenantId: c.tenantId, authorId: c.ownerId });
    if (!ctx) return;
    const chans = (await this.channels.allOf(c.tenantId)).filter((x) =>
      c.channelIds.includes(x.c._id),
    );
    const told = new Set([c.ownerId]);
    for (const x of chans) {
      const a = await this.channels.audience(c.tenantId, x);
      const to = [...a.followers].filter(
        (id) => !told.has(id) && ['all', 'important'].includes(a.level(id)) && a.canRead(id),
      );
      for (const id of to) told.add(id);
      await this.channels.tell(ctx, to, {
        kind: 'hub_campaign',
        key: `hub:campaign:${c._id}`,
        preview: c.title,
        title: `${c.title} · ${x.c.name ?? 'Channel'}`,
        body: c.goal || `A new campaign started. Take part with #${c.hashtag}.`,
        channelId: x.c._id,
        postId: c._id,
      });
    }
    await this.changed(c, c.channelIds, c._id);
  }
}

const targetsOf = (t: Partial<HubCampaign['targets']>): HubCampaign['targets'] => ({
  people: t.people ?? null,
  posts: t.posts ?? null,
  ideas: t.ideas ?? null,
});
