import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  BATTLE_SIZES,
  BRAIN_GAMES,
  HUB_GAMES,
  MatchVoteRequestSchema,
  QuickBattleRequestSchema,
  ROOM_CODE_CHARS,
  ROOM_CODE_LENGTH,
  battleGame,
  roomGame,
  sectionOfGame,
  teamGame,
  type HubGame,
  type RoomView,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameRoomDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GameMatchService } from './game-match.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchPeople } from './match-people.js';

/** A Battle Room that never fills closes after this. */
const LOBBY_MS = 30 * 60_000;
/** For people who named no game and played none: known by everybody and quick to begin. */
const FIRST = ['quickmath', 'ludo', 'quiz', 'brain-quickcalc'];
const ALL = [...HUB_GAMES, ...BRAIN_GAMES] as HubGame[];
type Wish = { game: string | null; mode: 'group' | 'teams'; max: number };

/**
 * Battle Rooms for three and more, or two against two (docs/multiplayer.md → Battle Rooms). A
 * place in a room is taken with the room's version, so two people never get the same one, and the
 * waiting, the start and who left are the shared room rules (`armBattle`).
 */
@Injectable()
export class GameBattleService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly match: GameMatchService,
    private readonly people: MatchPeople,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** One press: into the fullest room that fits, else a new one that others are put into. */
  async quick(ctx: TenantContext, body: unknown): Promise<RoomView> {
    const req = parse(QuickBattleRequestSchema, body);
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const sections = await this.people.assertMayMeet(ctx, req.game ?? undefined);
    if (req.section && !sections.includes(req.section))
      throw forbidden('This section is switched off');
    const mode = req.teams ? ('teams' as const) : ('group' as const);
    const fits = (g: HubGame) =>
      (req.teams ? teamGame(g) : battleGame(g)) && g.players.max >= req.size;
    if (req.game) {
      const { game } = await this.games.assertGame(ctx, req.game);
      if (!fits(game))
        throw new AppError(
          'VALIDATION_FAILED',
          `${game.title} can’t be played ${req.teams ? 'in teams' : `by ${req.size}`}`,
        );
    }
    const at = req.game ? [sectionOfGame(req.game)] : req.section ? [req.section] : sections;
    const wish: Wish = { game: req.game, mode, max: req.size };
    // Pressed twice, or on a second device: the room they already wait in.
    const mine = (await this.waiting(ctx.tenantId, wish)).find(
      (r) => this.match.inRoom(r, ctx.userId) && at.includes(sectionOfGame(r.game)),
    );
    if (mine) return this.games.view(mine, ctx.userId);
    await this.match.stop(ctx.tenantId, ctx.userId);
    const found = await this.into(ctx, wish, at);
    if (found) return this.games.view(found, ctx.userId);

    const game = req.game
      ? (await this.games.assertGame(ctx, req.game)).game
      : await this.anyGame(ctx, fits, at);
    if (!game) throw new AppError('CONFLICT', 'No game is open for this many players');
    await this.games.assertLiveRoom(game);
    await this.rateLimit.consume('game_create', `${ctx.tenantId}:${ctx.userId}`);
    await this.match.leaveLobbies(ctx.tenantId, ctx.userId);
    const doc = await this.create(ctx, game, wish, {
      clientId: req.clientId,
      settings: req.difficulty ? { difficulty: req.difficulty } : {},
      fill: true,
      ready: false,
    });
    void this.match
      .ask(
        ctx.tenantId,
        ctx.userId,
        game.id,
        sections,
        await this.people.blocked(ctx.tenantId, ctx.userId),
        doc._id,
      )
      .catch(() => undefined);
    return this.games.view(doc, ctx.userId);
  }

  /**
   * "Still here" in a room. Two who pressed at the same moment each got their own: the one alone in
   * the later room moves over to the earlier one. Whoever is alone also moves to a room where others
   * are together already, even a later one: they stay, so nobody would ever come to the earlier one.
   */
  async here(ctx: TenantContext, roomId: string): Promise<RoomView> {
    const view = await this.match.stillHere(ctx, roomId);
    if (view.status !== 'lobby' || !view.battle?.fill) return view;
    if (view.members.filter((m) => m.status === 'joined').length !== 1) return view;
    if (!view.members.some((m) => m.userId === ctx.userId && m.status === 'joined')) return view;
    const better = (r: GameRoomDoc) =>
      r.members.filter((m) => m.status === 'joined').length > 1 ||
      r.createdAt < view.createdAt ||
      (r.createdAt === view.createdAt && r._id < roomId);
    const moved = await this.into(
      ctx,
      { game: view.game, mode: view.mode as Wish['mode'], max: view.max },
      [sectionOfGame(view.game)],
      better,
      view.battle.ready.includes(ctx.userId),
    );
    return moved ? this.games.view(moved, ctx.userId) : view;
  }

  /** The host of a private room lets others in: free places go to whoever presses Quick battle. */
  async fill(ctx: TenantContext, roomId: string): Promise<RoomView> {
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.match.mine(ctx, roomId);
    const { game } = await this.games.assertGame(ctx, doc.game);
    if (!roomGame(game, true))
      throw new AppError('VALIDATION_FAILED', `${game.title} is played with people you know`);
    if (!BATTLE_SIZES.some((n) => n === doc.max))
      throw new AppError('VALIDATION_FAILED', 'Other players join rooms for 3, 4, 6 or 8');
    const out = await this.games.apply(
      ctx.tenantId,
      roomId,
      ctx.userId,
      { action: 'fill' },
      false,
      { open: true },
      { 'match.listed': true, 'match.source': 'open' },
    );
    return this.games.view(out ?? doc, ctx.userId);
  }

  /** Play again with more than two: the first one opens the next room, everybody else joins it. */
  async vote(ctx: TenantContext, roomId: string, body: unknown): Promise<RoomView> {
    const { what } = parse(MatchVoteRequestSchema, body);
    const doc = await this.match.mine(ctx, roomId);
    if (doc.seats.length <= 2 || doc.match!.source === 'invite' || what !== 'again')
      return this.match.vote(ctx, roomId, body);
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    if (!doc.seats.includes(ctx.userId) || !this.match.inRoom(doc, ctx.userId))
      throw forbidden('You left this game');
    if (doc.status !== 'finished') throw new AppError('CONFLICT', 'Finish this game first');
    const t = this.db.for(ctx.tenantId);
    const id = newId();
    // One next room, however many press at once.
    let cur =
      (await t.game_rooms.findOneAndUpdate(
        { _id: roomId, 'match.nextRoomId': null } as never,
        { $set: { 'match.nextRoomId': id }, $addToSet: { 'match.again': ctx.userId } } as never,
        { returnDocument: 'after' },
      )) ?? null;
    if (cur) {
      try {
        const { game } = await this.games.assertGame(ctx, doc.game);
        await this.people.assertMayMeet(ctx, doc.game);
        await this.match.leaveLobbies(ctx.tenantId, ctx.userId);
        await this.create(
          ctx,
          game,
          { game: doc.game, mode: doc.mode === 'teams' ? 'teams' : 'group', max: doc.max },
          {
            id,
            clientId: `again:${roomId}`,
            settings: doc.settings,
            fill: !!doc.battle?.fill,
            ready: true,
          },
        );
      } catch (e) {
        await t.game_rooms.updateOne(
          { _id: roomId, 'match.nextRoomId': id } as never,
          { $set: { 'match.nextRoomId': null }, $pull: { 'match.again': ctx.userId } } as never,
        );
        throw e;
      }
    } else {
      cur = await this.match.mine(ctx, roomId);
      const next = await this.arrives(ctx.tenantId, cur.match!.nextRoomId!);
      if (!next) throw new AppError('CONFLICT', 'The next game has already closed');
      if (!this.match.inRoom(next, ctx.userId)) await this.match.enter(ctx, next, true);
      cur =
        (await t.game_rooms.findOneAndUpdate(
          { _id: roomId },
          { $addToSet: { 'match.again': ctx.userId } } as never,
          { returnDocument: 'after' },
        )) ?? cur;
    }
    this.games.broadcast(ctx.tenantId, cur);
    return this.games.view(cur, ctx.userId);
  }

  /** The next room is named a moment before it is there. */
  private async arrives(tenantId: string, id: string): Promise<GameRoomDoc | null> {
    for (let i = 0; i < 20; i++) {
      const r = await this.db.for(tenantId).game_rooms.findOne({ _id: id });
      if (r) return r;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return null;
  }

  /** Battle Rooms that wait for players, the fullest first. */
  private async waiting(tenantId: string, w: Wish): Promise<GameRoomDoc[]> {
    const rows = await this.db
      .for(tenantId)
      .game_rooms.find(
        {
          'battle.fill': true,
          status: 'lobby',
          mode: w.mode,
          max: w.max,
          ...(w.game ? { game: w.game } : {}),
        } as never,
        { sort: { createdAt: 1 }, limit: 100 },
      )
      .toArray();
    const n = (r: GameRoomDoc) => r.members.filter((m) => m.status === 'joined').length;
    return rows
      .filter((r) => (r.battle?.until ?? 0) > Date.now())
      .sort((a, b) => n(b) - n(a) || (a.createdAt < b.createdAt ? -1 : 1));
  }

  private async into(
    ctx: TenantContext,
    w: Wish,
    sections: string[],
    only: (r: GameRoomDoc) => boolean = () => true,
    ready = false,
  ): Promise<GameRoomDoc | null> {
    const rooms = (await this.waiting(ctx.tenantId, w)).filter(
      (r) =>
        only(r) && sections.includes(sectionOfGame(r.game)) && !this.match.inRoom(r, ctx.userId),
    );
    let tries = 0;
    for (const r of rooms) {
      if (r.members.some((m) => m.userId === ctx.userId && m.status === 'removed')) continue;
      if (tries++ >= 12) break;
      try {
        return await this.match.enter(ctx, r, ready);
      } catch (e) {
        // Full by now, gone, or with somebody they don't meet: the next one.
        if (!(e instanceof AppError)) throw e;
      }
    }
    return null;
  }

  private async anyGame(
    ctx: TenantContext,
    fits: (g: HubGame) => boolean,
    sections: string[],
  ): Promise<HubGame | null> {
    const ok = ALL.filter((g) => fits(g) && sections.includes(sectionOfGame(g.id)));
    const known = FIRST.map((id) => ok.find((g) => g.id === id)).filter((g) => !!g);
    for (const g of [...known, ...ok]) {
      try {
        const { game } = await this.games.assertGame(ctx, g.id);
        if (fits(game)) return game;
      } catch {
        // Switched off here.
      }
    }
    return null;
  }

  private async create(
    ctx: TenantContext,
    game: HubGame,
    w: Wish,
    o: {
      id?: string;
      clientId: string;
      settings: Record<string, unknown>;
      fill: boolean;
      ready: boolean;
    },
  ): Promise<GameRoomDoc> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = Array.from(
        { length: ROOM_CODE_LENGTH },
        () => ROOM_CODE_CHARS[randomInt(ROOM_CODE_CHARS.length)],
      ).join('');
      try {
        const doc = await this.games.createMatchRoom(ctx.tenantId, ctx.userId, {
          ...(o.id ? { id: o.id } : {}),
          clientId: o.clientId,
          game,
          mode: w.mode,
          settings: o.settings,
          max: w.max,
          match: await this.match.block(
            ctx.tenantId,
            [ctx.userId],
            o.fill ? 'open' : 'code',
            code,
            o.fill,
          ),
          lobbyMs: LOBBY_MS,
          battle: { fill: o.fill, ready: o.ready },
        });
        void this.match.lobbyChanged(ctx.tenantId).catch(() => undefined);
        return doc;
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      }
    }
    throw new AppError('CONFLICT', 'Try again');
  }
}
