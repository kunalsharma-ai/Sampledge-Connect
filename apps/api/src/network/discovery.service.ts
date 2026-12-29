import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DISCOVER_FILTERS,
  audienceSees,
  shortName,
  DiscoverQuerySchema,
  type DiscoverCard,
  type DiscoverFacet,
  type DiscoverFilter,
  type DiscoverPage,
  type DiscoverPerson,
  type SuggestedPerson,
  type SuggestionReason,
  type PeopleMatch,
  type PeopleTypeahead,
  PeopleTypeaheadQuerySchema,
  searchWords,
} from '@sampledge/contracts';
import { countryByCode } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { InsightsService } from '../insights/insights.service.js';
import * as insight from '../insights/insight-events.js';
import { NetworkService, toPerson } from './network.service.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { NetworkSettingsService } from './network-settings.service.js';
import {
  DiscoveryIndexer,
  nearMark,
  visibleCard,
  type DiscoveryDoc,
  type ViewerRelation,
} from './discovery-index.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches a word that starts with the text ("prod" finds "Senior Product Manager"). */
const wordStart = (s: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(s.trim())}`, 'iu');
const CANDIDATES = 600;
/** So many suggestions a member of MADP's panels always has, if there are so many people. */
const MEMBER_SUGGESTIONS = 24;
const COUNT_TTL_MS = 10 * 60_000;
const NEW_MS = 14 * 86_400_000;

/** The same number all day for the same text, spread evenly. */
const turn = (s: string) => createHash('sha1').update(s).digest().readUInt32BE(0);

/** Details the search bar's words are matched against (index field), strongest first. */
const TEXT_FIELDS: [Exclude<PeopleMatch, 'handle' | 'name'>, string][] = [
  ['title', 'discovery.title'],
  ['company', 'discovery.company'],
  ['industry', 'discovery.industry'],
  ['skill', 'discovery.skills'],
  ['interest', 'discovery.interests'],
  ['school', 'discovery.schools'],
  ['city', 'discovery.city'],
];
const CARD_TEXT: Record<Exclude<PeopleMatch, 'handle' | 'name'>, (c: DiscoverCard) => string[]> = {
  title: (c) => (c.title ? [c.title] : []),
  company: (c) => (c.company ? [c.company] : []),
  industry: (c) => (c.industry ? [c.industry] : []),
  skill: (c) => c.skills,
  interest: (c) => c.interests ?? [],
  school: (c) => (c.school ? [c.school] : []),
  city: (c) => [c.city, c.region].filter((x): x is string => !!x),
};
const MATCH_RANK: Record<PeopleMatch, number> = {
  name: 0,
  handle: 1,
  title: 2,
  company: 3,
  industry: 4,
  skill: 5,
  interest: 6,
  school: 7,
  city: 8,
};

/**
 * What the search words match on this person, using only what the viewer may see: the name and
 * Connect ID when they allow finding them by name, details on their card when they allow people
 * search (or you're connected). Every word must match somewhere; null when one doesn't.
 */
function textMatch(
  p: NetworkProfileDoc,
  card: DiscoverCard,
  words: string[],
  whole: string,
  connected: boolean,
  colleague = false,
): PeopleMatch | null {
  if (whole && p.handle === whole) return 'handle';
  const byName = colleague || p.privacy?.discoverableByName !== false;
  const bySearch = colleague || connected || p.privacy?.discoverableInSearch !== false;
  // Only the part of the name this viewer sees finds somebody.
  const shownName = audienceSees(p.privacy?.fullName ?? 'everyone', { connection: connected })
    ? p.displayName
    : shortName(p.displayName);
  let best: PeopleMatch | null = null;
  for (const w of words) {
    const re = wordStart(w);
    let hit: PeopleMatch | null = null;
    if (byName && re.test(shownName)) hit = 'name';
    else if (byName && p.handle.startsWith(w)) hit = 'handle';
    else if (bySearch)
      hit = TEXT_FIELDS.find(([k]) => CARD_TEXT[k](card).some((x) => re.test(x)))?.[0] ?? null;
    if (!hit) return null;
    if (!best || MATCH_RANK[hit] < MATCH_RANK[best]) best = hit;
  }
  return best;
}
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
  interests: 2,
  country: 1,
  new: 1,
  explore: 0,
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
    private readonly panels: PanelAccess,
    private readonly console: NetworkSettingsService,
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
    await this.network.assertNetwork(ctx);
    const q = parse(DiscoverQuerySchema, query);
    await this.console.assertPart(ctx.userId, 'discovery');
    await this.rateLimit.consume('network_search', `${ctx.userId}`);
    return this.search(ctx, q, false);
  }

  /**
   * The People search bar's suggestions as you type (docs/discovery.md → Search bar): the same
   * search and privacy rules as {@link discover}, a few people, no facets. Its own, larger rate
   * limit (a keystroke or two a second, debounced by the apps).
   */
  async typeahead(ctx: TenantContext, query: unknown): Promise<PeopleTypeahead> {
    await this.network.assertNetwork(ctx);
    const t = parse(PeopleTypeaheadQuerySchema, query);
    await this.console.assertPart(ctx.userId, 'discovery');
    if (searchWords(t.q).length === 0) return { q: t.q, items: [], total: 0 };
    await this.rateLimit.consume('network_typeahead', `${ctx.userId}`);
    const q = parse(DiscoverQuerySchema, { q: t.q, limit: t.limit });
    const page = await this.search(ctx, q, true);
    return { q: t.q, items: page.items, total: page.total };
  }

  private async search(
    ctx: TenantContext,
    q: ReturnType<typeof DiscoverQuerySchema.parse>,
    typeahead: boolean,
  ): Promise<DiscoverPage> {
    const net = await this.network.net();
    const filters = DISCOVER_FILTERS.filter((f) => !!q[f]);
    const term = (q.q ?? '').replace(/^@/, '').trim();
    const lower = term.toLowerCase();
    const words = searchWords(term);
    const empty: DiscoverPage = {
      items: [],
      total: 0,
      nextPage: null,
      facets: { country: [], industry: [], company: [], city: [] },
    };
    if (!filters.length && !words.length && !q.degree && !q.openToWork) return empty;

    const v = await this.viewer(ctx.userId);
    const mine = await this.network.profileOf(ctx.userId);
    // Your own organization's members are your colleagues: they're in your directory already,
    // so they're found by name and details even if they never opened the Social side.
    const home = mine?.homeTenantId ?? null;
    if (home && words.length) await this.network.ensureColleagues(home, words);
    const and: object[] = [
      { userId: { $nin: [ctx.userId, ...v.hidden] } },
      { suspendedAt: { $not: { $type: 'date' } } },
    ];
    // Details (designation, company, skills…) only find people who allow people search, and
    // your own connections.
    const searchAllowed = {
      $or: [
        { 'privacy.discoverableInSearch': { $ne: false } },
        { userId: { $in: [...v.conns] } },
        ...(home ? [{ homeTenantId: home }] : []),
      ],
    };
    const byNameAllowed = home
      ? { $or: [{ 'privacy.discoverableByName': true }, { homeTenantId: home }] }
      : { 'privacy.discoverableByName': true };
    if (words.length) {
      // Every word has to match somewhere: name, Connect ID, or a shared detail.
      const perWord = words.map((w) => ({
        $or: [
          { $and: [{ displayName: wordStart(w) }, byNameAllowed] },
          { $and: [{ handle: new RegExp(`^${escapeRe(w)}`) }, byNameAllowed] },
          {
            $and: [
              { $or: TEXT_FIELDS.map(([, field]) => ({ [field]: wordStart(w) })) },
              searchAllowed,
            ],
          },
        ],
      }));
      and.push({ $or: [{ handle: lower }, { $and: perWord }] });
    }
    for (const f of filters) {
      const val = String(q[f]);
      and.push({ [INDEX_FIELD[f]]: f === 'country' ? val : wordStart(val) });
    }
    // Searching by details (not by name): only people who allow it, and your own connections.
    if (filters.length || q.openToWork || (!words.length && q.degree)) and.push(searchAllowed);
    if (q.degree === '1') and.push({ userId: { $in: [...v.conns] } });
    if (q.openToWork) and.push({ 'discovery.openToWork': true });
    const rows = await net.network_profiles
      .find({ $and: and } as never, { limit: CANDIDATES })
      .toArray();

    // Privacy: re-check every filter and every word against what this viewer may see.
    const orgCache = new Map<string, boolean>();
    const matches: {
      p: NetworkProfileDoc;
      card: DiscoverCard;
      matched: DiscoverFilter[];
      matchedOn: PeopleMatch | null;
    }[] = [];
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
      let matchedOn: PeopleMatch | null = null;
      if (words.length) {
        matchedOn = textMatch(
          p,
          card,
          words,
          lower,
          v.conns.has(p.userId),
          !!home && p.homeTenantId === home,
        );
        if (!matchedOn) continue;
      }
      matches.push({ p, card, matched: filters, matchedOn });
    }

    // Degree, then rank.
    const degrees = await this.network.degrees(
      ctx.userId,
      matches.map((m) => m.p.userId),
    );
    const want = q.degree ? Number(q.degree) : null;
    const myCard = mine
      ? visibleCard(mine, ctx.userId, { self: true, connection: true, following: true })
      : null;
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
        if (m.matchedOn === 'name' || m.matchedOn === 'handle') score += 10;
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
      matchedOn: m.matchedOn,
    }));
    if (typeahead) return { ...empty, items, total: ranked.length };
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

  async suggestions(ctx: TenantContext, round = 0): Promise<SuggestedPerson[]> {
    const net = await this.network.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'suggestions');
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
      const near = [...new Set(rows.map((r) => r.otherUserId))].filter((id) => !skip.has(id));
      // The same rule as on profiles: nobody comes up through a connection somebody hides.
      for (const [id, d] of await this.network.degrees(ctx.userId, near.slice(0, 5000)))
        if (d.mutual) mutual.set(id, d.mutual);
    }
    const like: object[] = [];
    // Members of MADP's panels are matched on their city (when both switched Nearby on), and on
    // who they know. Never on work, school or anything else from a profile.
    const member = await this.panels.isMember(ctx.userId);
    const x = member
      ? me.discovery && {
          ...me.discovery,
          company: null,
          industry: null,
          title: null,
          schools: [],
          skills: [],
          interests: [],
        }
      : withoutHidden(me.discovery);
    // Living in the same place brings two people together only when both switched Nearby on.
    const near = nearMark(me, me.discovery);
    if (x?.company) like.push({ 'discovery.company': x.company });
    if (x?.industry) like.push({ 'discovery.industry': x.industry });
    if (x?.title) like.push({ 'discovery.title': x.title });
    if (near) like.push({ 'directory.words': near });
    if (x?.schools.length) like.push({ 'discovery.schools': { $in: x.schools } });
    if (x?.interests?.length) like.push({ 'discovery.interests': { $in: x.interests } });
    if (x?.skills.length) like.push({ 'discovery.skills': { $in: x.skills } });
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
      // Where somebody has their account is never a reason: only what both put in their profile.
      if (!member && sameText(card.company, x?.company)) reasons.push('company');
      if (card.school && x?.schools.includes(card.school.toLowerCase())) reasons.push('school');
      if (followerSet.has(p.userId)) reasons.push('follows_you');
      if (!member && sameText(card.industry, x?.industry)) reasons.push('industry');
      if (!member && sameText(card.title, x?.title)) reasons.push('title');
      if (near && p.directory?.words.includes(near)) reasons.push('city');
      const shared = card.skills.filter((s) => x?.skills.includes(s.toLowerCase())).length;
      if (shared >= 2) reasons.push('skills');
      const fun = (card.interests ?? []).filter((s) =>
        x?.interests?.includes(s.toLowerCase()),
      ).length;
      if (fun) reasons.push('interests');
      if (!reasons.length) continue;
      const score =
        reasons.reduce((n, r) => n + REASON_WEIGHT[r], 0) +
        Math.min(m, 10) * 1.5 +
        Math.min(shared, 3) +
        Math.min(fun, 3);
      // Strongest first; three or more mutual connections beats everything but an invite.
      const weight = (r: SuggestionReason) => (r === 'mutual' && m >= 3 ? 7 : REASON_WEIGHT[r]);
      reasons.sort((a, b) => weight(b) - weight(a));
      scored.push({ p, card, reasons, score });
    }
    // Equal scores turn every day and differ for each person, so nobody is suggested to everybody.
    const day = new Date().toISOString().slice(0, 10);
    const place = new Map(scored.map((s) => [s, turn(`${ctx.userId}:${s.p.userId}:${day}`)]));
    scored.sort((a, b) => b.score - a.score || place.get(a)! - place.get(b)!);
    // "Refresh" turns the page: the next people, and from the start again after the last ones.
    const from = scored.length > 30 ? (round * 30) % scored.length : 0;
    const top = [...scored.slice(from), ...scored.slice(0, from)].slice(0, 30);
    if (member && top.length < MEMBER_SUGGESTIONS) {
      for (const s of top) skip.add(s.p.userId);
      const more = await this.others(
        me,
        skip,
        MEMBER_SUGGESTIONS - top.length,
        round ? `${day}:${round}` : day,
      );
      for (const p of more) {
        if (!(await this.orgAllows(p, orgCache)) || (await this.policy.pairBlockedReason(me, p)))
          continue;
        const card = visibleCard(p, ctx.userId, this.rel(v, p.userId));
        const reason: SuggestionReason = sameText(card.country, myCard.country)
          ? 'country'
          : Date.now() - (p.directory?.since?.getTime() ?? 0) < NEW_MS
            ? 'new'
            : 'explore';
        top.push({ p, card, reasons: [reason], score: 0 });
      }
    }
    const withRel = await this.network.withRelationships(
      ctx.userId,
      top.map((s) => s.p),
    );
    return top
      .map((s, i) => ({
        ...withRel[i]!,
        card: s.card,
        reasons: s.reasons,
        reason: reasonText(s.reasons[0]!, s.card, x?.interests ?? [], mutual.get(s.p.userId) ?? 0),
      }))
      .filter((s) => s.relationship.connection === 'none');
  }

  private readonly counts = new Map<string, { at: number; n: number }>();
  /**
   * People from the open list (people-directory.service.ts), of the same country first. Where in the
   * list it starts turns every day and is different for each person.
   */
  private async others(
    me: NetworkProfileDoc,
    skip: Set<string>,
    want: number,
    day: string,
  ): Promise<NetworkProfileDoc[]> {
    const net = await this.network.net();
    const found: NetworkProfileDoc[] = [];
    const country = me.discovery?.country ?? null;
    for (const where of country ? [{ 'discovery.country': country }, {}] : [{}]) {
      const listed = {
        suspendedAt: null,
        colleaguesOnly: { $ne: true },
        'privacy.discoverableInSearch': { $ne: false },
        'privacy.discoverableByName': { $ne: false },
        'privacy.showInSuggestions': { $ne: false },
        ...where,
      };
      const key = 'discovery.country' in where ? country! : '';
      let c = this.counts.get(key);
      if (!c || Date.now() - c.at > COUNT_TTL_MS) {
        c = { at: Date.now(), n: await net.network_profiles.countDocuments(listed as never) };
        this.counts.set(key, c);
      }
      const start = c.n ? turn(`${me.userId}:${day}`) % c.n : 0;
      // From there to the end, then from the beginning.
      for (const from of start ? [start, 0] : [0]) {
        const left = want - found.length;
        if (left <= 0) return found;
        const rows = await net.network_profiles
          .find(
            { ...listed, userId: { $nin: [...skip, ...found.map((p) => p.userId)] } } as never,
            { sort: { 'directory.since': -1, userId: 1 }, skip: from, limit: left },
          )
          .toArray();
        found.push(...rows);
      }
    }
    return found;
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

/** Parts of your own profile set to Hidden aren't used to find people like you. */
function withoutHidden(x: DiscoveryDoc | undefined): DiscoveryDoc | undefined {
  if (!x) return x;
  const off = (a: string | undefined) => a === 'hidden';
  return {
    ...x,
    ...(off(x.aud.work) ? { company: null, industry: null, title: null } : {}),
    ...(off(x.aud.company) ? { company: null } : {}),
    ...(off(x.aud.location) ? { city: null } : {}),
    ...(off(x.aud.education) ? { schools: [] } : {}),
    ...(off(x.aud.skills) ? { skills: [] } : {}),
    ...(off(x.aud.interests) ? { interests: [] } : {}),
  };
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
  interests: string[],
  mutual: number,
): string {
  switch (r) {
    case 'mutual':
      return `${mutual} mutual connection${mutual === 1 ? '' : 's'}`;
    case 'invite':
      return 'Joined from your invite';
    case 'follows_you':
      return 'Follows you';
    case 'interests':
      return `Also likes ${(card.interests ?? []).find((s) => interests.includes(s.toLowerCase())) ?? 'what you like'}`;
    case 'organization':
      return 'Say hello';
    case 'company':
      return `Also works at ${card.company}`;
    case 'school':
      return `Also studied at ${card.school}`;
    case 'industry':
      return `Also in ${card.industry}`;
    case 'title':
      return `Also a ${card.title}`;
    case 'city':
      return card.city ? `Also in ${card.city}` : 'Near you';
    case 'skills':
      return 'Shares your skills';
    case 'country':
      return `Also in ${countryByCode(card.country ?? '')?.name ?? 'your country'}`;
    case 'new':
      return 'New on SampConnect';
    case 'explore':
      return 'Say hello';
  }
}
