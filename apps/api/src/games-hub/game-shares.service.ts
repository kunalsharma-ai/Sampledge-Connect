import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  CreateGameShareRequestSchema,
  DIFFICULTY_LABELS,
  GAME_SHARES_MAX,
  GAME_SHARE_CODE,
  HUB_MODE_LABELS,
  anyGameById,
  cardLook,
  difficultyRank,
  fmtPct,
  gameShareText,
  outcomeOf,
  type GameShare,
  sc,
  type GameShareCard,
  type GameShareKind,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { GameScoreDoc, GameShareDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GamingProfileService } from './gaming-profile.service.js';
import { GamesHubService } from './games-hub.service.js';

const n = (v: number) => v.toLocaleString('en-IN');
const count = (v: number, one: string) => `${n(v)} ${one}${v === 1 ? '' : 's'}`;
const HUB_LOOK: [string, string] = ['#7C3AED', '#DB2777'];

/**
 * Links to a score or achievement for people outside (docs/game-sharing.md). The numbers come
 * from the verified score rows, never from the caller, and are copied into the link when it is
 * made: opening one reads one small document.
 */
@Injectable()
export class GameSharesService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly profiles: GamingProfileService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  async create(ctx: TenantContext, body: unknown): Promise<GameShare> {
    const req = parse(CreateGameShareRequestSchema, body);
    const settings = await this.games.settings(ctx.tenantId);
    if (!settings.enabled) throw forbidden('Games are switched off in this workspace');
    if (!settings.sharing)
      throw forbidden('Sharing scores outside is switched off in this workspace');
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const ref = req.ref ?? null;
    const card: GameShareCard = {
      ...(await this.card(ctx, req.kind, ref)),
      kind: req.kind,
      name: req.showName ? await this.playerName(ctx) : null,
    };
    const shares = this.db.for(ctx.tenantId).game_shares;
    // The same card again is the same link.
    const mine = await shares
      .find({ userId: ctx.userId }, { sort: { createdAt: -1 }, limit: GAME_SHARES_MAX })
      .toArray();
    const again = mine.find((s) => JSON.stringify(s.card) === JSON.stringify(card));
    if (again) return this.view(again);
    const doc = await shares.insertOne({
      _id: newId(),
      userId: ctx.userId,
      code: randomBytes(12).toString('base64url'),
      card,
      createdAt: new Date(),
    });
    if (mine.length >= GAME_SHARES_MAX) await shares.deleteMany({ _id: mine.at(-1)!._id });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.result_shared',
      target: { type: 'game_share', id: doc._id },
      metadata: { kind: req.kind, named: req.showName },
    });
    return this.view(doc);
  }

  async mine(ctx: TenantContext): Promise<GameShare[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_shares.find({ userId: ctx.userId }, { sort: { createdAt: -1 }, limit: GAME_SHARES_MAX })
      .toArray();
    return rows.map((r) => this.view(r));
  }

  /** Stops a link: the page and its picture are gone for everyone. */
  async remove(ctx: TenantContext, code: string): Promise<{ ok: true }> {
    await this.db
      .for(ctx.tenantId)
      .game_shares.deleteMany({ userId: ctx.userId, code: String(code) });
    return { ok: true };
  }

  /** For anyone with the link. */
  async open(code: string): Promise<GameShareCard> {
    const doc = GAME_SHARE_CODE.test(code) ? await this.db.gameShareByCode(code) : null;
    if (!doc) throw notFound('Shared result');
    const settings = await this.games.settings(doc.tenantId);
    if (!settings.enabled || !settings.sharing) throw notFound('Shared result');
    return doc.card;
  }

  private view(d: GameShareDoc): GameShare {
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const url = `${base}/share/${d.code}`;
    return {
      code: d.code,
      url,
      picture: `${url}/opengraph-image`,
      text: gameShareText(d.card),
      card: d.card,
      createdAt: d.createdAt.toISOString(),
    };
  }

  /** Your gaming name, or your first name. */
  private async playerName(ctx: TenantContext): Promise<string> {
    const t = this.db.for(ctx.tenantId);
    const [prefs, user] = await Promise.all([
      t.game_prefs.findOne({ userId: ctx.userId }, { projection: { gamerName: 1 } }),
      t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } }),
    ]);
    return prefs?.gamerName || (user?.displayName ?? '').split(' ')[0] || 'Player';
  }

  private async card(
    ctx: TenantContext,
    kind: GameShareKind,
    ref: string | null,
  ): Promise<Omit<GameShareCard, 'kind' | 'name'>> {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const today = day(new Date());
    const scores = this.db.for(ctx.tenantId).game_scores;
    const gameOf = (id: string) => {
      const g = anyGameById(id);
      if (!g) throw notFound('Game');
      return g;
    };
    const how = (r: GameScoreDoc) =>
      [
        r.mode === 'daily'
          ? 'Daily challenge'
          : r.mode === 'two' || r.mode === 'group' || r.mode === 'teams'
            ? 'Multiplayer'
            : HUB_MODE_LABELS[r.mode],
        r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : null,
      ]
        .filter(Boolean)
        .join(' · ');
    if (kind === 'result') {
      if (!ref) throw new AppError('VALIDATION_FAILED', 'Pick a finished game to share');
      const r = await scores.findOne({
        userId: ctx.userId,
        $or: [{ _id: ref }, { sourceId: ref }],
      });
      if (!r) throw notFound('Finished game');
      const g = gameOf(r.game);
      const outcome = outcomeOf(r);
      if (outcome === 'left') throw new AppError('CONFLICT', 'You left this game before the end');
      const what = { win: 'Won', draw: 'Drew', loss: 'Finished' }[outcome];
      return {
        emoji: g.emoji,
        title: g.title,
        headline: r.score > 0 ? `${what} with ${sc(r.score)}` : what,
        detail: how(r),
        facts: [
          { label: 'Score', value: n(r.score) },
          ...(r.gameRun && r.gameRun > 1 ? [{ label: 'Wins in a row', value: n(r.gameRun) }] : []),
          ...(typeof r.accuracy === 'number'
            ? [{ label: 'Accuracy', value: `${Math.round(r.accuracy * 100)}%` }]
            : []),
        ],
        colors: g.colors,
        on: day(r.at),
      };
    }
    if (kind === 'certificate') {
      if (!ref) throw new AppError('VALIDATION_FAILED', 'Pick a game for the certificate');
      const g = gameOf(ref);
      const wins = await scores
        .find({ userId: ctx.userId, game: ref, won: true }, { sort: { score: -1 }, limit: 500 })
        .toArray();
      if (!wins.length)
        throw new AppError('CONFLICT', `Win a game of ${g.title} to earn its certificate`);
      const rank = (r: GameScoreDoc) => (r.difficulty ? difficultyRank(r.difficulty) : -1);
      const best = wins.reduce((a, b) => (rank(b) > rank(a) ? b : a));
      return {
        emoji: '🏆',
        title: g.title,
        headline: best.difficulty
          ? `Won on ${DIFFICULTY_LABELS[best.difficulty]} level`
          : 'Won the game',
        detail: how(best),
        facts: [
          // A game that is only won or lost scores 1: nothing to show.
          ...(wins[0]!.score > 1 ? [{ label: 'Best score', value: n(wins[0]!.score) }] : []),
          { label: 'Wins', value: wins.length === 500 ? '500+' : n(wins.length) },
        ],
        colors: g.colors,
        on: day(best.at),
      };
    }
    if (kind === 'player') {
      const c = await this.profiles.card(ctx.tenantId, ctx.userId, false);
      return {
        emoji: '🎮',
        title: 'Player card',
        headline: `${c.games.title} · ${c.brain.title}`,
        detail: `Player ID ${c.playerId}`,
        facts: [
          { label: 'Games Rank', value: `${c.games.rank} of 10` },
          { label: 'Brain Arena Rank', value: `${c.brain.rank} of 10` },
          ...(c.streak ? [{ label: 'Streak', value: c.streak.title }] : []),
          ...(c.coins !== null ? [{ label: 'SampCoins', value: sc(c.coins) }] : []),
          ...(c.achievements
            ? [{ label: 'Achievements', value: `${c.achievements.earned} of ${c.achievements.of}` }]
            : []),
        ],
        colors: [...cardLook(c.look).colors],
        on: today,
      };
    }
    const me = await this.games.me(ctx);
    if (kind === 'achievement') {
      const a = me.achievements.find((x) => x.id === ref);
      if (!a?.earnedAt) throw notFound('Achievement');
      return {
        emoji: a.emoji,
        title: a.title,
        headline: a.title,
        detail: a.description,
        facts: [],
        colors: ['#F59E0B', '#DB2777'],
        on: a.earnedAt.slice(0, 10),
      };
    }
    const { stats } = me;
    if (kind === 'streak') {
      const days = stats.streak;
      const wins = stats.record.winStreak;
      if (days < 2 && wins < 2) throw new AppError('CONFLICT', 'You have no streak to share yet');
      return {
        emoji: '🔥',
        title: 'Games streak',
        headline:
          days >= wins ? `${count(days, 'day')} in a row` : `${count(wins, 'win')} in a row`,
        detail: days >= wins ? 'Daily challenges' : 'Wins without a loss',
        facts: [
          { label: 'Best daily streak', value: count(stats.bestStreak, 'day') },
          { label: 'Best win streak', value: count(stats.record.bestWinStreak, 'win') },
        ],
        colors: ['#F97316', '#DC2626'],
        on: today,
      };
    }
    if (kind === 'rank') {
      if (!stats.rankThisWeek)
        throw new AppError('CONFLICT', 'Score some SampCoins this week to get a place first');
      return {
        emoji: stats.rankThisWeek === 1 ? '👑' : '🏅',
        title: 'Weekly leaderboard',
        headline: `#${n(stats.rankThisWeek)} this week`,
        detail: `${sc(stats.pointsThisWeek)} from verified games`,
        facts: [{ label: 'SampCoins', value: n(stats.pointsThisWeek) }],
        colors: ['#2563EB', '#7C3AED'],
        on: today,
      };
    }
    const t = stats.record;
    if (!t.completed) throw new AppError('CONFLICT', 'Finish a game to have a record to share');
    return {
      emoji: '🎮',
      title: 'Player record',
      headline: `${count(t.wins, 'win')} in ${count(t.completed, 'game')}`,
      detail: `Win rate ${fmtPct(t.winRate)}`,
      facts: [
        { label: 'Win rate', value: fmtPct(t.winRate) },
        { label: 'Best win streak', value: n(t.bestWinStreak) },
        { label: 'Best score', value: n(t.bestScore) },
      ],
      colors: HUB_LOOK,
      on: today,
    };
  }
}
