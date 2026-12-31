import { describe, expect, it } from 'vitest';
import {
  applyRoomAction,
  HUB_GAME_BY_ID,
  newRoom,
  ROOM_RULES,
  type RoomRecord,
} from './games-hub.js';
import { DUELS, type BladeState } from './games-duels.js';
import { matchableGame } from './games-match.js';
import {
  DUEL_IDS,
  GRID,
  LIVE_BTN,
  LIVE_GAMES,
  LIVE_HZ,
  LIVE_MAX_MS,
  PUCK,
  RING,
  cleanLiveInput,
  gridStep,
  gridTrack,
  isDuel,
  BEAT,
  BEAT_BITS,
  CARD,
  beatNote,
  hexRead,
  paintTiles,
  liveBot,
  liveCreate,
  liveOut,
  livePack,
  liveStep,
  liveWinners,
  type FootballState,
  type BeatState,
  type CardsState,
  type HexState,
  type PaintState,
  type TugState,
  type BotsState,
  type GridState,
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
    const now = ([0, 1] as const).map((i) => liveBot(game, s, i, levels[i]!, was[i]!));
    const pads = now.map((p, i): LivePad => ({ ...p, hit: p.b & ~was[i]!.b }));
    was = now as [LiveInput, LiveInput];
    liveStep(game, s, pads);
    steps += 1;
    check(game, s);
  }
  return { s, steps };
}
/** A match for more than two, all played by the computer. */
function party(
  game: LiveGameId,
  seats: number,
  each: (s: LiveSim, n: number) => unknown = () => 0,
) {
  const s = liveCreate(game, { seats, track: seats });
  let was: LiveInput[] = Array.from({ length: seats }, () => NONE);
  let steps = 0;
  while (s.phase !== 'over' && steps < (LIVE_MAX_MS / 1000) * LIVE_HZ) {
    each(s, steps);
    const now = was.map((p, i) => liveBot(game, s, i, i % 2 ? 'hard' : 'medium', p));
    const pads = now.map((p, i): LivePad => ({ ...p, hit: p.b & ~was[i]!.b }));
    was = now;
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
  } else if (game === 'gridrivals') {
    for (const c of (s as GridState).c) {
      if (![c.x, c.y, c.a, c.v, c.en].every(Number.isFinite)) throw new Error('not a number');
      if (c.x < 0 || c.x > GRID.w || c.y < 0 || c.y > GRID.h) throw new Error('off the map');
    }
  } else if (game === 'lastbot') {
    for (const b of (s as BotsState).b)
      if (![b.x, b.y, b.vx, b.vy].every(Number.isFinite)) throw new Error('not a number');
  } else if (isDuel(game)) {
    const flat = (v: unknown): number[] =>
      typeof v === 'number'
        ? [v]
        : v && typeof v === 'object'
          ? Object.values(v).flatMap(flat)
          : [];
    const { won: _won, last: _last, ...rest } = s as unknown as Record<string, unknown>;
    if (!flat(rest).every(Number.isFinite)) throw new Error('not a number');
    // A screen joins two pictures by these places (live.ts), so they are always numbers.
    for (const p of DUELS[game].spots(s as never) as { x: number; y?: number }[])
      if (!Number.isFinite(p.x) || (p.y !== undefined && !Number.isFinite(p.y)))
        throw new Error('no place');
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
    // Cars roll on by themselves, so one of them is always further.
    if (g !== 'gridrivals') expect(s.won).toBeNull();
  });
  it.each(['gridrivals', 'lastbot'] as const)('%s: works for any number of players', (g) => {
    for (const seats of [3, 4, 6, 8]) {
      const { s } = party(g, seats);
      expect(s.phase).toBe('over');
      expect(s.score).toHaveLength(seats);
      expect(liveWinners(s).length).toBeGreaterThan(0);
      expect(JSON.stringify(livePack(s)).length).toBeLessThan(1_900);
    }
  });
  it.each(['gridrivals', 'lastbot'] as const)('%s: who goes never wins, the last one does', (g) => {
    const { s } = party(g, 4, (s, n) => n === 600 && liveOut(g, s, 2));
    expect(liveWinners(s)).not.toContain(2);
    const all = liveCreate(g, { seats: 3 });
    liveOut(g, all, 0);
    expect(all.phase).not.toBe('over');
    liveOut(g, all, 2);
    expect(all).toMatchObject({ phase: 'over', won: 1 });
  });
  it('grid rivals: places give the points, and a short cut is no lap', () => {
    const { s } = party('gridrivals', 4);
    expect([...s.score].sort()).toEqual([0, 1, 2, 3]);
    expect(s.score[s.won!]).toBe(3);
    const t = liveCreate('gridrivals', { seats: 2 }) as GridState;
    t.phase = 'play';
    // Backwards over the line and forwards again.
    const dots = gridTrack(0);
    for (const i of [2, 316, 2, 316, 2]) {
      Object.assign(t.c[0]!, { x: dots[i]!.x, y: dots[i]!.y, v: 0 });
      gridStep(t, []);
      gridStep(t, []);
    }
    expect(t.score[0]).toBe(0);
  });
  it('last bot: a dash sends the other one flying', () => {
    const s = liveCreate('lastbot', { seats: 2 }) as BotsState;
    s.phase = 'play';
    Object.assign(s.b[0]!, { x: 60, y: 0, cool: 0 });
    Object.assign(s.b[1]!, { x: 80, y: 0 });
    for (let i = 0; i < 60 && s.phase === 'play'; i++)
      liveStep('lastbot', s, [{ x: i < 12 ? 1 : 0, y: 0, b: LIVE_BTN.punch, hit: i ? 0 : LIVE_BTN.punch }]); // prettier-ignore
    expect(s.score).toEqual([1, 0]);
  });
  it('duels: the stick is held in, and every button gets through', () => {
    expect(cleanLiveInput('tankarena', { x: 9, y: -9, b: 255 })).toEqual({ x: 1, y: -1, b: 31 });
    expect(cleanLiveInput('bladeduel', { x: 0, y: NaN, b: 0 })).toBeNull();
  });
  it('blade duel: the parry beats the high cut, the low cut beats the parry', () => {
    const play = (mine: number, theirs: number, late: number) => {
      const s = liveCreate('bladeduel') as unknown as BladeState;
      s.phase = 'play';
      s.p[0]!.x = 85;
      s.p[1]!.x = 112;
      for (let n = 0; n < 40; n++)
        liveStep('bladeduel', s as never, [
          { ...NONE, hit: n === 0 ? mine : 0 },
          { ...NONE, hit: n === late ? theirs : 0 },
        ]);
      return s.p.map((p) => p.hp);
    };
    const { punch, bolt, guard } = LIVE_BTN;
    expect(play(punch, 0, 0)).toEqual([5, 4]);
    expect(play(punch, guard, 2)).toEqual([5, 5]);
    expect(play(bolt, guard, 2)).toEqual([5, 4]);
    expect(play(bolt, punch, 0)).toEqual([4, 5]);
  });
  it('tug titans: a pull on the beat moves the rope, one beside it makes you slip', () => {
    const pull = (at: number) => {
      const s = liveCreate('tugtitans') as unknown as TugState;
      s.phase = 'play';
      for (let n = 1; n <= at; n++)
        liveStep('tugtitans', s as never, [
          { ...NONE, hit: n === at ? LIVE_BTN.punch : 0 },
          { ...NONE, hit: 0 },
        ]);
      return s;
    };
    expect(pull(33).v).toBeLessThan(-5);
    expect(pull(10)).toMatchObject({ v: 0, p: [{ how: 0 }, {}] });
  });
  it('paint wars: the floor is packed without losing a tile, and goes on after a break', () => {
    const s = liveCreate('paintwars', { score: [30, 12] }) as unknown as PaintState;
    const t = paintTiles(s.g);
    expect(t.filter((x) => x === '#')).toHaveLength(20);
    expect(Math.round((t.filter((x) => x === '0').length / 396) * 100)).toBe(30);
    expect(Math.round((t.filter((x) => x === '1').length / 396) * 100)).toBe(12);
  });
  it('head football: a goal counts once, and they start again', () => {
    const s = liveCreate('headfootball') as unknown as FootballState;
    s.phase = 'play';
    Object.assign(s.b, { x: 180, y: 12, vx: 150, vy: 0 });
    Object.assign(s.p[1]!, { x: 60 });
    Object.assign(s.p[0]!, { x: 20 });
    for (let n = 0; n < 150; n++) liveStep('headfootball', s as never, []);
    expect(s.score).toEqual([1, 0]);
    expect(s.rest).toBe(0);
    expect(s.p[1]!.x).toBeGreaterThan(130);
  });
  it('hex empire: every number of soldiers survives the packing, and taking the castle ends it', () => {
    const s = liveCreate('hexempire', { track: 5 }) as unknown as HexState;
    s.phase = 'play';
    const men = (n: number) => hexRead(s.g)[n]!.men;
    const home = s.p[0]!.at;
    const seen = new Set<number>();
    for (let n = 0; n < 5_000; n++) {
      liveStep('hexempire', s as never, []);
      seen.add(men(home));
    }
    // One more at a time, none left out.
    expect([...seen].slice(0, 80)).toEqual(Array.from({ length: 80 }, (_, n) => n + 8));
    expect(new Set(s.g).has('\\')).toBe(false);
  });
  it('kingdom cards: arrows bring down a dragon, a mirror sends a knight home', () => {
    const s = liveCreate('kingdomcards') as unknown as CardsState;
    s.phase = 'play';
    s.p[0]!.q = [[CARD.dragon, 100]];
    s.p[1]!.q = [[CARD.arrows, 5]];
    for (let n = 0; n < 6; n++) liveStep('kingdomcards', s as never, []);
    expect(s.p[0]).toMatchObject({ q: [], hp: 28 });
    s.p[0]!.q = [[CARD.knight, 40]];
    s.p[1]!.q = [[CARD.mirror, 10]];
    for (let n = 0; n < 41; n++) liveStep('kingdomcards', s as never, []);
    expect([s.p[0]!.hp, s.p[1]!.hp]).toEqual([23, 30]);
  });
  it('kitchen rush: good cooks never block each other', () => {
    for (const track of [1013, 519, 25, 7, 1501]) {
      const s = liveCreate('kitchenrush', { track });
      let was: LiveInput[] = [NONE, NONE];
      for (let n = 0; n < 3_600; n++) {
        const now = was.map((p, i) => liveBot('kitchenrush', s, i, i ? 'impossible' : 'expert', p));
        liveStep('kitchenrush', s, now.map((p, i) => ({ ...p, hit: p.b & ~was[i]!.b }))); // prettier-ignore
        was = now;
      }
      expect(s.score[0]! + s.score[1]!).toBeGreaterThan(15);
    }
  });
  it('beat stage: a note on the line is perfect, one too many ends the run', () => {
    const s = liveCreate('beatstage', { track: 3 }) as unknown as BeatState;
    s.phase = 'play';
    const n = [6, 7, 8, 9, 10].find((x) => beatNote(3, x) >= 0)!;
    const bit = BEAT_BITS[beatNote(3, n)]!;
    const press = (at: number) => liveStep('beatstage', s as never, [{ ...NONE, b: at, hit: at }]);
    for (let k = 1; k < n * BEAT.half; k++) press(0);
    press(bit);
    expect(s.p[0]).toMatchObject({ points: 2, run: 1, how: 2 });
    press(bit);
    expect(s.p[0]).toMatchObject({ points: 2, run: 0, how: 0 });
  });
  // One test for each game: together they are too much work for one time limit.
  it.each([...DUEL_IDS])('%s: a stronger computer wins more often than the one below it', (g) => {
    const won = [0, 0, 0, 0].reduce((n, _, i) => {
      const strong = i % 2;
      const s = liveCreate(g);
      s.t = i * 1013;
      let was = [NONE, NONE];
      while (s.phase !== 'over' && s.t < 30_000) {
        const now = was.map((p, k) => liveBot(g, s, k, k === strong ? 'impossible' : 'medium', p));
        liveStep(
          g,
          s,
          now.map((p, k) => ({ ...p, hit: p.b & ~was[k]!.b })),
        );
        was = now;
      }
      return n + Number(s.won === strong);
    }, 0);
    expect(won, g).toBeGreaterThanOrEqual(3);
  });
  it('head football: the best computer does not lose to somebody who stands still', () => {
    for (let i = 0; i < 40; i++) {
      const me = i % 2;
      const s = liveCreate('headfootball', { score: [3, 3] });
      s.t = i * 97;
      let was = NONE;
      while (s.phase !== 'over' && s.t < 30_000) {
        const p = liveBot('headfootball', s, me, 'impossible', was);
        const go = { ...p, hit: p.b & ~was.b };
        const still = { ...NONE, hit: 0 };
        liveStep('headfootball', s, me ? [still, go] : [go, still]);
        was = p;
      }
      expect(s.won, `match ${i}`).toBe(me);
    }
  });
  it.each([...LIVE_GAMES])('%s: is small on the way', (g) => {
    expect(JSON.stringify(livePack(match(g, ['medium', 'medium']).s)).length).toBeLessThan(1_050);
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
