import { describe, expect, it } from 'vitest';
import {
  applyRoomAction,
  HUB_GAME_BY_ID,
  newRoom,
  ROOM_RULES,
  type RoomRecord,
} from './games-hub.js';
import { matchableGame } from './games-match.js';
import {
  LIVE_BTN,
  LIVE_GAMES,
  LIVE_HZ,
  LIVE_MAX_MS,
  PUCK,
  RING,
  cleanLiveInput,
  liveBot,
  liveCreate,
  livePack,
  liveStep,
  type LiveGameId,
  type LiveInput,
  type LivePad,
  type LiveSim,
  type PuckState,
  type RoboState,
} from './games-live.js';
import type { Difficulty } from './games-solo.js';

const NONE: LiveInput = { x: 0, y: 0, b: 0 };
function match(game: LiveGameId, levels: [Difficulty, Difficulty], from?: [number, number]) {
  const s = liveCreate(game, from ? { score: from } : {});
  let was: [LiveInput, LiveInput] = [NONE, NONE];
  let steps = 0;
  while (s.phase !== 'over' && steps < (LIVE_MAX_MS / 1000) * LIVE_HZ) {
    const now = ([0, 1] as const).map((i) => liveBot(game, s, i, levels[i], was[i]));
    const pads = now.map((p, i): LivePad => ({ ...p, hit: p.b & ~was[i]!.b }));
    was = now as [LiveInput, LiveInput];
    liveStep(game, s, pads);
    steps += 1;
    check(game, s);
  }
  return { s, steps };
}
/** Nothing leaves its place and nothing stops being a number. */
function check(game: LiveGameId, s: LiveSim) {
  if (game === 'puckclash') {
    const p = s as PuckState;
    const all = [p.puck.x, p.puck.y, p.puck.vx, p.puck.vy, ...p.m.flatMap((m) => [m.x, m.y])];
    if (!all.every(Number.isFinite)) throw new Error('not a number');
    if (p.puck.x < 0 || p.puck.x > PUCK.w) throw new Error(`puck out at ${p.puck.x}`);
    if (p.m[0]!.y < PUCK.h / 2 || p.m[1]!.y > PUCK.h / 2) throw new Error('over the middle');
  } else
    for (const r of (s as RoboState).r) {
      if (![r.x, r.y, r.hp, r.en].every(Number.isFinite)) throw new Error('not a number');
      if (r.x < RING.body || r.x > RING.w - RING.body || r.y < 0) throw new Error('out of ring');
      if (r.hp < 0 || r.en < 0 || r.en > RING.energy) throw new Error('power');
    }
}

describe('live games', () => {
  it.each(LIVE_GAMES)('%s: a match ends in time, and the same input gives the same match', (g) => {
    const one = match(g, ['medium', 'hard']);
    expect(one.s.phase).toBe('over');
    expect(one.steps / LIVE_HZ).toBeLessThan(200);
    expect(match(g, ['medium', 'hard']).s).toEqual(one.s);
  });
  it.each(LIVE_GAMES)('%s: a better computer wins, on either side', (g) => {
    expect(match(g, ['beginner', 'impossible']).s.won).toBe(1);
    expect(match(g, ['impossible', 'beginner']).s.won).toBe(0);
  });
  it.each(LIVE_GAMES)('%s: ends also when nobody does anything', (g) => {
    const s = liveCreate(g);
    let n = 0;
    while (s.phase !== 'over' && n++ < 400 * LIVE_HZ) liveStep(g, s, []);
    expect(s.phase).toBe('over');
    expect(s.won).toBeNull();
  });
  it('is small on the way', () => {
    for (const g of LIVE_GAMES)
      expect(JSON.stringify(livePack(match(g, ['medium', 'medium']).s)).length).toBeLessThan(900);
  });
  it('takes only what a player can send', () => {
    expect(cleanLiveInput('puckclash', { x: 1e9, y: -5, b: 3 })).toEqual({ x: 100, y: 0, b: 0 });
    expect(cleanLiveInput('roboring', { x: 9, y: 9, b: 255 })).toEqual({ x: 1, y: 0, b: 15 });
    expect(cleanLiveInput('roboring', { x: NaN, y: 0, b: 0 })).toBeNull();
    expect(cleanLiveInput('roboring', { x: '1', y: 0, b: 0 })).toBeNull();
    expect(cleanLiveInput('roboring', null)).toBeNull();
  });
  it('a mallet is never faster than a hand may be, wherever the finger jumps', () => {
    const s = liveCreate('puckclash') as PuckState;
    liveStep('puckclash', s, [{ x: 1, y: 160, b: 0, hit: 0 }]);
    expect(Math.hypot(s.m[0]!.x - 50, s.m[0]!.y - 135)).toBeLessThan(6);
  });
  it('robo ring: blocks take the power out of a punch, and three hits knock down', () => {
    const run = (guard: boolean) => {
      const s = liveCreate('roboring') as RoboState;
      s.phase = 'play';
      s.r[0]!.x = 90;
      s.r[1]!.x = 110;
      let down = false;
      for (let i = 0; i < 75; i++) {
        const b = i % 21 === 0 ? LIVE_BTN.punch : 0;
        liveStep('roboring', s, [
          { x: 1, y: 0, b, hit: b },
          { x: 0, y: 0, b: guard ? LIVE_BTN.guard : 0, hit: 0 },
        ]);
        down ||= s.r[1]!.act === 'down';
      }
      return { hp: s.r[1]!.hp, down };
    };
    expect(run(false)).toMatchObject({ down: true });
    expect(run(true).down).toBe(false);
    expect(run(true).hp).toBeGreaterThan(run(false).hp + 15);
  });
});

describe('live games in a room', () => {
  const room = (game: string): RoomRecord => {
    const g = HUB_GAME_BY_ID[game]!;
    const now = new Date(1_000_000);
    const r = newRoom({
      game: g,
      mode: 'two',
      hostId: 'a',
      visibility: 'public',
      invite: [],
      settings: g.settings ?? {},
      max: 2,
      teamNames: ['1', '2'],
      title: null,
      seed: 1,
      now,
    });
    return applyRoomAction(r, 'b', { action: 'join' }, now).room;
  };
  const report = { scores: [3, 1], left: 100, over: false, winners: [], reason: '' };
  it('strangers can meet in them', () => {
    for (const g of LIVE_GAMES) expect(matchableGame(HUB_GAME_BY_ID[g])).toBe(true);
  });
  it('only the server says how it stands', () => {
    const r = room('puckclash');
    expect(r.status).toBe('active');
    expect(
      () =>
      applyRoomAction(r, 'a', { action: 'move', move: { ...report, over: true, winners: [0] } }, new Date(1_001_000)), // prettier-ignore
    ).toThrow();
    const mid = applyRoomAction(r, 'a', { action: 'tick' }, new Date(1_001_000), { live: report }); // prettier-ignore
    expect(mid.room.status).toBe('active');
    expect(ROOM_RULES.live!.view(mid.room.state as never)).toMatchObject({ scores: [3, 1] });
    const end = applyRoomAction(mid.room, 'a', { action: 'tick' }, new Date(1_002_000), {
      live: { ...report, over: true, winners: [0], reason: 'x' },
    });
    expect(end.room.status).toBe('finished');
    expect(end.room.result!.winners).toEqual([r.seats[0]]);
  });
  it('nobody’s turn runs out, and a lost server ends it on the points', () => {
    let r = applyRoomAction(room('roboring'), 'a', { action: 'tick' }, new Date(1_001_000), { live: report }).room; // prettier-ignore
    r = { ...r, turnMs: 60_000 };
    r = applyRoomAction(r, 'a', { action: 'tick' }, new Date(1_100_000)).room;
    expect(r.status).toBe('active');
    r = applyRoomAction(r, 'a', { action: 'tick' }, new Date(1_000_000 + LIVE_MAX_MS + 1)).room;
    expect(r.status).toBe('finished');
    expect(r.result!.winners).toEqual([r.seats[0]]);
  });
  it('who leaves loses', () => {
    const r = applyRoomAction(room('roboring'), 'a', { action: 'tick' }, new Date(1_001_000), { live: { ...report, scores: [1, 0] } }).room; // prettier-ignore
    const end = applyRoomAction(r, r.seats[0]!, { action: 'leave' }, new Date(1_002_000)).room;
    expect(end.result!.winners).toEqual([r.seats[1]]);
  });
});
