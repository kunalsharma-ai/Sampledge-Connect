import { startOfMonth, startOfWeek, streakOf } from './periods.js';
import { OUTCOME_EXPR, countIf, playerStats, runsAfter } from './stats.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { randomBytes, randomInt } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  NO_FACTS,
  usualClock,
  rewardDifficulty,
  type Difficulty,
  type RankSystem,
  CreateRoomRequestSchema,
  QuickMatchRequestSchema,
  DAILY_DIFFICULTY,
  DEFAULT_GAMES_SETTINGS,
  DrawRequestSchema,
  GameMoveError,
  GamePrefsSchema,
  SetGamerNameRequestSchema,
  cleanGamerName,
  gamerNameKey,
  gamerNameProblem,
  type GamerNames,
  HUB_GAME_BY_ID,
  MAX_FAVOURITE_GAMES,
  SetFavouriteRequestSchema,
  type GamesDiscover,
  GamesSettingsSchema,
  MAX_SOLO_LOG,
  MAX_UNFINISHED_GAMES,
  RestartSoloRequestSchema,
  type UnfinishedGame,
  GameChatMuteSchema,
  GameChatReportSchema,
  type GameChatInfo,
  type RoomChatInfo,
  AWAY_MS,
  computeGameReward,
  gameAccuracy,
  gameReactionMs,
  outcomeOf,
  roomOutcomeFor,
  rewardTable,
  type GameRewardBreakdown,
  type GameRewardConfig,
  type GameRewardTable,
  LeaderboardQuerySchema,
  ROOM_RULES,
  RoomActionRequestSchema,
  RoomReportRequestSchema,
  SoloFinishRequestSchema,
  SoloProgressRequestSchema,
  StartSoloRequestSchema,
  applyRoomAction,
  dailySeed,
  dayKey,
  enabledHubGames,
  BRAIN_GAMES,
  HUB_GAMES,
  hubGameTitle,
  newRoom,
  addComputer,
  computerLevel,
  computerMoves,
  againstComputer,
  matchTextProblem,
  moveTextProblem,
  RACE_KINDS,
  matchTurnMs,
  type RoomMatch,
  isAccount,
  maxComputers,
  roomComputersOk,
  LOBBY_TTL_MS,
  type RoomMember,
  replaySolo,
  soloRulesId,
  roomView,
  tenantCan,
  CreateChallengeRequestSchema,
  stakesPreview,
  STAKES_LABELS,
  COMPETITION_TYPE_LABELS,
  type ChallengeView,
  type RoomCompetition,
  type AchievementFacts,
  type GamePrefs,
  type InvitablePeople,
  type InvitablePerson,
  type InviteReason,
  type GamesActivity,
  type GamesHub,
  type GamesSettings,
  type HubMode,
  type LeaderboardRow,
  type MyGames,
  type RoomEvent,
  type RoomRecord,
  type RoomReward,
  type RoomView,
  type SoloSession,
  type Stroke,
  brainGame,
  brainRules,
  brainVariantOf,
  brainVariantOk,
  battleVariant,
  battleRulesId,
  isBrainGameId,
  anyGameById,
  sectionOfGame,
  type HubGame,
  leftTooEarly,
  noGameReward,
  reallyPlayed,
  BRAIN_SECTION,
  gamesOfArena,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { PlayerMask } from './match-mask.js';
import { PanelAccess } from '../panel-network/panel-access.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameRoomDoc, GameScoreDoc, GameSoloDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { GamingIdentityService, NAME_TAKEN } from './gaming-identity.service.js';
import { CompetitionService } from './competition.service.js';
import { TeamsService } from './teams.service.js';
import { TournamentsService } from './tournaments.service.js';
import { GameRewardsService } from './game-rewards.service.js';
import { GameRanksService } from './game-ranks.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessageLifecycleService } from '../messages/message-lifecycle.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { BrainPacksService } from '../brain-arena/brain-packs.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { runJob } from '../health/jobs.js';
import { toPerson } from '../network/discovery-index.js';
import { photoOf } from '../common/shown-user.js';

/** Account ids in an answer (tenant-db.ts newId). */
const USER_ID = /(?<![0-9a-f])[0-9a-f]{24}(?![0-9a-f])/g;
/** Who a person lets invite them (My preferences → Who may invite me). */
const takesInvite = (p: GamePrefs, reason: InviteReason | undefined) =>
  p.invites !== 'nobody' &&
  (p.invites !== 'connections' || reason === 'connection' || reason === 'colleague');
const SWEEP_MS = 10_000;
const SEEN_EVERY_MS = 20_000;
const DAY_MS = 86_400_000;
/** Quick match only pairs you with games opened in the last 10 minutes. */
/** Why a match paid nothing (the player reads it under the result). */
const NOT_BEGUN = 'No SampCoins: a player left before the match really began.';
const paidOutText = (most: number) =>
  `No SampCoins: only the first ${most} matches in 24 hours between the same players pay. This one was for fun.`;
const QUICK_WAIT_MS = 10 * 60_000;
const HARD_LEVELS: Difficulty[] = ['hard', 'expert', 'impossible'];
const STRATEGY = HUB_GAMES.filter((g) => g.category === 'strategy').map((g) => g.id);
const IN_BRAIN = { $regexMatch: { input: '$game', regex: BRAIN_SECTION } };
const PUZZLES = new Set([
  'sudoku',
  'mines',
  'merge',
  'slide',
  'lights',
  'wordsearch',
  'crossword',
  'memory',
  'solitaire',
  'jigdi',
  'nonogram',
  'blockfit',
  'maze',
  'wordconnect',
  'flood',
]);
const sketchKey = (tenantId: string, roomId: string, round: number) =>
  `gsk:${tenantId}:${roomId}:${round}`;

/** Every game a client can be given (the Game library feature's choices). */
export const ALL_GAME_IDS = [...HUB_GAMES, ...BRAIN_GAMES].map((g) => g.id);

/** Every live game that runs now, with when it was last seen (Redis, all processes). */
export const LIVE_GAMES_KEY = 'gl:running';
const LIVE_SEEN_MS = 6_000;

/**
 * Games hub (docs/games-hub.md). Built to stay light on the server:
 * - single-player and computer games run on the device; the server stores the seed, an
 *   occasional progress save, and replays the compact action log once when the game ends;
 * - a multiplayer room is one small document, changed with a version check (no locks, no
 *   in-memory game state, nothing kept per room between requests);
 * - Sketch strokes live in Redis for a few hours, never in the database;
 * - leaderboards read one small row per finished game.
 */
@Injectable()
export class GamesHubService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('GamesHub');
  private timer: NodeJS.Timeout | null = null;
  readonly mask: PlayerMask;
  /** Told when somebody came or went before a match, and when it started or ended (game-match.service.ts). */
  onMatch:
    | ((
        tenantId: string,
        doc: GameRoomDoc,
        what: 'lobby' | 'started' | 'finished',
      ) => Promise<void>)
    | null = null;

  /** Told about every checked result (open-cups.service.ts). */
  onScore: ((tenantId: string, game: string) => void) | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly network: NetworkTenant,
    private readonly brainPacks: BrainPacksService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly streaks: StreaksService,
    private readonly competition: CompetitionService,
    private readonly teams: TeamsService,
    private readonly tournaments: TournamentsService,
    private readonly rewards: GameRewardsService,
    private readonly ranks: GameRanksService,
    private readonly conversations: ConversationsService,
    private readonly lifecycle: MessageLifecycleService,
    private readonly entitlements: EntitlementsService,
    private readonly panel: PanelAccess,
    private readonly playerRanks: PlayerRanksService,
    private readonly identities: GamingIdentityService,
  ) {
    this.mask = new PlayerMask(cfg);
    playerRanks.onRank = (tenantId, userId) => this.checkAchievements(tenantId, userId);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('games-hub.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- settings and prefs

  async settings(tenantId: string): Promise<GamesSettings> {
    const row = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { games: 1 } });
    return GamesSettingsSchema.safeParse(row?.games ?? {}).data ?? DEFAULT_GAMES_SETTINGS;
  }

  /** The settings as this person gets them: games the console didn't give them are off too. */
  async settingsFor(ctx: TenantContext): Promise<GamesSettings> {
    const s = await this.settings(ctx.tenantId);
    const blocked = await this.entitlements.blockedChoices(ctx, 'games.library', ALL_GAME_IDS);
    return blocked.length
      ? { ...s, disabledGames: [...new Set([...s.disabledGames, ...blocked])] }
      : s;
  }

  /** The games this person can start here (Find). */
  async playable(ctx: TenantContext): Promise<HubGame[]> {
    return enabledHubGames(await this.settingsFor(ctx)).filter((g) => !g.retired);
  }

  async assertGame(ctx: TenantContext, gameId: string) {
    const s = await this.settingsFor(ctx);
    // Brain & Skills Arena games (docs/brain-arena.md): a section of their own (Connect side), so the
    // Games on/off switch doesn't hide them; the owner can still switch single games off.
    const brain = brainGame(gameId);
    if (brain) {
      if (s.disabledGames.includes(brain.id)) throw forbidden('This game isn’t available here');
      return { settings: s, game: brain as HubGame };
    }
    if (!s.enabled) throw forbidden('Games are switched off in this workspace');
    const game = enabledHubGames(s).find((g) => g.id === gameId);
    if (!game) throw forbidden('This game isn’t available here');
    return { settings: s, game };
  }

  /**
   * Live games cost the server work sixty times a second (docs/games-live.md, "Load"). When very
   * many run, no new one is started: the ones that run stay smooth. The computer needs no server.
   */
  async assertLiveRoom(game: Pick<HubGame, 'room'> | undefined): Promise<void> {
    if (game?.room !== 'live') return;
    const now = Date.now();
    // Who stopped without a word is out after a few seconds.
    await this.redis.zremrangebyscore(LIVE_GAMES_KEY, 0, now - LIVE_SEEN_MS);
    if ((await this.redis.zcard(LIVE_GAMES_KEY)) < this.cfg.LIVE_GAMES_MAX) return;
    throw new AppError(
      'CONFLICT',
      'Very many live games are being played right now. Try again in a few minutes, or play with the computer meanwhile.',
    );
  }

  async prefs(tenantId: string, userId: string): Promise<GamePrefs> {
    const row = await this.db.for(tenantId).game_prefs.findOne({ userId });
    return GamePrefsSchema.parse(row?.prefs ?? {});
  }

  async setFavourite(ctx: TenantContext, body: unknown): Promise<{ favourites: string[] }> {
    const req = parse(SetFavouriteRequestSchema, body);
    if (!anyGameById(req.game)) throw new AppError('NOT_FOUND', 'Unknown game');
    const t = this.db.for(ctx.tenantId);
    const row = await t.game_prefs.findOneAndUpdate(
      { userId: ctx.userId },
      req.on
        ? {
            $addToSet: { favourites: req.game },
            $setOnInsert: { prefs: GamePrefsSchema.parse({}) },
            $set: { updatedAt: new Date() },
          }
        : { $pull: { favourites: req.game }, $set: { updatedAt: new Date() } },
      { upsert: req.on, returnDocument: 'after' },
    );
    let favourites = row?.favourites ?? [];
    if (favourites.length > MAX_FAVOURITE_GAMES) {
      // Oldest stars fall off first.
      favourites = favourites.slice(-MAX_FAVOURITE_GAMES);
      await t.game_prefs.updateOne({ userId: ctx.userId }, { $set: { favourites } });
    }
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return { favourites };
  }

  // ---------------------------------------------------------------- player names

  private namesKey = (tenantId: string) => `games:names:${tenantId}`;

  /**
   * Everyone's gaming names in this workspace (docs/games-hub.md → Player names). Only people
   * who set one have a row; read from a partial index and cached for a minute.
   */
  async gamerNames(ctx: TenantContext): Promise<GamerNames> {
    let names: Record<string, string> | null = null;
    const cached = await this.redis.get(this.namesKey(ctx.tenantId)).catch(() => null);
    if (cached) names = JSON.parse(cached) as Record<string, string>;
    if (!names) {
      const rows = await this.db
        .for(ctx.tenantId)
        .game_prefs.find({ gamerKey: { $gt: '' } }, { projection: { userId: 1, gamerName: 1 } })
        .limit(20_000)
        .toArray();
      names = Object.fromEntries(rows.map((r) => [r.userId, r.gamerName!]));
      await this.redis
        .set(this.namesKey(ctx.tenantId), JSON.stringify(names), 'EX', 60)
        .catch(() => {});
    }
    const mine = names[ctx.userId] ?? null;
    // On the Network a gaming name is what strangers in a match see: only people you know come
    // with who they are (docs/multiplayer.md → What strangers see).
    if (await this.network.isNetwork(ctx.tenantId)) {
      const { reasons } = await this.invitePool(ctx);
      names = Object.fromEntries(
        Object.entries(names).filter(([id]) => id === ctx.userId || reasons.has(id)),
      );
    }
    return { names, mine };
  }

  /** The gaming names of these people (only those who set one). */
  private async playerNames(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    const rows = await this.db
      .for(tenantId)
      .game_prefs.find(
        { userId: { $in: ids }, gamerKey: { $gt: '' } },
        { projection: { userId: 1, gamerName: 1 } },
      )
      .toArray();
    return new Map(rows.map((r) => [r.userId, r.gamerName!]));
  }

  /** What strangers call these accounts on boards; without those who show their real name. */
  private async boardNames(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    const t = this.db.for(tenantId);
    const [users, prefs] = await Promise.all([
      t.users.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray(),
      t.game_prefs
        .find(
          {
            userId: { $in: ids },
            $or: [{ gamerKey: { $gt: '' } }, { 'prefs.realName': true }],
          },
          { projection: { userId: 1, gamerName: 1, 'prefs.realName': 1 } },
        )
        .toArray(),
    ]);
    const pref = new Map(prefs.map((p) => [p.userId, p]));
    return new Map(
      users
        .filter((u) => !pref.get(u._id)?.prefs?.realName)
        .map((u) => [u._id, pref.get(u._id)?.gamerName ?? this.mask.madeUp(u._id).name]),
    );
  }

  /**
   * On the Network, takes the account ids of people who play under a gaming name out of boards and
   * lists for everybody who doesn't know them, so the name a stranger saw in a match never leads
   * to who they are (docs/multiplayer.md → What strangers see).
   */
  async hideStrangers<T>(ctx: TenantContext, body: T, board = false): Promise<T> {
    if (!body || typeof body !== 'object' || !(await this.network.isNetwork(ctx.tenantId)))
      return body;
    let text = JSON.stringify(body);
    const ids = [...new Set(text.match(USER_ID) ?? [])].filter((x) => x !== ctx.userId);
    if (!ids.length) return body;
    // On boards everybody is a player to those who don't know them (docs/rankings.md → Names).
    const named = board
      ? await this.boardNames(ctx.tenantId, ids)
      : await this.playerNames(ctx.tenantId, ids);
    if (!named.size) return body;
    const { reasons } = await this.invitePool(ctx, [...named.keys()]);
    const strangers = new Map<string, string>();
    for (const [u, name] of named)
      if (!reasons.has(u)) {
        const id = this.mask.id(ctx.userId, u);
        strangers.set(id, name);
        text = text.replaceAll(u, id);
      }
    if (!strangers.size) return body;
    // A row about them keeps only the name they play under.
    return JSON.parse(text, (_k, v: unknown) => {
      const o = v as Record<string, unknown> | null;
      const name = o && typeof o === 'object' ? strangers.get(String(o.userId)) : undefined;
      if (!o || name === undefined) return v;
      for (const k of ['name', 'displayName']) if (k in o) o[k] = name;
      for (const k of ['avatarUrl', 'title', 'department']) if (k in o) o[k] = null;
      return o;
    }) as T;
  }

  /** Set or clear your gaming name: checked words, one person per name in SampConnect. */
  async setGamerName(ctx: TenantContext, body: unknown): Promise<GamerNames> {
    const req = parse(SetGamerNameRequestSchema, body);
    await this.rateLimit.consume('game_name', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    if (req.name === null || !req.name.trim()) {
      await this.identities.release(ctx.tenantId, ctx.userId);
      await t.game_prefs.updateOne(
        { userId: ctx.userId },
        { $unset: { gamerName: '', gamerKey: '' }, $set: { updatedAt: new Date() } },
      );
    } else {
      const name = cleanGamerName(req.name);
      const undo = await this.identities.claim(ctx.tenantId, ctx.userId, name);
      try {
        await t.game_prefs.updateOne(
          { userId: ctx.userId },
          {
            $set: { gamerName: name, gamerKey: gamerNameKey(name), updatedAt: new Date() },
            $setOnInsert: { prefs: GamePrefsSchema.parse({}) },
          },
          { upsert: true },
        );
      } catch (e) {
        await undo();
        if (e instanceof MongoServerError && e.code === 11000)
          throw new AppError('CONFLICT', NAME_TAKEN);
        throw e;
      }
    }
    await this.redis.del(this.namesKey(ctx.tenantId)).catch(() => {});
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'names' });
    return this.gamerNames(ctx);
  }

  /** The owner removes someone's gaming name (moderation); their profile name shows again. */
  async clearGamerName(ctx: TenantContext, userId: string): Promise<GamerNames> {
    this.assertAdmin(ctx);
    await this.identities.release(ctx.tenantId, userId);
    await this.db
      .for(ctx.tenantId)
      .game_prefs.updateOne(
        { userId },
        { $unset: { gamerName: '', gamerKey: '' }, $set: { updatedAt: new Date() } },
      );
    await this.redis.del(this.namesKey(ctx.tenantId)).catch(() => {});
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'names' });
    return this.gamerNames(ctx);
  }

  /**
   * Discovery rows. Workspace counts come from one aggregate over the last 30 days of scores
   * (served from the `period` index) and are cached in Redis for 10 minutes, so opening the
   * Games dashboard costs two indexed reads per person.
   */
  private async discover(ctx: TenantContext): Promise<GamesDiscover> {
    const t = this.db.for(ctx.tenantId);
    const key = `games:discover:${ctx.tenantId}`;
    let counts: { popular: GamesDiscover['popular']; trending: GamesDiscover['trending'] } | null =
      null;
    try {
      const hit = await this.redis.get(key);
      if (hit) counts = JSON.parse(hit);
    } catch {
      counts = null;
    }
    if (!counts) {
      const now = Date.now();
      const weekAgo = new Date(now - 7 * DAY_MS);
      const rows = await t.game_scores
        .aggregate<{ _id: string; plays: number; players: string[]; week: number; before: number }>(
          [
            { $match: { at: { $gte: new Date(now - 30 * DAY_MS) } } },
            {
              $group: {
                _id: '$game',
                plays: { $sum: 1 },
                players: { $addToSet: '$userId' },
                week: { $sum: { $cond: [{ $gte: ['$at', weekAgo] }, 1, 0] } },
                before: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $lt: ['$at', weekAgo] },
                          { $gte: ['$at', new Date(now - 14 * DAY_MS)] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
        )
        .toArray();
      counts = {
        popular: rows
          .map((r) => ({ game: r._id, plays: r.plays, players: r.players.length }))
          .sort((a, b) => b.plays - a.plays)
          .slice(0, 200),
        trending: rows
          .filter((r) => r.week >= 2 && r.week > r.before)
          .map((r) => ({
            game: r._id,
            plays: r.week,
            growth: r.before ? Math.round(((r.week - r.before) / r.before) * 100) : 100,
          }))
          .sort((a, b) => b.growth - a.growth || b.plays - a.plays)
          .slice(0, 24),
      };
      await this.redis.set(key, JSON.stringify(counts), 'EX', 600).catch(() => undefined);
    }
    const [recent, prefs] = await Promise.all([
      t.game_scores
        .find({ userId: ctx.userId }, { projection: { game: 1 }, sort: { at: -1 }, limit: 80 })
        .toArray(),
      t.game_prefs.findOne({ userId: ctx.userId }, { projection: { favourites: 1 } }),
    ]);
    return {
      ...counts,
      recent: [...new Set(recent.map((r) => r.game))].slice(0, 30),
      favourites: prefs?.favourites ?? [],
    };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<GamePrefs> {
    const prefs = parse(GamePrefsSchema, body);
    const t = this.db.for(ctx.tenantId);
    await t.game_prefs.updateOne(
      { userId: ctx.userId },
      { $set: { prefs, updatedAt: new Date() } },
      { upsert: true },
    );
    await t.game_scores.updateMany(
      { userId: ctx.userId },
      { $set: { hidden: !prefs.leaderboards } },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return prefs;
  }

  async adminSettings(ctx: TenantContext): Promise<GamesSettings> {
    this.assertAdmin(ctx);
    return this.settings(ctx.tenantId);
  }

  async setAdminSettings(ctx: TenantContext, body: unknown): Promise<GamesSettings> {
    this.assertAdmin(ctx);
    const s = parse(GamesSettingsSchema, body);
    s.disabledGames = s.disabledGames.filter((id) => HUB_GAME_BY_ID[id] || brainGame(id));
    s.maxPlayers = Object.fromEntries(
      Object.entries(s.maxPlayers).filter(([id]) => HUB_GAME_BY_ID[id]),
    );
    await this.db
      .for(ctx.tenantId)
      .tenant_settings.updateOne(
        {},
        { $set: { games: s, updatedAt: new Date(), updatedBy: ctx.userId } },
        { upsert: true },
      );
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'settings' });
    return s;
  }

  private assertAdmin(ctx: TenantContext) {
    // Workspace rules are the owner's (docs/navigation.md: owner-only admin).
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can change game settings');
  }

  // ---------------------------------------------------------------- people

  private async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: [...new Set(ids)] } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, (u.displayName ?? '').split(' ')[0] || 'Someone']));
  }

  /**
   * Who you may invite (docs/games-hub.md → "Who you can invite"). Work account: every active
   * colleague. Network account: the same people you could message there (connections, people
   * who follow you, people you already share a chat with) plus colleagues from your own
   * organization; anyone blocked either way is left out. `only` limits the lookup to those ids.
   */
  private async invitePool(
    ctx: TenantContext,
    only?: string[],
  ): Promise<{ account: 'work' | 'network'; reasons: Map<string, InviteReason> }> {
    const t = this.db.for(ctx.tenantId);
    const reasons = new Map<string, InviteReason>();
    const pick = only ? { $in: only } : undefined;
    if (!(await this.network.isNetwork(ctx.tenantId))) {
      const rows = await t.users
        .find(
          { status: 'active', _id: pick ?? { $ne: ctx.userId } },
          { projection: { _id: 1 }, limit: 5000 },
        )
        .toArray();
      for (const u of rows) if (u._id !== ctx.userId) reasons.set(u._id, 'colleague');
      return { account: 'work', reasons };
    }
    const me = await t.network_profiles.findOne(
      { userId: ctx.userId },
      { projection: { homeTenantId: 1 } },
    );
    const myChats = await t.conversation_members
      .find({ userId: ctx.userId }, { projection: { conversationId: 1 }, limit: 5000 })
      .toArray();
    const [conns, colleagues, followers, chatMates] = await Promise.all([
      t.network_connections
        .find(
          { userId: ctx.userId, ...(pick ? { otherUserId: pick } : {}) },
          { projection: { otherUserId: 1 }, limit: 5000 },
        )
        .toArray(),
      me?.homeTenantId
        ? t.network_profiles
            .find(
              { homeTenantId: me.homeTenantId, ...(pick ? { userId: pick } : {}) },
              { projection: { userId: 1 }, limit: 5000 },
            )
            .toArray()
        : Promise.resolve([]),
      t.network_follows
        .find(
          { targetType: 'user', targetId: ctx.userId, ...(pick ? { followerId: pick } : {}) },
          { projection: { followerId: 1 }, limit: 5000 },
        )
        .toArray(),
      myChats.length
        ? t.conversation_members
            .find(
              {
                conversationId: { $in: myChats.map((m) => m.conversationId) },
                ...(pick ? { userId: pick } : {}),
              },
              { projection: { userId: 1 }, limit: 20_000 },
            )
            .toArray()
        : Promise.resolve([]),
    ]);
    // Strongest reason first: a connection who also follows you shows as a connection.
    for (const r of chatMates) reasons.set(r.userId, 'chat');
    for (const r of followers) reasons.set(r.followerId, 'follower');
    for (const r of colleagues) reasons.set(r.userId, 'colleague');
    for (const r of conns) reasons.set(r.otherUserId, 'connection');
    reasons.delete(ctx.userId);
    if (!reasons.size) return { account: 'network', reasons };
    const ids = [...reasons.keys()];
    const [blocks, suspended] = await Promise.all([
      t.network_blocks
        .find(
          {
            $or: [
              { userId: ctx.userId, blockedUserId: { $in: ids } },
              { blockedUserId: ctx.userId, userId: { $in: ids } },
            ],
          },
          { projection: { userId: 1, blockedUserId: 1 } },
        )
        .toArray(),
      t.network_profiles
        .find(
          { userId: { $in: ids }, suspendedAt: { $nin: [null] } },
          { projection: { userId: 1 } },
        )
        .toArray(),
    ]);
    for (const b of blocks) reasons.delete(b.userId === ctx.userId ? b.blockedUserId : b.userId);
    for (const p of suspended) reasons.delete(p.userId);
    return { account: 'network', reasons };
  }

  /** People you can invite right now, for the pickers (optionally matching a search). */
  async invitable(ctx: TenantContext, q?: string): Promise<InvitablePeople> {
    const t = this.db.for(ctx.tenantId);
    const { account, reasons } = await this.invitePool(ctx);
    const ids = [...reasons.keys()];
    if (!ids.length) return { account, people: [], notTakingInvites: 0 };
    const [users, profiles, closed] = await Promise.all([
      t.users
        .find(
          { _id: { $in: ids }, status: 'active' },
          {
            projection: {
              displayName: 1,
              title: 1,
              tenantId: 1,
              avatarKey: 1,
              linkedAvatarUrl: 1,
              shown: 1,
            },
          },
        )
        .toArray(),
      account === 'network'
        ? t.network_profiles
            .find(
              { userId: { $in: ids } },
              {
                projection: {
                  userId: 1,
                  displayName: 1,
                  handle: 1,
                  headline: 1,
                  avatarUrl: 1,
                  organizationName: 1,
                  privacy: 1,
                  discovery: 1,
                },
              },
            )
            .toArray()
        : Promise.resolve([]),
      t.game_prefs
        .find(
          { userId: { $in: ids }, 'prefs.invites': { $in: ['nobody', 'connections'] } },
          { projection: { userId: 1, 'prefs.invites': 1 } },
        )
        .toArray(),
    ]);
    const off = new Set(
      closed.filter((c) => !takesInvite(c.prefs, reasons.get(c.userId))).map((c) => c.userId),
    );
    const prof = new Map(profiles.map((p) => [p.userId, p]));
    const needle = (q ?? '').trim().replace(/^@/, '').toLowerCase();
    const order: InviteReason[] = ['connection', 'colleague', 'follower', 'chat'];
    const people: InvitablePerson[] = users
      .filter((u) => !off.has(u._id))
      .map((u) => {
        const p = prof.get(u._id);
        const seen = p
          ? toPerson(p, {
              self: false,
              connection: reasons.get(u._id) === 'connection',
              following: false,
            })
          : null;
        return {
          userId: u._id,
          displayName: seen?.displayName || u.displayName,
          handle: p?.handle ?? null,
          title: seen ? seen.headline || null : (u.title ?? null),
          avatarUrl: seen ? (seen.avatarUrl ?? null) : photoOf(u, u.tenantId),
          reason: reasons.get(u._id)!,
        };
      })
      .filter(
        (p) =>
          !needle ||
          `${p.displayName} ${p.handle ?? ''} ${p.title ?? ''}`.toLowerCase().includes(needle),
      )
      .sort(
        (a, b) =>
          order.indexOf(a.reason) - order.indexOf(b.reason) ||
          a.displayName.localeCompare(b.displayName),
      )
      .slice(0, 200);
    return { account, people, notTakingInvites: users.filter((u) => off.has(u._id)).length };
  }

  private async assertInvitable(ctx: TenantContext, ids: string[]) {
    if (!ids.length) return;
    const want = [...new Set(ids)];
    const t = this.db.for(ctx.tenantId);
    const { account, reasons } = await this.invitePool(ctx, want);
    const users = await t.users
      .find({ _id: { $in: want }, status: 'active' }, { projection: { _id: 1 } })
      .toArray();
    if (users.length !== want.length || want.some((id) => !reasons.has(id)))
      throw new AppError(
        'VALIDATION_FAILED',
        account === 'network'
          ? 'You can invite your connections, colleagues, people who follow you and people you chat with'
          : 'Someone you picked can’t be invited',
      );
    const closed = await t.game_prefs
      .find(
        { userId: { $in: want }, 'prefs.invites': { $in: ['nobody', 'connections'] } },
        { projection: { userId: 1, 'prefs.invites': 1 } },
      )
      .toArray();
    if (closed.some((c) => !takesInvite(c.prefs, reasons.get(c.userId))))
      throw forbidden('Someone you picked isn’t taking game invites');
  }

  // ---------------------------------------------------------------- rooms

  view(doc: GameRoomDoc, viewer: string): RoomView {
    const link = doc.guestLink;
    const view: RoomView = {
      ...roomView(doc._id, doc, viewer, new Date()),
      competition: doc.competition ?? null,
      ...(link
        ? {
            guestLink: { expiresAt: link.expiresAt },
            guestChat: doc.guestChat ?? [],
            nextRoomId: doc.nextRoomId ?? null,
          }
        : {}),
    };
    return this.mask.view(doc, viewer, view);
  }

  /** Each member gets their own view (hidden hands stay hidden). */
  broadcast(tenantId: string, doc: GameRoomDoc, extra: string[] = []) {
    const who = new Set([
      ...doc.members
        .filter(isAccount)
        .filter((m) => m.status === 'joined' || m.status === 'invited')
        .map((m) => m.userId),
      ...extra,
    ]);
    for (const u of who)
      if (!doc.members.some((m) => m.userId === u && !isAccount(m)))
        this.realtime.toUser(tenantId, u, 'game-room:updated', this.view(doc, u));
  }

  async createRoom(
    ctx: TenantContext,
    body: unknown,
    extra?: {
      competition: RoomCompetition;
      deadlineAt: number | null;
      invite: { title: string; preview: string };
    },
  ): Promise<RoomView> {
    const req = parse(CreateRoomRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const again = await t.game_rooms.findOne({ clientId: req.clientId, hostId: ctx.userId });
    if (again) return this.view(again, ctx.userId);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const { settings, game } = await this.assertGame(ctx, req.game);
    // Brain battles: the way to play is checked like a solo run (packs must be published here).
    const brainB = brainGame(game.id);
    if (brainB) {
      const v = battleVariant(brainB, req.settings.variant);
      await this.brainPacks.prepare(ctx.tenantId, battleRulesId(brainB.id, v), true);
    }
    if (!game.room || !game.modes.includes(req.mode))
      throw new AppError('VALIDATION_FAILED', `${game.title} can’t be played that way`);
    await this.assertLiveRoom(game);
    if (
      req.visibility === 'public' &&
      (!settings.publicRooms || (await this.network.isNetwork(ctx.tenantId)))
    )
      throw new AppError('VALIDATION_FAILED', 'Open rooms are off here: invite people instead');
    const invite = [...new Set(req.invite)].filter((u) => u !== ctx.userId);
    await this.assertInvitable(ctx, invite);
    const max =
      req.mode === 'two' ? 2 : Math.min(game.players.max, req.maxPlayers ?? game.players.max);
    if (req.computers && (!roomComputersOk(game) || req.mode === 'teams' || extra?.competition))
      throw new AppError('VALIDATION_FAILED', `${game.title} has no computer players in rooms`);
    if (invite.length + 1 + req.computers > max)
      throw new AppError('VALIDATION_FAILED', `${game.title} is for up to ${max} players`);
    if (req.mode === 'two' && !invite.length && req.visibility === 'private' && !req.guests)
      throw new AppError('VALIDATION_FAILED', 'Pick who to play with');
    const now = new Date();
    const record = newRoom({
      game,
      mode: req.mode,
      hostId: ctx.userId,
      hostTeam: req.hostTeam,
      visibility: req.visibility,
      invite: invite.map((userId, i) => ({
        userId,
        team: req.teams?.[i] ?? (i % 2 === 0 ? 1 : 0),
      })),
      settings: Object.fromEntries(
        Object.entries(req.settings).filter(([k]) =>
          [
            'category',
            'count',
            'seconds',
            'rounds',
            'difficulty',
            'prompt',
            'variant',
            'clock',
          ].includes(k),
        ),
      ),
      max,
      teamNames: req.teamNames ?? ['Team Blue', 'Team Orange'],
      title: req.title ?? null,
      seed: randomInt(2 ** 31),
      now,
    });
    for (let k = 0; k < req.computers; k++) addComputer(record, newId(), now);
    // Members of MADP's panels have no other chat in a game: the one of a match, with its filter.
    const people = [ctx.userId, ...invite];
    if ((await this.panel.among(people)).size)
      record.match = {
        source: 'invite',
        code: null,
        listed: false,
        rated: false,
        players: {},
        known: people.flatMap((a, i) => people.slice(i + 1).map((b) => [a, b] as [string, string])),
        chat: [],
        again: [],
        connect: [],
        nextRoomId: null,
      };
    let doc: GameRoomDoc;
    try {
      doc = await t.game_rooms.insertOne({
        ...record,
        clientId: req.clientId,
        memberIds: record.members.filter(isAccount).map((m) => m.userId),
        open: record.visibility === 'public',
        endedDate: null,
        competition: extra?.competition ?? null,
        ...(extra?.deadlineAt ? { deadlineAt: extra.deadlineAt } : {}),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const won = await t.game_rooms.findOne({ clientId: req.clientId, hostId: ctx.userId });
        if (won) return this.view(won, ctx.userId);
      }
      throw e;
    }
    this.broadcast(ctx.tenantId, doc);
    if (doc.open) this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'settings' });
    void this.notifyInvites(ctx, doc, invite, extra?.invite).catch((e) =>
      this.log.warn(`invite notify failed: ${String(e)}`),
    );
    return this.view(doc, ctx.userId);
  }

  /**
   * A room for people who may not know each other (docs/multiplayer.md): two who were matched, or
   * one that is found in the Gaming Arena or joined with its code. Everything about who may play
   * was checked by the caller.
   */
  async createMatchRoom(
    tenantId: string,
    hostId: string,
    o: {
      clientId: string;
      game: HubGame;
      mode: 'two' | 'group' | 'teams';
      settings: Record<string, unknown>;
      max: number;
      match: RoomMatch;
      lobbyMs: number;
      /** Three or more, or two teams: the room begins by itself (docs/multiplayer.md). */
      battle?: { fill: boolean; ready: boolean };
      /** Two who found each other: it begins when both have it on the screen. */
      connect?: boolean;
      id?: string;
    },
  ): Promise<GameRoomDoc> {
    const t = this.db.for(tenantId);
    const mine = { clientId: o.clientId, hostId };
    const again = await t.game_rooms.findOne(mine);
    if (again) return again;
    const brain = brainGame(o.game.id);
    if (brain)
      await this.brainPacks.prepare(
        tenantId,
        battleRulesId(brain.id, battleVariant(brain, o.settings.variant)),
        true,
      );
    const now = new Date();
    const record = newRoom({
      game: o.game,
      mode: o.mode,
      hostId,
      visibility: 'private',
      invite: [],
      settings: { ...o.settings, quick: true },
      max: o.max,
      teamNames: ['Team Blue', 'Team Orange'],
      title: null,
      seed: randomInt(2 ** 31),
      now,
    });
    record.match = o.match;
    record.turnMs = matchTurnMs(record.kind);
    record.deadlineAt = now.getTime() + o.lobbyMs;
    if (o.connect) record.connect = { here: [], until: record.deadlineAt };
    if (o.battle)
      record.battle = {
        fill: o.battle.fill,
        ready: o.battle.ready ? [hostId] : [],
        startAt: null,
        until: record.deadlineAt,
      };
    try {
      const doc = await t.game_rooms.insertOne({
        ...(o.id ? { _id: o.id } : {}),
        ...record,
        clientId: o.clientId,
        memberIds: [hostId],
        open: false,
        endedDate: null,
        competition: null,
      });
      this.broadcast(tenantId, doc);
      return doc;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const won = await t.game_rooms.findOne(mine);
        if (won) return won;
      }
      throw e;
    }
  }

  private async notifyInvites(
    ctx: TenantContext,
    doc: GameRoomDoc,
    ids: string[],
    text?: { title: string; preview: string },
  ) {
    if (!ids.length) return;
    const names = await this.names(ctx.tenantId, [ctx.userId]);
    const who = names.get(ctx.userId) ?? 'Someone';
    const title = hubGameTitle(doc.game);
    await this.notifications.notifyGame(ctx.tenantId, ids, {
      kind: 'game_invite',
      roomId: doc._id,
      actorId: ctx.userId,
      actorName: who,
      title: text ? `⚔️ ${who} ${text.title}` : `🎮 ${who} invited you to play`,
      preview:
        text?.preview ?? `${title}${doc.mode === 'teams' ? ' (team vs team)' : ''}: tap to join`,
    });
  }

  /**
   * Quick match: join the longest-waiting open game of this kind (it starts at once), or open one
   * and wait. Uses the open-games rule, so it's off where open games are.
   */
  async quickMatch(ctx: TenantContext, body: unknown): Promise<RoomView & { matched: boolean }> {
    const req = parse(QuickMatchRequestSchema, body);
    const { settings, game } = await this.assertGame(ctx, req.game);
    if (!game.room || !game.modes.includes('two'))
      throw new AppError('VALIDATION_FAILED', `${game.title} has no two-player game`);
    await this.assertLiveRoom(game);
    if (!settings.publicRooms || (await this.network.isNetwork(ctx.tenantId)))
      throw new AppError(
        'VALIDATION_FAILED',
        'Quick match needs open games, which are off here: invite someone instead',
      );
    const t = this.db.for(ctx.tenantId);
    // Already waiting for this game? Keep that one.
    const mine = await t.game_rooms.findOne({
      open: true,
      status: 'lobby',
      game: game.id,
      mode: 'two',
      hostId: ctx.userId,
    });
    if (mine) return { ...this.view(mine, ctx.userId), matched: false };
    const since = new Date(Date.now() - QUICK_WAIT_MS).toISOString();
    const waiting = await t.game_rooms
      .find(
        {
          open: true,
          status: 'lobby',
          game: game.id,
          mode: 'two',
          memberIds: { $ne: ctx.userId },
          createdAt: { $gte: since },
        },
        { sort: { createdAt: 1 }, limit: 5 },
      )
      .toArray();
    for (const w of waiting) {
      // Someone blocked either way never meets you here.
      try {
        await this.assertInvitable({ ...ctx }, [w.hostId]);
      } catch {
        continue;
      }
      const doc = await this.apply(ctx.tenantId, w._id, ctx.userId, { action: 'join' }, true);
      if (doc && doc.members.some((m) => m.userId === ctx.userId && m.status === 'joined'))
        return { ...this.view(doc, ctx.userId), matched: true };
    }
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const room = await this.createRoom(ctx, {
      clientId: req.clientId,
      game: game.id,
      mode: 'two',
      visibility: 'public',
      invite: [],
      ...(game.settings ? { settings: game.settings } : {}),
      title: 'Quick match',
    });
    return { ...room, matched: false };
  }

  async listRooms(ctx: TenantContext): Promise<{ rooms: RoomView[]; open: RoomView[] }> {
    const t = this.db.for(ctx.tenantId);
    const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
    const [mine, open] = await Promise.all([
      t.game_rooms
        .find(
          { memberIds: ctx.userId, activityAt: { $gte: since } },
          { sort: { activityAt: -1 }, limit: 40 },
        )
        .toArray(),
      t.game_rooms
        .find({ open: true, status: 'lobby' }, { sort: { createdAt: -1 }, limit: 20 })
        .toArray(),
    ]);
    const visible = mine.filter((d) => {
      const m = d.members.find((x) => x.userId === ctx.userId);
      return m && m.status !== 'removed' && !(m.status === 'declined' && d.status !== 'lobby');
    });
    return {
      rooms: visible.map((d) => this.view(d, ctx.userId)),
      open: open
        .filter((d) => !d.memberIds.includes(ctx.userId))
        .map((d) => this.view(d, ctx.userId)),
    };
  }

  private async load(ctx: TenantContext, roomId: string): Promise<GameRoomDoc> {
    const doc = await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: roomId });
    if (!doc) throw notFound('Game room');
    const m = doc.members.find((x) => x.userId === ctx.userId);
    if (!m && !(doc.open && doc.status === 'lobby')) throw notFound('Game room');
    return doc;
  }

  /** Marks you as here (reconnection), at most every 20 seconds. */
  async seen(tenantId: string, doc: GameRoomDoc, userId: string, every = SEEN_EVERY_MS) {
    const m = doc.members.find((x) => x.userId === userId && x.status === 'joined');
    if (!m || (m.seenAt && Date.now() - Date.parse(m.seenAt) < every)) return;
    const at = new Date().toISOString();
    m.seenAt = at;
    await this.db
      .for(tenantId)
      .game_rooms.updateOne({ _id: doc._id }, { $set: { 'members.$[m].seenAt': at } } as never, {
        arrayFilters: [{ 'm.userId': userId }],
      });
  }

  /** What a finished match gave this person; `reward` is null until the result is counted. */
  async roomReward(ctx: TenantContext, roomId: string): Promise<{ reward: RoomReward | null }> {
    const doc = await this.load(ctx, roomId);
    const row = await this.db
      .for(ctx.tenantId)
      .game_scores.findOne({ userId: ctx.userId, sourceId: doc._id });
    return {
      reward: row ? { points: row.points, why: row.reward?.lines[0] ?? null } : null,
    };
  }

  async getRoom(ctx: TenantContext, roomId: string): Promise<RoomView> {
    let doc = await this.load(ctx, roomId);
    // A timer that ran out while nobody was looking.
    if (
      (doc.status === 'active' || doc.status === 'lobby') &&
      doc.deadlineAt !== null &&
      doc.deadlineAt <= Date.now()
    )
      doc = (await this.apply(ctx.tenantId, roomId, ctx.userId, { action: 'tick' }, true)) ?? doc;
    await this.seen(ctx.tenantId, doc, ctx.userId);
    return this.view(doc, ctx.userId);
  }

  async act(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomView> {
    const req = parse(RoomActionRequestSchema, body);
    await this.rateLimit.consume('game_action', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    if (req.action === 'invite')
      await this.assertInvitable(
        ctx,
        (req.userIds ?? []).filter((u) => u !== ctx.userId),
      );
    // Among people who don't know each other (docs/multiplayer.md).
    if (doc.match && doc.match.source !== 'invite') {
      if (req.action === 'rematch' || req.action === 'invite')
        throw new AppError('CONFLICT', 'That isn’t possible in this game');
      if (req.userId) {
        const real = this.mask.real(doc, ctx.userId, req.userId);
        if (!real) throw notFound('Player');
        req.userId = real;
      }
      if (req.action === 'move' && !RACE_KINDS.includes(doc.kind)) {
        const problem = moveTextProblem(req.move);
        if (problem) throw new AppError('VALIDATION_FAILED', problem);
      }
    }
    if (req.action === 'rematch') return this.rematch(ctx, doc);
    // Brain battles on a workspace content pack: load that exact version before replaying.
    if (doc.kind === 'brainbattle' && doc.state)
      await this.brainPacks.prepare(ctx.tenantId, (doc.state as { rules: string }).rules, false);
    const out = await this.apply(ctx.tenantId, roomId, ctx.userId, req, false);
    const fresh = out ?? doc;
    await this.seen(ctx.tenantId, fresh, ctx.userId);
    return this.view(fresh, ctx.userId);
  }

  /**
   * Applies an action with a version check, retrying a few times when someone else changed
   * the room at the same moment (simultaneous answers). No locks, nothing held in memory.
   */
  async apply(
    tenantId: string,
    roomId: string,
    actorId: string,
    req: Parameters<typeof applyRoomAction>[2],
    quiet: boolean,
    extra: Parameters<typeof applyRoomAction>[4] = {},
    /** Written with the action (a guest's key when they join). */
    also: Record<string, unknown> = {},
  ): Promise<GameRoomDoc | null> {
    const t = this.db.for(tenantId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const cur = await t.game_rooms.findOne({ _id: roomId });
      if (!cur) throw notFound('Game room');
      let out: ReturnType<typeof applyRoomAction>;
      try {
        out = applyRoomAction(cur, actorId, req, new Date(), { newId: newId(), ...extra });
      } catch (e) {
        if (e instanceof GameMoveError) {
          if (quiet) return null;
          throw new AppError('CONFLICT', e.message);
        }
        throw e;
      }
      if (out.room === cur) return cur;
      // Guest fields are written on their own (chat, link), so a move never puts back old ones.
      const {
        _id: _drop,
        tenantId: _t,
        guestLink: _l,
        guestKeys: _k,
        guestChat: _c,
        nextRoomId: _n,
        // Chat and votes of a match, the same.
        match: _m,
        ...r
      } = out.room as GameRoomDoc;
      const set: Partial<GameRoomDoc> = {
        ...r,
        memberIds: r.members.filter(isAccount).map((m) => m.userId),
        open: r.visibility === 'public' && r.status === 'lobby',
        endedDate: r.endedAt ? new Date(r.endedAt) : null,
      };
      const doc = await t.game_rooms.findOneAndUpdate(
        { _id: roomId, version: cur.version },
        { $set: { ...set, ...also } },
        { returnDocument: 'after' },
      );
      if (!doc) continue; // someone else moved first: try again on the new state
      this.broadcast(tenantId, doc, out.touched);
      void this.afterAction(tenantId, cur, doc, actorId, out.events, out.touched).catch((e) =>
        this.log.warn(`game follow-up failed for ${roomId}: ${String(e)}`),
      );
      return doc;
    }
    if (quiet) return null;
    throw new AppError('CONFLICT', 'The game is busy. Try again');
  }

  private async afterAction(
    tenantId: string,
    before: GameRoomDoc,
    doc: GameRoomDoc,
    actorId: string,
    events: RoomEvent[],
    touched: string[],
  ) {
    if (doc.match && events.includes('started')) await this.onMatch?.(tenantId, doc, 'started');
    // A match with people from anywhere is played on the spot: nothing goes to the bell.
    if (doc.match && doc.match.source !== 'invite') {
      if (before.status === 'lobby') await this.onMatch?.(tenantId, doc, 'lobby');
      if (events.includes('finished') && before.status !== 'finished') {
        await this.onMatch?.(tenantId, doc, 'finished');
        await this.recordRoom(tenantId, doc);
      }
      return;
    }
    const title = hubGameTitle(doc.game);
    const names = await this.roomNames(tenantId, doc, [actorId]);
    const who = names.get(actorId) ?? 'Someone';
    const guest = doc.members.find((m) => m.userId === actorId)?.kind === 'guest';
    const account = (u: string) => !doc.members.some((m) => m.userId === u && !isAccount(m));
    const n = this.notifications;
    if (events.includes('invited')) {
      const ctx = { tenantId, userId: actorId } as TenantContext;
      await this.notifyInvites(ctx, doc, touched);
    }
    if (events.includes('joined') && !(actorId === doc.hostId && before.status === 'lobby')) {
      await n.markGameDone(tenantId, doc._id, [actorId], 'Accepted');
      if (actorId !== doc.hostId)
        await n.notifyGame(tenantId, [doc.hostId], {
          kind: 'game_joined',
          roomId: doc._id,
          actorId,
          actorName: who,
          title: guest ? `${who} joined with your guest link` : `${who} accepted your invite`,
          preview: `${title}: ${doc.members.filter((m) => m.status === 'joined').length} of ${doc.max} in the room`,
          push: doc.status === 'lobby',
        });
    }
    if (events.includes('declined')) {
      await n.markGameDone(tenantId, doc._id, [actorId], 'Declined');
      await n.notifyGame(tenantId, [doc.hostId], {
        kind: 'game_declined',
        roomId: doc._id,
        actorId,
        actorName: who,
        title: `${who} can’t play now`,
        preview: `${title}: invite declined`,
        push: false,
        done: 'Declined',
      });
    }
    if (events.includes('removed'))
      for (const u of touched) await n.markGameDone(tenantId, doc._id, [u], 'Removed');
    if (events.includes('left')) {
      await n.markGameDone(tenantId, doc._id, [actorId], 'Left');
      if (guest && account(doc.hostId))
        await n.notifyGame(tenantId, [doc.hostId], {
          kind: 'game_declined',
          roomId: doc._id,
          actorId: doc.hostId,
          actorName: who,
          title: `${who} left the game`,
          preview: `${title}: your guest has gone`,
          push: false,
        });
    }
    if (events.includes('started')) {
      const players = doc.seats.filter((u) => u !== actorId && account(u));
      await n.notifyGame(tenantId, players, {
        kind: 'game_start',
        roomId: doc._id,
        actorId,
        actorName: who,
        title: `🎮 ${title} is starting`,
        preview: `${doc.seats.length} players. Jump in!`,
      });
      const waiting = doc.members.filter((m) => m.status === 'invited').map((m) => m.userId);
      if (waiting.length) await n.markGameDone(tenantId, doc._id, waiting, 'Started without you');
    }
    if (events.includes('moved') && doc.status === 'active')
      await this.turnReminders(tenantId, doc, actorId, title);
    if (events.includes('cancelled') || events.includes('expired'))
      await n.markGameDone(
        tenantId,
        doc._id,
        null,
        events.includes('expired') ? 'Expired' : 'Cancelled',
      );
    if (events.includes('finished') && before.status !== 'finished')
      await this.recordRoom(tenantId, doc);
    // The chat inside the game follows who is playing (only chats someone already opened).
    if (events.some((e) => e === 'joined' || e === 'left' || e === 'removed' || e === 'team'))
      await this.syncRoomChats({ tenantId, userId: actorId } as TenantContext, doc, false);
  }

  /**
   * "It's your move" only for games that wait for you (turn by turn), only when you aren't
   * looking at the game, and only once until you play.
   */
  private async turnReminders(tenantId: string, doc: GameRoomDoc, actorId: string, title: string) {
    await this.notifications.markGameDone(tenantId, doc._id, [actorId], 'Played');
    const rules = ROOM_RULES[doc.kind]!;
    if (rules.deadline?.(doc.state as never)) return; // timed games: everyone is in the room
    const toMove = rules
      .toMove(doc.state as never)
      .map((s) => doc.seats[s]!)
      .filter((u) => u && u !== actorId);
    const away = toMove.filter((u) => {
      const m = doc.members.find((x) => x.userId === u);
      if (m && !isAccount(m)) return false;
      return !m?.seenAt || Date.now() - Date.parse(m.seenAt) > 45_000;
    });
    if (!away.length) return;
    const t = this.db.for(tenantId);
    const pending = await t.notifications
      .find(
        { userId: { $in: away }, messageId: doc._id, kind: 'game_turn', readAt: null },
        { projection: { userId: 1 } },
      )
      .toArray();
    const fresh = away.filter((u) => !pending.some((p) => p.userId === u));
    if (!fresh.length) return;
    const names = await this.roomNames(tenantId, doc, [actorId]);
    await this.notifications.notifyGame(tenantId, fresh, {
      kind: 'game_turn',
      roomId: doc._id,
      actorId,
      actorName: names.get(actorId),
      title: `Your move in ${title}`,
      preview: `${names.get(actorId) ?? 'Someone'} ${doc.lastMove?.text ?? 'played'}. Your turn!`,
    });
  }

  private async rematch(ctx: TenantContext, doc: GameRoomDoc): Promise<RoomView> {
    if (doc.status !== 'finished' && doc.status !== 'expired')
      throw new AppError('CONFLICT', 'Finish this game first');
    if (!doc.seats.includes(ctx.userId)) throw forbidden('Only the players can ask for a rematch');
    const seated = doc.members.filter((m) => doc.seats.includes(m.userId));
    const guests = seated.filter((m) => m.kind === 'guest' && m.status === 'joined');
    const others = seated
      .filter((m) => isAccount(m) && m.userId !== ctx.userId)
      .map((m) => m.userId);
    const teamOf = (u: string) => doc.members.find((m) => m.userId === u)?.team ?? 0;
    const room = await this.createRoom(
      ctx,
      {
        clientId: deterministicUuid(`${doc._id}:${ctx.userId}`),
        game: doc.game,
        mode: doc.mode,
        visibility: 'private',
        invite: others,
        teams: others.map(teamOf),
        hostTeam: teamOf(ctx.userId),
        teamNames: doc.teamNames,
        settings: doc.settings,
        maxPlayers: doc.max,
        title: doc.title,
        computers: seated.filter((m) => m.kind === 'computer').length,
        guests: guests.length > 0,
      },
      doc.competition
        ? await this.challengeExtra(ctx, doc.game, doc.competition, 24, true)
        : undefined,
    );
    return guests.length ? this.bringGuests(ctx, doc, room.roomId, guests) : room;
  }

  /** Guests who stayed come along to the rematch with the key they already have. */
  private async bringGuests(
    ctx: TenantContext,
    from: GameRoomDoc,
    roomId: string,
    guests: RoomMember[],
  ): Promise<RoomView> {
    const t = this.db.for(ctx.tenantId);
    // One rematch takes the guests: whoever asked first.
    const first = await t.game_rooms.findOneAndUpdate(
      { _id: from._id, nextRoomId: null },
      { $set: { nextRoomId: roomId } },
      { returnDocument: 'after' },
    );
    if (first) {
      await t.game_rooms.updateOne(
        { _id: roomId },
        {
          $set: {
            guestLink: {
              nonce: randomBytes(12).toString('base64url'),
              expiresAt: Date.now() + LOBBY_TTL_MS,
            },
            guestKeys: Object.fromEntries(
              guests.map((g) => [g.userId, from.guestKeys?.[g.userId] ?? '']),
            ),
          },
        },
      );
      for (const g of guests)
        await this.apply(ctx.tenantId, roomId, g.userId, { action: 'join' }, true, {
          guest: { name: g.name ?? 'Guest' },
        });
    }
    const doc = await t.game_rooms.findOne({ _id: roomId });
    if (!doc) throw notFound('Game room');
    return this.view(doc, ctx.userId);
  }

  /** Names for a room's people: guests and computers carry theirs in the room. */
  async roomNames(tenantId: string, doc: GameRoomDoc, ids: string[]): Promise<Map<string, string>> {
    const names = await this.names(tenantId, ids);
    for (const m of doc.members)
      if (m.name && ids.includes(m.userId))
        names.set(m.userId, m.kind === 'guest' ? `${m.name} (guest)` : m.name);
    return names;
  }

  // ---------------------------------------------------------------- challenges (docs/game-competition.md)

  private async challengeExtra(
    ctx: TenantContext,
    game: string,
    c: Omit<RoomCompetition, 'challengeId'> & { challengeId?: string | null },
    hours: number,
    rematch = false,
  ) {
    const config = await this.competition.config(ctx.tenantId);
    const p = stakesPreview(config, c.type, c.stakes, game);
    const stake = p.win
      ? `win ${p.win} SC${p.deducts ? `, a loss costs ${p.loss}` : ''}`
      : 'just for fun';
    return {
      competition: { type: c.type, stakes: c.stakes, challengeId: null },
      deadlineAt: Date.now() + hours * 3600_000,
      invite: {
        title: rematch ? 'wants a rematch' : 'challenged you',
        preview: `${hubGameTitle(game)} · ${COMPETITION_TYPE_LABELS[c.type]} · ${STAKES_LABELS[c.stakes]}: ${stake}. Accept within ${hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`}`,
      },
    };
  }

  /** Challenge someone to a 1v1 match: a two-player room that is settled for points. */
  async createChallenge(ctx: TenantContext, body: unknown): Promise<ChallengeView> {
    const req = parse(CreateChallengeRequestSchema, body);
    if (req.opponentId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'Pick someone else to challenge');
    const { game } = await this.assertGame(ctx, req.game);
    if (!game.room || !game.modes.includes('two'))
      throw new AppError('VALIDATION_FAILED', `${game.title} isn’t a one-on-one game`);
    const config = await this.competition.config(ctx.tenantId);
    if (!config.types[req.type].enabled)
      throw new AppError('VALIDATION_FAILED', 'That kind of match is switched off here');
    await this.competition.assertFairPairing(
      ctx.tenantId,
      ctx.userId,
      req.opponentId,
      req.game,
      req.type,
    );
    const view = await this.createRoom(
      ctx,
      {
        clientId: req.clientId,
        game: req.game,
        mode: 'two',
        visibility: 'private',
        invite: [req.opponentId],
        title: req.message ?? null,
      },
      await this.challengeExtra(
        ctx,
        req.game,
        { type: req.type, stakes: req.stakes },
        req.deadlineHours,
        !!req.rematchOf,
      ),
    );
    const doc = await this.load(ctx, view.roomId);
    this.realtime.toUsers(ctx.tenantId, [ctx.userId, req.opponentId], 'games:changed', {
      scope: 'competition',
    });
    return (await this.competition.challengeViews(ctx.tenantId, [doc]))[0]!;
  }

  async listChallenges(ctx: TenantContext): Promise<{
    incoming: ChallengeView[];
    outgoing: ChallengeView[];
    active: ChallengeView[];
    past: ChallengeView[];
  }> {
    const rooms = await this.db
      .for(ctx.tenantId)
      .game_rooms.find(
        { memberIds: ctx.userId, competition: { $type: 'object' } },
        { sort: { activityAt: -1 }, limit: 60 },
      )
      .toArray();
    const all = await this.competition.challengeViews(ctx.tenantId, rooms);
    return {
      incoming: all.filter((c) => c.status === 'pending' && c.toId === ctx.userId),
      outgoing: all.filter((c) => c.status === 'pending' && c.fromId === ctx.userId),
      active: all.filter((c) => c.status === 'accepted'),
      past: all.filter((c) => !['pending', 'accepted'].includes(c.status)).slice(0, 30),
    };
  }

  /** People I could challenge: colleagues (work) or connections (personal account). */
  async challengeCandidates(ctx: TenantContext): Promise<string[]> {
    const t = this.db.for(ctx.tenantId);
    const ids = (await this.network.isNetwork(ctx.tenantId))
      ? (
          await t.network_connections
            .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 500 })
            .toArray()
        ).map((c) => c.otherUserId)
      : (
          await t.users.find({ status: 'active' }, { projection: { _id: 1 }, limit: 500 }).toArray()
        ).map((u) => u._id);
    const closed = new Set(
      (
        await t.game_prefs
          .find({ userId: { $in: ids }, 'prefs.invites': 'nobody' }, { projection: { userId: 1 } })
          .toArray()
      ).map((p) => p.userId),
    );
    return ids.filter((u) => u !== ctx.userId && !closed.has(u));
  }

  // ---------------------------------------------------------------- Sketch strokes (Redis)

  async draw(ctx: TenantContext, roomId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(DrawRequestSchema, body);
    await this.rateLimit.consume('game_draw', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    const s = doc.state as { order?: number[]; round?: number; phase?: string } | null;
    if (doc.kind !== 'sketch' || doc.status !== 'active' || !s)
      throw new AppError('CONFLICT', 'Nothing to draw on');
    if (
      s.round !== req.round ||
      s.phase !== 'draw' ||
      doc.seats[s.order![s.round!]!] !== ctx.userId
    )
      throw new AppError('CONFLICT', 'It’s not your turn to draw');
    const key = sketchKey(ctx.tenantId, roomId, req.round);
    if (req.clear) await this.redis.del(key);
    if (req.strokes.length) {
      await this.redis.rpush(key, ...req.strokes.map((x) => JSON.stringify(x)));
      await this.redis.ltrim(key, -3000, -1);
    }
    await this.redis.expire(key, 3 * 3600);
    for (const m of doc.members)
      if (m.status === 'joined' && m.userId !== ctx.userId)
        this.realtime.toUser(ctx.tenantId, m.userId, 'game-room:draw', {
          roomId,
          round: req.round,
          strokes: req.strokes,
          clear: req.clear,
        });
    return { ok: true };
  }

  async strokes(ctx: TenantContext, roomId: string, round: number): Promise<{ strokes: Stroke[] }> {
    const doc = await this.load(ctx, roomId);
    if (doc.kind !== 'sketch') return { strokes: [] };
    const rows = await this.redis.lrange(sketchKey(ctx.tenantId, roomId, round), 0, -1);
    return { strokes: rows.map((r) => JSON.parse(r) as Stroke) };
  }

  async report(ctx: TenantContext, roomId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(RoomReportRequestSchema, body);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    await this.db.for(ctx.tenantId).game_reports.insertOne({
      roomId,
      game: doc.game,
      reporterId: ctx.userId,
      userId: req.userId ?? null,
      reason: req.reason,
      details: req.details ?? null,
      status: 'open',
      createdAt: new Date(),
      handledBy: null,
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- rewards and game chat

  /** What this game pays on Easy / Medium / Hard right now (Console → Game rewards). */
  async rewardTable(ctx: TenantContext, gameId: string): Promise<GameRewardTable> {
    await this.assertGame(ctx, gameId);
    return rewardTable(await this.rewards.config(), gameId);
  }

  /**
   * The game's own chat room: one public channel per game in the workspace, created on first
   * use. Opening it joins you (no "joined" message to everyone). It is an ordinary channel, so
   * emoji, reactions, replies, @mentions, typing, unread counts, edit/delete, pins and history
   * all work as in Messages, live on every device.
   */
  async openChat(ctx: TenantContext, gameId: string): Promise<GameChatInfo> {
    const { game } = await this.assertGame(ctx, gameId);
    const c = await this.conversations.gameChat(ctx, {
      id: game.id,
      title: game.title,
      emoji: game.emoji,
    });
    return this.chatInfo(ctx, game.id, c.conversationId);
  }

  private async chatInfo(
    ctx: TenantContext,
    gameId: string,
    conversationId: string,
  ): Promise<GameChatInfo> {
    const t = this.db.for(ctx.tenantId);
    const [members, leaders, prefs] = await Promise.all([
      t.conversation_members.countDocuments({ conversationId }),
      this.ranks.leaders(ctx.tenantId, gameId),
      t.game_prefs.findOne({ userId: ctx.userId }, { projection: { mutedPlayers: 1 } }),
    ]);
    return { game: gameId, conversationId, members, leaders, muted: prefs?.mutedPlayers ?? [] };
  }

  /** Hide (or show again) one person's messages in every game chat, for you only. */
  async muteInChat(ctx: TenantContext, gameId: string, body: unknown): Promise<GameChatInfo> {
    const req = parse(GameChatMuteSchema, body);
    if (req.userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t mute yourself');
    const t = this.db.for(ctx.tenantId);
    const c = await t.conversations.findOne({ gameId }, { projection: { _id: 1 } });
    if (!c) throw notFound('Game chat');
    await t.game_prefs.updateOne(
      { userId: ctx.userId },
      {
        ...(req.muted
          ? { $addToSet: { mutedPlayers: req.userId } }
          : { $pull: { mutedPlayers: req.userId } }),
        $setOnInsert: { prefs: GamePrefsSchema.parse({}), updatedAt: new Date() },
      },
      { upsert: true },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return this.chatInfo(ctx, gameId, c._id);
  }

  // ---------------------------------------------------------------- chat inside a room

  /** The room's players (joined), with teams. */
  private roomPlayers(doc: GameRoomDoc) {
    return doc.members.filter((m) => m.status === 'joined' && isAccount(m));
  }

  /**
   * Brings the room's chats in line with who is playing: everyone in the room, and each team in
   * team games. With `create: false` chats nobody opened yet are left unmade (cheap no-op).
   */
  private async syncRoomChats(ctx: TenantContext, doc: GameRoomDoc, create: boolean) {
    // Members of MADP's panels play without the chat (docs/panel-network.md).
    const joined = this.roomPlayers(doc);
    const quiet = await this.panel.among(joined.map((m) => m.userId));
    const players = joined.filter((m) => !quiet.has(m.userId));
    const title = hubGameTitle(doc.game);
    const emoji = HUB_GAME_BY_ID[doc.game]?.emoji ?? '🎮';
    const all = await this.conversations.gameRoomChat(
      ctx,
      {
        roomId: doc._id,
        team: null,
        name: `${emoji} ${doc.title ?? title} · players`,
        memberIds: players.map((m) => m.userId),
      },
      create,
    );
    const teams = new Map<number, string | null>();
    if (doc.mode === 'teams') {
      const me = players.find((m) => m.userId === ctx.userId);
      const mine = me ? (me.team ?? 0) : -1;
      for (const tm of new Set(players.map((m) => m.team ?? 0))) {
        const id = await this.conversations.gameRoomChat(
          ctx,
          {
            roomId: doc._id,
            team: tm,
            name: `${emoji} ${doc.teamNames[tm] ?? `Team ${tm + 1}`} · team chat`,
            memberIds: players.filter((m) => (m.team ?? 0) === tm).map((m) => m.userId),
          },
          create && tm === mine,
        );
        teams.set(tm, id);
      }
      // A team nobody is in any more: empty its chat.
      const t = this.db.for(ctx.tenantId);
      const stale = await t.conversations
        .find(
          { gameRoomId: doc._id, gameTeam: { $nin: [null, ...teams.keys()] } },
          { projection: { gameTeam: 1 } },
        )
        .toArray();
      for (const c of stale)
        await this.conversations.gameRoomChat(
          ctx,
          { roomId: doc._id, team: c.gameTeam ?? 0, name: '', memberIds: [] },
          false,
        );
    }
    return { all, teams };
  }

  /** Opens the chat inside a room (and your team's chat in team games). Players only. */
  async openRoomChat(ctx: TenantContext, roomId: string): Promise<RoomChatInfo> {
    const doc = await this.load(ctx, roomId);
    const me = this.roomPlayers(doc).find((m) => m.userId === ctx.userId);
    if (!me) throw forbidden('Join the game to chat with its players');
    const { all, teams } = await this.syncRoomChats(ctx, doc, true);
    const team = doc.mode === 'teams' ? (me.team ?? 0) : null;
    const prefs = await this.db
      .for(ctx.tenantId)
      .game_prefs.findOne({ userId: ctx.userId }, { projection: { mutedPlayers: 1 } });
    const now = Date.now();
    return {
      roomId: doc._id,
      conversationId: all!,
      teamConversationId: team === null ? null : (teams.get(team) ?? null),
      team,
      teamNames: doc.teamNames,
      players: this.roomPlayers(doc).map((m) => ({
        userId: m.userId,
        team: m.team,
        host: m.userId === doc.hostId,
        away: !m.seenAt || now - Date.parse(m.seenAt) > AWAY_MS,
      })),
      muted: prefs?.mutedPlayers ?? [],
    };
  }

  /** Mute or unmute someone in game chats, from inside a room. */
  async muteInRoomChat(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomChatInfo> {
    const req = parse(GameChatMuteSchema, body);
    if (req.userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t mute yourself');
    await this.load(ctx, roomId);
    await this.db.for(ctx.tenantId).game_prefs.updateOne(
      { userId: ctx.userId },
      {
        ...(req.muted
          ? { $addToSet: { mutedPlayers: req.userId } }
          : { $pull: { mutedPlayers: req.userId } }),
        $setOnInsert: { prefs: GamePrefsSchema.parse({}), updatedAt: new Date() },
      },
      { upsert: true },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return this.openRoomChat(ctx, roomId);
  }

  /** Report a message from a room's chat to the workspace's game reports. */
  async reportRoomChat(ctx: TenantContext, roomId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(GameChatReportSchema, body);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    const t = this.db.for(ctx.tenantId);
    const chats = await t.conversations
      .find({ gameRoomId: doc._id }, { projection: { _id: 1 } })
      .toArray();
    const m = await t.messages.findOne(
      { _id: req.messageId, conversationId: { $in: chats.map((c) => c._id) } },
      { projection: { senderId: 1, content: 1, conversationId: 1 } },
    );
    if (!m) throw notFound('Message');
    if (m.senderId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t report your own message');
    const text = (m.content as { text?: string } | null)?.text ?? '';
    await t.game_reports.insertOne({
      roomId: doc._id,
      game: doc.game,
      reporterId: ctx.userId,
      userId: m.senderId,
      reason: req.reason,
      details:
        [
          'Reported from the chat inside the game',
          req.note,
          text ? `Message: “${text.slice(0, 300)}”` : null,
        ]
          .filter(Boolean)
          .join('\n') || null,
      status: 'open',
      createdAt: new Date(),
      handledBy: null,
    });
    return { ok: true };
  }

  /** Report a message in a game chat: it goes to the workspace's game reports for review. */
  async reportChat(ctx: TenantContext, gameId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(GameChatReportSchema, body);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const c = await t.conversations.findOne({ gameId }, { projection: { _id: 1 } });
    if (!c) throw notFound('Game chat');
    const m = await t.messages.findOne(
      { _id: req.messageId, conversationId: c._id },
      { projection: { senderId: 1, content: 1 } },
    );
    if (!m) throw notFound('Message');
    if (m.senderId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t report your own message');
    const text = (m.content as { text?: string } | null)?.text ?? '';
    await t.game_reports.insertOne({
      roomId: `chat:${c._id}:${req.messageId}`,
      game: gameId,
      reporterId: ctx.userId,
      userId: m.senderId,
      reason: req.reason,
      details:
        [req.note, text ? `Message: “${text.slice(0, 300)}”` : null].filter(Boolean).join('\n') ||
        null,
      status: 'open',
      createdAt: new Date(),
      handledBy: null,
    });
    return { ok: true };
  }

  // ---------------------------------------------------------------- single-player sessions

  private soloOut(d: GameSoloDoc): SoloSession {
    return {
      sessionId: d._id,
      game: d.game,
      rules: d.rules,
      mode: d.mode,
      difficulty: d.difficulty,
      seed: d.seed,
      daily: d.daily,
      status: d.status,
      log: d.status === 'playing' ? d.log : [],
      elapsedMs: d.elapsedMs,
      result: d.result,
      progress: d.progress ?? null,
      startedAt: d.startedAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  }

  async startSolo(ctx: TenantContext, body: unknown): Promise<SoloSession> {
    const req = parse(StartSoloRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const again = await t.game_solo.findOne({ userId: ctx.userId, clientId: req.clientId });
    if (again) return this.soloOut(again);
    const { settings, game } = await this.assertGame(ctx, req.game);
    if (!game.modes.includes(req.mode))
      throw new AppError('VALIDATION_FAILED', `${game.title} can’t be played that way`);
    // Ways to play one game (Jigdi): the daily challenge always uses the first.
    let variant: string | null = null;
    const brain = brainGame(game.id);
    if (brain && (brain.variantPattern || brain.variants?.length)) {
      variant = req.variant ?? brain.defaultVariant ?? brain.variants?.[0]?.id ?? null;
      if (!variant || !brainVariantOk(brain, variant))
        throw new AppError('VALIDATION_FAILED', `${game.title} has no such way to play`);
      // Workspace content packs: only a published version from this workspace.
      await this.brainPacks.prepare(ctx.tenantId, `${game.id}/${variant}`, true);
    } else if (game.variants?.length && (req.mode === 'solo' || !computerMoves(game))) {
      variant = req.daily ? game.variants[0]!.id : (req.variant ?? game.variants[0]!.id);
      if (!game.variants.some((v) => v.id === variant))
        throw new AppError('VALIDATION_FAILED', `${game.title} has no such way to play`);
    } else if (req.variant)
      throw new AppError('VALIDATION_FAILED', `${game.title} has no such way to play`);
    if (req.mode === 'computer' && req.computers > maxComputers(game))
      throw new AppError('VALIDATION_FAILED', `${game.title} is for fewer computers`);
    let daily: string | null = null;
    let seed = randomInt(2 ** 31);
    let difficulty = req.difficulty;
    if (req.daily) {
      if (!game.daily || !settings.dailyChallenges)
        throw new AppError('VALIDATION_FAILED', 'No daily challenge for this game');
      daily = this.acceptDay(req.day);
      seed = dailySeed(ctx.tenantId, daily, game.id);
      difficulty = DAILY_DIFFICULTY;
      const played = await t.game_solo.findOne({ userId: ctx.userId, daily, game: game.id });
      if (played) return this.soloOut(played);
    }
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    // Opened but never played games are not kept (nothing to resume); tidy those over an hour old.
    await t.game_solo.updateMany(
      {
        userId: ctx.userId,
        status: 'playing',
        'log.0': { $exists: false },
        updatedAt: { $lt: new Date(Date.now() - 3_600_000) },
      },
      { $set: { status: 'abandoned', endedBy: 'quit', updatedAt: new Date() } },
    );
    // Unfinished games are kept until you finish or restart them; keep the list bounded.
    if (
      (await t.game_solo.countDocuments({
        userId: ctx.userId,
        status: 'playing',
        'log.0': { $exists: true },
      })) >= MAX_UNFINISHED_GAMES
    )
      throw new AppError(
        'CONFLICT',
        `You have ${MAX_UNFINISHED_GAMES} unfinished games. Finish or end one in Continue playing first.`,
      );
    const now = new Date();
    try {
      const doc = await t.game_solo.insertOne({
        userId: ctx.userId,
        clientId: req.clientId,
        game: game.id,
        rules:
          req.mode === 'computer' && computerMoves(game)
            ? `vs:${game.id}${req.computers > 1 ? `/${req.computers + 1}` : ''}`
            : soloRulesId(game, variant),
        mode: req.mode,
        difficulty,
        seed,
        daily,
        status: 'playing',
        log: [],
        elapsedMs: 0,
        summary: '',
        result: null,
        startedAt: now,
        updatedAt: now,
      });
      return this.soloOut(doc);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const won =
          (await t.game_solo.findOne({ userId: ctx.userId, clientId: req.clientId })) ??
          (daily ? await t.game_solo.findOne({ userId: ctx.userId, daily, game: game.id }) : null);
        if (won) return this.soloOut(won);
      }
      throw e;
    }
  }

  private acceptDay(day: string | undefined): string {
    const today = dayKey(new Date());
    if (!day) return today;
    const diff = Math.abs(Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`));
    if (!Number.isFinite(diff) || diff > DAY_MS)
      throw new AppError('VALIDATION_FAILED', 'That day’s challenge isn’t open');
    return day;
  }

  private async mySolo(ctx: TenantContext, id: string): Promise<GameSoloDoc> {
    const d = await this.db.for(ctx.tenantId).game_solo.findOne({ _id: id, userId: ctx.userId });
    if (!d) throw notFound('Game');
    return d;
  }

  async getSolo(ctx: TenantContext, id: string): Promise<SoloSession> {
    return this.soloOut(await this.mySolo(ctx, id));
  }

  /**
   * Progress save (resume later or on another device). Not replayed until the end. With
   * `from` only the new actions are sent and appended, so a save stays a few bytes; a save
   * never shortens what is stored (an older device can't overwrite newer progress).
   */
  async saveSolo(
    ctx: TenantContext,
    id: string,
    body: unknown,
  ): Promise<{ ok: true; logLength: number }> {
    const req = parse(SoloProgressRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const progress = req.progress ?? null;
    let res;
    if (req.from !== undefined) {
      if (req.from + req.log.length > MAX_SOLO_LOG)
        throw new AppError('VALIDATION_FAILED', 'This game is too long to save');
      res = await t.game_solo.updateOne(
        {
          _id: id,
          userId: ctx.userId,
          status: 'playing',
          $expr: { $eq: [{ $size: '$log' }, req.from] },
        },
        {
          $push: { log: { $each: req.log } },
          $set: { elapsedMs: req.elapsedMs, progress, updatedAt: now },
        },
      );
    } else {
      res = await t.game_solo.updateOne(
        {
          _id: id,
          userId: ctx.userId,
          status: 'playing',
          $expr: { $lte: [{ $size: '$log' }, req.log.length] },
        },
        { $set: { log: req.log, elapsedMs: req.elapsedMs, progress, updatedAt: now } },
      );
    }
    if (res.matchedCount !== 1) {
      const d = await this.mySolo(ctx, id);
      if (d.status !== 'playing') throw new AppError('CONFLICT', 'This game is over');
      throw new AppError('CONFLICT', 'Progress is out of step', { logLength: d.log.length });
    }
    const logLength = (req.from ?? 0) + req.log.length;
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', {
      scope: 'me',
      sessionId: id,
      logLength,
    });
    return { ok: true, logLength };
  }

  /** Unfinished games, last played first (the Resume list). */
  async unfinished(ctx: TenantContext): Promise<UnfinishedGame[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_solo.aggregate<GameSoloDoc & { moves: number }>([
        { $match: { userId: ctx.userId, status: 'playing', 'log.0': { $exists: true } } },
        { $sort: { updatedAt: -1 } },
        { $limit: MAX_UNFINISHED_GAMES },
        { $addFields: { moves: { $size: '$log' } } },
        { $project: { log: 0 } },
      ])
      .toArray();
    const today = dayKey(new Date());
    return (
      rows
        .filter((x) => HUB_GAME_BY_ID[x.game])
        // A daily challenge can only be finished on (or the day after) its own day.
        .filter((x) => !x.daily || Math.abs(Date.parse(x.daily) - Date.parse(today)) <= DAY_MS)
        .map((x) => ({
          sessionId: x._id,
          game: x.game,
          mode: x.mode,
          difficulty: x.difficulty,
          daily: x.daily,
          progress: x.progress ?? null,
          elapsedMs: x.elapsedMs,
          moves: x.moves,
          startedAt: x.startedAt.toISOString(),
          updatedAt: x.updatedAt.toISOString(),
        }))
    );
  }

  /**
   * Restart: the old game ends as restarted (no points, out of the Resume list) and the same
   * game starts again from the beginning. Idempotent on `clientId`.
   */
  async restartSolo(ctx: TenantContext, id: string, body: unknown): Promise<SoloSession> {
    const req = parse(RestartSoloRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const again = await t.game_solo.findOne({ userId: ctx.userId, clientId: req.clientId });
    if (again) return this.soloOut(again);
    const d = await this.mySolo(ctx, id);
    if (d.daily) throw new AppError('VALIDATION_FAILED', 'A daily challenge can’t be restarted');
    if (d.status === 'playing')
      await t.game_solo.updateOne(
        { _id: id, status: 'playing' },
        {
          $set: {
            status: 'abandoned',
            endedBy: 'restart',
            summary: 'Restarted',
            log: [],
            updatedAt: new Date(),
          },
        },
      );
    if (d.status === 'playing') {
      if (d.log.length) await this.countLeft(ctx, d);
      void this.streaks.gameQuit(ctx.tenantId, ctx.userId);
    }
    return this.startSolo(ctx, {
      clientId: req.clientId,
      game: d.game,
      mode: d.mode,
      difficulty: d.difficulty,
    });
  }

  async finishSolo(ctx: TenantContext, id: string, body: unknown): Promise<SoloSession> {
    const req = parse(SoloFinishRequestSchema, body);
    const d = await this.mySolo(ctx, id);
    if (d.status !== 'playing') return this.soloOut(d);
    await this.brainPacks.prepare(ctx.tenantId, d.rules, false);
    let replay: ReturnType<typeof replaySolo>;
    try {
      replay = replaySolo(d.rules, d.seed, d.difficulty, req.log);
    } catch (e) {
      if (e instanceof GameMoveError)
        throw new AppError('VALIDATION_FAILED', `This game can’t be scored: ${e.message}`);
      throw e;
    }
    // Play time can't be longer than the time since the game started (plus a little slack).
    const lastT = req.log.reduce<number>(
      (x, a) =>
        Math.max(x, typeof (a as { t?: unknown })?.t === 'number' ? (a as { t: number }).t : 0),
      0,
    );
    if (lastT > Date.now() - d.startedAt.getTime() + 10_000)
      throw new AppError(
        'VALIDATION_FAILED',
        'This game can’t be scored: the clock doesn’t add up',
      );
    // Games without a moving computer: its score is the mark to beat.
    const race = d.mode === 'computer' && !d.rules.startsWith('vs:');
    const st = race ? againstComputer(d.rules, d.difficulty, replay.status) : replay.status;
    if (!st.done && !req.abandon) throw new AppError('CONFLICT', 'Finish the game first');
    const won = st.done && st.won;
    const draw = d.mode === 'computer' && !race && st.done && !st.won && st.score > 0;
    const mode: HubMode | 'daily' = d.daily ? 'daily' : d.mode;
    const now = new Date();
    // Points come from the game's reward rules (Console → Game rewards): difficulty, accuracy,
    // beating the clock. Quitting earns nothing. Elapsed time can't beat the server's own clock.
    const config = await this.rewards.config(now);
    const elapsedMs = Math.min(
      Math.max(req.elapsedMs, lastT),
      now.getTime() - d.startedAt.getTime() + 10_000,
    );
    const reward: GameRewardBreakdown = computeGameReward(config, {
      game: d.game,
      mode,
      difficulty: d.difficulty,
      done: st.done,
      won,
      draw,
      accuracy: gameAccuracy(replay.state),
      elapsedMs,
      defeated: 0,
      paidBefore: await this.paidBefore(ctx.tenantId, ctx.userId, d.game, d.difficulty, now),
      at: now,
    });
    const points = reward.total;
    // Every question right: a full quiz (10 questions), or a Rapid fire / Survival game with 10+.
    const quiz = replay.state as { correct?: number; wrong?: number };
    const perfect =
      (d.rules.startsWith('trivia-') || d.rules.startsWith('quiz')) &&
      st.done &&
      (quiz.correct ?? 0) >= 10 &&
      quiz.wrong === 0;
    const t = this.db.for(ctx.tenantId);
    const prefs = await this.prefs(ctx.tenantId, ctx.userId);
    if (!req.abandon || st.done)
      await this.addScore(ctx.tenantId, config, {
        userId: ctx.userId,
        game: d.game,
        mode,
        difficulty: d.difficulty,
        score: st.score,
        won,
        draw,
        points,
        team: null,
        daily: d.daily,
        with: [],
        sourceId: d._id,
        summary: st.summary,
        perfect,
        hidden: !prefs.leaderboards,
        at: now,
        reward,
        defeated: 0,
        lost: !won && !draw,
        outcome: won ? 'win' : draw ? 'draw' : 'loss',
        elapsedMs,
        accuracy: gameAccuracy(replay.state),
        reactionMs: gameReactionMs(replay.state),
        ...(isBrainGameId(d.game) ? brainScoreExtras(d.rules, replay.state, elapsedMs) : {}),
      });
    let rank: number | null = null;
    if (d.daily)
      rank =
        (await t.game_scores.countDocuments({
          daily: d.daily,
          game: d.game,
          score: { $gt: st.score },
        })) + 1;
    const result = { ...st, points, rank, reward };
    const updated = await t.game_solo.findOneAndUpdate(
      { _id: id, status: 'playing' },
      // The log isn't needed any more once the score is in.
      {
        $set: {
          status: req.abandon && !st.done ? 'abandoned' : 'finished',
          endedBy: req.abandon && !st.done ? 'quit' : null,
          result,
          summary: st.summary,
          elapsedMs: req.elapsedMs,
          updatedAt: now,
          log: [],
        },
      },
      { returnDocument: 'after' },
    );
    // Quitting before the end breaks the run of games finished in a row (Streaks).
    if (req.abandon && !st.done) {
      // `updated` is null when another device closed it first, so a game is counted once.
      if (updated && req.log.length) await this.countLeft(ctx, d);
      void this.streaks.gameQuit(ctx.tenantId, ctx.userId);
    }
    await this.checkAchievements(ctx.tenantId, ctx.userId);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'me' });
    return this.soloOut(updated ?? d);
  }

  /** A started game given up: shown in My stats, never part of a percentage. */
  private async countLeft(ctx: TenantContext, d: GameSoloDoc) {
    if (sectionOfGame(d.game) === 'brain')
      await this.playerRanks.brainLeft(ctx.tenantId, ctx.userId, d.game, d.difficulty);
    await this.db.for(ctx.tenantId).game_prefs.updateOne(
      { userId: ctx.userId },
      {
        $inc: { [`leftEarly.${d.mode}.${d.game}`]: 1 } as never,
        $setOnInsert: { prefs: GamePrefsSchema.parse({}), updatedAt: new Date() },
      },
      { upsert: true },
    );
  }

  // ---------------------------------------------------------------- scores and badges

  private async addScore(
    tenantId: string,
    config: Pick<GameRewardConfig, 'dailyCap' | 'weeklyCap'>,
    row: Omit<GameScoreDoc, '_id' | 'tenantId'>,
  ) {
    // Ended at once, skipped through or left: kept in the history, counts for nothing else.
    row.real ??= reallyPlayed({
      outcome: row.outcome ?? 'loss',
      mode: row.mode,
      score: row.score,
      elapsedMs: row.elapsedMs ?? 0,
    });
    Object.assign(row, await runsAfter(this.db, tenantId, row));
    try {
      await this.db.for(tenantId).game_scores.insertOne(row);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return; // already recorded
      throw e;
    }
    this.onScore?.(tenantId, row.game);
    // Games, brain and win streaks (docs/streaks.md). Never throws.
    if (row.real !== false)
      void this.streaks
        .trackGame(tenantId, {
          ...row,
          gameCap: { day: config.dailyCap, week: config.weeklyCap },
        })
        .catch(() => undefined);
    if (sectionOfGame(row.game) === 'brain')
      await this.playerRanks.brainPlayed(tenantId, row.userId);
    // Company leaderboards refresh live; the player hears what the game earned (quietly).
    this.ranks.changed(tenantId);
    void this.prefs(tenantId, row.userId)
      .then((p) => this.ranks.pointsEarned(tenantId, row, p))
      .catch(() => undefined);
  }

  /**
   * The same players already had their paid matches of the last 24 hours: this one is for fun and
   * for the rating. Playing on is never blocked. Only matches among people count here.
   */
  private async paidOut(
    tenantId: string,
    doc: GameRoomDoc,
    accounts: string[],
    now: Date,
    most: number,
  ): Promise<boolean> {
    if (accounts.length < 2) return false;
    const rows = await this.db
      .for(tenantId)
      .game_rooms.find(
        {
          _id: { $ne: doc._id },
          memberIds: accounts[0]!,
          activityAt: { $gte: new Date(now.getTime() - 2 * DAY_MS).toISOString() },
          status: 'finished',
          endedDate: { $gte: new Date(now.getTime() - DAY_MS) },
          seats: { $all: accounts },
        },
        {
          projection: { kind: 1, moves: 1, startedAt: 1, endedAt: 1, result: 1 },
          limit: 50,
        },
      )
      .toArray();
    const paid = rows.filter((r) => !r.result?.unfinished && !leftTooEarly(r));
    return paid.length >= most;
  }

  /** Paid results of this person on this level of this game in the last 24 hours. */
  private paidBefore(
    tenantId: string,
    userId: string,
    game: string,
    difficulty: GameScoreDoc['difficulty'],
    now: Date,
  ): Promise<number> {
    return this.db.for(tenantId).game_scores.countDocuments({
      userId,
      game,
      difficulty,
      points: { $gt: 0 },
      at: { $gte: new Date(now.getTime() - DAY_MS) },
    });
  }

  private async recordRoom(tenantId: string, doc: GameRoomDoc) {
    const r = doc.result;
    if (!r) return;
    const title = hubGameTitle(doc.game);
    const t = this.db.for(tenantId);
    const hidden = new Set(
      (
        await t.game_prefs
          .find(
            { userId: { $in: doc.seats }, 'prefs.leaderboards': false },
            { projection: { userId: 1 } },
          )
          .toArray()
      ).map((p) => p.userId),
    );
    const names = await this.roomNames(tenantId, doc, doc.seats);
    const strangers = new Map(doc.seats.map((u) => [u, this.mask.strangers(doc, u)]));
    // Only accounts have statistics. Beating computers or guests (anyone can open a guest link)
    // counts as a game against the computer, so it can't be used to collect points.
    const accounts = doc.seats.filter((u) =>
      doc.members.some((m) => m.userId === u && isAccount(m)),
    );
    const alone = accounts.length === 1 && doc.seats.length > 1;
    const robots = doc.members.some((m) => m.kind === 'computer' && doc.seats.includes(m.userId));
    const level = robots ? computerLevel(doc) : 'beginner';
    const scored = alone
      ? { mode: 'computer' as const, difficulty: level }
      : { mode: doc.mode, difficulty: null };
    const now = new Date();
    const config = await this.rewards.config(now);
    const elapsedMs = doc.startedAt ? now.getTime() - Date.parse(doc.startedAt) : 0;
    // Points only for a match that really began, and a few a day among the same players.
    const early = leftTooEarly(doc);
    const paidOut =
      !early && (await this.paidOut(tenantId, doc, accounts, now, config.groupMatches));
    const outcomes = new Map(
      doc.seats.map((u) => [
        u,
        roomOutcomeFor(r, u, doc.members.find((m) => m.userId === u)?.status),
      ]),
    );
    for (const u of accounts) {
      const outcome = outcomes.get(u)!;
      const won = outcome === 'win';
      const draw = outcome === 'draw';
      // Players beaten: everyone who lost to you.
      const defeated = won ? accounts.filter((x) => outcomes.get(x) === 'loss').length : 0;
      const quit =
        r.leftBy === u || doc.members.some((m) => m.userId === u && m.status !== 'joined');
      const reward = early
        ? noGameReward(NOT_BEGUN, scored.difficulty)
        : paidOut && !quit
          ? noGameReward(paidOutText(config.groupMatches), scored.difficulty)
          : quit
            ? computeGameReward(config, {
                game: doc.game,
                ...scored,
                done: false,
                won: false,
                draw: false,
                accuracy: null,
                elapsedMs,
                defeated: 0,
                at: now,
              })
            : computeGameReward(config, {
                game: doc.game,
                ...scored,
                done: true,
                won,
                draw,
                accuracy: null,
                elapsedMs,
                defeated,
                paidBefore: await this.paidBefore(tenantId, u, doc.game, scored.difficulty, now),
                at: now,
              });
      const team =
        doc.mode === 'teams'
          ? (doc.teamNames[doc.members.find((m) => m.userId === u)?.team ?? 0] ?? null)
          : null;
      await this.addScore(tenantId, config, {
        userId: u,
        game: doc.game,
        ...scored,
        score: r.scores?.[u] ?? (won ? 1 : 0),
        won,
        draw,
        points: reward.total,
        team,
        daily: null,
        with: accounts
          .filter((x) => x !== u)
          .map((x) => (strangers.get(u)?.includes(x) ? this.mask.id(u, x) : x)),
        ...(strangers.get(u)?.length
          ? {
              withNames: Object.fromEntries(
                strangers
                  .get(u)!
                  .map((x) => [this.mask.id(u, x), doc.match?.players[x]?.name ?? 'Player']),
              ),
            }
          : {}),
        sourceId: doc._id,
        summary: r.reason,
        perfect: false,
        hidden: hidden.has(u),
        at: now,
        reward,
        defeated,
        lost: outcome === 'loss',
        outcome,
        elapsedMs,
        // Given up, or over before it began: nobody's streak, mission or badge.
        ...(quit || early ? { real: false } : {}),
      });
      if (quit) void this.streaks.gameQuit(tenantId, u);
    }
    // Competitive rooms: win/loss points, once (docs/game-competition.md). Never blocks the result.
    const settled = doc.competition
      ? await this.competition.settleRoom(tenantId, doc).catch((e) => {
          this.log.warn(`settling ${doc._id} failed (the sweep retries): ${String(e)}`);
          return null;
        })
      : null;
    const winnerNames = r.winners.map((u) => names.get(u) ?? 'Someone');
    for (const u of accounts) {
      // The result is on the screen of a match; nothing goes to the bell.
      if (doc.match && doc.match.source !== 'invite') {
        await this.checkAchievements(tenantId, u);
        continue;
      }
      const won = outcomes.get(u) === 'win';
      const line =
        doc.mode === 'teams' && r.winningTeams.length
          ? `${r.winningTeams.map((k) => doc.teamNames[k]).join(' & ')} won ${title}`
          : won
            ? `You won ${title}! (${r.reason})`
            : outcomes.get(u) === 'draw' || !r.winners.length
              ? `${title} ended in a draw (${r.reason})`
              : `${winnerNames.join(' & ')} won ${title} (${r.reason})`;
      await this.notifications.notifyGame(tenantId, [u], {
        kind: 'game_result',
        roomId: doc._id,
        actorId:
          doc.lastMove && doc.lastMove.by !== u && accounts.includes(doc.lastMove.by)
            ? doc.lastMove.by
            : (accounts.find((x) => x !== u) ?? doc.hostId),
        title: won ? `🏆 You won ${title}` : `🎮 ${title} is over`,
        preview: CompetitionService.resultText(settled?.get(u), title) ?? line,
        push: false,
        done: 'Finished',
      });
      await this.checkAchievements(tenantId, u);
    }
    this.realtime.toUsers(tenantId, accounts, 'games:changed', { scope: 'me' });
  }

  /** What the achievements count, from checked results only. */
  private async facts(
    tenantId: string,
    userId: string,
    want: ReadonlySet<keyof AchievementFacts>,
  ): Promise<AchievementFacts> {
    const t = this.db.for(tenantId);
    const real = { $ne: ['$real', false] };
    const many = { $in: ['$mode', ['two', 'group', 'teams']] };
    const hardComputer = {
      $and: [{ $eq: ['$mode', 'computer'] }, { $in: ['$difficulty', HARD_LEVELS] }],
    };
    const [agg] = await t.game_scores
      .aggregate<{
        played: number;
        wins: number;
        hardComputerWins: number;
        multiPlayed: number;
        teamWins: number;
        strategyWins: number;
        perfect: number;
        puzzleWins: number;
        gamesWins: number;
        brainWins: number;
        mathWins: number;
        dailyDone: number;
        games: string[];
        opponents: string[][];
        days: (string | null)[];
      }>([
        { $match: { userId } },
        {
          $group: {
            _id: null,
            // Games left early don't count towards badges.
            played: countIf({ $and: [{ $ne: [OUTCOME_EXPR, 'left'] }, real] }),
            wins: countIf('$won'),
            hardComputerWins: countIf({ $and: ['$won', hardComputer] }),
            multiPlayed: countIf({ $and: [many, real] }),
            teamWins: countIf({ $and: ['$won', { $eq: ['$mode', 'teams'] }] }),
            strategyWins: countIf({
              $and: ['$won', { $in: ['$game', STRATEGY] }, { $or: [many, hardComputer] }],
            }),
            perfect: countIf('$perfect'),
            puzzleWins: countIf({ $and: ['$won', { $in: ['$game', [...PUZZLES]] }] }),
            gamesWins: countIf({ $and: ['$won', { $not: [IN_BRAIN] }] }),
            brainWins: countIf({ $and: ['$won', IN_BRAIN] }),
            mathWins: countIf({ $and: ['$won', { $in: ['$game', gamesOfArena('math')] }] }),
            dailyDone: countIf({ $ne: ['$daily', null] }),
            games: { $addToSet: '$game' },
            opponents: { $push: '$with' },
            days: { $addToSet: '$daily' },
          },
        },
      ])
      .toArray();
    if (!agg) return NO_FACTS;
    const [run, fast, cups, ranks, weekTop] = await Promise.all([
      want.has('winRun')
        ? t.game_scores
            .find(
              { userId, mode: { $in: ['two', 'group', 'teams'] } },
              { projection: { won: 1, draw: 1 }, sort: { at: -1 }, limit: 200 },
            )
            .toArray()
        : [],
      want.has('fastWins')
        ? t.game_scores
            .find(
              { userId, won: true, difficulty: { $in: HARD_LEVELS } },
              {
                projection: { game: 1, difficulty: 1, elapsedMs: 1 },
                sort: { at: -1 },
                limit: 500,
              },
            )
            .toArray()
        : [],
      want.has('cups')
        ? t.game_tournaments.countDocuments({
            status: 'finished',
            podium: { $elemMatch: { userId, place: 1 } },
          } as never)
        : 0,
      t.player_ranks.find({ userId }, { projection: { system: 1, best: 1 } }).toArray(),
      want.has('weekTop') ? this.toppedLastWeek(tenantId, userId) : false,
    ]);
    let best = 0;
    let now = 0;
    for (const r of run) {
      if (r.draw) continue;
      now = r.won ? now + 1 : 0;
      best = Math.max(best, now);
    }
    const rankOf = (s: RankSystem) => ranks.find((r) => r.system === s)?.best ?? 1;
    return {
      played: agg.played,
      wins: agg.wins,
      hardComputerWins: agg.hardComputerWins,
      multiPlayed: agg.multiPlayed,
      teamWins: agg.teamWins,
      opponents: new Set(agg.opponents.flat()).size,
      games: agg.games.length,
      dailyDone: agg.dailyDone,
      dailyRun: streakOf(agg.days.filter((x): x is string => !!x)).best,
      perfectQuiz: agg.perfect,
      puzzleWins: agg.puzzleWins,
      gamesWins: agg.gamesWins,
      gamesTried: agg.games.filter((g) => sectionOfGame(g) === 'games').length,
      brainWins: agg.brainWins,
      brainTried: agg.games.filter((g) => sectionOfGame(g) === 'brain').length,
      mathWins: agg.mathWins,
      weekTop: weekTop ? 1 : 0,
      winRun: best,
      fastWins: fast.filter((r) => {
        const usual = usualClock(r.game)?.[rewardDifficulty(r.difficulty)];
        return !!usual && !!r.elapsedMs && r.elapsedMs <= usual * 500;
      }).length,
      strategyWins: agg.strategyWins,
      cups,
      gamesRank: rankOf('games'),
      brainRank: rankOf('brain'),
    };
  }

  /** First (or tied first) on last week's finished points board, with somebody to beat. */
  private async toppedLastWeek(tenantId: string, userId: string): Promise<boolean> {
    const end = startOfWeek(new Date());
    const top = await this.db
      .for(tenantId)
      .game_scores.aggregate<{ _id: string; points: number }>([
        {
          $match: {
            at: { $gte: new Date(end.getTime() - 7 * 86_400_000), $lt: end },
            hidden: { $ne: true },
          },
        },
        { $group: { _id: '$userId', points: { $sum: '$points' } } },
        { $match: { points: { $gt: 0 } } },
        { $sort: { points: -1 } },
        { $limit: 20 },
      ])
      .toArray();
    return top.length > 1 && top.some((r) => r._id === userId && r.points === top[0]!.points);
  }

  private async checkAchievements(tenantId: string, userId: string) {
    const t = this.db.for(tenantId);
    const have = new Set(
      (
        await t.game_achievements.find({ userId }, { projection: { achievementId: 1 } }).toArray()
      ).map((a) => a.achievementId),
    );
    const pending = this.playerRanks.achievements().filter((a) => !have.has(a.id));
    if (!pending.length) return;
    const f = await this.facts(tenantId, userId, new Set(pending.map((a) => a.fact)));
    for (const a of pending.filter((x) => f[x.fact] >= x.target)) {
      try {
        const row = await t.game_achievements.insertOne({
          userId,
          achievementId: a.id,
          at: new Date(),
        });
        await this.playerRanks.achieved(tenantId, userId, a.id);
        await this.notifications.notifyGame(tenantId, [userId], {
          kind: 'game_achievement',
          roomId: `ach-${row._id}`,
          actorId: 'sampconnect',
          actorName: 'Games',
          title: `${a.emoji} Achievement: ${a.title}`,
          preview: `${a.description}${a.coins ? ` +${a.coins} SC` : ''}`,
          push: false,
        });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000) continue;
        throw e;
      }
    }
  }

  async me(ctx: TenantContext): Promise<MyGames> {
    const t = this.db.for(ctx.tenantId);
    const weekStart = startOfWeek(new Date());
    const [stats, week, earned, history, saved, prefs, days] = await Promise.all([
      playerStats(this.db, ctx.tenantId, ctx.userId),
      this.weekBoard(ctx, weekStart),
      t.game_achievements.find({ userId: ctx.userId }).toArray(),
      t.game_scores.find({ userId: ctx.userId }, { sort: { at: -1 }, limit: 40 }).toArray(),
      this.unfinished(ctx),
      this.prefs(ctx.tenantId, ctx.userId),
      t.game_scores.distinct('daily', { userId: ctx.userId, daily: { $ne: null } }),
    ]);
    const { record, perGame } = stats;
    const achievements = this.playerRanks.achievements(true);
    const facts = await this.facts(
      ctx.tenantId,
      ctx.userId,
      new Set(achievements.map((a) => a.fact)),
    );
    const mine = week.find((r) => r.me);
    const streaks = streakOf((days as (string | null)[]).filter((x): x is string => !!x));
    const today = dayKey(new Date());
    const earnedMap = new Map(earned.map((e) => [e.achievementId, e.at.toISOString()]));
    return {
      stats: {
        ...stats,
        played: record.completed,
        wins: record.wins,
        draws: record.draws,
        pointsThisWeek: mine?.points ?? 0,
        rankThisWeek: mine?.rank ?? null,
        streak: streaks.current,
        bestStreak: streaks.best,
        dailyToday: history.filter((h) => h.daily === today).map((h) => h.game),
        favourite: perGame[0]?.game ?? null,
      },
      achievements: achievements
        .filter((a) => earnedMap.has(a.id) || this.playerRanks.isOn(a.id))
        .map(({ fact, ...a }) => ({
          ...a,
          earnedAt: earnedMap.get(a.id) ?? null,
          have: Math.min(a.target, facts[fact]),
        })),
      history: history.map((h) => ({
        id: h._id,
        game: h.game,
        mode: h.mode,
        won: h.won,
        draw: h.draw,
        outcome: outcomeOf(h),
        difficulty: h.difficulty,
        score: h.score,
        points: h.points,
        summary: h.summary,
        with: h.with,
        ...(h.withNames ? { withNames: h.withNames } : {}),
        at: h.at.toISOString(),
      })),
      saved,
      prefs,
    };
  }

  private async hiddenPlayers(tenantId: string): Promise<string[]> {
    return (
      await this.db
        .for(tenantId)
        .game_prefs.find({ 'prefs.leaderboards': false }, { projection: { userId: 1 } })
        .toArray()
    ).map((p) => p.userId);
  }

  private async weekBoard(ctx: TenantContext, since: Date): Promise<LeaderboardRow[]> {
    return this.board(ctx, { at: { $gte: since } }, 'points', 50);
  }

  private async board(
    ctx: TenantContext,
    match: Record<string, unknown>,
    sortBy: 'points' | 'best',
    limit: number,
    by: '$userId' | '$team' = '$userId',
  ): Promise<LeaderboardRow[]> {
    const t = this.db.for(ctx.tenantId);
    const hidden = await this.hiddenPlayers(ctx.tenantId);
    const rows = await t.game_scores
      .aggregate<{ _id: string; points: number; wins: number; played: number; best: number }>([
        {
          $match: {
            ...match,
            hidden: { $ne: true },
            ...(hidden.length ? { userId: { $nin: hidden } } : {}),
            ...(by === '$team' ? { team: { $ne: null } } : {}),
          },
        },
        {
          $group: {
            _id: by,
            points: { $sum: '$points' },
            wins: { $sum: { $cond: ['$won', 1, 0] } },
            played: { $sum: 1 },
            best: { $max: '$score' },
          },
        },
        { $sort: sortBy === 'best' ? { best: -1, points: -1 } : { points: -1, wins: -1 } },
        { $limit: limit },
      ])
      .toArray();
    let rank = 0;
    let prev: number | null = null;
    // On the Network the board comes with the names people play under (match-people.ts).
    const names =
      by === '$userId' && (await this.network.isNetwork(ctx.tenantId))
        ? await this.playerNames(
            ctx.tenantId,
            rows.map((r) => r._id),
          )
        : null;
    return rows.map((r, i) => {
      const key = sortBy === 'best' ? r.best : r.points;
      if (key !== prev) rank = i + 1;
      prev = key;
      return {
        rank,
        id: r._id,
        ...(names?.has(r._id) ? { name: names.get(r._id)! } : {}),
        points: r.points,
        wins: r.wins,
        played: r.played,
        best: r.best ?? null,
        me: by === '$userId' && r._id === ctx.userId,
      };
    });
  }

  async leaderboard(
    ctx: TenantContext,
    query: unknown,
  ): Promise<{ rows: LeaderboardRow[]; enabled: boolean }> {
    const q = parse(LeaderboardQuerySchema, query);
    const settings = await this.settings(ctx.tenantId);
    if (!settings.leaderboards) return { rows: [], enabled: false };
    if (q.day && q.game)
      return {
        rows: await this.board(ctx, { daily: q.day, game: q.game }, 'best', 100),
        enabled: true,
      };
    const since =
      q.period === 'week'
        ? startOfWeek(new Date())
        : q.period === 'month'
          ? startOfMonth(new Date())
          : new Date(0);
    const match: Record<string, unknown> = {
      at: { $gte: since },
      ...(q.game ? { game: q.game } : {}),
    };
    const solo = q.game ? HUB_GAME_BY_ID[q.game]?.modes.every((m) => m === 'solo') : false;
    const rows = await this.board(
      ctx,
      match,
      solo ? 'best' : 'points',
      100,
      q.scope === 'teams' ? '$team' : '$userId',
    );
    return { rows, enabled: true };
  }

  async hub(ctx: TenantContext, dayParam?: string): Promise<GamesHub> {
    const settings = await this.settingsFor(ctx);
    const games = enabledHubGames(settings);
    const day =
      dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam)
        ? this.acceptDayLoose(dayParam)
        : dayKey(new Date());
    const t = this.db.for(ctx.tenantId);
    const dailyGames = settings.dailyChallenges ? games.filter((g) => g.daily) : [];
    const weekStart = startOfWeek(new Date());
    const [rooms, mine, todays, counts, week, totals, days, active] = await Promise.all([
      this.listRooms(ctx),
      t.game_solo
        .find({ userId: ctx.userId, daily: day }, { projection: { game: 1, result: 1, status: 1 } })
        .toArray(),
      t.game_scores
        .find({ userId: ctx.userId, daily: day }, { projection: { game: 1, score: 1 } })
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string; n: number }>([
          { $match: { daily: day } },
          { $group: { _id: '$game', n: { $sum: 1 } } },
        ])
        .toArray(),
      settings.leaderboards
        ? this.weekBoard(ctx, weekStart)
        : Promise.resolve([] as LeaderboardRow[]),
      t.game_scores
        .aggregate<{ points: number; wins: number; played: number }>([
          { $match: { userId: ctx.userId } },
          {
            $group: {
              _id: null,
              points: { $sum: '$points' },
              wins: { $sum: { $cond: ['$won', 1, 0] } },
              played: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      t.game_scores.distinct('daily', { userId: ctx.userId, daily: { $ne: null } }),
      t.game_scores.distinct('userId', { at: { $gte: weekStart } }),
    ]);
    const daily = await Promise.all(
      dailyGames.map(async (g) => {
        const sc = todays.find((x) => x.game === g.id);
        const rank = sc
          ? (await t.game_scores.countDocuments({
              daily: day,
              game: g.id,
              score: { $gt: sc.score },
            })) + 1
          : null;
        return {
          game: g.id,
          done: !!mine.find((x) => x.game === g.id && x.status !== 'playing'),
          score: sc?.score ?? null,
          rank,
          players: counts.find((c) => c._id === g.id)?.n ?? 0,
        };
      }),
    );
    const me = week.find((r) => r.me);
    const total = totals[0] ?? { points: 0, wins: 0, played: 0 };
    const streak = streakOf(
      (days as (string | null)[]).filter((x): x is string => !!x),
      day,
    ).current;
    return {
      settings,
      games,
      daily: { day, games: daily, streak },
      rooms: rooms.rooms,
      openRooms: settings.publicRooms ? rooms.open : [],
      me: {
        points: total.points,
        pointsThisWeek: me?.points ?? 0,
        rankThisWeek: me?.rank ?? null,
        wins: total.wins,
        played: total.played,
        streak,
      },
      top: week.slice(0, 5),
      activePlayers: active.length,
      discover: await this.discover(ctx),
    };
  }

  private acceptDayLoose(day: string): string {
    try {
      return this.acceptDay(day);
    } catch {
      return dayKey(new Date());
    }
  }

  // ---------------------------------------------------------------- admin

  async activity(ctx: TenantContext): Promise<GamesActivity> {
    this.assertAdmin(ctx);
    const t = this.db.for(ctx.tenantId);
    const since = new Date(Date.now() - 14 * DAY_MS);
    // Aggregate counts only: no one's individual games are listed here.
    const [days, perGame, open, active, reports] = await Promise.all([
      t.game_scores
        .aggregate<{ _id: string; games: number; players: string[] }>([
          { $match: { at: { $gte: since } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } },
              games: { $sum: 1 },
              players: { $addToSet: '$userId' },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string; plays: number; players: string[] }>([
          { $match: { at: { $gte: since } } },
          { $group: { _id: '$game', plays: { $sum: 1 }, players: { $addToSet: '$userId' } } },
          { $sort: { plays: -1 } },
        ])
        .toArray(),
      t.game_rooms.countDocuments({ status: 'lobby' }),
      t.game_rooms.countDocuments({ status: 'active' }),
      t.game_reports.find({}, { sort: { createdAt: -1 }, limit: 50 }).toArray(),
    ]);
    return {
      days: days.map((d) => ({ day: d._id, games: d.games, players: d.players.length })),
      perGame: perGame.map((g) => ({ game: g._id, plays: g.plays, players: g.players.length })),
      rooms: { open, active },
      reports: reports.map((r) => ({
        id: r._id,
        roomId: r.roomId,
        game: r.game,
        reason: r.reason,
        details: r.details,
        reporterId: r.reporterId,
        userId: r.userId,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async handleReport(ctx: TenantContext, reportId: string, body: unknown): Promise<{ ok: true }> {
    this.assertAdmin(ctx);
    const action = (body as { action?: unknown })?.action;
    if (action !== 'dismiss' && action !== 'close-room' && action !== 'remove-message')
      throw new AppError('VALIDATION_FAILED', 'Pick dismiss, close-room or remove-message');
    const t = this.db.for(ctx.tenantId);
    const r = await t.game_reports.findOne({ _id: reportId });
    if (!r) throw notFound('Report');
    // Game chat reports (`chat:<conversation>:<message>`): remove the message for everyone.
    if (action === 'remove-message') {
      const [kind, , messageId] = r.roomId.split(':');
      if (kind !== 'chat' || !messageId)
        throw new AppError('VALIDATION_FAILED', 'This report isn’t about a chat message');
      await this.lifecycle.removeReported(ctx, messageId);
    }
    if (action === 'close-room') {
      const room = await t.game_rooms.findOne({ _id: r.roomId });
      if (room && (room.status === 'lobby' || room.status === 'active')) {
        const at = new Date();
        const doc = await t.game_rooms.findOneAndUpdate(
          { _id: room._id },
          {
            $set: {
              status: 'cancelled',
              endedAt: at.toISOString(),
              endedDate: at,
              deadlineAt: null,
              open: false,
            },
            $inc: { version: 1 },
          },
          { returnDocument: 'after' },
        );
        if (doc) {
          this.broadcast(ctx.tenantId, doc);
          await this.notifications.markGameDone(ctx.tenantId, doc._id, null, 'Closed by an admin');
        }
      }
    }
    await t.game_reports.updateOne(
      { _id: reportId },
      { $set: { status: action === 'dismiss' ? 'dismissed' : 'closed', handledBy: ctx.userId } },
    );
    return { ok: true };
  }

  // ---------------------------------------------------------------- sweep

  /** Moves on timed games nobody ticked and closes expired lobbies (one replica at a time). */
  async sweep(now = Date.now()): Promise<number> {
    const got = await this.redis.set('games:sweep', '1', 'PX', SWEEP_MS - 500, 'NX');
    if (got !== 'OK' && this.cfg.NODE_ENV !== 'test') return 0;
    const due = await this.db.gameRoomsDue
      .find(
        { status: { $in: ['lobby', 'active'] }, deadlineAt: { $lte: now } },
        { projection: { _id: 1, tenantId: 1, hostId: 1 }, limit: 200 },
      )
      .toArray();
    for (const r of due)
      await this.apply(r.tenantId, r._id, r.hostId, { action: 'tick' }, true).catch(() => null);
    // Competitive results a crash left half-settled.
    const stuck = await this.db.gameMatchesDue
      .distinct('tenantId', { state: 'settling', at: { $lt: new Date(now - 60_000) } })
      .catch(() => [] as string[]);
    if (stuck.length) await this.competition.sweep(stuck as string[]).catch(() => 0);
    // Team battles: expire unanswered challenges, settle finished ones.
    await this.teams.sweep(new Date(now)).catch(() => 0);
    // Tournaments (start, rounds, prizes) and season prizes.
    await this.tournaments.sweep(new Date(now)).catch(() => 0);
    return due.length;
  }
}

export { startOfWeek, startOfMonth, streakOf };

/** A stable UUID from a string (idempotent rematches). */
function deterministicUuid(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const hex: string[] = [];
  for (let k = 0; k < 4; k++) {
    for (const ch of `${k}:${s}`) {
      h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619);
      h2 = Math.imul(h2 + ch.charCodeAt(0), 2246822519);
    }
    hex.push(((h1 ^ h2) >>> 0).toString(16).padStart(8, '0'));
  }
  const x = hex.join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`;
}
export const _newId = newId;

/**
 * Extra numbers kept on a Brain Arena score row (docs/brain-arena.md): the way it was played
 * (variant), the game's named stats (WPM, accuracy, average answer time…), right/wrong counts
 * and the verified play time. Read by the arena's history, boards and personal bests.
 */
function brainScoreExtras(
  rulesId: string,
  state: unknown,
  elapsedMs: number,
): Pick<GameScoreDoc, 'variant' | 'stats' | 'right' | 'wrong' | 'elapsedMs'> {
  const st = state as { right?: unknown; wrong?: unknown } | null;
  let stats: Record<string, number> = {};
  try {
    stats = brainRules(rulesId)?.stats?.(state) ?? {};
  } catch {
    stats = {};
  }
  return {
    variant: brainVariantOf(rulesId),
    stats,
    right: typeof st?.right === 'number' ? st.right : null,
    wrong: typeof st?.wrong === 'number' ? st.wrong : null,
    elapsedMs,
  };
}
