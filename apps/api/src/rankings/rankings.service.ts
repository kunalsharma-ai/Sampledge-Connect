import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  DAILY_GAMES,
  GamePrefsSchema,
  LEAGUE_SIZE,
  MAX_RANKING_FOLLOWS,
  RANKING_BOARDS,
  RankingFollowSchema,
  RankingQuerySchema,
  SetRankingPrefsSchema,
  dailyPick,
  enabledHubGames,
  nextTier,
  rankingPeriod,
  seasonOf,
  tierFor,
  type RankedPerson,
  type RankingBoard,
  type RankingBoardId,
  type RankingCard,
  type RankingDaily,
  type RankingFollowed,
  type RankingGrowth,
  type RankingHome,
  type RankingLeague,
  type RankingPrefs,
  type RankingRow,
  type RankingSwitch,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { periodRange } from '../games-hub/game-ranks.service.js';
import { GamesHubService } from '../games-hub/games-hub.service.js';
import { MASK_TTL_S, isMaskId, maskKey } from '../games-hub/match-mask.js';
import { MatchPeople } from '../games-hub/match-people.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PanelAccess, sectionsFor } from '../panel-network/panel-access.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { StreakPeople, ownerKey, type PersonCard, type Viewer } from '../streaks/people.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { BOARD_SECTION, RankingScores, type ScoreSet } from './ranking-scores.js';

const WEEKS = 8;
const FRIENDS_SHOWN = 6;

interface Scored {
  id: string;
  score: number;
  rank: number;
}
/** Who looks, and what is open to them. */
interface Look {
  ctx: TenantContext;
  v: Viewer;
  network: boolean;
  boards: RankingBoardId[];
  off: Set<RankingSwitch>;
  everyone: boolean;
}

/** Rankings in every section (docs/rankings.md). */
@Injectable()
export class RankingsService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly scores: RankingScores,
    private readonly people: StreakPeople,
    private readonly streaks: StreaksService,
    private readonly engagement: EngagementService,
    private readonly games: GamesHubService,
    private readonly players: MatchPeople,
    private readonly panel: PanelAccess,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ─── who looks ────────────────────────────────────────────────────────────────

  private async look(ctx: TenantContext): Promise<Look> {
    const cfg = await this.engagement.config();
    const network = await this.network.isNetwork(ctx.tenantId);
    const off = new Set<RankingSwitch>(cfg.boards.off);
    let boards: RankingBoardId[] = cfg.boards.enabled ? [...RANKING_BOARDS] : [];
    let everyone = cfg.boards.everyone;
    if (network) {
      const m = await this.panel.member(ctx.userId);
      if (m) {
        const s = await this.panel.settings();
        for (const x of s.rankingsOff) off.add(x);
        const on = sectionsFor(s, m);
        boards = on.includes('rankings') ? boards.filter((b) => on.includes(BOARD_SECTION[b])) : [];
      }
    } else {
      off.add('country');
      everyone = (await this.engagement.companyOf(ctx.tenantId)).board;
      if (!everyone) boards = [];
    }
    const games = await this.games.settings(ctx.tenantId);
    if (!games.enabled || !games.leaderboards) off.add('games');
    if (!games.enabled || !games.dailyChallenges || !boards.includes('games')) off.add('daily');
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    return {
      ctx,
      v: await this.people.viewer(ctx, owner),
      network,
      boards: boards.filter((b) => !off.has(b)),
      off,
      everyone,
    };
  }

  private assertOn(l: Look, board: RankingBoardId) {
    if (!l.boards.includes(board)) throw forbidden('This ranking is switched off');
  }

  private async prefsOf(l: Look): Promise<RankingPrefs> {
    const [p, card] = await Promise.all([
      this.games.prefs(l.ctx.tenantId, l.ctx.userId),
      this.people.card(l.v.owner),
    ]);
    const shown =
      !card || (card.prefs.leaderboard !== 'off' && card.prefs.visibility !== 'only_me');
    return { show: p.leaderboards && shown, realName: p.realName, country: p.countryBoard };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<RankingPrefs> {
    const req = parse(SetRankingPrefsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const set: Record<string, unknown> = {};
    if (req.show !== undefined) set['prefs.leaderboards'] = req.show;
    if (req.realName !== undefined) set['prefs.realName'] = req.realName;
    if (req.country !== undefined) set['prefs.countryBoard'] = req.country;
    if (Object.keys(set).length) {
      await t.game_prefs.updateOne(
        { userId: ctx.userId },
        { $setOnInsert: { prefs: GamePrefsSchema.parse({}), updatedAt: new Date() } },
        { upsert: true },
      );
      await t.game_prefs.updateOne(
        { userId: ctx.userId },
        { $set: { ...set, updatedAt: new Date() } as never },
      );
    }
    if (req.show !== undefined) {
      await t.game_scores.updateMany({ userId: ctx.userId }, { $set: { hidden: !req.show } });
      // One switch for every board: the streak boards follow it. What people see of the
      // achievements on a profile stays as it is, unless it was closed and they want to be listed.
      const card = await this.people.card(await this.streaks.ownerOf(ctx.tenantId, ctx.userId));
      const next: Record<string, unknown> = { leaderboard: req.show ? 'everyone' : 'off' };
      if (req.show && card?.prefs.visibility === 'only_me') next.visibility = 'everyone';
      await this.streaks.setPrefs(ctx, next);
    }
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return this.prefsOf(await this.look(ctx));
  }

  // ─── who is shown, and how ────────────────────────────────────────────────────

  private knows(l: Look, id: string, card: PersonCard | undefined): boolean {
    if (!l.network || id === l.ctx.userId) return true;
    if (l.v.connected.has(id)) return true;
    return !!card && !!l.v.home && card.home?.tenantId === l.v.home;
  }

  /** What this viewer sees of these people; those blocked either way are left out. */
  private async persons(l: Look, ids: string[]): Promise<Map<string, RankedPerson>> {
    const all = [...new Set(ids)].filter((id) => !l.v.hidden.has(id));
    if (!all.length) return new Map();
    const cfg = await this.engagement.config();
    const owners = await this.scores.owners(l.ctx.tenantId, all);
    const [cards, players, open] = await Promise.all([
      this.people.cards([...owners.values()].map(ownerKey)),
      this.players.cards(l.ctx.tenantId, all, null),
      this.db
        .for(l.ctx.tenantId)
        .game_prefs.find(
          { userId: { $in: all }, 'prefs.realName': true },
          { projection: { userId: 1 } },
        )
        .toArray(),
    ]);
    const named = new Set(open.map((x) => x.userId));
    const names = new Map(
      l.network
        ? []
        : (
            await this.db
              .for(l.ctx.tenantId)
              .game_prefs.find(
                { userId: { $in: all }, gamerKey: { $gt: '' } },
                { projection: { userId: 1, gamerName: 1 } },
              )
              .toArray()
          ).map((x) => [x.userId, x.gamerName!] as const),
    );
    const masks: string[] = [];
    const out = new Map<string, RankedPerson>();
    for (const id of all) {
      const card = cards.get(ownerKey(owners.get(id)!));
      const player = players.get(id)!;
      const known = this.knows(l, id, card) || named.has(id);
      const level = card?.reward?.level ?? 1;
      const badges =
        card?.reward && card.prefs.showBadges ? this.streaks.badgesOf(card.reward) : [];
      let shownId = id;
      if (!known) {
        shownId = this.games.mask.id(l.ctx.userId, id);
        masks.push(shownId, id);
      }
      const tier = tierFor(level, cfg.levels);
      out.set(id, {
        id: shownId,
        known,
        me: id === l.ctx.userId,
        name: known ? (names.get(id) ?? card?.name ?? player.name) : player.name,
        avatarUrl: known ? (card?.avatarUrl ?? null) : null,
        avatar: known ? null : player.avatar,
        level,
        tier,
        streak: card?.streak.current ?? 0,
        badges: badges.slice(0, 3).map((b) => ({ title: b.title, emoji: b.emoji, color: b.color })),
      });
    }
    if (masks.length) {
      const key = maskKey(l.ctx.tenantId, l.ctx.userId);
      await this.redis
        .multi()
        .hset(key, ...masks)
        .expire(key, MASK_TTL_S)
        .exec();
    }
    return out;
  }

  /** The account behind an id this viewer was given. */
  private async real(l: Look, id: string): Promise<string> {
    if (isMaskId(id)) {
      const real = await this.redis.hget(maskKey(l.ctx.tenantId, l.ctx.userId), id);
      if (!real) throw notFound('Person');
      return real;
    }
    if (!/^[a-f0-9]{24}$/.test(id)) throw notFound('Person');
    return id;
  }

  private async rows(l: Look, list: Scored[]): Promise<RankingRow[]> {
    const who = await this.persons(
      l,
      list.map((x) => x.id),
    );
    return list.flatMap((x) => {
      const p = who.get(x.id);
      return p ? [{ ...p, rank: x.rank, score: x.score }] : [];
    });
  }

  // ─── boards ───────────────────────────────────────────────────────────────────

  private pairs(flat: string[]): { id: string; score: number }[] {
    const out: { id: string; score: number }[] = [];
    for (let i = 0; i < flat.length; i += 2) out.push({ id: flat[i]!, score: Number(flat[i + 1]) });
    return out;
  }

  /** Equal scores share a place. */
  private async place(key: string, score: number): Promise<number> {
    return (await this.redis.zcount(key, `(${score}`, '+inf')) + 1;
  }

  /** Places within a short list, best first. */
  private placed(list: { id: string; score: number }[]): Scored[] {
    const out: Scored[] = [];
    for (const x of [...list].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)))
      out.push({ ...x, rank: out.at(-1)?.score === x.score ? out.at(-1)!.rank : out.length + 1 });
    return out;
  }

  private async mineOn(key: string, userId: string) {
    const s = await this.redis.zscore(key, userId);
    if (s === null) return null;
    const score = Number(s);
    const [rank, above, all] = await Promise.all([
      this.place(key, score),
      this.redis.zrangebyscore(key, `(${score}`, '+inf', 'WITHSCORES', 'LIMIT', 0, 1),
      this.redis.zcard(key),
    ]);
    const up = above.length ? Number(above[1]) : null;
    return {
      id: userId,
      score,
      rank,
      next: up === null ? null : { rank: await this.place(key, up), gap: up - score },
      // Nobody is told that they are in the lower half.
      percent: all >= 10 && rank <= all / 2 ? Math.max(1, Math.ceil((rank / all) * 100)) : null,
    };
  }

  async board(ctx: TenantContext, query: unknown): Promise<RankingBoard> {
    const q = parse(RankingQuerySchema, query);
    const l = await this.look(ctx);
    this.assertOn(l, q.board);
    if (q.game && (q.board === 'brain') !== q.game.startsWith('brain-')) throw notFound('Game');
    const improved = q.improved && q.board === 'overall';
    const wanted = improved && q.period !== 'month' ? 'week' : q.period;
    const period = rankingPeriod(q.board, wanted);
    // Without the board over everybody people still see their connections.
    const circle =
      q.circle === 'country' && l.off.has('country')
        ? 'everyone'
        : !l.network
          ? 'everyone'
          : q.circle;
    const prefs = await this.prefsOf(l);
    const empty: RankingBoard = {
      board: q.board,
      period,
      circle: circle === 'everyone' && !l.everyone ? 'connections' : circle,
      improved,
      rows: [],
      me: null,
      around: [],
      next: null,
      percent: null,
      hidden: !prefs.show,
      country: null,
    };
    const sq = {
      board: q.board,
      period,
      improved,
      ...(q.board === 'games' || q.board === 'brain' ? { game: q.game } : {}),
      ...(q.board === 'brain' && !q.game ? { skill: q.skill } : {}),
    };
    if (empty.circle === 'connections') {
      const key = await this.scores.key(ctx.tenantId, sq, 'c');
      const ids = [ctx.userId, ...l.v.connected].filter((id) => !l.v.hidden.has(id));
      const got = await this.redis.zmscore(key, ...ids);
      const list = this.placed(
        ids.flatMap((id, i) => (got[i] == null ? [] : [{ id, score: Number(got[i]) }])),
      );
      const at = list.findIndex((x) => x.id === ctx.userId);
      const me = at >= 0 ? list[at]! : null;
      const above = me ? list.filter((x) => x.score > me.score).at(-1) : undefined;
      return this.finish(l, empty, list.slice(0, q.limit), me, {
        around: at >= q.limit ? list.slice(at - 2, at + 3) : [],
        next: me && above ? { rank: above.rank, gap: above.score - me.score } : null,
        percent: null,
      });
    }
    let set: ScoreSet = 'e';
    if (empty.circle === 'country') {
      const p = await this.db
        .for(ctx.tenantId)
        .network_profiles.findOne(
          { userId: ctx.userId },
          { projection: { 'discovery.country': 1 } },
        );
      const country = p?.discovery?.country?.toLowerCase();
      if (!country) return empty;
      empty.country = country.toUpperCase();
      set = `n:${country}`;
    }
    const key = await this.scores.key(ctx.tenantId, sq, set);
    // Blocked people are skipped, so a few more are read.
    const top = this.pairs(
      await this.redis.zrevrange(key, 0, q.limit - 1 + Math.min(50, l.v.hidden.size), 'WITHSCORES'),
    );
    const list = this.placed(top)
      .filter((x) => !l.v.hidden.has(x.id))
      .slice(0, q.limit);
    const me = await this.mineOn(key, ctx.userId);
    let around: Scored[] = [];
    if (me && !list.some((x) => x.id === ctx.userId)) {
      const at = (await this.redis.zrevrank(key, ctx.userId)) ?? 0;
      const near = this.pairs(
        await this.redis.zrevrange(key, Math.max(0, at - 2), at + 2, 'WITHSCORES'),
      );
      around = await Promise.all(
        near.map(async (x) => ({ ...x, rank: await this.place(key, x.score) })),
      );
    }
    return this.finish(l, empty, list, me, {
      around,
      next: me?.next ?? null,
      percent: me?.percent ?? null,
    });
  }

  private async finish(
    l: Look,
    empty: RankingBoard,
    list: Scored[],
    me: Scored | null,
    more: { around: Scored[]; next: RankingBoard['next']; percent: number | null },
  ): Promise<RankingBoard> {
    const [rows, around] = await Promise.all([this.rows(l, list), this.rows(l, more.around)]);
    const mine =
      rows.find((r) => r.me) ??
      around.find((r) => r.me) ??
      (me ? ((await this.rows(l, [me]))[0] ?? null) : null);
    return { ...empty, rows, around, me: mine, next: more.next, percent: more.percent };
  }

  /** The card on top of a section: this week's place, the next one and the first three. */
  async card(ctx: TenantContext, query: Record<string, unknown>): Promise<RankingCard> {
    const b = await this.board(ctx, { ...query, limit: 3 });
    return {
      board: b.board,
      period: b.period,
      me: b.me ? { rank: b.me.rank, score: b.me.score } : null,
      next: b.next,
      percent: b.percent,
      top: b.rows,
    };
  }

  // ─── the page ─────────────────────────────────────────────────────────────────

  async home(ctx: TenantContext): Promise<RankingHome> {
    const l = await this.look(ctx);
    const [prefs, player, played] = await Promise.all([
      this.prefsOf(l),
      this.players.cards(ctx.tenantId, [ctx.userId], null),
      this.playedToday(l),
    ]);
    const chosen = await this.db
      .for(ctx.tenantId)
      .game_prefs.findOne(
        { userId: ctx.userId, gamerKey: { $gt: '' } },
        { projection: { gamerName: 1 } },
      );
    return {
      boards: l.boards,
      leagues: l.boards.length > 0 && !l.off.has('leagues') && l.everyone,
      daily: !l.off.has('daily'),
      countries: l.network && !l.off.has('country') && l.everyone,
      everyone: l.everyone,
      playedToday: played,
      prefs,
      playsAs: { name: player.get(ctx.userId)!.name, chosen: !!chosen },
      masked: l.network,
    };
  }

  /** Connections (in a company: colleagues) who played something today. */
  private async playedToday(l: Look): Promise<RankingHome['playedToday']> {
    if (!l.boards.some((b) => b === 'games' || b === 'brain')) return { count: 0, people: [] };
    const near = l.network ? [...l.v.connected] : null;
    if (near && !near.length) return { count: 0, people: [] };
    const since = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const ids = (await this.db.for(l.ctx.tenantId).game_scores.distinct('userId', {
      at: { $gte: since },
      hidden: false,
      ...(near ? { userId: { $in: near } } : {}),
    })) as string[];
    const who = ids.filter((id) => id !== l.ctx.userId && !l.v.hidden.has(id));
    const { circle } = await this.scores.shown(l.ctx.tenantId, 'games', who);
    const shown = who.filter((id) => circle.has(id));
    return {
      count: shown.length,
      people: [...(await this.persons(l, shown.slice(0, FRIENDS_SHOWN))).values()],
    };
  }

  // ─── the challenge of the day ─────────────────────────────────────────────────

  async daily(ctx: TenantContext): Promise<RankingDaily> {
    const l = await this.look(ctx);
    if (l.off.has('daily')) throw forbidden('The challenge of the day is switched off');
    const day = new Date().toISOString().slice(0, 10);
    const on = enabledHubGames(await this.games.settingsFor(ctx));
    const game = dailyPick(
      day,
      on.filter((g) => DAILY_GAMES.includes(g.id)),
    );
    if (!game) throw notFound('Challenge');
    const t = this.db.for(ctx.tenantId);
    const rows = await t.game_scores
      .aggregate<{ _id: string; score: number }>([
        { $match: { daily: day, game: game.id, hidden: false } },
        { $group: { _id: '$userId', score: { $max: '$score' } } },
        { $sort: { score: -1, _id: 1 } },
        { $limit: 2000 },
      ])
      .toArray();
    const mine = await t.game_scores.findOne({ userId: ctx.userId, daily: day, game: game.id });
    const { everyone, circle } = await this.scores.shown(
      ctx.tenantId,
      'games',
      rows.map((r) => r._id),
    );
    const list = this.placed(
      rows
        .map((r) => ({ id: r._id, score: r.score }))
        .filter(
          (r) =>
            !l.v.hidden.has(r.id) &&
            ((l.everyone && everyone.has(r.id)) ||
              (circle.has(r.id) && (l.v.connected.has(r.id) || r.id === ctx.userId))),
        ),
    );
    const me = list.find((x) => x.id === ctx.userId);
    const friends = list.filter((x) => l.v.connected.has(x.id));
    const out = await this.rows(l, [
      ...list.slice(0, 10),
      ...(me && list.indexOf(me) >= 10 ? [me] : []),
    ]);
    return {
      day,
      game: game.id,
      title: game.title,
      emoji: game.emoji,
      done: !!mine,
      rows: out.slice(0, 10),
      me: out.find((r) => r.me) ?? null,
      friends: [
        ...(
          await this.persons(
            l,
            friends.slice(0, FRIENDS_SHOWN).map((x) => x.id),
          )
        ).values(),
      ],
      friendCount: friends.length,
    };
  }

  // ─── leagues ──────────────────────────────────────────────────────────────────

  private monday(ago = 0): string {
    return periodRange('week', ago).from!.toISOString().slice(0, 10);
  }

  private async weekPoints(tenantId: string, ids: string[], ago = 0): Promise<Map<string, number>> {
    return this.scores.points(
      tenantId,
      await this.scores.owners(tenantId, ids),
      this.monday(ago),
      this.monday(ago - 1),
    );
  }

  /**
   * About 25 people of the same league who opened the page this week. They are put together as
   * they come, so a group is never full of people who left long ago.
   */
  async league(ctx: TenantContext): Promise<RankingLeague> {
    const l = await this.look(ctx);
    if (!l.boards.length || l.off.has('leagues') || !l.everyone)
      throw forbidden('Leagues are switched off');
    const { everyone } = await this.scores.shown(ctx.tenantId, 'overall', [ctx.userId]);
    if (!everyone.has(ctx.userId))
      throw new AppError('CONFLICT', 'Show yourself on the rankings to play in a league');
    const week = this.monday();
    const t = this.db.for(ctx.tenantId);
    let mine = await t.rank_leagues.findOne({ userId: ctx.userId, week });
    if (!mine) {
      const last = await t.rank_leagues.findOne(
        { userId: ctx.userId, week: { $lt: week } },
        { sort: { week: -1 } },
      );
      const was = last && last.week === this.monday(1) ? await this.leagueRank(ctx, last) : null;
      const tier = last
        ? nextTier(
            last.tier,
            was?.rank ?? Infinity,
            was?.score ?? 0,
            seasonOf(last.week) !== seasonOf(week),
          )
        : 0;
      const group = await t.rank_groups.findOneAndUpdate(
        { week, tier, size: { $lt: LEAGUE_SIZE } },
        { $inc: { size: 1 }, $setOnInsert: { at: new Date() } },
        { upsert: true, returnDocument: 'after' },
      );
      try {
        mine = await t.rank_leagues.insertOne({
          userId: ctx.userId,
          week,
          tier,
          group: group!._id,
          last: was ? { rank: was.rank, up: tier > last!.tier } : null,
          at: new Date(),
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        // Opened twice at once: the seat that was counted for nothing is given back.
        await t.rank_groups.updateOne({ _id: group!._id }, { $inc: { size: -1 } });
        mine = (await t.rank_leagues.findOne({ userId: ctx.userId, week }))!;
      }
    }
    const members = (await t.rank_leagues.find({ group: mine.group }).toArray()).map(
      (m) => m.userId,
    );
    const [points, shown] = await Promise.all([
      this.weekPoints(ctx.tenantId, members),
      this.scores.shown(ctx.tenantId, 'overall', members),
    ]);
    const list = this.placed(
      members
        .filter((id) => shown.everyone.has(id) && !l.v.hidden.has(id))
        .map((id) => ({ id, score: points.get(id) ?? 0 })),
    );
    const rows = await this.rows(l, list);
    return {
      week,
      endsAt: periodRange('week', 0).to!.toISOString(),
      tier: mine.tier,
      rows,
      me: rows.find((r) => r.me) ?? null,
      last: mine.last,
    };
  }

  private async leagueRank(ctx: TenantContext, last: { group: string; userId: string }) {
    const members = (
      await this.db.for(ctx.tenantId).rank_leagues.find({ group: last.group }).toArray()
    ).map((m) => m.userId);
    const points = await this.weekPoints(ctx.tenantId, members, 1);
    return (
      this.placed(members.map((id) => ({ id, score: points.get(id) ?? 0 }))).find(
        (x) => x.id === last.userId,
      ) ?? null
    );
  }

  // ─── somebody's growth ────────────────────────────────────────────────────────

  /** The person behind an id, when this viewer may see them on the rankings. */
  private async target(l: Look, id: string): Promise<{ id: string; person: RankedPerson }> {
    const real = await this.real(l, id);
    const person = (await this.persons(l, [real])).get(real);
    if (!person) throw notFound('Person');
    if (person.me) return { id: real, person };
    // An account id alone never shows that a player is this person.
    if (real === id && !person.known) throw notFound('Person');
    const { everyone, circle } = await this.scores.shown(l.ctx.tenantId, 'overall', [real]);
    const near = !l.network || l.v.connected.has(real);
    if (!(l.everyone && everyone.has(real)) && !(near && circle.has(real)))
      throw notFound('Person');
    return { id: real, person };
  }

  async growth(ctx: TenantContext, id: string): Promise<RankingGrowth> {
    const l = await this.look(ctx);
    if (!l.boards.length) throw forbidden('Rankings are switched off');
    const { id: them, person } = await this.target(l, id);
    const t = this.db.for(ctx.tenantId);
    const week = this.monday();
    const [places, weeks, follow, cheered, cheers, owners] = await Promise.all([
      Promise.all(
        l.boards.map(async (board) => {
          const key = await this.scores.key(
            ctx.tenantId,
            { board, period: rankingPeriod(board, 'week') },
            'e',
          );
          const s = await this.redis.zscore(key, them);
          return s === null
            ? null
            : { board, score: Number(s), rank: await this.place(key, Number(s)) };
        }),
      ),
      this.weeks(ctx.tenantId, [them, ctx.userId]),
      t.rank_follows.findOne({ userId: ctx.userId, targetId: them }),
      t.rank_cheers.findOne({ userId: ctx.userId, targetId: them, week }),
      t.rank_cheers.countDocuments({ targetId: them, week }),
      this.scores.owners(ctx.tenantId, [them]),
    ]);
    const card = await this.people.card(owners.get(them)!);
    return {
      person,
      longest: card?.streak.longest ?? 0,
      places: places.filter((x) => x !== null),
      weeks: weeks.map((w) => ({
        week: w.week,
        points: w.points.get(them) ?? 0,
        mine: w.points.get(ctx.userId) ?? 0,
      })),
      following: !!follow,
      cheered: !!cheered,
      cheers,
      mayChallenge:
        !person.me && l.boards.includes('games') && (!l.network || l.v.connected.has(them)),
    };
  }

  private async weeks(tenantId: string, ids: string[]) {
    const owners = await this.scores.owners(tenantId, ids);
    return Promise.all(
      Array.from({ length: WEEKS }, async (_, i) => {
        const ago = WEEKS - 1 - i;
        const week = this.monday(ago);
        return {
          week,
          points: await this.scores.points(tenantId, owners, week, this.monday(ago - 1)),
        };
      }),
    );
  }

  /** Follow somebody's growth. Private: they are not told, and it connects nobody. */
  async follow(ctx: TenantContext, id: string, body: unknown): Promise<{ following: boolean }> {
    const { on } = parse(RankingFollowSchema, body);
    const l = await this.look(ctx);
    const t = this.db.for(ctx.tenantId);
    if (!on) {
      // Also possible after they left the boards.
      await t.rank_follows.deleteMany({ userId: ctx.userId, targetId: await this.real(l, id) });
      return { following: false };
    }
    const { id: them, person } = await this.target(l, id);
    if (person.me) throw new AppError('CONFLICT', 'That is you');
    await this.rateLimit.consume('post_engage', ctx.userId);
    if ((await t.rank_follows.countDocuments({ userId: ctx.userId })) >= MAX_RANKING_FOLLOWS)
      throw new AppError('CONFLICT', `You can follow up to ${MAX_RANKING_FOLLOWS} people`);
    await t.rank_follows.updateOne(
      { userId: ctx.userId, targetId: them },
      { $setOnInsert: { at: new Date() } },
      { upsert: true },
    );
    return { following: true };
  }

  async followed(ctx: TenantContext): Promise<RankingFollowed> {
    const l = await this.look(ctx);
    const ids = (
      await this.db
        .for(ctx.tenantId)
        .rank_follows.find({ userId: ctx.userId }, { sort: { at: -1 }, limit: MAX_RANKING_FOLLOWS })
        .toArray()
    ).map((f) => f.targetId);
    const { everyone, circle } = await this.scores.shown(ctx.tenantId, 'overall', ids);
    const shown = ids.filter(
      (id) => (l.everyone && everyone.has(id)) || (circle.has(id) && l.v.connected.has(id)),
    );
    const [who, now, was] = await Promise.all([
      this.persons(l, shown),
      this.weekPoints(ctx.tenantId, [...shown, ctx.userId]),
      this.weekPoints(ctx.tenantId, shown, 1),
    ]);
    return {
      mine: now.get(ctx.userId) ?? 0,
      people: shown
        .flatMap((id) => {
          const p = who.get(id);
          const points = now.get(id) ?? 0;
          return p ? [{ ...p, points, change: points - (was.get(id) ?? 0) }] : [];
        })
        .sort((a, b) => b.points - a.points),
    };
  }

  /** One friendly tap a week per person. No text, and strangers stay players to each other. */
  async cheer(ctx: TenantContext, id: string): Promise<{ cheered: true; cheers: number }> {
    const l = await this.look(ctx);
    const { id: them, person } = await this.target(l, id);
    if (person.me) throw new AppError('CONFLICT', 'You can’t cheer yourself');
    await this.rateLimit.consume('post_engage', ctx.userId);
    const t = this.db.for(ctx.tenantId);
    const week = this.monday();
    let fresh = true;
    try {
      await t.rank_cheers.insertOne({ userId: ctx.userId, targetId: them, week, at: new Date() });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      fresh = false;
    }
    const cheers = await t.rank_cheers.countDocuments({ targetId: them, week });
    if (fresh) {
      const theirs = await this.look({ ...ctx, userId: them });
      const me = (await this.persons(theirs, [ctx.userId])).get(ctx.userId);
      const more = cheers - 1;
      await this.notifications.notifyGame(ctx.tenantId, [them], {
        pref: 'cheerAlerts',
        kind: 'game_achievement',
        // One line a day, however many people cheer.
        roomId: `rankcheer:${them}:${new Date().toISOString().slice(0, 10)}`,
        actorId: 'sampconnect',
        actorName: 'Rankings',
        title: '👏 Somebody cheered for you',
        preview: `👏 ${me?.name ?? 'Somebody'}${more ? ` and ${more} more` : ''} cheered for your week`,
        push: false,
      });
    }
    return { cheered: true, cheers };
  }
}
