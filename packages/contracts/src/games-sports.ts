/**
 * Sports & racing games for the Games hub (docs/games-hub.md → Sports & racing): Penalty
 * shootout (aim, time the power, then dive to save), Super over (time each ball and pick the right
 * shot to chase a target) and Drag race (launch on green, shift in the green zone). Original rules
 * and art; timing comes from the play clock in each action (`t`), so the server's replay checks
 * every press against the same clock the player saw.
 */
import {
  type CricketStroke,
  type PenaltyShot,
  SCENE,
  type Scene,
  type SceneCell,
} from './games-scene.js';
import {
  byLevel,
  clone,
  difficultyRank,
  fail,
  isInt,
  rngNext,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

const rand01 = (s: { rng: number }): number => {
  let r: number;
  [r, s.rng] = rngNext(s.rng);
  return r;
};

// ---------------------------------------------------------------- Penalty shootout

/** Goal zones: 0-2 top left → right, 3-5 low left → right. Column = zone % 3. */
const ZONES = [
  '↖ Top left',
  '⬆ Top middle',
  '↗ Top right',
  '↙ Low left',
  '⬇ Low middle',
  '↘ Low right',
];
const COLS = ['left', 'middle', 'right'];

export interface PenaltyState {
  rng: number;
  rank: number;
  /** 'aim' → pick a zone; 'power' → time the meter; 'keep' → dive before the kick. */
  phase: 'aim' | 'power' | 'keep' | 'done';
  round: number;
  aim: number | null;
  phaseT: number;
  /** Meter period (ms) and the sweet band (0-1). */
  period: number;
  sweet: [number, number];
  /** Time before the computer kicks when you keep. */
  kickMs: number;
  /** The computer's kick this round and the hint you see. */
  kick: number;
  hint: number | null;
  /** Your zones so far (the keeper learns your habits on harder levels). */
  yourCols: number[];
  you: (boolean | null)[];
  them: (boolean | null)[];
  last: string | null;
  lastTone: 'good' | 'bad' | 'info';
  score: number;
  lastT: number;
  /** The last kick, for the 3D picture. */
  shot?: PenaltyShot;
}

const ROUNDS = 5;
const MAX_ROUNDS = 10;
/** Meter value at time t: rises 0 → 1 → 0 over one period. */
export const meterAt = (s: Pick<PenaltyState, 'phaseT' | 'period'>, t: number): number => {
  const x = ((t - s.phaseT) % s.period) / s.period;
  return x < 0.5 ? x * 2 : 2 - x * 2;
};

function penaltyNextKick(s: PenaltyState) {
  s.kick = Math.floor(rand01(s) * 6);
  // Easier levels show an honest lean of the kicker; Impossible can show a dummy.
  const honest = [0.85, 0.7, 0.55, 0.4, 0.3, 0.2][s.rank]!;
  const show = s.rank <= 3 || rand01(s) < 0.5;
  s.hint = show ? (rand01(s) < honest ? s.kick % 3 : Math.floor(rand01(s) * 3)) : null;
}

function penaltyOver(s: PenaltyState): boolean {
  const y = s.you.filter((x) => x).length;
  const t = s.them.filter((x) => x).length;
  const yLeft = ROUNDS - s.you.length;
  const tLeft = ROUNDS - s.them.length;
  if (s.round < ROUNDS) return y + Math.max(0, yLeft) < t || t + Math.max(0, tLeft) < y;
  // Sudden death: after both have kicked in a round, any difference wins.
  return s.you.length === s.them.length && (y !== t || s.round >= MAX_ROUNDS);
}

export const penalty: SoloRules<PenaltyState> = {
  create(seed, d: Difficulty) {
    const rank = difficultyRank(d);
    const width = [0.34, 0.28, 0.22, 0.17, 0.13, 0.09][rank]!;
    const s: PenaltyState = {
      rng: seed >>> 0,
      rank,
      phase: 'aim',
      round: 0,
      aim: null,
      phaseT: 0,
      period: byLevel(d, 2000, 1700, 1400, 1150, 950, 800),
      sweet: [0.72 - width / 2, 0.72 + width / 2],
      kickMs: byLevel(d, 2600, 2200, 1800, 1500, 1200, 950),
      kick: 0,
      hint: null,
      yourCols: [],
      you: [],
      them: [],
      last: null,
      lastTone: 'info',
      score: 0,
      lastT: 0,
    };
    return s;
  },
  apply(s, a) {
    if (s.phase === 'done') fail('The shootout is over');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    if (n.phase === 'aim') {
      const z = isInt(a?.aim, 0, 5) ? a.aim : fail('Pick where to shoot');
      n.aim = z;
      n.phase = 'power';
      n.phaseT = t;
      return n;
    }
    if (n.phase === 'power') {
      if (!a?.shoot) fail('Press Shoot');
      const p = meterAt(n, t);
      const col = n.aim! % 3;
      const top = n.aim! < 3;
      // The keeper guesses; on harder levels he leans to the side you pick most.
      let dive = Math.floor(rand01(n) * 3);
      if (n.rank >= 3 && n.yourCols.length >= 2) {
        const fav = [0, 1, 2].sort(
          (x, y) =>
            n.yourCols.filter((c) => c === y).length - n.yourCols.filter((c) => c === x).length,
        )[0]!;
        if (rand01(n) < [0, 0, 0, 0.35, 0.5, 0.65][n.rank]!) dive = fav;
      }
      const sweet = p >= n.sweet[0] && p <= n.sweet[1];
      let goal: boolean;
      if (top && p > n.sweet[1] + 0.12) {
        goal = false;
        n.last = 'Over the bar!';
      } else if (p < 0.3) {
        goal = dive === col ? false : rand01(n) < 0.5;
        n.last = goal ? 'A soft one, but it squeezes in' : 'Too soft: easy save';
      } else if (dive === col) {
        goal = sweet && top && rand01(n) < 0.75;
        n.last = goal ? 'Right in the corner: unstoppable!' : `Saved! He dived ${COLS[dive]}`;
      } else {
        goal = sweet || rand01(n) < 0.85;
        n.last = goal ? `Goal! He went ${COLS[dive]}` : 'Wide of the post';
      }
      const end = goal
        ? 'goal'
        : top && p > n.sweet[1] + 0.12
          ? 'over'
          : dive === col || p < 0.3
            ? 'save'
            : 'wide';
      n.shot = {
        n: (n.shot?.n ?? 0) + 1,
        you: true,
        col,
        top,
        dive: end === 'save' ? col : dive,
        end,
      };
      n.lastTone = goal ? 'good' : 'bad';
      n.you.push(goal);
      n.yourCols.push(col);
      if (goal) n.score += sweet ? 120 : 100;
      n.aim = null;
      if (penaltyOver(n)) {
        n.phase = 'done';
        return n;
      }
      n.phase = 'keep';
      n.phaseT = t;
      penaltyNextKick(n);
      return n;
    }
    // Keeping: dive before the kick, or the tick after it resolves with no dive.
    const kickT = n.phaseT + n.kickMs;
    let dive: number | null = null;
    if (a?.tick) {
      if (t < kickT - 250) fail('Not yet');
    } else {
      dive = isInt(a?.dive, 0, 2) ? a.dive : fail('Pick a side');
      if (t > kickT + 150) dive = null; // too late
    }
    const col = n.kick % 3;
    const miss = rand01(n) < [0.22, 0.16, 0.12, 0.08, 0.05, 0.03][n.rank]!;
    let goal: boolean;
    if (miss) {
      goal = false;
      n.last = 'They put it wide!';
    } else if (dive === col) {
      goal = false;
      n.score += 80;
      n.last = 'What a save!';
    } else {
      goal = true;
      n.last = dive === null ? 'Too slow: they scored' : `Goal. They went ${COLS[col]}`;
    }
    n.shot = {
      n: (n.shot?.n ?? 0) + 1,
      you: false,
      col,
      top: n.kick < 3,
      dive,
      end: miss ? 'wide' : goal ? 'goal' : 'save',
    };
    n.lastTone = goal ? 'bad' : 'good';
    n.them.push(goal);
    n.round += 1;
    if (penaltyOver(n)) n.phase = 'done';
    else {
      n.phase = 'aim';
      n.phaseT = t;
    }
    return n;
  },
  status(s) {
    const y = s.you.filter((x) => x).length;
    const t = s.them.filter((x) => x).length;
    return {
      done: s.phase === 'done',
      won: s.phase === 'done' && y > t,
      score: s.score + (s.phase === 'done' && y > t ? 200 : 0),
      summary: `${y}–${t}${y > t ? ', you win the shootout' : y < t ? ', they win' : ', level'}`,
    };
  },
  scene(s, t): Scene {
    const row = (xs: (boolean | null)[], who: string): SceneCell[] => [
      { text: who, bold: true, fg: '#0F172A' },
      ...Array.from({ length: Math.max(ROUNDS, xs.length) }, (_, i) => ({
        text: xs[i] === undefined ? '' : xs[i] ? '⚽' : '✖',
        round: true,
        bg: xs[i] === undefined ? '#E2E8F0' : xs[i] ? '#22C55E' : '#EF4444',
      })),
    ];
    const tally = Math.max(ROUNDS, s.you.length, s.them.length);
    const board: SceneCell[] = [...row(s.you, 'You'), ...row(s.them, 'CPU')];
    const goal: SceneCell[] = Array.from({ length: 6 }, (_, z) => {
      const keepHint = s.phase === 'keep' && s.hint === z % 3;
      return {
        text:
          s.phase === 'aim' ? ZONES[z]!.split(' ')[0] : s.aim === z ? '⚽' : keepHint ? '👀' : '',
        bg: s.aim === z ? '#FDE68A' : '#F8FAFC',
        fg: '#0F172A',
        ring: s.phase === 'aim' ? '#94A3B8' : undefined,
        action: s.phase === 'aim' ? { aim: z } : s.phase === 'keep' ? { dive: z % 3 } : undefined,
      };
    });
    const grids = [
      { cols: tally + 1, rows: 2, gap: 4, bg: '#F1F5F9', cells: board, fontScale: 0.42 },
      { cols: 3, rows: 2, gap: 3, bg: '#FFFFFF', cells: goal, fontScale: 0.5, label: 'Goal' },
    ];
    if (s.phase === 'power') {
      const p = meterAt(s, t);
      const bar: SceneCell[] = Array.from({ length: 20 }, (_, i) => {
        const v = (i + 0.5) / 20;
        const inSweet = v >= s.sweet[0] && v <= s.sweet[1];
        return {
          bg:
            v <= p
              ? inSweet
                ? '#22C55E'
                : v > s.sweet[1]
                  ? '#EF4444'
                  : '#3B82F6'
              : inSweet
                ? '#BBF7D0'
                : '#E2E8F0',
        };
      });
      grids.push({
        cols: 20,
        rows: 1,
        gap: 1,
        bg: '#CBD5E1',
        cells: bar,
        fontScale: 0.4,
        label: 'Power',
      });
    }
    const status =
      s.phase === 'aim'
        ? `${s.last ? `${s.last} · ` : ''}Your kick ${s.round + 1}: pick a spot`
        : s.phase === 'power'
          ? 'Stop the meter in the green band'
          : s.phase === 'keep'
            ? `${s.last ? `${s.last} · ` : ''}You’re in goal: dive before they kick`
            : (s.last ?? 'Full time');
    const kickLeft = s.phase === 'keep' ? s.phaseT + s.kickMs - t : null;
    return {
      status,
      statusTone: s.phase === 'done' ? s.lastTone : 'info',
      stats: [
        { label: 'You', value: String(s.you.filter((x) => x).length) },
        { label: 'CPU', value: String(s.them.filter((x) => x).length) },
        {
          label: 'Round',
          value: s.round >= ROUNDS ? `${s.round + 1} (sudden death)` : `${s.round + 1}`,
        },
        ...(kickLeft !== null
          ? [
              {
                label: 'Kick in',
                value: `${Math.max(0, kickLeft / 1000).toFixed(1)}s`,
                color: SCENE.bad,
              },
            ]
          : []),
      ],
      grids,
      stage: {
        kind: 'penalty',
        now: t,
        phase: s.phase,
        aim: s.aim,
        from: s.phaseT,
        period: s.period,
        sweet: s.sweet,
        kickMs: s.kickMs,
        hint: s.phase === 'keep' ? s.hint : null,
        you: s.you,
        them: s.them,
        shot: s.shot ?? null,
      },
      controls:
        s.phase === 'power'
          ? [{ label: '⚽ Shoot', action: { shoot: true }, tone: 'primary' }]
          : s.phase === 'keep'
            ? [
                { label: '⬅ Dive left', action: { dive: 0 } },
                { label: 'Stay middle', action: { dive: 1 } },
                { label: 'Dive right ➡', action: { dive: 2 } },
              ]
            : [],
      keys:
        s.phase === 'power'
          ? { ' ': { shoot: true }, Enter: { shoot: true } }
          : s.phase === 'keep'
            ? {
                ArrowLeft: { dive: 0 },
                ArrowDown: { dive: 1 },
                ArrowUp: { dive: 1 },
                ArrowRight: { dive: 2 },
              }
            : {
                '1': { aim: 0 },
                '2': { aim: 1 },
                '3': { aim: 2 },
                '4': { aim: 3 },
                '5': { aim: 4 },
                '6': { aim: 5 },
              },
      clock: s.phase === 'power' || s.phase === 'keep',
      tickMs: kickLeft !== null ? Math.max(16, kickLeft + 200) : undefined,
      tickAction: kickLeft !== null ? { tick: true } : undefined,
    };
  },
};

// ---------------------------------------------------------------- Super over (cricket)

type Line = 'off' | 'middle' | 'leg';
type Length = 'full' | 'good' | 'short';
export type CricketShot = 'drive' | 'pull' | 'cut' | 'loft' | 'leave';
const SHOTS: { id: CricketShot; label: string; key: string }[] = [
  { id: 'drive', label: '🏏 Drive', key: 'd' },
  { id: 'cut', label: '✂️ Cut', key: 'c' },
  { id: 'pull', label: '↩️ Pull', key: 'p' },
  { id: 'loft', label: '🚀 Loft', key: 'l' },
  { id: 'leave', label: '✋ Leave', key: 'x' },
];
/** The shot that suits a ball. */
export function rightShot(line: Line, length: Length): CricketShot {
  if (length === 'full') return 'drive';
  if (length === 'short') return line === 'off' ? 'cut' : 'pull';
  return line === 'off' ? 'cut' : line === 'leg' ? 'pull' : 'drive';
}

export interface CricketBall {
  line: Line;
  length: Length;
  /** Ms from release to the bat. */
  travel: number;
  /** A slower ball dressed up as a quick one (Expert and up). */
  disguise: boolean;
}
export interface CricketState {
  rng: number;
  rank: number;
  target: number;
  balls: CricketBall[];
  i: number;
  /** When the current ball was released (null = waiting for you to face). */
  release: number | null;
  window: number;
  runs: number;
  wickets: number;
  log: string[];
  last: string | null;
  lastTone: 'good' | 'bad' | 'info';
  score: number;
  lastT: number;
  over: boolean;
  /** The last ball, for the 3D picture. */
  stroke?: CricketStroke;
}

export const superover: SoloRules<CricketState> = {
  create(seed, d: Difficulty) {
    const rank = difficultyRank(d);
    const s = { rng: seed >>> 0 } as CricketState;
    const lines: Line[] = ['off', 'middle', 'leg'];
    const lengths: Length[] = ['full', 'good', 'short'];
    const pace = byLevel(d, 1500, 1300, 1100, 950, 820, 700);
    const balls: CricketBall[] = [];
    for (let k = 0; k < 6; k++) {
      const disguise = rank >= 4 && rand01(s) < 0.3;
      balls.push({
        line: lines[Math.floor(rand01(s) * 3)]!,
        length: lengths[Math.floor(rand01(s) * 3)]!,
        travel: Math.round(pace * (0.9 + rand01(s) * 0.2) * (disguise ? 1.35 : 1)),
        disguise,
      });
    }
    return {
      ...s,
      rank,
      target: byLevel(d, 10, 12, 15, 18, 21, 24),
      balls,
      i: 0,
      release: null,
      window: byLevel(d, 230, 190, 150, 120, 95, 75),
      runs: 0,
      wickets: 0,
      log: [],
      last: null,
      lastTone: 'info',
      score: 0,
      lastT: 0,
      over: false,
    };
  },
  apply(s, a) {
    if (s.over) fail('The innings is over');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    if (n.release === null) {
      if (!a?.face) fail('Press Face to take strike');
      n.release = t + 900; // run-up
      return n;
    }
    const ball = n.balls[n.i]!;
    const arrive = n.release + ball.travel;
    let shot: CricketShot | null = null;
    if (a?.tick) {
      if (t < arrive + n.window) fail('The ball is still coming');
    } else {
      shot = SHOTS.some((x) => x.id === a?.shot) ? (a.shot as CricketShot) : fail('Pick a shot');
      if (t < n.release) fail('Wait for the ball');
    }
    const err = shot ? Math.abs(t - arrive) : Infinity;
    const timing =
      err <= n.window * 0.35
        ? 'perfect'
        : err <= n.window
          ? 'good'
          : err <= n.window * 2
            ? 'early-late'
            : 'miss';
    const right = rightShot(ball.line, ball.length);
    let runs = 0;
    let out = false;
    if (shot === 'leave') {
      out = ball.line === 'middle' && ball.length !== 'short';
      n.last = out ? 'Left it… and it hits the stumps!' : 'Well left';
    } else if (!shot || timing === 'miss') {
      out = ball.line === 'middle';
      n.last = out ? 'Bowled! Beaten all ends up' : 'Swing and a miss';
    } else if (shot === 'loft') {
      if (timing === 'perfect') runs = 6;
      else if (timing === 'good') runs = rand01(n) < 0.5 ? 6 : 4;
      else out = rand01(n) < 0.7;
      n.last = out
        ? 'Caught in the deep!'
        : runs
          ? `${runs}! Out of the ground`
          : 'Mistimed, no run';
    } else {
      const fit = shot === right;
      if (timing === 'perfect') runs = fit ? 4 : 2;
      else if (timing === 'good') runs = fit ? (rand01(n) < 0.5 ? 2 : 3) : 1;
      else {
        runs = fit ? 1 : 0;
        out = !fit && rand01(n) < 0.35;
      }
      n.last = out
        ? 'Edged and caught!'
        : runs === 4
          ? 'FOUR! Timed to perfection'
          : runs
            ? `${runs} run${runs > 1 ? 's' : ''}`
            : 'Dot ball';
    }
    n.stroke = {
      n: n.i + 1,
      shot,
      runs,
      end:
        shot === 'leave' && !out
          ? 'left'
          : shot === 'leave' || !shot || timing === 'miss'
            ? out
              ? 'bowled'
              : 'missed'
            : out
              ? 'caught'
              : 'hit',
    };
    n.runs += runs;
    if (out) n.wickets += 1;
    n.score += runs * 20 + (timing === 'perfect' ? 10 : 0);
    n.lastTone = out ? 'bad' : runs >= 4 ? 'good' : 'info';
    n.log.push(out ? 'W' : String(runs));
    n.i += 1;
    n.release = null;
    if (n.runs >= n.target || n.wickets >= 2 || n.i >= 6) n.over = true;
    return n;
  },
  status(s) {
    const won = s.runs >= s.target;
    return {
      done: s.over,
      won,
      score: s.score + (won ? 150 + (6 - s.i) * 40 : 0),
      summary: `${s.runs}/${s.wickets} chasing ${s.target}${won ? ', won!' : s.over ? ', fell short' : ''}`,
    };
  },
  scene(s, t): Scene {
    const ball = s.balls[s.i];
    const arrive = s.release !== null && ball ? s.release + ball.travel : null;
    // The pitch: 12 squares from bowler to bat; the ball moves down it.
    const pitch: SceneCell[] = Array.from({ length: 12 }, (_, k) => ({
      bg: k === 11 ? '#FDE68A' : '#D9C08A',
    }));
    if (arrive !== null && ball && t >= s.release!) {
      const f = Math.min(1, (t - s.release!) / ball.travel);
      pitch[Math.min(11, Math.floor(f * 12))] = { bg: '#D9C08A', text: '🔴', round: true };
    } else if (s.release !== null) pitch[0] = { bg: '#D9C08A', text: '🏃' };
    const need = s.target - s.runs;
    const seen = ball && s.release !== null && t >= s.release;
    // What you can read off the ball: line, length, and how quick it looks.
    const read = ball
      ? `${ball.line} stump, ${ball.length}, ${ball.disguise || ball.travel < 900 ? 'quick' : 'medium pace'}`
      : '';
    return {
      status: s.over
        ? (s.last ?? 'Innings over')
        : s.release === null
          ? `${s.last ? `${s.last} · ` : ''}Need ${need} from ${6 - s.i} balls`
          : seen
            ? `Ball ${s.i + 1}: ${read}`
            : 'Bowler running in…',
      statusTone: s.over ? s.lastTone : s.release === null && s.last ? s.lastTone : 'info',
      stats: [
        { label: 'Score', value: `${s.runs}/${s.wickets}` },
        { label: 'Target', value: String(s.target) },
        { label: 'Balls left', value: String(6 - s.i) },
        { label: 'Over', value: s.log.join(' ') || '—' },
      ],
      grids: [
        { cols: 12, rows: 1, gap: 1, bg: '#16A34A', cells: pitch, fontScale: 0.6, label: 'Pitch' },
      ],
      ...(ball || s.stroke
        ? {
            stage: {
              kind: 'cricket' as const,
              now: t,
              release: s.over ? null : s.release,
              travel: ball?.travel ?? 1000,
              line: ball?.line ?? 'middle',
              length: ball?.length ?? 'good',
              shot: s.stroke ?? null,
            },
          }
        : {}),
      controls: s.over
        ? []
        : s.release === null
          ? [{ label: '🏏 Face the ball', action: { face: true }, tone: 'primary' }]
          : SHOTS.map((x) => ({ label: x.label, action: { shot: x.id } })),
      keys:
        s.release === null
          ? { ' ': { face: true }, Enter: { face: true } }
          : Object.fromEntries(SHOTS.map((x) => [x.key, { shot: x.id }])),
      clock: s.release !== null,
      tickMs: arrive !== null ? Math.max(16, arrive + s.window + 30 - t) : undefined,
      tickAction: arrive !== null ? { tick: true } : undefined,
    };
  },
};

// ---------------------------------------------------------------- Drag race

const GEARS = 5;
export interface DragState {
  rng: number;
  rank: number;
  /** Green light (play time). */
  green: number;
  /** Launched at (null = still on the line). */
  launch: number | null;
  gear: number;
  gearT: number;
  /** Ms each gear takes to reach the perfect shift. */
  ideal: number[];
  /** Perfect band (fraction of the rev range) per gear. */
  band: [number, number][];
  /** Seconds lost so far, and how. */
  lost: number;
  shifts: string[];
  nitro: 'ready' | 'on' | 'used';
  falseStart: boolean;
  /** Opponent's finishing time (s). */
  rival: number;
  finish: number | null;
  lastT: number;
  over: boolean;
}

/** Revs (0-1 of the range) in the current gear at time t. */
export const revsAt = (s: DragState, t: number) =>
  Math.min(1.08, Math.max(0, (t - s.gearT) / s.ideal[s.gear]!) * 0.85);

export const dragrace: SoloRules<DragState> = {
  create(seed, d: Difficulty) {
    const rank = difficultyRank(d);
    const s = { rng: seed >>> 0 } as DragState;
    const ideal = Array.from({ length: GEARS }, (_, g) =>
      Math.round(900 + g * 260 + rand01(s) * 120),
    );
    const half = [0.11, 0.09, 0.07, 0.055, 0.045, 0.035][rank]!;
    // Impossible: each gear has its own sweet spot.
    const band = ideal.map(() => {
      const mid = rank >= 5 ? 0.78 + rand01(s) * 0.14 : 0.85;
      return [mid - half, mid + half] as [number, number];
    });
    const best = ideal.reduce((a, b) => a + b, 0) / 1000 + 0.2;
    return {
      ...s,
      rank,
      green: Math.round(1600 + rand01(s) * 1400),
      launch: null,
      gear: 0,
      gearT: 0,
      ideal,
      band,
      lost: 0,
      shifts: [],
      nitro: 'ready',
      falseStart: false,
      rival: +(best + [1.4, 0.9, 0.55, 0.32, 0.18, 0.08][rank]!).toFixed(3),
      finish: null,
      lastT: 0,
      over: false,
    };
  },
  apply(s, a) {
    if (s.over) fail('The race is over');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    if (a?.tick) {
      // A missed shift: on the limiter too long ends the run in that gear.
      if (n.launch !== null && revsAt(n, t) >= 1.08 && t - n.gearT > n.ideal[n.gear]! * 1.6) {
        n.lost += 1.5;
        n.shifts.push('🔥 Blown');
        n.finish = (n.launch - n.green) / 1000 + n.lost + n.ideal.reduce((x, y) => x + y, 0) / 1000;
        n.over = true;
      }
      return n;
    }
    if (n.launch === null) {
      if (!a?.go) fail('Press Go to launch');
      if (t < n.green) {
        if (n.rank >= 5) {
          n.falseStart = true;
          n.over = true;
          n.finish = null;
          return n;
        }
        n.lost += 0.5;
        n.shifts.push('🚫 Jump start +0.5s');
        n.launch = n.green;
      } else n.launch = t;
      n.gearT = t;
      return n;
    }
    if (a?.nitro) {
      if (n.nitro !== 'ready') fail('Nitro is used up');
      if (n.gear < 2) fail('Save nitro for 3rd gear or higher');
      n.nitro = 'on';
      return n;
    }
    if (!a?.shift) fail('Press Shift');
    const r = revsAt(n, t);
    const [lo, hi] = n.band[n.gear]!;
    const held = (t - n.gearT) / 1000;
    const ideal = n.ideal[n.gear]! / 1000;
    let lose: number;
    let tag: string;
    if (r >= lo && r <= hi) {
      lose = 0;
      tag = '✅ Perfect';
    } else if (r < lo) {
      lose = (ideal - held) * 0.6 + 0.04;
      tag = r < lo - 0.15 ? '🐢 Early' : '🟡 Bit early';
    } else {
      lose = Math.max(0, held - ideal) * 0.7 + 0.04;
      tag = r >= 1.05 ? '🔴 Limiter' : '🟡 Bit late';
    }
    if (n.nitro === 'on') {
      lose -= ideal * 0.12;
      n.nitro = 'used';
      tag += ' + 💨';
    }
    n.lost += lose;
    n.shifts.push(tag);
    n.gear += 1;
    n.gearT = t;
    if (n.gear >= GEARS) {
      n.finish = +(
        (n.launch - n.green) / 1000 +
        n.lost +
        n.ideal.reduce((x, y) => x + y, 0) / 1000 +
        0.2
      ).toFixed(3);
      n.over = true;
    }
    return n;
  },
  status(s) {
    const won = s.finish !== null && s.finish < s.rival;
    return {
      done: s.over,
      won,
      score:
        s.finish === null
          ? 0
          : Math.max(0, Math.round((s.rival + 2 - s.finish) * 200)) + (won ? 200 : 0),
      summary: s.falseStart
        ? 'Jump start: disqualified'
        : s.finish === null
          ? 'Race in progress'
          : `${s.finish.toFixed(3)}s vs ${s.rival.toFixed(3)}s${won ? ', you win!' : ''}`,
    };
  },
  scene(s, t): Scene {
    const lights: SceneCell[] = [0, 1, 2].map((k) => {
      const lit = s.launch === null && t >= s.green - (3 - k) * 500;
      const green = t >= s.green;
      return { round: true, bg: green ? '#22C55E' : lit ? '#EF4444' : '#334155' };
    });
    const r = s.launch !== null && !s.over ? revsAt(s, t) : 0;
    const [lo, hi] = s.band[Math.min(s.gear, GEARS - 1)]!;
    const tach: SceneCell[] = Array.from({ length: 24 }, (_, i) => {
      const v = (i + 0.5) / 24;
      const zone = v >= lo && v <= hi;
      return {
        bg:
          v <= r
            ? zone
              ? '#22C55E'
              : v > hi
                ? '#EF4444'
                : '#3B82F6'
            : zone
              ? '#BBF7D0'
              : '#1E293B',
      };
    });
    // Track: your car moves through the gears; the rival at his pace.
    const yours = s.over
      ? 1
      : s.launch === null
        ? 0
        : (s.gear + Math.min(1, (t - s.gearT) / s.ideal[s.gear]!)) / GEARS;
    const rivalF = s.launch === null ? 0 : Math.min(1, (t - s.green) / 1000 / s.rival);
    const lane = (f: number, car: string): SceneCell[] =>
      Array.from({ length: 16 }, (_, i) => ({
        bg: i === 15 ? '#F8FAFC' : '#334155',
        text: i === Math.min(15, Math.floor(f * 15)) ? car : i === 15 ? '🏁' : '',
      }));
    return {
      status: s.falseStart
        ? 'Jump start! On Impossible that’s a disqualification'
        : s.over
          ? s.finish !== null && s.finish < s.rival
            ? 'You win!'
            : 'Beaten at the line'
          : s.launch === null
            ? t >= s.green
              ? 'GO GO GO!'
              : 'Wait for green…'
            : r > hi
              ? 'Shift now!'
              : `Gear ${s.gear + 1}: shift in the green`,
      statusTone: s.launch === null && t >= s.green ? 'good' : r > hi ? 'bad' : 'info',
      stats: [
        { label: 'Gear', value: s.launch === null ? 'N' : String(Math.min(GEARS, s.gear + 1)) },
        { label: 'Revs', value: `${Math.round(1000 + r * 8000)}` },
        { label: 'Rival', value: `${s.rival.toFixed(2)}s` },
        ...(s.finish !== null ? [{ label: 'Your time', value: `${s.finish.toFixed(3)}s` }] : []),
      ],
      grids: [
        { cols: 3, rows: 1, gap: 6, bg: '#0F172A', cells: lights, label: 'Lights' },
        { cols: 24, rows: 1, gap: 1, bg: '#0F172A', cells: tach, label: 'Rev counter' },
        {
          cols: 16,
          rows: 2,
          gap: 1,
          bg: '#0F172A',
          cells: [...lane(yours, '🏎️'), ...lane(rivalF, '🚙')],
          fontScale: 0.7,
          label: 'You · rival',
        },
      ],
      stage: {
        kind: 'drag',
        now: t,
        green: s.green,
        launched: s.launch !== null,
        // Over the line: whoever was slower is as far behind as their time says.
        you: s.falseStart ? 0 : s.over && s.finish ? Math.min(1, s.rival / s.finish) : yours,
        rival: s.over && s.finish ? Math.min(1, s.finish / s.rival) : rivalF,
        gear: s.gear,
        revs: r,
        band: [lo, hi],
        nitro: s.nitro === 'on',
        over: s.over,
        won: s.finish !== null && s.finish < s.rival,
      },
      lines: s.shifts.map((x, i) => ({
        text: `${i === 0 && x.startsWith('🚫') ? '' : `Shift ${i + 1}: `}${x}`,
        tone: x.startsWith('✅') ? 'good' : x.includes('🔴') || x.includes('🐢') ? 'bad' : 'muted',
      })),
      controls: s.over
        ? []
        : s.launch === null
          ? [{ label: '🚦 Go', action: { go: true }, tone: 'primary' }]
          : [
              { label: '⬆ Shift', action: { shift: true }, tone: 'primary' },
              ...(s.nitro === 'ready' && s.gear >= 2
                ? [{ label: '💨 Nitro', action: { nitro: true } }]
                : []),
            ],
      keys:
        s.launch === null
          ? { ' ': { go: true }, Enter: { go: true } }
          : { ' ': { shift: true }, ArrowUp: { shift: true }, n: { nitro: true } },
      tickMs: s.over ? undefined : 90,
      tickAction: s.over ? undefined : { tick: true },
    };
  },
};

export const SPORTS_RULES = { penalty, superover, dragrace } as const;
