/**
 * Brain & Skills Arena: Trick Questions & Logical Reasoning (Kunal's brief section 6). Fifteen
 * question types plus Beat the clock and One question challenge. Written questions live in
 * brain-logic-content.ts; the rest are generated and checked by code (knights-and-liars puzzles
 * are solved by trying every case, matchstick puzzles by trying every move), so there is always
 * exactly one right answer. docs/brain-arena-games.md.
 */
import {
  puzzleRules,
  byLevel,
  choices,
  difficultyRank,
  fromPool,
  pickOne,
  randInt,
  shuffle,
  type AsmlRow,
  type PuzzleItem,
  type Difficulty,
} from './brain-kit.js';
import {
  DECISIONS,
  DETECTIVE,
  HIDDEN_WORDS,
  LATERAL,
  MATH_TRICKS,
  ODD_ONE_OUT,
  RIDDLES,
  TEASERS,
  type WrittenQ,
} from './brain-logic-content.js';
import { RECALL_WORDS } from './brain-memory.js';

const written = (
  label: string,
  x: WrittenQ,
  rand: () => number,
  prompt?: (q: WrittenQ) => string,
): PuzzleItem => ({
  label,
  view: { prompt: prompt ? prompt(x) : x.q },
  kind: 'choice',
  ...choices(rand, x.a, x.w),
  explain: x.why,
  weight: 0.8 + x.tier * 0.15,
});

const longRead = (d: Difficulty) => byLevel(d, 0, 0, 60_000, 45_000, 35_000, 25_000);

function writtenGame(
  id: string,
  label: string,
  pool: readonly WrittenQ[],
  opts: { count?: number; long?: boolean; prompt?: (q: WrittenQ) => string } = {},
) {
  return puzzleRules(id, (rand, d) => ({
    items: fromPool(rand, pool, d, opts.count ?? 10).map((x) =>
      written(label, x, rand, opts.prompt),
    ),
    cfg: opts.long ? { limitMs: longRead(d) } : {},
  }));
}

// ------------------------------------------------------------------ Logical reasoning

const NAMES = ['Asha', 'Ben', 'Chen', 'Dev', 'Esha', 'Farid', 'Gita', 'Hari', 'Isha', 'Jay'];
const TRAITS: [string, string, string, string][] = [
  ['taller', 'shorter', 'tallest', 'shortest'],
  ['older', 'younger', 'oldest', 'youngest'],
  ['faster', 'slower', 'fastest', 'slowest'],
  ['heavier', 'lighter', 'heaviest', 'lightest'],
];
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

export function orderingItem(rand: () => number, d: Difficulty): PuzzleItem {
  const n = byLevel(d, 3, 3, 4, 4, 5, 6);
  const people = shuffle(NAMES, rand).slice(0, n); // index 0 = most
  const [more, less, most, least] = pickOne(rand, TRAITS);
  const clues = shuffle(
    people
      .slice(0, -1)
      .map((p, i) =>
        rand() < 0.5
          ? `${p} is ${more} than ${people[i + 1]}.`
          : `${people[i + 1]} is ${less} than ${p}.`,
      ),
    rand,
  );
  const k = randInt(rand, 0, n - 1);
  const ask =
    k === 0
      ? `Who is the ${most}?`
      : k === n - 1
        ? `Who is the ${least}?`
        : `Who is the ${ORD[k + 1]} ${most}?`;
  return {
    label: 'Logical reasoning',
    view: { prompt: ask, lines: clues },
    kind: 'choice',
    ...choices(
      rand,
      people[k]!,
      shuffle(
        people.filter((_, i) => i !== k),
        rand,
      ),
    ),
    explain: `From ${most} to ${least}: ${people.join(' > ')}.`,
  };
}

const TERMS = [
  'bloops',
  'razzles',
  'lazzies',
  'zorbs',
  'plinks',
  'fizzers',
  'morks',
  'quibs',
  'snerks',
];
const FORMS: { p: [string, string]; c: string; valid: boolean; why: string }[] = [
  {
    p: ['All A are B.', 'All B are C.'],
    c: 'All A are C.',
    valid: true,
    why: 'A sits inside B, and B inside C, so A is inside C.',
  },
  {
    p: ['All A are B.', 'Some C are A.'],
    c: 'Some C are B.',
    valid: true,
    why: 'Those C that are A are also B.',
  },
  {
    p: ['No A are B.', 'All C are A.'],
    c: 'No C are B.',
    valid: true,
    why: 'Every C is an A, and no A is a B.',
  },
  {
    p: ['All A are B.', 'No B are C.'],
    c: 'No A are C.',
    valid: true,
    why: 'Every A is a B, and no B is a C.',
  },
  {
    p: ['All A are B.', 'All C are B.'],
    c: 'All A are C.',
    valid: false,
    why: 'A and C can both sit inside B without overlapping.',
  },
  {
    p: ['Some A are B.', 'Some B are C.'],
    c: 'Some A are C.',
    valid: false,
    why: 'The A that are B may be different from the B that are C.',
  },
  {
    p: ['All A are B.', 'Some B are C.'],
    c: 'Some A are C.',
    valid: false,
    why: 'The B that are C might not include any A.',
  },
  {
    p: ['No A are B.', 'No B are C.'],
    c: 'No A are C.',
    valid: false,
    why: 'Knowing both avoid B says nothing about A and C together.',
  },
];
export function syllogismItem(rand: () => number): PuzzleItem {
  const f = pickOne(rand, FORMS);
  const [a, b, c] = shuffle(TERMS, rand);
  const sub = (s: string) => s.replace(/\bA\b/g, a!).replace(/\bB\b/g, b!).replace(/\bC\b/g, c!);
  return {
    label: 'Logical reasoning',
    view: { prompt: `If both are true, must this follow? “${sub(f.c)}”`, lines: f.p.map(sub) },
    kind: 'choice',
    options: [{ label: 'Yes, it must be true' }, { label: 'No, not necessarily' }],
    answer: f.valid ? 0 : 1,
    explain: sub(f.why),
  };
}
const reasoning = puzzleRules('brain-reasoning', (rand, d) => ({
  items: Array.from({ length: 10 }, () =>
    rand() < 0.6 ? orderingItem(rand, d) : syllogismItem(rand),
  ),
  cfg: { limitMs: longRead(d) },
}));

// ------------------------------------------------------------------ Sequence completion

/**
 * Letter, word and calendar series (the maths arena owns number sequences, so these never are
 * plain sums).
 */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const letter = (k: number) => String.fromCharCode(65 + (((k % 26) + 26) % 26));
export function sequenceItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const types =
    r <= 1
      ? ['skip', 'days', 'months']
      : r <= 3
        ? ['skip', 'pairs', 'ends', 'months', 'growing']
        : ['pairs', 'ends', 'growing', 'twin', 'grow-days'];
  const type = pickOne(rand, types);
  let xs: string[] = [];
  let next = '';
  let pool: string[] = [];
  let why = '';
  const L = 5;
  if (type === 'skip') {
    const s = randInt(rand, 1, r <= 1 ? 2 : 3);
    const a = randInt(rand, 0, 25 - s * L);
    xs = Array.from({ length: L }, (_, i) => letter(a + i * s));
    next = letter(a + L * s);
    pool = [-2, -1, 1, 2, 3].map((k) => letter(a + L * s + k));
    why =
      s === 1
        ? 'Letters in alphabet order.'
        : `Skip ${s - 1} letter${s === 2 ? '' : 's'} each time.`;
  } else if (type === 'days' || type === 'grow-days') {
    const s = type === 'days' ? randInt(rand, 1, 2) : 0;
    const a = randInt(rand, 0, 6);
    const at = (i: number) => (type === 'days' ? a + i * s : a + (i * (i + 1)) / 2);
    xs = Array.from({ length: 4 }, (_, i) => DAYS[at(i) % 7]!);
    next = DAYS[at(4) % 7]!;
    pool = DAYS;
    why =
      type === 'days'
        ? `Move ${s} day${s > 1 ? 's' : ''} on each time.`
        : 'Move 1 day, then 2, then 3, then 4…';
  } else if (type === 'months') {
    const s = randInt(rand, 2, 3);
    const a = randInt(rand, 0, 11);
    xs = Array.from({ length: L }, (_, i) => MONTHS[(a + i * s) % 12]!);
    next = MONTHS[(a + L * s) % 12]!;
    pool = MONTHS;
    why = `Every ${s === 2 ? 'second' : 'third'} month, wrapping round after December.`;
  } else if (type === 'pairs') {
    const s = randInt(rand, 1, 3);
    const a = randInt(rand, 0, 10);
    const n0 = randInt(rand, 1, 4);
    const m = randInt(rand, 1, 3);
    const at = (i: number) => `${letter(a + i * s)}${n0 + i * m}`;
    xs = Array.from({ length: 4 }, (_, i) => at(i));
    next = at(4);
    pool = [
      `${letter(a + 4 * s)}${n0 + 4 * m + 1}`,
      `${letter(a + 4 * s + 1)}${n0 + 4 * m}`,
      `${letter(a + 3 * s)}${n0 + 4 * m}`,
      `${letter(a + 4 * s - 1)}${n0 + 4 * m - 1}`,
    ];
    why = `The letter moves ${s} on and the number goes up by ${m}.`;
  } else if (type === 'ends') {
    // A Z B Y C X: one from each end, in turn.
    const a = randInt(rand, 0, 4);
    const at = (i: number) => (i % 2 === 0 ? letter(a + i / 2) : letter(25 - a - (i - 1) / 2));
    xs = Array.from({ length: 6 }, (_, i) => at(i));
    next = at(6);
    pool = [letter(a + 4), letter(25 - a - 3), letter(a + 2), letter(25 - a - 2)];
    why = 'Letters come in turn from the front and the back of the alphabet.';
  } else if (type === 'growing') {
    const a = randInt(rand, 0, 5);
    let k = a;
    xs = [];
    for (let i = 0; i < L; i++) {
      xs.push(letter(k));
      k += i + 1;
    }
    next = letter(k);
    pool = [letter(k - 1), letter(k + 1), letter(k - 2), letter(k + 2)];
    why = 'The gap grows: +1, +2, +3, +4, then +5.';
  } else {
    // Two series take turns: one forward, one backward.
    const a = randInt(rand, 0, 8);
    const b = randInt(rand, 17, 25);
    const s = randInt(rand, 1, 2);
    const at = (i: number) =>
      i % 2 === 0 ? letter(a + (i / 2) * s) : letter(b - ((i - 1) / 2) * s);
    xs = Array.from({ length: 6 }, (_, i) => at(i));
    next = at(6);
    pool = [at(7), letter(a + 3 * s + 1), letter(a + 2 * s), letter(b - 3 * s)];
    why = `Two series take turns: one goes forward by ${s}, the other back by ${s}.`;
  }
  return {
    label: 'Sequence completion',
    view: {
      prompt: 'What comes next?',
      hero: { text: `${xs.join(', ')}, ?`, bg: '#ECFDF5', fg: '#064E3B' },
    },
    kind: 'choice',
    ...choices(
      rand,
      next,
      shuffle(
        pool.filter((x) => x !== next),
        rand,
      ),
    ),
    explain: why,
  };
}
const sequences = puzzleRules('brain-sequences', (rand, d) => ({
  items: Array.from({ length: 10 }, () => sequenceItem(rand, d)),
}));

// ------------------------------------------------------------------ Pattern identification (3 × 3 matrix)

const COLOUR_SHAPES: Record<string, string[]> = {
  circle: ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣'],
  square: ['🟥', '🟧', '🟨', '🟩', '🟦', '🟪'],
  heart: ['❤️', '🧡', '💛', '💚', '💙', '💜'],
};
const COLOUR_NAMES = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
export function matrixItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const shapes = shuffle(Object.keys(COLOUR_SHAPES), rand);
  const cols = shuffle([0, 1, 2, 3, 4, 5], rand).slice(0, 3);
  // Latin squares: each row and column holds each value once.
  const sh = (i: number, j: number) => (i + j) % 3;
  const co = (i: number, j: number) => (r <= 1 ? 0 : r <= 2 ? i % 3 : (i + 2 * j) % 3);
  const cnt = (i: number, j: number) => (r >= 5 ? (2 * i + j) % 3 : 0);
  const cellText = (s: number, c: number, k: number) =>
    COLOUR_SHAPES[shapes[s]!]![cols[c]!]!.repeat(k + 1);
  const miss = r >= 3 ? randInt(rand, 0, 8) : 8;
  const cells = Array.from({ length: 9 }, (_, x) => {
    const i = Math.floor(x / 3);
    const j = x % 3;
    return {
      text: x === miss ? '❓' : cellText(sh(i, j), co(i, j), cnt(i, j)),
      bg: x === miss ? '#FEF3C7' : '#FFFFFF',
    };
  });
  const mi = Math.floor(miss / 3);
  const mj = miss % 3;
  const right = cellText(sh(mi, mj), co(mi, mj), cnt(mi, mj));
  const decoys = shuffle(
    [0, 1, 2].flatMap((s) =>
      [0, 1, 2].flatMap((c) => (r >= 5 ? [0, 1, 2] : [cnt(mi, mj)]).map((k) => cellText(s, c, k))),
    ),
    rand,
  ).filter((x) => x !== right);
  const rules = ['each row and column has each shape once'];
  if (r === 2) rules.push('each row keeps one colour');
  if (r >= 3) rules.push('each row and column also has each colour once');
  if (r >= 5) rules.push('and one, two or three of them once each');
  return {
    label: 'Pattern identification',
    view: {
      prompt: 'Which one fills the gap?',
      boards: [{ cols: 3, rows: 3, cells, fontScale: r >= 5 ? 0.3 : 0.55 }],
    },
    kind: 'choice',
    ...choices(rand, right, decoys),
    explain: `The rule: ${rules.join(', ')}. Colours used: ${cols.map((c) => COLOUR_NAMES[c]).join(', ')}.`,
  };
}
const patternid = puzzleRules('brain-patternid', (rand, d) => ({
  items: Array.from({ length: 8 }, () => matrixItem(rand, d)),
}));

// ------------------------------------------------------------------ Visual logic (picture equations)

export function equationItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const [X, Y, Z] = shuffle(['🍎', '🍌', '🍇', '🍓', '🍋', '🥝', '🍒'], rand);
  const x = randInt(rand, 2, 6);
  const y = randInt(rand, 1, 8);
  const z = randInt(rand, 1, 9);
  const lines = [
    `${X} + ${X} + ${X} = ${3 * x}`,
    `${X} + ${Y} + ${Y} = ${x + 2 * y}`,
    `${Y} + ${Z} + ${Z} = ${y + 2 * z}`,
  ];
  const ask: [string, number, number[]][] = [
    [`${Z} + ${X} = ?`, z + x, [z + y, x + y, z * x]],
    [`${X} + ${Y} + ${Z} = ?`, x + y + z, [x + y * z, x * y + z, x + y + z + 1]],
    [`${X} + ${Y} × ${Z} = ?`, x + y * z, [(x + y) * z, x + y + z, x * y + z]],
    [`${X} × ${Y} − ${Z} = ?`, x * y - z, [x * (y - z), x * y + z, x + y - z]],
  ];
  const [q, right, wrong] = ask[Math.min(3, Math.max(0, r - 1))]!;
  return {
    label: 'Visual logic',
    view: { prompt: q, lines },
    kind: 'choice',
    ...choices(rand, String(right), [...wrong, right + 1, right - 1, right + 2].map(String)),
    explain: `${X} = ${x}, ${Y} = ${y}, ${Z} = ${z}${r >= 3 ? ' (multiply before adding or subtracting)' : ''}, so the answer is ${right}.`,
  };
}
const visuallogic = puzzleRules('brain-visuallogic', (rand, d) => ({
  items: Array.from({ length: 8 }, () => equationItem(rand, d)),
  cfg: { limitMs: longRead(d) },
}));

// ------------------------------------------------------------------ Hidden rule

interface NumRule {
  label: string;
  test: (n: number) => boolean;
}
const isPrime = (n: number) => {
  if (n < 2) return false;
  for (let k = 2; k * k <= n; k++) if (n % k === 0) return false;
  return true;
};
export const NUM_RULES: NumRule[] = [
  { label: 'Even numbers', test: (n) => n % 2 === 0 },
  { label: 'Odd numbers', test: (n) => n % 2 === 1 },
  { label: 'Multiples of 3', test: (n) => n % 3 === 0 },
  { label: 'Multiples of 4', test: (n) => n % 4 === 0 },
  { label: 'Multiples of 5', test: (n) => n % 5 === 0 },
  { label: 'Prime numbers', test: isPrime },
  { label: 'Square numbers', test: (n) => Number.isInteger(Math.sqrt(n)) },
  { label: 'Greater than 50', test: (n) => n > 50 },
  {
    label: 'Digits add up to an even number',
    test: (n) => (Math.floor(n / 10) + (n % 10)) % 2 === 0,
  },
  { label: 'Tens digit bigger than units digit', test: (n) => Math.floor(n / 10) > n % 10 },
  { label: 'Both digits the same', test: (n) => n >= 10 && Math.floor(n / 10) === n % 10 },
  { label: 'Ends in 1, 2 or 3', test: (n) => [1, 2, 3].includes(n % 10) },
];
export function hiddenRuleItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  let rules = NUM_RULES;
  if (r >= 4) {
    // Two rules at once: decoys are each half of it, which the examples must rule out.
    const [p, q] = shuffle(NUM_RULES.slice(0, 10), rand);
    const both: NumRule = {
      label: `${p!.label} AND ${q!.label.toLowerCase()}`,
      test: (n) => p!.test(n) && q!.test(n),
    };
    rules = [both, p!, q!, ...NUM_RULES.filter((x) => x !== p && x !== q)];
  }
  for (let tries = 0; tries < 400; tries++) {
    const target = r >= 4 ? rules[0]! : pickOne(rand, rules);
    const decoys =
      r >= 4
        ? [rules[1]!, rules[2]!, pickOne(rand, rules.slice(3))]
        : shuffle(
            rules.filter((x) => x !== target),
            rand,
          ).slice(0, 3);
    const all = Array.from({ length: 98 }, (_, i) => i + 2);
    const pass = shuffle(all.filter(target.test), rand).slice(0, byLevel(d, 5, 5, 4, 4, 4, 3));
    const fail = shuffle(
      all.filter((n) => !target.test(n)),
      rand,
    ).slice(0, byLevel(d, 4, 4, 4, 3, 4, 3));
    if (pass.length < 3) continue;
    // Every decoy must disagree with at least one example, so only one rule fits.
    const ruledOut = decoys.every(
      (dr) => pass.some((n) => !dr.test(n)) || fail.some((n) => dr.test(n)),
    );
    if (!ruledOut) continue;
    const opts = shuffle([target, ...decoys], rand);
    return {
      label: 'Hidden rule',
      view: {
        prompt: 'Which rule decides which numbers get in?',
        lines: [
          `✅ In: ${pass.sort((a, b) => a - b).join(', ')}`,
          `❌ Out: ${fail.sort((a, b) => a - b).join(', ')}`,
        ],
      },
      kind: 'choice',
      options: opts.map((o) => ({ label: o.label })),
      answer: opts.indexOf(target),
      explain: `${target.label}: every ✅ number fits it and every ❌ number doesn’t. Each other rule breaks on at least one example.`,
    };
  }
  return hiddenRuleItem(() => rand(), 'medium');
}
const hiddenrule = puzzleRules('brain-hiddenrule', (rand, d) => ({
  items: Array.from({ length: 8 }, () => hiddenRuleItem(rand, d)),
  cfg: { limitMs: longRead(d) },
}));

// ------------------------------------------------------------------ Matchstick puzzles

// Seven segments: a top, b top-right, c bottom-right, d bottom, e bottom-left, f top-left, g middle.
const SEG: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '+': 'hv',
  '-': 'h',
};
const BY_SEG = new Map(Object.entries(SEG).map(([k, v]) => [v, k]));
const norm = (s: string) => [...s].sort().join('');
/** Equation symbols [a, op, b, c] for "a op b = c". */
export type MatchEq = [string, string, string, string];
export const eqText = (e: MatchEq) => `${e[0]} ${e[1]} ${e[2]} = ${e[3]}`;
export const eqTrue = (e: MatchEq) => (e[1] === '+' ? +e[0] + +e[2] : +e[0] - +e[2]) === +e[3];
/** Every equation reachable by moving one stick (from one symbol to the same or another). */
export function oneMove(e: MatchEq): MatchEq[] {
  const out = new Map<string, MatchEq>();
  for (let i = 0; i < 4; i++)
    for (const s of SEG[e[i]!]!) {
      const from = norm(SEG[e[i]!]!.replace(s, ''));
      for (let j = 0; j < 4; j++) {
        const base = i === j ? from : SEG[e[j]!]!;
        const pool = j === 1 ? 'hv' : 'abcdefg';
        // Sticks are all the same: a stick can land in any free slot of a symbol of the same kind.
        if ((i === 1) !== (j === 1)) continue;
        for (const t of pool) {
          if (base.includes(t) || (i === j && t === s)) continue;
          const to = norm(base + t);
          // Moving a stick inside one symbol: only the end result has to be a real symbol.
          const a = i === j ? e[i] : BY_SEG.get(from);
          const b = BY_SEG.get(to);
          if (a === undefined || b === undefined) continue;
          const n = [...e] as MatchEq;
          n[i] = a;
          n[j] = b;
          out.set(n.join(''), n);
        }
      }
    }
  return [...out.values()];
}
function nMoves(e: MatchEq, k: number): MatchEq[] {
  let frontier = [e];
  const seen = new Map<string, MatchEq>();
  for (let step = 0; step < k; step++) {
    const next: MatchEq[] = [];
    for (const f of frontier)
      for (const g of oneMove(f))
        if (!seen.has(g.join(''))) (seen.set(g.join(''), g), next.push(g));
    frontier = next;
  }
  return frontier.filter((x) => x.join('') !== e.join(''));
}
export function matchstickItem(rand: () => number, d: Difficulty): PuzzleItem {
  const moves = d === 'impossible' ? 2 : 1;
  const D = '0123456789';
  for (let tries = 0; tries < 3000; tries++) {
    const e: MatchEq = [
      pickOne(rand, [...D]),
      pickOne(rand, ['+', '-']),
      pickOne(rand, [...D]),
      pickOne(rand, [...D]),
    ];
    if (eqTrue(e)) continue;
    const reach = moves === 1 ? oneMove(e) : nMoves(e, 2);
    // With two moves, a one-move fix would be a second answer.
    const fixes = reach
      .filter(eqTrue)
      .filter((x) => moves === 1 || !oneMove(e).some((y) => y.join('') === x.join('')));
    const anyFix = moves === 2 && oneMove(e).some(eqTrue);
    if (fixes.length !== 1 || anyFix) continue;
    const right = fixes[0]!;
    const falseReach = shuffle(
      reach.filter((x) => !eqTrue(x)),
      rand,
    ).slice(0, 2);
    // A true equation that needs more moves.
    const far: MatchEq[] = [];
    for (let k = 0; k < 50 && !far.length; k++) {
      const a = randInt(rand, 0, 9);
      const b = randInt(rand, 0, 9);
      const c =
        a + b <= 9
          ? [String(a), '+', String(b), String(a + b)]
          : [String(a), '-', String(Math.min(a, b)), String(a - Math.min(a, b))];
      const cand = c as MatchEq;
      if (cand.join('') !== right.join('') && !reach.some((x) => x.join('') === cand.join('')))
        far.push(cand);
    }
    if (falseReach.length < 2 || !far.length) continue;
    const opts = choices(rand, eqText(right), [...falseReach, ...far].map(eqText));
    return {
      label: 'Matchstick puzzle',
      view: {
        prompt: `Move ${moves === 1 ? 'ONE matchstick' : 'exactly TWO matchsticks'} to make it true. Which equation do you get?`,
        hero: { text: eqText(e), bg: '#422006', fg: '#FDE68A' },
        lines: [
          'Digits are drawn with matchsticks like a digital clock: + is two sticks, − is one.',
        ],
      },
      kind: 'choice',
      ...opts,
      explain: `${eqText(e)} becomes ${eqText(right)} by moving ${moves === 1 ? 'one stick' : 'two sticks'}. The other true-looking choices need more moves, and the rest are still false.`,
    };
  }
  throw new Error('No matchstick puzzle found');
}
const matchstick = puzzleRules('brain-matchstick', (rand, d) => ({
  items: Array.from({ length: 6 }, () => matchstickItem(rand, d)),
  cfg: { limitMs: longRead(d) },
}));

// ------------------------------------------------------------------ Truth and lie (truth-tellers and liars)

type Claim = { text: string; holds: (t: boolean[]) => boolean };
function claimsFor(
  i: number,
  n: number,
  names: string[],
  rand: () => number,
  hard: boolean,
): Claim {
  const others = shuffle(
    Array.from({ length: n }, (_, k) => k).filter((k) => k !== i),
    rand,
  );
  const j = others[0]!;
  const k = others[1] ?? others[0]!;
  const kinds = hard
    ? ['liar', 'truth', 'same', 'atleast', 'both', 'exactly']
    : ['liar', 'truth', 'same', 'atleast'];
  const kind = pickOne(rand, n >= 3 ? kinds : kinds.filter((x) => x !== 'both' && x !== 'exactly'));
  if (kind === 'liar') return { text: `“${names[j]} is a liar.”`, holds: (t) => !t[j] };
  if (kind === 'truth') return { text: `“${names[j]} tells the truth.”`, holds: (t) => t[j]! };
  if (kind === 'same')
    return { text: `“${names[j]} and I are the same kind.”`, holds: (t) => t[i] === t[j] };
  if (kind === 'atleast')
    return {
      text: `“At least one of ${names[j]} and me is a liar.”`,
      holds: (t) => !t[i] || !t[j],
    };
  if (kind === 'both')
    return { text: `“${names[j]} and ${names[k]} are both liars.”`, holds: (t) => !t[j] && !t[k] };
  return {
    text: `“Exactly one of ${names[j]} and ${names[k]} tells the truth.”`,
    holds: (t) => t[j] !== t[k],
  };
}
const subsetLabel = (names: string[], t: boolean[]) => {
  const who = names.filter((_, i) => t[i]);
  return who.length === 0 ? 'Nobody' : who.length === names.length ? 'Everyone' : who.join(' and ');
};
export function truthItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const n = byLevel(d, 2, 2, 3, 3, 4, 4);
  for (let tries = 0; tries < 2000; tries++) {
    const names = shuffle(NAMES, rand).slice(0, n);
    const claims = names.map((_, i) => claimsFor(i, n, names, rand, r >= 3));
    const sols: boolean[][] = [];
    for (let m = 0; m < 1 << n; m++) {
      const t = names.map((_, i) => !!(m & (1 << i)));
      if (claims.every((c, i) => c.holds(t) === t[i])) sols.push(t);
    }
    if (sols.length !== 1) continue;
    const sol = sols[0]!;
    const right = subsetLabel(names, sol);
    const others: string[] = [];
    for (let m = 0; m < 1 << n; m++) {
      const t = names.map((_, i) => !!(m & (1 << i)));
      const l = subsetLabel(names, t);
      if (l !== right) others.push(l);
    }
    return {
      label: 'Truth and lie',
      view: {
        prompt: 'Truth-tellers always tell the truth; liars always lie. Who tells the truth?',
        lines: names.map((p, i) => `${p}: ${claims[i]!.text}`),
      },
      kind: 'choice',
      ...choices(rand, right, shuffle(others, rand)),
      explain: `Only “${right}” works: then every truth-teller’s sentence is true and every liar’s sentence is false. Every other choice breaks at least one sentence.`,
      weight: 1 + n * 0.1,
    };
  }
  throw new Error('No truth puzzle found');
}
const truthlie = puzzleRules('brain-truthlie', (rand, d) => ({
  items: Array.from({ length: 6 }, () => truthItem(rand, d)),
  cfg: { limitMs: byLevel(d, 0, 0, 90_000, 75_000, 60_000, 45_000) },
}));

// ------------------------------------------------------------------ Word puzzles (codes + hidden words)

const shiftChar = (ch: string, k: number) =>
  String.fromCharCode(65 + ((((ch.charCodeAt(0) - 65 + k) % 26) + 26) % 26));
const CODES: { name: string; f: (w: string) => string; why: string }[] = [
  {
    name: '+1',
    f: (w) => [...w].map((c) => shiftChar(c, 1)).join(''),
    why: 'each letter moves one place forward (A→B)',
  },
  {
    name: '+2',
    f: (w) => [...w].map((c) => shiftChar(c, 2)).join(''),
    why: 'each letter moves two places forward (A→C)',
  },
  {
    name: '-1',
    f: (w) => [...w].map((c) => shiftChar(c, -1)).join(''),
    why: 'each letter moves one place back (B→A)',
  },
  { name: 'rev', f: (w) => [...w].reverse().join(''), why: 'the word is written backwards' },
  {
    name: 'pos',
    f: (w) => [...w].map((c, i) => shiftChar(c, i + 1)).join(''),
    why: 'the 1st letter moves 1 place, the 2nd 2 places, and so on',
  },
  {
    name: 'rev+1',
    f: (w) =>
      [...w]
        .reverse()
        .map((c) => shiftChar(c, 1))
        .join(''),
    why: 'the word is reversed and each letter moves one place forward',
  },
];
export function codeItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const words = RECALL_WORDS.filter((w) => w.length >= 4 && w.length <= (r <= 1 ? 5 : 7)).map((w) =>
    w.toUpperCase(),
  );
  const code = pickOne(
    rand,
    r <= 1 ? CODES.slice(0, 3) : r <= 3 ? CODES.slice(0, 5) : CODES.slice(3),
  );
  const [ex, ask] = shuffle(words, rand);
  const right = code.f(ask!);
  const decoys = CODES.filter((c) => c !== code && c.f(ex!) !== code.f(ex!)).map((c) => c.f(ask!));
  return {
    label: 'Word puzzle',
    view: { prompt: `If ${ex} is written ${code.f(ex!)}, how is ${ask} written?` },
    kind: 'choice',
    ...choices(rand, right, shuffle(decoys, rand)),
    explain: `In this code ${code.why}.`,
  };
}
const wordpuzzles = puzzleRules('brain-wordpuzzles', (rand, d) => {
  const hiddenQs = fromPool(rand, HIDDEN_WORDS, d, 4).map((x) => ({
    ...written(
      'Word puzzle',
      x,
      rand,
      (q) => `${q.q}: “${(q as (typeof HIDDEN_WORDS)[number]).sentence}”`,
    ),
  }));
  const codes = Array.from({ length: 4 }, () => codeItem(rand, d));
  return { items: shuffle([...hiddenQs, ...codes], rand), cfg: { limitMs: longRead(d) } };
});

// ------------------------------------------------------------------ Odd one out, written sets

const oddone = writtenGame('brain-oddword', 'Odd one out', ODD_ONE_OUT, {
  prompt: (q) => `Which is the odd one out? ${q.q}`,
});

// ------------------------------------------------------------------ Modes: Beat the clock, One question

function mixedItem(rand: () => number, d: Difficulty): PuzzleItem {
  const k = randInt(rand, 0, 6);
  if (k === 0) return sequenceItem(rand, d);
  if (k === 1) return orderingItem(rand, d);
  if (k === 2) return equationItem(rand, d);
  if (k === 3) return matrixItem(rand, d);
  if (k === 4)
    return written(
      'Odd one out',
      pickOne(rand, fromPool(rand, ODD_ONE_OUT, d, 8)),
      rand,
      (q) => `Which is the odd one out? ${q.q}`,
    );
  if (k === 5) return codeItem(rand, d);
  return written(
    'Brain teaser',
    pickOne(rand, fromPool(rand, [...MATH_TRICKS, ...TEASERS], d, 8)),
    rand,
  );
}
const beatclock = puzzleRules('brain-beatclock', (rand, d) => ({
  items: Array.from({ length: 40 }, () => mixedItem(rand, d)),
  cfg: {
    totalMs: byLevel(d, 120_000, 100_000, 90_000, 80_000, 70_000, 60_000),
    limitMs: 0,
    suddenDeath: false,
  },
}));
const onequestion = puzzleRules('brain-onequestion', (rand, d) => {
  const hardest = d === 'impossible' ? 'impossible' : 'expert';
  const gens = [
    () => truthItem(rand, hardest),
    () => matchstickItem(rand, hardest),
    () => hiddenRuleItem(rand, hardest),
    () =>
      written(
        'Brain teaser',
        pickOne(
          rand,
          [...MATH_TRICKS, ...LATERAL].filter((q) => q.tier === 3),
        ),
        rand,
      ),
  ];
  return {
    items: [pickOne(rand, gens)()],
    cfg: { limitMs: byLevel(d, 0, 180_000, 120_000, 90_000, 75_000, 60_000), suddenDeath: true },
  };
});

export const LOGIC_RULES = {
  'brain-riddles': writtenGame('brain-riddles', 'Tricky riddle', RIDDLES),
  'brain-lateral': writtenGame('brain-lateral', 'Lateral thinking', LATERAL, { long: true }),
  'brain-reasoning': reasoning,
  'brain-mathtricks': writtenGame('brain-mathtricks', 'Maths trick question', MATH_TRICKS, {
    long: true,
  }),
  'brain-sequences': sequences,
  'brain-oddword': oddone,
  'brain-patternid': patternid,
  'brain-wordpuzzles': wordpuzzles,
  'brain-teasers': writtenGame('brain-teasers', 'Brain teaser', TEASERS),
  'brain-visuallogic': visuallogic,
  'brain-hiddenrule': hiddenrule,
  'brain-matchstick': matchstick,
  'brain-truthlie': truthlie,
  'brain-detective': writtenGame('brain-detective', 'Detective case', DETECTIVE, {
    long: true,
    count: 8,
  }),
  'brain-decisions': writtenGame('brain-decisions', 'Decision puzzle', DECISIONS, {
    long: true,
    count: 8,
  }),
  'brain-beatclock': beatclock,
  'brain-onequestion': onequestion,
};

export const LOGIC_CATALOGUE: AsmlRow[] = [
  [
    'tricky',
    'brain-riddles',
    'Tricky riddles',
    '🤔',
    'Clever riddles with one right answer.',
    ['#7C3AED', '#F472B6'],
    ['Read the riddle.', 'Pick the answer; the reason shows after.'],
    ['wordplay', 'thinking'],
    { featured: true },
  ],
  [
    'tricky',
    'brain-lateral',
    'Lateral thinking',
    '💡',
    'Strange stories with a simple explanation.',
    ['#F59E0B', '#EF4444'],
    ['Think outside the obvious.', 'Pick the explanation that fits every detail.'],
    ['creative thinking'],
  ],
  [
    'logic',
    'brain-reasoning',
    'Logical reasoning',
    '🧠',
    'Who is tallest? Does it follow?',
    ['#1D4ED8', '#0EA5E9'],
    ['Use only the facts given.', 'Some puzzles use made-up words on purpose.'],
    ['deduction'],
  ],
  [
    'tricky',
    'brain-mathtricks',
    'Maths trick questions',
    '➗',
    'Quick sums that catch out fast thinkers.',
    ['#0F766E', '#84CC16'],
    ['Slow down: the first answer that pops up is often wrong.'],
    ['numeracy', 'care'],
  ],
  [
    'logic',
    'brain-sequences',
    'Sequence completion',
    '🔢',
    'Letters, days and months: what comes next?',
    ['#047857', '#10B981'],
    ['Find the rule.', 'Pick what comes next.'],
    ['patterns'],
  ],
  [
    'logic',
    'brain-oddword',
    'Odd one out',
    '🧩',
    'Three belong together. Which one doesn’t?',
    ['#9D174D', '#F43F5E'],
    ['Find what three have in common.', 'Pick the one that doesn’t fit.'],
    ['classification'],
  ],
  [
    'iq',
    'brain-patternid',
    'Pattern identification',
    '🔳',
    'Complete the 3 × 3 picture grid.',
    ['#312E81', '#6366F1'],
    ['Every row and column follows the same rules.', 'Pick the piece that fits the gap.'],
    ['abstract reasoning'],
  ],
  [
    'tricky',
    'brain-wordpuzzles',
    'Word puzzles',
    '🔤',
    'Crack letter codes and find hidden words.',
    ['#B45309', '#FBBF24'],
    ['Codes: work out how the example changed.', 'Hidden words run across the gaps between words.'],
    ['wordplay', 'codes'],
  ],
  [
    'tricky',
    'brain-teasers',
    'Brain teasers',
    '🌀',
    'Short teasers. Read every word.',
    ['#6D28D9', '#22D3EE'],
    ['Read carefully.', 'Today’s teaser is the same for everyone.'],
    ['attention to detail'],
    { daily: true },
  ],
  [
    'iq',
    'brain-visuallogic',
    'Visual logic',
    '🍎',
    'Picture equations: work out each fruit.',
    ['#DC2626', '#F59E0B'],
    [
      'Work out each picture’s value from the lines.',
      'Then answer the last line. Multiply before adding.',
    ],
    ['algebra', 'logic'],
  ],
  [
    'logic',
    'brain-hiddenrule',
    'Hidden rule',
    '🕳️',
    'Which rule lets numbers in?',
    ['#0F172A', '#22C55E'],
    ['Look at what got in and what didn’t.', 'Only one rule fits every example.'],
    ['induction'],
  ],
  [
    'logic',
    'brain-matchstick',
    'Matchstick puzzles',
    '🔥',
    'Move one stick to fix the sum.',
    ['#78350F', '#F97316'],
    ['Digits are made of sticks, like a digital clock.', 'Impossible: move exactly two.'],
    ['visual logic'],
  ],
  [
    'logic',
    'brain-truthlie',
    'Truth and lie',
    '🎭',
    'Truth-tellers and liars: who is who?',
    ['#1E293B', '#A855F7'],
    [
      'Truth-tellers only say true things; liars only false ones.',
      'Try each case: only one works.',
    ],
    ['deduction'],
  ],
  [
    'tricky',
    'brain-detective',
    'Detective cases',
    '🔎',
    'Spot the clue that cracks the case.',
    ['#1F2937', '#B45309'],
    ['Read the case.', 'Find the detail that doesn’t add up.'],
    ['deduction', 'reading'],
  ],
  [
    'logic',
    'brain-decisions',
    'Decision puzzles',
    '⚖️',
    'Which choice is really best?',
    ['#14532D', '#4ADE80'],
    ['Do the sums before you choose.'],
    ['decision making'],
  ],
  [
    'tricky',
    'brain-beatclock',
    'Beat the clock',
    '⏱️',
    'As many mixed puzzles as you can before time runs out.',
    ['#991B1B', '#F97316'],
    ['One clock for the whole run.', 'Skip if stuck: wrong answers cost points.'],
    ['speed'],
    { minutes: '1-2 min' },
  ],
  [
    'tricky',
    'brain-onequestion',
    'One question challenge',
    '☝️',
    'One hard puzzle. One try.',
    ['#111827', '#F43F5E'],
    ['You get one puzzle and one answer.', 'Take your time: there is a clock but it is generous.'],
    ['focus'],
    { minutes: '1-3 min', daily: true },
  ],
];
