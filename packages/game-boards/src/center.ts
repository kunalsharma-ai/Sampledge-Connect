/** The flat pictures and controls of the Gaming Center games, eleven here and three in explore.ts (docs/games-center.md). */
import {
  ARCHERY,
  BRICK,
  BUBBLE,
  FLY,
  KEY,
  MAZE,
  PARK,
  RANGE,
  SPACE,
  STACK,
  TAP,
  TICKS_PER_SEC,
  archeryFace,
  archeryNeed,
  archerySway,
  bayAt,
  brickAt,
  brickHalf,
  bubbleMisses,
  bubblePath,
  bubbleXY,
  dronePlace,
  flyCourse,
  flyGateY,
  mazeMap,
  mazeXY,
  parkLot,
  parkLots,
  parkSecs,
  rangeNeed,
  rangeSize,
  rangeX,
  spaceBoss,
  spaceWaves,
  stackGoal,
  stackX,
  tapNeed,
  tapXY,
  timingGoal,
  timingHalf,
  type ArcheryState,
  type BrickState,
  type BubbleState,
  type CenterGameId,
  type ChaseState,
  type FlyState,
  type GameRun,
  type ParkState,
  type RangeState,
  type SpaceState,
  type StackState,
  type TapState,
  type TimingState,
} from '@sampledge/contracts';
import { ARROWS, bar, chips, hint } from './action.js';
import { explorePainters } from './explore.js';
import {
  H,
  W,
  cloud,
  disc,
  hills,
  lerp,
  oval,
  rr,
  sky,
  text,
  type Ctx,
  type Sparks,
} from './kit.js';
import { getLook } from './look.js';
import type { Painter } from './realtime.js';

const TAU = Math.PI * 2;
const int = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
const lives = (n: number) => '❤️'.repeat(Math.max(0, Math.min(5, n))) || '0';
const blinks = (s: GameRun) => s.tick < s.safe && s.tick % 12 < 6;
const LEFT_RIGHT = { ArrowLeft: KEY.left, a: KEY.left, ArrowRight: KEY.right, d: KEY.right };
const SIDES: Painter<GameRun>['pad'] = [
  ['◀', 'Left', KEY.left, 'left'],
  ['▶', 'Right', KEY.right, 'left'],
];
const FOUR: Painter<GameRun>['pad'] = [
  ['◀', 'Left', KEY.left, 'left'],
  ['▶', 'Right', KEY.right, 'left'],
  ['▲', 'Up', KEY.up, 'left'],
  ['▼', 'Down', KEY.down, 'left'],
];
const goes = (bit: number) => ({ go: bit === KEY.left ? 'left' : bit === KEY.right ? 'right' : bit === KEY.down ? 'down' : 'up' }); // prettier-ignore
/** A ball with light on it. */
function ball(c: Ctx, x: number, y: number, r: number, fill: string) {
  disc(c, x, y, r, fill);
  disc(c, x - r * 0.3, y - r * 0.35, r * 0.32, 'rgba(255,255,255,.6)');
}
const stars = (c: Ctx, time: number, n = 60) => {
  for (let i = 0; i < n; i++) {
    const x = (i * 137.5) % W;
    const y = (i * 89.3 + (getLook().calm ? 0 : time * 0.012 * (1 + (i % 3)))) % H;
    disc(c, x, y, 0.8 + (i % 3) * 0.5, `rgba(255,255,255,${0.35 + (i % 4) * 0.15})`);
  }
};
const said = (sp: Sparks, words: string, fill = '#fde047', y = 200) => sp.label(W / 2, y, words, fill); // prettier-ignore

// ------------------------------------------------------------- Brick Breaker

const BRICKS = ['#f472b6', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#818cf8', '#c084fc'];
const DROPS: Record<string, [string, string]> = {
  wide: ['↔', '#22c55e'],
  slow: ['🐢', '#0ea5e9'],
  multi: ['⚪', '#f59e0b'],
  heart: ['❤', '#e11d48'],
  double: ['⏫', '#f59e0b'],
  shield: ['🛡️', '#0ea5e9'],
};
const drop = (c: Ctx, k: string, x: number, y: number) => {
  disc(c, x, y, 15, DROPS[k]![1]);
  disc(c, x, y, 12, 'rgba(255,255,255,.18)');
  text(c, DROPS[k]![0], x, y + 1, 15);
};
const brick = (): Painter<BrickState> => ({
  label: 'Brick Breaker',
  mood: 'happy',
  keys: LEFT_RIGHT,
  pad: SIDES as never,
  point: ({ x }) => ({ x: int(x, 800) }),
  fx(e, sp) {
    if (e.k === 'coin') sp.burst(e.x, e.y, ['#fde047', '#fff', '#f472b6'], 9, 130);
    else if (e.k === 'magnet') said(sp, 'Wide paddle!');
    else if (e.k === 'slow') said(sp, 'Slow ball', '#7dd3fc');
    else if (e.k === 'double') said(sp, 'Three balls!');
    else if (e.k === 'heart') said(sp, '+1 life', '#fda4af');
    else if (e.k === 'hurt') said(sp, 'Lost it!', '#fca5a5', 380);
  },
  draw({ c, s, p, k, sparks, dt }) {
    sky(c, ['#1e1b4b', '#312e81', '#0f172a']);
    rr(c, 0, 64, W, 3, 0, 'rgba(255,255,255,.25)');
    for (const [i, hp] of s.bricks.entries()) {
      if (!hp) continue;
      const o = brickAt(i);
      const fill = BRICKS[Math.floor(i / BRICK.cols) % BRICKS.length]!;
      rr(c, o.x + 2, o.y + 2, BRICK.w - 4, BRICK.h - 4, 5, fill);
      rr(c, o.x + 5, o.y + 4, BRICK.w - 10, 4, 2, 'rgba(255,255,255,.4)');
      if (hp > 1) {
        // One more line for every hit it still takes.
        for (let n = 1; n < hp; n++) rr(c, o.x + 10, o.y + 9 + n * 4, BRICK.w - 20, 2, 1, 'rgba(15,23,42,.55)'); // prettier-ignore
      }
    }
    for (const o of s.drops) drop(c, o.k, o.x, o.y);
    const x = lerp(p.x, s.x, k);
    const half = brickHalf(s);
    rr(c, x - half, BRICK.paddle, half * 2, 13, 7, s.wide ? '#4ade80' : '#e2e8f0');
    rr(c, x - half + 8, BRICK.paddle + 3, half * 2 - 16, 3, 2, 'rgba(15,23,42,.25)');
    if (!s.balls.length && !s.over) ball(c, x, BRICK.paddle - 9, BRICK.r, '#f8fafc');
    for (const [i, b] of s.balls.entries()) {
      const q = p.balls.length === s.balls.length ? p.balls[i]! : b;
      ball(c, lerp(q.x, b.x, k), lerp(q.y, b.y, k), BRICK.r, '#f8fafc');
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [String(s.bricks.filter(Boolean).length), 'bricks left'], [lives(s.lives), 'lives']], [String(Math.ceil(BRICK.time - s.tick / TICKS_PER_SEC)), 'seconds']); // prettier-ignore
    if (s.tick < 130) hint(c, 'Move with ◀ ▶ or your finger. Keep the ball in the air.', 330);
  },
});

// ------------------------------------------------------------- Bubble Shooter

/** Every colour has its own mark, so nobody needs to tell colours apart. */
const BUBBLES: [string, string][] = [
  ['#ef4444', '●'],
  ['#3b82f6', '▲'],
  ['#22c55e', '■'],
  ['#eab308', '★'],
  ['#a855f7', '◆'],
  ['#f97316', '✚'],
];
function bubble(c: Ctx, x: number, y: number, colour: number, r = 17) {
  const [fill, mark] = BUBBLES[colour - 1]!;
  ball(c, x, y, r, fill);
  text(c, mark, x, y + 1, r * 0.8, 'rgba(255,255,255,.85)');
}
const bubbles = (): Painter<BubbleState> => ({
  label: 'Bubble Shooter',
  mood: 'calm',
  keys: LEFT_RIGHT,
  pad: SIDES as never,
  point: ({ x, y }) => ({ x: int(x, 800), y: int(y, 500) }),
  lift: { fire: 1 },
  moves: [
    { label: '🔄', name: 'Swap the two bubbles', keys: ['s', 'ArrowDown'], act: () => ({ swap: 1 }) },
    { label: 'Shoot', name: 'Shoot', keys: [' ', 'Enter', 'ArrowUp'], act: () => ({ fire: 1 }), main: true },
  ], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'coin' || e.k === 'gem') sp.burst(e.x, e.y, ['#fff', '#fde047', '#7dd3fc'], 14);
    if (e.k === 'fall') sp.label(e.x, 220, `${e.y} fell down!`, '#fde047');
    if (e.k === 'wave') said(sp, 'A new row!', '#fca5a5');
  },
  draw({ c, s, sparks, dt }) {
    sky(c, ['#0c4a6e', '#155e75', '#134e4a']);
    rr(c, BUBBLE.left - 6, 60, 570, 434, 16, 'rgba(255,255,255,.07)');
    const end = BUBBLE.top + BUBBLE.end * BUBBLE.row - 12;
    c.setLineDash([8, 8]);
    c.strokeStyle = 'rgba(248,113,113,.7)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(BUBBLE.left, end);
    c.lineTo(BUBBLE.left + 558, end);
    c.stroke();
    c.setLineDash([]);
    for (const [i, v] of s.grid.entries()) {
      if (!v) continue;
      const o = bubbleXY(s, i);
      bubble(c, o.x, o.y, v);
    }
    if (!s.fly && !s.over) {
      const { path } = bubblePath(s, s.ax, s.ay);
      for (let i = 3; i < path.length; i += 3)
        disc(c, path[i]![0], path[i]![1], 2.6, 'rgba(255,255,255,.6)');
    }
    const dx = s.ax - BUBBLE.x;
    const dy = Math.min(s.ay - BUBBLE.y, -Math.abs(dx) * 0.16 - 1);
    c.save();
    c.translate(BUBBLE.x, BUBBLE.y);
    c.rotate(Math.atan2(dx, -dy));
    rr(c, -13, -44, 26, 46, 10, '#94a3b8');
    rr(c, -8, -40, 6, 36, 3, 'rgba(255,255,255,.35)');
    c.restore();
    disc(c, BUBBLE.x, BUBBLE.y, 25, '#334155');
    bubble(c, BUBBLE.x, BUBBLE.y, s.now);
    text(c, 'next', BUBBLE.x + 74, BUBBLE.y - 22, 12, 'rgba(255,255,255,.8)');
    bubble(c, BUBBLE.x + 74, BUBBLE.y + 4, s.next, 13);
    if (s.fly) {
      const at = s.fly.path[Math.min(s.fly.step, s.fly.path.length - 1)]!;
      bubble(c, at[0], at[1], s.fly.colour);
    }
    // Shots left until the next row comes.
    if (s.rows) {
      for (let i = 0; i < bubbleMisses(s.difficulty); i++)
        disc(c, 730, 470 - i * 18, 6, i < s.misses ? '#fde047' : 'rgba(255,255,255,.2)');
      text(c, `${s.rows} rows to come`, 730, 490, 11);
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [String(s.grid.filter(Boolean).length), 'bubbles left']], [String(Math.ceil(BUBBLE.time - s.tick / TICKS_PER_SEC)), 'seconds']); // prettier-ignore
    if (s.tick < 160) hint(c, 'Aim with your finger and let go. Three alike pop.', 330);
  },
});

// ------------------------------------------------------------- Maze Chase

const WISPS = ['#f472b6', '#38bdf8', '#fb923c', '#a3e635'];
const mx = (v: number) => MAZE.left + v * MAZE.cell + MAZE.cell / 2;
const my = (v: number) => MAZE.top + v * MAZE.cell + MAZE.cell / 2;
const chase = (): Painter<ChaseState> => ({
  label: 'Maze Chase',
  mood: 'fast',
  keys: ARROWS,
  tap: goes,
  swipe: true,
  pad: FOUR as never,
  fx(e, sp) {
    if (e.k === 'shield') said(sp, 'Catch the wisps!');
    else if (e.k === 'stomp') sp.burst(mx(e.x), my(e.y), ['#fff', '#a5b4fc', '#fde047'], 16);
    else if (e.k === 'hurt') said(sp, 'Caught!', '#fca5a5');
  },
  draw({ c, s, p, k, time, sparks, dt }) {
    sky(c, ['#0b1026', '#1e1b4b']);
    const m = mazeMap(s.seed, 'easy');
    for (const [i, open] of m.open.entries()) {
      const [x, y] = [i % MAZE.cols, Math.floor(i / MAZE.cols)];
      const [px, py] = [MAZE.left + x * MAZE.cell, MAZE.top + y * MAZE.cell];
      if (!open) {
        rr(c, px + 1, py + 1, MAZE.cell - 2, MAZE.cell - 2, 9, '#3730a3');
        rr(c, px + 5, py + 5, MAZE.cell - 10, 5, 3, 'rgba(165,180,252,.35)');
      } else if (!s.got.includes(i)) {
        if (m.gems.includes(i)) disc(c, mx(x), my(y), 8 + Math.sin(time / 180) * 1.5, '#fde047');
        else disc(c, mx(x), my(y), 3.4, '#e0e7ff');
      }
    }
    for (const [i, w] of s.wisps.entries()) {
      const [a, b] = [mazeXY(p.wisps[i] ?? w), mazeXY(w)];
      const near = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1;
      const [x, y] = near ? [mx(lerp(a.x, b.x, k)), my(lerp(a.y, b.y, k))] : [mx(b.x), my(b.y)];
      const scared = s.power > 0;
      const late = s.power < 100 && s.power % 16 < 8;
      c.globalAlpha = w.rest ? 0.5 : 1;
      const fill = scared && !late ? '#6366f1' : WISPS[i]!;
      c.beginPath();
      c.arc(x, y - 1, 13, Math.PI, 0);
      const wave = Math.sin(time / 110 + i) * 2;
      c.lineTo(x + 13, y + 12 + wave);
      c.quadraticCurveTo(x + 6, y + 4, x, y + 12 - wave);
      c.quadraticCurveTo(x - 6, y + 4, x - 13, y + 12 + wave);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      for (const e of [-5, 5]) {
        disc(c, x + e, y - 2, 4, '#fff');
        disc(c, x + e + w.dx * 1.5, y - 2 + w.dy * 1.5, 2, '#0f172a');
      }
      c.globalAlpha = 1;
    }
    if (!blinks(s)) {
      const [a, b] = [mazeXY(p.me), mazeXY(s.me)];
      const near = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1;
      const [x, y] = near ? [mx(lerp(a.x, b.x, k)), my(lerp(a.y, b.y, k))] : [mx(b.x), my(b.y)];
      // A little lamp robot.
      const glow = c.createRadialGradient(x, y, 4, x, y, 46);
      glow.addColorStop(0, 'rgba(253,224,71,.35)');
      glow.addColorStop(1, 'rgba(253,224,71,0)');
      c.fillStyle = glow;
      c.fillRect(x - 46, y - 46, 92, 92);
      rr(c, x - 12, y - 11, 24, 23, 8, '#fbbf24');
      rr(c, x - 8, y - 6, 16, 10, 5, '#0f172a');
      disc(c, x - 3 + s.me.dx * 2, y - 1 + s.me.dy * 2, 2.2, '#67e8f9');
      disc(c, x + 4 + s.me.dx * 2, y - 1 + s.me.dy * 2, 2.2, '#67e8f9');
      rr(c, x - 1, y - 18, 2, 7, 1, '#fbbf24');
      disc(c, x, y - 18, 3, '#fde047');
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const all = mazeMap(s.seed, 'easy').lights;
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${all}`, 'lights'], [lives(s.lives), 'lives']], [String(s.power ? Math.ceil(s.power / TICKS_PER_SEC) : Math.ceil(MAZE.time - s.tick / TICKS_PER_SEC)), s.power ? 'power' : 'seconds']); // prettier-ignore
    if (s.tick < 160) hint(c, 'Collect every light. Swipe or use the arrow keys.', 478);
  },
});

// ------------------------------------------------------------- Space Defender

function drone(c: Ctx, x: number, y: number, fill: string, tough: boolean, wave: number) {
  oval(c, x, y + 3, 19, 9, fill);
  oval(c, x, y - 4, 10, 9, '#bae6fd');
  oval(c, x - 3, y - 7, 3, 3, 'rgba(255,255,255,.8)');
  for (const q of [-12, 0, 12]) disc(c, x + q, y + 5, 2, wave % 2 ? '#fde047' : '#fff');
  if (tough) {
    c.strokeStyle = '#f8fafc';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(x, y, 22, 15, 0, 0, TAU);
    c.stroke();
  }
}
const space = (): Painter<SpaceState> => ({
  label: 'Space Defender',
  mood: 'fast',
  keys: LEFT_RIGHT,
  pad: SIDES as never,
  point: ({ x }) => ({ x: int(x, 800) }),
  fx(e, sp) {
    if (e.k === 'stomp') sp.burst(e.x, e.y, ['#fde047', '#fb923c', '#fff'], 13);
    else if (e.k === 'wave') said(sp, `Wave ${e.x}`, '#fff');
    else if (e.k === 'double') said(sp, 'Double beam!');
    else if (e.k === 'shield') said(sp, 'Shield ready', '#7dd3fc');
    else if (e.k === 'block') said(sp, 'Shield!', '#7dd3fc');
    else if (e.k === 'heart') said(sp, '+1 life', '#fda4af');
    else if (e.k === 'hurt') said(sp, 'Hit!', '#fca5a5', 360);
  },
  draw({ c, s, p, k, time, sparks, dt }) {
    sky(c, ['#020617', '#0f172a', '#1e1b4b']);
    stars(c, time);
    // The planet to defend.
    disc(c, W / 2, H + 880, 920, '#0e7490');
    disc(c, W / 2, H + 890, 920, '#164e63');
    const boss = spaceBoss(s);
    const same = p.from === s.from;
    for (const [i, hp] of s.drones.entries()) {
      if (!hp) continue;
      const [b, a] = [dronePlace(s, i), same ? dronePlace(p, i) : dronePlace(s, i)];
      const [x, y] = [lerp(a.x, b.x, k), lerp(a.y, b.y, k)];
      if (!boss) {
        drone(c, x, y, ['#f472b6', '#a78bfa', '#34d399', '#fb923c'][Math.floor(i / 8) % 4]!, hp > 1, s.tick >> 4); // prettier-ignore
        continue;
      }
      oval(c, x, y + 8, 62, 24, '#7c3aed');
      oval(c, x, y - 6, 34, 26, '#c4b5fd');
      oval(c, x, y + 10, 62, 9, '#4c1d95');
      for (let q = -2; q < 3; q++) disc(c, x + q * 22, y + 12, 4, (s.tick >> 3) % 5 === q + 2 ? '#fde047' : '#f9a8d4'); // prettier-ignore
      rr(c, x - 50, y - 48, 100, 7, 4, 'rgba(255,255,255,.2)');
      rr(c, x - 50, y - 48, Math.max(6, (100 * hp) / full(s)), 7, 4, '#f87171');
    }
    for (const o of s.shots) rr(c, o.x - 2, o.y - 8, 4, 16, 2, '#67e8f9');
    for (const b of s.bolts) {
      disc(c, b.x, b.y, 7, 'rgba(251,113,133,.4)');
      disc(c, b.x, b.y, 4, '#fecdd3');
    }
    for (const o of s.drops) drop(c, o.k, o.x, o.y);
    if (!blinks(s)) {
      const x = lerp(p.x, s.x, k);
      const y = SPACE.y;
      if (!getLook().calm) oval(c, x, y + 21, 5, 9 + Math.sin(time / 40) * 3, '#fb923c');
      c.beginPath();
      c.moveTo(x, y - 24);
      c.lineTo(x + 24, y + 16);
      c.lineTo(x + 8, y + 11);
      c.lineTo(x - 8, y + 11);
      c.lineTo(x - 24, y + 16);
      c.closePath();
      c.fillStyle = '#e2e8f0';
      c.fill();
      oval(c, x, y - 4, 5, 9, '#38bdf8');
      if (s.shield) {
        c.strokeStyle = '#7dd3fc';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, y - 2, 32, 0, TAU);
        c.stroke();
      }
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [String(s.coins), 'drones'], [lives(s.lives), 'lives']], [`${s.wave}/${spaceWaves(s.difficulty)}`, 'wave']); // prettier-ignore
    if (s.tick < 140) hint(c, 'You shoot by yourself. Move and stay clear of the pink bolts.', 370);
  },
});
let most = 1;
/** The mothership's hits when it came. */
function full(s: SpaceState) {
  most = s.tick - s.from < 3 ? s.drones[0]! : Math.max(most, s.drones[0]!);
  return most;
}

// ------------------------------------------------------------- Tap Flyer

const flyer = (): Painter<FlyState> => ({
  label: 'Tap Flyer',
  mood: 'happy',
  keys: {},
  pad: [],
  press: () => ({ go: 'flap' }),
  moves: [{ label: 'Flap', name: 'Flap', keys: [' ', 'Enter', 'ArrowUp', 'w'], act: () => ({ go: 'flap' }), main: true }], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'coin') sp.burst(FLY.x, e.y, ['#fde047', '#fff'], 9, 120);
    else if (e.k === 'hurt') said(sp, 'Bump!', '#fca5a5');
  },
  draw({ c, s, p, k, time, tick, sparks, dt }) {
    const d = lerp(p.d, s.d, k);
    sky(c, ['#7dd3fc', '#e0f2fe', '#fef3c7']);
    for (let i = 0; i < 6; i++) cloud(c, ((((i * 190 - d * 0.25) % 1100) + 1100) % 1100) - 120, 100 + ((i * 67) % 130), 0.9 + (i % 3) * 0.3); // prettier-ignore
    hills(c, d * 0.4, 400, 130, '#86efac');
    hills(c, d * 0.7 + 90, 440, 90, '#4ade80');
    const course = flyCourse(s.seed, s.difficulty);
    for (const [i, g] of course.gates.entries()) {
      const x = g.x - d;
      if (x < -80 || x > W + 80) continue;
      const y = flyGateY(g, tick);
      const half = FLY.wide / 2;
      for (const [top, end, cap] of [[FLY.top - 60, y - course.gap / 2, y - course.gap / 2 - 20], [y + course.gap / 2, FLY.floor, y + course.gap / 2]] as const) {
        rr(c, x - half + 5, top, FLY.wide - 10, Math.max(0, end - top), 4, '#a16207');
        rr(c, x - half + 11, top, 9, Math.max(0, end - top), 3, 'rgba(255,255,255,.25)');
        rr(c, x - half, cap, FLY.wide, 20, 7, '#ca8a04');
      }
      if (!s.stars.includes(i)) text(c, '⭐', x, y + Math.sin(time / 250 + i) * 4, 24);
    } // prettier-ignore
    rr(c, 0, FLY.floor, W, H - FLY.floor, 0, '#65a30d');
    for (let x = -((d % 40) + 40); x < W; x += 40) rr(c, x, FLY.floor, 22, 6, 3, '#a3e635');
    if (!blinks(s)) {
      const y = lerp(p.y, s.y, k);
      c.save();
      c.translate(FLY.x, y);
      c.rotate(Math.max(-0.5, Math.min(0.9, s.vy / 700)));
      // A round little bird with a paper wing.
      oval(c, 0, 0, 19, 16, '#f97316');
      oval(c, 4, 5, 11, 9, '#ffedd5');
      const wing = getLook().calm ? 0 : Math.sin(time / (s.vy < 0 ? 40 : 110)) * 8;
      c.beginPath();
      c.moveTo(-4, -2);
      c.lineTo(-24, -8 + wing);
      c.lineTo(-10, 7);
      c.closePath();
      c.fillStyle = '#c2410c';
      c.fill();
      disc(c, 9, -5, 4.5, '#fff');
      disc(c, 10.5, -5, 2.2, '#0f172a');
      c.beginPath();
      c.moveTo(17, -2);
      c.lineTo(28, 2);
      c.lineTo(17, 6);
      c.fillStyle = '#facc15';
      c.fill();
      c.restore();
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const course = flyCourse(s.seed, s.difficulty);
    chips(c, [[String(s.pts), 'points'], [String(s.coins), 'stars'], [lives(s.lives), 'lives']], [`${s.gate}/${course.gates.length}`, 'gates']); // prettier-ignore
    bar(c, s.d / course.goal);
    if (!s.on) hint(c, 'Tap the picture or press Space to flap. Fly through the gaps.', 478);
  },
});

// ------------------------------------------------------------- Stack Tower

const floorHue = (n: number) => `hsl(${(200 + n * 14) % 360} 72% 58%)`;
const tower = (): Painter<StackState> => ({
  label: 'Stack Tower',
  mood: 'calm',
  keys: {},
  pad: [],
  press: () => ({ go: 'drop' }),
  moves: [{ label: 'Drop', name: 'Drop the block', keys: [' ', 'Enter', 'ArrowDown', 's'], act: () => ({ go: 'drop' }), main: true }], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'gem') {
      sp.burst(e.x, 330, ['#fff', '#fde047', '#7dd3fc'], 16);
      sp.label(e.x, 300, e.y > 1 ? `Perfect × ${e.y}` : 'Perfect!', '#fde047');
    } else if (e.k === 'hurt') said(sp, 'Missed!', '#fca5a5');
  },
  draw({ c, s, tick, sparks, dt }) {
    // The sky gets darker the higher you build.
    const up = s.coins / stackGoal(s.difficulty);
    sky(c, up < 0.5 ? ['#38bdf8', '#bae6fd', '#fef9c3'] : up < 0.8 ? ['#6366f1', '#f0abfc', '#fed7aa'] : ['#0f172a', '#312e81', '#7e22ce']); // prettier-ignore
    if (up >= 0.8) stars(c, 0, 40);
    else
      for (let i = 0; i < 4; i++) cloud(c, 90 + i * 200, 110 + ((i * 53) % 110) + s.coins * 5, 1);
    const base = 344;
    const n = s.blocks.length;
    const slab = (x: number, w: number, y: number, hue: string) => {
      rr(c, x, y, w, STACK.h - 1, 5, hue);
      rr(c, x, y + STACK.h - 9, w, 8, 4, 'rgba(15,23,42,.22)');
      rr(c, x + 5, y + 4, Math.max(0, w - 10), 4, 2, 'rgba(255,255,255,.45)');
      for (let q = x + 14; q < x + w - 14; q += 24) rr(c, q, y + 11, 10, 8, 2, 'rgba(255,255,255,.55)'); // prettier-ignore
    };
    for (const [i, b] of s.blocks.entries()) slab(b.x, b.w, base + (n - 1 - i) * STACK.h, floorHue(s.coins - (n - 1 - i))); // prettier-ignore
    const foot = base + n * STACK.h;
    if (foot < H) rr(c, 0, foot, W, H - foot, 0, '#65a30d');
    if (s.cut && s.tick - s.cut.at < 45) {
      const t = s.tick - s.cut.at;
      c.globalAlpha = 1 - t / 45;
      slab(s.cut.x, s.cut.w, base + t * t * 0.09, floorHue(s.coins));
      c.globalAlpha = 1;
    }
    if (!s.over) {
      const w = s.blocks.at(-1)!.w;
      const x = stackX(s, tick);
      c.strokeStyle = 'rgba(15,23,42,.45)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x + w / 2, 62);
      c.lineTo(x + w / 2, base - STACK.h - 26);
      c.stroke();
      slab(x, w, base - STACK.h - 26, floorHue(s.coins + 1));
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [lives(s.lives), 'lives']], [`${s.coins}/${stackGoal(s.difficulty)}`, 'floors']); // prettier-ignore
    if (s.coins === 0 && s.tick < 300)
      hint(c, 'Tap to drop the block when it is over the tower.', 478);
  },
});

// ------------------------------------------------------------- Quick Tap

const quick = (): Painter<TapState> => ({
  label: 'Quick Tap',
  mood: 'fast',
  keys: ARROWS,
  tap: goes,
  pad: [],
  press({ x, y }) {
    const [cx, cy] = [Math.floor((x - TAP.left) / TAP.w), Math.floor((y - TAP.top) / TAP.h)];
    return cx < 0 || cy < 0 || cx >= TAP.cols || cy >= TAP.rows
      ? null
      : { hit: cy * TAP.cols + cx };
  },
  moves: [{ label: '', name: 'Tap here', keys: [' ', 'Enter'], act: (s) => ({ hit: s.cur }), main: true }], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'coin' || e.k === 'gem')
      sp.burst(e.x, e.y, ['#fde047', '#fff', '#f472b6'], e.k === 'gem' ? 20 : 11); // prettier-ignore
    else if (e.k === 'hurt') sp.label(e.x, e.y, 'Not that one!', '#fca5a5');
  },
  draw({ c, s, tick, sparks, dt }) {
    sky(c, ['#4c1d95', '#7e22ce', '#be185d']);
    for (let i = 0; i < TAP.cols * TAP.rows; i++) {
      const p = tapXY(i);
      oval(c, p.x, p.y + 26, 48, 24, 'rgba(15,23,42,.45)');
      oval(c, p.x, p.y + 23, 42, 18, 'rgba(15,23,42,.55)');
      if (i === s.cur) {
        c.strokeStyle = 'rgba(255,255,255,.55)';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(p.x, p.y + 26, 52, 28, 0, 0, TAU);
        c.stroke();
      }
    }
    for (const o of s.things) {
      const p = tapXY(o.i);
      const t = (tick - o.at) / (o.til - o.at);
      // Up quickly, down at the end.
      const size = Math.max(0, Math.min(1, t * 8, (1 - t) * 6));
      if (!size) continue;
      const y = p.y + 14 - size * 14;
      const r = 32 * size;
      if (o.k === 'bomb') {
        disc(c, p.x, y, r, '#1f2937');
        disc(c, p.x - r * 0.3, y - r * 0.3, r * 0.25, 'rgba(255,255,255,.4)');
        rr(c, p.x - 4, y - r - 7, 8, 10, 3, '#9ca3af');
        disc(c, p.x + 3, y - r - 10, 5, '#fb923c');
        text(c, '✖', p.x, y + 2, 26 * size, '#f87171');
      } else {
        disc(c, p.x, y, r, o.k === 'gold' ? '#f59e0b' : '#22c55e');
        disc(c, p.x, y, r * 0.82, o.k === 'gold' ? '#fde047' : '#86efac');
        text(c, '★', p.x, y + 2, 34 * size, o.k === 'gold' ? '#b45309' : '#15803d');
      }
      c.strokeStyle = 'rgba(255,255,255,.8)';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, 1 - t));
      c.stroke();
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const left = Math.max(0, Math.ceil(TAP.secs - s.tick / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${tapNeed(s.difficulty)}`, 'hits'], [lives(s.lives), 'lives']], [String(left), 'seconds', left < 10]); // prettier-ignore
    if (s.tick < 120) hint(c, 'Tap the stars before they go. Leave the ones with ✖.', 480);
  },
});

// ------------------------------------------------------------- Timing Challenge

const RING = { x: 400, y: 275, r: 158 };
const angle = (p: number) => p * TAU - Math.PI / 2;
const timer = (): Painter<TimingState> => ({
  label: 'Timing Challenge',
  mood: 'fast',
  keys: {},
  pad: [],
  press: () => ({ go: 'stop' }),
  moves: [{ label: 'Stop', name: 'Stop the hand', keys: [' ', 'Enter'], act: () => ({ go: 'stop' }), main: true }], // prettier-ignore
  fx(e, sp, s) {
    if (e.k === 'gem') {
      sp.burst(RING.x, RING.y, ['#fde047', '#fff'], 20, 210);
      sp.label(RING.x, RING.y - 60, 'Perfect!', '#fde047');
    } else if (e.k === 'coin')
      sp.label(RING.x, RING.y - 60, s.chain > 4 ? 'Great!' : 'Good', '#86efac');
    else if (e.k === 'hurt') sp.label(RING.x, RING.y - 60, 'Missed', '#fca5a5');
  },
  draw({ c, s, p, k, sparks, dt }) {
    sky(c, ['#042f2e', '#134e4a', '#0f172a']);
    const arc = (from: number, to: number, r: number, wide: number, fill: string) => {
      c.strokeStyle = fill;
      c.lineWidth = wide;
      c.beginPath();
      c.arc(RING.x, RING.y, r, from, to);
      c.stroke();
    };
    disc(c, RING.x, RING.y, RING.r + 30, 'rgba(255,255,255,.05)');
    arc(0, TAU, RING.r, 34, 'rgba(255,255,255,.14)');
    const half = timingHalf(s);
    arc(angle(s.zone - half), angle(s.zone + half), RING.r, 34, '#22c55e');
    arc(angle(s.zone - half / 3), angle(s.zone + half / 3), RING.r, 34, '#fde047');
    let d = s.p - p.p;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    const a = angle(p.p + d * k);
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    c.strokeStyle = '#f8fafc';
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(RING.x + ca * 96, RING.y + sa * 96);
    c.lineTo(RING.x + ca * (RING.r + 22), RING.y + sa * (RING.r + 22));
    c.stroke();
    c.lineCap = 'butt';
    disc(c, RING.x, RING.y, 82, '#115e59');
    text(c, String(timingGoal(s.difficulty) - s.coins), RING.x, RING.y - 6, 58);
    text(c, 'to go', RING.x, RING.y + 34, 16, '#99f6e4');
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [lives(s.lives), 'lives']], [String(s.chain), 'in a row']); // prettier-ignore
    if (s.tick < 160) hint(c, 'Stop the hand in the green. Yellow is perfect.', 478);
  },
});

// ------------------------------------------------------------- Parking Challenge

const PAINT = ['#ef4444', '#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#64748b', '#ec4899'];
function car(c: Ctx, x: number, y: number, turn: number, fill: string, mine = false) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  const [l, w] = [PARK.carL, PARK.carW];
  rr(c, -l / 2 + 3, -w / 2 + 4, l, w, 8, 'rgba(0,0,0,.25)');
  for (const [a, b] of [[-17, -1], [15, -1], [-17, 1], [15, 1]]) rr(c, a! - 5, (b! * w) / 2 - 3, 10, 6, 2, '#0f172a'); // prettier-ignore
  rr(c, -l / 2, -w / 2, l, w, 8, fill);
  rr(c, -13, -w / 2 + 3, 24, w - 6, 5, 'rgba(255,255,255,.3)');
  rr(c, 7, -w / 2 + 4, 7, w - 8, 3, '#0f172a');
  rr(c, -17, -w / 2 + 5, 5, w - 10, 2, '#0f172a');
  for (const q of [-1, 1]) {
    disc(c, l / 2 - 3, q * (w / 2 - 6), 3, '#fef9c3');
    if (mine) disc(c, -l / 2 + 3, q * (w / 2 - 6), 2.4, '#fecaca');
  }
  c.restore();
}
const park = (): Painter<ParkState> => ({
  label: 'Parking Challenge',
  mood: 'calm',
  keys: ARROWS,
  pad: [
    ['◀', 'Steer left', KEY.left, 'left'],
    ['▶', 'Steer right', KEY.right, 'left'],
    ['Back', 'Brake and reverse', KEY.down, 'right'],
    ['Go', 'Drive', KEY.up, 'right', true],
  ],
  fx(e, sp) {
    if (e.k === 'hurt') sp.label(e.x, e.y - 30, 'Bump!', '#fca5a5');
    else if (e.k === 'home') {
      sp.burst(e.x, e.y, ['#4ade80', '#fde047', '#fff'], 22);
      said(sp, 'Parked!', '#86efac', 270);
    }
  },
  draw({ c, s, p, k, time, sparks, dt }) {
    c.fillStyle = '#475569';
    c.fillRect(0, 0, W, H);
    rr(c, 8, 62, W - 16, 430, 14, '#334155');
    const lot = parkLot(s.seed, s.difficulty, Math.min(s.lot, parkLots(s.difficulty) - 1));
    for (let x = 90; x < W - 40; x += 60) rr(c, x, 273, 30, 4, 2, 'rgba(250,204,21,.6)');
    for (let i = 0; i < PARK.bays * 2; i++) {
      const b = bayAt(i);
      const mine = i === lot.target;
      if (mine) {
        const glow = getLook().calm ? 0.45 : 0.35 + Math.sin(time / 260) * 0.15;
        rr(c, b.x + 2, b.y, PARK.w - 4, PARK.h, 6, `rgba(74,222,128,${glow})`);
        text(c, 'P', b.x + PARK.w / 2, b.y + PARK.h / 2, 32);
      }
      c.fillStyle = '#e2e8f0';
      for (const x of [b.x, b.x + PARK.w]) c.fillRect(x - 1.5, b.y, 3, PARK.h);
      if (lot.cars[i]) car(c, b.x + PARK.w / 2, b.y + PARK.h / 2, i % 3 ? -Math.PI / 2 : Math.PI / 2, PAINT[(i * 5 + s.seed) % PAINT.length]!); // prettier-ignore
    }
    for (const o of lot.cones) {
      rr(c, o.x - 9, o.y - 9, 18, 18, 4, '#9a3412');
      disc(c, o.x, o.y, 7, '#f97316');
      disc(c, o.x, o.y, 4, '#fff7ed');
      disc(c, o.x, o.y, 2, '#f97316');
    }
    const jump = Math.abs(p.x - s.x) + Math.abs(p.y - s.y) > 40;
    const q = jump ? s : p;
    if (!blinks(s)) car(c, lerp(q.x, s.x, k), lerp(q.y, s.y, k), Math.atan2(lerp(q.hy, s.hy, k), lerp(q.hx, s.hx, k)), '#facc15', true); // prettier-ignore
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const left = Math.max(0, Math.ceil(parkSecs(s.difficulty) - (s.tick - s.from) / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${parkLots(s.difficulty)}`, 'parked'], [lives(s.lives), 'lives']], [String(left), 'seconds', left < 10]); // prettier-ignore
    if (s.tick < 200) hint(c, 'Drive the yellow car into the green bay and stop there.', 330);
  },
});

// ------------------------------------------------------------- Archery

const RINGS = ['#f8fafc', '#f8fafc', '#1f2937', '#1f2937', '#38bdf8', '#38bdf8', '#ef4444', '#ef4444', '#fde047', '#fde047']; // prettier-ignore
const arrows = (): Painter<ArcheryState> => ({
  label: 'Archery',
  mood: 'calm',
  keys: ARROWS,
  pad: [],
  point: ({ x, y }) => ({ x: int(x, 800), y: int(y, 500) }),
  lift: { fire: 1 },
  moves: [{ label: 'Shoot', name: 'Shoot', keys: [' ', 'Enter'], act: () => ({ fire: 1 }), main: true }], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'score') said(sp, e.x ? (e.x === 10 ? 'Bullseye! 10' : String(e.x)) : 'Missed', e.x > 7 ? '#fde047' : '#fff', 130); // prettier-ignore
  },
  draw({ c, s, tick, time, sparks, dt }) {
    sky(c, ['#7dd3fc', '#e0f2fe']);
    cloud(c, 110, 110, 1.2);
    cloud(c, 620, 130, 1);
    hills(c, 40, 330, 120, '#86efac');
    rr(c, 0, 360, W, 140, 0, '#4ade80');
    const face = archeryFace(s.difficulty);
    c.strokeStyle = '#92400e';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(ARCHERY.x - face * 0.4, ARCHERY.y);
    c.lineTo(ARCHERY.x - face * 0.8, ARCHERY.y + face + 50);
    c.moveTo(ARCHERY.x + face * 0.4, ARCHERY.y);
    c.lineTo(ARCHERY.x + face * 0.8, ARCHERY.y + face + 50);
    c.stroke();
    disc(c, ARCHERY.x, ARCHERY.y, face + 7, '#d6a869');
    RINGS.forEach((fill, i) => {
      disc(c, ARCHERY.x, ARCHERY.y, face * (1 - i / 10), fill);
      c.strokeStyle = i === 2 || i === 3 ? 'rgba(255,255,255,.35)' : 'rgba(15,23,42,.25)';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(ARCHERY.x, ARCHERY.y, face * (1 - i / 10), 0, TAU);
      c.stroke();
    });
    for (const o of s.shots) {
      if (o.y > 470) continue;
      disc(c, o.x, o.y, 4, '#0f172a');
      rr(c, o.x - 1.5, o.y - 1, 3, 17, 1, '#7c2d12');
      rr(c, o.x - 5, o.y + 12, 10, 8, 2, '#f43f5e');
    }
    // A flag shows the wind.
    rr(c, 696, 215, 5, 150, 2, '#64748b');
    const blow = s.wind / 100;
    c.beginPath();
    c.moveTo(699, 218);
    c.lineTo(699 + blow * 70, 230 + (1 - Math.abs(blow)) * 26 + (getLook().calm ? 0 : Math.sin(time / 160) * 3)); // prettier-ignore
    c.lineTo(699, 246);
    c.closePath();
    c.fillStyle = '#f43f5e';
    c.fill();
    if (s.fly) {
      const t = Math.min(1, (tick - s.fly.at) / ARCHERY.flight);
      const [x, y] = [lerp(400, s.fly.x, t), lerp(500, s.fly.y, t) - Math.sin(t * Math.PI) * 40];
      const z = 1 - t * 0.7;
      rr(c, x - 3 * z, y, 6 * z, 70 * z, 2, '#7c2d12');
      rr(c, x - 9 * z, y + 55 * z, 18 * z, 18 * z, 3, '#f43f5e');
      disc(c, x, y, 6 * z, '#0f172a');
    } else if (!s.over) {
      const w = archerySway(s, tick);
      const [x, y] = [s.ax + w.x, s.ay + w.y];
      c.strokeStyle = '#0f172a';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(x, y, 17, 0, TAU);
      c.stroke();
      c.strokeStyle = '#fde047';
      c.lineWidth = 2.4;
      c.stroke();
      disc(c, x, y, 3, '#fde047');
      // The bow at the bottom leans to where it points.
      c.save();
      c.translate(400, 500);
      c.rotate(Math.atan2(x - 400, 520 - y) * 0.7);
      c.strokeStyle = '#7c2d12';
      c.lineWidth = 9;
      c.beginPath();
      c.arc(0, 20, 78, -Math.PI + 0.35, -0.35);
      c.stroke();
      rr(c, -2.5, -96, 5, 100, 2, '#a16207');
      c.restore();
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const words = !s.wind
      ? 'calm'
      : `${s.wind < 0 ? '◀' : '▶'} ${Math.ceil(Math.abs(s.wind) / 10)}`;
    chips(c, [[`${s.coins}/${archeryNeed(s.difficulty)}`, 'rings'], [String(ARCHERY.arrows - s.shots.length), 'arrows']], [words, 'wind']); // prettier-ignore
    if (s.tick < 220) hint(c, 'Aim with your finger and let go. The wind pushes the arrow.', 478);
  },
});

// ------------------------------------------------------------- Target Range

const range = (): Painter<RangeState> => ({
  label: 'Target Range',
  mood: 'happy',
  keys: ARROWS,
  pad: [],
  press: ({ x, y }) => ({ x: int(x, 800), y: int(y, 500), fire: 1 }),
  moves: [
    { label: '🧺', name: 'Fill the basket', keys: ['r'], act: () => ({ reload: 1 }) },
    { label: 'Throw', name: 'Throw', keys: [' ', 'Enter'], act: () => ({ fire: 1 }), main: true },
  ],
  fx(e, sp) {
    if (e.k === 'stomp' || e.k === 'gem') sp.burst(e.x, e.y, ['#fff', '#fde047', '#fb923c'], 15);
    else if (e.k === 'miss') disc3(sp, e.x, e.y);
    else if (e.k === 'hurt') sp.label(e.x, e.y - 20, 'Not the owl!', '#fca5a5');
  },
  draw({ c, s, tick, sparks, dt }) {
    // A stall at the fair.
    c.fillStyle = '#7c2d12';
    c.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 50) rr(c, x + 1, 62, 48, 330, 0, x % 100 ? '#92400e' : '#9a3412');
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.arc(i * 50 + 25, 62, 25, 0, Math.PI);
      c.fillStyle = i % 2 ? '#fef2f2' : '#dc2626';
      c.fill();
    }
    for (const y of RANGE.rails) rr(c, 0, y + 30, W, 9, 3, '#451a03');
    for (const o of s.things) {
      const x = rangeX(o, tick);
      const y = RANGE.rails[o.rail]!;
      const r = rangeSize(o.k);
      rr(c, x - 3, y + r - 4, 6, 36 - r + 4, 2, '#78350f');
      if (o.k === 'owl') {
        oval(c, x, y, 22, 26, '#a78bfa');
        oval(c, x, y + 9, 13, 14, '#ede9fe');
        for (const q of [-9, 9]) {
          disc(c, x + q, y - 9, 8, '#fff');
          disc(c, x + q, y - 9, 3.6, '#0f172a');
        }
        text(c, '▾', x, y, 15, '#f59e0b');
        continue;
      }
      const [a, b] = o.k === 'gold' ? ['#f59e0b', '#fef08a'] : ['#dc2626', '#fff'];
      for (const [i, fill] of [a, b, a, b].entries()) disc(c, x, y, r * (1 - i * 0.26), fill!);
    }
    rr(c, 0, 392, W, 108, 0, '#b45309');
    rr(c, 0, 392, W, 9, 0, '#f59e0b');
    for (let i = 0; i < RANGE.balls; i++) {
      const x = 330 + i * 28;
      disc(c, x, 446, 11, 'rgba(69,26,3,.5)');
      if (i < s.balls && !s.fill) ball(c, x, 444, 11, '#fb7185');
    }
    if (s.fill) text(c, 'Filling the basket…', 400, 474, 14);
    c.strokeStyle = 'rgba(255,255,255,.85)';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(s.ax, s.ay, 16, 0, TAU);
    c.moveTo(s.ax - 24, s.ay);
    c.lineTo(s.ax - 9, s.ay);
    c.moveTo(s.ax + 9, s.ay);
    c.lineTo(s.ax + 24, s.ay);
    c.stroke();
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const left = Math.max(0, Math.ceil(RANGE.secs - s.tick / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${rangeNeed(s.difficulty)}`, 'hits'], [lives(s.lives), 'lives']], [String(left), 'seconds', left < 10]); // prettier-ignore
    if (s.tick < 140) hint(c, 'Tap the targets to throw. Leave the owls alone.', 478);
  },
});
const disc3 = (sp: Sparks, x: number, y: number) => sp.burst(x, y, ['#fde68a'], 5, 70);

export const centerPainters: Record<CenterGameId, () => Painter<never>> = {
  brickbreak: brick,
  bubbleshoot: bubbles,
  mazechase: chase,
  spacedefend: space,
  tapflyer: flyer,
  stacktower: tower,
  quicktap: quick,
  timing: timer,
  parking: park,
  archery: arrows,
  targetrange: range,
  ...explorePainters,
} as unknown as Record<CenterGameId, () => Painter<never>>;
