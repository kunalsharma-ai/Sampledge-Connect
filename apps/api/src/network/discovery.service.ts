import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DISCOVER_FILTERS,
  DiscoverQuerySchema,
  type DiscoverCard,
  type DiscoverFacet,
  type DiscoverFilter,
  type DiscoverPage,
  type DiscoverPerson,
  type SuggestedPerson,
  type SuggestionReason,
} from '@sampledge/contracts';
import { countryByCode } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { RateLimitService } from '../redis/redis.module.js';
import { InsightsService } from '../insights/insights.service.js';
import * as insight from '../insights/insight-events.js';
import { NetworkService, toPerson } from './network.service.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { DiscoveryIndexer, visibleCard, type ViewerRelation } from './discovery-index.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches a word that starts with the text ("prod" finds "Senior Product Manager"). */
const wordStart = (s: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(s.trim())}`, 'iu');
const CANDIDATES = 600;
const MAX_TOTAL = 500;

/** Which card value each filter is checked against. */
const CARD_VALUE: Record<DiscoverFilter, (c: DiscoverCard) => string[]> = {
  country: (c) => (c.country ? [c.country] : []),
  region: (c) => (c.region ? [c.region] : []),
  city: (c) => (c.city ? [c.city] : []),
  title: (c) => (c.title ? [c.title] : []),
  company: (c) => (c.company ? [c.company] : []),
  industry: (c) => (c.industry ? [c.industry] : []),
  department: (c) => (c.department ? [c.department] : []),
  skill: (c) => c.skills,
  school: (c) => (c.school ? [c.school] : []),
};
/** Index field each filter narrows on in Mongo (before the privacy check on the card). */
const INDEX_FIELD: Record<DiscoverFilter, string> = {
  country: 'discovery.country',
  region: 'discovery.region',
  city: 'discovery.city',
  title: 'discovery.title',
  company: 'discovery.company',
  industry: 'discovery.industry',
  department: 'discovery.department',
  skill: 'discovery.skills',
  school: 'discovery.schools',
};

const REASON_WEIGHT: Record<SuggestionReason, number> = {
  mutual: 3,
  invite: 8,
  follows_you: 3,
  organization: 5,
  company: 5,
  school: 4,
  industry: 2,
  title: 2,
  city: 2,
  skills: 1,
};

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * People search with filters and People you may know (docs/discovery.md). Only SampConnect
 * Network accounts are searched; every result respects blocks, suspensions, organization
 * policy, discoverability settings and per-field privacy (a filter only matches what the viewer
 * may see on that person's profile).
 */
@Injectable()
export class DiscoveryService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('DiscoveryService');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly network: NetworkService,
    private readonly policy: NetworkPolicyService,
    private readonly indexer: DiscoveryIndexer,
    private readonly rateLimit: RateLimitService,
    private readonly insights: InsightsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    // Index profiles made before people search existed, then keep catching any that slipped.
    const run = () =>
      void this.indexer
        .backfill()
        .then((n) => n && this.log.log(`indexed ${n} profiles for people search`))
        .catch(() => undefined);
    setTimeout(run, 15_000).unref();
    this.timer = setInterval(run, 15 * 60_000);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** My connections, who I follow, and who is hidden from me. */
  private async viewer(meId: string) {
    const net = await this.network.net();
    const [conns, follows, hidden] = await Promise.all([
      net.network_connections
        .find({ userId: meId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray(),
      net.network_follows
        .find(
          { followerId: meId, targetType: 'user' },
          { projection: { targetId: 1 }, limit: 5000 },
        )
        .toArray(),
      this.network.hiddenFor(meId),
    ]);
    return {
      conns: new Set(conns.map((c) => c.otherUserId)),
      follows: new Set(follows.map((f) => f.targetId)),
      hidden,
    };
  }

  private rel(v: { conns: Set<string>; follows: Set<string> }, id: string): ViewerRelation {
    return { self: false, connection: v.conns.has(id), following: v.follows.has(id) };
  }

  /** Organizations that turned SampConnect Network off: their members aren't found. */
  private async orgAllows(p: NetworkProfileDoc, cache: Map<string, boolean>) {
    if (!p.homeTenantId) return true;
    if (!cache.has(p.homeTenantId))
      cache.set(p.homeTenantId, (await this.policy.get(p.homeTenantId)).enabled);
    return cache.get(p.homeTenantId)!;
  }

  // ─── people search ──────────────────────────────────────────────────────────

  async discover(ctx: TenantContext, query: unknown): Promise<DiscoverPage> {
    const net = await this.network.assertNetwork(ctx);
    const q = parse(DiscoverQuerySchema, query);
    await this.rateLimit.consume('network_search', `${ctx.userId}`);
    const filters = DISCOVER_FILTERS.filter((f) => !!q[f]);
    const term = (q.q ?? '').replace(/^@/, '').trim();
    const empty: DiscoverPage = {
      items: [],
      total: 0,
      nextPage: null,
      facets: { country: [], industry: [], company: [], city: [] },
    };
    if (!filters.length && term.length < 2 && !q.degree && !q.openToWork) return empty;

    const v = await this.viewer(ctx.userId);
    const and: object[] = [
      { userId: { $nin: [ctx.userId, ...v.hidden] } },
      { suspendedAt: { $not: { $type: 'date' } } },
    ];
    if (term.length >= 2) {
      const lower = term.toLowerCase();
      and.push({
        $or: [
          { handle: lower },
          { displayName: wordStart(term), 'privacy.discoverableByName': true },
          { handle: new RegExp(`^${escapeRe(lower)}`), 'privacy.discoverableByName': true },
        ],
      });
    }
    for (const f of filters) {
      const val = String(q[f]);
      and.push({ [INDEX_FIELD[f]]: f === 'country' ? val : wordStart(val) });
    }
    // Searching by details (not by name): only people who allow it, and your own connections.
    if (filters.length || q.openToWork || (!term && q.degree))
      and.push({
        $or: [
          { 'privacy.discoverableInSearch': { $ne: false } },
          { userId: { $in: [...v.conns] } },
        ],
      });
    if (q.degree === '1') and.push({ userId: { $in: [...v.conns] } });
    if (q.openToWork) and.push({ 'discovery.openToWork': true });
    const rows = await net.network_profiles
      .find({ $and: and } as never, { limit: CANDIDATES })
      .toArray();

    // Privacy: re-check every filter against what this viewer may see on the card.
    const orgCache = new Map<string, boolean>();
    const matches: { p: NetworkProfileDoc; card: DiscoverCard; matched: DiscoverFilter[] }[] = [];
    for (const p of rows) {
      if (!(await this.orgAllows(p, orgCache))) continue;
      const card = visibleCard(p, ctx.userId, this.rel(v, p.userId));
      const ok = filters.every((f) => {
        const want = String(q[f]);
        return CARD_VALUE[f](card).some((x) =>
          f === 'country' ? x === want : wordStart(want).test(x),
        );
      });
      if (!ok) continue;
      if (q.openToWork && !card.openToWork) continue;
      matches.push({ p, card, matched: filters });
    }

    // Degree, then rank.
    const degrees = await this.network.degrees(
      ctx.userId,
      matches.map((m) => m.p.userId),
    );
    const want = q.degree ? Number(q.degree) : null;
    const mine = await this.network.profileOf(ctx.userId);
    const myCard = mine
      ? visibleCard(mine, ctx.userId, { self: true, connection: true, following: true })
      : null;
    const lower = term.toLowerCase();
    const ranked = matches
      .map((m) => {
        const d = degrees.get(m.p.userId);
        return { ...m, degree: d?.degree ?? null, mutual: d?.mutual ?? 0 };
      })
      .filter((m) => !want || m.degree === want)
      .map((m) => {
        let score = 0;
        if (lower && m.p.handle === lower) score += 100;
        if (lower && m.p.displayName.toLowerCase().startsWith(lower)) score += 20;
        score +=
          m.degree === 1
            ? 8
            : m.degree === 2
              ? 6 + Math.min(m.mutual, 10) / 2
              : m.degree === 3
                ? 3
                : 0;
        if (myCard) {
          if (sameText(m.card.company, myCard.company)) score += 3;
          if (sameText(m.card.industry, myCard.industry)) score += 2;
          if (sameText(m.card.city, myCard.city)) score += 2;
        }
        return { ...m, score };
      })
      .sort((a, b) => b.score - a.score || a.p.displayName.localeCompare(b.p.displayName))
      .slice(0, MAX_TOTAL);

    const start = q.page * q.limit;
    const page = ranked.slice(start, start + q.limit);
    const withRel = await this.network.withRelationships(
      ctx.userId,
      page.map((m) => m.p),
    );
    const items: DiscoverPerson[] = page.map((m, i) => ({
      ...withRel[i]!,
      card: m.card,
      matched: m.matched,
    }));
    void this.insights.record(page.map((m) => insight.searchAppearance(m.p.userId, ctx.userId)));
    return {
      items,
      total: ranked.length,
      nextPage: start + q.limit < ranked.length ? q.page + 1 : null,
      facets: {
        country: facet(
          ranked.map((m) => m.card.country),
          (c) => countryByCode(c)?.code ?? c,
        ),
        industry: facet(ranked.map((m) => m.card.industry)),
        company: facet(ranked.map((m) => m.card.company)),
        city: facet(ranked.map((m) => m.card.city)),
      },
    };
  }

  // ─── People you may know ────────────────────────────────────────────────────

  async suggestions(ctx: TenantContext): Promise<SuggestedPerson[]> {
    const net = await this.network.assertNetwork(ctx);
    const me = await this.network.requireProfile(ctx.userId);
    const v = await this.viewer(ctx.userId);
    const myCard = visibleCard(me, ctx.userId, { self: true, connection: true, following: true });
    const [pending, dismissed, followers, myInvites] = await Promise.all([
      net.network_requests
        .find(
          { $or: [{ fromUserId: ctx.userId }, { toUserId: ctx.userId }], status: 'pending' },
          { projection: { fromUserId: 1, toUserId: 1 } },
        )
        .toArray(),
      net.network_suggestion_dismissals
        .find({ userId: ctx.userId }, { projection: { dismissedUserId: 1 } })
        .toArray(),
      net.network_follows
        .find(
          { targetType: 'user', targetId: ctx.userId },
          { projection: { followerId: 1 }, limit: 500, sort: { createdAt: -1 } },
        )
        .toArray(),
      net.network_invites
        .find({ inviterId: ctx.userId }, { projection: { acceptedBy: 1 } })
        .toArray(),
    ]);
    const skip = new Set<string>([ctx.userId, ...v.conns, ...v.hidden]);
    for (const r of pending) skip.add(r.fromUserId === ctx.userId ? r.toUserId : r.fromUserId);
    for (const d of dismissed) skip.add(d.dismissedUserId);

    // Candidates: friends of friends, people like you, followers, people from your invites.
    const mutual = new Map<string, number>();
    if (v.conns.size) {
      const rows = await net.network_connections
        .find({ userId: { $in: [...v.conns] } }, { projection: { otherUserId: 1 }, limit: 20000 })
        .toArray();
      for (const r of rows)
        if (!skip.has(r.otherUserId))
          mutual.set(r.otherUserId, (mutual.get(r.otherUserId) ?? 0) + 1);
    }
    const like: object[] = [];
    const x = me.discovery;
    if (x?.company) like.push({ 'discovery.company': x.company });
    if (x?.industry) like.push({ 'discovery.industry': x.industry });
    if (x?.title) like.push({ 'discovery.title': x.title });
    if (x?.city) like.push({ 'discovery.city': x.city });
    if (x?.schools.length) like.push({ 'discovery.schools': { $in: x.schools } });
    if (me.homeTenantId) like.push({ homeTenantId: me.homeTenantId });
    const fromInvites = new Set(myInvites.flatMap((i) => i.acceptedBy));
    const ids = new Set<string>([
      ...[...mutual.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 200)
        .map(([id]) => id),
      ...followers.map((f) => f.followerId),
      ...fromInvites,
    ]);
    const or: object[] = [{ userId: { $in: [...ids] } }];
    if (like.length) or.push({ $or: like, 'privacy.discoverableInSearch': { $ne: false } });
    const rows = await net.network_profiles
      .find(
        {
          $or: or,
          userId: { $nin: [...skip] },
          suspendedAt: { $not: { $type: 'date' } },
          'privacy.showInSuggestions': { $ne: false },
        } as never,
        { limit: CANDIDATES },
      )
      .toArray();

    const followerSet = new Set(followers.map((f) => f.followerId));
    const orgCache = new Map<string, boolean>();
    const scored: {
      p: NetworkProfileDoc;
      card: DiscoverCard;
      reasons: SuggestionReason[];
      score: number;
    }[] = [];
    for (const p of rows) {
      if (!(await this.orgAllows(p, orgCache))) continue;
      if (await this.policy.pairBlockedReason(me, p)) continue;
      const card = visibleCard(p, ctx.userId, this.rel(v, p.userId));
      const reasons: SuggestionReason[] = [];
      const m = mutual.get(p.userId) ?? 0;
      if (fromInvites.has(p.userId)) reasons.push('invite');
      if (m) reasons.push('mutual');
      if (me.homeTenantId && p.homeTenantId === me.homeTenantId) reasons.push('organization');
      else if (sameText(card.company, myCard.company)) reasons.push('company');
      if (card.school && x?.schools.includes(card.school.toLowerCase())) reasons.push('school');
      if (followerSet.has(p.userId)) reasons.push('follows_you');
      if (sameText(card.industry, myCard.industry)) reasons.push('industry');
      if (sameText(card.title, myCard.title)) reasons.push('title');
      if (sameText(card.city, myCard.city)) reasons.push('city');
      const shared = card.skills.filter((s) => x?.skills.includes(s.toLowerCase())).length;
      if (shared >= 2) reasons.push('skills');
      if (!reasons.length) continue;
      const score =
        reasons.reduce((n, r) => n + REASON_WEIGHT[r], 0) +
        Math.min(m, 10) * 1.5 +
        Math.min(shared, 3);
      // Strongest first; three or more mutual connections beats everything but an invite.
      const weight = (r: SuggestionReason) => (r === 'mutual' && m >= 3 ? 7 : REASON_WEIGHT[r]);
      reasons.sort((a, b) => weight(b) - weight(a));
      scored.push({ p, card, reasons, score });
    }
    scored.sort((a, b) => b.score - a.score || a.p.displayName.localeCompare(b.p.displayName));
    const top = scored.slice(0, 30);
    const withRel = await this.network.withRelationships(
      ctx.userId,
      top.map((s) => s.p),
    );
    return top
      .map((s, i) => ({
        ...withRel[i]!,
        card: s.card,
        reasons: s.reasons,
        reason: reasonText(s.reasons[0]!, s.card, me, mutual.get(s.p.userId) ?? 0),
      }))
      .filter((s) => s.relationship.connection === 'none');
  }

  /** "Not interested": never suggest this person again. */
  async dismiss(ctx: TenantContext, userId: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    if (!/^[a-f0-9]{24}$/.test(userId)) throw notFound('Person');
    await net.network_suggestion_dismissals.updateOne(
      { userId: ctx.userId, dismissedUserId: userId },
      { $setOnInsert: { createdAt: new Date() } as never },
      { upsert: true },
    );
    await this.network.changed([ctx.userId], { scope: 'connections' });
  }

  /** Card text for a person outside search (used by invites). */
  person(p: NetworkProfileDoc) {
    return toPerson(p);
  }
}

function facet(values: (string | null)[], key: (v: string) => string = (v) => v): DiscoverFacet[] {
  const counts = new Map<string, { value: string; count: number }>();
  for (const v of values) {
    if (!v) continue;
    const k = key(v).toLowerCase();
    const cur = counts.get(k);
    if (cur) cur.count += 1;
    else counts.set(k, { value: key(v), count: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, 8);
}

function reasonText(
  r: SuggestionReason,
  card: DiscoverCard,
  me: NetworkProfileDoc,
  mutual: number,
): string {
  switch (r) {
    case 'mutual':
      return `${mutual} mutual connection${mutual === 1 ? '' : 's'}`;
    case 'invite':
      return 'Joined from your invite';
    case 'follows_you':
      return 'Follows you';
    case 'organization':
      return `Also works at ${me.organizationName ?? 'your organization'}`;
    case 'company':
      return `Also works at ${card.company}`;
    case 'school':
      return `Also studied at ${card.school}`;
    case 'industry':
      return `Also in ${card.industry}`;
    case 'title':
      return `Also a ${card.title}`;
    case 'city':
      return `Also in ${card.city}`;
    case 'skills':
      return 'Shares your skills';
  }
}
