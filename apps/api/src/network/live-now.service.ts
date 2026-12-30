import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import {
  LIVE_AWAY_MINUTES_DEFAULT,
  LIVE_RECENT_MINUTES,
  LIVE_TOPIC_MIN,
  LiveNowBeatQuerySchema,
  LiveNowQuerySchema,
  MATCH_GONE_MS,
  SAM_TERMS_VERSION,
  countryByCode,
  effectiveStatus,
  isAccount,
  sectionOfGame,
  type ConnectSection,
  type LiveNowActivity,
  type LiveNowBeat,
  type LiveNowCounts,
  type LiveNowMe,
  type LiveNowOption,
  type LiveNowPage,
  type LiveNowPulse,
  type LiveNowQuery,
  type LiveNowState,
  type LiveVisibility,
  type PresenceSettings,
  type PresenceStatus,
} from '@sampledge/contracts';
import { statusOf } from '../auth/auth.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc, UserDoc } from '../database/documents.js';
import { MatchPeople, type GameSection } from '../games-hub/match-people.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { PanelAccess, sectionsFor, type PanelMember } from '../panel-network/panel-access.js';
import { PresenceService } from '../presence/presence.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { plainWords } from './discovery-index.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { NetworkSettingsService } from './network-settings.service.js';
import { NetworkService } from './network.service.js';
import { OPEN_INTERESTS, PeopleDirectoryService } from './people-directory.service.js';

/** Everybody online is looked at once in so long on each server, however many screens are open. */
const LOOK_MS = 4_000;
const PULSE_MS = 60_000;
/** Asked of the database this many at a time. */
const CHUNK = 500;
const DAY = 86_400_000;
const OPTIONS = 60;
const TOPICS = 8;

/** The fields of a profile the list is decided with. */
type Card = Pick<
  NetworkProfileDoc,
  | 'userId'
  | 'homeTenantId'
  | 'homeUserId'
  | 'kind'
  | 'emailDomain'
  | 'displayName'
  | 'handle'
  | 'privacy'
  | 'panel'
  | 'directory'
>;
const CARD = {
  userId: 1,
  homeTenantId: 1,
  homeUserId: 1,
  kind: 1,
  emailDomain: 1,
  displayName: 1,
  handle: 1,
  privacy: 1,
  panel: 1,
  directory: 1,
} as const;

/** One person who is online, or left within the last half hour: the same for every viewer. */
interface One {
  id: string;
  status: PresenceStatus;
  inCall: boolean;
  game: string | null;
  leftAt: number | null;
  /** Without `nobody`: they are not in here at all. */
  visibility: 'everyone' | 'connections';
  p: Card;
  words: string[];
  /** Words only their connections find them by. */
  names: string[];
  restricted: string[];
}

/** What decides whom somebody sees here, asked once for each request. */
interface Viewer {
  id: string;
  me: NetworkProfileDoc;
  connections: Set<string>;
  blocked: Set<string>;
  /** What they can open: null for everybody who is not a member of a panel. */
  sections: ConnectSection[] | null;
  games: GameSection[];
}

const RANK: Record<PresenceStatus, number> = {
  available: 0,
  busy: 1,
  away: 2,
  brb: 2,
  dnd: 3,
  offline: 4,
};

/**
 * LIVE NOW (docs/live-now.md): who is online at this moment. It only reads what PresenceService
 * knows from real connections, and asks for each viewer again who lets them see it. The numbers are
 * counted from the very list the viewer gets, so the two never disagree.
 */
@Injectable()
export class LiveNowService {
  private last: { at: number; list: Promise<One[]> } | null = null;
  private pulseOf: {
    at: number;
    v: Promise<Record<'cups' | 'brain' | 'new' | 'jobs' | 'communities', number>>;
  } | null = null;

  constructor(
    private readonly network: NetworkService,
    private readonly directory: PeopleDirectoryService,
    private readonly presence: PresenceService,
    private readonly policy: NetworkPolicyService,
    private readonly console: NetworkSettingsService,
    private readonly panels: PanelAccess,
    private readonly people: MatchPeople,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  // ─── who lets themselves be seen ───────────────────────────────────────────

  /** What somebody chose, or what holds for those who chose nothing. */
  private visibilityOf(
    u: Pick<UserDoc, 'presenceSettings'>,
    member: boolean,
    usual: 'everyone' | 'connections',
  ): LiveVisibility {
    return u.presenceSettings?.liveNow ?? (member ? usual : 'everyone');
  }

  /** The presence settings with what holds for LIVE NOW filled in (GET /v1/me/presence-settings). */
  async withLive(userId: string, s: PresenceSettings): Promise<PresenceSettings> {
    const member = await this.panels.isMember(userId);
    const usual = member ? (await this.panels.settings()).liveVisibility : 'everyone';
    return { ...s, liveNow: s.liveNow ?? usual, liveActivity: s.liveActivity ?? true };
  }

  /** Someone changed who may see them: this server looks again at once, the others within seconds. */
  forget() {
    this.last = null;
  }

  private async everybody(): Promise<One[]> {
    if (this.cfg.NODE_ENV === 'test') return this.look();
    if (this.last && Date.now() - this.last.at < LOOK_MS) return this.last.list;
    const list = this.look();
    this.last = { at: Date.now(), list };
    list.catch(() => (this.last = null));
    return list;
  }

  private async look(): Promise<One[]> {
    const net = await this.network.net();
    const { tenantId } = await this.network.ids();
    const now = Date.now();
    // In this order: whoever leaves in between is in the second list.
    const online = await this.presence.onlineIds(tenantId, Number.MAX_SAFE_INTEGER);
    const left = await this.presence.leftSince(tenantId, now - LIVE_RECENT_MINUTES * 60_000);
    const ids = [...new Set([...online, ...left.keys()])];
    if (!ids.length) return [];
    const closed = await this.directory.closedOrganizations();
    const settings = this.panels.on ? await this.panels.settings() : null;
    const out: One[] = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const some = ids.slice(i, i + CHUNK);
      const profiles = (await net.network_profiles
        .find(
          {
            userId: { $in: some },
            // Suspended, closed, waiting to join and under 18 all have `suspendedAt`.
            suspendedAt: null,
            colleaguesOnly: { $ne: true },
            ...(closed.length ? { homeTenantId: { $nin: closed } } : {}),
          } as never,
          { projection: CARD },
        )
        .toArray()) as Card[];
      const by = new Map(profiles.map((p) => [p.userId, p]));
      const users = await net.users
        .find({ _id: { $in: [...by.keys()] }, status: 'active' })
        .toArray();
      const [bases, games, open] = await Promise.all([
        this.presence.bases(tenantId, users, true),
        this.playing(net, some, now),
        this.allowedHere(profiles),
      ]);
      bases.forEach((b, k) => {
        const u = users[k]!;
        const p = by.get(b.userId)!;
        if (!open.has(b.userId)) return;
        if (p.panel) {
          if (!settings || !this.memberIn(p.panel, settings)) return;
        }
        const visibility = this.visibilityOf(u, !!p.panel, settings?.liveVisibility ?? 'everyone');
        // Whoever shows nobody that they are online isn't shown here either.
        if (visibility === 'nobody' || b.settings.showOnline === 'nobody') return;
        const here = b.status !== 'offline';
        if (here) {
          const away = p.panel
            ? (settings?.liveAwayMinutes ?? LIVE_AWAY_MINUTES_DEFAULT)
            : LIVE_AWAY_MINUTES_DEFAULT;
          if (b.activeAt && now - b.activeAt.getTime() > away * 60_000) return;
        } else if (
          !left.has(b.userId) ||
          b.settings.showLastSeen === 'nobody' ||
          // They left while others were told they are offline: nothing says when they really did.
          effectiveStatus(statusOf(u), new Date(now)).availability === 'offline'
        )
          return;
        const activity = u.presenceSettings?.liveActivity !== false;
        out.push({
          id: b.userId,
          status: b.status,
          inCall: here && activity && b.inCall,
          game: here && activity ? (games.get(b.userId) ?? null) : null,
          leftAt: here ? null : left.get(b.userId)!,
          visibility,
          p,
          words: p.directory?.words ?? [],
          names:
            (p.privacy.fullName ?? 'everyone') === 'nobody'
              ? plainWords(p.handle)
              : plainWords(`${p.displayName} ${p.handle}`),
          restricted: u.restrictedIds ?? [],
        });
      });
    }
    return out;
  }

  /** A member whose LIVE NOW is switched off isn't listed in it either. */
  private memberIn(
    panel: NonNullable<Card['panel']>,
    settings: Parameters<typeof sectionsFor>[0],
  ): boolean {
    const m: PanelMember = {
      audience: panel.audience,
      groups: panel.groups,
      terms: panel.terms === SAM_TERMS_VERSION,
      state: panel.state,
    };
    return m.terms && m.audience === 'adult' && sectionsFor(settings, m).includes('live-now');
  }

  /** Those for whom the Console left the section and this part of it on. */
  private async allowedHere(profiles: Card[]): Promise<Set<string>> {
    const s = await this.console.current();
    const ids = profiles.map((p) => p.userId);
    if (!s.enabled || !s.parts.liveNow.on) return new Set();
    if (!s.notFor.length && !s.parts.liveNow.notFor.length && !s.workspaces.length)
      return new Set(ids);
    const parts = await Promise.all(profiles.map((p) => this.console.partsOf(p)));
    return new Set(ids.filter((_, i) => parts[i]!.parts.liveNow));
  }

  /** The game each of these people is in right now, unless they hide from other players. */
  private async playing(
    net: Awaited<ReturnType<NetworkService['net']>>,
    ids: string[],
    now: number,
  ): Promise<Map<string, string>> {
    const [rooms, hidden] = await Promise.all([
      net.game_rooms
        .find(
          {
            memberIds: { $in: ids },
            status: 'active',
            activityAt: { $gt: new Date(now - 10 * 60_000).toISOString() },
          } as never,
          { projection: { game: 1, members: 1 } },
        )
        .toArray(),
      net.game_prefs
        .find({ userId: { $in: ids }, 'prefs.hidden': true } as never, {
          projection: { userId: 1 },
        })
        .toArray(),
    ]);
    const no = new Set(hidden.map((h) => h.userId));
    const out = new Map<string, string>();
    for (const r of rooms)
      for (const m of r.members)
        if (
          m.status === 'joined' &&
          isAccount(m) &&
          !no.has(m.userId) &&
          m.seenAt &&
          now - Date.parse(m.seenAt) < MATCH_GONE_MS
        )
          out.set(m.userId, r.game);
    return out;
  }

  // ─── for one viewer ────────────────────────────────────────────────────────

  private async viewer(ctx: TenantContext): Promise<Viewer> {
    await this.rateLimit.consume('live_now', ctx.userId);
    const net = await this.network.assertNetwork(ctx);
    await this.console.assertPart(ctx.userId, 'liveNow');
    const [me, conns, blocks, member, games] = await Promise.all([
      this.network.requireProfile(ctx.userId),
      net.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 } })
        .toArray(),
      net.network_blocks
        .find({ $or: [{ userId: ctx.userId }, { blockedUserId: ctx.userId }] })
        .toArray(),
      this.panels.on ? this.panels.member(ctx.userId) : null,
      this.people.sections(ctx.tenantId, ctx.userId),
    ]);
    return {
      id: ctx.userId,
      me,
      connections: new Set(conns.map((c) => c.otherUserId)),
      blocked: new Set(blocks.map((b) => (b.userId === ctx.userId ? b.blockedUserId : b.userId))),
      sections: member ? sectionsFor(await this.panels.settings(), member) : null,
      games,
    };
  }

  /** The people this viewer may see here. */
  private async seenBy(v: Viewer): Promise<One[]> {
    const out: One[] = [];
    for (const o of await this.everybody()) {
      if (o.id === v.id || v.blocked.has(o.id) || o.restricted.includes(v.id)) continue;
      if (!v.connections.has(o.id)) {
        if (o.visibility !== 'everyone') continue;
        // Whoever can't be found by name or in search is no stranger's find here.
        if (o.p.privacy.discoverableByName === false || o.p.privacy.discoverableInSearch === false)
          continue;
      }
      if (
        (v.me.homeTenantId || o.p.homeTenantId) &&
        (await this.policy.pairBlockedReason(v.me, o.p as NetworkProfileDoc))
      )
        continue;
      out.push(o);
    }
    return out;
  }

  private counts(v: Viewer, seen: One[]): LiveNowCounts {
    const here = seen.filter((o) => o.leftAt === null);
    const known = here.filter((o) => v.connections.has(o.id)).length;
    return {
      online: here.length,
      available: here.filter((o) => o.status === 'available').length,
      connections: known,
      new: here.length - known,
      playing: here.filter((o) => this.gameFor(v, o)).length,
      recent: seen.length - here.length,
    };
  }

  /** A game the viewer has no section for is not named to them. */
  private gameFor(v: Viewer, o: One): string | null {
    return o.game && v.games.includes(sectionOfGame(o.game)) ? o.game : null;
  }

  private state(v: Viewer, o: One): LiveNowState {
    const game = this.gameFor(v, o);
    const activity: LiveNowActivity | null = game
      ? { kind: 'game', game }
      : // Only somebody they know is told why a person is busy.
        o.inCall && v.connections.has(o.id)
        ? { kind: 'call' }
        : null;
    return { status: o.status, activity, recent: o.leftAt !== null };
  }

  /** How the caller themselves appears to others. */
  private async mine(ctx: TenantContext, v: Viewer): Promise<LiveNowMe> {
    const net = await this.network.net();
    const u = await net.users.findOne({ _id: ctx.userId });
    const s = await this.withLive(ctx.userId, this.presence.settingsOf(u ?? {}, true));
    const [base] = u ? await this.presence.bases(ctx.tenantId, [u], true) : [];
    const off = u && effectiveStatus(statusOf(u), new Date()).availability === 'offline';
    const findable =
      v.me.privacy.discoverableByName !== false && v.me.privacy.discoverableInSearch !== false;
    return {
      visibility: s.liveNow === 'everyone' && !findable ? 'connections' : s.liveNow!,
      hiddenBy:
        s.liveNow === 'nobody'
          ? 'choice'
          : base?.settings.showOnline === 'nobody'
            ? 'presence'
            : off
              ? 'offline'
              : null,
      showActivity: s.liveActivity!,
    };
  }

  /** GET /v1/network/live-now */
  async list(ctx: TenantContext, query: unknown): Promise<LiveNowPage> {
    const q = parse(LiveNowQuerySchema, query as LiveNowQuery);
    const v = await this.viewer(ctx);
    const seen = await this.seenBy(v);
    const inGroup = seen.filter((o) =>
      q.group === 'recent'
        ? o.leftAt !== null
        : o.leftAt === null &&
          (q.group !== 'available' || o.status === 'available') &&
          (q.group !== 'connections' || v.connections.has(o.id)) &&
          (q.group !== 'new' || !v.connections.has(o.id)),
    );
    const found = await this.matching(v, inGroup, q);
    // Another order every hour, so it isn't always the same people who stand on top. A list that
    // was begun keeps its order to the end.
    const start = q.cursor ? readCursor(q.cursor) : null;
    const seed = start?.seed ?? Math.floor(Date.now() / 3_600_000);
    const sorted = found
      .map((o) => ({ o, k: orderOf(o, v.connections.has(o.id), `${v.id}:${seed}`) }))
      .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
      .filter((x) => !start || x.k > start.after);
    const page = sorted.slice(0, q.limit);
    const net = await this.network.net();
    const docs = page.length
      ? await net.network_profiles.find({ userId: { $in: page.map((x) => x.o.id) } }).toArray()
      : [];
    const by = new Map(docs.map((d) => [d.userId, d]));
    const cards = await this.directory.cards(
      v.id,
      page.flatMap((x) => by.get(x.o.id) ?? []),
    );
    const live = new Map(page.map((x) => [x.o.id, this.state(v, x.o)]));
    return {
      counts: this.counts(v, seen),
      items: cards.map((c) => ({ ...c, live: live.get(c.person.userId)! })),
      total: q.cursor ? null : found.length,
      next:
        sorted.length > page.length
          ? Buffer.from(`${seed}.${page.at(-1)!.k}`).toString('base64url')
          : null,
      me: await this.mine(ctx, v),
      options: q.cursor ? null : await this.options(v, seen),
    };
  }

  private async matching(
    v: Viewer,
    list: One[],
    q: z.output<typeof LiveNowQuerySchema>,
  ): Promise<One[]> {
    const marks = [
      ...(q.country ? [`:n:${q.country.toLowerCase()}`] : []),
      ...(q.language ? [`:l:${q.language}`] : []),
    ];
    if (q.interest) {
      if (!OPEN_INTERESTS.has(q.interest)) return [];
      marks.push(`:i:${q.interest}`);
    }
    const wanted = plainWords(q.q);
    // Only signs were typed: that is nobody's name.
    if (q.q && !wanted.length) return [];
    let inside: Set<string> | null = null;
    if (q.community) {
      const net = await this.network.net();
      const mine = await net.community_members.findOne({
        communityId: q.community,
        userId: v.id,
        status: 'active',
      });
      if (v.sections || !mine) throw forbidden('You are not a member of this community');
      inside = new Set(
        (
          await net.community_members
            .find(
              {
                communityId: q.community,
                status: 'active',
                userId: { $in: list.map((o) => o.id) },
              },
              { projection: { userId: 1 } },
            )
            .toArray()
        ).map((m) => m.userId),
      );
    }
    return list.filter((o) => {
      if (inside && !inside.has(o.id)) return false;
      if (!marks.every((m) => o.words.includes(m))) return false;
      const words = v.connections.has(o.id) ? [...o.words, ...o.names] : o.words;
      return wanted.every((w) => words.some((x) => x.startsWith(w)));
    });
  }

  /** What there is to choose, among the people who are online for this viewer. */
  private async options(v: Viewer, seen: One[]): Promise<LiveNowPage['options']> {
    const here = seen.filter((o) => o.leftAt === null);
    const net = await this.network.net();
    const mine = v.sections
      ? []
      : await net.community_members
          .find({ userId: v.id, status: 'active' }, { projection: { communityId: 1 } })
          .toArray();
    const communities = mine.length
      ? await net.communities
          .find(
            {
              _id: { $in: mine.map((m) => m.communityId) },
              suspendedAt: { $not: { $type: 'date' } },
            } as never,
            { projection: { name: 1 }, sort: { name: 1 }, limit: 100 },
          )
          .toArray()
      : [];
    return {
      countries: tally(here, ':n:', (c) => countryByCode(c.toUpperCase())?.name ?? c.toUpperCase()),
      languages: tally(here, ':l:', capital),
      interests: tally(here, ':i:', capital, (i) => OPEN_INTERESTS.has(i)),
      communities: communities.map((c) => ({ value: c._id, label: c.name })),
    };
  }

  /** GET /v1/network/live-now/beat: the numbers, and how the people on the screen are now. */
  async beat(ctx: TenantContext, query: unknown): Promise<LiveNowBeat> {
    const { ids } = parse(LiveNowBeatQuerySchema, query as { ids?: string });
    const v = await this.viewer(ctx);
    const seen = await this.seenBy(v);
    const by = new Map(seen.map((o) => [o.id, o]));
    return {
      counts: this.counts(v, seen),
      states: Object.fromEntries(
        ids.map((id) => [id, by.has(id) ? this.state(v, by.get(id)!) : null]),
      ),
      me: await this.mine(ctx, v),
    };
  }

  // ─── Community Pulse ───────────────────────────────────────────────────────

  /** GET /v1/network/live-now/pulse: totals of what is going on, never about one person. */
  async pulse(ctx: TenantContext): Promise<LiveNowPulse> {
    const v = await this.viewer(ctx);
    const seen = await this.seenBy(v);
    if (!this.pulseOf || Date.now() - this.pulseOf.at > PULSE_MS || this.cfg.NODE_ENV === 'test') {
      const p = this.totals();
      this.pulseOf = { at: Date.now(), v: p };
      p.catch(() => (this.pulseOf = null));
    }
    const t = await this.pulseOf.v;
    const has = (s: ConnectSection) => !v.sections || v.sections.includes(s);
    return {
      playing: v.games.length ? this.counts(v, seen).playing : null,
      openCups: v.games.length
        ? (v.games.includes('games') ? t.cups : 0) + (v.games.includes('brain') ? t.brain : 0)
        : null,
      newMembers: t.new,
      jobsToday: has('jobs') ? t.jobs : null,
      communities: v.sections ? null : t.communities,
      topics: tally(
        seen.filter((o) => o.leftAt === null),
        ':i:',
        capital,
        (i) => OPEN_INTERESTS.has(i),
      )
        .filter((x) => x.count >= LIVE_TOPIC_MIN)
        .slice(0, TOPICS),
    };
  }

  private async totals() {
    const net = await this.network.net();
    const now = new Date();
    const [cups, fresh, jobs, communities] = await Promise.all([
      net.game_tournaments
        .find({ status: { $in: ['open', 'running'] }, endsAt: { $gt: now } } as never, {
          projection: { game: 1 },
          limit: 500,
        })
        .toArray(),
      net.network_profiles.countDocuments({
        suspendedAt: null,
        colleaguesOnly: { $ne: true },
        'privacy.discoverableInSearch': { $ne: false },
        'privacy.discoverableByName': { $ne: false },
        'directory.since': { $gt: new Date(now.getTime() - 7 * DAY) },
      } as never),
      net.jobs.countDocuments({
        removedAt: null,
        closedAt: null,
        closesAt: { $gt: now },
        createdAt: { $gt: new Date(now.getTime() - DAY) },
      } as never),
      net.communities.countDocuments({
        visibility: 'public',
        suspendedAt: { $not: { $type: 'date' } },
      } as never),
    ]);
    const brain = cups.filter((c) => sectionOfGame(c.game) === 'brain').length;
    return { cups: cups.length - brain, brain, new: fresh, jobs, communities };
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The most common values of one kind of mark, with how many people have each. */
function tally(
  list: One[],
  prefix: string,
  label: (v: string) => string,
  only: (v: string) => boolean = () => true,
): LiveNowOption[] {
  const n = new Map<string, number>();
  for (const o of list)
    for (const w of new Set(o.words))
      if (w.startsWith(prefix)) {
        const value = w.slice(prefix.length);
        if (value && only(value)) n.set(value, (n.get(value) ?? 0) + 1);
      }
  return [...n]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, OPTIONS)
    .map(([value, count]) => ({ value, label: label(value), count }));
}

/** Available first, people you know before others, then in no order that means anything. */
function orderOf(o: One, known: boolean, seed: string): string {
  if (o.leftAt !== null) return `9${String(9e15 - o.leftAt).padStart(16, '0')}${o.id}`;
  const mix = createHash('sha256').update(`${seed}:${o.id}`).digest('hex').slice(0, 16);
  return `${RANK[o.status]}${known ? 0 : 1}${mix}`;
}

function readCursor(cursor: string): { seed: number; after: string } {
  const m = /^(\d{1,9})\.([0-9a-f]{18,60})$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m) throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
  return { seed: Number(m[1]), after: m[2]! };
}
