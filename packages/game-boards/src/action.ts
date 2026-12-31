/** The four action games (docs/games-action.md): controls, score line and 2D picture. */
import {
  KEY,
  TICKS_PER_SEC,
  VOYAGE,
  bounceCourse,
  dashCourse,
  stormNeed,
  stormTicks,
  voyageCourse,
  voyageNeed,
  type BounceState,
  type DashState,
  type GameRun,
  type StormState,
  type VoyageState,
} from '@sampledge/contracts';
import { H, W, rr, text, type Ctx, type Sparks } from './kit.js';
import type { Painter } from './realtime.js';
import { drawWorld } from './world.js';
import { WORLDS } from './worlds.js';

export const ARROWS = { ArrowLeft: KEY.left, a: KEY.left, ArrowRight: KEY.right, d: KEY.right, ArrowUp: KEY.up, w: KEY.up, ArrowDown: KEY.down, s: KEY.down }; // prettier-ignore
/** The score line: little boxes from the left, `last` on the right. */
export function chips(c: Ctx, list: [string, string][], last?: [string, string, boolean?]) {
  const box = (x: number, w: number, big: string, small: string, fill = 'rgba(15,23,42,.66)') => {
    rr(c, x, 12, w, 46, 14, fill);
    text(c, small, x + w / 2, 24, 11, 'rgba(255,255,255,.78)', 'center');
    text(c, big, x + w / 2, 42, 20);
  };
  let x = 12;
  for (const [big, small] of list) {
    const w = Math.max(82, 24 + [...big].length * 13);
    box(x, w, big, small);
    x += w + 8;
  }
  if (last) box(W - 114, 102, last[0], last[1], last[2] ? 'rgba(220,38,38,.9)' : undefined);
}
export const bar = (c: Ctx, part: number, fill = '#fde047') => {
  rr(c, 200, H - 18, 400, 7, 4, 'rgba(15,23,42,.5)');
  rr(c, 200, H - 18, Math.max(7, 400 * Math.min(1, part)), 7, 4, fill);
};
const lives = (n: number) => '❤️'.repeat(Math.max(0, Math.min(5, n))) || '0';
const powers = (c: Ctx, list: [string, number][]) => {
  let x = 16;
  for (const [icon, ticks] of list) {
    if (!ticks) continue;
    rr(c, x, 66, 64, 28, 10, 'rgba(15,23,42,.66)');
    text(c, icon, x + 17, 81, 16);
    text(c, ticks === 1 ? 'on' : String(Math.ceil(ticks / TICKS_PER_SEC)), x + 44, 81, 14);
    x += 70;
  }
};
const say = (words: Record<string, [string, string]>) => (e: { k: string }, sp: Sparks) => {
  const w = words[e.k];
  if (w) sp.label(W / 2, H * 0.4, w[0], w[1]);
};
const WORDS: Record<string, [string, string]> = {
  hurt: ['Ouch!', '#fca5a5'],
  block: ['Shield!', '#7dd3fc'],
  shield: ['Shield ready', '#7dd3fc'],
  heart: ['+1 life', '#fda4af'],
  magnet: ['Coin magnet!', '#fde047'],
  double: ['Double points!', '#fde047'],
  slow: ['Slow storm', '#ddd6fe'],
  air: ['Boost!', '#fdba74'],
};
const flat = <S extends GameRun>(game: string): Painter<S>['draw'] => (f) => {
  drawWorld(f.c, WORLDS[game]!, f as never);
  f.sparks.draw(f.c, f.dt);
}; // prettier-ignore

export const templePainter: Painter<DashState> = {
  label: 'Temple Dash',
  scene: 'world',
  mood: 'fast',
  draw: flat('templedash'),
  keys: { ...ARROWS, ' ': KEY.up },
  tap: (bit) => ({ go: bit === KEY.left ? 'left' : bit === KEY.right ? 'right' : bit === KEY.down ? 'slide' : 'jump' }), // prettier-ignore
  swipe: true,
  pad: [
    ['◀', 'Left', KEY.left, 'left'],
    ['▶', 'Right', KEY.right, 'left'],
    ['⤵️ Slide', 'Slide', KEY.down, 'right'],
    ['⤴️ Jump', 'Jump', KEY.up, 'right', true],
  ],
  fx: say(WORDS),
  hud({ c, s }) {
    const goal = dashCourse(s.seed, s.difficulty).goal;
    chips(c, [[String(s.pts), 'points'], [String(s.coins), 'coins'], [lives(s.lives), 'lives']], [`${Math.max(0, Math.ceil(goal - s.z))} m`, 'to go']); // prettier-ignore
    powers(c, [['🧲', s.magnet], ['✨', s.double], ['🛡️', s.shield]]); // prettier-ignore
    const n = Math.min(5, 1 + Math.floor(s.chain / 8));
    if (n > 1) text(c, `Coins × ${n}`, W / 2, 36, 22, '#fde047');
    bar(c, s.z / goal);
    if (s.tick < 130) hint(c, '◀ ▶ change lane   ▲ jump   ▼ slide');
  },
};
/** One line of help; `y` is its middle, for a game where the bottom is where you play. */
export const hint = (c: Ctx, words: string, y = H - 45) => {
  text(c, words, W / 2, -50, 16);
  const w = c.measureText(words).width + 36;
  rr(c, W / 2 - w / 2, y - 17, w, 34, 14, 'rgba(15,23,42,.78)');
  text(c, words, W / 2, y, 16);
};

export const voyagePainter: Painter<VoyageState> = {
  label: 'Star Voyager',
  scene: 'world',
  mood: 'calm',
  draw: flat('starvoyager'),
  keys: ARROWS,
  // The ship follows a finger or held mouse.
  touch: ({ x, y }, s) => {
    const tx = ((x - W / 2) / (W / 2)) * (VOYAGE.w + 1);
    const ty = -((y - H * 0.45) / (H / 2)) * (VOYAGE.h + 1);
    const [dx, dy] = [tx - s.x - s.vx * 0.1, ty - s.y - s.vy * 0.1];
    return (dx > 0.5 ? KEY.right : dx < -0.5 ? KEY.left : 0) | (dy > 0.5 ? KEY.up : dy < -0.5 ? KEY.down : 0); // prettier-ignore
  },
  pad: [
    ['◀', 'Left', KEY.left, 'left'],
    ['▶', 'Right', KEY.right, 'left'],
    ['▼', 'Down', KEY.down, 'right'],
    ['▲', 'Up', KEY.up, 'right'],
  ],
  fx(e, sp) {
    if (e.k === 'gate')
      sp.label(W / 2, H * 0.36, e.x > 1 ? `Ring × ${Math.min(5, e.x)}` : 'Ring!', '#fde047'); // prettier-ignore
    else say(WORDS)(e, sp);
  },
  hud({ c, s }) {
    const course = voyageCourse(s.seed, s.difficulty);
    const need = voyageNeed(s);
    chips(c, [[String(s.pts), 'points'], [`${s.rings}/${need}`, 'rings'], [lives(s.lives), 'lives']], [String(Math.round(s.v * 40)), 'km/s']); // prettier-ignore
    powers(c, [['🚀', s.boost], ['🛡️', s.shield]]); // prettier-ignore
    bar(c, s.z / course.goal, s.rings >= need ? '#4ade80' : '#a78bfa');
    if (s.tick < 130) hint(c, 'Fly through the rings. Stay clear of the rocks.');
  },
};

export const bouncePainter: Painter<BounceState> = {
  label: 'Sky Bounce',
  scene: 'world',
  mood: 'happy',
  draw: flat('skybounce'),
  keys: ARROWS,
  touch: ({ x }) => (x < W / 2 ? KEY.left : KEY.right),
  pad: [
    ['◀', 'Left', KEY.left, 'left'],
    ['▶', 'Right', KEY.right, 'right'],
  ],
  fx: say({ ...WORDS, air: ['Boing!', '#fca5a5'], stomp: ['Popped! +60', '#e2e8f0'] }),
  hud({ c, s }) {
    const course = bounceCourse(s.seed, s.difficulty);
    const left = Math.ceil((course.ticks - s.tick) / TICKS_PER_SEC);
    chips(c, [[String(s.pts), 'points'], [`${Math.floor(Math.max(0, s.top))} m`, `of ${course.goal} m`], [lives(s.lives), 'lives']], [String(left), 'seconds', left < 10]); // prettier-ignore
    bar(c, s.top / course.goal, '#4ade80');
    if (s.tick < 130) hint(c, 'You bounce by yourself: steer with ◀ and ▶');
  },
};

export const stormPainter: Painter<StormState> = {
  label: 'Storm Survivor',
  scene: 'world',
  mood: 'fast',
  draw: flat('stormsurvivor'),
  keys: ARROWS,
  touch: ({ x, y }, s) => {
    const tx = (x - W / 2) / 33 + s.x * 0.5;
    const ty = (y - H / 2) / 33 + s.y * 0.5;
    const [dx, dy] = [tx - s.x, ty - s.y];
    return (dx > 0.4 ? KEY.right : dx < -0.4 ? KEY.left : 0) | (dy > 0.4 ? KEY.down : dy < -0.4 ? KEY.up : 0); // prettier-ignore
  },
  pad: [
    ['◀', 'Left', KEY.left, 'left'],
    ['▶', 'Right', KEY.right, 'left'],
    ['▼', 'Down', KEY.down, 'right'],
    ['▲', 'Up', KEY.up, 'right'],
  ],
  fx(e, sp) {
    if (e.k === 'wave') sp.label(W / 2, H * 0.3, `Wave ${e.x}`, '#fff');
    else if (e.k !== 'stomp') say(WORDS)(e, sp);
  },
  hud({ c, s }) {
    const all = stormTicks(s.difficulty);
    const left = Math.max(0, Math.ceil((all - s.tick) / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${stormNeed(s.difficulty)}`, 'crystals'], [lives(s.lives), 'lives']], [String(left), `wave ${s.wave}/4`]); // prettier-ignore
    powers(c, [['⏳', s.slow], ['🛡️', s.shield]]); // prettier-ignore
    bar(c, s.tick / all, '#7dd3fc');
    if (s.tick < 130) hint(c, 'Collect crystals. Leave the yellow circles.');
  },
};
