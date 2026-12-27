/**
 * Mathematics & Calculation arena (docs/brain-arena.md → Maths). Nine games on one round engine:
 * questions come from the seed (same seed and level → same questions on every device and on the
 * server), answers are logged as `{t, a}`, and the server replays them before scoring.
 *
 * Every question carries a worked explanation that is shown after a wrong answer.
 * Levels change number sizes, steps and clocks. Impossible is sudden death: the first wrong
 * answer or timeout ends the round.
 */
import { GameMoveError, seededRandom, shuffle } from './games-rules.js';
import { byLevel, difficultyRank, type Difficulty } from './games-solo.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import type { BrainGame, BrainRules } from './brain-arena.js';

export type MathAnswerKind = 'number' | 'choice' | 'fraction' | 'expr';
export interface MathQuestion {
  kind: MathAnswerKind;
  /** What to solve ("47 + 38", "12, 17, 22, ?"). */
  prompt: string;
  /** Small label over the prompt ("Addition", "Discount"). */
  label: string;
  /** number: the value; choice: index into choices; fraction: value of a/b; expr: target. */
  answer: number;
  /** Accepted distance from the answer (decimals). */
  tol?: number;
  choices?: string[];
  /** Expression puzzles: the numbers to use, each once. */
  numbers?: number[];
  /** Chain: the steps shown one at a time before answering. */
  steps?: string[];
  /** How to get the answer. */
  explain: string;
  /** Expression puzzles: one working answer (shown after the question). */
  solution?: string;
}

export interface MathAnswerLog {
  ok: boolean;
  /** Milliseconds from the question appearing to the answer. */
  ms: number;
  /** What was answered (null = time ran out). */
  given: string | null;
}

export interface MathRoundState {
  game: string;
  variant: string | null;
  level: Difficulty;
  qs: MathQuestion[];
  /** Current question index. */
  i: number;
  right: number;
  wrong: number;
  answers: MathAnswerLog[];
  /** Play time the current question appeared. */
  qT: number;
  lastT: number;
  /** Sprint games: the whole round's clock (ms); otherwise null. */
  roundMs: number | null;
  /** Per-question clock (ms); null for sprint games. */
  perQMs: number | null;
  /** Extra time before the clock starts (Chain: the steps being shown). */
  showMs: number;
  done: boolean;
  ended: 'all' | 'time' | 'sudden' | null;
  score: number;
}

type R = () => number;
const int = (r: R, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pickOne = <T>(r: R, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const round2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number) =>
  Number.isInteger(x) ? x.toLocaleString('en-US') : String(round2(x)).replace(/\.?0+$/, '');
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const lv = (d: Difficulty) => difficultyRank(d);

/** Four answer options round the right one, distinct, shuffled; returns choices + index. */
function options(r: R, right: number, spread: number, fmtx = fmt): [string[], number] {
  const set = new Set<number>([right]);
  let guard = 0;
  while (set.size < 4 && guard++ < 50) {
    const d = int(r, 1, Math.max(2, spread)) * (r() < 0.5 ? -1 : 1);
    set.add(Number.isInteger(right) ? right + d : round2(right + d * (spread / 10)));
  }
  const all = shuffle([...set], r);
  return [all.map(fmtx), all.indexOf(right)];
}

// ---------------------------------------------------------------- A. Quick calculation

export const QUICK_VARIANTS = [
  { id: 'add', title: 'Addition', emoji: '➕', blurb: 'Add two numbers' },
  { id: 'sub', title: 'Subtraction', emoji: '➖', blurb: 'Take one from another' },
  { id: 'mul', title: 'Multiplication', emoji: '✖️', blurb: 'Products, fast' },
  { id: 'div', title: 'Division', emoji: '➗', blurb: 'Exact divisions' },
  { id: 'mixed', title: 'Mixed', emoji: '🔀', blurb: 'All four, shuffled' },
] as const;

function quickQ(r: R, d: Difficulty, op: string): MathQuestion {
  const L = lv(d);
  const o = op === 'mixed' ? pickOne(r, ['add', 'sub', 'mul', 'div']) : op;
  if (o === 'add' || o === 'sub') {
    const hi = [20, 50, 100, 500, 2000, 10000][L]!;
    let a = int(r, Math.ceil(hi / 10), hi);
    let b = int(r, Math.ceil(hi / 20), hi);
    if (o === 'sub' && b > a && L < 3) [a, b] = [b, a];
    const ans = o === 'add' ? a + b : a - b;
    const tens = Math.floor(b / 10) * 10;
    const explain =
      o === 'add'
        ? `${fmt(a)} + ${fmt(b)} = ${fmt(ans)}${tens && b % 10 ? ` (${fmt(a)} + ${fmt(tens)} = ${fmt(a + tens)}, then + ${b % 10})` : ''}`
        : `${fmt(a)} − ${fmt(b)} = ${fmt(ans)}${tens && b % 10 ? ` (${fmt(a)} − ${fmt(tens)} = ${fmt(a - tens)}, then − ${b % 10})` : ''}`;
    return {
      kind: 'number',
      label: o === 'add' ? 'Addition' : 'Subtraction',
      prompt: `${fmt(a)} ${o === 'add' ? '+' : '−'} ${fmt(b)}`,
      answer: ans,
      explain,
    };
  }
  const [ha, hb] = [
    [9, 5],
    [10, 10],
    [12, 12],
    [25, 15],
    [99, 19],
    [999, 49],
  ][L]!;
  const a = int(r, 2, ha!);
  const b = int(r, 2, hb!);
  if (o === 'mul') {
    const ans = a * b;
    const split =
      a > 10 && a % 10
        ? ` (${Math.floor(a / 10) * 10} × ${b} = ${fmt(Math.floor(a / 10) * 10 * b)}, plus ${a % 10} × ${b} = ${(a % 10) * b})`
        : '';
    return {
      kind: 'number',
      label: 'Multiplication',
      prompt: `${fmt(a)} × ${fmt(b)}`,
      answer: ans,
      explain: `${fmt(a)} × ${fmt(b)} = ${fmt(ans)}${split}`,
    };
  }
  return {
    kind: 'number',
    label: 'Division',
    prompt: `${fmt(a * b)} ÷ ${fmt(b)}`,
    answer: a,
    explain: `${fmt(a * b)} ÷ ${fmt(b)} = ${fmt(a)}, because ${fmt(a)} × ${fmt(b)} = ${fmt(a * b)}`,
  };
}

// ---------------------------------------------------------------- B. Mental maths chain

function chainQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const n = [3, 4, 5, 6, 7, 8][L]!;
  let v = int(r, 2, [10, 15, 20, 30, 50, 99][L]!);
  const steps = [fmt(v)];
  const work: string[] = [fmt(v)];
  for (let k = 0; k < n; k++) {
    const ops = L >= 2 ? ['+', '−', '×', '÷'] : ['+', '−', '×'];
    let op = pickOne(r, ops);
    let x: number;
    if (op === '÷') {
      const divs = [2, 3, 4, 5, 6, 7, 8, 9].filter((q) => v % q === 0 && v / q >= 1);
      if (!divs.length) op = '+';
    }
    if (op === '×') {
      x = int(r, 2, L >= 4 ? 9 : 5);
      if (Math.abs(v * x) > [100, 200, 400, 1000, 3000, 9999][L]!) {
        op = '−';
        x = int(r, 1, Math.min(20, Math.max(1, v)));
      }
    } else if (op === '÷') {
      const divs = [2, 3, 4, 5, 6, 7, 8, 9].filter((q) => v % q === 0);
      x = pickOne(r, divs);
    } else x = int(r, 1, [9, 15, 20, 40, 60, 99][L]!);
    const before = v;
    v = op === '+' ? v + x : op === '−' ? v - x : op === '×' ? v * x : v / x;
    steps.push(`${op} ${fmt(x)}`);
    work.push(`${fmt(before)} ${op} ${fmt(x)} = ${fmt(v)}`);
  }
  return {
    kind: 'number',
    label: 'Chain',
    prompt: 'What is the result?',
    steps,
    answer: v,
    explain: work.slice(1).join(' → '),
  };
}

// ---------------------------------------------------------------- C. Multiplication master

export const TABLE_VARIANT_PATTERN = 'mix|t(?:[2-9]|1\\d|2[0-5])';
function tablesQ(r: R, d: Difficulty, v: string): MathQuestion {
  const L = lv(d);
  const tm = /^t(\d+)$/.exec(v);
  const a = tm ? Number(tm[1]) : int(r, 2, [5, 10, 12, 15, 20, 25][L]!);
  const b = int(r, tm ? 1 : 2, [10, 10, 12, 12, 15, 20][L]!);
  const flip = r() < 0.5;
  const ans = a * b;
  // Expert and Impossible also ask backwards: ? × b = product.
  if (L >= 4 && r() < 0.4)
    return {
      kind: 'number',
      label: `Table of ${a}`,
      prompt: `? × ${b} = ${ans}`,
      answer: a,
      explain: `${ans} ÷ ${b} = ${a}, so ${a} × ${b} = ${ans}`,
    };
  return {
    kind: 'number',
    label: `Table of ${a}`,
    prompt: flip ? `${b} × ${a}` : `${a} × ${b}`,
    answer: ans,
    explain: `${a} × ${b} = ${ans}${b > 1 ? ` (${a} × ${b - 1} = ${a * (b - 1)}, plus one more ${a})` : ''}`,
  };
}

// ---------------------------------------------------------------- D. Number sequence finder

function sequenceQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const kinds = [
    ['arith', 'arith', 'even'],
    ['arith', 'geo', 'squares'],
    ['arith', 'geo', 'squares', 'fib', 'alt'],
    ['geo', 'squares', 'fib', 'alt', 'diffs', 'cubes'],
    ['fib', 'alt', 'diffs', 'cubes', 'primes', 'tri', 'mulAdd'],
    ['alt', 'diffs', 'cubes', 'primes', 'mulAdd', 'interleave', 'tri'],
  ][L]!;
  const k = pickOne(r, kinds);
  const len = L >= 3 ? 6 : 5;
  let seq: number[] = [];
  let rule = '';
  switch (k) {
    case 'arith':
    case 'even': {
      const a = int(r, 1, 30);
      const s =
        k === 'even' ? 2 : int(r, 2, [5, 9, 15, 25, 40, 60][L]!) * (L >= 2 && r() < 0.3 ? -1 : 1);
      seq = Array.from({ length: len + 1 }, (_, i) => a + i * s);
      rule = `Each number ${s > 0 ? 'adds' : 'takes away'} ${Math.abs(s)}.`;
      break;
    }
    case 'geo': {
      const a = int(r, 1, 5);
      const m = int(r, 2, L >= 3 ? 4 : 3);
      seq = Array.from({ length: len + 1 }, (_, i) => a * m ** i);
      rule = `Each number is the one before × ${m}.`;
      break;
    }
    case 'squares': {
      const o = int(r, 1, 6);
      seq = Array.from({ length: len + 1 }, (_, i) => (i + o) ** 2);
      rule = `Square numbers: ${o}², ${o + 1}², ${o + 2}²…`;
      break;
    }
    case 'cubes': {
      const o = int(r, 1, 4);
      seq = Array.from({ length: len + 1 }, (_, i) => (i + o) ** 3);
      rule = `Cube numbers: ${o}³, ${o + 1}³, ${o + 2}³…`;
      break;
    }
    case 'fib': {
      const a = int(r, 1, 5);
      const b = int(r, a, 8);
      seq = [a, b];
      while (seq.length < len + 1) seq.push(seq[seq.length - 1]! + seq[seq.length - 2]!);
      rule = 'Each number is the sum of the two before it.';
      break;
    }
    case 'alt': {
      const a = int(r, 2, 9);
      const p = int(r, 2, 9);
      const q = int(r, 1, 5);
      seq = [a];
      while (seq.length < len + 1)
        seq.push(seq.length % 2 ? seq[seq.length - 1]! + p : seq[seq.length - 1]! - q);
      rule = `It alternates: + ${p}, then − ${q}.`;
      break;
    }
    case 'diffs': {
      const a = int(r, 1, 10);
      const s = int(r, 1, 4);
      seq = [a];
      for (let i = 0; seq.length < len + 1; i++) seq.push(seq[seq.length - 1]! + s + i * s);
      rule = `The gaps grow: + ${s}, + ${2 * s}, + ${3 * s}…`;
      break;
    }
    case 'primes': {
      const P = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61];
      const o = int(r, 0, 6);
      seq = P.slice(o, o + len + 1);
      rule = 'Prime numbers in order (only divisible by 1 and themselves).';
      break;
    }
    case 'tri': {
      const o = int(r, 1, 5);
      seq = Array.from({ length: len + 1 }, (_, i) => ((i + o) * (i + o + 1)) / 2);
      rule = 'Triangle numbers: the gaps go up by one each time.';
      break;
    }
    case 'mulAdd': {
      const m = int(r, 2, 3);
      const c = int(r, 1, 4);
      seq = [int(r, 1, 4)];
      while (seq.length < len + 1) seq.push(seq[seq.length - 1]! * m + c);
      rule = `Each number is the one before × ${m} + ${c}.`;
      break;
    }
    default: {
      // Two series woven together.
      const a = int(r, 1, 9);
      const b = int(r, 20, 40);
      const s = int(r, 2, 6);
      const t2 = int(r, 2, 6);
      seq = Array.from({ length: len + 1 }, (_, i) =>
        i % 2 ? b - Math.floor(i / 2) * t2 : a + (i / 2) * s,
      );
      rule = `Two sequences take turns: ${a}, ${a + s}… (+ ${s}) and ${b}, ${b - t2}… (− ${t2}).`;
    }
  }
  const ans = seq[len]!;
  return {
    kind: 'number',
    label: 'What comes next?',
    prompt: `${seq.slice(0, len).map(fmt).join(', ')}, ?`,
    answer: ans,
    explain: `${rule} So the next number is ${fmt(ans)}.`,
  };
}

// ---------------------------------------------------------------- E. Missing number

function missingQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const hi = [10, 20, 50, 100, 200, 500][L]!;
  if (L >= 3 && r() < 0.5) {
    // BODMAS with a blank: (a + ?) × b = c  or  a × ? − b = c
    const a = int(r, 2, 20);
    const x = int(r, 2, 20);
    const b = int(r, 2, L >= 4 ? 12 : 9);
    if (r() < 0.5) {
      const c = (a + x) * b;
      return {
        kind: 'number',
        label: 'Fill the blank',
        prompt: `(${a} + ?) × ${b} = ${c}`,
        answer: x,
        explain: `${c} ÷ ${b} = ${c / b}, and ${c / b} − ${a} = ${x}.`,
      };
    }
    const c = a * x - b;
    return {
      kind: 'number',
      label: 'Fill the blank',
      prompt: `${a} × ? − ${b} = ${c}`,
      answer: x,
      explain: `${c} + ${b} = ${c + b}, and ${c + b} ÷ ${a} = ${x}.`,
    };
  }
  const op = pickOne(r, L === 0 ? ['+', '−'] : ['+', '−', '×', '÷']);
  const a = int(r, 2, op === '×' || op === '÷' ? Math.min(hi, 12 + L * 4) : hi);
  const b = int(r, 2, op === '×' || op === '÷' ? Math.min(hi, 12 + L * 4) : hi);
  const left = r() < 0.5;
  let prompt: string;
  let ans: number;
  let explain: string;
  if (op === '+') {
    const c = a + b;
    prompt = left ? `? + ${b} = ${c}` : `${a} + ? = ${c}`;
    ans = left ? a : b;
    explain = `${c} − ${left ? b : a} = ${ans}.`;
  } else if (op === '−') {
    const big = Math.max(a, b) + Math.min(a, b);
    const c = big - b;
    prompt = left ? `? − ${b} = ${c}` : `${big} − ? = ${c}`;
    ans = left ? big : b;
    explain = left ? `${c} + ${b} = ${big}.` : `${big} − ${c} = ${b}.`;
  } else if (op === '×') {
    const c = a * b;
    prompt = left ? `? × ${b} = ${c}` : `${a} × ? = ${c}`;
    ans = left ? a : b;
    explain = `${c} ÷ ${left ? b : a} = ${ans}.`;
  } else {
    const c = a * b;
    prompt = left ? `? ÷ ${b} = ${a}` : `${c} ÷ ? = ${a}`;
    ans = left ? c : b;
    explain = left ? `${a} × ${b} = ${c}.` : `${c} ÷ ${a} = ${b}.`;
  }
  return { kind: 'number', label: 'Fill the blank', prompt, answer: ans, explain };
}

// ---------------------------------------------------------------- F. Percentage master

function percentQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const types = [
    ['of'],
    ['of', 'discount'],
    ['of', 'discount', 'increase', 'decrease'],
    ['discount', 'increase', 'decrease', 'profit', 'whatPct'],
    ['profit', 'whatPct', 'reverse', 'successive', 'loss'],
    ['reverse', 'successive', 'loss', 'whatPct', 'profit'],
  ][L]!;
  const k = pickOne(r, types);
  const pct = pickOne(
    r,
    L <= 1 ? [10, 20, 25, 50, 75] : [5, 10, 12, 15, 20, 25, 30, 40, 45, 60, 75],
  );
  const base = pickOne(
    r,
    L <= 1 ? [40, 60, 80, 100, 120, 200, 400] : [80, 150, 240, 360, 480, 640, 750, 1200, 2500],
  );
  switch (k) {
    case 'of': {
      const ans = round2((pct / 100) * base);
      return {
        kind: 'number',
        label: 'Percentage of',
        prompt: `${pct}% of ${fmt(base)}`,
        answer: ans,
        tol: 0.01,
        explain: `${pct}% = ${pct}/100. ${fmt(base)} × ${pct} ÷ 100 = ${fmt(ans)}.`,
      };
    }
    case 'discount': {
      const ans = round2(base * (1 - pct / 100));
      return {
        kind: 'number',
        label: 'Discount',
        prompt: `A ₹${fmt(base)} item has ${pct}% off. What do you pay?`,
        answer: ans,
        tol: 0.01,
        explain: `${pct}% of ${fmt(base)} = ${fmt(round2((base * pct) / 100))}. ${fmt(base)} − ${fmt(round2((base * pct) / 100))} = ${fmt(ans)}.`,
      };
    }
    case 'increase':
    case 'decrease': {
      const up = k === 'increase';
      const ans = round2(base * (1 + ((up ? 1 : -1) * pct) / 100));
      return {
        kind: 'number',
        label: up ? 'Increase' : 'Decrease',
        prompt: `${fmt(base)} ${up ? 'increased' : 'decreased'} by ${pct}%`,
        answer: ans,
        tol: 0.01,
        explain: `${fmt(base)} × ${up ? `1.${String(pct).padStart(2, '0')}` : fmt((100 - pct) / 100)} = ${fmt(ans)}.`,
      };
    }
    case 'profit':
    case 'loss': {
      const profit = k === 'profit';
      const sell = round2(base * (1 + ((profit ? 1 : -1) * pct) / 100));
      return {
        kind: 'number',
        label: profit ? 'Profit %' : 'Loss %',
        prompt: `Bought for ₹${fmt(base)}, sold for ₹${fmt(sell)}. ${profit ? 'Profit' : 'Loss'} %?`,
        answer: pct,
        tol: 0.01,
        explain: `${profit ? 'Profit' : 'Loss'} = ${fmt(Math.abs(round2(sell - base)))}. ${fmt(Math.abs(round2(sell - base)))} ÷ ${fmt(base)} × 100 = ${pct}%.`,
      };
    }
    case 'whatPct': {
      const part = round2((pct / 100) * base);
      return {
        kind: 'number',
        label: 'What percent?',
        prompt: `${fmt(part)} is what % of ${fmt(base)}?`,
        answer: pct,
        tol: 0.01,
        explain: `${fmt(part)} ÷ ${fmt(base)} × 100 = ${pct}%.`,
      };
    }
    case 'reverse': {
      const after = round2(base * (1 + pct / 100));
      return {
        kind: 'number',
        label: 'Original price',
        prompt: `After a ${pct}% rise the price is ${fmt(after)}. What was it before?`,
        answer: base,
        tol: 0.01,
        explain: `${fmt(after)} ÷ ${fmt(1 + pct / 100)} = ${fmt(base)} (not ${fmt(after)} − ${pct}%, which gives ${fmt(round2(after * (1 - pct / 100)))}).`,
      };
    }
    default: {
      const p2 = pickOne(r, [10, 20, 25, 50]);
      const ans = round2((1 + pct / 100) * (1 - p2 / 100) * 100 - 100);
      return {
        kind: 'number',
        label: 'Successive change',
        prompt: `Up ${pct}%, then down ${p2}%. Overall change in %? (use − for a fall)`,
        answer: ans,
        tol: 0.01,
        explain: `1.${String(pct).padStart(2, '0')} × ${fmt((100 - p2) / 100)} = ${fmt(round2((1 + pct / 100) * (1 - p2 / 100)))}, so the change is ${fmt(ans)}%.`,
      };
    }
  }
}

// ---------------------------------------------------------------- G. Fractions & decimals

function fracStr(n: number, d: number) {
  return `${n}/${d}`;
}
function fractionQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const types = [
    ['compare', 'toDecimal'],
    ['compare', 'toDecimal', 'decAdd'],
    ['compare', 'simplify', 'decAdd', 'toDecimal'],
    ['simplify', 'fracAdd', 'decMul', 'compare'],
    ['fracAdd', 'decMul', 'simplify', 'fracOf'],
    ['fracAdd', 'fracOf', 'decMul', 'compare'],
  ][L]!;
  const k = pickOne(r, types);
  const dens = L <= 1 ? [2, 4, 5, 10] : [2, 3, 4, 5, 6, 8, 9, 10, 12];
  if (k === 'compare') {
    let a = int(r, 1, 9);
    let b = pickOne(r, dens);
    let c = int(r, 1, 9);
    let e = pickOne(r, dens);
    if (a >= b) a = b - 1 || 1;
    if (c >= e) c = e - 1 || 1;
    const x = a / b;
    const y = c / e;
    const ans = Math.abs(x - y) < 1e-9 ? 1 : x < y ? 0 : 2;
    return {
      kind: 'choice',
      label: 'Compare',
      prompt: `${fracStr(a, b)}  ?  ${fracStr(c, e)}`,
      choices: ['<', '=', '>'],
      answer: ans,
      explain: `${fracStr(a, b)} = ${fmt(round2(x))}${Number.isInteger(x * 100) ? '' : '…'} and ${fracStr(c, e)} = ${fmt(round2(y))}${Number.isInteger(y * 100) ? '' : '…'}, so ${fracStr(a, b)} ${['<', '=', '>'][ans]} ${fracStr(c, e)}.`,
    };
  }
  if (k === 'toDecimal') {
    const b = pickOne(r, [2, 4, 5, 8, 10, 20, 25]);
    const a = int(r, 1, b - 1);
    const ans = a / b;
    return {
      kind: 'number',
      label: 'As a decimal',
      prompt: fracStr(a, b),
      answer: ans,
      tol: 0.001,
      explain: `${a} ÷ ${b} = ${ans}.`,
    };
  }
  if (k === 'simplify') {
    const n = int(r, 1, 9);
    const m = int(r, n + 1, 12);
    const g = gcd(n, m);
    const f = int(r, 2, L >= 4 ? 9 : 5);
    const [sn, sm] = [n / g, m / g];
    return {
      kind: 'fraction',
      label: 'Simplify (type a/b)',
      prompt: fracStr(n * f, m * f),
      answer: sn / sm,
      choices: [fracStr(sn, sm)],
      explain: `Divide top and bottom by ${(n * f) / sn}: ${fracStr(n * f, m * f)} = ${fracStr(sn, sm)}.`,
    };
  }
  if (k === 'fracAdd') {
    const b = pickOne(r, dens);
    const e = pickOne(r, dens);
    const a = int(r, 1, b - 1);
    const c = int(r, 1, e - 1);
    const sub = L >= 5 && r() < 0.5;
    let num = sub ? a * e - c * b : a * e + c * b;
    let den = b * e;
    const g = gcd(num, den) || 1;
    num /= g;
    den /= g;
    return {
      kind: 'fraction',
      label: `${sub ? 'Subtract' : 'Add'} (type a/b)`,
      prompt: `${fracStr(a, b)} ${sub ? '−' : '+'} ${fracStr(c, e)}`,
      answer: num / den,
      choices: [fracStr(num, den)],
      explain: `Common bottom ${b * e}: ${a * e}/${b * e} ${sub ? '−' : '+'} ${c * b}/${b * e} = ${sub ? a * e - c * b : a * e + c * b}/${b * e} = ${fracStr(num, den)}.`,
    };
  }
  if (k === 'fracOf') {
    const b = pickOne(r, [3, 4, 5, 6, 8]);
    const a = int(r, 1, b - 1);
    const x = b * int(r, 3, 30);
    const ans = (a * x) / b;
    return {
      kind: 'number',
      label: 'Fraction of',
      prompt: `${fracStr(a, b)} of ${x}`,
      answer: ans,
      explain: `${x} ÷ ${b} = ${x / b}, × ${a} = ${ans}.`,
    };
  }
  if (k === 'decAdd') {
    const a = int(r, 10, 999) / 100;
    const b = int(r, 10, 999) / 100;
    const ans = round2(a + b);
    return {
      kind: 'number',
      label: 'Decimals',
      prompt: `${a} + ${b}`,
      answer: ans,
      tol: 0.001,
      explain: `Line up the points: ${a} + ${b} = ${ans}.`,
    };
  }
  const a = int(r, 11, 99) / 10;
  const b = int(r, 2, 9) / (L >= 5 ? 10 : 1);
  const ans = round2(a * b);
  return {
    kind: 'number',
    label: 'Decimals',
    prompt: `${a} × ${b}`,
    answer: ans,
    tol: 0.001,
    explain: `${a * 10} × ${b * (L >= 5 ? 10 : 1)} = ${round2(a * 10 * b * (L >= 5 ? 10 : 1))}, then move the point ${L >= 5 ? 2 : 1} place${L >= 5 ? 's' : ''}: ${ans}.`,
  };
}

// ---------------------------------------------------------------- H. Target maker (puzzle)

/** Safe evaluator for + − × ÷ and brackets (no other characters allowed). */
export function evalExpr(src: string): { value: number; numbers: number[] } {
  const s = src.replace(/×|x|X/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  if (!/^[\d+\-*/()]+$/.test(s) || s.length > 60)
    throw new GameMoveError('Use numbers, + − × ÷ and brackets');
  let i = 0;
  const nums: number[] = [];
  const peek = () => s[i];
  function factor(): number {
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') throw new GameMoveError('Close the bracket');
      i++;
      return v;
    }
    const m = /^\d+/.exec(s.slice(i));
    if (!m) throw new GameMoveError('Check the expression');
    i += m[0].length;
    const n = Number(m[0]);
    nums.push(n);
    return n;
  }
  function term(): number {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = s[i++];
      const w = factor();
      if (op === '/') {
        if (w === 0) throw new GameMoveError('Can’t divide by 0');
        v = v / w;
      } else v = v * w;
    }
    return v;
  }
  function expr(): number {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++];
      const w = term();
      v = op === '+' ? v + w : v - w;
    }
    return v;
  }
  const value = expr();
  if (i !== s.length) throw new GameMoveError('Check the expression');
  return { value, numbers: nums };
}

function targetQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const count = L <= 1 ? 3 : 4;
  for (let tries = 0; tries < 50; tries++) {
    const nums = Array.from({ length: count }, () => int(r, 1, L >= 3 ? 12 : 9));
    if (L >= 4 && r() < 0.5) nums[0] = pickOne(r, [25, 50, 75, 100]);
    // Build a solution with random operations, left to right with brackets.
    const order = shuffle(nums, r);
    let v = order[0]!;
    let txt = String(order[0]);
    let ok = true;
    for (let k = 1; k < order.length; k++) {
      const n = order[k]!;
      const ops = L === 0 ? ['+', '-'] : ['+', '-', '*', '/'];
      let op = pickOne(r, ops);
      if (op === '/' && (n === 0 || v % n !== 0)) op = '+';
      if (op === '-' && v - n < 0) op = '+';
      v = op === '+' ? v + n : op === '-' ? v - n : op === '*' ? v * n : v / n;
      txt = k === 1 ? `${txt} ${op} ${n}` : `(${txt}) ${op} ${n}`;
      if (!Number.isInteger(v) || v < 0) ok = false;
    }
    if (!ok || v < 2 || v > [20, 40, 100, 200, 500, 999][L]! || order.every((n) => n === v))
      continue;
    const pretty = txt.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
    return {
      kind: 'expr',
      label: 'Make the target',
      prompt: `Make ${v}`,
      numbers: [...nums].sort((a, b) => a - b),
      answer: v,
      solution: txt,
      explain: `One way: ${pretty} = ${v}.`,
    };
  }
  const a = int(r, 2, 9);
  const b = int(r, 2, 9);
  return {
    kind: 'expr',
    label: 'Make the target',
    prompt: `Make ${a + b}`,
    numbers: [a, b].sort((x, y) => x - y),
    answer: a + b,
    solution: `${a} + ${b}`,
    explain: `${a} + ${b} = ${a + b}.`,
  };
}

// ---------------------------------------------------------------- I. Advanced calculation

function advancedQ(r: R, d: Difficulty): MathQuestion {
  const L = lv(d);
  const types = [
    ['square', 'root'],
    ['square', 'root', 'bodmas'],
    ['square', 'root', 'cube', 'bodmas'],
    ['cube', 'cuberoot', 'bodmas', 'estimate', 'square'],
    ['cuberoot', 'estimate', 'approxRoot', 'bodmas', 'square'],
    ['estimate', 'approxRoot', 'bodmas', 'cuberoot', 'powers'],
  ][L]!;
  const k = pickOne(r, types);
  switch (k) {
    case 'square': {
      const n = int(r, 2, [12, 15, 20, 30, 50, 99][L]!);
      return {
        kind: 'number',
        label: 'Square',
        prompt: `${n}²`,
        answer: n * n,
        explain: `${n} × ${n} = ${n * n}${n > 10 ? ` ((${n} − ${n % 10})² + 2 × ${n - (n % 10)} × ${n % 10} + ${n % 10}²)` : ''}.`,
      };
    }
    case 'root': {
      const n = int(r, 2, [10, 12, 15, 20, 30, 40][L]!);
      return {
        kind: 'number',
        label: 'Square root',
        prompt: `√${n * n}`,
        answer: n,
        explain: `${n} × ${n} = ${n * n}, so √${n * n} = ${n}.`,
      };
    }
    case 'cube': {
      const n = int(r, 2, L >= 4 ? 15 : 10);
      return {
        kind: 'number',
        label: 'Cube',
        prompt: `${n}³`,
        answer: n ** 3,
        explain: `${n} × ${n} × ${n} = ${n * n} × ${n} = ${n ** 3}.`,
      };
    }
    case 'cuberoot': {
      const n = int(r, 2, L >= 4 ? 20 : 12);
      return {
        kind: 'number',
        label: 'Cube root',
        prompt: `∛${n ** 3}`,
        answer: n,
        explain: `${n}³ = ${n ** 3}, so ∛${n ** 3} = ${n}.`,
      };
    }
    case 'powers': {
      const b = int(r, 2, 5);
      const e = int(r, 3, b === 2 ? 10 : 5);
      return {
        kind: 'number',
        label: 'Power',
        prompt: `${b}^${e}`,
        answer: b ** e,
        explain: `${Array(e).fill(b).join(' × ')} = ${b ** e}.`,
      };
    }
    case 'approxRoot': {
      let n = int(r, 10, 300);
      while (Number.isInteger(Math.sqrt(n))) n++;
      const ans = Math.round(Math.sqrt(n) * 10) / 10;
      const lo = Math.floor(Math.sqrt(n));
      return {
        kind: 'number',
        label: 'Square root to 1 decimal place',
        prompt: `√${n} ≈ ?`,
        answer: ans,
        tol: 0.1001,
        explain: `${lo}² = ${lo * lo} and ${lo + 1}² = ${(lo + 1) ** 2}, so √${n} is between ${lo} and ${lo + 1}: about ${ans}.`,
      };
    }
    case 'estimate': {
      const a = int(r, 110, 990);
      const b = int(r, 11, 99);
      const op = pickOne(r, ['×', '÷']);
      const exact = op === '×' ? a * b : a / b;
      const ra = Math.round(a / 100) * 100;
      const rb = Math.round(b / 10) * 10;
      const guess = op === '×' ? ra * rb : ra / rb;
      // Options at ×10 steps around the right size: estimation is about the size.
      const sizes = [exact / 10, exact, exact * 10, exact * 100].map((x) =>
        Number(x.toPrecision(2)),
      );
      const order = shuffle([0, 1, 2, 3], r);
      return {
        kind: 'choice',
        label: 'Estimate (closest)',
        prompt: `${a} ${op} ${b} ≈ ?`,
        choices: order.map((i) => fmt(sizes[i]!)),
        answer: order.indexOf(1),
        explain: `Round first: ${ra} ${op} ${rb} = ${fmt(round2(guess))}, so about ${fmt(sizes[1]!)} (exactly ${fmt(round2(exact))}).`,
      };
    }
    default: {
      const a = int(r, 2, 12);
      const b = int(r, 2, 12);
      const c = int(r, 2, 9);
      const e = int(r, 1, 20);
      const form = int(r, 0, L >= 3 ? 2 : 1);
      if (form === 0) {
        const ans = a + b * c;
        return {
          kind: 'number',
          label: 'BODMAS',
          prompt: `${a} + ${b} × ${c}`,
          answer: ans,
          explain: `Multiply first: ${b} × ${c} = ${b * c}, then ${a} + ${b * c} = ${ans} (not (${a} + ${b}) × ${c} = ${(a + b) * c}).`,
        };
      }
      if (form === 1) {
        const ans = (a + b) * c - e;
        return {
          kind: 'number',
          label: 'BODMAS',
          prompt: `(${a} + ${b}) × ${c} − ${e}`,
          answer: ans,
          explain: `Brackets: ${a + b}; × ${c} = ${(a + b) * c}; − ${e} = ${ans}.`,
        };
      }
      const p = b * c;
      const ans = a * a - p / c + e;
      return {
        kind: 'number',
        label: 'BODMAS',
        prompt: `${a}² − ${p} ÷ ${c} + ${e}`,
        answer: ans,
        explain: `Orders: ${a}² = ${a * a}. Division: ${p} ÷ ${c} = ${b}. Then ${a * a} − ${b} + ${e} = ${ans}.`,
      };
    }
  }
}

// ---------------------------------------------------------------- the round engine

interface MathGameDef {
  /** Questions in a round per level (sprints generate plenty). */
  count: (d: Difficulty) => number;
  /** Seconds per question, or null for a sprint. */
  perQ: (d: Difficulty, q: MathQuestion) => number | null;
  /** Sprint: seconds for the whole round. */
  roundSecs?: (d: Difficulty) => number;
  gen: (r: R, d: Difficulty, variant: string) => MathQuestion;
  /** Chain: ms each step is shown before the clock starts. */
  stepMs?: (d: Difficulty) => number;
}

const MATH_DEFS: Record<string, MathGameDef> = {
  'brain-quickcalc': {
    count: (d) => byLevel(d, 10, 12, 15, 20, 25, 30),
    perQ: (d) => byLevel(d, 20, 15, 12, 10, 8, 6),
    gen: (r, d, v) => quickQ(r, d, v || 'mixed'),
  },
  'brain-chain': {
    count: (d) => byLevel(d, 5, 6, 8, 8, 10, 10),
    perQ: (d) => byLevel(d, 20, 15, 12, 10, 8, 6),
    stepMs: (d) => byLevel(d, 1800, 1500, 1200, 1000, 800, 600),
    gen: (r, d) => chainQ(r, d),
  },
  'brain-tables': {
    count: () => 200,
    perQ: () => null,
    roundSecs: (d) => byLevel(d, 90, 60, 60, 60, 45, 30),
    gen: (r, d, v) => tablesQ(r, d, v || 'mix'),
  },
  'brain-sequence': {
    count: (d) => byLevel(d, 8, 10, 10, 12, 12, 15),
    perQ: (d) => byLevel(d, 45, 40, 35, 30, 25, 20),
    gen: (r, d) => sequenceQ(r, d),
  },
  'brain-missing': {
    count: (d) => byLevel(d, 10, 12, 15, 15, 20, 20),
    perQ: (d) => byLevel(d, 25, 20, 18, 15, 12, 10),
    gen: (r, d) => missingQ(r, d),
  },
  'brain-percent': {
    count: (d) => byLevel(d, 8, 10, 10, 12, 12, 15),
    perQ: (d) => byLevel(d, 60, 50, 45, 40, 35, 30),
    gen: (r, d) => percentQ(r, d),
  },
  'brain-fractions': {
    count: (d) => byLevel(d, 8, 10, 12, 12, 15, 15),
    perQ: (d) => byLevel(d, 45, 40, 35, 30, 25, 20),
    gen: (r, d) => fractionQ(r, d),
  },
  'brain-target': {
    count: (d) => byLevel(d, 4, 5, 5, 6, 6, 8),
    perQ: (d) => byLevel(d, 120, 100, 90, 75, 60, 45),
    gen: (r, d) => targetQ(r, d),
  },
  'brain-advanced': {
    count: (d) => byLevel(d, 10, 12, 12, 15, 15, 20),
    perQ: (d) => byLevel(d, 30, 25, 20, 18, 15, 12),
    gen: (r, d) => advancedQ(r, d),
  },
};

/** Fewer milliseconds than this between a question appearing and its answer can't be human. */
export const MIN_ANSWER_MS = 150;

function mathCreate(
  game: string,
  variant: string | null,
  seed: number,
  d: Difficulty,
): MathRoundState {
  const def = MATH_DEFS[game]!;
  const r = seededRandom(seed);
  const n = def.count(d);
  const qs: MathQuestion[] = [];
  const seen = new Set<string>();
  // Avoid showing the same question twice in a round.
  for (let guard = 0; qs.length < n && guard < n * 6; guard++) {
    const q = def.gen(r, d, variant ?? '');
    const key = `${q.prompt}|${q.numbers?.join(',') ?? ''}|${q.steps?.join(',') ?? ''}`;
    if (seen.has(key) && guard < n * 5) continue;
    seen.add(key);
    qs.push(q);
  }
  const roundSecs = def.roundSecs?.(d);
  return {
    game,
    variant,
    level: d,
    qs,
    i: 0,
    right: 0,
    wrong: 0,
    answers: [],
    qT: 0,
    lastT: 0,
    roundMs: roundSecs ? roundSecs * 1000 : null,
    perQMs: roundSecs ? null : (def.perQ(d, qs[0]!) ?? 30) * 1000,
    showMs: def.stepMs ? def.stepMs(d) * (qs[0]?.steps?.length ?? 0) : 0,
    done: false,
    ended: null,
    score: 0,
  };
}

/** Parse "3/4", "-2", "1.5" into a number (null when it isn't one). */
export function parseAnswerNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/,/g, '').replace(/−/g, '-');
  const f = /^(-?\d+)\s*\/\s*(\d+)$/.exec(s);
  if (f) return Number(f[2]) ? Number(f[1]) / Number(f[2]) : null;
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  return Number(s);
}

/** Is an answer right? Pure: the server and the device agree. */
export function checkMathAnswer(q: MathQuestion, given: unknown): boolean {
  if (q.kind === 'choice') return given === q.answer || given === String(q.answer);
  if (q.kind === 'expr') {
    if (typeof given !== 'string') return false;
    let res: { value: number; numbers: number[] };
    try {
      res = evalExpr(given);
    } catch {
      return false;
    }
    const want = [...(q.numbers ?? [])].sort((a, b) => a - b).join(',');
    const used = [...res.numbers].sort((a, b) => a - b).join(',');
    return want === used && Math.abs(res.value - q.answer) < 1e-9;
  }
  if (q.kind === 'fraction') {
    // Must be written as a fraction in lowest terms (or a whole number when it is one).
    if (typeof given !== 'string') return false;
    const s = given.trim();
    const m = /^(-?\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      return !!b && gcd(a, b) === 1 && Math.abs(a / b - q.answer) < 1e-9;
    }
    const n = parseAnswerNumber(s);
    return n !== null && Number.isInteger(q.answer) && n === q.answer;
  }
  const n = parseAnswerNumber(given);
  return n !== null && Math.abs(n - q.answer) <= (q.tol ?? 1e-9);
}

/** Points for one right answer: more for harder levels and quicker answers. */
function answerPoints(s: MathRoundState, ms: number): number {
  const base = 100 + difficultyRank(s.level) * 20;
  const limit = s.perQMs ?? 6000;
  const quick = Math.max(0, 1 - ms / limit);
  return Math.round(base + base * 0.5 * quick);
}

function nextQuestion(s: MathRoundState, t: number) {
  s.i++;
  s.qT = t;
  const def = MATH_DEFS[s.game]!;
  if (s.perQMs !== null && s.qs[s.i]) s.perQMs = (def.perQ(s.level, s.qs[s.i]!) ?? 30) * 1000;
  s.showMs = def.stepMs ? def.stepMs(s.level) * (s.qs[s.i]?.steps?.length ?? 0) : 0;
  if (s.i >= s.qs.length) {
    s.done = true;
    s.ended = 'all';
  }
}

export function applyMath(prev: MathRoundState, a: unknown): MathRoundState {
  if (prev.done) throw new GameMoveError('The round is over');
  const act = (a ?? {}) as { t?: unknown; a?: unknown; skip?: unknown; end?: unknown };
  const t = typeof act.t === 'number' && Number.isFinite(act.t) && act.t >= 0 ? act.t : NaN;
  if (Number.isNaN(t)) throw new GameMoveError('Missing time');
  if (t + 5 < prev.lastT) throw new GameMoveError('Out of order');
  const s: MathRoundState = { ...prev, answers: [...prev.answers] };
  s.lastT = Math.max(s.lastT, t);
  // Sprints end when the round clock runs out.
  if (s.roundMs !== null && t >= s.roundMs) {
    s.done = true;
    s.ended = 'time';
    return s;
  }
  if (act.end) throw new GameMoveError('The round is still running');
  const ms = t - s.qT - s.showMs;
  const q = s.qs[s.i]!;
  if (act.skip) {
    // Time ran out on this question (only once its clock has really passed).
    if (s.perQMs === null || ms < s.perQMs - 250)
      throw new GameMoveError('There is still time for this question');
    s.wrong++;
    s.answers.push({ ok: false, ms: s.perQMs, given: null });
    if (s.level === 'impossible') {
      s.done = true;
      s.ended = 'sudden';
      return s;
    }
    nextQuestion(s, t);
    return s;
  }
  if (act.a === undefined || act.a === null) throw new GameMoveError('Give an answer');
  if (ms < MIN_ANSWER_MS) throw new GameMoveError('Too fast to be real');
  // An answer after the question's clock counts as out of time.
  const late = s.perQMs !== null && ms > s.perQMs + 1500;
  const ok = !late && checkMathAnswer(q, act.a);
  const given = String(act.a).slice(0, 60);
  if (ok) {
    s.right++;
    s.score += answerPoints(s, ms);
  } else s.wrong++;
  s.answers.push({ ok, ms: Math.round(ms), given });
  if (!ok && s.level === 'impossible') {
    s.done = true;
    s.ended = 'sudden';
    return s;
  }
  nextQuestion(s, t);
  return s;
}

/** Right answers for a win in a sprint (Multiplication Master). */
export const mathSprintTarget = (d: Difficulty) => byLevel(d, 8, 10, 12, 15, 18, 20);

export function mathStatus(s: MathRoundState) {
  const answered = s.right + s.wrong;
  const acc = answered ? s.right / answered : 0;
  const sprint = s.roundMs !== null;
  // Pass: 70% right (sprints: at least 10 right and 80%); Impossible must clear the round.
  const won =
    s.done &&
    s.ended !== 'sudden' &&
    (sprint ? s.right >= mathSprintTarget(s.level) && acc >= 0.8 : acc >= 0.7);
  return {
    done: s.done,
    won,
    score: s.score,
    summary: `${s.right} of ${sprint ? answered : s.qs.length} right · ${Math.round(acc * 100)}%`,
  };
}

export function mathStats(s: MathRoundState): Record<string, number> {
  const answered = s.answers.filter((x) => x.given !== null);
  const avg = answered.length
    ? Math.round(answered.reduce((x, y) => x + y.ms, 0) / answered.length)
    : 0;
  const n = s.right + s.wrong;
  return {
    right: s.right,
    wrong: s.wrong,
    questions: s.roundMs !== null ? n : s.qs.length,
    accuracy: n ? Math.round((s.right / n) * 1000) / 10 : 0,
    avgMs: avg,
    fastestMs: answered.filter((x) => x.ok).reduce((m, x) => Math.min(m, x.ms), 0) || 0,
  };
}

function mathScene(s: MathRoundState, t: number): Scene {
  const q = s.qs[s.i];
  if (!q || s.done)
    return { status: 'Round finished', stats: [{ label: 'Right', value: String(s.right) }] };
  const left =
    s.roundMs !== null
      ? Math.max(0, Math.ceil((s.roundMs - t) / 1000))
      : Math.max(0, Math.ceil(((s.perQMs ?? 0) - (t - s.qT - s.showMs)) / 1000));
  return {
    status: `Question ${s.i + 1}${s.roundMs === null ? ` of ${s.qs.length}` : ''}`,
    stats: [
      { label: 'Right', value: String(s.right) },
      { label: 'Wrong', value: String(s.wrong) },
      { label: 'Time', value: `${left}s` },
    ],
    promptLabel: q.label,
    prompt: q.steps
      ? `${q.steps.join('  ')}  =  ?`
      : q.numbers
        ? `${q.prompt} with ${q.numbers.join(', ')}`
        : q.prompt,
    ...(q.kind === 'choice'
      ? {
          buttons: q.choices!.map((c, i) => ({ label: c, action: { a: i } })),
          buttonLayout: 'grid' as const,
        }
      : {
          input: {
            placeholder: q.kind === 'expr' ? 'e.g. (3 + 5) × 2' : 'Your answer',
            key: 'a',
            maxLength: 40,
          },
        }),
    clock: true,
  };
}

/** A tap on the maths table that only fills in the answer; everything else is a move. */
export type MathKey = { mathKey: string };
export const isMathKey = (a: unknown): a is MathKey =>
  typeof (a as MathKey | null)?.mathKey === 'string';
/** The answer so far after a key: signs, numbers, `del`; tapped numbers of a puzzle join with +. */
export function mathTyped(value: string, key: string): string {
  if (key === 'del') return value.slice(0, -1);
  if (key.startsWith('#')) return `${value}${/\d$/.test(value) ? '+' : ''}${key.slice(1)}`;
  return (value + key).slice(0, 40);
}
/**
 * A maths question as things on a table (docs/games-hub.md → 3D and 2D): the sum in blocks, and
 * answers or a keypad to tap. `step` is the line of a chain that shows now, if one does.
 */
export function mathTable(q: MathQuestion, value: string, step: string | null): Scene {
  if (step !== null) return { hero: { text: step, bg: '#F97316', fg: SCENE.white } };
  const label = { status: q.label };
  if (q.kind === 'choice')
    return {
      ...label,
      hero: { text: q.prompt },
      buttons: q.choices!.map((c, i) => ({ label: c, action: { a: i } })),
      buttonLayout: 'grid',
    };
  // The answer stands in the sum itself where there is a gap for it, or else in a row of its own.
  const words = /[a-z]{2}/i.test(q.prompt);
  const text = words
    ? q.prompt
    : q.prompt.includes('?')
      ? q.prompt.replace('?', value || '?')
      : `${q.prompt} = ${value || '?'}`;
  const key = (k: string, label = k, bg = '#4F46E5') => ({
    text: label,
    bg,
    fg: SCENE.white,
    bold: true,
    action: { mathKey: k },
  });
  const signs =
    q.kind === 'expr' ? ['+', '-', '×', '÷', '(', ')'] : q.kind === 'fraction' ? ['/'] : ['-', '.'];
  const enter = { text: '✓', bg: SCENE.good, fg: SCENE.white, bold: true, action: { a: value } };
  const cells: SceneCell[] = [
    ...(q.numbers
      ? q.numbers.map((n) => key(`#${n}`, String(n), '#DB2777'))
      : [...'1234567890'].map((k) => key(k))),
    ...signs.map((k) => key(k, k === '-' ? '−' : k, '#0284C7')),
    key('del', '⌫', '#B45309'),
    value ? enter : { ...enter, bg: '#64748B', action: undefined },
  ];
  // Three rows of five keys.
  while (cells.length < 15) cells.splice(-2, 0, { bg: SCENE.board });
  const typed = value.length > 7 ? `…${value.slice(-6)}` : value;
  return {
    ...label,
    hero: { text },
    grids: [
      ...(words
        ? [
            {
              cols: 7,
              rows: 1,
              cells: Array.from({ length: 7 }, (_, i) => ({
                text: typed[i] ?? '',
                bg: typed[i] ? '#FDE68A' : SCENE.cell,
                fg: SCENE.ink,
                bold: true,
              })),
            },
          ]
        : []),
      { cols: 5, rows: 3, cells },
    ],
    keys: Object.fromEntries([
      ...[...'0123456789', ...signs].map((k) => [k, { mathKey: k }]),
      ...(q.kind === 'expr' ? [['*', { mathKey: '×' }], ['/', { mathKey: '÷' }]] : []), // prettier-ignore
      ['Backspace', { mathKey: 'del' }],
      ...(value ? [['Enter', { a: value }]] : []),
    ]),
  };
}

/**
 * Rules for a round of fixed questions picked elsewhere (owner-made quiz packs,
 * docs/brain-arena.md → Content packs): same engine, clocks, scoring and explanations as the
 * maths games. `perQ` = seconds per question by level.
 */
export function fixedQuestionRules(
  game: string,
  variant: string,
  perQ: (d: Difficulty) => number,
  pick: (seed: number, d: Difficulty) => MathQuestion[],
): BrainRules<MathRoundState> {
  MATH_DEFS[game] ??= {
    count: () => 0,
    perQ: (d) => perQ(d),
    gen: () => {
      throw new GameMoveError('This round uses fixed questions');
    },
  };
  return {
    create: (seed, d) => {
      const qs = pick(seed, d);
      return {
        game,
        variant,
        level: d,
        qs,
        i: 0,
        right: 0,
        wrong: 0,
        answers: [],
        qT: 0,
        lastT: 0,
        roundMs: null,
        perQMs: perQ(d) * 1000,
        showMs: 0,
        done: !qs.length,
        ended: qs.length ? null : 'all',
        score: 0,
      };
    },
    apply: applyMath,
    status: mathStatus,
    scene: mathScene,
    stats: mathStats,
  };
}

const mathCache = new Map<string, BrainRules<MathRoundState>>();
/** Rules for one maths game and variant (`brain-quickcalc/add`). */
export function mathRules(game: string, variant: string | null): BrainRules<MathRoundState> | null {
  if (!MATH_DEFS[game]) return null;
  const key = `${game}/${variant ?? ''}`;
  let r = mathCache.get(key);
  if (!r) {
    r = {
      create: (seed, d) => mathCreate(game, variant, seed, d),
      apply: applyMath,
      status: mathStatus,
      scene: mathScene,
      stats: mathStats,
    };
    mathCache.set(key, r);
  }
  return r;
}

const mg = (
  x: Omit<
    BrainGame,
    'category' | 'modes' | 'players' | 'difficulty' | 'tags' | 'arena' | 'solo'
  > & {
    tags?: string[];
  },
): BrainGame => ({
  category: 'brain',
  arena: 'math',
  modes: ['solo'],
  players: { min: 1, max: 1 },
  difficulty: true,
  tags: ['maths', 'math', 'numbers', ...(x.tags ?? [])],
  solo: x.id,
  resumable: false,
  ...x,
});

export const MATH_BRAIN_GAMES: BrainGame[] = [
  mg({
    id: 'brain-quickcalc',
    title: 'Quick Calculation',
    emoji: '⚡',
    blurb: 'Add, subtract, multiply and divide against the clock.',
    skills: ['Arithmetic', 'Speed'],
    minutes: '2-4',
    colors: ['#F59E0B', '#EF4444'],
    featured: true,
    variants: QUICK_VARIANTS,
    howTo: [
      'Pick addition, subtraction, multiplication, division or mixed.',
      'Type the answer and press Enter. Each question has its own clock.',
      'Quicker right answers score more. Wrong answers show how to work it out.',
      'Impossible: one wrong answer or timeout ends the round.',
    ],
  }),
  mg({
    id: 'brain-chain',
    title: 'Mental Math Chain',
    emoji: '🔗',
    blurb: 'Steps flash one by one. Keep the running total in your head.',
    skills: ['Working memory', 'Mental arithmetic'],
    minutes: '3-5',
    colors: ['#EA580C', '#9333EA'],
    also: ['training'],
    howTo: [
      'A starting number appears, then steps like “+ 7”, “× 3” one at a time.',
      'Nothing stays on screen: keep the total in your head.',
      'Type the final result when the steps finish.',
      'Higher levels show more steps, faster.',
    ],
  }),
  mg({
    id: 'brain-tables',
    title: 'Multiplication Master',
    emoji: '✖️',
    blurb: 'Times-table sprints: as many right as you can before time runs out.',
    skills: ['Times tables', 'Recall speed'],
    minutes: '1-2',
    colors: ['#DC2626', '#F59E0B'],
    variantPattern: TABLE_VARIANT_PATTERN,
    defaultVariant: 'mix',
    howTo: [
      'Practise one table (2 to 25) or mix them all.',
      'One clock for the whole round: answer as many as you can.',
      'Expert and Impossible also ask backwards (? × 7 = 56).',
      'Pass by getting enough right with at least 80% accuracy.',
    ],
  }),
  mg({
    id: 'brain-sequence',
    title: 'Number Sequence Finder',
    emoji: '🔢',
    blurb: 'Spot the rule and find the next number.',
    skills: ['Pattern spotting', 'Reasoning'],
    minutes: '3-6',
    colors: ['#0EA5E9', '#F59E0B'],
    also: ['iq'],
    howTo: [
      'Find the rule behind the numbers and type the next one.',
      'Rules include steady steps, multiplying, squares, cubes, primes and two sequences woven together.',
      'Every answer comes with the rule explained.',
    ],
  }),
  mg({
    id: 'brain-missing',
    title: 'Missing Number',
    emoji: '❓',
    blurb: 'Fill the blank so the equation is true.',
    skills: ['Inverse operations', 'BODMAS'],
    minutes: '3-5',
    colors: ['#F97316', '#14B8A6'],
    howTo: [
      'An equation has a blank: find the number that makes it true.',
      'Higher levels add brackets and two-step equations.',
      'Work backwards: the explanation shows the reverse steps.',
    ],
  }),
  mg({
    id: 'brain-percent',
    title: 'Percentage Master',
    emoji: '💯',
    blurb: 'Percentages, discounts, profit and loss, rises and falls.',
    skills: ['Percentages', 'Everyday maths'],
    minutes: '4-8',
    colors: ['#16A34A', '#F59E0B'],
    howTo: [
      'Answer with a number (decimals to 2 places are fine).',
      'Questions cover percent of, discounts, increase and decrease, profit and loss, what percent and original prices.',
      'Wrong answers show the working step by step.',
    ],
  }),
  mg({
    id: 'brain-fractions',
    title: 'Fraction & Decimal Challenge',
    emoji: '½',
    blurb: 'Compare, convert, simplify and add fractions and decimals.',
    skills: ['Fractions', 'Decimals'],
    minutes: '3-6',
    colors: ['#7C3AED', '#F59E0B'],
    howTo: [
      'Compare with <, = or >; convert fractions to decimals; simplify and add fractions.',
      'Type fractions as a/b in lowest terms (for example 3/4).',
      'Each answer explains the common denominator or the conversion.',
    ],
  }),
  mg({
    id: 'brain-target',
    title: 'Target Maker',
    emoji: '🎯',
    blurb: 'Use every number once with + − × ÷ to hit the target.',
    skills: ['Problem solving', 'Number sense'],
    minutes: '4-8',
    colors: ['#B45309', '#BE185D'],
    also: ['iq'],
    howTo: [
      'Make the target using each given number exactly once.',
      'Use + − × ÷ and brackets, e.g. (3 + 5) × 2.',
      'Every puzzle has at least one answer; any correct one counts.',
    ],
  }),
  mg({
    id: 'brain-advanced',
    title: 'Advanced Calculation',
    emoji: '√',
    blurb: 'Squares, roots, cubes, estimation and BODMAS.',
    skills: ['Powers & roots', 'Estimation', 'Order of operations'],
    minutes: '3-6',
    colors: ['#1D4ED8', '#F59E0B'],
    howTo: [
      'Squares and square roots, cubes and cube roots, powers.',
      'Estimation: pick the closest value. Approximation: one decimal place.',
      'BODMAS: brackets, orders, division and multiplication, then addition and subtraction.',
    ],
  }),
];
