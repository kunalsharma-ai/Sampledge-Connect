/**
 * Quick single-player games for the Games hub (docs/games-hub.md): trivia, rapid fire, quick
 * maths, Word power, reaction time, number guessing, word scramble, sequence memory, pattern
 * match, Block drop and Klondike solitaire. Same contract as games-solo.ts.
 */
import {
  ODD_PAIRS,
  SCRAMBLE_WORDS,
  TRIVIA,
  TRIVIA_CATEGORY_NAMES,
  VOCAB,
  triviaPool,
  type TriviaCategory,
} from './games-hub-content.js';
import { seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import {
  byLevel,
  clock,
  clone,
  fail,
  isInt,
  rngNext,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

const pick = byLevel;
const OPTION_TONE = (i: number, picked: number | null, right: number | null) =>
  picked === null
    ? undefined
    : i === right
      ? ('good' as const)
      : i === picked
        ? ('bad' as const)
        : undefined;

/** Scramble a word so it never reads the same as the answer. */
export function scrambleWord(w: string, rand: () => number): string {
  for (let k = 0; k < 10; k++) {
    const s = shuffle(w.split(''), rand).join('');
    if (s !== w) return s;
  }
  return w.split('').reverse().join('');
}

// ---------------------------------------------------------------- Trivia (solo), rapid fire

export interface TriviaSoloState {
  cat: TriviaCategory | 'mixed';
  rapid: boolean;
  /** Impossible: one wrong answer ends the quiz. */
  suddenDeath?: boolean;
  qs: number[];
  /** Shuffled option order per question. */
  orders: number[][];
  i: number;
  qStart: number;
  /** Seconds per question (0 = no limit). For rapid fire: the whole game. */
  limit: number;
  picked: number | null;
  correct: number;
  wrong: number;
  score: number;
  lastT: number;
  over: boolean;
}
export const RAPID_MS = 60_000;

export function triviaSolo(
  cat: TriviaCategory | 'mixed',
  rapid: boolean,
): SoloRules<TriviaSoloState> {
  const self: SoloRules<TriviaSoloState> = {
    create(seed, difficulty) {
      const rand = seededRandom(seed);
      const pool = shuffle(triviaPool(cat), rand);
      const qs = rapid ? pool : pool.slice(0, 10);
      return {
        cat,
        rapid,
        qs,
        orders: qs.map(() => shuffle([0, 1, 2, 3], rand)),
        i: 0,
        qStart: 0,
        limit: rapid ? 60 : pick(difficulty, 0, 0, 20, 10, 7, 5),
        // Impossible: one wrong answer ends the quiz.
        suddenDeath: !rapid && difficulty === 'impossible',
        picked: null,
        correct: 0,
        wrong: 0,
        score: 0,
        lastT: 0,
        over: false,
      };
    },
    apply(s, a) {
      if (s.over) fail('The quiz is over');
      const t = tOf(a);
      if (t < s.lastT) fail('Out of order');
      const n = clone(s);
      n.lastT = t;
      const q = TRIVIA[n.qs[n.i]!]!;
      if (n.rapid && (t >= RAPID_MS || a?.end)) {
        if (t < RAPID_MS - 250) fail('There is still time');
        n.over = true;
        return n;
      }
      if (a?.next) {
        if (n.picked === null) fail('Answer first');
        const missed = n.picked! < 0 || n.orders[n.i]![n.picked!] !== q.a;
        n.picked = null;
        if (n.suddenDeath && missed) {
          n.over = true;
          return n;
        }
        n.i += 1;
        n.qStart = t;
        if (n.i >= n.qs.length) n.over = true;
        return n;
      }
      if (n.picked !== null) fail('Already answered');
      const timedOut = !n.rapid && n.limit > 0 && t - n.qStart > n.limit * 1000 + 1500;
      if (a?.timeout) {
        if (n.rapid || !n.limit || t - n.qStart < n.limit * 1000 - 250) fail('There is still time');
        n.picked = -1;
        n.wrong += 1;
        return n;
      }
      const k = isInt(a?.answer, 0, 3) ? a.answer : fail('Pick an answer');
      if (timedOut) fail('Time ran out');
      const real = n.orders[n.i]![k]!;
      n.picked = k;
      if (real === q.a) {
        n.correct += 1;
        if (n.rapid) n.score += 10;
        else {
          const quick = n.limit
            ? Math.max(0, n.limit * 1000 - (t - n.qStart)) / (n.limit * 1000)
            : 0;
          n.score += 100 + Math.round(quick * 50);
        }
      } else {
        n.wrong += 1;
        if (n.rapid) n.score = Math.max(0, n.score - 5);
      }
      if (n.rapid) {
        // Rapid fire moves straight on.
        n.picked = null;
        n.i += 1;
        n.qStart = t;
        if (n.i >= n.qs.length) n.over = true;
      }
      return n;
    },
    status(s) {
      return {
        done: s.over,
        won: s.rapid ? s.correct >= 10 : s.correct >= Math.ceil(s.qs.length * 0.7),
        score: s.score,
        summary: `${s.correct} right${s.rapid ? ` in ${RAPID_MS / 1000}s` : ` of ${s.qs.length}`}`,
      };
    },
    scene(s, t) {
      if (s.over) return { status: 'Done!' };
      const q = TRIVIA[s.qs[s.i]!]!;
      const order = s.orders[s.i]!;
      const right = s.picked === null ? null : order.indexOf(q.a);
      const left = s.rapid
        ? RAPID_MS - t
        : s.limit && s.picked === null
          ? s.limit * 1000 - (t - s.qStart)
          : null;
      return {
        promptLabel: s.rapid
          ? `Rapid fire · ${TRIVIA_CATEGORY_NAMES[q.cat]}`
          : `Question ${s.i + 1} of ${s.qs.length} · ${TRIVIA_CATEGORY_NAMES[q.cat]}`,
        prompt: q.q,
        status:
          s.picked === null
            ? s.rapid
              ? 'Right +10, wrong −5'
              : 'Pick an answer'
            : s.picked >= 0 && order[s.picked] === q.a
              ? 'Right!'
              : `The answer is ${q.options[q.a]}`,
        statusTone:
          s.picked === null ? 'info' : s.picked >= 0 && order[s.picked] === q.a ? 'good' : 'bad',
        stats: [
          { label: 'Score', value: String(s.score) },
          { label: 'Right', value: String(s.correct) },
          ...(left !== null
            ? [
                {
                  label: 'Time',
                  value: `${Math.max(0, Math.ceil(left / 1000))}s`,
                  color: left < 5000 ? SCENE.bad : undefined,
                },
              ]
            : []),
        ],
        clock: left !== null,
        buttons: order.map((real, i) => ({
          label: q.options[real]!,
          action: { answer: i },
          disabled: s.picked !== null,
          tone: OPTION_TONE(i, s.picked, right),
        })),
        buttonLayout: 'grid',
        keys: { '1': { answer: 0 }, '2': { answer: 1 }, '3': { answer: 2 }, '4': { answer: 3 } },
        controls:
          s.picked !== null
            ? [
                {
                  label: s.i + 1 >= s.qs.length ? 'See score' : 'Next question',
                  action: { next: true },
                  tone: 'primary',
                },
              ]
            : [],
        tickMs: left !== null ? Math.max(0, left) : undefined,
        tickAction: left !== null ? (s.rapid ? { end: true } : { timeout: true }) : undefined,
      };
    },
  };
  return self;
}

// ---------------------------------------------------------------- Quick maths

export interface MathState {
  rng: number;
  difficulty: Difficulty;
  q: string;
  options: number[];
  answer: number;
  correct: number;
  wrong: number;
  score: number;
  lastT: number;
  over: boolean;
}
export const MATH_MS = 60_000;
function mathNext(s: MathState) {
  const r = () => {
    let v: number;
    [v, s.rng] = rngNext(s.rng);
    return v;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const ops = pick(
    s.difficulty,
    ['+'],
    ['+', '−'],
    ['+', '−', '×'],
    ['+', '−', '×', '÷'],
    ['+', '−', '×', '÷'],
    ['+', '−', '×', '÷'],
  );
  const op = ops[int(0, ops.length - 1)]!;
  let a = 0;
  let b = 0;
  let ans = 0;
  const big = pick(s.difficulty, 10, 20, 50, 99, 199, 999);
  if (op === '+') {
    a = int(1, big);
    b = int(1, big);
    ans = a + b;
  } else if (op === '−') {
    a = int(2, big);
    b = int(1, a);
    ans = a - b;
  } else if (op === '×') {
    a = int(2, pick(s.difficulty, 12, 12, 12, 15, 20, 30));
    b = int(2, pick(s.difficulty, 12, 12, 12, 12, 15, 25));
    ans = a * b;
  } else {
    b = int(2, pick(s.difficulty, 12, 12, 12, 12, 15, 25));
    ans = int(2, pick(s.difficulty, 12, 12, 12, 12, 15, 25));
    a = b * ans;
  }
  const opts = new Set([ans]);
  while (opts.size < 4) {
    // Expert and Impossible: wrong answers sit very close to the right one.
    const spread = pick(s.difficulty, 0.3, 0.2, 0.2, 0.2, 0.05, 0.01);
    const d = int(1, Math.max(3, Math.round(ans * spread)));
    const v = r() < 0.5 ? ans + d : ans - d;
    if (v >= 0) opts.add(v);
  }
  s.q = `${a} ${op} ${b}`;
  s.answer = ans;
  const list = [...opts];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  s.options = list;
}
const quickmath: SoloRules<MathState> = {
  create(seed, difficulty) {
    const s: MathState = {
      rng: seed >>> 0,
      difficulty,
      q: '',
      options: [],
      answer: 0,
      correct: 0,
      wrong: 0,
      score: 0,
      lastT: 0,
      over: false,
    };
    mathNext(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('Time is up');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    if (t >= MATH_MS || a?.end) {
      if (t < MATH_MS - 250) fail('There is still time');
      n.over = true;
      return n;
    }
    const k = isInt(a?.answer, 0, 3) ? a.answer : fail('Pick an answer');
    if (n.options[k] === n.answer) {
      n.correct += 1;
      n.score += 10;
    } else {
      n.wrong += 1;
      n.score = Math.max(0, n.score - 5);
    }
    mathNext(n);
    return n;
  },
  status: (s) => ({
    done: s.over,
    won: s.correct >= 15,
    score: s.score,
    summary: `${s.correct} right, ${s.wrong} wrong`,
  }),
  scene(s, t) {
    const left = MATH_MS - t;
    return {
      promptLabel: 'Quick maths',
      prompt: `${s.q} = ?`,
      status: 'Right +10, wrong −5',
      stats: [
        { label: 'Score', value: String(s.score) },
        {
          label: 'Time',
          value: `${Math.max(0, Math.ceil(left / 1000))}s`,
          color: left < 10_000 ? SCENE.bad : undefined,
        },
      ],
      clock: true,
      buttons: s.options.map((v, i) => ({ label: String(v), action: { answer: i } })),
      buttonLayout: 'grid',
      keys: { '1': { answer: 0 }, '2': { answer: 1 }, '3': { answer: 2 }, '4': { answer: 3 } },
      tickMs: Math.max(0, left),
      tickAction: { end: true },
    };
  },
};

// ---------------------------------------------------------------- Word power (vocabulary)

export interface VocabState {
  words: number[];
  orders: number[][];
  i: number;
  picked: number | null;
  correct: number;
  score: number;
  lastT: number;
  over: boolean;
}
const vocab: SoloRules<VocabState> = {
  create(seed) {
    const rand = seededRandom(seed);
    const words = shuffle(
      VOCAB.map((_, i) => i),
      rand,
    ).slice(0, 10);
    return {
      words,
      orders: words.map(() => shuffle([1, 2, 3, 4], rand)),
      i: 0,
      picked: null,
      correct: 0,
      score: 0,
      lastT: 0,
      over: false,
    };
  },
  apply(s, a) {
    if (s.over) fail('Finished');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.next) {
      if (n.picked === null) fail('Answer first');
      n.picked = null;
      n.i += 1;
      if (n.i >= n.words.length) n.over = true;
      return n;
    }
    if (n.picked !== null) fail('Already answered');
    const k = isInt(a?.answer, 0, 3) ? a.answer : fail('Pick a meaning');
    n.picked = k;
    if (n.orders[n.i]![k] === 1) {
      n.correct += 1;
      n.score += 100;
    }
    return n;
  },
  status: (s) => ({
    done: s.over,
    won: s.correct >= 7,
    score: s.score,
    summary: `${s.correct} of ${s.words.length} right`,
  }),
  scene(s) {
    if (s.over) return { status: 'Done!' };
    const v = VOCAB[s.words[s.i]!]!;
    const order = s.orders[s.i]!;
    const right = s.picked === null ? null : order.indexOf(1);
    return {
      promptLabel: `Word ${s.i + 1} of ${s.words.length}`,
      prompt: `What does “${v[0]}” mean?`,
      status:
        s.picked === null
          ? 'Pick the meaning'
          : order[s.picked] === 1
            ? 'Right!'
            : `It means: ${v[1]}`,
      statusTone: s.picked === null ? 'info' : order[s.picked] === 1 ? 'good' : 'bad',
      stats: [{ label: 'Score', value: String(s.score) }],
      buttons: order.map((k, i) => ({
        label: v[k]!,
        action: { answer: i },
        disabled: s.picked !== null,
        tone: OPTION_TONE(i, s.picked, right),
      })),
      buttonLayout: 'list',
      controls:
        s.picked !== null ? [{ label: 'Next word', action: { next: true }, tone: 'primary' }] : [],
    };
  },
};

// ---------------------------------------------------------------- Reaction time

export interface ReactionState {
  delays: number[];
  round: number;
  phase: 'idle' | 'wait' | 'go';
  waitFrom: number;
  goAt: number;
  times: number[];
  falseStarts: number;
  lastT: number;
}
export const REACTION_ROUNDS = 5;
const reaction: SoloRules<ReactionState> = {
  create(seed) {
    const rand = seededRandom(seed);
    return {
      delays: Array.from({ length: REACTION_ROUNDS * 3 }, () => 1200 + Math.floor(rand() * 2600)),
      round: 0,
      phase: 'idle',
      waitFrom: 0,
      goAt: 0,
      times: [],
      falseStarts: 0,
      lastT: 0,
    };
  },
  apply(s, a) {
    if (s.times.length >= REACTION_ROUNDS) fail('All rounds done');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    const delay = n.delays[n.round % n.delays.length]!;
    if (a?.go) {
      if (n.phase !== 'wait' || t < n.waitFrom + delay - 60) fail('Not yet');
      n.phase = 'go';
      n.goAt = t;
      return n;
    }
    if (!a?.tap) fail('Tap the pad');
    if (n.phase === 'idle') {
      n.phase = 'wait';
      n.waitFrom = t;
    } else if (n.phase === 'wait') {
      // Too soon: that round starts again.
      n.falseStarts += 1;
      n.round += 1;
      n.phase = 'idle';
    } else {
      const ms = t - n.goAt;
      if (ms < 80) fail('Too quick to be real');
      n.times.push(Math.min(ms, 2000));
      n.round += 1;
      n.phase = 'idle';
    }
    return n;
  },
  status(s) {
    const avg = s.times.length
      ? Math.round(s.times.reduce((x, y) => x + y, 0) / s.times.length)
      : 0;
    const done = s.times.length >= REACTION_ROUNDS;
    return {
      done,
      won: done && avg < 350,
      score: done ? Math.max(0, 1000 - avg - s.falseStarts * 50) : 0,
      summary: done ? `Average ${avg} ms` : `${s.times.length}/${REACTION_ROUNDS}`,
    };
  },
  scene(s, t) {
    const avg = s.times.length
      ? Math.round(s.times.reduce((x, y) => x + y, 0) / s.times.length)
      : null;
    const delay = s.delays[s.round % s.delays.length]!;
    const hero =
      s.phase === 'idle'
        ? {
            text: s.times.length ? `${s.times.at(-1)} ms` : '👆',
            caption: s.times.length ? 'Tap for the next round' : 'Tap to start',
            bg: '#334155',
            fg: '#FFFFFF',
            action: { tap: true },
          }
        : s.phase === 'wait'
          ? {
              text: '✋',
              caption: 'Wait for green…',
              bg: '#DC2626',
              fg: '#FFFFFF',
              action: { tap: true },
            }
          : { text: '⚡', caption: 'TAP!', bg: '#16A34A', fg: '#FFFFFF', action: { tap: true } };
    return {
      status: `Round ${Math.min(s.times.length + 1, REACTION_ROUNDS)} of ${REACTION_ROUNDS}`,
      stats: [
        { label: 'Average', value: avg ? `${avg} ms` : '–' },
        {
          label: 'False starts',
          value: String(s.falseStarts),
          color: s.falseStarts ? SCENE.bad : undefined,
        },
      ],
      hero,
      keys: { ' ': { tap: true }, Enter: { tap: true } },
      tickMs: s.phase === 'wait' ? Math.max(0, s.waitFrom + delay - t) : undefined,
      tickAction: s.phase === 'wait' ? { go: true } : undefined,
    };
  },
};

// ---------------------------------------------------------------- Number guessing

export interface GuessState {
  max: number;
  secret: number;
  tries: number;
  maxTries: number;
  lo: number;
  hi: number;
  history: { g: number; hint: 'higher' | 'lower' | 'right' }[];
  lastT: number;
}
const numberguess: SoloRules<GuessState> = {
  create(seed, difficulty) {
    const [max, maxTries] = pick(
      difficulty,
      [20, 8],
      [50, 8],
      [100, 8],
      [1000, 11],
      [1000, 10],
      // Impossible: 1 to 10,000 in 13 tries (halving needs 14 at worst).
      [10000, 13],
    );
    return {
      max,
      secret: 1 + Math.floor(seededRandom(seed)() * max),
      tries: 0,
      maxTries,
      lo: 1,
      hi: max,
      history: [],
      lastT: 0,
    };
  },
  apply(s, a) {
    if (numberguess.status(s).done) fail('Game over');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const raw = typeof a?.guess === 'string' ? Number(a.guess.trim()) : a?.guess;
    const g = isInt(raw, 1, n.max) ? raw : fail(`Guess a whole number from 1 to ${n.max}`);
    n.tries += 1;
    const hint = g === n.secret ? 'right' : g < n.secret ? 'higher' : 'lower';
    if (hint === 'higher') n.lo = Math.max(n.lo, g + 1);
    if (hint === 'lower') n.hi = Math.min(n.hi, g - 1);
    n.history.push({ g, hint });
    return n;
  },
  status(s) {
    const won = s.history.at(-1)?.hint === 'right';
    return {
      done: won || s.tries >= s.maxTries,
      won,
      score: won ? (s.maxTries - s.tries + 1) * 100 : 0,
      summary: won
        ? `Got it in ${s.tries}`
        : s.tries >= s.maxTries
          ? `It was ${s.secret}`
          : `${s.maxTries - s.tries} tries left`,
    };
  },
  scene(s) {
    return {
      prompt: `I’m thinking of a number from 1 to ${s.max}`,
      status: s.history.length
        ? s.history.at(-1)!.hint === 'right'
          ? 'Got it!'
          : `Go ${s.history.at(-1)!.hint}`
        : 'Make a guess',
      statusTone: s.history.at(-1)?.hint === 'right' ? 'good' : 'info',
      stats: [
        { label: 'Tries left', value: String(s.maxTries - s.tries) },
        { label: 'Range', value: `${s.lo}–${s.hi}` },
      ],
      input: {
        placeholder: `A number from ${s.lo} to ${s.hi}`,
        key: 'guess',
        maxLength: 4,
        submitLabel: 'Guess',
      },
      lines: s.history.map((h) => ({
        text: `${h.g} → ${h.hint === 'right' ? '🎯 right!' : h.hint === 'higher' ? '⬆️ higher' : '⬇️ lower'}`,
        tone: h.hint === 'right' ? 'good' : 'info',
      })),
    };
  },
};

// ---------------------------------------------------------------- Word scramble (solo)

export interface ScrambleState {
  words: string[];
  shown: string[];
  i: number;
  hints: number;
  skips: number;
  solved: number;
  score: number;
  feedback: string | null;
  lastT: number;
}
export function scrambleWords(seed: number, difficulty: Difficulty, count: number): string[] {
  const [lo, hi] = pick(difficulty, [3, 5], [4, 6], [6, 8], [8, 12], [10, 13], [12, 20]);
  const all = [...new Set(SCRAMBLE_WORDS)];
  let pool = all.filter((w) => w.length >= lo && w.length <= hi);
  // Too few that long: the longest there are, so that every level has a full game.
  if (pool.length < count * 2)
    pool = all.sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, count * 4);
  return shuffle(pool, seededRandom(seed)).slice(0, count);
}
const scramble: SoloRules<ScrambleState> = {
  create(seed, difficulty) {
    const words = scrambleWords(seed, difficulty, 10);
    const rand = seededRandom(seed ^ 0x9e3779b9);
    return {
      words,
      shown: words.map((w) => scrambleWord(w, rand)),
      i: 0,
      hints: 0,
      skips: 0,
      solved: 0,
      score: 0,
      feedback: null,
      lastT: 0,
    };
  },
  apply(s, a) {
    if (s.i >= s.words.length) fail('All words done');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const w = n.words[n.i]!;
    if (a?.hint) {
      if (n.hints >= w.length - 1) fail('No more hints for this word');
      n.hints += 1;
      return n;
    }
    if (a?.skip) {
      n.feedback = `It was ${w}`;
      n.skips += 1;
      n.i += 1;
      n.hints = 0;
      return n;
    }
    const guess =
      typeof a?.answer === 'string'
        ? a.answer.toUpperCase().replace(/[^A-Z]/g, '')
        : fail('Type the word');
    if (guess === w) {
      n.solved += 1;
      n.score += Math.max(20, 100 - n.hints * 30);
      n.feedback = `✓ ${w}`;
      n.i += 1;
      n.hints = 0;
    } else n.feedback = `✗ ${guess || '…'} isn’t it`;
    return n;
  },
  status: (s) => ({
    done: s.i >= s.words.length,
    won: s.solved >= 7,
    score: s.score,
    summary: `${s.solved} of ${s.words.length} unscrambled`,
  }),
  scene(s) {
    if (s.i >= s.words.length) return { status: 'Done!' };
    const w = s.words[s.i]!;
    return {
      promptLabel: `Word ${s.i + 1} of ${s.words.length}`,
      prompt: s.shown[s.i]!.split('').join(' '),
      status: s.hints
        ? `Starts with ${w.slice(0, s.hints)}…`
        : (s.feedback ?? 'Unscramble the letters'),
      statusTone: s.feedback?.startsWith('✓')
        ? 'good'
        : s.feedback?.startsWith('✗')
          ? 'bad'
          : 'info',
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Solved', value: String(s.solved) },
      ],
      input: { placeholder: 'Your answer', key: 'answer', maxLength: 14, submitLabel: 'Check' },
      controls: [
        { label: '💡 Hint (−30)', action: { hint: true }, tone: 'plain' },
        { label: 'Skip', action: { skip: true }, tone: 'plain' },
      ],
    };
  },
};

// ---------------------------------------------------------------- Sequence memory

export interface SequenceState {
  pads: number;
  rng: number;
  seq: number[];
  phase: 'show' | 'input' | 'over';
  pos: number;
  shownAt: number;
  showMs: number;
  best: number;
  lastT: number;
}
export const PAD_COLORS = [
  '#EF4444',
  '#3B82F6',
  '#22C55E',
  '#EAB308',
  '#A855F7',
  '#F97316',
  '#14B8A6',
  '#EC4899',
  '#64748B',
];
const PAD_EMOJI = ['🟥', '🟦', '🟩', '🟨', '🟪', '🟧', '🩵', '🩷', '⬜'];
function seqGrow(s: SequenceState) {
  let r: number;
  [r, s.rng] = rngNext(s.rng);
  s.seq.push(Math.floor(r * s.pads));
}
const sequence: SoloRules<SequenceState> = {
  create(seed, difficulty) {
    const s: SequenceState = {
      pads: pick(difficulty, 4, 4, 6, 9, 9, 9),
      rng: seed >>> 0,
      seq: [],
      phase: 'show',
      pos: 0,
      shownAt: 0,
      showMs: pick(difficulty, 1100, 900, 700, 500, 380, 260),
      best: 0,
      lastT: 0,
    };
    for (let k = 0; k < 3; k++) seqGrow(s);
    return s;
  },
  apply(s, a) {
    if (s.phase === 'over') fail('Game over');
    const t = tOf(a);
    const n = clone(s);
    n.lastT = Math.max(n.lastT, t);
    if (a?.ready) {
      if (n.phase !== 'show') fail('Already playing');
      n.phase = 'input';
      n.pos = 0;
      return n;
    }
    if (n.phase !== 'input') fail('Watch the sequence first');
    const p = isInt(a?.pad, 0, n.pads - 1) ? a.pad : fail('Tap a pad');
    if (p !== n.seq[n.pos]) {
      n.phase = 'over';
      return n;
    }
    n.pos += 1;
    if (n.pos >= n.seq.length) {
      n.best = n.seq.length;
      seqGrow(n);
      n.phase = 'show';
      n.shownAt = t;
    }
    return n;
  },
  status: (s) => ({
    done: s.phase === 'over',
    won: s.best >= 8,
    score: s.best * 50,
    summary: `Remembered ${s.best} in a row`,
  }),
  scene(s, t) {
    const cols = s.pads === 4 ? 2 : 3;
    return {
      status: s.phase === 'show' ? 'Remember this order…' : `Repeat it: ${s.pos}/${s.seq.length}`,
      prompt: s.phase === 'show' ? s.seq.map((p) => PAD_EMOJI[p]).join(' ') : undefined,
      stats: [{ label: 'Length', value: String(s.seq.length) }],
      grids: [
        {
          cols,
          rows: Math.ceil(s.pads / cols),
          gap: 10,
          cells: Array.from({ length: s.pads }, (_, i) => ({
            bg: PAD_COLORS[i],
            round: false,
            dim: s.phase === 'show',
            action: s.phase === 'input' ? { pad: i } : undefined,
          })),
        },
      ],
      controls:
        s.phase === 'show'
          ? [{ label: 'I’m ready', action: { ready: true }, tone: 'primary' }]
          : [],
      tickMs:
        s.phase === 'show' ? Math.max(0, s.shownAt + s.seq.length * s.showMs + 600 - t) : undefined,
      tickAction: s.phase === 'show' ? { ready: true } : undefined,
    };
  },
};

// ---------------------------------------------------------------- Pattern match (odd one out)

export interface OddState {
  rng: number;
  level: number;
  size: number;
  pair: number;
  odd: number;
  hits: number;
  misses: number;
  score: number;
  lastT: number;
  over: boolean;
}
export const ODD_MS = 45_000;
function oddNext(s: OddState) {
  let r: number;
  s.size = Math.min(7, 3 + Math.floor(s.level / 2));
  [r, s.rng] = rngNext(s.rng);
  s.pair = Math.floor(r * ODD_PAIRS.length);
  [r, s.rng] = rngNext(s.rng);
  s.odd = Math.floor(r * s.size * s.size);
}
const oddone: SoloRules<OddState> = {
  create(seed, difficulty) {
    const s: OddState = {
      rng: seed >>> 0,
      level: pick(difficulty, 0, 0, 2, 5, 8, 11),
      size: 3,
      pair: 0,
      odd: 0,
      hits: 0,
      misses: 0,
      score: 0,
      lastT: 0,
      over: false,
    };
    oddNext(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('Time is up');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    if (t >= ODD_MS || a?.end) {
      if (t < ODD_MS - 250) fail('There is still time');
      n.over = true;
      return n;
    }
    const i = isInt(a?.cell, 0, n.size * n.size - 1) ? a.cell : fail('Tap the odd one');
    if (i === n.odd) {
      n.hits += 1;
      n.score += 10 * n.size;
      n.level += 1;
      oddNext(n);
    } else {
      n.misses += 1;
      n.score = Math.max(0, n.score - 10);
    }
    return n;
  },
  status: (s) => ({ done: s.over, won: s.hits >= 12, score: s.score, summary: `${s.hits} found` }),
  scene(s, t) {
    const [a, b] = ODD_PAIRS[s.pair]!;
    const left = ODD_MS - t;
    return {
      status: 'Tap the one that’s different',
      stats: [
        { label: 'Score', value: String(s.score) },
        {
          label: 'Time',
          value: `${Math.max(0, Math.ceil(left / 1000))}s`,
          color: left < 10_000 ? SCENE.bad : undefined,
        },
      ],
      clock: true,
      grids: [
        {
          cols: s.size,
          rows: s.size,
          gap: 4,
          fontScale: 0.7,
          bg: '#F8FAFC',
          cells: Array.from({ length: s.size * s.size }, (_, i) => ({
            text: i === s.odd ? b : a,
            bg: '#FFFFFF',
            action: { cell: i },
          })),
        },
      ],
      tickMs: Math.max(0, left),
      tickAction: { end: true },
    };
  },
};

// ---------------------------------------------------------------- Block drop

const SHAPES: number[][][] = [
  [[1, 1, 1, 1]],
  [
    [1, 1],
    [1, 1],
  ],
  [
    [0, 1, 0],
    [1, 1, 1],
  ],
  [
    [1, 0, 0],
    [1, 1, 1],
  ],
  [
    [0, 0, 1],
    [1, 1, 1],
  ],
  [
    [0, 1, 1],
    [1, 1, 0],
  ],
  [
    [1, 1, 0],
    [0, 1, 1],
  ],
];
const BLOCK_COLORS = ['#06B6D4', '#EAB308', '#A855F7', '#3B82F6', '#F97316', '#22C55E', '#EF4444'];
export const BLOCK_W = 10;
export const BLOCK_H = 20;
export interface BlockState {
  board: number[];
  rng: number;
  bag: number[];
  piece: { k: number; m: number[][]; r: number; c: number };
  next: number;
  lines: number;
  level: number;
  startLevel: number;
  score: number;
  over: boolean;
  lastT: number;
}
const rotate = (m: number[][]) => m[0]!.map((_, c) => m.map((row) => row[c]!).reverse());
const collides = (b: number[], m: number[][], r: number, c: number) =>
  m.some((row, y) =>
    row.some(
      (v, x) =>
        !!v &&
        (c + x < 0 ||
          c + x >= BLOCK_W ||
          r + y >= BLOCK_H ||
          (r + y >= 0 && !!b[(r + y) * BLOCK_W + c + x])),
    ),
  );
function drawPiece(s: BlockState): number {
  if (!s.bag.length) {
    const bag = [0, 1, 2, 3, 4, 5, 6];
    for (let i = bag.length - 1; i > 0; i--) {
      let r: number;
      [r, s.rng] = rngNext(s.rng);
      const j = Math.floor(r * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
    s.bag = bag;
  }
  return s.bag.shift()!;
}
function spawn(s: BlockState) {
  const k = s.next;
  s.next = drawPiece(s);
  const m = SHAPES[k]!;
  s.piece = { k, m, r: 0, c: Math.floor((BLOCK_W - m[0]!.length) / 2) };
  if (collides(s.board, m, 0, s.piece.c)) s.over = true;
}
function lock(s: BlockState) {
  const { m, r, c, k } = s.piece;
  m.forEach((row, y) =>
    row.forEach((v, x) => v && r + y >= 0 && (s.board[(r + y) * BLOCK_W + c + x] = k + 1)),
  );
  let cleared = 0;
  for (let y = BLOCK_H - 1; y >= 0; y--) {
    if (s.board.slice(y * BLOCK_W, (y + 1) * BLOCK_W).every((v) => v)) {
      s.board.splice(y * BLOCK_W, BLOCK_W);
      s.board.unshift(...Array(BLOCK_W).fill(0));
      cleared++;
      y++;
    }
  }
  s.lines += cleared;
  s.score += [0, 100, 300, 500, 800][cleared]! * s.level;
  s.level = s.startLevel + Math.floor(s.lines / 10);
  spawn(s);
}
export const blockTickMs = (level: number) => Math.max(80, 800 - (level - 1) * 70);
const blockdrop: SoloRules<BlockState> = {
  create(seed, difficulty) {
    const start = pick(difficulty, 1, 1, 4, 7, 9, 11);
    const s = {
      board: Array(BLOCK_W * BLOCK_H).fill(0),
      rng: seed >>> 0,
      bag: [],
      piece: { k: 0, m: [[1]], r: 0, c: 0 },
      next: 0,
      lines: 0,
      level: start,
      startLevel: start,
      score: 0,
      over: false,
      lastT: 0,
    } as BlockState;
    s.next = drawPiece(s);
    spawn(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('Game over');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const p = n.piece;
    switch (a?.m) {
      case 'L':
        if (!collides(n.board, p.m, p.r, p.c - 1)) p.c -= 1;
        break;
      case 'R':
        if (!collides(n.board, p.m, p.r, p.c + 1)) p.c += 1;
        break;
      case 'rot': {
        const m = rotate(p.m);
        for (const dc of [0, -1, 1, -2, 2])
          if (!collides(n.board, m, p.r, p.c + dc)) {
            p.m = m;
            p.c += dc;
            break;
          }
        break;
      }
      case 'D':
      case 'g':
        if (!collides(n.board, p.m, p.r + 1, p.c)) {
          p.r += 1;
          if (a.m === 'D') n.score += 1;
        } else lock(n);
        break;
      case 'drop': {
        while (!collides(n.board, p.m, p.r + 1, p.c)) {
          p.r += 1;
          n.score += 2;
        }
        lock(n);
        break;
      }
      case 'end':
        n.over = true;
        break;
      default:
        fail('Unknown move');
    }
    return n;
  },
  status: (s) => ({
    done: s.over,
    won: s.lines >= 20,
    score: s.score,
    summary: `${s.lines} lines, level ${s.level}`,
  }),
  scene(s) {
    const cells: SceneCell[] = s.board.map((v) => ({ bg: v ? BLOCK_COLORS[v - 1] : '#0F172A' }));
    let ghost = s.piece.r;
    while (!collides(s.board, s.piece.m, ghost + 1, s.piece.c)) ghost++;
    s.piece.m.forEach((row, y) =>
      row.forEach((v, x) => {
        if (!v) return;
        const gi = (ghost + y) * BLOCK_W + s.piece.c + x;
        if (ghost + y >= 0 && !s.board[gi])
          cells[gi] = { bg: '#1E293B', ring: BLOCK_COLORS[s.piece.k] };
      }),
    );
    s.piece.m.forEach((row, y) =>
      row.forEach((v, x) => {
        if (v && s.piece.r + y >= 0)
          cells[(s.piece.r + y) * BLOCK_W + s.piece.c + x] = { bg: BLOCK_COLORS[s.piece.k] };
      }),
    );
    const nextM = SHAPES[s.next]!;
    return {
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Lines', value: String(s.lines) },
        { label: 'Level', value: String(s.level) },
      ],
      grids: [
        { cols: BLOCK_W, rows: BLOCK_H, gap: 1, bg: '#020617', cells },
        {
          label: 'Next',
          cols: 4,
          rows: 2,
          gap: 1,
          bg: '#020617',
          cells: Array.from({ length: 8 }, (_, i) => ({
            bg: nextM[Math.floor(i / 4)]?.[i % 4] ? BLOCK_COLORS[s.next] : '#0F172A',
          })),
        },
      ],
      controls: [
        { label: '◀', action: { m: 'L' } },
        { label: '⟳', action: { m: 'rot' } },
        { label: '▶', action: { m: 'R' } },
        { label: '▼', action: { m: 'D' } },
        { label: '⤓ Drop', action: { m: 'drop' }, tone: 'primary' },
      ],
      keys: {
        ArrowLeft: { m: 'L' },
        ArrowRight: { m: 'R' },
        ArrowUp: { m: 'rot' },
        ArrowDown: { m: 'D' },
        ' ': { m: 'drop' },
        // "Rotate piece" (R by default, docs/shortcuts.md).
        r: { m: 'rot' },
      },
      tickMs: s.over ? undefined : blockTickMs(s.level),
      tickAction: { m: 'g' },
    };
  },
};

// ---------------------------------------------------------------- Klondike solitaire

const SUITS = ['♠', '♥', '♦', '♣'];
const suit = (c: number) => Math.floor(c / 13);
const rank = (c: number) => (c % 13) + 1;
const red = (c: number) => suit(c) === 1 || suit(c) === 2;
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const cardName = (c: number) => `${RANKS[rank(c)]}${SUITS[suit(c)]}`;

export interface SolitaireState {
  stock: number[];
  waste: number[];
  found: number[][];
  tab: { down: number[]; up: number[] }[];
  sel: { pile: string; idx: number } | null;
  draw: 1 | 3;
  /** Passes back through the deck left (null = unlimited). */
  redeals?: number | null;
  moves: number;
  score: number;
  lastT: number;
}
type Pile = { kind: 'w' } | { kind: 'f'; i: number } | { kind: 't'; i: number };
const parsePile = (p: unknown): Pile => {
  if (p === 'w') return { kind: 'w' };
  if (typeof p === 'string' && /^[ft]\d$/.test(p)) {
    const i = Number(p[1]);
    if (p[0] === 'f' && i < 4) return { kind: 'f', i };
    if (p[0] === 't' && i < 7) return { kind: 't', i };
  }
  return fail('Pick a pile');
};
function takeCards(s: SolitaireState, sel: { pile: string; idx: number }): number[] {
  const p = parsePile(sel.pile);
  if (p.kind === 'w') return s.waste.length ? [s.waste.at(-1)!] : [];
  if (p.kind === 'f') return s.found[p.i]!.length ? [s.found[p.i]!.at(-1)!] : [];
  const up = s.tab[p.i]!.up;
  return sel.idx >= 0 && sel.idx < up.length ? up.slice(sel.idx) : [];
}
function canPlace(s: SolitaireState, cards: number[], dest: Pile): boolean {
  const c = cards[0]!;
  if (dest.kind === 'w') return false;
  if (dest.kind === 'f') {
    if (cards.length !== 1) return false;
    const f = s.found[dest.i]!;
    return f.length
      ? suit(f.at(-1)!) === suit(c) && rank(c) === rank(f.at(-1)!) + 1
      : rank(c) === 1;
  }
  const t = s.tab[dest.i]!;
  if (!t.up.length && !t.down.length) return rank(c) === 13;
  const top = t.up.at(-1);
  return top !== undefined && red(top) !== red(c) && rank(c) === rank(top) - 1;
}
function moveCards(s: SolitaireState, sel: { pile: string; idx: number }, dest: Pile) {
  const src = parsePile(sel.pile);
  const cards = takeCards(s, sel);
  if (src.kind === 'w') s.waste.pop();
  else if (src.kind === 'f') s.found[src.i]!.pop();
  else {
    const t = s.tab[src.i]!;
    t.up.splice(sel.idx);
    if (!t.up.length && t.down.length) {
      t.up.push(t.down.pop()!);
      s.score += 5;
    }
  }
  if (dest.kind === 'f') {
    s.found[dest.i]!.push(...cards);
    s.score += src.kind === 'f' ? 0 : 10;
  } else if (dest.kind === 't') {
    s.tab[dest.i]!.up.push(...cards);
    if (src.kind === 'w') s.score += 5;
    if (src.kind === 'f') s.score = Math.max(0, s.score - 15);
  }
  s.moves += 1;
}
const solitaire: SoloRules<SolitaireState> = {
  create(seed, difficulty) {
    const deck = shuffle(
      Array.from({ length: 52 }, (_, i) => i),
      seededRandom(seed),
    );
    const tab = Array.from({ length: 7 }, (_, i) => {
      const cards = deck.splice(0, i + 1);
      return { down: cards.slice(0, -1), up: cards.slice(-1) };
    });
    return {
      stock: deck,
      waste: [],
      found: [[], [], [], []],
      tab,
      sel: null,
      draw: pick<1 | 3>(difficulty, 1, 1, 1, 3, 3, 3),
      // Impossible: the waste goes back to the stock only once.
      redeals: difficulty === 'impossible' ? 1 : null,
      moves: 0,
      score: 0,
      lastT: 0,
    };
  },
  apply(s, a) {
    if (solitaire.status(s).done) fail('All cards are home');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.draw) {
      n.sel = null;
      if (!n.stock.length) {
        if (!n.waste.length) fail('No cards left to draw');
        if (n.redeals != null) {
          if (n.redeals <= 0) fail('No more passes through the deck');
          n.redeals -= 1;
        }
        n.stock = n.waste.reverse();
        n.waste = [];
        n.score = Math.max(0, n.score - (n.draw === 1 ? 20 : 0));
      } else n.waste.push(...n.stock.splice(-n.draw).reverse());
      n.moves += 1;
      return n;
    }
    if (a?.auto) {
      n.sel = null;
      let moved = true;
      while (moved) {
        moved = false;
        const sources = [
          { pile: 'w', idx: 0 },
          ...n.tab.map((t, i) => ({ pile: `t${i}`, idx: t.up.length - 1 })),
        ];
        for (const src of sources) {
          const cards = takeCards(n, src);
          if (cards.length !== 1) continue;
          for (let f = 0; f < 4; f++)
            if (canPlace(n, cards, { kind: 'f', i: f })) {
              moveCards(n, src, { kind: 'f', i: f });
              moved = true;
              break;
            }
          if (moved) break;
        }
      }
      return n;
    }
    const tap = a?.tap as { pile?: unknown; idx?: unknown } | undefined;
    if (!tap) return fail('Tap a card');
    const dest = parsePile(tap.pile);
    const idx = typeof tap.idx === 'number' ? tap.idx : -1;
    const pileId = String(tap.pile);
    if (n.sel) {
      if (n.sel.pile === pileId) {
        n.sel = null;
        return n;
      }
      const cards = takeCards(n, n.sel);
      if (cards.length && canPlace(n, cards, dest)) {
        moveCards(n, n.sel, dest);
        n.sel = null;
        return n;
      }
    }
    // Pick up a card (or a run of face-up cards) to move.
    const pickSel = { pile: pileId, idx: dest.kind === 't' ? idx : 0 };
    n.sel = takeCards(n, pickSel).length ? pickSel : null;
    return n;
  },
  status(s) {
    const home = s.found.reduce((x, f) => x + f.length, 0);
    const won = home === 52;
    return {
      done: won,
      won,
      score: won ? s.score + Math.max(0, 700 - Math.floor(s.lastT / 1000)) : s.score,
      summary: won ? `Solved in ${s.moves} moves` : `${home}/52 cards home`,
    };
  },
  scene(s, t) {
    const card = (c: number, sel: boolean, action: unknown): SceneCell => ({
      text: cardName(c),
      bg: '#FFFFFF',
      fg: red(c) ? '#DC2626' : '#0F172A',
      bold: true,
      ring: sel ? '#6366F1' : undefined,
      action,
    });
    const cells: SceneCell[] = [];
    cells.push(
      s.stock.length
        ? { text: String(s.stock.length), bg: '#1D4ED8', fg: '#FFFFFF', action: { draw: true } }
        : { text: '↻', bg: '#334155', fg: '#FFFFFF', action: { draw: true } },
    );
    cells.push(
      s.waste.length
        ? card(s.waste.at(-1)!, s.sel?.pile === 'w', { tap: { pile: 'w', idx: 0 } })
        : { bg: '#14532D' },
    );
    cells.push({});
    for (let f = 0; f < 4; f++) {
      const top = s.found[f]!.at(-1);
      cells.push(
        top !== undefined
          ? card(top, s.sel?.pile === `f${f}`, { tap: { pile: `f${f}`, idx: 0 } })
          : { text: 'A', fg: '#4ADE80', bg: '#14532D', action: { tap: { pile: `f${f}`, idx: 0 } } },
      );
    }
    const rows = Math.max(1, ...s.tab.map((x) => x.down.length + x.up.length));
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < 7; c++) {
        const col = s.tab[c]!;
        const len = col.down.length + col.up.length;
        if (r < col.down.length) cells.push({ bg: '#1D4ED8', ring: '#93C5FD' });
        else if (r < len) {
          const k = r - col.down.length;
          cells.push(
            card(col.up[k]!, s.sel?.pile === `t${c}` && k >= s.sel.idx, {
              tap: { pile: `t${c}`, idx: k },
            }),
          );
        } else if (r === 0)
          cells.push({ bg: '#14532D', action: { tap: { pile: `t${c}`, idx: -1 } } });
        else cells.push({});
      }
    return {
      status: s.sel ? 'Now tap where it goes' : 'Build up the four piles from Ace to King',
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Moves', value: String(s.moves) },
        { label: 'Time', value: clock(t) },
      ],
      clock: true,
      grids: [{ cols: 7, rows: rows + 1, gap: 3, bg: '#166534', fontScale: 0.36, cells }],
      controls: [
        { label: s.draw === 3 ? 'Draw 3' : 'Draw', action: { draw: true } },
        { label: 'Send cards home', action: { auto: true }, tone: 'primary' },
      ],
    };
  },
};

export const QUICK_RULES = {
  quickmath,
  vocab,
  reaction,
  numberguess,
  scramble,
  sequence,
  oddone,
  blockdrop,
  solitaire,
} satisfies Record<string, SoloRules>;
