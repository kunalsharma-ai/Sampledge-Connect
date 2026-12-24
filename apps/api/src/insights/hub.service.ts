import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ObjectId } from 'mongodb';
import {
  DEFAULT_INSIGHT_POLICY,
  ENGAGEMENT_KINDS,
  GoalInputSchema,
  HUB_CONTENT_PAGE,
  HUB_DATA_SECTIONS,
  HUB_METRIC_IDS,
  HUB_SECTION_METRICS,
  HubContentQuerySchema,
  HubQuerySchema,
  InsightPolicySchema,
  MAX_GOALS,
  MAX_SAVED_REPORTS,
  RunReportSchema,
  SaveReportSchema,
  ReportConfigSchema,
  addDays,
  addMonths,
  dayDiff,
  goalProgress,
  goalSide,
  goalTitle,
  hubDataSections,
  hubMetric,
  insightFormatLabel,
  isGroupAdmin,
  metricOnSide,
  reportSide,
  sectionOnSide,
  sideMetrics,
  startOfDayIn,
  tenantCan,
  todayIn,
  type HubAccess,
  type HubContentDetail,
  type HubContentPage,
  type HubContentRow,
  type HubDataSectionId,
  type HubGroupReport,
  type HubMetricId,
  type HubSectionData,
  type HubSide,
  type InsightGoal,
  type InsightPolicy,
  type ReportConfig,
  type ReportPreview,
  type ReportRun,
  type ResolvedPeriod,
  type SavedReport,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { InsightGoalDoc, InsightReportDoc } from '../database/documents.js';
import { TenantDb, type ScopedDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { runJob } from '../health/jobs.js';
import { receiptsOffAmong } from '../messages/receipt-privacy.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { ActivityFactsService } from './activity-facts.service.js';
import { ChatDaysService } from './chat-days.service.js';
import { emptyGrid, localTime, share, spanOf, weekdayOf } from './day-math.js';
import { findingsOf } from './hub-findings.js';
import { reportFile } from './hub-report.js';
import type { Fact, HubAccount, Span } from './hub-types.js';
import { InsightsService } from './insights.service.js';
import { ProgressFactsService } from './progress-facts.service.js';
import { SocialFactsService } from './social-facts.service.js';

const MAX_MS = 15_000;
/** Computed figures are kept this long; Refresh skips it. */
const CACHE_S = 60;
const GOAL_CACHE_S = 300;
const REPORT_FILE_S = 600;
/** Reports built at the same time by one server, so a burst never eats its memory. */
const REPORTS_AT_ONCE = 2;
const SWEEP_MS = 6 * 3600_000;

type FactName = 'social' | 'messaging' | 'calls' | 'groups' | 'tasks' | 'progress';

/** The person, and the accounts that are theirs. */
interface Who {
  ctx: TenantContext;
  /** Where goals and saved reports live, whichever side is being counted. */
  owner: HubAccount;
  /** Every account of theirs: where goals and reports are looked up. */
  all: HubAccount[];
  /** The accounts being counted: one side's, or all when no side was asked for. */
  accounts: HubAccount[];
  network: HubAccount | null;
  work: HubAccount | null;
  policy: InsightPolicy | null;
  /** Work or Connect (docs/insights.md); null: both together, for older apps. */
  side: HubSide | null;
  /** This session is the personal account's. */
  personal: boolean;
  /** May see the whole workspace's figures there (its owners and admins). */
  workAdmin: boolean;
}

const NOTHING: Fact = { metrics: {}, breakdowns: {}, heatmaps: {} };

/** Which facts and charts make up each section. */
const SECTION: Record<
  HubDataSectionId,
  { facts: FactName[] | 'all'; breakdowns: string[]; heatmaps: string[] }
> = {
  overview: { facts: 'all', breakdowns: ['engagementMix', 'actions'], heatmaps: ['sending'] },
  insights: { facts: 'all', breakdowns: [], heatmaps: [] },
  social: {
    facts: ['social'],
    breakdowns: ['engagementMix', 'formatAverage', 'formatReach', 'reactionTypes'],
    heatmaps: ['publishing'],
  },
  audience: {
    facts: ['social'],
    breakdowns: [
      'segments',
      'countries',
      'regions',
      'cities',
      'languages',
      'industries',
      'professions',
      'segmentInteractions',
    ],
    heatmaps: ['audience'],
  },
  content: {
    facts: ['social'],
    breakdowns: ['engagementByFormat', 'formatAverage', 'formatReach'],
    heatmaps: ['publishing'],
  },
  engagement: {
    facts: ['social'],
    breakdowns: ['engagementMix', 'engagementByFormat', 'segmentInteractions', 'reactionTypes'],
    heatmaps: ['audience'],
  },
  stories: { facts: ['social'], breakdowns: [], heatmaps: [] },
  networking: {
    facts: ['social'],
    breakdowns: ['profileLinks', 'circles', 'industries', 'professions'],
    heatmaps: [],
  },
  communication: {
    facts: ['messaging'],
    breakdowns: ['messageTypes', 'chatKinds'],
    heatmaps: ['sending'],
  },
  calls: { facts: ['calls'], breakdowns: ['callOutcomes', 'callReasons'], heatmaps: ['calls'] },
  groups: { facts: ['messaging', 'groups'], breakdowns: ['groupActivity'], heatmaps: [] },
  productivity: {
    facts: ['social', 'messaging', 'calls', 'tasks'],
    breakdowns: ['actions', 'weekdays'],
    heatmaps: ['sending'],
  },
  streaks: { facts: ['progress'], breakdowns: [], heatmaps: [] },
  rewards: { facts: ['progress'], breakdowns: ['pointsByCategory'], heatmaps: [] },
};

/** Goal metrics counted straight from insight events: one light query for many goals. */
const GOAL_KINDS: Partial<Record<HubMetricId, readonly string[]>> = {
  followersGained: ['follower.gained'],
  connectionsGained: ['connection.gained'],
  profileVisits: ['profile.visit'],
  postsPublished: ['post.published'],
  postImpressions: ['post.impression'],
  engagements: ENGAGEMENT_KINDS,
  storiesPublished: ['status.published'],
};

/**
 * Analytics & Insights hub (docs/insights.md): puts the sections together, and keeps goals,
 * reports and the workspace's rules. The figures themselves come from the *FactsServices.
 */
@Injectable()
export class InsightsHubService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('InsightsHub');
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private timer: NodeJS.Timeout | null = null;
  private building = 0;
  private readonly queue: (() => void)[] = [];

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly insights: InsightsService,
    private readonly chatDays: ChatDaysService,
    private readonly activity: ActivityFactsService,
    private readonly social: SocialFactsService,
    private readonly progress: ProgressFactsService,
    private readonly audit: AuditService,
    private readonly limits: RateLimitService,
    private readonly entitlements: EntitlementsService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    // Something new happened to them: the next look counts again.
    this.insights.onChanged((ownerId) => {
      void this.redis.set(`ihub:v:${ownerId}`, Date.now(), 'EX', 3600).catch(() => undefined);
    });
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('insights.retention', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── who ──────────────────────────────────────────────────────────────────

  /** One side's accounts only: work and personal activity are never added together. */
  private async sideOf(ctx: TenantContext, side: HubSide | undefined, tz?: string): Promise<Who> {
    return this.onSide(await this.who(ctx, tz), side);
  }

  private onSide(w: Who, side: HubSide | undefined | null): Who {
    if (!side) return w;
    if (side === 'work') {
      if (!w.work) throw forbidden('Work insights need a work account');
      return { ...w, side, network: null, accounts: [w.work] };
    }
    return { ...w, side, work: null, policy: null, accounts: w.network ? [w.network] : [] };
  }

  private async who(ctx: TenantContext, tz = 'UTC'): Promise<Who> {
    const net = await this.network.scoped();
    const netId = await this.network.id();
    const isNet = ctx.tenantId === netId;
    const profile = await net.network_profiles.findOne(
      isNet
        ? { userId: ctx.userId }
        : { homeTenantId: ctx.tenantId, homeUserId: ctx.userId, suspendedAt: null },
      { projection: { userId: 1, homeTenantId: 1, homeUserId: 1 } },
    );
    let work: HubAccount | null = null;
    let policy: InsightPolicy | null = null;
    let workAdmin = !isNet && tenantCan(ctx, 'analytics.org');
    const home = isNet
      ? profile?.homeTenantId && profile.homeUserId
        ? { tenantId: profile.homeTenantId, userId: profile.homeUserId }
        : null
      : { tenantId: ctx.tenantId, userId: ctx.userId };
    if (home) {
      const t = this.db.for(home.tenantId);
      const [user, settings] = await Promise.all([
        // A personal account linked to a work account that was closed no longer reads it.
        isNet
          ? t.users.findOne({ _id: home.userId, status: 'active' }, { projection: { _id: 1 } })
          : Promise.resolve(true),
        t.tenant_settings.findOne({}, { projection: { insightPolicy: 1 } }),
      ]);
      if (user) {
        if (isNet) {
          const m = await t.memberships.findOne(
            { userId: home.userId },
            { projection: { role: 1 } },
          );
          workAdmin = !!m && tenantCan(m.role, 'analytics.org');
        }
        policy = { ...DEFAULT_INSIGHT_POLICY, ...settings?.insightPolicy };
        work = {
          ...home,
          network: false,
          keepFrom: policy.retentionMonths ? addMonths(todayIn(tz), -policy.retentionMonths) : null,
        };
      }
    }
    const netUser = isNet ? ctx.userId : profile?.userId;
    const network: HubAccount | null = netUser
      ? { tenantId: netId, userId: netUser, network: true, keepFrom: null }
      : null;
    const all = [network, work].filter((a) => a !== null);
    return {
      ctx,
      owner: network ?? work!,
      all,
      accounts: all,
      network,
      work,
      policy,
      side: null,
      personal: isNet,
      workAdmin,
    };
  }

  /** May this session take the workspace's activity out in a file? */
  private exportBlock(w: Who): string | null {
    if (!w.work || !w.policy || w.policy.exports === 'everyone') return null;
    if (w.policy.exports === 'nobody') return 'Your workspace doesn’t allow analytics downloads';
    // Asked for on its own, the workspace's part goes by the person's role there.
    if (w.personal && w.side !== 'work' ? true : !w.workAdmin)
      return 'In your workspace, only owners and admins can download analytics';
    return null;
  }

  async access(ctx: TenantContext, input: unknown = {}): Promise<HubAccess> {
    const { side } = parse(HubQuerySchema.pick({ side: true }), input);
    const all = await this.who(ctx);
    const w = this.onSide(all, side);
    const { personal } = w;
    const block = this.exportBlock(w);
    return {
      social: all.network ? 'linked' : 'not_linked',
      policy: personal ? null : w.policy,
      // A personal session can always export; the workspace's part is then left out.
      canExport: !block || (personal && side !== 'work'),
      exportReason: block,
      canEditPolicy: !personal && ctx.role === 'owner',
      canSeeWorkspace: !personal && tenantCan(ctx, 'analytics.org'),
    };
  }

  // ─── facts, cached ────────────────────────────────────────────────────────

  private async cached<T>(
    owner: string,
    key: string,
    fresh: boolean,
    fn: () => Promise<T>,
    ttl = CACHE_S,
  ): Promise<T> {
    const v = (await this.redis.get(`ihub:v:${owner}`).catch(() => null)) ?? '0';
    const k = `ihub:f:${owner}:${v}:${key}`;
    if (!fresh) {
      const hit = await this.redis.get(k).catch(() => null);
      if (hit) return JSON.parse(hit) as T;
    }
    const busy = this.inFlight.get(k);
    if (busy) return busy as Promise<T>;
    const run = (async () => {
      // The same shape whether it was just counted or comes from the cache.
      const text = JSON.stringify(await fn());
      await this.redis.set(k, text, 'EX', ttl).catch(() => undefined);
      return JSON.parse(text) as T;
    })();
    this.inFlight.set(k, run);
    try {
      return await run;
    } finally {
      this.inFlight.delete(k);
    }
  }

  private fact(w: Who, name: FactName, s: Span, fresh: boolean, ttl?: number): Promise<Fact> {
    const r = s.range;
    const who = w.accounts.map((a) => `${a.userId}${a.keepFrom ?? ''}`).join('+');
    const key = `${name}:${who}:${s.tz}:${r.from}:${r.to}:${r.compareFrom}:${r.compareTo}`;
    return this.cached(
      w.owner.userId,
      key,
      fresh,
      async () => {
        switch (name) {
          case 'social':
            return this.social.social(this.db.for(w.network!.tenantId), w.network!.userId, s);
          case 'messaging':
            return this.activity.messaging(w.accounts, s);
          case 'calls':
            return this.activity.calls(w.accounts, s);
          case 'tasks':
            return this.activity.tasks(w.accounts, s);
          case 'progress':
            return this.progress.progress(w.ctx, s);
          case 'groups': {
            const m = await this.fact(w, 'messaging', s, false, ttl);
            return this.activity.groups(w.accounts, s, m.groupChats ?? []);
          }
        }
      },
      ttl,
    );
  }

  private async facts(w: Who, names: readonly FactName[], s: Span, fresh: boolean, ttl?: number) {
    // Streaks and points are personal: they are never part of Work.
    const list = names.filter((n) =>
      n === 'social' ? w.network : n === 'progress' ? w.side !== 'work' : w.accounts.length,
    );
    // Groups build on messaging: let it land in the cache first.
    const out: Partial<Record<FactName, Fact>> = {};
    const first = list.filter((n) => n !== 'groups');
    if (list.includes('groups') && !first.includes('messaging')) first.push('messaging');
    await Promise.all(first.map(async (n) => (out[n] = await this.fact(w, n, s, fresh, ttl))));
    if (list.includes('groups')) out.groups = await this.fact(w, 'groups', s, fresh, ttl);
    return out;
  }

  // ─── sections ─────────────────────────────────────────────────────────────

  private static readonly ALL: readonly FactName[] = [
    'social',
    'messaging',
    'calls',
    'groups',
    'tasks',
    'progress',
  ];

  async section(ctx: TenantContext, id: string, input: unknown): Promise<HubSectionData> {
    if (!(HUB_DATA_SECTIONS as string[]).includes(id)) throw notFound('Section');
    const { fresh, side, ...rest } = parse(HubQuerySchema, input);
    if (side && !sectionOnSide(id as HubDataSectionId, side)) throw notFound('Section');
    const { q, range } = this.insights.query(rest);
    const w = await this.sideOf(ctx, side, q.tz);
    return this.build(w, id as HubDataSectionId, spanOf(range, q.tz), fresh === '1');
  }

  private async build(
    w: Who,
    id: HubDataSectionId,
    s: Span,
    fresh: boolean,
  ): Promise<HubSectionData> {
    const spec = SECTION[id];
    const f = await this.facts(
      w,
      spec.facts === 'all' ? InsightsHubService.ALL : spec.facts,
      s,
      fresh,
    );
    const list = Object.values(f);
    const needsActions = spec.facts === 'all' || id === 'productivity';
    const productivity = needsActions ? this.activity.productivity(list, s) : null;
    if (productivity) list.push(productivity);

    const all = Object.assign({}, ...list.map((x) => x.metrics)) as Fact['metrics'];
    const { side } = w;
    const wanted = new Set<HubMetricId>([
      ...(side ? sideMetrics(id, side) : HUB_SECTION_METRICS[id]),
      ...HUB_METRIC_IDS.filter(
        (m) => hubMetric(m).section === id && (!side || metricOnSide(m, side)),
      ),
    ]);
    const metrics: HubSectionData['metrics'] = {};
    for (const m of wanted) if (all[m]) metrics[m] = all[m];

    const breakdowns: HubSectionData['breakdowns'] = {};
    const heatmaps: HubSectionData['heatmaps'] = {};
    for (const x of list) {
      for (const k of spec.breakdowns) if (x.breakdowns[k]) breakdowns[k] = x.breakdowns[k];
      for (const k of spec.heatmaps) if (x.heatmaps[k]) heatmaps[k] = x.heatmaps[k];
    }
    const out: HubSectionData = {
      section: id,
      ...(side ? { side } : {}),
      tz: s.tz,
      range: s.range,
      generatedAt: new Date().toISOString(),
      social: w.network ? 'linked' : 'not_linked',
      metrics,
      breakdowns,
      heatmaps,
      notes: this.notes(w, id, s),
    };
    if (id === 'overview' || id === 'insights') {
      const found = findingsOf({
        social: f.social ?? null,
        messaging: f.messaging ?? NOTHING,
        calls: f.calls ?? NOTHING,
        tasks: f.tasks ?? NOTHING,
        progress: f.progress ?? NOTHING,
        productivity: productivity!,
      });
      if (side) {
        found.findings = found.findings.filter((x) => sectionOnSide(x.section, side));
        found.gaps = found.gaps.filter((x) => sectionOnSide(x.section, side));
      }
      out.findings = id === 'overview' ? found.findings.slice(0, 3) : found.findings;
      if (id === 'insights') out.gaps = found.gaps;
    }
    if (id === 'communication') out.calendar = f.messaging?.calendar;
    if (id === 'streaks' || id === 'rewards') out.calendar = f.progress?.calendar;
    if (id === 'content') out.topics = f.social?.topics ?? [];
    if (id === 'stories') {
      out.stories = f.social?.stories ?? [];
      out.storyRuns = f.social?.storyRuns ?? [];
    }
    if (id === 'groups') out.groups = f.groups?.groups ?? [];
    if (id === 'calls' && side !== 'social') out.meetings = f.calls?.meetings ?? [];
    if (id === 'streaks') {
      out.streaks = f.progress?.streaks ?? [];
      out.missions = f.progress?.missions ?? [];
    }
    if (id === 'rewards') out.badges = f.progress?.badges ?? [];
    return out;
  }

  private notes(w: Who, id: HubDataSectionId, s: Span): string[] {
    const out: string[] = [];
    const uses = (n: FactName) => SECTION[id].facts === 'all' || SECTION[id].facts.includes(n);
    if (!w.network && w.side !== 'work' && uses('social'))
      out.push('Join SampConnect Network from your work account to add your social figures.');
    if (w.work?.keepFrom && w.work.keepFrom > s.range.compareFrom && uses('messaging'))
      out.push(
        `Your workspace keeps ${w.policy!.retentionMonths} months of activity figures, so days before ${w.work.keepFrom} are not counted.`,
      );
    if (w.accounts.length === 2 && uses('messaging'))
      out.push('Your work and personal accounts are counted together.');
    if (w.side === 'work')
      out.push(
        'Only your work account is counted here. Personal and social activity is in Connect.',
      );
    if (w.side === 'social')
      out.push('Only your personal account is counted here. Your work is in Work Analytics.');
    return out;
  }

  // ─── content ──────────────────────────────────────────────────────────────

  private needNetwork(w: Who): { net: ScopedDb; ownerId: string } {
    if (!w.network)
      throw new AppError(
        'FORBIDDEN',
        'Join SampConnect Network from your work account to see your social figures',
        { reason: 'not_linked' },
      );
    return { net: this.db.for(w.network.tenantId), ownerId: w.network.userId };
  }

  async content(ctx: TenantContext, input: unknown): Promise<HubContentPage> {
    const {
      sort,
      type,
      format,
      page,
      fresh,
      side: _side,
      ...rest
    } = parse(HubContentQuerySchema, input);
    const { q, range } = this.insights.query(rest);
    const w = await this.who(ctx, q.tz);
    this.needNetwork(w);
    const f = await this.fact(w, 'social', spanOf(range, q.tz), fresh === '1');
    const ofType = (f.content ?? []).filter((c) => type === 'all' || c.subjectType === type);
    const formats = [...Map.groupBy(ofType, (c) => c.format)]
      .map(([key, list]) => ({ key, label: insightFormatLabel(key), count: list.length }))
      .sort((a, b) => b.count - a.count);
    const rows = sortContent(
      ofType.filter((c) => !format || c.format === format),
      sort,
    );
    const pages = Math.max(1, Math.ceil(rows.length / HUB_CONTENT_PAGE));
    const p = Math.min(page, pages);
    return {
      items: rows.slice((p - 1) * HUB_CONTENT_PAGE, p * HUB_CONTENT_PAGE),
      total: rows.length,
      page: p,
      pages,
      formats,
    };
  }

  async contentItem(
    ctx: TenantContext,
    type: string,
    id: string,
    input: unknown,
  ): Promise<HubContentDetail> {
    // Checks that it is theirs.
    const detail = await this.insights.content(ctx, type, id, input);
    const { net, ownerId } = this.needNetwork(await this.who(ctx));
    return {
      ...detail,
      ...(await this.social.itemExtras(net, ownerId, type as 'post' | 'status', id)),
    };
  }

  // ─── one group, for its admins ────────────────────────────────────────────

  async groupReport(
    ctx: TenantContext,
    conversationId: string,
    input: unknown,
  ): Promise<HubGroupReport> {
    const { q, range } = this.insights.query(input);
    const s = spanOf(range, q.tz);
    const w = await this.who(ctx, q.tz);
    let found: { a: HubAccount; name: string; kind: 'group' | 'channel' } | null = null;
    for (const a of w.accounts) {
      const t = this.db.for(a.tenantId);
      const m = await t.conversation_members.findOne({ conversationId, userId: a.userId });
      if (!m) continue;
      const c = await t.conversations.findOne({ _id: conversationId, deletedAt: null } as never);
      if (!c || c.kind === 'dm' || c.kind === 'personal') continue;
      if (!isGroupAdmin(m.role))
        throw forbidden('Only this group’s owner and admins can see its report');
      if (!a.network && w.policy && !w.policy.groupReports)
        throw forbidden('Your workspace has switched off group reports');
      found = { a, name: c.name ?? 'Group', kind: c.kind === 'group' ? 'group' : 'channel' };
      break;
    }
    if (!found) throw notFound('Group');
    const { a } = found;
    const t = this.db.for(a.tenantId);
    await this.auditOnce(a.tenantId, a.userId, 'analytics.group_report_viewed', conversationId);

    const from = a.keepFrom && a.keepFrom > range.compareFrom ? new Date(a.keepFrom) : s.start;
    const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: s.tz } };
    const [members, calls, facet, newest] = await Promise.all([
      t.conversation_members
        .find({ conversationId }, { projection: { userId: 1, joinedAt: 1 }, limit: 50_000 })
        .toArray(),
      t.calls.countDocuments({ conversationId, startedAt: { $gte: s.current, $lt: s.end } }),
      t.messages
        .aggregate<{
          people: { _id: { u: string; now: boolean }; n: number; x: number }[];
          hours: { _id: { d: string; h: number }; n: number }[];
        }>(
          [
            {
              $match: {
                conversationId,
                createdAt: { $gte: from, $lt: s.end },
                messageType: 'text',
              },
            },
            {
              $facet: {
                people: [
                  {
                    $group: {
                      _id: { u: '$senderId', now: { $gte: ['$createdAt', s.current] } },
                      n: { $sum: 1 },
                      x: {
                        $sum: {
                          $sum: {
                            $map: {
                              input: { $ifNull: ['$reactions', []] },
                              as: 'e',
                              in: { $size: '$$e.userIds' },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
                hours: [
                  { $match: { createdAt: { $gte: s.current } } },
                  {
                    $group: {
                      _id: { d: day, h: { $hour: { date: '$createdAt', timezone: s.tz } } },
                      n: { $sum: 1 },
                    },
                  },
                ],
              },
            },
          ],
          { maxTimeMS: MAX_MS },
        )
        .toArray(),
      t.messages.findOne(
        { conversationId, messageType: 'text' },
        { sort: { serverSequence: -1 }, projection: { serverSequence: 1 } },
      ),
    ]);
    const here = new Set(members.map((m) => m.userId));
    const people = facet[0]!.people;
    const mine = (now: boolean) => people.filter((p) => p._id.now === now);
    const total = (now: boolean) => mine(now).reduce((x, p) => x + p.n, 0);
    const daily = Array<number>(range.days).fill(0);
    const heat = emptyGrid();
    for (const h of facet[0]!.hours) {
      const i = dayDiff(range.from, h._id.d);
      if (i < 0 || i >= daily.length) continue;
      daily[i]! += h.n;
      heat[weekdayOf(h._id.d)]![h._id.h]! += h.n;
    }
    // How many saw the newest message, among members who share read receipts.
    let readLatestPct: number | null = null;
    if (newest && members.length <= 2000) {
      const off = await receiptsOffAmong(this.db, a.tenantId, [...here], this.entitlements);
      if (!off.has(a.userId)) {
        const others = [...here].filter((u) => u !== a.userId && !off.has(u));
        if (others.length >= 3) {
          const read = await t.message_receipts.countDocuments({
            conversationId,
            userId: { $in: others },
            readUpTo: { $gte: newest.serverSequence },
          });
          readLatestPct = share(read, others.length);
        }
      }
    }
    const posted = new Map(mine(true).map((p) => [p._id.u, p.n]));
    const spread = [0, 0, 0, 0];
    for (const u of here) {
      const v = posted.get(u) ?? 0;
      spread[v === 0 ? 0 : v <= 5 ? 1 : v <= 20 ? 2 : 3]!++;
    }
    const joined = (x: Date, y: Date) =>
      members.filter((m) => m.joinedAt >= x && m.joinedAt < y).length;
    return {
      conversationId,
      name: found.name,
      kind: found.kind,
      range,
      tz: q.tz,
      generatedAt: new Date().toISOString(),
      members: members.length,
      newMembers: joined(s.current, s.end),
      previousNewMembers: joined(s.start, s.current),
      messages: total(true),
      previousMessages: total(false),
      posters: mine(true).length,
      previousPosters: mine(false).length,
      reactions: mine(true).reduce((x, p) => x + p.x, 0),
      calls,
      readLatestPct,
      daily,
      heat,
      spread: ['No messages', '1 to 5', '6 to 20', 'More than 20'].map((label, i) => ({
        key: String(i),
        label,
        count: spread[i]!,
      })),
    };
  }

  /** The audit log says who looked, once an hour at most. */
  async auditOnce(tenantId: string, actorId: string, action: string, conversationId: string) {
    const k = `ihub:a:${tenantId}:${actorId}:${action}:${conversationId}`;
    const first = await this.redis.set(k, 1, 'EX', 3600, 'NX').catch(() => 'OK');
    if (first === 'OK')
      await this.audit.record({
        tenantId,
        actorId,
        action,
        target: { type: 'conversation', id: conversationId },
      });
  }

  // ─── goals ────────────────────────────────────────────────────────────────

  private store(w: Who) {
    return this.db.for(w.owner.tenantId);
  }

  private goalQuery(input: unknown) {
    const { fresh: _fresh, side, ...rest } = parse(HubQuerySchema, input);
    return { side, tz: this.insights.query(rest).q.tz };
  }

  async goals(ctx: TenantContext, input: unknown): Promise<{ items: InsightGoal[] }> {
    const { side, tz } = this.goalQuery(input);
    const w = await this.who(ctx, tz);
    const docs = (await this.goalDocs(w))
      .map((d) => d.doc)
      .filter((g) => !side || this.sideOfGoal(w, g) === side);
    return { items: await this.goalViews(w, docs, tz) };
  }

  /** A goal without a side, in an account without work, is about personal activity. */
  private sideOfGoal(w: Who, g: Pick<InsightGoalDoc, 'metric' | 'side'>): HubSide {
    const side = goalSide(g);
    return side === 'work' && !w.work && metricOnSide(g.metric, 'social') ? 'social' : side;
  }

  /** Goals made before a work account joined the Network stay in the work account. */
  private async goalDocs(w: Who) {
    const lists = await Promise.all(
      w.all.map(async (a) =>
        (
          await this.db
            .for(a.tenantId)
            .insight_goals.find({ userId: a.userId }, { sort: { createdAt: -1 }, limit: MAX_GOALS })
            .toArray()
        ).map((doc) => ({ doc, tenantId: a.tenantId })),
      ),
    );
    return lists.flat();
  }

  private async goalViews(w: Who, docs: InsightGoalDoc[], tz: string): Promise<InsightGoal[]> {
    const today = todayIn(tz);
    const groups = Map.groupBy(docs, (g) => {
      const stop = g.pausedAt ? localTime(g.pausedAt, tz).day : today;
      const to = [g.endDay, stop].sort()[0]!;
      return `${g.startDay}|${to < g.startDay ? g.startDay : to}|${this.sideOfGoal(w, g)}`;
    });
    const current = new Map<string, number | null>();
    for (const [key, list] of groups) {
      const [from, to, side] = key.split('|') as [string, string, HubSide];
      if (from > today) {
        for (const g of list) current.set(g._id, 0);
        continue;
      }
      // Its work account was closed: progress is unknown, not zero.
      const lost = side === 'work' && !w.work;
      const values = lost
        ? {}
        : await this.goalValues(
            this.onSide(w, side),
            new Set(list.map((g) => g.metric)),
            from,
            to,
            tz,
          );
      for (const g of list) current.set(g._id, values[g.metric] ?? null);
    }
    const out: InsightGoal[] = [];
    for (const g of docs) {
      const now = current.get(g._id) ?? null;
      // Reached once is reached: undone likes or a lost streak don't take it back.
      if (!g.achievedAt && now !== null && now >= g.target) {
        g.achievedAt = new Date();
        await this.db
          .for(g.tenantId)
          .insight_goals.updateOne(
            { _id: g._id, achievedAt: null },
            { $set: { achievedAt: g.achievedAt } },
          );
      }
      const base = {
        metric: g.metric,
        target: g.target,
        startDay: g.startDay,
        endDay: g.endDay,
        pausedAt: g.pausedAt?.toISOString() ?? null,
        achievedAt: g.achievedAt?.toISOString() ?? null,
      };
      out.push({
        goalId: g._id,
        side: this.sideOfGoal(w, g),
        ...base,
        title: goalTitle(g),
        createdAt: g.createdAt.toISOString(),
        current: now,
        ...goalProgress(base, now, today),
      });
    }
    return out;
  }

  private async goalValues(
    w: Who,
    metrics: Set<HubMetricId>,
    from: string,
    to: string,
    tz: string,
  ): Promise<Partial<Record<HubMetricId, number | null>>> {
    const range: ResolvedPeriod = {
      period: 'custom',
      label: 'Goal',
      from,
      to,
      // Nothing to compare with: an empty period just before.
      compareFrom: from,
      compareTo: addDays(from, -1),
      days: dayDiff(from, to) + 1,
    };
    const s: Span = {
      tz,
      range,
      start: startOfDayIn(from, tz),
      current: startOfDayIn(from, tz),
      end: startOfDayIn(addDays(to, 1), tz),
    };
    const out: Partial<Record<HubMetricId, number | null>> = {};
    const active = metrics.has('activeDays');
    if (w.network && (active || [...metrics].some((m) => GOAL_KINDS[m]))) {
      const net = this.db.for(w.network.tenantId);
      const rows = await net.insight_events
        .aggregate<{ _id: { k: string; d: string }; v: number }>(
          [
            {
              $match: { ownerId: w.network.userId, at: { $gte: s.start, $lt: s.end } },
            },
            {
              $group: {
                _id: {
                  k: '$kind',
                  d: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: tz } },
                },
                v: { $sum: '$value' },
              },
            },
          ],
          { maxTimeMS: MAX_MS },
        )
        .toArray();
      for (const m of metrics) {
        const kinds = GOAL_KINDS[m];
        if (kinds)
          out[m] = rows.filter((r) => kinds.includes(r._id.k)).reduce((n, r) => n + r.v, 0);
      }
      if (active) {
        const series = (kind: string) => {
          const xs = Array<number>(range.days).fill(0);
          for (const r of rows) if (r._id.k === kind) xs[dayDiff(from, r._id.d)]! += r.v;
          return { value: null, previous: null, series: xs, previousSeries: [] };
        };
        const f = await this.facts(w, ['messaging', 'calls', 'tasks'], s, false, GOAL_CACHE_S);
        const social: Fact = {
          metrics: {
            postsPublished: series('post.published'),
            storiesPublished: series('status.published'),
          },
          breakdowns: {},
          heatmaps: {},
        };
        out.activeDays =
          this.activity.productivity([social, ...Object.values(f)], s).metrics.activeDays?.value ??
          null;
      }
    } else if (active) {
      const f = await this.facts(w, ['messaging', 'calls', 'tasks'], s, false, GOAL_CACHE_S);
      out.activeDays =
        this.activity.productivity(Object.values(f), s).metrics.activeDays?.value ?? null;
    }
    const from2: [FactName, HubMetricId[]][] = [
      ['messaging', ['messagesSent', 'meaningfulConversations', 'groupParticipation']],
      ['calls', ['meetingsAttended']],
      ['tasks', ['tasksCompleted']],
      ['progress', ['streakCurrent', 'pointsEarned', 'badgesEarned']],
    ];
    for (const [name, ids] of from2) {
      const want = ids.filter((id) => metrics.has(id));
      if (!want.length) continue;
      const ttl = name === 'progress' ? CACHE_S : GOAL_CACHE_S;
      const f = (await this.facts(w, [name], s, false, ttl))[name];
      for (const id of want) out[id] = f?.metrics[id]?.value ?? null;
    }
    return out;
  }

  private changed(w: Who) {
    const e = { scope: 'insights' as const };
    for (const a of w.all) this.realtime.toUser(a.tenantId, a.userId, 'network:changed', e);
  }

  async addGoal(ctx: TenantContext, body: unknown, input: unknown): Promise<InsightGoal> {
    const g = parse(GoalInputSchema, body);
    const { tz } = this.goalQuery(input);
    const w = await this.who(ctx, tz);
    if (g.side) this.onSide(w, g.side);
    if ((await this.goalDocs(w)).length >= MAX_GOALS)
      throw new AppError('CONFLICT', `You can have up to ${MAX_GOALS} goals. Delete one first.`);
    const now = new Date();
    const _id = new ObjectId().toHexString();
    await this.store(w).insight_goals.insertOne({
      _id,
      userId: w.owner.userId,
      ...g,
      pausedAt: null,
      achievedAt: null,
      createdAt: now,
      updatedAt: now,
    } as never);
    this.changed(w);
    return this.oneGoal(w, _id, tz);
  }

  private async oneGoal(w: Who, id: string, tz: string): Promise<InsightGoal> {
    const g = (await this.goalDocs(w)).find((x) => x.doc._id === id);
    if (!g) throw notFound('Goal');
    return (await this.goalViews(w, [g.doc], tz))[0]!;
  }

  async editGoal(
    ctx: TenantContext,
    id: string,
    body: unknown,
    input: unknown,
  ): Promise<InsightGoal> {
    const g = parse(GoalInputSchema, body);
    const { tz } = this.goalQuery(input);
    const w = await this.who(ctx, tz);
    const cur = (await this.goalDocs(w)).find((x) => x.doc._id === id);
    if (!cur) throw notFound('Goal');
    await this.db.for(cur.tenantId).insight_goals.updateOne(
      { _id: id },
      // A new target or dates are judged afresh.
      { $set: { ...g, achievedAt: null, updatedAt: new Date() } },
    );
    this.changed(w);
    return this.oneGoal(w, id, tz);
  }

  /** Pausing freezes progress; resuming moves the deadline by the days it was paused. */
  async pauseGoal(
    ctx: TenantContext,
    id: string,
    paused: boolean,
    input: unknown,
  ): Promise<InsightGoal> {
    const { tz } = this.goalQuery(input);
    const w = await this.who(ctx, tz);
    const cur = (await this.goalDocs(w)).find((x) => x.doc._id === id);
    if (!cur) throw notFound('Goal');
    const g = cur.doc;
    if (paused !== !!g.pausedAt) {
      const set = paused
        ? { pausedAt: new Date() }
        : {
            pausedAt: null,
            endDay: addDays(
              g.endDay,
              Math.max(0, dayDiff(localTime(g.pausedAt!, tz).day, todayIn(tz))),
            ),
          };
      await this.db
        .for(cur.tenantId)
        .insight_goals.updateOne({ _id: id }, { $set: { ...set, updatedAt: new Date() } });
      this.changed(w);
    }
    return this.oneGoal(w, id, tz);
  }

  async deleteGoal(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const w = await this.who(ctx);
    for (const a of w.all)
      await this.db.for(a.tenantId).insight_goals.deleteMany({ _id: id, userId: a.userId });
    this.changed(w);
    return { ok: true };
  }

  // ─── saved reports ────────────────────────────────────────────────────────

  async reports(ctx: TenantContext, input: unknown = {}): Promise<{ items: SavedReport[] }> {
    const { side } = parse(HubQuerySchema.pick({ side: true }), input);
    const w = await this.who(ctx);
    const lists = await Promise.all(
      w.all.map((a) =>
        this.db
          .for(a.tenantId)
          .insight_reports.find({ userId: a.userId }, { sort: { updatedAt: -1 }, limit: 50 })
          .toArray(),
      ),
    );
    const items = lists.flat().map(reportView);
    return { items: side ? items.filter((x) => reportSide(x.config) === side) : items };
  }

  async saveReport(ctx: TenantContext, body: unknown, id?: string): Promise<SavedReport> {
    const b = parse(SaveReportSchema, body);
    this.checkSections(b.config);
    const w = await this.who(ctx);
    const now = new Date();
    if (id) {
      for (const a of w.all) {
        const t = this.db.for(a.tenantId);
        const r = await t.insight_reports.updateOne(
          { _id: id, userId: a.userId },
          { $set: { ...b, updatedAt: now } },
        );
        if (!r.matchedCount) continue;
        this.changed(w);
        return reportView((await t.insight_reports.findOne({ _id: id }))!);
      }
      throw notFound('Report');
    }
    if ((await this.reports(ctx)).items.length >= MAX_SAVED_REPORTS)
      throw new AppError(
        'CONFLICT',
        `You can save up to ${MAX_SAVED_REPORTS} reports. Delete one first.`,
      );
    const doc = {
      _id: new ObjectId().toHexString(),
      userId: w.owner.userId,
      ...b,
      createdAt: now,
      updatedAt: now,
    };
    await this.store(w).insight_reports.insertOne(doc as never);
    this.changed(w);
    return reportView(doc);
  }

  async deleteReport(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const w = await this.who(ctx);
    for (const a of w.all)
      await this.db.for(a.tenantId).insight_reports.deleteMany({ _id: id, userId: a.userId });
    this.changed(w);
    return { ok: true };
  }

  // ─── running a report ─────────────────────────────────────────────────────

  private checkSections(c: ReportConfig) {
    if (c.side && c.sections.some((id) => !hubDataSections(c.side!).includes(id)))
      throw new AppError('VALIDATION_FAILED', 'This report mixes work and personal sections');
  }

  private async personName(w: Who): Promise<string> {
    if (w.network && w.side !== 'work') {
      const p = await this.db
        .for(w.network.tenantId)
        .network_profiles.findOne({ userId: w.network.userId });
      if (p) return `${p.displayName} (@${p.handle})`;
    }
    const u = w.work
      ? await this.db.for(w.work.tenantId).users.findOne({ _id: w.work.userId })
      : null;
    return u?.displayName ?? 'Me';
  }

  private async reportData(w: Who, c: ReportConfig, title: string) {
    const { q, range } = this.insights.query(c);
    const s = spanOf(range, q.tz);
    const only = new Set(c.metrics);
    const sections: HubSectionData[] = [];
    // One after another: a report is never urgent enough to crowd out the screens.
    for (const id of c.sections) {
      const d = await this.build(w, id, s, false);
      if (only.size)
        d.metrics = Object.fromEntries(
          Object.entries(d.metrics).filter(([k]) => only.has(k as HubMetricId)),
        );
      if (!c.compare)
        for (const [k, v] of Object.entries(d.metrics))
          d.metrics[k as HubMetricId] = { value: v.value, previous: null, series: v.series };
      sections.push(d);
    }
    const content =
      c.sections.includes('content') && w.network && !only.size
        ? sortContent((await this.fact(w, 'social', s, false)).content ?? [], 'best').slice(0, 25)
        : [];
    const preview: ReportPreview = {
      title: title || 'Analytics report',
      person: await this.personName(w),
      sections,
    };
    return { preview, content, compare: c.compare };
  }

  /** The numbers on screen, for the preview and for printing. */
  async preview(ctx: TenantContext, body: unknown): Promise<ReportPreview> {
    const c = parse(ReportConfigSchema, body);
    this.checkSections(c);
    const w = await this.exportable(ctx, c.tz, c.side);
    return (await this.reportData(w, c, '')).preview;
  }

  /** Whose figures may leave in a file: throws, or drops the workspace's part. */
  private async exportable(ctx: TenantContext, tz: string, side?: HubSide): Promise<Who> {
    const w = await this.sideOf(ctx, side, tz);
    const block = this.exportBlock(w);
    if (!block) return w;
    if (!w.personal || !w.network) throw forbidden(block);
    return { ...w, work: null, accounts: [w.network], policy: null };
  }

  async run(ctx: TenantContext, body: unknown): Promise<ReportRun> {
    const b = parse(RunReportSchema, body);
    this.checkSections(b.config);
    const w = await this.exportable(ctx, b.config.tz, b.config.side);
    this.insights.query(b.config); // a wrong date answers now, not later
    await this.limits.consume('documents', `${ctx.tenantId}:${ctx.userId}`);
    const runId = randomUUID();
    const key = `ihub:r:${ctx.tenantId}:${ctx.userId}:${runId}`;
    const put = (r: ReportRun) => this.redis.set(key, JSON.stringify(r), 'EX', REPORT_FILE_S);
    const start: ReportRun = { runId, status: 'working', fileName: null, error: null };
    await put(start);
    void this.turn(async () => {
      try {
        const data = await this.reportData(w, b.config, b.title);
        const file = await reportFile(b.format, data);
        await this.redis.set(`${key}:file`, file.body, 'EX', REPORT_FILE_S);
        await put({ runId, status: 'ready', fileName: file.name, error: null });
        if (w.work)
          await this.audit.record({
            tenantId: w.work.tenantId,
            actorId: w.work.userId,
            action: 'analytics.report_exported',
            target: null,
            metadata: { format: b.format, sections: b.config.sections },
          });
      } catch (e) {
        this.log.warn(`report failed: ${(e as Error).message}`);
        await put({
          ...start,
          status: 'failed',
          error: 'This report could not be made. Try a shorter period.',
        }).catch(() => undefined);
      }
    });
    return start;
  }

  private async turn(fn: () => Promise<void>) {
    if (this.building >= REPORTS_AT_ONCE) await new Promise<void>((r) => this.queue.push(r));
    else this.building++;
    try {
      await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.building--;
    }
  }

  async runState(ctx: TenantContext, runId: string): Promise<ReportRun> {
    const s = await this.redis.get(`ihub:r:${ctx.tenantId}:${ctx.userId}:${runId}`);
    if (!s) throw notFound('Report');
    return JSON.parse(s) as ReportRun;
  }

  async file(ctx: TenantContext, runId: string): Promise<{ name: string; body: Buffer }> {
    const r = await this.runState(ctx, runId);
    const body = await this.redis.getBuffer(`ihub:r:${ctx.tenantId}:${ctx.userId}:${runId}:file`);
    if (r.status !== 'ready' || !body || !r.fileName) throw notFound('Report');
    return { name: r.fileName, body };
  }

  // ─── workspace rules ──────────────────────────────────────────────────────

  async setPolicy(ctx: TenantContext, body: unknown): Promise<HubAccess> {
    if (await this.network.isNetwork(ctx.tenantId)) throw notFound('Workspace');
    if (ctx.role !== 'owner') throw forbidden('Only the workspace owner can change these rules');
    const policy = parse(InsightPolicySchema, body);
    await this.db.for(ctx.tenantId).tenant_settings.updateOne(
      {},
      {
        $set: { insightPolicy: policy, updatedAt: new Date(), updatedBy: ctx.userId },
        // Keep the recordings defaults when this creates the settings row.
        $setOnInsert: { recordingRetentionDays: null, callRecordingEnabled: true },
      },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'analytics.rules_changed',
      target: null,
      metadata: { ...policy },
    });
    return this.access(ctx);
  }

  /** Workspaces with a limited history: older daily figures are deleted. */
  async sweep(): Promise<number> {
    // One server does it.
    if ((await this.redis.set('ihub:sweep', 1, 'EX', 3600, 'NX')) !== 'OK') return 0;
    let n = 0;
    try {
      for await (const s of this.db.raw
        .collection<{ tenantId: string; insightPolicy: InsightPolicy }>('tenant_settings')
        .find(
          { 'insightPolicy.retentionMonths': { $type: 'number' } },
          { projection: { tenantId: 1, insightPolicy: 1 } },
        ))
        n += await this.chatDays.forget(
          s.tenantId,
          addMonths(todayIn('UTC'), -s.insightPolicy.retentionMonths!),
        );
    } finally {
      await this.redis.del('ihub:sweep').catch(() => undefined);
    }
    return n;
  }
}

const reportView = (r: Omit<InsightReportDoc, 'tenantId'>): SavedReport => ({
  reportId: r._id,
  name: r.name,
  config: r.config,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

function sortContent(rows: HubContentRow[], sort: string): HubContentRow[] {
  const by = (f: (c: HubContentRow) => number, dir = -1) =>
    [...rows].sort(
      (a, b) => dir * (f(a) - f(b)) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    );
  const score = (c: HubContentRow) => c.engagements * 10 + c.impressions;
  switch (sort) {
    case 'lowest':
      return by(score, 1);
    case 'reach':
      return by((c) => c.reach);
    case 'rate':
      return by((c) => c.engagementRate ?? -1);
    case 'shares':
      return by((c) => c.shares);
    case 'comments':
      return by((c) => c.comments);
    case 'follows':
      return by((c) => c.follows);
    case 'newest':
      return [...rows].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    default:
      return by(score);
  }
}
