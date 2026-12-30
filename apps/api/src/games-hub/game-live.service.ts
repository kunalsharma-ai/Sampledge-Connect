import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  LIVE_HZ,
  LIVE_SILENT_MS,
  LIVE_SNAP_HZ,
  LIVE_STEP_MS,
  LIVE_WAIT_MS,
  cleanLiveInput,
  liveCreate,
  livePack,
  liveReason,
  liveStep,
  type LiveInput,
  type LiveInputMessage,
  type LivePad,
  type LiveRoomState,
  type LiveSim,
  type LiveSimReport,
} from '@sampledge/contracts';
import { TenantDb, newId } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { GamesHubService } from './games-hub.service.js';

/** The game's own "Get ready" runs under the end of the match's 3, 2, 1. */
const UNDER_COUNT_MS = 1_200;
const LOCK_MS = 3_500;
const LOCK_EVERY_MS = 1_000;
/** Not here: asked again after this long, so a wrong room can't keep the database busy. */
const AWAY_MS = 1_500;
/** The clock is written down this often, so another process can go on from there. */
const SAVE_MS = 8_000;
/** A match has really begun after this long. */
const BEGUN_MS = 3_000;
/** The end stays on the screens for a moment. */
const LINGER_MS = 1_500;
const SNAP_EVERY = LIVE_HZ / LIVE_SNAP_HZ;
/** After a stall the game goes on from where it was: it never runs faster to catch up. */
const MAX_STEPS = 12;

interface Hand {
  now: LiveInput | null;
  /** Buttons pressed since the last step, also when they are up again. */
  hit: number;
  n: number;
  at: number;
  /** How long the others have waited for this one, over the whole game. */
  waited: number;
}
interface Table {
  tenantId: string;
  roomId: string;
  users: [string, string];
  room: LiveRoomState;
  s: LiveSim;
  hands: [Hand, Hand];
  /** Nothing moves before this: the 3, 2, 1 of the match is on the screens. */
  from: number;
  steps: number;
  last: number;
  carry: number;
  savedAt: number;
  saved: string;
  lockAt: number;
  saving: boolean;
  /** The result, until it is written. */
  end: LiveSimReport | null;
  endAt: number;
  done: boolean;
}

/**
 * Runs the live games (docs/games-live.md). Every game runs on ONE API process: the first that
 * hears from a player and gets the lock. The others hand their players' inputs on to it. Players
 * send only what their hands do; where everything is, and who scored, is worked out here.
 */
@Injectable()
export class GameLiveService implements OnModuleInit, BeforeApplicationShutdown {
  private readonly log = new Logger('GameLiveService');
  private readonly me = newId();
  private readonly tables = new Map<string, Table>();
  /** Rooms this process does not run, until when that is taken for granted. */
  private readonly away = new Map<string, { until: number; forward: boolean }>();
  private readonly opening = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private off: (() => void) | null = null;
  private closing = false;

  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit() {
    this.off = this.realtime.onLiveInput((t, u, m, forwarded) => this.input(t, u, m, forwarded));
  }

  async beforeApplicationShutdown() {
    this.closing = true;
    this.off?.();
    if (this.timer) clearInterval(this.timer);
    // Written down and let go, so another process takes over at once.
    await Promise.allSettled(
      [...this.tables.values()].map(async (g) => {
        await this.save(g, true);
        await this.unlock(g);
      }),
    );
    this.tables.clear();
  }

  private key = (tenantId: string, roomId: string) => `${tenantId}:${roomId}`;
  private lockKey = (g: { tenantId: string; roomId: string }) =>
    `gl:own:${this.key(g.tenantId, g.roomId)}`;

  private input(tenantId: string, userId: string, m: LiveInputMessage, forwarded: boolean) {
    if (this.closing) return;
    const k = this.key(tenantId, m.roomId);
    const g = this.tables.get(k);
    if (g) {
      const hand = g.hands[g.users.indexOf(userId)];
      if (!hand) return;
      // The last device that plays counts: a second one starts its count again.
      const c = cleanLiveInput(g.room.game, m);
      if (!c) return;
      hand.hit |= c.b & ~(hand.now?.b ?? 0);
      hand.now = c;
      hand.n = m.n;
      hand.at = Date.now();
      return;
    }
    // Only the process with the player's connection asks around.
    if (forwarded) return;
    const a = this.away.get(k);
    if (a && a.until > Date.now()) {
      if (a.forward) this.realtime.forwardLiveInput(tenantId, userId, m);
      return;
    }
    if (this.opening.has(k)) return;
    this.opening.add(k);
    void this.open(tenantId, m.roomId, userId)
      .then((r) => {
        if (r === 'here') this.away.delete(k);
        else this.away.set(k, { until: Date.now() + AWAY_MS, forward: r === 'elsewhere' });
      })
      .catch((e) => this.log.warn(`live game ${m.roomId} did not open: ${String(e)}`))
      .finally(() => {
        this.opening.delete(k);
        if (this.away.size > 5_000) this.away.clear();
      });
  }

  private async open(
    tenantId: string,
    roomId: string,
    userId: string,
  ): Promise<'here' | 'elsewhere' | 'none'> {
    const doc = await this.db.for(tenantId).game_rooms.findOne({ _id: roomId });
    if (doc?.kind !== 'live' || doc.status !== 'active' || !doc.seats.includes(userId))
      return 'none';
    const lock = await this.redis.set(
      this.lockKey({ tenantId, roomId }),
      this.me,
      'PX',
      LOCK_MS,
      'NX',
    );
    if (lock !== 'OK') return 'elsewhere';
    // Read again under the lock: the one before may just have written the score.
    const now = await this.db.for(tenantId).game_rooms.findOne({ _id: roomId });
    if (now?.status !== 'active' || this.closing) {
      await this.unlock({ tenantId, roomId });
      return 'none';
    }
    const room = now.state as LiveRoomState;
    const at = Date.now();
    const from = Math.max(at, Date.parse(now.startedAt ?? '') - UNDER_COUNT_MS || 0);
    const hand = (): Hand => ({ now: null, hit: 0, n: 0, at: from, waited: 0 });
    this.tables.set(this.key(tenantId, roomId), {
      tenantId,
      roomId,
      users: [now.seats[0]!, now.seats[1]!],
      room,
      s: liveCreate(room.game, { score: [...room.scores] as [number, number], left: room.left }),
      hands: [hand(), hand()],
      from,
      steps: 0,
      last: performance.now(),
      carry: 0,
      // Written down soon after the start: from then on leaving is losing.
      savedAt: from - SAVE_MS + BEGUN_MS,
      saved: room.scores.join(),
      lockAt: at,
      saving: false,
      end: null,
      endAt: 0,
      done: false,
    });
    this.timer ??= setInterval(() => this.run(), LIVE_STEP_MS);
    return 'here';
  }

  private run() {
    for (const g of this.tables.values())
      try {
        this.turn(g);
      } catch (e) {
        this.log.error(`live game ${g.roomId} stopped: ${String(e)}`);
        this.drop(g);
      }
    if (!this.tables.size && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private turn(g: Table) {
    if (g.done) return;
    const t = performance.now();
    const passed = t - g.last;
    g.last = t;
    const at = Date.now();
    if (at - g.lockAt > LOCK_EVERY_MS) {
      g.lockAt = at;
      void this.hold(g);
    }
    if (g.end) {
      if (!g.saving) void this.save(g);
      if (at - g.endAt > LINGER_MS && g.saved === 'over') this.drop(g);
      return;
    }

    if (at < g.from) {
      g.steps += 1;
      if (g.steps % 12 === 0) this.show(g);
      return;
    }

    // Somebody's hands are gone: everything stands still for a while, then they lose.
    const silent = g.hands.findIndex((h) => !h.now || at - h.at > LIVE_SILENT_MS);
    if (silent >= 0) {
      g.carry = 0;
      for (const h of g.hands) if (!h.now || at - h.at > LIVE_SILENT_MS) h.waited += passed;
      const out = g.hands.findIndex((h) => h.waited > LIVE_WAIT_MS);
      if (out >= 0) return this.lost(g, out);
      g.steps += 1;
      if (g.steps % 12 === 0) this.show(g, silent);
      // They may have left the game itself.
      if (g.steps % (2 * LIVE_HZ) === 0) void this.check(g);
      return;
    }

    g.carry = Math.min(g.carry + passed, MAX_STEPS * LIVE_STEP_MS);
    while (g.carry >= LIVE_STEP_MS && g.s.phase !== 'over') {
      g.carry -= LIVE_STEP_MS;
      const pads = g.hands.map((h): LivePad => ({ ...h.now!, hit: h.hit }));
      for (const h of g.hands) h.hit = 0;
      liveStep(g.room.game, g.s, pads);
      g.steps += 1;
      if (g.steps % SNAP_EVERY === 0) this.show(g);
    }
    if (g.s.phase === 'over') {
      this.finish(g, {
        scores: [...g.s.score],
        left: 0,
        over: true,
        winners: g.s.won === null ? [] : [g.s.won],
        reason: liveReason(g.room.game, g.s),
      });
      return;
    }
    if (!g.saving && (g.s.score.join() !== g.saved || at - g.savedAt > SAVE_MS)) void this.save(g);
  }

  private show(g: Table, waiting = -1) {
    this.realtime.toPlayers(g.tenantId, g.users, {
      roomId: g.roomId,
      s: livePack(g.s),
      n: [g.hands[0].n, g.hands[1].n],
      wait:
        waiting < 0
          ? null
          : { seat: waiting, ms: Math.max(0, Math.round(LIVE_WAIT_MS - g.hands[waiting]!.waited)) },
    });
  }

  private lost(g: Table, seat: number) {
    // Both gone: the score stands.
    const both = g.hands.every((h) => !h.now || Date.now() - h.at > LIVE_SILENT_MS);
    const [a, b] = g.s.score;
    const winners = !both ? [1 - seat] : a === b ? [] : [a > b ? 0 : 1];
    this.finish(g, {
      scores: [...g.s.score],
      left: 0,
      over: true,
      winners,
      reason: 'lost the connection',
    });
  }

  private finish(g: Table, end: LiveSimReport) {
    g.end = end;
    g.endAt = Date.now();
    this.show(g);
    if (!g.saving) void this.save(g);
  }

  /** The score goes to the room, and through it to its result, rankings and points. */
  private async save(g: Table, last = false) {
    if ((g.saving && !last) || g.saved === 'over') return;
    g.saving = true;
    const end = g.end;
    const scores = [...g.s.score];
    const live: LiveSimReport = end ?? {
      scores,
      left: g.s.left,
      over: false,
      winners: [],
      reason: '',
    };
    try {
      const doc = await this.games.apply(
        g.tenantId,
        g.roomId,
        g.users[0],
        { action: 'tick' },
        true,
        { live },
      );
      if (doc) {
        g.savedAt = Date.now();
        g.saved = end ? 'over' : scores.join();
        if (doc.status !== 'active' && !end) this.drop(g);
      }
    } catch (e) {
      this.log.warn(`live game ${g.roomId} not saved: ${String(e)}`);
    } finally {
      g.saving = false;
    }
  }

  private async check(g: Table) {
    const doc = await this.db
      .for(g.tenantId)
      .game_rooms.findOne({ _id: g.roomId }, { projection: { status: 1 } })
      .catch(() => undefined);
    if (doc !== undefined && doc?.status !== 'active') this.drop(g);
  }

  /** Still ours? Another process may have it after a long stall here. */
  private async hold(g: Table) {
    const ok = await this.redis
      .eval(
        "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('pexpire',KEYS[1],ARGV[2]) end return redis.call('set',KEYS[1],ARGV[1],'PX',ARGV[2],'NX') and 1 or 0",
        1,
        this.lockKey(g),
        this.me,
        LOCK_MS,
      )
      .catch(() => 1);
    if (!Number(ok) && !g.done) {
      g.done = true;
      this.tables.delete(this.key(g.tenantId, g.roomId));
    }
  }

  private drop(g: Table) {
    if (g.done) return;
    g.done = true;
    this.tables.delete(this.key(g.tenantId, g.roomId));
    void this.unlock(g);
  }

  private async unlock(g: { tenantId: string; roomId: string }) {
    await this.redis
      .eval(
        "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
        1,
        this.lockKey(g),
        this.me,
      )
      .catch(() => undefined);
  }
}
