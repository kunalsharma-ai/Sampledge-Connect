/**
 * Brain & Skills Arena: spatial, flexible and multitasking games, and the knowledge quizzes
 * (docs/brain-arena-games.md). Shapes and bets are generated and checked by code, so there is
 * always exactly one right answer.
 */
import {
  byLevel,
  difficultyRank,
  fromPool,
  pickOne,
  puzzleRules,
  randInt,
  shuffle,
  type AsmlRow,
  type Difficulty,
  type PuzzleBoard,
  type PuzzleItem,
} from './brain-kit.js';
import { HISTORY, PEOPLE, SCIENCE, SPACE } from './brain-know-content.js';
import type { WrittenQ } from './brain-logic-content.js';

type Rand = () => number;
const LETTERS = ['A', 'B', 'C', 'D'] as const;
const many = (n: number, f: (i: number) => PuzzleItem) => Array.from({ length: n }, (_, i) => f(i));

// ------------------------------------------------------------------ shapes on a grid

type Shape = readonly boolean[];
const at = (s: Shape, n: number, r: number, c: number) => s[r * n + c]!;
const build = (n: number, f: (r: number, c: number) => boolean): boolean[] =>
  Array.from({ length: n * n }, (_, i) => f(Math.floor(i / n), i % n));
const turn = (s: Shape, n: number) => build(n, (r, c) => at(s, n, n - 1 - c, r));
const mirror = (s: Shape, n: number) => build(n, (r, c) => at(s, n, r, n - 1 - c));
const turns = (s: Shape, n: number, k: number): boolean[] => {
  let x = [...s];
  for (let i = 0; i < k; i++) x = turn(x, n);
  return x;
};
const key = (s: Shape) => s.map((x) => (x ? 1 : 0)).join('');
/** The same for every turn of a shape, but not for its mirror image (unless they match). */
const turnKey = (s: Shape, n: number) => [0, 1, 2, 3].map((k) => key(turns(s, n, k))).sort()[0]!;

const board = (s: Shape, n: number, color: string, label?: string): PuzzleBoard => ({
  cols: n,
  rows: n,
  cells: s.map((x) => ({ bg: x ? color : '#E2E8F0' })),
  gap: 3,
  ...(label ? { label } : {}),
});

/** A joined shape that is not its own mirror image. */
function blob(rand: Rand, n: number, size: number): boolean[] {
  for (;;) {
    const s = Array<boolean>(n * n).fill(false);
    s[Math.floor((n * n) / 2)] = true;
    let k = 1;
    while (k < size) {
      const i = Math.floor(rand() * n * n);
      const r = Math.floor(i / n);
      const c = i % n;
      const touches =
        (r > 0 && s[i - n]) || (r < n - 1 && s[i + n]) || (c > 0 && s[i - 1]) || (c < n - 1 && s[i + 1]); // prettier-ignore
      if (s[i] || !touches) continue;
      s[i] = true;
      k++;
    }
    if (turnKey(s, n) !== turnKey(mirror(s, n), n)) return s;
  }
}

/** One square of the shape moved somewhere else. */
function nudge(rand: Rand, s: Shape): boolean[] {
  const x = [...s];
  const on = shuffle([...x.keys()], rand).find((i) => x[i])!;
  const off = shuffle([...x.keys()], rand).find((i) => !x[i])!;
  x[on] = false;
  x[off] = true;
  return x;
}

function rotateItem(rand: Rand, d: Difficulty): PuzzleItem {
  const n = byLevel(d, 3, 3, 4, 4, 5, 5);
  const s = blob(rand, n, byLevel(d, 4, 5, 6, 7, 9, 11));
  const color = pickOne(rand, ['#6366F1', '#0EA5E9', '#E11D48', '#059669', '#D97706']);
  const right = turns(s, n, randInt(rand, 1, 3));
  const seen = new Set([turnKey(s, n)]);
  const wrong: boolean[][] = [];
  // Mirror images are the classic trap; changed shapes fill up the rest.
  const traps = difficultyRank(d) >= 2 ? [mirror(s, n)] : [];
  while (wrong.length < 3) {
    const x = traps.pop() ?? (rand() < 0.5 && d !== 'beginner' ? mirror(nudge(rand, s), n) : nudge(rand, s)); // prettier-ignore
    if (seen.has(turnKey(x, n))) continue;
    seen.add(turnKey(x, n));
    wrong.push(turns(x, n, randInt(rand, 0, 3)));
  }
  const all = shuffle([right, ...wrong], rand);
  const k = all.indexOf(right);
  return {
    label: 'Turn it in your mind',
    view: {
      prompt: 'Which one is the first shape, only turned?',
      pickBoard: true,
      boards: [
        board(s, n, '#0F172A', 'The shape'),
        ...all.map((x, i) => board(x, n, color, LETTERS[i])),
      ],
    },
    kind: 'choice',
    options: LETTERS.map((label) => ({ label })),
    answer: k,
    explain: `Turn the shape and it becomes ${LETTERS[k]}. The others are flipped over or have a square in another place.`,
  };
}

function foldItem(rand: Rand, d: Difficulty): PuzzleItem {
  const n = byLevel(d, 4, 4, 4, 6, 6, 6);
  const twice = difficultyRank(d) >= 3;
  const half = n / 2;
  // Holes are punched in the folded part: the left half, or the top left quarter.
  const spots: number[] = [];
  for (let r = 0; r < (twice ? half : n); r++) for (let c = 0; c < half; c++) spots.push(r * n + c);
  const holes = new Set(shuffle(spots, rand).slice(0, byLevel(d, 1, 2, 3, 2, 3, 4)));
  const open = (from: Set<number>, down: boolean) =>
    build(n, (r, c) => {
      const rr = down && r >= half ? n - 1 - r : r;
      return from.has(rr * n + (c >= half ? n - 1 - c : c));
    });
  const right = open(holes, twice);
  const seen = new Set([key(right)]);
  const wrong: boolean[][] = [];
  const shifted = build(n, (r, c) =>
    holes.has((twice && r >= half ? r - half : r) * n + (c >= half ? c - half : c)),
  );
  const traps = [shifted, build(n, (r, c) => holes.has(r * n + c))];
  while (wrong.length < 3) {
    const x = traps.shift() ?? nudge(rand, right);
    if (seen.has(key(x))) continue;
    seen.add(key(x));
    wrong.push(x);
  }
  const all = shuffle([right, ...wrong], rand);
  const k = all.indexOf(right);
  const paper = (s: Shape, label: string, folded = false): PuzzleBoard => ({
    cols: n,
    rows: n,
    cells: s.map((x, i) => {
      const away = folded && (i % n >= half || (twice && Math.floor(i / n) >= half));
      return { bg: x ? '#0F172A' : away ? '#E2E8F0' : '#FBBF24', round: x };
    }),
    gap: 2,
    label,
  });
  return {
    label: 'Fold and punch',
    view: {
      prompt: twice
        ? 'The right half is folded over the left, then the bottom over the top, and holes are punched. What does it look like opened?'
        : 'The right half is folded over the left and holes are punched. What does it look like opened?',
      pickBoard: true,
      boards: [
        paper(
          build(n, (r, c) => holes.has(r * n + c)),
          'Folded',
          true,
        ),
        ...all.map((x, i) => paper(x, LETTERS[i]!)),
      ],
    },
    kind: 'choice',
    options: LETTERS.map((label) => ({ label })),
    answer: k,
    explain: `Every hole appears again as a mirror image across ${twice ? 'both folds' : 'the fold'}: that is ${LETTERS[k]}.`,
  };
}

// ------------------------------------------------------------------ flexible thinking

const COLORS = [
  { id: 'red', hex: '#DC2626' },
  { id: 'blue', hex: '#2563EB' },
  { id: 'green', hex: '#16A34A' },
  { id: 'purple', hex: '#9333EA' },
] as const;
const SHAPES = [
  { id: 'circles', mark: '●' },
  { id: 'squares', mark: '■' },
  { id: 'triangles', mark: '▲' },
  { id: 'stars', mark: '★' },
] as const;

/** The rule changes all the time: sort by colour, then by shape, then by how many. */
function switchItems(rand: Rand, d: Difficulty): PuzzleItem[] {
  const rules = ['colour', 'shape', 'number'] as const;
  let last = '';
  return many(byLevel(d, 10, 12, 16, 18, 20, 20), () => {
    const rule = pickOne(
      rand,
      rules.filter((r) => r !== last || rand() < 0.3),
    );
    last = rule;
    // From Hard on, NOT turns the question round.
    const not = difficultyRank(d) >= 3 && rand() < 0.4;
    const [color, shape] = [pickOne(rand, COLORS), pickOne(rand, SHAPES)];
    const count = randInt(rand, 1, 4);
    const all =
      rule === 'colour'
        ? COLORS.map((x) => x.id)
        : rule === 'shape'
          ? SHAPES.map((x) => x.id)
          : ['1', '2', '3', '4'];
    const is = rule === 'colour' ? color.id : rule === 'shape' ? shape.id : String(count);
    const others = shuffle(
      all.filter((x) => x !== is),
      rand,
    );
    // The two properties you must ignore are offered as answers too, on the harder levels.
    const lures = difficultyRank(d) >= 4 && !not ? [rule === 'colour' ? shape.id : color.id] : [];
    const options: string[] = not
      ? shuffle([others[0]!, is], rand)
      : shuffle([is, ...others.slice(0, 2), ...lures], rand);
    const right = not ? others[0]! : is;
    return {
      label: 'Switch',
      view: {
        prompt: `${not ? 'Which is NOT the' : 'Which'} ${rule}?`,
        hero: { text: shape.mark.repeat(count), bg: '#F8FAFC', fg: color.hex },
      },
      kind: 'choice',
      options: options.map((label) => ({ label })),
      answer: options.indexOf(right),
      explain: `There ${count === 1 ? 'is' : 'are'} ${count} ${color.id} ${count === 1 ? shape.id.slice(0, -1) : shape.id}, and the question was about the ${rule}.`,
      limitMs: byLevel(d, 0, 8000, 6000, 4500, 3500, 2800),
    } satisfies PuzzleItem;
  });
}

/** Hold numbers in mind while doing sums; every few sums you are asked for one of them. */
function multitaskItems(rand: Rand, d: Difficulty): PuzzleItem[] {
  const out: PuzzleItem[] = [];
  const rounds = byLevel(d, 3, 3, 4, 4, 4, 5);
  const sums = byLevel(d, 1, 2, 2, 2, 3, 3);
  const digits = byLevel(d, 3, 4, 4, 5, 6, 7);
  for (let k = 0; k < rounds; k++) {
    const code = String(randInt(rand, 1, 9)) + many(digits - 1, () => null as never).map(() => randInt(rand, 0, 9)).join(''); // prettier-ignore
    for (let j = 0; j < sums; j++) {
      const top = byLevel(d, 9, 12, 20, 35, 50, 80);
      const a = randInt(rand, 2, top);
      const b = randInt(rand, 2, top);
      const plus = rand() < 0.6 || a === b;
      const [x, y] = [Math.max(a, b), Math.min(a, b)];
      const right = plus ? a + b : x - y;
      const opts = new Set([right]);
      while (opts.size < 4) opts.add(Math.max(0, right + randInt(rand, -5, 5)));
      const list = shuffle([...opts], rand);
      out.push({
        label: 'Sum, while you remember',
        view: { prompt: plus ? `${a} + ${b} = ?` : `${x} − ${y} = ?` },
        ...(j === 0
          ? {
              study: {
                prompt: 'Keep this number in mind',
                hero: { text: code, bg: '#0F172A', fg: '#FFFFFF' },
                ms: byLevel(d, 6000, 6000, 5000, 5000, 4500, 4000),
              },
            }
          : {}),
        kind: 'choice',
        options: list.map((v) => ({ label: String(v) })),
        answer: list.indexOf(right),
        explain: `${plus ? `${a} + ${b}` : `${x} − ${y}`} = ${right}. Keep the number in mind!`,
        limitMs: byLevel(d, 0, 20_000, 12_000, 9000, 8000, 7000),
      });
    }
    out.push({
      label: 'The number you kept',
      view: { prompt: 'Which number were you keeping in mind?' },
      kind: 'text',
      answer: [code],
      placeholder: 'Type the number',
      explain: `The number was ${code}. Saying it to yourself between sums helps.`,
      limitMs: byLevel(d, 0, 0, 25_000, 20_000, 15_000, 12_000),
      weight: 1.5,
    });
  }
  return out;
}

/** Three offers: which one pays most on average? */
function riskItem(rand: Rand, d: Difficulty): PuzzleItem {
  const step = byLevel(d, 50, 25, 10, 10, 5, 5);
  const gap = byLevel(d, 20, 14, 10, 7, 5, 3);
  const loses = difficultyRank(d) >= 3;
  for (;;) {
    const offers = many(3, () => null as never).map((_, i) => {
      const p = i === 0 ? 100 : randInt(rand, 1, 100 / step - 1) * step;
      const win = randInt(rand, 2, 30) * 10;
      const lose = loses && i > 0 && rand() < 0.6 ? randInt(rand, 1, 8) * 10 : 0;
      return { p, win: i === 0 ? Math.round(win / 20) * 10 : win, lose, ev: 0 };
    });
    for (const o of offers) o.ev = (o.p * o.win - (100 - o.p) * o.lose) / 100;
    const best = [...offers].sort((a, b) => b.ev - a.ev);
    if (best[0]!.ev - best[1]!.ev < gap || best[0]!.ev <= 0 || offers[0]!.win < 10) continue;
    const say = (o: (typeof offers)[number]) =>
      o.p === 100
        ? `${o.win} points for sure`
        : `${o.p}% chance of ${o.win} points${o.lose ? `, or lose ${o.lose}` : ''}`;
    const labels = offers.map(say);
    if (new Set(labels).size < 3) continue;
    const order = shuffle([0, 1, 2], rand);
    const fmt = (x: number) => String(Math.round(x * 10) / 10);
    return {
      label: 'Risk and reward',
      view: { prompt: 'You can take one offer again and again. Which pays most in the long run?' },
      kind: 'choice',
      options: order.map((i) => ({ label: labels[i]! })),
      answer: order.indexOf(offers.indexOf(best[0]!)),
      explain: `On average they pay ${order.map((i) => fmt(offers[i]!.ev)).join(', ')}. Multiply the chance by the prize${loses ? ', then take off what you may lose' : ''}.`,
      limitMs: byLevel(d, 0, 0, 60_000, 50_000, 45_000, 40_000),
    };
  }
}

// ------------------------------------------------------------------ knowledge

const quiz = (id: string, label: string, pool: readonly WrittenQ[]) =>
  puzzleRules(id, (rand, d) => ({
    items: fromPool(rand, pool, d, byLevel(d, 8, 10, 10, 12, 12, 12)).map((x) => {
      const options = shuffle([x.a, ...x.w], rand);
      return {
        label,
        view: { prompt: x.q },
        kind: 'choice' as const,
        options: options.map((o) => ({ label: o })),
        answer: options.indexOf(x.a),
        explain: x.why,
        weight: x.tier === 3 ? 1.25 : 1,
      };
    }),
  }));

export const MIND_RULES = {
  'brain-rotate': puzzleRules('brain-rotate', (rand, d) => ({
    items: many(byLevel(d, 6, 8, 8, 10, 10, 10), () => rotateItem(rand, d)),
    cfg: { limitMs: byLevel(d, 0, 0, 40_000, 30_000, 25_000, 20_000) },
  })),
  'brain-fold': puzzleRules('brain-fold', (rand, d) => ({
    items: many(byLevel(d, 6, 8, 8, 8, 10, 10), () => foldItem(rand, d)),
    cfg: { limitMs: byLevel(d, 0, 0, 45_000, 40_000, 35_000, 30_000) },
  })),
  'brain-switch': puzzleRules('brain-switch', (rand, d) => ({ items: switchItems(rand, d) })),
  'brain-multitask': puzzleRules('brain-multitask', (rand, d) => ({
    items: multitaskItems(rand, d),
  })),
  'brain-risk': puzzleRules('brain-risk', (rand, d) => ({
    items: many(byLevel(d, 6, 6, 8, 8, 10, 10), () => riskItem(rand, d)),
  })),
  'brain-space': quiz('brain-space', 'Space', SPACE),
  'brain-people': quiz('brain-people', 'Famous people', PEOPLE),
  'brain-history': quiz('brain-history', 'History', HISTORY),
  'brain-science': quiz('brain-science', 'Science', SCIENCE),
};

const NEW = { addedAt: '2026-12-27' };
export const MIND_CATALOGUE: AsmlRow[] = [
  ['iq', 'brain-rotate', 'Shape rotation', '🔄', 'Turn a shape in your mind and spot its twin among mirror images.', ['#05784E', '#63AB89'], ['Look at the dark shape.', 'Find the one that is the same shape, only turned.', 'Mirror images are traps from Medium on.'], ['spatial thinking', 'visualisation'], { ...NEW, featured: true }], // prettier-ignore
  ['iq', 'brain-fold', 'Fold and punch', '📄', 'Fold the paper, punch it, and picture it open again.', ['#B45309', '#FBBF24'], ['The paper is folded and holes are punched through every layer.', 'Pick how it looks when it is opened.', 'From Hard on it is folded twice.'], ['spatial thinking', 'visualisation'], NEW], // prettier-ignore
  ['iq', 'brain-switch', 'Switch', '🔀', 'The rule keeps changing. Colour, shape or number?', ['#BE185D', '#F59E0B'], ['Read which rule counts this time.', 'Answer for that rule only and ignore the rest.', 'From Hard on, watch out for the word NOT.'], ['cognitive flexibility', 'focus'], NEW], // prettier-ignore
  ['iq', 'brain-multitask', 'Multitask', '🤹', 'Hold a number in mind while you do sums.', ['#0F766E', '#84CC16'], ['Learn the number.', 'Solve the sums that follow.', 'Then type the number you kept.'], ['multitasking', 'working memory'], NEW], // prettier-ignore
  ['iq', 'brain-risk', 'Risk and reward', '🎯', 'Which offer pays most in the long run?', ['#14532D', '#EAB308'], ['Multiply the chance by the prize.', 'From Hard on, take off what you may lose.', 'These are practice points only, never money.'], ['decision making', 'probability'], NEW], // prettier-ignore
  ['knowledge', 'brain-space', 'Space and astronomy', '🪐', 'Planets, stars and the people who went there.', ['#1E1B4B', '#7C3AED'], ['Pick the right answer.', 'Every answer comes with a short reason.'], ['astronomy', 'general knowledge'], { ...NEW, featured: true }], // prettier-ignore
  ['knowledge', 'brain-people', 'Famous people', '👩‍🎨', 'Artists, thinkers, leaders and explorers from all over the world.', ['#9D174D', '#FB923C'], ['Pick the person each question is about.', 'Every answer comes with a short reason.'], ['people', 'general knowledge'], NEW], // prettier-ignore
  ['knowledge', 'brain-history', 'Historical events', '🏺', 'From the pyramids to the Berlin Wall.', ['#78350F', '#D97706'], ['Pick the right answer.', 'Every answer comes with a short reason.'], ['history', 'general knowledge'], NEW], // prettier-ignore
  ['knowledge', 'brain-science', 'Science lab', '🔬', 'Physics, chemistry and the living world.', ['#065F46', '#A3E635'], ['Pick the right answer.', 'Every answer comes with a short reason.'], ['science', 'general knowledge'], NEW], // prettier-ignore
];
