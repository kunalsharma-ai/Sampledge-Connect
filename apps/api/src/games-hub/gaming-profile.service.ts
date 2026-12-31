import { Injectable } from '@nestjs/common';
import {
  DEFAULT_PLAYER_CARD,
  MATCH_LOG_PAGE,
  MatchLogQuerySchema,
  PROGRESS_WEEKS,
  ProgressQuerySchema,
  anyGameById,
  categoriesOf,
  centerCategories,
  PlayerCardPrefsSchema,
  availablePoints,
  rankFor,
  BRAIN_SECTION,
  outcomeOf,
  ALONE_MODES,
  peopleRecord,
  gameOpenIn,
  sectionOfGame,
  todayIn,
  winRateOfMatches,
  type GamingNameCheck,
  type GamingProfile,
  type GamingProgress,
  type MatchLog,
  type MyGames,
  type MyGamingProfile,
  type PlayerCardPrefs,
  type PlayerCardView,
  type SectionStats,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import { photoOf } from '../common/shown-user.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { FameService } from './fame.service.js';
import { GameMatchService } from './game-match.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { startOfWeek } from './periods.js';
import { MatchPeople } from './match-people.js';
import { GamingIdentityService } from './gaming-identity.service.js';
import { PlayerBoardsService } from './player-boards.service.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { StreaksService } from '../streaks/streaks.service.js';

const GAMES = 6;
const BADGES = 12;
const RECENT = 10;
const BEST_BADGES = 3;
/** Results looked at for the runs of wins. */
const RUN_ROWS = 5000;
/** Matches against people counted for the record: far more than anybody has. */
const MATCH_ROWS = 20_000;
const WEEK_MS = 7 * 86_400_000;
const BRAIN = BRAIN_SECTION;
/** Rows that are no match against people. */
const ALONE = ALONE_MODES;

/**
 * The gaming profile (docs/multiplayer.md → Gaming profile): what somebody did in games, by player
 * name. Who switched the leaderboards off shows a name and an avatar only.
 */
@Injectable()
export class GamingProfileService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly match: GameMatchService,
    private readonly online: MatchOnline,
    private readonly people: MatchPeople,
    private readonly fame: FameService,
    private readonly rateLimit: RateLimitService,
    private readonly ranks: PlayerRanksService,
    private readonly identities: GamingIdentityService,
    private readonly boards: PlayerBoardsService,
    private readonly streaks: StreaksService,
    private readonly engagement: EngagementService,
  ) {}

  // ─── my own, whole ─────────────────────────────────────────────────────────

  /** My Gaming Profile (docs/gaming-profile.md). */
  async whole(ctx: TenantContext): Promise<MyGamingProfile> {
    const sections = await this.people.assertMayMeet(ctx);
    const t = this.db.for(ctx.tenantId);
    // Ranks first: they fold in what was played since.
    const ranks = await this.ranks.mine(ctx.tenantId, ctx.userId);
    const [who, me, card, look, cups, first, prefs, self] = await Promise.all([
      this.identities.of(ctx.tenantId, ctx.userId),
      this.games.me(ctx),
      this.card(ctx.tenantId, ctx.userId, true),
      this.online.look(ctx.tenantId, [ctx.userId]),
      this.cups(ctx.tenantId, ctx.userId),
      t.game_scores.findOne({ userId: ctx.userId }, { sort: { at: 1 }, projection: { at: 1 } }),
      t.game_prefs.findOne({ userId: ctx.userId }, { projection: { gamerName: 1 } }),
      t.users.findOne(
        { _id: ctx.userId },
        { projection: { displayName: 1, avatarKey: 1, linkedAvatarUrl: 1, tenantId: 1 } },
      ),
    ]);
    const [practice, games, brain, name] = await Promise.all([
      this.practice(ctx),
      this.section(ctx, me, 'games'),
      this.section(ctx, me, 'brain'),
      this.identities.state(who, prefs?.gamerName ?? null),
    ]);
    const { completed, wins, losses, draws } = me.stats.byMode.people;
    return {
      self: {
        name: self?.displayName ?? card.name,
        photo: self ? photoOf(self, self.tenantId) : null,
      },
      card,
      prefs: who.card ?? DEFAULT_PLAYER_CARD,
      name,
      state: look[0]?.state ?? null,
      ranks,
      games,
      brain,
      practice,
      people: {
        played: completed,
        wins,
        losses,
        draws,
        winRate: winRateOfMatches({ wins, losses }),
      },
      cups,
      achievements: me.achievements,
      sections,
      offBoards: !me.prefs.leaderboards,
      since: first?.at.toISOString() ?? null,
    };
  }

  /** Days with a Brain Arena round, by the person's own calendar. */
  private async practice(ctx: TenantContext): Promise<MyGamingProfile['practice']> {
    const timezone = await this.streaks.tzFor(ctx.tenantId, ctx.userId);
    const rows = await this.db
      .for(ctx.tenantId)
      .game_scores.aggregate<{ _id: string }>([
        { $match: { userId: ctx.userId, game: { $regex: BRAIN } } },
        { $group: { _id: { $dateToString: { date: '$at', format: '%Y-%m-%d', timezone } } } },
      ])
      .toArray();
    const days = new Set(rows.map((r) => r._id));
    const back = (n: number) => todayIn(timezone, new Date(Date.now() - n * 86_400_000));
    // Today still open doesn't end it.
    let i = days.has(back(0)) ? 0 : 1;
    const from = i;
    while (days.has(back(i))) i++;
    return { streak: i - from, days: days.size };
  }

  private async section(
    ctx: TenantContext,
    me: MyGames,
    which: 'games' | 'brain',
  ): Promise<SectionStats> {
    const t = this.db.for(ctx.tenantId);
    const game = which === 'brain' ? { $regex: BRAIN } : { $not: BRAIN };
    const mine = me.stats.perGame.filter((g) => sectionOfGame(g.game) === which);
    const add = (f: (g: (typeof mine)[number]) => number) => mine.reduce((a, g) => a + f(g), 0);
    const [met, rows, best, ratings, place, hidden] = await Promise.all([
      t.game_scores
        .find(
          { userId: ctx.userId, game, mode: { $nin: [...ALONE] } },
          {
            sort: { at: -1 },
            limit: MATCH_ROWS,
            projection: { won: 1, draw: 1, lost: 1, outcome: 1 },
          },
        )
        .toArray(),
      t.game_scores
        .find(
          { userId: ctx.userId, game },
          { sort: { at: -1 }, limit: RUN_ROWS, projection: { won: 1 } },
        )
        .toArray(),
      t.game_scores.findOne(
        { userId: ctx.userId, game, points: { $gt: 0 } },
        { sort: { points: -1, score: -1, at: -1 } },
      ),
      t.game_ratings.find({ userId: ctx.userId, games: { $gte: 1 } }).toArray(),
      this.boards.placeOf(ctx.tenantId, ctx.userId, which),
      this.fame.hiddenPeople(ctx.tenantId),
    ]);
    let run = 0;
    let bestRun = 0;
    let first = true;
    let now = 0;
    for (const r of rows) {
      now = r.won ? now + 1 : 0;
      if (!r.won) first = false;
      if (first) run = now;
      bestRun = Math.max(bestRun, now);
    }
    const wins = add((g) => g.wins);
    const losses = add((g) => g.losses);
    const rated = new Map(ratings.map((r) => [r.game, r.rating]));
    return {
      people: peopleRecord(met.map(outcomeOf)),
      played: add((g) => g.completed),
      wins,
      losses,
      draws: add((g) => g.draws),
      winRate: winRateOfMatches({ wins, losses }),
      run,
      bestRun,
      best: best
        ? {
            game: best.game,
            score: best.score,
            difficulty: best.difficulty,
            at: best.at.toISOString(),
          }
        : null,
      place,
      games: await Promise.all(
        mine.map(async (g) => {
          const rating = rated.get(g.game) ?? null;
          return {
            game: g.game,
            played: g.completed,
            wins: g.wins,
            best: g.best,
            rating: rating === null ? null : Math.round(rating),
            place:
              rating === null || hidden.has(ctx.userId)
                ? null
                : await this.place(ctx.tenantId, g.game, rating, hidden),
          };
        }),
      ),
    };
  }

  private async place(tenantId: string, game: string, rating: number, hidden: Set<string>) {
    return (
      (await this.db.for(tenantId).game_ratings.countDocuments({
        game,
        games: { $gte: 1 },
        rating: { $gt: rating },
        userId: { $nin: [...hidden] },
      } as never)) + 1
    );
  }

  private async cups(tenantId: string, userId: string) {
    const podiums = await this.db
      .for(tenantId)
      .game_tournaments.find(
        { status: 'finished', 'podium.userId': userId },
        { projection: { podium: 1 }, limit: 200 },
      )
      .toArray();
    const at = (n: number) =>
      podiums.filter((x) => x.podium.some((p) => p.userId === userId && p.place === n)).length;
    return { gold: at(1), silver: at(2), bronze: at(3) };
  }

  /** The player card. Others see the SampCoins and badges only when their owner shows them. */
  async card(tenantId: string, userId: string, own: boolean): Promise<PlayerCardView> {
    const t = this.db.for(tenantId);
    const [who, cards, games, brain, cfg, o] = await Promise.all([
      this.identities.of(tenantId, userId),
      this.people.cards(tenantId, [userId], null),
      this.ranks.stored(tenantId, [userId], 'games'),
      this.ranks.stored(tenantId, [userId], 'brain'),
      this.engagement.config(),
      this.streaks.ownerOf(tenantId, userId),
    ]);
    const prefs = who.card ?? DEFAULT_PLAYER_CARD;
    const [streak, days, earned, money] = await Promise.all([
      this.streaks.streakDoc(o, 'overall'),
      this.streaks.overallDays(o),
      own || prefs.achievements
        ? t.game_achievements.find({ userId }, { sort: { at: -1 }, limit: 200 }).toArray()
        : null,
      own || prefs.coins ? this.streaks.profile(o) : null,
    ]);
    const step = (system: 'games' | 'brain', rank: number) => {
      const s = cfg.players[system][rank - 1]!;
      return { rank, title: s.title, art: s.art };
    };
    const title = rankFor(cfg.ranks, streak.longest);
    const known = (earned ?? []).flatMap((e) => this.ranks.achievement(e.achievementId) ?? []);
    const c = cards.get(userId)!;
    return {
      name: c.name,
      avatar: c.avatar,
      playerId: who.playerId,
      look: prefs.look,
      games: step('games', games.get(userId)?.rank ?? 1),
      brain: step('brain', brain.get(userId)?.rank ?? 1),
      streak: title
        ? {
            title: title.title,
            art: cfg.ranks.filter((r) => r.days <= title.days).length,
            days,
          }
        : null,
      coins: money ? availablePoints(money) : null,
      achievements: earned
        ? {
            earned: known.length,
            of: this.ranks.achievements().length,
            best: known.slice(0, BEST_BADGES).map((a) => ({ title: a.title, emoji: a.emoji })),
          }
        : null,
    };
  }

  async checkName(ctx: TenantContext, name: unknown): Promise<GamingNameCheck> {
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx);
    return this.identities.check(ctx.tenantId, ctx.userId, String(name ?? '').slice(0, 60));
  }

  async saveCard(ctx: TenantContext, body: unknown): Promise<PlayerCardPrefs> {
    await this.people.assertMayMeet(ctx);
    const card = parse(PlayerCardPrefsSchema, body);
    await this.identities.saveCard(ctx.tenantId, ctx.userId, card);
    return card;
  }

  /** Every finished game, newest first. */
  async log(ctx: TenantContext, query: unknown): Promise<MatchLog> {
    await this.people.assertMayMeet(ctx);
    const q = parse(MatchLogQuerySchema, query);
    const rows = await this.db
      .for(ctx.tenantId)
      .game_scores.find(
        {
          userId: ctx.userId,
          ...(q.section === 'all'
            ? {}
            : { game: q.section === 'brain' ? { $regex: BRAIN } : { $not: BRAIN } }),
          ...(q.before ? { at: { $lt: new Date(q.before) } } : {}),
        },
        { sort: { at: -1 }, limit: MATCH_LOG_PAGE + 1 },
      )
      .toArray();
    const page = rows.slice(0, MATCH_LOG_PAGE);
    return {
      rows: page.map((r) => ({
        id: r._id,
        game: r.game,
        mode: r.mode,
        outcome: outcomeOf(r),
        difficulty: r.difficulty,
        score: r.score,
        coins: r.points,
        players: 1 + r.with.length,
        at: r.at.toISOString(),
      })),
      next: rows.length > MATCH_LOG_PAGE ? page.at(-1)!.at.toISOString() : null,
    };
  }

  /** Your last weeks in one half, and what you play there. Finished games only. */
  async progress(ctx: TenantContext, query: unknown): Promise<GamingProgress> {
    await this.people.assertMayMeet(ctx);
    const { section } = parse(ProgressQuerySchema, query);
    const first = startOfWeek(new Date()).getTime() - (PROGRESS_WEEKS - 1) * WEEK_MS;
    const rows = await this.db
      .for(ctx.tenantId)
      .game_scores.find(
        {
          userId: ctx.userId,
          game: section === 'brain' ? { $regex: BRAIN } : { $not: BRAIN },
          at: { $gte: new Date(first) },
        },
        {
          projection: { game: 1, mode: 1, won: 1, draw: 1, lost: 1, outcome: 1, points: 1, at: 1 },
          sort: { at: -1 },
          limit: MATCH_ROWS,
        },
      )
      .toArray();
    const weeks = Array.from({ length: PROGRESS_WEEKS }, (_, i) => ({
      from: new Date(first + i * WEEK_MS).toISOString(),
      finished: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      coins: 0,
    }));
    const kinds = new Map(
      centerCategories(section).map((c) => [c.id, { ...c, finished: 0, won: 0 }]),
    );
    for (const r of rows) {
      const w = weeks[Math.floor((r.at.getTime() - first) / WEEK_MS)];
      const o = outcomeOf(r);
      if (!w || o === 'left') continue;
      w.finished++;
      w.coins += r.points;
      if (!(ALONE as readonly string[]).includes(r.mode))
        w[o === 'win' ? 'won' : o === 'draw' ? 'drawn' : 'lost']++;
      const g = anyGameById(r.game);
      const k = g && kinds.get(categoriesOf(g)[0]!);
      if (!k) continue;
      k.finished++;
      if (o === 'win') k.won++;
    }
    return {
      weeks,
      kinds: [...kinds.values()].filter((k) => k.finished).sort((a, b) => b.finished - a.finished),
    };
  }

  // ─── somebody's, as others see it ──────────────────────────────────────────

  async mine(ctx: TenantContext): Promise<GamingProfile> {
    await this.people.assertMayMeet(ctx);
    return this.of(ctx, ctx.userId);
  }

  /** Somebody from one of the viewer's lists. */
  async player(ctx: TenantContext, key: string): Promise<GamingProfile> {
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx);
    const them = await this.online.real(ctx, key);
    if (them === ctx.userId) return this.of(ctx, them);
    if (!them || !(await this.people.mayMeet(ctx.tenantId, ctx.userId, them)))
      throw notFound('Player');
    return this.of(ctx, them);
  }

  private async of(ctx: TenantContext, userId: string): Promise<GamingProfile> {
    const me = userId === ctx.userId;
    const [cards, prefs, look, known] = await Promise.all([
      this.people.cards(ctx.tenantId, [userId], null),
      this.games.prefs(ctx.tenantId, userId),
      me ? [] : this.online.look(ctx.tenantId, [userId]),
      me ? new Set<string>() : this.online.knownOf(ctx, [userId]),
    ]);
    const card = cards.get(userId)!;
    const base: GamingProfile = {
      me,
      key: me ? null : this.games.mask.id(ctx.userId, userId),
      name: card.name,
      avatar: card.avatar,
      hidden: !me && !prefs.leaderboards,
      state: look[0]?.state ?? null,
      open: !!look[0] && this.online.takes(look[0], known.has(userId)),
      record: { played: 0, wins: 0, losses: 0, draws: 0, winRate: null },
      tier: null,
      games: [],
      card: null,
      badges: [],
      badgeCount: 0,
      cups: { gold: 0, silver: 0, bronze: 0 },
      recent: [],
    };
    if (base.hidden) return base;
    const t = this.db.for(ctx.tenantId);
    const who = { ...ctx, userId } as TenantContext;
    // Only the sections the viewer has as well.
    const mine = await this.people.sections(ctx.tenantId, ctx.userId);
    const seen = (g: string) => gameOpenIn(mine, g);
    const [history, hidden, earned, cups, shownCard] = await Promise.all([
      this.match.history(who),
      this.fame.hiddenPeople(ctx.tenantId),
      t.game_achievements.find({ userId }, { sort: { at: -1 }, limit: 200 }).toArray(),
      this.cups(ctx.tenantId, userId),
      this.card(ctx.tenantId, userId, me),
    ]);
    const list = history.games.filter((g) => seen(g.game));
    const top = list.slice(0, GAMES);
    const ranks = await Promise.all(
      top.map(async (g) =>
        !prefs.leaderboards ? null : this.place(ctx.tenantId, g.game, g.rating, hidden),
      ),
    );
    const badges = earned.flatMap((e) => {
      const b = this.ranks.achievement(e.achievementId);
      return b
        ? [
            {
              id: b.id,
              title: b.title,
              emoji: b.emoji,
              description: b.description,
              at: e.at.toISOString(),
            },
          ]
        : [];
    });
    return {
      ...base,
      record: { ...history.record, winRate: winRateOfMatches(history.record) },
      tier: list.length ? list.reduce((a, b) => (b.rating > a.rating ? b : a)).tier : null,
      games: top.map((g, i) => ({ ...g, rank: ranks[i]! })),
      badges: badges.slice(0, BADGES),
      badgeCount: badges.length,
      cups,
      card: shownCard,
      recent: history.history
        .filter((h) => seen(h.game))
        .slice(0, RECENT)
        .map((h) => ({ game: h.game, result: h.result, players: h.players, at: h.at })),
    };
  }
}
