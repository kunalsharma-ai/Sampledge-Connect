import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  RACE_KINDS,
  ROOM_RULES,
  WATCH_BOARDS,
  WATCH_GONE_MS,
  WatchCheerRequestSchema,
  anyGameById,
  isAccount,
  gameOpenIn,
  sectionOfGame,
  watchableGame,
  type HubGame,
  type WatchCheer,
  type WatchRow,
  type WatchView,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameRoomDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchPeople } from './match-people.js';

/** The result stays on a viewer's screen this long. */
const AFTER_MS = 2 * 60_000;
const SHOWN = 30;
/** The players hear of cheers this often at most, so nothing gets in their way. */
const CHEER_EVERY_MS = 1_500;
const KEEP_S = 3 * 3600;

/**
 * Watching a match (docs/multiplayer.md → Watching): public matches whose players all allow it.
 * A viewer gets a view of their own: seats with player names, a board only where nothing on it is
 * hidden, and never an id.
 */
@Injectable()
export class GameWatchService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly people: MatchPeople,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private viewers = (tenantId: string, roomId: string) => `gm:watch:${tenantId}:${roomId}`;
  private cheersKey = (tenantId: string, roomId: string) => `gm:cheer:${tenantId}:${roomId}`;

  /** A public match between accounts, in a game that can be shown. */
  private public(doc: GameRoomDoc) {
    return (
      !!doc.match &&
      (doc.match.source === 'random' || doc.match.source === 'open') &&
      doc.members.every((m) => isAccount(m) || !doc.seats.includes(m.userId)) &&
      watchableGame(anyGameById(doc.game) as HubGame | null)
    );
  }

  /** Of these people the ones who let others watch. */
  private async willing(tenantId: string, users: string[]): Promise<Set<string>> {
    const rows = await this.db
      .for(tenantId)
      .game_prefs.find({ userId: { $in: [...new Set(users)] }, 'prefs.watchable': true } as never, {
        projection: { userId: 1 },
      })
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }

  private face(doc: GameRoomDoc, u: string) {
    const c = doc.match?.players[u] ?? this.games.mask.madeUp(u);
    return { name: c.name, avatar: c.avatar };
  }
  private team = (doc: GameRoomDoc, u: string) =>
    doc.members.find((m) => m.userId === u)?.team ?? null;

  /** Matches going on now that you may watch. */
  async list(ctx: TenantContext, query: { section?: string }): Promise<{ matches: WatchRow[] }> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const mine = await this.people.assertMayMeet(ctx);
    const [rows, blocked] = await Promise.all([
      this.db
        .for(ctx.tenantId)
        .game_rooms.find(
          {
            status: 'active',
            'match.source': { $in: ['random', 'open'] },
            activityAt: { $gt: new Date(Date.now() - 10 * 60_000).toISOString() },
          } as never,
          { sort: { activityAt: -1 }, limit: 200, projection: { state: 0, 'match.chat': 0 } },
        )
        .toArray(),
      this.people.blocked(ctx.tenantId, ctx.userId),
    ]);
    const open = rows.filter((r) => {
      const s = sectionOfGame(r.game);
      return (
        this.public(r) &&
        mine.includes(s) &&
        (query.section !== 'games' && query.section !== 'brain' ? true : s === query.section) &&
        !r.seats.some((u) => u === ctx.userId || blocked.includes(u))
      );
    });
    const yes = await this.willing(
      ctx.tenantId,
      open.flatMap((r) => r.seats),
    );
    const show = open.filter((r) => r.seats.every((u) => yes.has(u))).slice(0, SHOWN);
    const counts = await Promise.all(show.map((r) => this.count(ctx.tenantId, r._id)));
    return {
      matches: show
        .map((r, i): WatchRow => ({
          roomId: r._id,
          game: r.game,
          mode: r.mode,
          players: r.seats.map((u) => ({ ...this.face(r, u), team: this.team(r, u) })),
          watching: counts[i]!,
          startedAt: r.startedAt ?? r.createdAt,
        }))
        .sort((a, b) => b.watching - a.watching || b.startedAt.localeCompare(a.startedAt)),
    };
  }

  private count(tenantId: string, roomId: string): Promise<number> {
    return this.redis.zcount(this.viewers(tenantId, roomId), Date.now() - WATCH_GONE_MS, '+inf');
  }

  private async load(ctx: TenantContext, roomId: string): Promise<GameRoomDoc> {
    const mine = await this.people.assertMayMeet(ctx);
    const doc = await this.db.for(ctx.tenantId).game_rooms.findOne({ _id: roomId });
    const fresh =
      doc?.status === 'active' ||
      (!!doc?.endedAt &&
        doc.status === 'finished' &&
        Date.now() - Date.parse(doc.endedAt) < AFTER_MS);
    if (
      !doc ||
      !fresh ||
      !this.public(doc) ||
      !gameOpenIn(mine, doc.game) ||
      doc.seats.includes(ctx.userId)
    )
      throw notFound('Match');
    const [yes, blocked] = await Promise.all([
      this.willing(ctx.tenantId, doc.seats),
      this.people.blocked(ctx.tenantId, ctx.userId),
    ]);
    // Asked every time: one of them can stop it in the middle of a match.
    if (!doc.seats.every((u) => yes.has(u)) || doc.seats.some((u) => blocked.includes(u)))
      throw new AppError('NOT_FOUND', 'This match can’t be watched any more');
    return doc;
  }

  /** The match now. Asking for it is what counts you as watching. */
  async view(ctx: TenantContext, roomId: string): Promise<WatchView> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    const key = this.viewers(ctx.tenantId, roomId);
    const now = Date.now();
    const before = await this.redis.zscore(key, ctx.userId);
    await this.redis
      .multi()
      .zadd(key, now, ctx.userId)
      .zremrangebyscore(key, '-inf', now - WATCH_GONE_MS)
      .expire(key, KEEP_S)
      .exec();
    const [watching, cheers] = await Promise.all([
      this.count(ctx.tenantId, roomId),
      this.redis.hgetall(this.cheersKey(ctx.tenantId, roomId)),
    ]);
    if (!before) this.news(ctx.tenantId, doc, watching, null);
    const rules = ROOM_RULES[doc.kind]!;
    const state = doc.state as never;
    const scores = doc.result?.scores
      ? doc.seats.map((u) => doc.result!.scores![u] ?? 0)
      : (rules.scores?.(state) ?? null);
    const turn = doc.status === 'active' ? rules.toMove(state) : [];
    const race = RACE_KINDS.includes(doc.kind);
    return {
      roomId,
      game: doc.game,
      kind: doc.kind,
      mode: doc.mode,
      status: doc.status as WatchView['status'],
      seats: doc.seats.map((u, i) => ({
        ...this.face(doc, u),
        team: this.team(doc, u),
        score: scores?.[i] ?? null,
        gone: doc.members.find((m) => m.userId === u)?.status !== 'joined',
        turn: !race && turn.includes(i),
        done: race && !turn.includes(i),
      })),
      teamNames: doc.teamNames,
      board: WATCH_BOARDS.includes(doc.kind) && doc.state !== null ? rules.view(state) : null,
      version: doc.version,
      winners: doc.result
        ? doc.result.winners.map((u) => doc.seats.indexOf(u)).filter((i) => i >= 0)
        : null,
      startedAt: doc.startedAt ?? doc.createdAt,
      watching,
      cheers: Object.fromEntries(Object.entries(cheers).map(([k, v]) => [k, Number(v)])),
      serverNow: now,
    };
  }

  async cheer(ctx: TenantContext, roomId: string, body: unknown): Promise<WatchView> {
    const { emoji } = parse(WatchCheerRequestSchema, body);
    await this.rateLimit.consume('game_match_chat', `${ctx.tenantId}:${ctx.userId}`);
    const doc = await this.load(ctx, roomId);
    const key = this.cheersKey(ctx.tenantId, roomId);
    await this.redis.multi().hincrby(key, emoji, 1).expire(key, KEEP_S).exec();
    if (
      doc.status === 'active' &&
      (await this.redis.set(`${key}:said`, '1', 'PX', CHEER_EVERY_MS, 'NX')) === 'OK'
    )
      this.news(ctx.tenantId, doc, await this.count(ctx.tenantId, roomId), emoji);
    return this.view(ctx, roomId);
  }

  private news(tenantId: string, doc: GameRoomDoc, watching: number, cheer: WatchCheer | null) {
    this.realtime.toUsers(
      tenantId,
      doc.members.filter((m) => isAccount(m) && m.status === 'joined').map((m) => m.userId),
      'game-match:watch',
      { roomId: doc._id, watching, cheer },
    );
  }
}
