import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError, type Filter } from 'mongodb';
import {
  AnswerOfferRequestSchema,
  BATTLE_GONE_MS,
  BRAIN_GAMES,
  CONNECT_MS,
  DEFAULT_RATING,
  skillTierFor,
  FindOpponentRequestSchema,
  HUB_GAMES,
  JoinRoomRequestSchema,
  MATCH_CHAT_KEEP,
  MATCH_GONE_MS,
  MATCH_REACTIONS,
  MatchChatRequestSchema,
  MatchPersonRequestSchema,
  MatchVoteRequestSchema,
  OFFER_MS,
  PASS_MS,
  RACE_KINDS,
  OpenRoomRequestSchema,
  REPEAT_AFTER_MS,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  RoomReportRequestSchema,
  SEEK_GONE_MS,
  SEEK_HIDDEN_MS,
  WIDEN_MS,
  cleanRoomCode,
  anyGameById,
  hubGameTitle,
  isAccount,
  matchTextProblem,
  matchableGame,
  RATED_PER_DAY,
  ratingWindow,
  roomGame,
  gameOpenIn,
  sectionOfGame,
  teamGame,
  type ArenaTopRow,
  type GamingArena,
  type HubGame,
  type MatchFinder,
  type MyMatches,
  type PlayFriend,
  type RoomMatch,
  type RoomView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { GameOfferDoc, GameRoomDoc, GameSeekerDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { ModerationService } from '../network/moderation.service.js';
import { NetworkService } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SafetyProtectionService } from '../safety/safety-protection.service.js';
import { SafetyService } from '../safety/safety.service.js';
import { CompetitionService } from './competition.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { MatchPeople, recordOf } from './match-people.js';
import { PlayerRanksService } from './player-ranks.service.js';

const SWEEP_MS = 5_000;
/** On a games screen in the last minute and a half: counted as online in games. */
const HERE_S = 90;
/** A room nobody joined closes after this. */
const LOBBY_MS = 30 * 60_000;
/** An open room is on the list while its host looked at it this recently. */
const HOST_HERE_MS = 45_000;
/** A search nobody answered for this long is told to people who play the game. */
const TELL_AFTER_MS = 20_000;
/** People in Games hear about somebody who waits this often at most, everybody else in the app less. */
const ASK_HERE_S = 60;
const ASK_APP_S = 30 * 60;
const DAY_MS = 86_400_000;
/** Matches of the same two people that count for their rating, per day. */
const MATCHABLE = [...HUB_GAMES, ...BRAIN_GAMES].filter((g) => matchableGame(g as HubGame));
const MATCHABLE_IDS = new Set(MATCHABLE.map((g) => g.id));
/** What "any game" means for two people who never played: short and known by everybody. */
const FIRST_GAMES = ['tictactoe', 'fourinrow', 'brain-quickcalc', 'dots'].filter((g) =>
  MATCHABLE_IDS.has(g),
);

/** From this many equally good opponents on, one of them is taken at random. */
const CROWD = 4;
/** Changes in the lobby are gathered this long, then told to the people who look at it. */
const LOBBY_NEWS_MS = 1_500;
/** Somebody who left the app this long ago does not find their match again. */
const RESUME_MS = 10 * 60_000;
type Choice = { gap: number; again: boolean; wanted: boolean; wide: boolean };
const sameChoice = (a: Choice, b: Choice) =>
  a.wanted === b.wanted &&
  a.wide === b.wide &&
  a.again === b.again &&
  Math.floor(a.gap / 50) === Math.floor(b.gap / 50);

const uuidOf = (s: string) => {
  const x = createHash('sha256').update(s).digest('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`;
};
const dayOf = (d = new Date()) => d.toISOString().slice(0, 10);

/**
 * Find an Opponent (docs/multiplayer.md): one engine for Games and Brain Arena. Everybody who is
 * looking has one small record; whoever comes next, or says "still here", looks through the
 * waiting ones for the closest rating. Two records are taken with conditional writes, always in
 * the same order, so nobody is ever in two matches, on any number of servers. Nothing is kept in
 * memory.
 */
@Injectable()
export class GameMatchService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('GameMatch');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly people: MatchPeople,
    private readonly online: MatchOnline,
    private readonly competition: CompetitionService,
    private readonly network: NetworkService,
    private readonly moderation: ModerationService,
    private readonly protection: SafetyProtectionService,
    private readonly safety: SafetyService,
    private readonly presence: PresenceService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly ranks: PlayerRanksService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.games.onMatch = (tenantId, doc, what) =>
      what === 'lobby'
        ? this.lobbyChanged(tenantId)
        : what === 'started'
          ? this.started(tenantId, doc)
          : this.finished(tenantId, doc);
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('games-match.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- looking for an opponent

  /** One click: looks for somebody now, or puts you on the list. */
  async find(ctx: TenantContext, body: unknown): Promise<MatchFinder> {
    const req = parse(FindOpponentRequestSchema, body ?? {});
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const sections = await this.people.assertMayMeet(ctx, req.game ?? undefined);
    if (req.game) {
      await this.games.assertGame(ctx, req.game);
      if (!MATCHABLE_IDS.has(req.game))
        throw new AppError(
          'VALIDATION_FAILED',
          `${hubGameTitle(req.game)} is played with people you know, or with a room code`,
        );
      await this.games.assertLiveRoom(anyGameById(req.game));
    } else if (req.section && !sections.includes(req.section))
      throw forbidden('This section is switched off');
    const home = req.game ? sectionOfGame(req.game) : (req.section ?? null);
    const cur = await t.game_seekers.findOne({ userId: ctx.userId });
    // A match that is on the table is answered first.
    if (cur?.state === 'offered') {
      const now = await this.state(ctx);
      if (now.status === 'offered' || now.status === 'matched') return now;
      await t.game_seekers.deleteMany({ userId: ctx.userId, offerId: cur.offerId });
    }
    const [skip, recent, ratings, lately] = await Promise.all([
      this.people.blocked(ctx.tenantId, ctx.userId),
      this.recentOpponents(ctx),
      t.game_ratings.find({ userId: ctx.userId }, { projection: { game: 1, rating: 1 } }).toArray(),
      this.lately(ctx),
    ]);
    const now = new Date();
    const same =
      cur &&
      cur.state === 'waiting' &&
      cur.game === req.game &&
      !!cur.roulette === (!req.game && !!req.roulette) &&
      (await this.fresh(ctx.tenantId, [cur])).length > 0;
    const seeker: Omit<GameSeekerDoc, '_id' | 'tenantId'> = {
      userId: ctx.userId,
      game: req.game,
      difficulty: req.difficulty ?? null,
      sections,
      home,
      passed: (cur?.passed ?? []).filter((p) => p.until > new Date()),
      ratings: Object.fromEntries(ratings.map((r) => [r.game, r.rating])),
      lately,
      state: 'waiting',
      claimedAt: null,
      offerId: null,
      roomId: null,
      note: null,
      skip,
      recent,
      since: same ? cur.since : now,
      beatAt: now,
      told: same ? cur.told : 0,
      roulette: !req.game && !!req.roulette,
    };
    await this.leaveLobbies(ctx.tenantId, ctx.userId);
    // Never over an offer that was made in this moment.
    const put = await t.game_seekers
      .updateOne(
        { userId: ctx.userId, state: { $in: ['waiting', 'matched'] } },
        { $set: seeker as never },
        { upsert: cur?.state !== 'claimed' },
      )
      .catch((e) => {
        if (e instanceof MongoServerError && e.code === 11000) return null;
        throw e;
      });
    if (!put?.matchedCount && !put?.upsertedCount) return this.state(ctx);
    void this.here(ctx).catch(() => undefined);
    if (req.game)
      void this.redis
        .set(`gm:last:${ctx.tenantId}:${ctx.userId}`, req.game, 'EX', 90 * 86_400)
        .catch(() => undefined);
    await this.match(ctx.tenantId, ctx.userId, req.wants);
    void this.lobbyChanged(ctx.tenantId).catch(() => undefined);
    return this.state(ctx);
  }

  /** Still there: spoke just now, or a while ago with a connection that is open (a hidden tab). */
  private async fresh<T extends Pick<GameSeekerDoc, 'beatAt' | 'userId'>>(
    tenantId: string,
    rows: T[],
  ): Promise<T[]> {
    const now = Date.now();
    const quiet = rows.filter((s) => now - s.beatAt.getTime() >= SEEK_GONE_MS);
    if (!quiet.length) return rows;
    const open = await this.presence.connected(
      tenantId,
      quiet.map((s) => s.userId),
    );
    return rows.filter(
      (s) =>
        now - s.beatAt.getTime() < SEEK_GONE_MS ||
        (now - s.beatAt.getTime() < SEEK_HIDDEN_MS && open.has(s.userId)),
    );
  }

  /** "Still looking": keeps you on the list, looks again, and moves an old offer on. */
  async beat(ctx: TenantContext): Promise<MatchFinder> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const me = await t.game_seekers.findOneAndUpdate(
      { userId: ctx.userId },
      { $set: { beatAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (me?.state === 'claimed' && Date.now() - (me.claimedAt?.getTime() ?? 0) > 5_000)
      await t.game_seekers.updateOne(
        { userId: ctx.userId, state: 'claimed', claimedAt: me.claimedAt },
        { $set: { state: 'waiting', claimedAt: null } },
      );
    if (me?.state === 'waiting') {
      // MADP or a moderator may have closed the door since.
      const open = await this.people.sections(ctx.tenantId, ctx.userId);
      const still = me.sections.filter((s) => open.includes(s));
      if (me.game ? !gameOpenIn(open, me.game) : !still.length) {
        await t.game_seekers.deleteMany({ userId: ctx.userId });
        return this.state(ctx);
      }
      if (still.length < me.sections.length)
        await t.game_seekers.updateOne(
          { userId: ctx.userId, state: 'waiting' },
          { $set: { sections: still } },
        );
      await this.match(ctx.tenantId, ctx.userId);
      await this.tellOthers(ctx.tenantId, me).catch((e) => this.log.warn(`tell: ${String(e)}`));
    }
    return this.state(ctx);
  }

  async cancel(ctx: TenantContext): Promise<MatchFinder> {
    const t = this.db.for(ctx.tenantId);
    let me: GameSeekerDoc | null = null;
    // Again when it changed in between: a match found in this moment has to be called off too.
    for (let i = 0; i < 4; i++) {
      me = await t.game_seekers.findOne({ userId: ctx.userId });
      if (!me) break;
      const gone = await t.game_seekers.deleteMany({
        userId: ctx.userId,
        state: me.state,
        offerId: me.offerId,
      });
      if (gone.deletedCount) break;
    }
    if (me?.state === 'offered' && me.offerId)
      await this.close(ctx.tenantId, me.offerId, ctx.userId);
    // Found in this very moment: the other one hears at once that it is off.
    if (me?.state === 'matched' && me.roomId) {
      const room = await t.game_rooms.findOne(
        { _id: me.roomId, status: 'lobby', 'connect.until': { $gt: 0 } } as never,
        { projection: { _id: 1 } },
      );
      if (room)
        await this.games.apply(ctx.tenantId, room._id, ctx.userId, { action: 'leave' }, true);
    }
    const out = await this.state(ctx);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'game-match:updated', out);
    if (me) void this.lobbyChanged(ctx.tenantId).catch(() => undefined);
    return out;
  }

  /** Off the list: they start a game another way. */
  async stop(tenantId: string, userId: string): Promise<void> {
    await this.cancel({ tenantId, userId } as TenantContext);
  }

  /** Where the search stands, the same on every device. */
  async state(ctx: TenantContext): Promise<MatchFinder> {
    // From before anything is read, so a device can tell which of two answers is the newer one.
    const readAt = Date.now();
    const t = this.db.for(ctx.tenantId);
    let me = await t.game_seekers.findOne({ userId: ctx.userId });
    let offer: GameOfferDoc | null = null;
    if (me?.state === 'offered' && me.offerId) {
      offer = await t.game_offers.findOne({ _id: me.offerId });
      if (offer?.status === 'open' && offer.expiresAt.getTime() <= Date.now()) {
        await this.expire(ctx.tenantId, offer);
        me = await t.game_seekers.findOne({ userId: ctx.userId });
        offer = null;
      }
    }
    // Nobody at the device any more: not looking.
    if (me?.state === 'waiting' && !(await this.fresh(ctx.tenantId, [me])).length) me = null;
    const base: MatchFinder = {
      status: 'idle',
      game: me?.game ?? null,
      difficulty: me?.difficulty ?? null,
      since: me?.since.getTime() ?? null,
      waiting: 0,
      others: 0,
      offer: null,
      roomId: null,
      note: me?.note ?? null,
      ...(me?.roulette ? { roulette: true } : {}),
      serverNow: readAt,
    };
    if (!me) return { ...base, resume: await this.resume(ctx) };
    if (me.state === 'matched') {
      // Only as long as there is a match to go into: an old one never opens again.
      const room = await t.game_rooms.findOne(
        { _id: me.roomId ?? '' },
        { projection: { game: 1, status: 1, members: 1, deadlineAt: 1 } },
      );
      if (
        room &&
        this.inRoom(room as GameRoomDoc, ctx.userId) &&
        (room.status === 'active' ||
          (room.status === 'lobby' && (room.deadlineAt ?? Infinity) > base.serverNow))
      )
        return { ...base, status: 'matched', game: room.game, roomId: me.roomId };
      return { ...base, game: null, since: null, resume: await this.resume(ctx) };
    }
    if (me.state === 'offered' && offer) {
      const them = offer.users.find((u) => u !== ctx.userId)!;
      const cards = await this.people.cards(ctx.tenantId, offer.users, offer.game);
      return {
        ...base,
        status: 'offered',
        game: offer.game,
        offer: {
          offerId: offer._id,
          game: offer.game,
          expiresAt: offer.expiresAt.getTime(),
          me: cards.get(ctx.userId)!,
          them: cards.get(them)!,
          accepted: offer.accepted.includes(ctx.userId),
          theyAccepted: offer.accepted.includes(them),
          yourGame: this.otherWish(offer, ctx.userId),
          theirGame: this.otherWish(offer, them),
        },
      };
    }
    const all = await this.others(ctx.tenantId, me, 200);
    const same = all.filter((s) => this.sameWish(me!, s)).length;
    return { ...base, status: 'searching', waiting: same, others: all.length - same };
  }

  /** The match or Battle Room this person is still in: after a reload, or on another device. */
  private async resume(ctx: TenantContext): Promise<MatchFinder['resume']> {
    const now = Date.now();
    const rows = await this.db
      .for(ctx.tenantId)
      .game_rooms.find(
        {
          memberIds: ctx.userId,
          status: { $in: ['lobby', 'active'] },
          'match.source': { $exists: true, $ne: 'invite' },
          activityAt: { $gt: new Date(now - LOBBY_MS).toISOString() },
        } as never,
        {
          sort: { activityAt: -1 },
          limit: 5,
          projection: { game: 1, status: 1, members: 1, seats: 1, kind: 1, state: 1, connect: 1 },
        },
      )
      .toArray();
    const r = rows.find((x) => {
      const m = x.members.find((y) => y.userId === ctx.userId && y.status === 'joined');
      if (!m || (x.status === 'lobby' && x.connect && x.connect.until <= now)) return false;
      // Their own race is run: there is nothing to go back to but the wait for the others.
      const runs = RACE_KINDS.includes(x.kind)
        ? (x.state as { runs?: unknown[] } | null)?.runs
        : null;
      if (runs?.[x.seats.indexOf(ctx.userId)]) return false;
      return now - Date.parse(m.seenAt ?? m.at) < RESUME_MS;
    });
    return r ? { roomId: r._id, game: r.game, status: r.status as 'lobby' | 'active' } : null;
  }

  /** Out of every room for players from anywhere that has not begun: they play something else now. */
  async leaveLobbies(tenantId: string, userId: string, except?: string): Promise<void> {
    const rows = await this.db
      .for(tenantId)
      .game_rooms.find(
        {
          memberIds: userId,
          status: 'lobby',
          $or: [{ 'battle.until': { $gt: 0 } }, { 'connect.until': { $gt: 0 } }],
        } as never,
        { projection: { members: 1 }, limit: 10 },
      )
      .toArray();
    for (const r of rows)
      if (r._id !== except && r.members.some((m) => m.userId === userId && m.status === 'joined'))
        await this.games.apply(tenantId, r._id, userId, { action: 'leave' }, true);
  }

  /** The game this one asked for, when another one is on the table. */
  private otherWish(o: GameOfferDoc, userId: string): string | null {
    const g = o.wants?.[userId] ?? null;
    return g && g !== o.game ? g : null;
  }

  /** Everybody waiting this person may be offered to, whatever game they named. */
  private async others(
    tenantId: string,
    me: GameSeekerDoc,
    limit: number,
  ): Promise<GameSeekerDoc[]> {
    const now = new Date();
    const passed = (me.passed ?? []).filter((p) => p.until > now).map((p) => p.userId);
    const base = {
      state: 'waiting',
      beatAt: { $gt: new Date(now.getTime() - SEEK_HIDDEN_MS) },
      userId: { $nin: [me.userId, ...me.skip, ...passed] },
      skip: { $ne: me.userId },
      passed: { $not: { $elemMatch: { userId: me.userId, until: { $gt: now } } } },
      sections: { $in: me.sections },
    };
    const t = this.db.for(tenantId);
    const read = (more: object) =>
      t.game_seekers
        .find({ ...base, ...more } as Filter<GameSeekerDoc>, { sort: { since: 1 }, limit })
        .toArray();
    // In a crowd the ones who want the same game must not be cut off by the rest.
    const rows = me.game
      ? (
          await Promise.all([
            read({ game: { $in: [me.game, null] } }),
            read({ game: { $nin: [me.game, null] } }),
          ])
        ).flat()
      : await read({});
    return this.fresh(tenantId, rows);
  }

  /** Do these two want the same, as far as they said? */
  private sameWish(a: GameSeekerDoc, b: GameSeekerDoc): boolean {
    if (a.game && b.game) return a.game === b.game;
    const [x, y] = [a.home ?? null, b.home ?? null];
    return !x || !y || x === y;
  }

  /** The game for two people: what one of them named (who waits longer first), else one both know. */
  private pick(a: GameSeekerDoc, b: GameSeekerDoc): string | null {
    const both = (g: string) =>
      MATCHABLE_IDS.has(g) && gameOpenIn(a.sections, g) && gameOpenIn(b.sections, g);
    const [first, second] = a.since <= b.since ? [a, b] : [b, a];
    if (a.game || b.game)
      return [first.game, second.game].find((g): g is string => !!g && both(g)) ?? null;
    // From the section they came from, when that is possible.
    const at = [first.home, second.home].find(
      (s) => s && a.sections.includes(s) && b.sections.includes(s),
    );
    const here = (g: string) => both(g) && (!at || sectionOfGame(g) === at);
    if (a.roulette || b.roulette) {
      const all = MATCHABLE.filter((g) => here(g.id));
      if (all.length) return all[randomInt(all.length)]!.id;
    }
    const mine = a.lately.filter(here);
    const shared = mine.filter((g) => b.lately.includes(g));
    const list = shared.length
      ? shared
      : [...mine.slice(0, 1), ...b.lately.filter(here).slice(0, 1)];
    if (list.length) return list[randomInt(list.length)]!;
    return (
      FIRST_GAMES.find(here) ??
      MATCHABLE.find((g) => here(g.id))?.id ??
      MATCHABLE.find((g) => both(g.id))?.id ??
      null
    );
  }

  /** Looks for somebody for this person and offers the match to both. */
  private async match(tenantId: string, userId: string, wants?: string): Promise<boolean> {
    const t = this.db.for(tenantId);
    for (let round = 0; round < 3; round++) {
      const me = await t.game_seekers.findOne({ userId, state: 'waiting' });
      if (!me) return false;
      const rows = await this.others(tenantId, me, 100);
      const now = Date.now();
      const found = rows
        .map((s) => {
          const game = this.pick(me, s);
          if (!game) return null;
          const waited = now - Math.min(me.since.getTime(), s.since.getTime());
          const gap = Math.abs(
            (me.ratings[game] ?? DEFAULT_RATING) - (s.ratings[game] ?? DEFAULT_RATING),
          );
          const wanted = !!wants && this.games.mask.id(userId, s.userId) === wants;
          // Another game than they asked for: only when neither found one for theirs.
          const wide = !this.sameWish(me, s);
          const both = now - Math.max(me.since.getTime(), s.since.getTime());
          if (wide && !wanted && both < WIDEN_MS) return null;
          const again = me.recent.includes(s.userId) || s.recent.includes(userId);
          if (!wanted && (gap > ratingWindow(waited) || (again && waited < REPEAT_AFTER_MS)))
            return null;
          return { s, game, gap, again, wanted, wide };
        })
        .filter((x): x is NonNullable<typeof x> => !!x)
        .sort(
          (a, b) =>
            Number(b.wanted) - Number(a.wanted) ||
            Number(a.wide) - Number(b.wide) ||
            Number(a.again) - Number(b.again) ||
            // Everybody within 50 points is as good; then whoever waits longest.
            Math.floor(a.gap / 50) - Math.floor(b.gap / 50) ||
            a.s.since.getTime() - b.s.since.getTime(),
        );
      // Many looking at once: everybody going for the same first one would only collide.
      const best = found[0];
      const equal = best && !best.wanted ? found.filter((c) => sameChoice(c, best)).length : 0;
      const from = equal > CROWD ? randomInt(equal) : 0;
      let lost = false;
      for (const c of [...found.slice(from), ...found.slice(0, from)].slice(0, 8)) {
        const got = await this.offer(tenantId, me, c.s, c.game);
        if (got === 'offered') return true;
        if (got === 'busy-me') return false;
        if (got === 'busy') lost = true;
      }
      if (!lost) return false;
      await new Promise((r) => setTimeout(r, 20 + randomInt(80)));
    }
    return false;
  }

  private async claim(tenantId: string, userId: string, at: Date): Promise<boolean> {
    const r = await this.db.for(tenantId).game_seekers.updateOne(
      {
        userId,
        state: 'waiting',
        beatAt: { $gt: new Date(Date.now() - SEEK_HIDDEN_MS) },
      },
      { $set: { state: 'claimed', claimedAt: at } },
    );
    return r.modifiedCount === 1;
  }

  private async offer(
    tenantId: string,
    me: GameSeekerDoc,
    them: GameSeekerDoc,
    game: string,
  ): Promise<'offered' | 'busy' | 'busy-me' | 'no'> {
    const t = this.db.for(tenantId);
    const at = new Date();
    // Always the smaller id first: two searches never hold one each and wait for the other.
    const order = [me.userId, them.userId].sort();
    const free = (ids: string[]) =>
      t.game_seekers.updateMany(
        { userId: { $in: ids }, state: 'claimed', claimedAt: at },
        { $set: { state: 'waiting', claimedAt: null } },
      );
    if (!(await this.claim(tenantId, order[0]!, at)))
      return order[0] === me.userId ? 'busy-me' : 'busy';
    if (!(await this.claim(tenantId, order[1]!, at))) {
      await free([order[0]!]);
      return order[1] === me.userId ? 'busy-me' : 'busy';
    }
    let offerId: string;
    // Looking for this game, or for any, was their yes. Only who asked for another one is asked.
    const accepted = [me, them].filter((s) => !s.game || s.game === game).map((s) => s.userId);
    const both = accepted.length === 2;
    try {
      if (
        !(await this.people.mayPair(tenantId, me.userId, them.userId, game)) ||
        !(await this.people.mayPlay(tenantId, order, game))
      ) {
        await t.game_seekers.updateOne({ userId: me.userId }, {
          $addToSet: { skip: them.userId },
        } as never);
        await free(order);
        return 'no';
      }
      const doc = await t.game_offers.insertOne({
        users: [me.userId, them.userId],
        game,
        difficulty: me.difficulty ?? them.difficulty,
        wants: { [me.userId]: me.game, [them.userId]: them.game },
        swaps: 0,
        accepted,
        status: 'open',
        roomId: null,
        expiresAt: new Date(Date.now() + OFFER_MS),
        createdAt: at,
      });
      offerId = doc._id;
      const took = await t.game_seekers.updateMany(
        { userId: { $in: order }, state: 'claimed', claimedAt: at },
        { $set: { state: 'offered', offerId: doc._id, claimedAt: null, note: null } },
      );
      // One of them pressed Cancel in this very moment.
      if (took.modifiedCount !== 2) {
        await this.close(tenantId, doc._id, null);
        return 'busy';
      }
      if (both) await this.begin(tenantId, doc as GameOfferDoc);
    } catch (e) {
      await free(order).catch(() => undefined);
      throw e;
    }
    await this.tell(tenantId, order);
    // The search goes on in the background: whoever looks at something else hears it there. A tab in
    // front shows its own card instead (notification-center.tsx).
    void this.notifications
      .pushToUsers(
        tenantId,
        both ? order : order.filter((u) => !accepted.includes(u)),
        '⚔️ Opponent found',
        both
          ? `${hubGameTitle(game)} is starting: tap to play`
          : `${hubGameTitle(game)}: tap to answer`,
        {
          type: 'game',
          kind: 'game_waiting',
          messageId: `match:${offerId}`,
          roomId: `match:${offerId}`,
        },
        { category: 'games' },
      )
      .catch((e) => this.log.warn(`offer push ${offerId}: ${String(e)}`));
    return 'offered';
  }

  /** Sends both their own view of the search. */
  private async tell(tenantId: string, users: string[]) {
    for (const userId of users)
      this.realtime.toUser(
        tenantId,
        userId,
        'game-match:updated',
        await this.state({ tenantId, userId } as TenantContext),
      );
  }

  /** Yes or "not this one" to another game than you asked for; the room is made once. */
  async answer(ctx: TenantContext, body: unknown): Promise<MatchFinder> {
    const req = parse(AnswerOfferRequestSchema, body);
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const mine = { _id: req.offerId, users: ctx.userId } as Filter<GameOfferDoc>;
    if (!req.accept) {
      const o = await t.game_offers.findOne(mine);
      if (!o) throw notFound('Match');
      await this.close(ctx.tenantId, o._id, null, ctx.userId);
      return this.state(ctx);
    }
    await this.people.assertMayMeet(ctx);
    if (req.swap) return this.swap(ctx, req.offerId);
    const o = await t.game_offers.findOneAndUpdate(
      {
        ...mine,
        status: 'open',
        expiresAt: { $gt: new Date() },
        ...(req.game ? { game: req.game } : {}),
      },
      { $addToSet: { accepted: ctx.userId } } as never,
      { returnDocument: 'after' },
    );
    if (!o) return this.state(ctx);
    if (o.accepted.length === 2) await this.begin(ctx.tenantId, o);
    await this.tell(ctx.tenantId, o.users);
    return this.state(ctx);
  }

  /** "Play mine instead": the other game goes on the table and the other one is asked again. */
  private async swap(ctx: TenantContext, offerId: string): Promise<MatchFinder> {
    const t = this.db.for(ctx.tenantId);
    const o = await t.game_offers.findOne({ _id: offerId, users: ctx.userId } as never);
    const game = o && this.otherWish(o, ctx.userId);
    if (!o || !game || (o.swaps ?? 0) >= 2) return this.state(ctx);
    const [a, b] = o.users;
    if (
      !(await this.people.mayPair(ctx.tenantId, a, b, game)) ||
      !(await this.people.mayPlay(ctx.tenantId, o.users, game))
    )
      throw new AppError('CONFLICT', `${hubGameTitle(game)} isn’t open for the two of you`);
    const next = await t.game_offers.findOneAndUpdate(
      { _id: offerId, status: 'open', game: o.game, expiresAt: { $gt: new Date() } },
      {
        $set: { game, accepted: [ctx.userId], expiresAt: new Date(Date.now() + OFFER_MS) },
        $inc: { swaps: 1 },
      },
      { returnDocument: 'after' },
    );
    if (next) await this.tell(ctx.tenantId, next.users);
    return this.state(ctx);
  }

  /** Both accepted: one room, started. */
  private async begin(tenantId: string, o: GameOfferDoc): Promise<void> {
    const t = this.db.for(tenantId);
    const first = await t.game_offers.updateOne(
      { _id: o._id, status: 'open' },
      { $set: { status: 'starting' } },
    );
    if (!first.modifiedCount) return;
    const [a, b] = o.users;
    // Rules can have changed in these seconds (a block, MADP's switches).
    const game = (await this.people.mayPair(tenantId, a, b, o.game))
      ? await this.people.mayPlay(tenantId, o.users, o.game)
      : null;
    if (!game) return void (await this.close(tenantId, o._id, null));
    try {
      const doc = await this.start(tenantId, o.users, game, `offer:${o._id}`, {
        ...(o.difficulty ? { difficulty: o.difficulty } : {}),
      });
      await t.game_offers.updateOne(
        { _id: o._id },
        { $set: { status: 'started', roomId: doc._id } },
      );
      await t.game_seekers.updateMany(
        { userId: { $in: o.users }, offerId: o._id },
        { $set: { state: 'matched', roomId: doc._id, beatAt: new Date() } },
      );
    } catch (e) {
      this.log.warn(`match ${o._id} could not start: ${String(e)}`);
      await this.close(tenantId, o._id, null);
    }
  }

  /** A two-player room for these two, already playing (after the countdown). */
  async start(
    tenantId: string,
    users: [string, string],
    game: HubGame,
    once: string,
    settings: Record<string, unknown>,
  ): Promise<GameRoomDoc> {
    const [a, b] = users;
    // Asked for twice (both votes in the same moment): the one that is there.
    const there = await this.db
      .for(tenantId)
      .game_rooms.findOne({ clientId: uuidOf(once), hostId: a });
    for (const u of users) await this.leaveLobbies(tenantId, u, there?._id);
    const made = await this.games.createMatchRoom(tenantId, a, {
      clientId: uuidOf(once),
      game,
      mode: 'two',
      settings: { ...(game.room === 'chess' ? { clock: '10+0' } : {}), ...settings },
      max: 2,
      lobbyMs: CONNECT_MS,
      connect: true,
      match: {
        ...(await this.block(tenantId, users, 'random', null, false)),
        // Known before the first move, so the match screen is right from the start.
        rated: await this.mayRate(tenantId, users),
      },
    });
    if (made.status !== 'lobby') return made;
    const doc = await this.games.apply(tenantId, made._id, b, { action: 'join' }, false, {
      open: true,
    });
    return doc ?? made;
  }

  async block(
    tenantId: string,
    users: string[],
    source: RoomMatch['source'],
    code: string | null,
    listed: boolean,
  ): Promise<RoomMatch> {
    const cards = await this.people.cards(tenantId, users, null);
    return {
      source,
      code,
      listed,
      rated: source === 'random',
      players: Object.fromEntries(
        [...cards].map(([u, c]) => [u, { name: c.name, avatar: c.avatar }]),
      ),
      known: await this.people.knownPairs(tenantId, users),
      chat: [],
      again: [],
      connect: [],
      nextRoomId: null,
    };
  }

  /**
   * The offer is off. `gone` left the search; everybody else keeps looking from where they were,
   * and the one they or the other said no to comes back after PASS_MS at the earliest.
   */
  private async close(tenantId: string, offerId: string, gone: string | null, by?: string) {
    const t = this.db.for(tenantId);
    const o = await t.game_offers.findOneAndUpdate(
      { _id: offerId, status: { $in: ['open', 'starting'] } },
      { $set: { status: 'declined' } },
    );
    if (!o) return;
    const until = new Date(Date.now() + PASS_MS);
    for (const u of o.users) {
      if (u === gone) continue;
      const other = o.users.find((x) => x !== u)!;
      await t.game_seekers.updateOne({ userId: u, offerId }, {
        $set: {
          state: 'waiting',
          offerId: null,
          beatAt: new Date(),
          note: u === by ? null : 'declined',
        },
        $push: { passed: { $each: [{ userId: other, until }], $slice: -30 } },
      } as never);
    }
    const left = o.users.filter((u) => u !== gone);
    for (const u of left) await this.match(tenantId, u);
    await this.tell(tenantId, left);
  }

  /**
   * Not answered in time: who accepted keeps looking, who didn't is not there. Nobody is put aside:
   * the late one only has to press again.
   */
  private async expire(tenantId: string, o: GameOfferDoc): Promise<void> {
    const t = this.db.for(tenantId);
    const mine = await t.game_offers.findOneAndUpdate(
      { _id: o._id, status: 'open' },
      { $set: { status: 'expired' } },
      { returnDocument: 'after' },
    );
    if (!mine) return;
    for (const u of mine.users) {
      if (mine.accepted.includes(u))
        await t.game_seekers.updateOne(
          { userId: u, offerId: o._id },
          {
            $set: { state: 'waiting', offerId: null, beatAt: new Date(), note: 'expired' },
          },
        );
      else await t.game_seekers.deleteMany({ userId: u, offerId: o._id });
    }
    for (const u of mine.accepted) await this.match(tenantId, u);
    await this.tell(tenantId, mine.users);
  }

  /** Offers whose time ran out while nobody was looking, on one server at a time. */
  async sweep(): Promise<number> {
    if (this.cfg.NODE_ENV !== 'test') {
      const got = await this.redis.set('games:match:sweep', '1', 'PX', SWEEP_MS - 500, 'NX');
      if (got !== 'OK') return 0;
    }
    const due = await this.db.gameOffersDue
      .find({ status: 'open', expiresAt: { $lte: new Date() } }, { limit: 200 })
      .toArray();
    for (const o of due) await this.expire(o.tenantId, o as GameOfferDoc);
    return due.length;
  }

  private async recentOpponents(ctx: TenantContext): Promise<string[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_meets.find(
        { users: ctx.userId, at: { $gt: new Date(Date.now() - 6 * 3_600_000) } } as never,
        { projection: { users: 1 }, sort: { at: -1 }, limit: 5 },
      )
      .toArray();
    return [...new Set(rows.flatMap((r) => r.users))].filter((u) => u !== ctx.userId);
  }

  /** The games this person played last that can be played with anybody. */
  private async lately(ctx: TenantContext): Promise<string[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_scores.find(
        { userId: ctx.userId },
        { projection: { game: 1 }, sort: { at: -1 }, limit: 40 },
      )
      .toArray();
    return [...new Set(rows.map((r) => r.game))].filter((g) => MATCHABLE_IDS.has(g)).slice(0, 6);
  }

  // ---------------------------------------------------------------- telling people

  /**
   * Tells people that somebody waits: at once those who are online and free (in Games and Brain
   * Arena often, elsewhere in the app rarely), after a while also some who like the game and are
   * away.
   */
  private async tellOthers(tenantId: string, s: GameSeekerDoc): Promise<void> {
    if (s.told >= 2) return;
    const waited = Date.now() - s.since.getTime();
    const step = waited > TELL_AFTER_MS ? 2 : 1;
    if (s.told >= step) return;
    const t = this.db.for(tenantId);
    const mine = await t.game_seekers.updateOne(
      { userId: s.userId, state: 'waiting', told: s.told },
      { $set: { told: step } },
    );
    if (!mine.modifiedCount) return;
    const here = await this.ask(tenantId, s.userId, s.game, s.sections, s.skip);
    if (step < 2 || !s.game) return;
    const players = await t.game_scores.distinct('userId', {
      game: s.game,
      at: { $gt: new Date(Date.now() - 14 * DAY_MS) },
    } as never);
    let n = 0;
    for (const u of await this.reachable(
      tenantId,
      s,
      (players as string[]).filter((x) => !here.has(x)).slice(0, 200),
    )) {
      if (n >= 20) break;
      const once = await this.redis.set(
        `gm:nudge:${tenantId}:${u}:${dayOf()}`,
        '1',
        'EX',
        86_400,
        'NX',
      );
      if (once !== 'OK') continue;
      n++;
      await this.notifications.notifyGame(tenantId, [u], {
        kind: 'game_waiting',
        roomId: `find:${s.game}`,
        actorId: 'sampconnect',
        actorName: 'Games',
        title: '⚔️ Players are waiting for a challenge',
        preview: `Somebody is looking for an opponent in ${hubGameTitle(s.game)} right now. Tap to play`,
      });
    }
  }

  /**
   * A banner for people who are online and free: this one waits. `roomId`: in that Battle Room.
   * Gives back who is on a games screen now.
   */
  async ask(
    tenantId: string,
    from: string,
    game: string | null,
    sections: ('games' | 'brain')[],
    skip: string[],
    roomId?: string,
  ): Promise<Set<string>> {
    const min = Math.floor(Date.now() / 1000) - HERE_S;
    const [here, solo] = await Promise.all([
      this.redis.zrangebyscore(this.hereKey(tenantId), min, '+inf').then((x) => new Set(x)),
      game
        ? this.redis
            .zrangebyscore(this.soloKey(tenantId, game), min, '+inf')
            .then((x) => new Set(x))
        : new Set<string>(),
    ]);
    const near = (u: string) => (solo.has(u) ? 0 : here.has(u) ? 1 : 2);
    const free = (await this.online.pool(tenantId))
      .filter(
        (p) =>
          // Who looks for one opponent may like the room as well.
          (p.state === 'available' || (!!roomId && p.state === 'searching')) &&
          p.userId !== from &&
          !skip.includes(p.userId) &&
          p.sections.some((x) => (game ? x === sectionOfGame(game) : sections.includes(x))),
      )
      .sort((a, b) => near(a.userId) - near(b.userId));
    const net = await this.people.isNetwork(tenantId);
    const name = (await this.people.cards(tenantId, [from], null)).get(from)!.name;
    let n = 0;
    for (const { userId: u } of free) {
      if (n >= 30) break;
      const every = here.has(u) ? ASK_HERE_S : ASK_APP_S;
      const ask = `gm:ask:${tenantId}:${u}`;
      if (await this.redis.exists(ask)) continue;
      if (net && !(await this.network.mayMeet(from, u))) continue;
      if ((await this.redis.set(ask, '1', 'EX', every, 'NX')) !== 'OK') continue;
      n++;
      this.realtime.toUser(tenantId, u, 'game-match:waiting', {
        game,
        name,
        key: this.games.mask.id(u, from),
        ...(roomId ? { roomId } : {}),
      });
    }
    return here;
  }

  /** Of these people, the ones who want to hear it while they are away and may meet this player. */
  private async reachable(tenantId: string, s: GameSeekerDoc, ids: string[]): Promise<string[]> {
    const list = ids.filter((u) => u !== s.userId && !s.skip.includes(u));
    if (!list.length) return [];
    const off = await this.db
      .for(tenantId)
      .game_prefs.find(
        {
          userId: { $in: list },
          $or: [{ 'prefs.available': false }, { 'prefs.matchNudges': false }],
        } as never,
        { projection: { userId: 1 } },
      )
      .toArray();
    const no = new Set(off.map((x) => x.userId));
    const section = sectionOfGame(s.game!);
    const out: string[] = [];
    for (const u of list) {
      if (no.has(u)) continue;
      if ((await this.people.sections(tenantId, u)).includes(section)) out.push(u);
      if (out.length >= 40) break;
    }
    return out;
  }

  // ---------------------------------------------------------------- the Gaming Arena

  private hereKey = (tenantId: string) => `gm:here:${tenantId}`;
  private soloKey = (tenantId: string, game: string) => `gm:solo:${tenantId}:${game}`;

  /** A games screen is open; `game`: playing it alone or against the computer. */
  async ping(ctx: TenantContext, game: unknown): Promise<{ ok: true }> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const g = typeof game === 'string' && MATCHABLE_IDS.has(game) ? game : null;
    // Only people who may be matched count, so the numbers are real opponents.
    const open = await this.people.sections(ctx.tenantId, ctx.userId);
    if (!open.length) return { ok: true };
    await this.here(ctx, g && gameOpenIn(open, g) ? g : null);
    return { ok: true };
  }

  private async here(ctx: TenantContext, game: string | null = null) {
    const s = Math.floor(Date.now() / 1000);
    const keys = [this.hereKey(ctx.tenantId), ...(game ? [this.soloKey(ctx.tenantId, game)] : [])];
    const p = this.redis.pipeline();
    for (const k of keys) {
      p.zadd(k, s, ctx.userId);
      p.zremrangebyscore(k, '-inf', s - HERE_S);
      p.expire(k, HERE_S * 2);
    }
    await p.exec();
  }

  /** The lobby looks different now: whoever has it on screen reads it again, a moment later. */
  async lobbyChanged(tenantId: string): Promise<void> {
    if ((await this.redis.set(`gm:lobby:${tenantId}`, '1', 'PX', LOBBY_NEWS_MS, 'NX')) !== 'OK')
      return;
    // At the end of the wait, so everything that changed in it is in what they read.
    const timer = setTimeout(() => {
      void this.redis
        .zrangebyscore(this.hereKey(tenantId), Math.floor(Date.now() / 1000) - HERE_S, '+inf')
        .then((ids) =>
          this.realtime.toUsers(tenantId, ids.slice(0, 500), 'game-match:lobby', {
            at: Date.now(),
          }),
        )
        .catch(() => undefined);
    }, LOBBY_NEWS_MS);
    timer.unref();
  }

  /** Who is here now, who is looking, open rooms: real numbers of this moment. */
  async arena(
    ctx: TenantContext,
    query: { section?: string; game?: string },
  ): Promise<GamingArena> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const mine = await this.people.assertMayMeet(ctx);
    const section = query.section === 'games' || query.section === 'brain' ? query.section : null;
    const show = (g: string | null) =>
      g === null ||
      ((!section || sectionOfGame(g) === section) &&
        gameOpenIn(mine, g) &&
        (!query.game || g === query.game));
    await this.here(ctx);
    const t = this.db.for(ctx.tenantId);
    const now = Date.now();
    const [online, blocked, seekers, rooms, prefs, last, cards] = await Promise.all([
      this.online
        .pool(ctx.tenantId)
        .then((p) => p.filter((x) => x.state !== 'offline' && x.userId !== ctx.userId).length),
      this.people.blocked(ctx.tenantId, ctx.userId),
      t.game_seekers
        .find(
          { state: 'waiting', beatAt: { $gt: new Date(now - SEEK_HIDDEN_MS) } },
          { sort: { since: 1 }, limit: 200 },
        )
        .toArray()
        .then((rows) => this.fresh(ctx.tenantId, rows)),
      t.game_rooms
        .find(
          {
            'match.source': { $exists: true, $ne: 'invite' },
            status: { $in: ['lobby', 'active'] },
            activityAt: { $gt: new Date(now - LOBBY_MS).toISOString() },
          } as never,
          {
            sort: { activityAt: -1 },
            limit: 300,
            projection: { state: 0, 'match.chat': 0 },
          },
        )
        .toArray(),
      this.games.prefs(ctx.tenantId, ctx.userId),
      this.redis.get(`gm:last:${ctx.tenantId}:${ctx.userId}`),
      this.people.cards(ctx.tenantId, [ctx.userId], query.game ?? null),
    ]);
    const seen = (r: GameRoomDoc, ms: number) =>
      r.members.filter(
        (m) => m.status === 'joined' && isAccount(m) && m.seenAt && now - Date.parse(m.seenAt) < ms,
      );
    const active = rooms.filter((r) => r.status === 'active' && show(r.game));
    const playing = new Map<string, number>();
    for (const r of active)
      playing.set(r.game, (playing.get(r.game) ?? 0) + seen(r, MATCH_GONE_MS).length);
    const wait = seekers.filter(
      (s) => show(s.game) && (s.game || !section || !s.home || s.home === section),
    );
    const waiting = new Map<string, number>();
    for (const s of wait) if (s.game) waiting.set(s.game, (waiting.get(s.game) ?? 0) + 1);
    const open = rooms.filter(
      (r) =>
        r.match?.listed &&
        show(r.game) &&
        !r.members.some((m) => blocked.includes(m.userId)) &&
        (r.status === 'active'
          ? seen(r, MATCH_GONE_MS).length > 0
          : seen(r, HOST_HERE_MS).some((m) => r.battle || m.userId === r.hostId)),
    );
    const count = new Map<string, number>();
    for (const r of open) count.set(r.game, (count.get(r.game) ?? 0) + 1);
    const others = wait
      .filter((s) => s.userId !== ctx.userId && !blocked.includes(s.userId))
      .slice(0, 30);
    const [who] = await Promise.all([
      this.people.cards(
        ctx.tenantId,
        others.map((s) => s.userId),
        null,
      ),
      this.online.keep(
        ctx,
        others.map((s) => s.userId),
      ),
    ]);
    const ids = new Set([...playing.keys(), ...waiting.keys(), ...count.keys()]);
    return {
      online,
      searching: wait.length,
      playing: [...playing.values()].reduce((a, b) => a + b, 0),
      games: [...ids]
        .map((game) => ({
          game,
          playing: playing.get(game) ?? 0,
          searching: waiting.get(game) ?? 0,
          rooms: count.get(game) ?? 0,
        }))
        .sort((a, b) => b.playing + b.searching - (a.playing + a.searching)),
      seekers: others.map((s) => {
        const ladder = this.ranks.rules().games;
        const c = who.get(s.userId)!;
        return {
          key: this.games.mask.id(ctx.userId, s.userId),
          name: c.name,
          avatar: c.avatar,
          game: s.game,
          tier: skillTierFor((s.game && s.ratings[s.game]) || DEFAULT_RATING, ladder),
          since: s.since.getTime(),
        };
      }),
      rooms: open.slice(0, 40).map((r) => {
        const host = r.match!.players[r.hostId];
        const made = this.games.mask.madeUp(r.hostId);
        return {
          roomId: r._id,
          game: r.game,
          mode: r.mode,
          status: r.status as 'lobby' | 'active',
          host: { name: host?.name ?? made.name, avatar: host?.avatar ?? made.avatar },
          players: r.members.filter((m) => m.status === 'joined').length,
          max: r.max,
          faces: r.members
            .filter((m) => m.status === 'joined' && isAccount(m))
            .slice(0, 8)
            .map((m) => {
              const c = r.match!.players[m.userId] ?? this.games.mask.madeUp(m.userId);
              return { name: c.name, avatar: c.avatar, team: m.team };
            }),
          fill: r.status === 'lobby' && !!r.battle?.fill,
          startAt: r.status === 'lobby' ? (r.battle?.startAt ?? null) : null,
          since: Date.parse(r.createdAt),
        };
      }),
      me: {
        card: cards.get(ctx.userId)!,
        available: prefs.available,
        lastGame: last && MATCHABLE_IDS.has(last) && show(last) ? last : null,
      },
      serverNow: now,
    };
  }

  // ---------------------------------------------------------------- rooms

  /** A room for whoever wants to join: on the arena's list, or only with its code. */
  async open(ctx: TenantContext, body: unknown): Promise<RoomView> {
    const req = parse(OpenRoomRequestSchema, body);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx, req.game);
    const { game } = await this.games.assertGame(ctx, req.game);
    if (
      !roomGame(game, req.open) ||
      (req.mode === 'teams' ? !teamGame(game) : !game.modes.includes(req.mode))
    )
      throw new AppError(
        'VALIDATION_FAILED',
        req.open && roomGame(game, false)
          ? `${game.title} is played with people you know: share the room code`
          : `${game.title} can’t be played that way`,
      );
    await this.games.assertLiveRoom(game);
    const max =
      req.mode === 'two'
        ? 2
        : req.mode === 'teams'
          ? Math.min(game.players.max, req.maxPlayers ?? 4) & ~1
          : Math.min(game.players.max, req.maxPlayers ?? game.players.max);
    await this.leaveLobbies(ctx.tenantId, ctx.userId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(
        { length: ROOM_CODE_LENGTH },
        () => ROOM_CODE_CHARS[randomInt(ROOM_CODE_CHARS.length)],
      ).join('');
      const match = await this.block(
        ctx.tenantId,
        [ctx.userId],
        req.open ? 'open' : 'code',
        code,
        req.open,
      );
      try {
        const doc = await this.games.createMatchRoom(ctx.tenantId, ctx.userId, {
          clientId: req.clientId,
          game,
          mode: req.mode,
          settings: {
            ...(req.difficulty ? { difficulty: req.difficulty } : {}),
            ...(req.variant ? { variant: req.variant } : {}),
            ...(game.room === 'chess' ? { clock: '10+0' } : {}),
          },
          max,
          match,
          lobbyMs: LOBBY_MS,
          ...(req.mode === 'two' ? {} : { battle: { fill: req.open && req.fill, ready: false } }),
        });
        void this.lobbyChanged(ctx.tenantId).catch(() => undefined);
        return this.games.view(doc, ctx.userId);
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
    }
    throw new AppError('CONFLICT', 'Try again');
  }

  async join(ctx: TenantContext, body: unknown): Promise<RoomView> {
    const req = parse(JoinRoomRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    let doc: GameRoomDoc | null;
    if ('code' in req) {
      await this.rateLimit.consume('game_match_code', `${ctx.tenantId}:${ctx.userId}`);
      const code = cleanRoomCode(req.code);
      doc = await t.game_rooms.findOne({ 'match.code': code } as never);
      if (!doc) throw new AppError('NOT_FOUND', 'No room has this code. Check it and try again');
    } else {
      await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
      doc = await t.game_rooms.findOne({ _id: req.roomId, 'match.listed': true } as never);
      if (!doc) throw notFound('Game room');
    }
    if (doc.members.some((m) => m.userId === ctx.userId && m.status === 'joined'))
      return this.games.view(doc, ctx.userId);
    return this.games.view(await this.enter(ctx, doc), ctx.userId);
  }

  /** Into a room that was found: by its code, on the list, or by Quick battle. */
  async enter(ctx: TenantContext, doc: GameRoomDoc, ready = false): Promise<GameRoomDoc> {
    const t = this.db.for(ctx.tenantId);
    if (doc.status !== 'lobby') throw new AppError('CONFLICT', 'This game has already started');
    await this.people.assertMayMeet(ctx, doc.game);
    await this.games.assertGame(ctx, doc.game);
    const inside = doc.members
      .filter((m) => m.status === 'joined' && isAccount(m))
      .map((m) => m.userId);
    for (const u of inside)
      // Not told why: a block stays private.
      if (!(await this.people.mayPair(ctx.tenantId, ctx.userId, u, doc.game)))
        throw new AppError('NOT_FOUND', 'This room is not open any more');
    const card = (await this.people.cards(ctx.tenantId, [ctx.userId], null)).get(ctx.userId)!;
    const known = await this.people.knownPairs(ctx.tenantId, [ctx.userId, ...inside]);
    // Who they are first, so the others never see a real id without it.
    await t.game_rooms.updateOne({ _id: doc._id }, {
      $set: { [`match.players.${ctx.userId}`]: { name: card.name, avatar: card.avatar } },
      $addToSet: {
        'match.known': { $each: known.filter((p) => p.includes(ctx.userId)) },
      },
    } as never);
    const out = await this.games.apply(
      ctx.tenantId,
      doc._id,
      ctx.userId,
      { action: 'join' },
      false,
      { open: true, ready },
    );
    await t.game_seekers.deleteMany({ userId: ctx.userId, state: 'waiting' });
    await this.leaveLobbies(ctx.tenantId, ctx.userId, doc._id);
    return out ?? doc;
  }

  // ---------------------------------------------------------------- inside a match

  async mine(ctx: TenantContext, roomId: string): Promise<GameRoomDoc> {
    const doc = await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: roomId });
    if (!doc?.match || !doc.members.some((m) => m.userId === ctx.userId && m.status !== 'invited'))
      throw notFound('Game room');
    return doc;
  }
  inRoom(doc: GameRoomDoc, userId: string) {
    return doc.members.some((m) => m.userId === userId && m.status === 'joined');
  }

  /**
   * "Still here", every few seconds. Also the moment an opponent whose connection is gone is
   * noticed: they lose the match, and nobody sits in front of an empty chair.
   */
  async stillHere(ctx: TenantContext, roomId: string): Promise<RoomView> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    let doc = await this.mine(ctx, roomId);
    if (this.inRoom(doc, ctx.userId)) await this.games.seen(ctx.tenantId, doc, ctx.userId, 5_000);
    // Both screens are there: 3-2-1. Said twice, it still begins once.
    if (doc.status === 'lobby' && doc.connect && !doc.connect.here.includes(ctx.userId))
      doc =
        (await this.games.apply(ctx.tenantId, roomId, ctx.userId, { action: 'tick' }, true, {
          here: true,
        })) ?? doc;
    if (doc.status === 'active' && doc.match!.source !== 'invite') {
      if (
        !(await this.people.sections(ctx.tenantId, ctx.userId)).includes(sectionOfGame(doc.game))
      ) {
        // MADP or a moderator closed it for this person while they played.
        doc =
          (await this.games.apply(ctx.tenantId, roomId, ctx.userId, { action: 'leave' }, true)) ??
          doc;
        throw forbidden('Playing with other players is not open for this account');
      }
      const now = Date.now();
      const gone = doc.members
        .filter(
          (m) =>
            m.status === 'joined' &&
            isAccount(m) &&
            m.userId !== ctx.userId &&
            now - Date.parse(m.seenAt ?? m.at) > MATCH_GONE_MS,
        )
        .map((m) => m.userId);
      if (gone.length)
        doc =
          (await this.games.apply(ctx.tenantId, roomId, ctx.userId, { action: 'tick' }, true, {
            gone,
          })) ?? doc;
    }
    if (
      (doc.status === 'active' || doc.status === 'lobby') &&
      ((doc.deadlineAt !== null && doc.deadlineAt <= Date.now()) ||
        // Somebody who went away without a word gives the place in a Battle Room back.
        (doc.status === 'lobby' &&
          !!doc.battle &&
          doc.members.some(
            (m) =>
              m.status === 'joined' &&
              isAccount(m) &&
              Date.now() - Date.parse(m.seenAt ?? m.at) > BATTLE_GONE_MS,
          )))
    )
      doc =
        (await this.games.apply(ctx.tenantId, roomId, ctx.userId, { action: 'tick' }, true)) ?? doc;
    return this.games.view(doc, ctx.userId);
  }

  async chat(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomView> {
    const { text } = parse(MatchChatRequestSchema, body);
    const doc = await this.mine(ctx, roomId);
    if (!this.inRoom(doc, ctx.userId)) throw forbidden('You left this game');
    const ended = doc.endedAt ? Date.parse(doc.endedAt) : null;
    if (
      (doc.status !== 'active' && doc.status !== 'lobby' && doc.status !== 'finished') ||
      (ended && Date.now() - ended > 10 * 60_000)
    )
      throw new AppError('CONFLICT', 'The chat closed with the game');
    await this.rateLimit.consume('game_match_chat', `${ctx.tenantId}:${ctx.userId}`);
    const big = (MATCH_REACTIONS as readonly string[]).includes(text);
    if (!big) {
      const before = doc
        .match!.chat.filter((m) => m.by === ctx.userId && !m.big)
        .slice(-5)
        .map((m) => m.text);
      const problem = matchTextProblem(text, before);
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      await this.safety.check(ctx, { surface: 'chat_direct', texts: [text] });
    }
    const next = await this.db.for(ctx.tenantId).game_rooms.findOneAndUpdate(
      { _id: roomId },
      {
        $push: {
          'match.chat': {
            $each: [
              {
                id: newId(),
                by: ctx.userId,
                text,
                ...(big ? { big: true } : {}),
                at: new Date().toISOString(),
              },
            ],
            $slice: -MATCH_CHAT_KEEP,
          },
        },
      } as never,
      { returnDocument: 'after' },
    );
    if (!next) throw notFound('Game room');
    this.games.broadcast(ctx.tenantId, next);
    return this.games.view(next, ctx.userId);
  }

  /** Play again, or connect: it happens when both press it. */
  async vote(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomView> {
    const { what } = parse(MatchVoteRequestSchema, body);
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    let doc = await this.mine(ctx, roomId);
    const [a, b] = doc.seats;
    if (doc.match!.source === 'invite' || !doc.seats.includes(ctx.userId) || !a || !b)
      throw forbidden('That isn’t possible in this game');
    if (doc.status === 'lobby' || (what === 'again' && doc.status === 'active'))
      throw new AppError('CONFLICT', 'Finish this game first');
    const other = doc.seats.length === 2 ? (ctx.userId === a ? b : a) : null;
    if (!other) throw forbidden('That isn’t possible in this game');
    if (what === 'connect' && !(await this.people.isNetwork(ctx.tenantId)))
      throw forbidden('You already work together');
    if (what === 'again' && (!this.inRoom(doc, ctx.userId) || !this.inRoom(doc, other)))
      throw new AppError('CONFLICT', 'The other player has left. Find a new opponent');
    doc =
      (await t.game_rooms.findOneAndUpdate(
        { _id: roomId },
        { $addToSet: { [`match.${what}`]: ctx.userId } } as never,
        { returnDocument: 'after' },
      )) ?? doc;
    const both = doc.match![what].includes(a) && doc.match![what].includes(b);
    if (both && what === 'connect') {
      // Refused by a rule of one of them: it stays a wish, and neither hears of the other's.
      try {
        await this.network.connectPlayers(ctx.userId, other);
      } catch (e) {
        await t.game_rooms.updateOne({ _id: roomId }, {
          $pull: { 'match.connect': ctx.userId },
        } as never);
        throw e;
      }
      doc =
        (await t.game_rooms.findOneAndUpdate(
          { _id: roomId },
          { $addToSet: { 'match.known': [ctx.userId, other].sort() } } as never,
          { returnDocument: 'after' },
        )) ?? doc;
    }
    if (both && what === 'again' && !doc.match!.nextRoomId) {
      const game = (await this.people.mayPair(ctx.tenantId, a, b, doc.game))
        ? await this.people.mayPlay(ctx.tenantId, [a, b], doc.game)
        : null;
      if (!game) throw new AppError('CONFLICT', 'The other player has left. Find a new opponent');
      const next = await this.start(ctx.tenantId, [b, a], game, `again:${roomId}`, doc.settings);
      doc =
        (await t.game_rooms.findOneAndUpdate(
          { _id: roomId },
          { $set: { 'match.nextRoomId': next._id } } as never,
          { returnDocument: 'after' },
        )) ?? doc;
    }
    // A wish to connect that only one has is nobody else's business.
    if (what === 'again' || both) this.games.broadcast(ctx.tenantId, doc);
    return this.games.view(doc, ctx.userId);
  }

  private async person(ctx: TenantContext, roomId: string, body: unknown) {
    const doc = await this.mine(ctx, roomId);
    const id = (body as { userId?: string } | null)?.userId;
    const real = id
      ? this.games.mask.real(doc, ctx.userId, id)
      : (doc.seats.find((u) => u !== ctx.userId) ??
        doc.members.find((m) => m.userId !== ctx.userId && isAccount(m))?.userId ??
        null);
    if (!real || real === ctx.userId) throw notFound('Player');
    return { doc, real };
  }

  /** Blocks them everywhere and leaves the match: you never meet again. */
  async blockPlayer(ctx: TenantContext, roomId: string, body: unknown): Promise<{ ok: true }> {
    parse(MatchPersonRequestSchema, body);
    const { doc, real } = await this.person(ctx, roomId, body);
    await this.protection.block(ctx, real);
    if (this.inRoom(doc, ctx.userId) && (doc.status === 'active' || doc.status === 'lobby'))
      await this.games.apply(ctx.tenantId, roomId, ctx.userId, { action: 'leave' }, true);
    return { ok: true };
  }

  /** Goes to the moderators with what was written in the match. */
  async reportPlayer(ctx: TenantContext, roomId: string, body: unknown): Promise<{ ok: true }> {
    const req = parse(RoomReportRequestSchema, body);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    const { doc, real } = await this.person(ctx, roomId, req);
    const said = doc
      .match!.chat.filter((m) => m.by === real)
      .slice(-15)
      .map((m) => `“${m.text}”`)
      .join('\n');
    const details = [
      `Reported from a match in ${hubGameTitle(doc.game)} (player name: ${doc.match!.players[real]?.name ?? 'none'})`,
      req.details ? `They wrote: ${req.details}` : null,
      said ? `Messages of this player:\n${said}` : null,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1000);
    if (await this.people.isNetwork(ctx.tenantId))
      await this.moderation.report(ctx, {
        clientActionId: uuidOf(`report:${roomId}:${ctx.userId}:${real}:${req.reason}`),
        targetType: 'user',
        targetId: real,
        reason: REPORT_AS[req.reason],
        details,
      });
    else
      await this.db.for(ctx.tenantId).game_reports.insertOne({
        roomId,
        game: doc.game,
        reporterId: ctx.userId,
        userId: real,
        reason: req.reason,
        details,
        status: 'open',
        createdAt: new Date(),
        handledBy: null,
      });
    return { ok: true };
  }

  // ---------------------------------------------------------------- results

  private pairOf = (users: string[]) => [...users].sort().join(':');

  /** Have these two had fewer than RATED_PER_DAY rated matches in the last 24 hours? */
  private async mayRate(tenantId: string, users: string[]): Promise<boolean> {
    const had = await this.db.for(tenantId).game_meets.countDocuments({
      pair: this.pairOf(users),
      rated: true,
      at: { $gt: new Date(Date.now() - DAY_MS) },
    });
    return had < RATED_PER_DAY;
  }

  private async started(tenantId: string, doc: GameRoomDoc): Promise<void> {
    if (doc.match?.source === 'invite') return;
    const users = doc.seats;
    const t = this.db.for(tenantId);
    const pair = this.pairOf(users);
    const rated = !!doc.match?.rated && users.length === 2 && (await this.mayRate(tenantId, users));
    await t.game_meets
      .insertOne({
        roomId: doc._id,
        users,
        pair,
        game: doc.game,
        rated,
        at: new Date(),
        endedAt: null,
        winner: null,
        draw: false,
        change: {},
        cards: doc.match!.players,
      })
      .catch((e) => {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      });
    if (rated !== !!doc.match?.rated)
      await t.game_rooms.updateOne({ _id: doc._id }, { $set: { 'match.rated': rated } } as never);
  }

  private async finished(tenantId: string, doc: GameRoomDoc): Promise<void> {
    const r = doc.result;
    if (!r || doc.match?.source === 'invite') return;
    const t = this.db.for(tenantId);
    // Not played to an end: nobody won, and it isn't in anybody's history.
    if (r.unfinished) {
      await t.game_meets.updateOne({ roomId: doc._id }, { $set: { rated: false } });
      return;
    }
    const meet = await t.game_meets.findOneAndUpdate(
      { roomId: doc._id, endedAt: null },
      {
        $set: {
          endedAt: new Date(),
          winner: r.winners.length === 1 ? r.winners[0]! : null,
          winners: r.winners,
          draw: r.draw || !r.winners.length,
        },
      },
      { returnDocument: 'after' },
    );
    if (!meet?.rated || meet.users.length !== 2) return;
    const [a, b] = meet.users as [string, string];
    const change = await this.competition.rateMatch(
      tenantId,
      doc.game,
      doc._id,
      [a, b],
      meet.winner === a ? 1 : meet.winner === b ? 0 : 0.5,
    );
    await t.game_meets.updateOne({ roomId: doc._id }, { $set: { change } });
    await this.ranks.matchRated(tenantId, [a, b]);
    this.realtime.toUsers(tenantId, [a, b], 'games:changed', { scope: 'competition' });
  }

  /** Your matches: totals, per game, and the last ones with player names. */
  async history(ctx: TenantContext): Promise<MyMatches> {
    const t = this.db.for(ctx.tenantId);
    const [meets, ratings, all] = await Promise.all([
      t.game_meets
        .find({ users: ctx.userId, endedAt: { $ne: null } } as never, {
          sort: { at: -1 },
          limit: 50,
        })
        .toArray(),
      t.game_ratings.find({ userId: ctx.userId }, { sort: { games: -1 } }).toArray(),
      t.game_meets
        .aggregate<{ played: number; wins: number; draws: number }>([
          { $match: { users: ctx.userId, endedAt: { $ne: null } } },
          {
            $group: {
              _id: null,
              played: { $sum: 1 },
              wins: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $not: ['$draw'] },
                        {
                          $or: [
                            { $eq: ['$winner', ctx.userId] },
                            { $in: [ctx.userId, { $ifNull: ['$winners', []] }] },
                          ],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              draws: { $sum: { $cond: ['$draw', 1, 0] } },
            },
          },
        ])
        .toArray(),
    ]);
    const s = all[0] ?? { played: 0, wins: 0, draws: 0 };
    return {
      record: {
        played: s.played,
        wins: s.wins,
        draws: s.draws,
        losses: s.played - s.wins - s.draws,
      },
      games: ratings
        .filter((r) => MATCHABLE_IDS.has(r.game))
        .map((r) => ({ game: r.game, ...recordOf(r, this.ranks.rules().games) })),
      history: meets.map((m) => {
        const them = m.users.find((u) => u !== ctx.userId)!;
        const card = m.cards[them] ?? this.games.mask.madeUp(them);
        return {
          id: m._id,
          game: m.game,
          result: m.draw
            ? 'draw'
            : m.winner === ctx.userId || m.winners?.includes(ctx.userId)
              ? 'win'
              : 'loss',
          against:
            m.users.length > 2
              ? { name: `${m.users.length - 1} players`, avatar: card.avatar }
              : { name: card.name, avatar: card.avatar },
          players: m.users.length,
          ratingChange: m.change[ctx.userId] ?? null,
          at: m.at.toISOString(),
        };
      }),
    };
  }

  /** The best players of a game, by player name. */
  async top(ctx: TenantContext, game: string): Promise<{ rows: ArenaTopRow[] }> {
    await this.people.assertMayMeet(ctx, game);
    await this.games.assertGame(ctx, game);
    const t = this.db.for(ctx.tenantId);
    const rows = await t.game_ratings
      .find({ game, games: { $gte: 1 } }, { sort: { rating: -1, updatedAt: 1 }, limit: 60 })
      .toArray();
    const ids = rows.map((r) => r.userId);
    const hidden = new Set(
      (
        await t.game_prefs
          .find(
            { userId: { $in: ids }, 'prefs.leaderboards': false },
            { projection: { userId: 1 } },
          )
          .toArray()
      ).map((p) => p.userId),
    );
    const show = rows.filter((r) => !hidden.has(r.userId) || r.userId === ctx.userId).slice(0, 50);
    const cards = await this.people.cards(
      ctx.tenantId,
      show.map((r) => r.userId),
      null,
    );
    return {
      rows: show.map((r, i) => ({
        rank: i + 1,
        name: cards.get(r.userId)!.name,
        avatar: cards.get(r.userId)!.avatar,
        record: recordOf(r, this.ranks.rules().games),
        me: r.userId === ctx.userId,
      })),
    };
  }

  /** The people you can invite, with what they are doing now. */
  async friends(ctx: TenantContext): Promise<{ people: PlayFriend[]; notTakingInvites: number }> {
    const { people, notTakingInvites } = await this.games.invitable(ctx);
    const list = people.filter((p) => p.reason === 'connection' || p.reason === 'colleague');
    const ids = list.map((p) => p.userId);
    if (!ids.length) return { people: [], notTakingInvites };
    const t = this.db.for(ctx.tenantId);
    const now = Date.now();
    const [views, off, rooms] = await Promise.all([
      this.presence.viewsFor(ctx, ids),
      t.game_prefs
        .find({ userId: { $in: ids }, 'prefs.available': false }, { projection: { userId: 1 } })
        .toArray(),
      t.game_rooms
        .find(
          {
            memberIds: { $in: ids },
            status: 'active',
            activityAt: { $gt: new Date(now - 10 * 60_000).toISOString() },
          } as never,
          { projection: { game: 1, members: 1 }, limit: 200 },
        )
        .toArray(),
    ]);
    const busy = new Set(off.map((x) => x.userId));
    const order = { available: 0, playing: 1, online: 2, offline: 3 };
    return {
      notTakingInvites,
      people: list
        .map((p): PlayFriend => {
          const v = views.get(p.userId);
          // Only for those whose presence this person may see.
          const online = !!v?.status && v.status !== 'offline';
          const room = online
            ? rooms.find((r) =>
                r.members.some(
                  (m) =>
                    m.userId === p.userId &&
                    m.status === 'joined' &&
                    m.seenAt &&
                    now - Date.parse(m.seenAt) < MATCH_GONE_MS,
                ),
              )
            : undefined;
          return {
            userId: p.userId,
            displayName: p.displayName,
            avatarUrl: p.avatarUrl,
            state: room
              ? 'playing'
              : !online
                ? 'offline'
                : busy.has(p.userId) || v!.status === 'dnd' || v!.status === 'busy'
                  ? 'online'
                  : 'available',
            game: room?.game ?? null,
          };
        })
        .sort(
          (a, b) => order[a.state] - order[b.state] || a.displayName.localeCompare(b.displayName),
        ),
    };
  }
}

const REPORT_AS = {
  offensive: 'inappropriate',
  cheating: 'other',
  harassment: 'harassment',
  spam: 'spam',
  other: 'other',
} as const;
