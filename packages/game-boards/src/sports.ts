/** The eight sports games (docs/games-sports.md): controls, score lines and 2D pictures. */
import {
  CUE_CLOCK,
  GOLF_HOLES,
  RALLY,
  TICKS_PER_SEC,
  BAG,
  bagBoard,
  bagNeed,
  bowlFrames,
  bowlNeed,
  bowlPull,
  bowlScore,
  cueLeft,
  golfCourse,
  golfLimit,
  golfTotal,
  hoopNeed,
  hoopTicks,
  type BagState,
  type BowlState,
  type CueState,
  type GameRun,
  type GolfState,
  type HoopState,
  type RallyState,
} from '@sampledge/contracts';
import { ARROWS, chips, hint } from './action.js';
import type { Aim, AimRules } from './aim.js';
import { H, W, rr, text, type Ctx } from './kit.js';
import type { Frame, Painter } from './realtime.js';
import { drawWorld } from './world.js';
import { WORLDS } from './worlds.js';

const flat = <S extends GameRun>(game: string): Painter<S>['draw'] => (f) => {
  drawWorld(f.c, WORLDS[game]!, f as never);
  f.sparks.draw(f.c, f.dt);
}; // prettier-ignore
/** The power of the shot, at the left edge. */
function meter({ c, aim }: Pick<Frame<GameRun>, 'c' | 'aim'>) {
  if (!aim) return;
  rr(c, 14, 150, 22, 220, 11, 'rgba(15,23,42,.7)');
  const h = 212 * aim.power;
  const g = c.createLinearGradient(0, 366, 0, 154);
  g.addColorStop(0, '#22c55e');
  g.addColorStop(0.6, '#facc15');
  g.addColorStop(1, '#ef4444');
  rr(c, 18, 366 - h, 14, h, 7);
  c.fillStyle = g;
  c.fill();
  text(c, `${Math.round(aim.power * 100)}%`, 26, 386, 13);
}
const shotClock = (s: { tick: number }, since: number, secs: number): [string, string, boolean] => {
  const left = Math.max(0, Math.ceil(secs - (s.tick - since) / TICKS_PER_SEC));
  return [String(left), 'to play', left < 8];
};
const AIM_HINT = 'Pull back and let go. Or ◀ ▶ turn, ▲ ▼ power, Space to play.';
const straight = (a: Aim) => ({ dx: Math.cos(a.turn), dy: Math.sin(a.turn), power: a.power });

// ---------------------------------------------------------------- pool and carrom

const cueAim = (game: 'pool' | 'carrom'): AimRules<CueState> => ({
  kind: 'around',
  ready: (s) => s.phase === 'aim' && s.turn === 0,
  // Start by pointing at the nearest piece of yours.
  start(s, was) {
    const c = s.balls[0]!;
    const mine = s.balls.filter((b) => b.on && b.k > 0 && (b.k < 8 || (!cueLeft(s, 0) && b.k === 8))); // prettier-ignore
    const o = mine.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; // prettier-ignore
    return { turn: o ? Math.atan2(o.y - c.y, o.x - c.x) : 0, power: s.shots ? was.power : 0.9, at: 0 }; // prettier-ignore
  },
  shot: (a) => ({ shot: { ...straight(a), ...(game === 'carrom' ? { at: a.at } : {}) } }),
  slide: game === 'carrom' ? 'Move the striker' : undefined,
  word: game === 'pool' ? 'Shoot' : 'Flick',
});
const cueName = { pool: 'Pocket Pool', carrom: 'Carrom Club' };
export const cuePainter = (game: 'pool' | 'carrom'): Painter<CueState> => ({
  label: cueName[game],
  scene: 'world',
  mood: 'calm',
  draw: flat(game),
  keys: {},
  pad: [],
  aim: cueAim(game),
  fx(e, sp) {
    const say = (words: string, fill?: string) => sp.label(W / 2, H * 0.36, words, fill);
    if (e.k === 'clean') say(`${e.x} in a row!`, '#fde047');
    else if (e.k === 'gem')
      say(e.y ? 'The computer has the queen' : 'You have the queen! +150', '#fecaca'); // prettier-ignore
    else if (e.k === 'slip')
      say(e.y ? 'Too slow: turn over' : e.x ? 'Computer foul' : 'Foul: turn over', '#fca5a5'); // prettier-ignore
    else if (e.k === 'place' && e.y > 0 && e.y < 8) say('Potted! +100', '#bbf7d0');
  },
  hud(f) {
    const { c, s } = f;
    chips(
      c,
      [[String(s.pts), 'points'], [String(cueLeft(s, 0)), 'yours left'], [String(cueLeft(s, 1)), 'computer left']],
      s.phase === 'aim' && !s.turn ? shotClock(s, s.since, CUE_CLOCK) : undefined,
    ); // prettier-ignore
    if (s.turn && !s.over) turnTag(c, 'Computer’s turn', '#475569');
    else if (s.phase === 'aim' && !s.over) turnTag(c, game === 'pool' ? (cueLeft(s, 0) ? 'Your turn: plain balls' : 'Your turn: the black!') : 'Your turn: the light pieces', '#4f46e5'); // prettier-ignore
    meter(f);
    if (s.shots === 0 && f.aim) hint(c, AIM_HINT);
  },
});
const turnTag = (c: Ctx, words: string, fill: string) => {
  rr(c, W / 2 - 40, 12, 290, 32, 12, fill);
  text(c, words, W / 2 + 105, 28, 15);
};

// ---------------------------------------------------------------- mini golf

export const golfPainter: Painter<GolfState> = {
  label: 'Mini Golf',
  scene: 'world',
  mood: 'calm',
  draw: flat('minigolf'),
  keys: {},
  pad: [],
  aim: {
    kind: 'around',
    ready: (s) => s.phase === 'aim',
    start(s) {
      const h = golfCourse(s.seed, s.difficulty)[s.hole]!;
      const [x, y] = h.way[0] ?? h.cup;
      return { turn: Math.atan2(y - s.ball.y, x - s.ball.x), power: 0.5 };
    },
    shot: (a) => ({ shot: straight(a) }),
    word: 'Putt',
  },
  fx(e, sp) {
    const say = (words: string, fill?: string) => sp.label(W / 2, H * 0.36, words, fill);
    if (e.k === 'clean') say('Hole in one! +400', '#fde047');
    else if (e.k === 'home')
      say(e.x >= 2 ? 'Eagle!' : e.x === 1 ? 'Birdie!' : e.x === 0 ? 'Par' : e.x === -1 ? 'Bogey' : 'In the hole', e.x > 0 ? '#fde047' : '#fff'); // prettier-ignore
    else if (e.k === 'slip') say('Splash! One stroke more', '#bae6fd');
    else if (e.k === 'miss') say('On to the next hole', '#fca5a5');
  },
  hud(f) {
    const { c, s } = f;
    const h = golfCourse(s.seed, s.difficulty)[s.hole]!;
    chips(
      c,
      [[`${s.hole + 1}/${GOLF_HOLES.length}`, 'hole'], [String(s.card[s.hole]), `stroke, par ${h.par}`], [`${golfTotal(s)}/${golfLimit(s.difficulty)}`, 'round'], [String(s.pts), 'points']],
      s.phase === 'aim' ? shotClock(s, s.since, 45) : undefined,
    ); // prettier-ignore
    if (s.phase === 'aim' && !s.card[s.hole]) {
      rr(c, W / 2 - 110, 70, 220, 32, 12, 'rgba(15,23,42,.7)');
      text(c, h.name, W / 2, 86, 16);
    }
    meter(f);
    if (!golfTotal(s)) hint(c, AIM_HINT);
  },
};

// ---------------------------------------------------------------- bowling

export const bowlPainter: Painter<BowlState> = {
  label: 'Tenpin Bowling',
  scene: 'world',
  mood: 'happy',
  draw: flat('bowling'),
  keys: {},
  pad: [],
  aim: {
    kind: 'ahead',
    ready: (s) => s.phase === 'aim',
    start: (_s, was) => ({ turn: 0, power: Math.max(0.4, was.power), spin: 0 }),
    shot: (a) => ({ shot: { dx: a.turn * 0.2, dy: -1, power: a.power, at: a.at }, spin: a.spin }),
    slide: 'Where you stand',
    spin: 'Spin',
    wide: 0.6,
    word: 'Bowl',
  },
  fx(e, sp) {
    const say = (words: string, fill?: string) => sp.label(W / 2, H * 0.34, words, fill);
    if (e.k === 'clean') say('STRIKE!', '#fde047');
    else if (e.k === 'home') say('Spare!', '#bbf7d0');
    else if (e.k === 'coin') say(`${e.x} down`, '#fff');
    else if (e.k === 'slip') say('Gutter ball', '#fca5a5');
  },
  hud(f) {
    const { c, s } = f;
    // The score sheet, as on the wall of a bowling alley.
    const sheet = bowlFrames(s.balls);
    const w = 58;
    for (let i = 0; i < 10; i++) {
      const x = 14 + i * (w + 3);
      const now = i === s.frame && !s.over;
      rr(c, x, 10, w, 46, 8, now ? 'rgba(79,70,229,.92)' : 'rgba(15,23,42,.72)');
      const q = sheet[i];
      const marks = (q?.rolls ?? []).map((n, j, all) =>
        n === 10 && (j === 0 || i === 9) ? 'X' : j && all[j - 1]! + n === 10 && all[j - 1] !== 10 ? '/' : n ? String(n) : '–'); // prettier-ignore
      text(c, marks.join(' ') || String(i + 1), x + w / 2, 22, 13, marks.length ? '#fff' : 'rgba(255,255,255,.5)'); // prettier-ignore
      if (q && q.total !== null) text(c, String(q.total), x + w / 2, 42, 17, '#fde047');
    }
    rr(c, W - 166, 10, 152, 46, 12, 'rgba(15,23,42,.72)');
    text(c, 'score to win', W - 90, 22, 11, 'rgba(255,255,255,.78)');
    text(c, `${bowlScore(s.balls)} / ${bowlNeed(s.difficulty)}`, W - 90, 41, 19);
    const pull = bowlPull(s);
    if (Math.abs(pull) > 0.02) {
      const n = Math.min(3, 1 + Math.floor(Math.abs(pull) / 0.09));
      rr(c, W - 166, 62, 152, 28, 10, 'rgba(15,23,42,.72)');
      text(c, `Lane pulls ${(pull < 0 ? '◀' : '▶').repeat(n)}`, W - 90, 77, 13, '#a5f3fc');
    }
    meter(f);
    if (!s.balls.length && f.aim)
      hint(c, 'Pull back and let go. Or set it up below and press Bowl.');
  },
};

// ---------------------------------------------------------------- basketball, target throw

export const hoopPainter: Painter<HoopState> = {
  label: 'Hoop Hero',
  scene: 'world',
  mood: 'fast',
  draw: flat('hoops'),
  keys: {},
  pad: [],
  aim: {
    kind: 'ahead',
    ready: (s) => !s.ball,
    start: (_s, was) => ({ turn: 0, power: was.power }),
    shot: (a) => ({ shot: { turn: a.turn, power: a.power } }),
    word: 'Shoot',
  },
  fx(e, sp) {
    if (e.k === 'clean') sp.label(W / 2, H * 0.34, e.x > 1 ? `Swish! ${e.x} in a row` : 'Swish!', '#fde047'); // prettier-ignore
    else if (e.k === 'coin') sp.label(W / 2, H * 0.34, e.x > 1 ? `${e.x} in a row!` : 'It’s in!', '#bbf7d0'); // prettier-ignore
  },
  hud(f) {
    const { c, s } = f;
    const left = Math.max(0, Math.ceil((hoopTicks - s.tick) / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.made}/${hoopNeed(s.difficulty)}`, 'baskets'], [`${s.dist} m`, s.dist >= 6.2 ? 'three points' : 'two points']], [String(left), 'seconds', left < 10]); // prettier-ignore
    meter(f);
    if (!s.shots) hint(c, 'Pull back and let go. Or ◀ ▶ aim, ▲ ▼ power, Space.');
  },
};
export const bagPainter: Painter<BagState> = {
  label: 'Bean Bag Bullseye',
  scene: 'world',
  mood: 'happy',
  draw: flat('bullseye'),
  keys: {},
  pad: [],
  aim: {
    kind: 'ahead',
    ready: (s) => !s.bag,
    start: (_s, was) => ({ turn: was.turn, power: was.power }),
    shot: (a) => ({ shot: { turn: a.turn, power: a.power } }),
    wide: 0.7,
    word: 'Throw',
  },
  fx(e, sp) {
    if (e.k === 'clean') sp.label(W / 2, H * 0.34, 'Bullseye! +10', '#fde047');
    else if (e.k === 'coin') sp.label(W / 2, H * 0.34, `+${e.x}`, '#fff');
    else if (e.k === 'miss') sp.label(W / 2, H * 0.34, 'Missed', '#fca5a5');
  },
  hud(f) {
    const { c, s } = f;
    const sum = s.marks.reduce((a, m) => a + m.points, 0);
    const t = bagBoard(s);
    const blow = Math.abs(t.wind) < 0.2 ? 'calm' : `${t.wind < 0 ? '◀' : '▶'} ${Math.abs(t.wind)}`;
    chips(c, [[`${sum}/${bagNeed(s.difficulty)}`, 'score'], [`${BAG.throws - s.marks.length}`, 'bags left'], [`${t.z} m`, 'away']], [blow, 'wind']); // prettier-ignore
    meter(f);
    if (!s.marks.length && !s.bag) hint(c, 'Pull back and let go. Or ◀ ▶ aim, ▲ ▼ power, Space.');
  },
};

// ---------------------------------------------------------------- table tennis, badminton

export const rallyPainter = (game: 'pingpong' | 'badminton'): Painter<RallyState> => {
  const r = RALLY[game];
  const tt = game === 'pingpong';
  return {
    label: tt ? 'Table Tennis' : 'Badminton',
    scene: 'world',
    mood: 'fast',
    draw: flat(game),
    keys: { ...ARROWS, ' ': 4 },
    // Stand under your finger.
    point: ({ x, y }) => ({
      to: {
        x: Math.round(((x - W / 2) / (W / 2)) * (r.w + 1) * 100) / 100,
        z: Math.round((-0.7 - Math.max(0, Math.min(1, (y - H * 0.45) / (H * 0.5))) * (r.l - 0.7)) * 100) / 100, // prettier-ignore
      },
    }),
    lift: { to: null },
    pad: tt
      ? [
          ['◀', 'Left', 1, 'left'],
          ['▶', 'Right', 2, 'left'],
          ['🔥 Hard', 'Hit hard', 4, 'right', true],
        ]
      : [
          ['◀', 'Left', 1, 'left'],
          ['▶', 'Right', 2, 'left'],
          ['▼', 'Back', 8, 'right'],
          ['▲', 'Forward', 4, 'right'],
        ],
    fx(e, sp) {
      if (e.k === 'coin') sp.label(W / 2, H * 0.36, 'Your point!', '#bbf7d0');
      else if (e.k === 'miss') sp.label(W / 2, H * 0.36, 'Computer’s point', '#fca5a5');
      else if (e.k === 'stomp') sp.label(W / 2, H * 0.3, e.x ? 'Watch out!' : 'Smash!', '#fdba74');
    },
    hud({ c, s }) {
      chips(c, [
        [String(s.pts), 'points'],
        [String(s.hits), 'rally'],
      ]);
      rr(c, W / 2 - 96, 10, 192, 50, 16, 'rgba(15,23,42,.8)');
      text(c, `${s.score[0]} – ${s.score[1]}`, W / 2, 30, 27, s.score[0] >= s.score[1] ? '#bbf7d0' : '#fecaca'); // prettier-ignore
      text(c, `you · computer, first to ${r.to}`, W / 2, 51, 10.5, 'rgba(255,255,255,.8)');
      if (s.tick < 200) hint(c, tt ? 'Get to the yellow ring. You hit by yourself; ▲ hits hard.' : 'Run to the yellow ring. You hit by yourself.'); // prettier-ignore
    },
  };
};
