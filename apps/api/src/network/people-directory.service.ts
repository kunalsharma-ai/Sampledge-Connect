import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import type { z } from 'zod';
import {
  ConnectPeopleQuerySchema,
  INTEREST_GROUPS,
  NETWORK_TOPICS,
  NEW_MEMBER_DAYS,
  PEOPLE_FILTERS,
  PEOPLE_SEGMENTS,
  PeopleFilterShape,
  PeopleOptionsQuerySchema,
  countryByCode,
  readSearch,
  singular,
  type ConnectPeoplePage,
  type ConnectPeopleQuery,
  type PeopleGroup,
  type PeopleShelves,
  type PeopleOption,
  type PeopleOptionsQuery,
  type PeopleSetup,
  type SearchIntent,
} from '@sampledge/contracts';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { nearMark, plainWords, visibleCard } from './discovery-index.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { ProfileIdentityService } from '../directory/profile-identity.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { NetworkService } from './network.service.js';
import { RateLimitService } from '../redis/redis.module.js';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const POLICY_TTL_MS = 15_000;
const ACTIVE_MS = 2 * 86_400_000;
const SHELF = 12;
const POPULAR_TTL_MS = 10 * 60_000;
/** So many connections make somebody popular. */
const POPULAR_FROM = 3;
/** Who may be listed without anybody searching for them. */
const OPEN = {
  'privacy.discoverableInSearch': { $ne: false },
  'privacy.discoverableByName': { $ne: false },
};
/** Filters of the panel that MADP can take away; the older ones have their own switches. */
const NEW_FILTERS = Object.keys(PeopleFilterShape).filter(
  (k): k is Exclude<keyof typeof PeopleFilterShape, 'segment'> => k !== 'segment',
);
/** So many people are put in the best order; after that it is worth another word. */
const BEST_OF = 500;
const mark = (prefix: string, list: string[]) =>
  list.length
    ? [{ 'directory.words': { $in: list.map((v) => `${prefix}${v.toLowerCase()}`) } }]
    : [];
/** Where the values of a filter come from: the public mark, the value and how it is written. */
const OPTION_SOURCE: Record<PeopleOptionsQuery['field'], [string, string, string]> = {
  countries: [':n:', 'discovery.country', 'discovery.country'],
  regions: [':r:', 'discovery.region', 'discovery.d.region'],
  cities: [':c:', 'discovery.city', 'discovery.d.city'],
  industries: [':ind:', 'discovery.career.industry', 'discovery.career.industry'],
  titles: [':jt:', 'discovery.career.title', 'discovery.career.title'],
  departments: [':dep:', 'discovery.career.department', 'discovery.career.department'],
  sectors: [':sec:', 'discovery.basics.sector', 'discovery.basics.sector'],
  professions: [':prof:', 'discovery.basics.profession', 'discovery.basics.profession'],
  specialities: [':spec:', 'discovery.basics.specialisation', 'discovery.basics.specialisation'],
  experience: [':e:', 'discovery.basics.experience', 'discovery.basics.experience'],
  languages: [':l:', 'discovery.basics.preferredLanguage', 'discovery.basics.preferredLanguage'],
  skills: [':k:', '', ''],
};
/** A badge that is over is no status any more, whatever the index still says. */
const badgeOn = () => ({
  $or: [{ 'discovery.badge.until': null }, { 'discovery.badge.until': { $gt: new Date() } }],
});
const statusFilter = (list: string[]): object => ({
  $or: [
    { $and: [{ 'directory.words': { $in: list.map((m) => `:b:${m}`) } }, badgeOn()] },
    ...(list.includes('open_to_work') ? [{ 'directory.words': ':w:open_to_work' }] : []),
  ],
});
/** One part of what somebody typed: its words, or what they mean. */
const termFilter = (t: SearchIntent['terms'][number]): object => {
  const words = t.words.flatMap(plainWords).map(singular);
  const said = {
    $and: words.map((w) => ({ 'directory.words': new RegExp(`^${escapeRe(w)}`) })),
  };
  return {
    $or: [
      ...(words.length ? [said] : []),
      ...(t.status ? [statusFilter([t.status])] : []),
      ...(t.country ? [{ 'directory.words': `:n:${t.country.toLowerCase()}` }] : []),
    ],
  };
};
/** The panel of filters. Several values of one filter mean any of them. */
function filtersOf(q: z.output<typeof ConnectPeopleQuerySchema>): object[] {
  const cc = q.countries.map((c) => c.toLowerCase());
  const within = (prefix: string, list: string[]) =>
    cc.length
      ? mark(
          prefix,
          cc.flatMap((c) => list.map((v) => `${c}:${v}`)),
        )
      : [];
  return [
    ...(q.segment ? [{ 'directory.words': `:g:${q.segment}` }] : []),
    ...mark(':n:', q.countries),
    ...within(':r:', q.regions),
    ...within(':c:', q.cities),
    ...mark(':a:', q.attributes),
    ...(q.status.length ? [statusFilter(q.status)] : []),
    ...mark(':jt:', q.titles),
    ...mark(':dep:', q.departments),
    ...mark(':ind:', q.industries),
    ...mark(':sec:', q.sectors),
    ...mark(':prof:', q.professions),
    ...mark(':spec:', q.specialities),
    ...mark(':e:', q.experience),
    ...mark(':k:', q.skills),
    ...mark(':l:', q.languages),
    ...(q.verified ? [{ 'directory.words': ':verified' }] : []),
  ];
}
/** The interests the app itself offers. */
const OPEN_INTERESTS = new Set(
  [...INTEREST_GROUPS.flatMap((g) => g.items), ...Object.values(NETWORK_TOPICS).flat()]
    .filter((t) => t !== 'Healthcare')
    .map((t) => t.toLowerCase()),
);

/**
 * Everyone in the Network (docs/discovery.md → Everyone): people with a personal account, people
 * from every organization that allows it and members of MADP's panels, in one list, page by page
 * without an upper limit, or only who matches. Every condition is answered by an index, and a page
 * starts where the last one ended, so page 200 costs the same as page 1.
 */
@Injectable()
export class PeopleDirectoryService {
  constructor(
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
    private readonly db: TenantDb,
    private readonly console: NetworkSettingsService,
    private readonly presence: PresenceService,
    private readonly panels: PanelAccess,
    private readonly identity: ProfileIdentityService,
    private readonly jobs: JobsService,
  ) {}
  private off: { at: number; ids: string[] } | null = null;

  /** Organizations that turned SampConnect Network off: their members are not listed. */
  private async closedOrganizations(): Promise<string[]> {
    if (this.off && Date.now() - this.off.at < POLICY_TTL_MS) return this.off.ids;
    const rows = await this.db.raw
      .collection<{ tenantId: string }>('tenant_settings')
      .find({ 'networkPolicy.enabled': false }, { projection: { tenantId: 1 } })
      .toArray();
    this.off = { at: Date.now(), ids: rows.map((r) => r.tenantId) };
    return this.off.ids;
  }

  /** Everybody this person may come across in a list. */
  private async listed(meId: string): Promise<object[]> {
    const net = await this.network.net();
    const [blocks, closed] = await Promise.all([
      net.network_blocks.find({ $or: [{ userId: meId }, { blockedUserId: meId }] }).toArray(),
      this.closedOrganizations(),
    ]);
    const hidden = blocks.map((b) => (b.userId === meId ? b.blockedUserId : b.userId));
    return [
      // Suspended, closed, waiting to join and under 18 all have `suspendedAt`.
      { suspendedAt: null, userId: { $nin: [meId, ...hidden] } },
      { colleaguesOnly: { $ne: true } },
      ...(closed.length ? [{ homeTenantId: { $nin: closed } }] : []),
    ];
  }

  /** The interests to look for: what they chose for Discover, else what is on their profile. */
  private async interestsOf(me: NetworkProfileDoc): Promise<string[]> {
    const mine = me.look?.topics.length
      ? me.look.topics.map((t) => t.toLowerCase())
      : (me.discovery?.interests ?? []);
    // For members of MADP's panels only the interests anybody can pick from the list count, so
    // nothing somebody typed about themselves (their health, say) ever brings people together.
    return (await this.panels.isMember(me.userId))
      ? mine.filter((t) => OPEN_INTERESTS.has(t))
      : mine;
  }

  /** What each quick filter means. null: it can find nobody. */
  private async groupFilter(me: NetworkProfileDoc, g: PeopleGroup): Promise<object | null> {
    switch (g) {
      case 'professionals':
        return { 'directory.words': ':work' };
      case 'education':
        return { 'directory.words': ':edu' };
      case 'new':
        return {
          'directory.since': { $gt: new Date(Date.now() - NEW_MEMBER_DAYS * 86_400_000) },
          'privacy.hiddenFrom': { $ne: 'new' },
        };
      case 'interests': {
        const mine = await this.interestsOf(me);
        return mine.length ? { 'directory.words': { $in: mine.map((t) => `:i:${t}`) } } : null;
      }
      case 'nearby': {
        const near = nearMark(me, me.discovery);
        return near ? { 'directory.words': near } : null;
      }
      case 'mutual': {
        const ids = await this.friendsOfFriends(me.userId);
        return ids.length ? { userId: { $in: ids } } : null;
      }
    }
  }

  /** People who know somebody this person knows, as far as both let that be seen. */
  private async friendsOfFriends(meId: string): Promise<string[]> {
    const net = await this.network.net();
    const mine = (
      await net.network_connections
        .find({ userId: meId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray()
    ).map((c) => c.otherUserId);
    if (!mine.length) return [];
    const own = new Set([meId, ...mine]);
    const rows = await net.network_connections
      .find({ userId: { $in: mine } }, { projection: { otherUserId: 1 }, limit: 20_000 })
      .toArray();
    const near = [...new Set(rows.map((r) => r.otherUserId))].filter((id) => !own.has(id));
    const degrees = await this.network.degrees(meId, near.slice(0, 5000));
    return [...degrees].filter(([, d]) => d.mutual).map(([id]) => id);
  }

  async people(ctx: TenantContext, query: unknown): Promise<ConnectPeoplePage> {
    const q = parse(ConnectPeopleQuerySchema, query as ConnectPeopleQuery);
    await this.console.assertPart(ctx.userId, 'discovery');
    await this.rateLimit.consume('network_typeahead', ctx.userId);
    const net = await this.network.assertNetwork(ctx);
    const me = q.groups.length ? await this.network.requireProfile(ctx.userId) : null;
    const groups = me ? await Promise.all(q.groups.map((g) => this.groupFilter(me, g))) : [];
    const options = await this.identity.options();
    if (q.segment && !options.segments.includes(q.segment))
      return { items: [], total: 0, next: null };
    if (NEW_FILTERS.some((f) => q[f]?.length && !options.peopleFilters.includes(f)))
      throw forbidden('This filter is not in use');
    if (groups.includes(null)) return { items: [], total: 0, next: null };

    const intent = readSearch(q.q);
    const wanted = [
      ...plainWords(q.title).map((w) => `t:${w}`),
      ...plainWords(q.company).map((w) => `c:${w}`),
      ...plainWords(q.interest).map((w) => `i:${w}`),
      ...plainWords(q.city).map((w) => `p:${w}`),
      ...plainWords(q.industry).map((w) => `:d:${w}`),
      ...plainWords(q.school).map((w) => `:s:${w}`),
      ...(q.country ? [`:n:${q.country.toLowerCase()}`] : []),
    ].slice(0, 10);
    const base = [
      ...(await this.listed(ctx.userId)),
      // Listing everyone shows who may be found by name and in search; who turned one of them off
      // is only found by the other (discovery-index.ts → directoryWords).
      ...(wanted.length || intent.terms.length ? [] : [OPEN]),
      ...(q.letter
        ? [
            {
              'directory.sort': q.letter === '#' ? { $not: /^[a-z]/ } : new RegExp(`^${q.letter}`),
            },
          ]
        : []),
      ...wanted.map((w) => ({ 'directory.words': new RegExp(`^${escapeRe(w)}`) })),
      ...intent.terms.map(termFilter),
      ...filtersOf(q),
      ...(groups as object[]),
    ];
    if (q.sort === 'best' && intent.terms.length) return this.best(ctx.userId, base, q);
    const newest = q.sort !== 'name';
    const and = [...base, ...(q.cursor ? [this.after(q.cursor, newest)] : [])];
    const where = (list: object[]) => ({ $and: list }) as Filter<NetworkProfileDoc>;
    const [rows, total] = await Promise.all([
      net.network_profiles
        .find(where(and), {
          sort: newest ? { 'directory.since': -1, userId: 1 } : { 'directory.sort': 1, userId: 1 },
          limit: q.limit + 1,
        })
        .toArray(),
      q.cursor ? null : net.network_profiles.countDocuments(where(base)),
    ]);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: await this.cards(ctx.userId, page),
      total,
      next:
        rows.length > q.limit && last
          ? Buffer.from(
              JSON.stringify([
                newest ? (last.directory?.since?.getTime() ?? 0) : (last.directory?.sort ?? ''),
                last.userId,
              ]),
            ).toString('base64url')
          : null,
    };
  }

  /** Who fits the words best first: the name, then who they say they are, then the rest. */
  private async best(
    meId: string,
    base: object[],
    q: z.output<typeof ConnectPeopleQuerySchema>,
  ): Promise<ConnectPeoplePage> {
    const net = await this.network.net();
    const at = q.cursor ? Number(/^best:(\d{1,4})$/.exec(q.cursor)?.[1] ?? NaN) : 0;
    if (Number.isNaN(at))
      throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
    const where = { $and: base } as Filter<NetworkProfileDoc>;
    const [rows, total] = await Promise.all([
      net.network_profiles
        .find(where, {
          sort: { 'directory.since': -1, userId: 1 },
          limit: BEST_OF,
          projection: { userId: 1, 'directory.sort': 1, 'directory.words': 1 },
        })
        .toArray(),
      q.cursor ? null : net.network_profiles.countDocuments(where),
    ]);
    const words = plainWords(q.q).map(singular);
    const score = (p: (typeof rows)[number]) => {
      const names = (p.directory?.sort ?? '').split(' ');
      const all = p.directory?.words ?? [];
      return words.reduce(
        (n, w) =>
          n +
          (names.some((x) => x === w) ? 8 : names.some((x) => x.startsWith(w)) ? 5 : 0) +
          (all.some((x) => x.startsWith(`t:${w}`)) ? 4 : 0) +
          (all.some((x) => x.startsWith(`i:${w}`)) ? 1 : 0),
        all.includes(':verified') ? 0.5 : 0,
      );
    };
    const ranked = rows
      .map((p, i) => ({ id: p.userId, i, s: score(p) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.id);
    const ids = ranked.slice(at, at + q.limit);
    const page = await net.network_profiles.find({ userId: { $in: ids } }).toArray();
    page.sort((a, b) => ids.indexOf(a.userId) - ids.indexOf(b.userId));
    return {
      items: await this.cards(meId, page),
      total,
      next: at + q.limit < ranked.length ? `best:${at + q.limit}` : null,
    };
  }

  /** GET /v1/connect/people/setup */
  async setup(ctx: TenantContext): Promise<PeopleSetup> {
    await this.network.assertNetwork(ctx);
    const o = await this.identity.options();
    const member = await this.panels.isMember(ctx.userId);
    return {
      segments: PEOPLE_SEGMENTS.filter((s) => o.segments.includes(s)),
      // Panel members have no companies on their profiles.
      filters: PEOPLE_FILTERS.filter(
        (f) => o.peopleFilters.includes(f) && !(member && f === 'company'),
      ),
      attributes: o.attributes
        .filter((a) => a.active && o.segments.includes(a.group))
        .map(({ id, label, group, words }) => ({ id, label, group, words })),
    };
  }

  /** GET /v1/connect/people/options: what there is to choose, from what people show to everyone. */
  async options(ctx: TenantContext, query: unknown): Promise<PeopleOption[]> {
    const q = parse(PeopleOptionsQuerySchema, query as PeopleOptionsQuery);
    await this.console.assertPart(ctx.userId, 'discovery');
    await this.rateLimit.consume('network_typeahead', ctx.userId);
    if (!(await this.identity.options()).peopleFilters.includes(q.field))
      throw forbidden('This filter is not in use');
    const net = await this.network.assertNetwork(ctx);
    const cc = q.countries.map((c) => c.toLowerCase());
    if ((q.field === 'regions' || q.field === 'cities') && !cc.length) return [];
    const [prefix, value, label] = OPTION_SOURCE[q.field];
    const many = q.field === 'skills';
    // The same words in capitals and in small letters are one value.
    const same = /^discovery\.(career|basics)\./.test(value);
    const marks = cc.length && prefix.length === 3 ? cc.map((c) => `${prefix}${c}:`) : [prefix];
    const rows = await net.network_profiles
      .aggregate<{ _id: string; label: string; n: number }>([
        {
          $match: {
            $and: [
              ...(await this.listed(ctx.userId)),
              OPEN,
              { 'directory.words': new RegExp(`^(?:${marks.map(escapeRe).join('|')})`) },
              ...(cc.length && value.startsWith('discovery.')
                ? [{ 'discovery.country': { $in: q.countries } }]
                : []),
              ...(q.field === 'cities' && q.regions.length
                ? [{ 'discovery.region': { $in: q.regions.map((r) => r.toLowerCase()) } }]
                : []),
            ],
          },
        },
        ...(many
          ? [
              { $project: { w: '$directory.words' } },
              { $unwind: '$w' },
              { $match: { w: /^:k:/ } },
              { $group: { _id: { $substrCP: ['$w', 3, 80] }, n: { $sum: 1 } } },
            ]
          : [
              {
                $group: {
                  _id: same ? { $toLower: `$${value}` } : `$${value}`,
                  label: { $first: `$${label}` },
                  n: { $sum: 1 },
                },
              },
            ]),
        ...(q.q ? [{ $match: { _id: new RegExp(`(^|\\s)${escapeRe(q.q)}`, 'i') } }] : []),
        { $sort: { n: -1, _id: 1 } },
        { $limit: 300 },
      ])
      .toArray();
    return rows
      .filter((r) => r._id)
      .map((r) => ({
        value: r._id,
        label:
          q.field === 'countries'
            ? (countryByCode(r._id)?.name ?? r._id)
            : (r.label ?? r._id.charAt(0).toUpperCase() + r._id.slice(1)),
        count: r.n,
      }));
  }

  private async cards(
    meId: string,
    page: NetworkProfileDoc[],
  ): Promise<ConnectPeoplePage['items']> {
    const [rel, jobs] = await Promise.all([
      this.network.withRelationships(meId, page),
      this.jobs.openOf(page.map((p) => p.userId)),
    ]);
    return page.map((p, i) => {
      const r = rel[i]!.relationship;
      return {
        ...rel[i]!,
        card: {
          ...visibleCard(p, meId, {
            self: false,
            connection: r.connection === 'connected',
            following: r.following,
          }),
          ...(jobs.has(p.userId) ? { openJobs: jobs.get(p.userId)! } : {}),
        },
        mutual: r.mutualConnections ?? 0,
      };
    });
  }

  private popular: { at: number; ids: string[] } | null = null;
  /**
   * Who many people are connected with, worked out every ten minutes. Only of people who let everybody
   * see their connections; how many there are is never shown.
   */
  private async wellKnown(): Promise<string[]> {
    if (this.popular && Date.now() - this.popular.at < POPULAR_TTL_MS) return this.popular.ids;
    const net = await this.network.net();
    const rows = await net.network_connections
      .aggregate<{ _id: string; n: number }>([
        { $group: { _id: '$userId', n: { $sum: 1 } } },
        { $match: { n: { $gte: POPULAR_FROM } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: 300 },
      ])
      .toArray();
    const open = await net.network_profiles
      .find(
        {
          userId: { $in: rows.map((r) => r._id) },
          'privacy.hiddenFrom': { $ne: 'popular' },
          'privacy.connectionList': { $in: ['everyone', 'members', null] },
          'privacy.privateAccount': { $ne: true },
        } as never,
        { projection: { userId: 1 } },
      )
      .toArray();
    const ok = new Set(open.map((p) => p.userId));
    this.popular = { at: Date.now(), ids: rows.map((r) => r._id).filter((id) => ok.has(id)) };
    return this.popular.ids;
  }

  /**
   * GET /v1/network/shelves: Discover's sections (docs/discovery.md → Discover). Everybody stands in
   * one section at most, nobody somebody is connected with or put away comes up, and each section
   * leaves out who chose to stay out of it.
   */
  async shelves(ctx: TenantContext): Promise<PeopleShelves> {
    const net = await this.network.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'discovery');
    const me = await this.network.requireProfile(ctx.userId);
    const [listed, known, away, popular] = await Promise.all([
      this.listed(ctx.userId),
      net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 5000 })
        .toArray(),
      net.network_suggestion_dismissals
        .find({ userId: ctx.userId }, { projection: { dismissedUserId: 1 } })
        .toArray(),
      this.wellKnown(),
    ]);
    const used = new Set([
      ...known.map((c) => c.otherUserId),
      ...away.map((d) => d.dismissedUserId),
    ]);
    const take = async (where: object | null, order?: string[]) => {
      if (!where) return [];
      const rows = await net.network_profiles
        .find({ $and: [...listed, OPEN, { userId: { $nin: [...used] } }, where] } as never, {
          sort: { 'directory.since': -1, userId: 1 },
          limit: order ? order.length : SHELF,
        })
        .toArray();
      if (order) rows.sort((a, b) => order.indexOf(a.userId) - order.indexOf(b.userId));
      const list = rows.slice(0, SHELF);
      for (const p of list) used.add(p.userId);
      return this.cards(ctx.userId, list);
    };
    // One after the other, the most personal first: whoever stands in one is left out of the next.
    const nearby = me.privacy.nearby ? await take(await this.groupFilter(me, 'nearby')) : null;
    const interests = await take(await this.groupFilter(me, 'interests'));
    const professionals = await take(await this.groupFilter(me, 'professionals'));
    const top = popular.filter((id) => !used.has(id)).slice(0, SHELF * 3);
    const wellKnown = await take(top.length ? { userId: { $in: top } } : null, top);
    const fresh = await take(await this.groupFilter(me, 'new'));
    return {
      new: fresh,
      interests,
      professionals,
      popular: wellKnown,
      nearby,
      city: me.discovery?.d.city ?? null,
    };
  }

  /**
   * GET /v1/network/active: people who were here in the last two days, as far as they show it
   * (docs/presence.md). Somebody who hides being online and last seen never comes up.
   */
  async active(ctx: TenantContext): Promise<ConnectPeoplePage['items']> {
    const net = await this.network.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'recentlyActive');
    const since = new Date(Date.now() - ACTIVE_MS);
    const [devices, hidden, closed] = await Promise.all([
      net.devices
        .find(
          { lastSeenAt: { $gt: since }, revokedAt: null, userId: { $ne: ctx.userId } } as never,
          { sort: { lastSeenAt: -1 }, limit: 200, projection: { userId: 1 } },
        )
        .toArray(),
      this.network.hiddenFor(ctx.userId),
      this.closedOrganizations(),
    ]);
    const ids = [...new Set(devices.map((d) => d.userId))].filter((id) => !hidden.has(id));
    if (!ids.length) return [];
    const [profiles, views] = await Promise.all([
      net.network_profiles
        .find({
          userId: { $in: ids },
          suspendedAt: null,
          colleaguesOnly: { $ne: true },
          'privacy.discoverableInSearch': { $ne: false },
          'privacy.discoverableByName': { $ne: false },
          ...(closed.length ? { homeTenantId: { $nin: closed } } : {}),
        } as never)
        .toArray(),
      this.presence.viewsFor(ctx, ids),
    ]);
    const by = new Map(profiles.map((p) => [p.userId, p]));
    const seen = ids.filter((id) => {
      const v = views.get(id);
      return !!v && ((!!v.status && v.status !== 'offline') || !!v.lastSeenAt);
    });
    return this.cards(ctx.userId, seen.flatMap((id) => by.get(id) ?? []).slice(0, 24));
  }

  private after(cursor: string, newest: boolean): object {
    try {
      const [value, userId] = JSON.parse(Buffer.from(cursor, 'base64url').toString()) as unknown[];
      if (typeof userId === 'string' && typeof value === (newest ? 'number' : 'string')) {
        const [key, v, op] = newest
          ? ['directory.since', new Date(value as number), '$lt']
          : ['directory.sort', value, '$gt'];
        return {
          $or: [
            { [key as string]: { [op as string]: v } },
            { [key as string]: v, userId: { $gt: userId } },
          ],
        };
      }
    } catch {
      // Falls through.
    }
    throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
  }
}
