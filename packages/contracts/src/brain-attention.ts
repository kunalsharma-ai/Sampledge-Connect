/**
 * Brain & Skills Arena: Attention, Concentration & Observation (Kunal's brief section 5).
 * Ten games, every one generated from the seed (nothing to memorise from a list), so each run is
 * new and the server replays it exactly. docs/brain-arena-games.md.
 */
import {
  puzzleRules,
  byLevel,
  choices,
  difficultyRank,
  pickOne,
  randInt,
  shuffle,
  type PuzzleBoard,
  type PuzzleItem,
  type Difficulty,
} from './brain-kit.js';

export const EMOJI_THEMES: Record<string, readonly string[]> = {
  fruit: ['🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍒', '🍑', '🥝', '🍍', '🥥'],
  animals: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸'],
  travel: ['🚗', '🚕', '🚙', '🚌', '🚎', '🚓', '🚑', '🚒', '🚐', '🚚', '🚲', '🛵', '✈️', '🚀'],
  sports: ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🏉', '🎱', '🏓', '🏸', '🥏', '🏒', '⛳', '🥊'],
  // Subtle themes for Expert / Impossible: neighbours differ only a little.
  clocks: ['🕐', '🕑', '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚', '🕛'],
  moons: ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'],
  faces: ['😀', '😃', '😄', '😁', '😆', '🙂', '😊', '😉', '😌', '🙃'],
};
const CATEGORY_NAMES: Record<string, string> = {
  fruit: 'fruits',
  animals: 'animals',
  travel: 'vehicles',
  sports: 'balls and sports things',
};

/** Objects that look alike: decoys on the harder levels of Spot the hidden object. */
const LOOKALIKES: readonly [string, string[]][] = [
  ['🔑', ['🗝️', '🔐']],
  ['🐱', ['🐈', '😺']],
  ['🐶', ['🐕', '🐩']],
  ['⭐', ['🌟', '✨']],
  ['🍎', ['🍅', '🍏']],
  ['🚗', ['🚙', '🚘']],
  ['🎈', ['🎀', '🏮']],
  ['🌙', ['🌜', '🌛']],
  ['💎', ['🔷', '💠']],
  ['🔔', ['🛎️', '🎐']],
  ['🐟', ['🐠', '🐡']],
  ['🌻', ['🌼', '🌸']],
];
const FILLERS = [
  '🌲',
  '🏠',
  '⛰️',
  '🌊',
  '☁️',
  '🌵',
  '🪨',
  '🍄',
  '🐌',
  '🦋',
  '🪵',
  '🌾',
  '🏕️',
  '🛶',
  '🪁',
  '📦',
  '🧸',
  '🎲',
  '📚',
  '🕯️',
  '🧩',
  '🪴',
  '🧺',
  '🎩',
  '👓',
  '🧦',
  '🧤',
  '🎒',
  '☂️',
  '🖼️',
];

const fill = (
  cols: number,
  rows: number,
  f: (i: number) => PuzzleBoard['cells'][number],
): PuzzleBoard => ({
  cols,
  rows,
  cells: Array.from({ length: cols * rows }, (_, i) => f(i)),
});

// ------------------------------------------------------------------ A. Find the difference

const differences = puzzleRules('brain-differences', (rand, d) => {
  const [cols, rows, k] = byLevel<[number, number, number]>(
    d,
    [3, 3, 2],
    [4, 3, 3],
    [4, 4, 4],
    [5, 4, 5],
    [5, 5, 6],
    [6, 6, 7],
  );
  const themes =
    difficultyRank(d) >= 4
      ? ['clocks', 'moons', 'faces']
      : ['fruit', 'animals', 'travel', 'sports'];
  const items: PuzzleItem[] = [];
  for (let r = 0; r < 3; r++) {
    const pool = EMOJI_THEMES[pickOne(rand, themes)]!;
    const left = Array.from({ length: cols * rows }, () => pickOne(rand, pool));
    const changed = shuffle(
      left.map((_, i) => i),
      rand,
    ).slice(0, k);
    const right = [...left];
    for (const c of changed) {
      let e = left[c]!;
      while (e === left[c]) e = pickOne(rand, pool);
      right[c] = e;
    }
    items.push({
      label: 'Find the difference',
      view: {
        prompt: `Find the ${k} differences in the right picture`,
        boards: [
          { cols, rows, cells: left.map((text) => ({ text })), label: 'Original', fontScale: 0.6 },
          {
            cols,
            rows,
            cells: right.map((text) => ({ text })),
            label: 'Tap the changes here',
            fontScale: 0.6,
          },
        ],
      },
      kind: 'set',
      tapBoard: 1,
      answer: changed,
      maxMisses: byLevel(d, 3, 3, 2, 2, 1, 0),
      limitMs: byLevel(d, 0, 0, 60_000, 50_000, 45_000, 35_000),
      explain: `Marked in yellow: the ${k} squares that differ from the original.`,
      weight: 1 + k / 6,
    });
  }
  return { items, cfg: { penalty: false, winShare: 0.66 } };
});

// ------------------------------------------------------------------ B. Spot the hidden object

const hidden = puzzleRules('brain-hidden', (rand, d) => {
  const n = byLevel(d, 5, 6, 6, 7, 8, 9);
  const decoys = difficultyRank(d) >= 3;
  const items: PuzzleItem[] = [];
  for (let r = 0; r < 3; r++) {
    const [target, alikes] = pickOne(rand, LOOKALIKES);
    const count = randInt(rand, 3, byLevel(d, 3, 4, 4, 5, 6, 6));
    const cells = Array.from({ length: n * n }, () => pickOne(rand, FILLERS));
    const spots = shuffle(
      cells.map((_, i) => i),
      rand,
    );
    const where = spots.slice(0, count);
    for (const i of where) cells[i] = target;
    if (decoys)
      for (const i of spots.slice(count, count + byLevel(d, 0, 0, 0, 3, 5, 8)))
        cells[i] = pickOne(rand, alikes);
    items.push({
      label: 'Spot the hidden object',
      view: {
        prompt: `Find all ${count} ${target}${decoys ? ' (watch out for lookalikes)' : ''}`,
        boards: [
          { cols: n, rows: n, cells: cells.map((text) => ({ text })), fontScale: 0.65, gap: 2 },
        ],
      },
      kind: 'set',
      answer: where,
      maxMisses: byLevel(d, 3, 3, 2, 2, 1, 0),
      limitMs: byLevel(d, 0, 0, 45_000, 40_000, 35_000, 30_000),
      explain: decoys
        ? `Only ${target} counts; ${alikes.join(' ')} are lookalikes.`
        : `The ${count} ${target} are marked.`,
    });
  }
  return { items, cfg: { penalty: false, winShare: 0.66 } };
});

// ------------------------------------------------------------------ C. Number finder (Schulte table)

const TILE_COLORS = ['#FDE68A', '#BFDBFE', '#FBCFE8', '#BBF7D0', '#DDD6FE', '#FED7AA'];
const numfinder = puzzleRules('brain-numfinder', (rand, d) => {
  const n = byLevel(d, 3, 4, 4, 5, 6, 7);
  const reverse = d === 'impossible';
  const items: PuzzleItem[] = [];
  for (let r = 0; r < 3; r++) {
    const nums = shuffle(
      Array.from({ length: n * n }, (_, i) => i + 1),
      rand,
    );
    const order = Array.from({ length: n * n }, (_, i) =>
      nums.indexOf(reverse ? n * n - i : i + 1),
    );
    const colourful = difficultyRank(d) >= 2;
    items.push({
      label: 'Number finder',
      view: {
        prompt: reverse ? `Tap ${n * n} down to 1` : `Tap 1 to ${n * n} in order`,
        boards: [
          {
            cols: n,
            rows: n,
            fontScale: 0.42,
            cells: nums.map((v) => ({
              text: String(v),
              bold: true,
              bg: colourful ? pickOne(rand, TILE_COLORS) : '#FFFFFF',
            })),
          },
        ],
      },
      kind: 'tap',
      answer: order,
      maxMisses: byLevel(d, 3, 3, 2, 2, 1, 1),
      limitMs: byLevel(d, 0, 0, 60_000, 60_000, 60_000, 70_000),
      explain:
        'Wider eyes, not faster fingers: look at the centre and let the numbers come to you.',
    });
  }
  return { items, cfg: { penalty: false, winShare: 0.66 } };
});

// ------------------------------------------------------------------ D. Colour attention (Stroop)

const COLORS: readonly [string, string][] = [
  ['RED', '#DC2626'],
  ['BLUE', '#2563EB'],
  ['GREEN', '#16A34A'],
  ['YELLOW', '#CA8A04'],
  ['PURPLE', '#9333EA'],
  ['ORANGE', '#EA580C'],
  ['PINK', '#DB2777'],
];
const stroop = puzzleRules('brain-stroop', (rand, d) => {
  const r = difficultyRank(d);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 15; q++) {
    const word = pickOne(rand, COLORS);
    let ink = pickOne(rand, COLORS);
    // Easy levels: about a third of the words are written in their own colour.
    if (r >= 2) while (ink === word) ink = pickOne(rand, COLORS);
    // From Hard the rule changes between questions.
    const askWord = r >= 3 && rand() < 0.35;
    const right = askWord ? word : ink;
    const others = shuffle(
      COLORS.filter((c) => c !== right && c !== (askWord ? ink : word)),
      rand,
    ).slice(0, 2);
    const set = shuffle(
      [right, askWord ? ink : word, ...others].filter((c, i, a) => a.indexOf(c) === i).slice(0, 4),
      rand,
    );
    items.push({
      label: 'Colour attention',
      view: {
        prompt: askWord ? 'What does the word SAY?' : 'What COLOUR is the ink?',
        hero: { text: word[0], fg: ink[1], bg: '#F8FAFC' },
      },
      kind: 'choice',
      options: set.map((c) => ({ label: c[0], color: r >= 4 ? undefined : c[1] })),
      answer: set.indexOf(right),
      limitMs: byLevel(d, 8000, 6000, 5000, 4000, 3000, 2500),
      explain: `The word said ${word[0]} and the ink was ${ink[0]}.`,
    });
  }
  return { items, cfg: { winShare: 0.75 } };
});

// ------------------------------------------------------------------ E. Focus master (fast stream)

const focus = puzzleRules('brain-focus', (rand, d) => {
  const frames = byLevel(d, 10, 12, 15, 18, 22, 26);
  const frameMs = byLevel(d, 900, 750, 600, 500, 400, 300);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 5; q++) {
    const pool = EMOJI_THEMES[pickOne(rand, ['fruit', 'animals', 'sports', 'travel'])]!;
    const target = pickOne(rand, pool);
    const others = pool.filter((e) => e !== target).slice(0, byLevel(d, 3, 4, 5, 6, 8, 10));
    const count = randInt(rand, 2, Math.min(7, Math.floor(frames / 3)));
    const slots = new Set(
      shuffle(
        Array.from({ length: frames }, (_, i) => i),
        rand,
      ).slice(0, count),
    );
    const seq = Array.from({ length: frames }, (_, i) =>
      slots.has(i) ? target : pickOne(rand, others),
    );
    const opts = choices(
      rand,
      String(count),
      [count - 1, count + 1, count + 2, count - 2].filter((x) => x >= 0).map(String),
    );
    items.push({
      label: 'Focus master',
      view: { prompt: `How many times did ${target} flash?` },
      study: {
        prompt: `Count every ${target}`,
        ms: 0,
        flash: { frames: seq.map((text) => ({ text, bg: '#0F172A' })), frameMs, gapMs: 120 },
      },
      kind: 'choice',
      ...opts,
      limitMs: 10_000,
      explain: `${target} showed ${count} times in ${frames} flashes.`,
    });
  }
  return { items };
});

// ------------------------------------------------------------------ F. Pattern recognition

const ARROWS = ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'];
const SHAPE_SETS = [
  ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣'],
  ['🟥', '🟧', '🟨', '🟩', '🟦', '🟪'],
];
const SYMBOLS = ['🔺', '🔷', '⭐', '❤️', '🌙', '⚡', '🍀', '🔶'];
function patternItem(rand: () => number, d: Difficulty): PuzzleItem {
  const r = difficultyRank(d);
  const kinds =
    r <= 1
      ? ['repeat', 'grow']
      : r <= 3
        ? ['repeat', 'rotate', 'grow', 'mirror']
        : ['rotate', 'combo', 'mirror', 'combo'];
  const kind = pickOne(rand, kinds);
  const len = 6;
  let seq: string[] = [];
  let next = '';
  let pool: string[] = [];
  let why = '';
  if (kind === 'repeat') {
    const p = randInt(rand, 2, r <= 1 ? 3 : 4);
    const unit = shuffle(SYMBOLS, rand).slice(0, p);
    seq = Array.from({ length: len }, (_, i) => unit[i % p]!);
    next = unit[len % p]!;
    pool = SYMBOLS;
    why = `The block ${unit.join(' ')} repeats.`;
  } else if (kind === 'rotate') {
    const step = randInt(rand, 1, 3);
    const start = randInt(rand, 0, 7);
    seq = Array.from({ length: len }, (_, i) => ARROWS[(start + i * step) % 8]!);
    next = ARROWS[(start + len * step) % 8]!;
    pool = ARROWS;
    why = `The arrow turns ${step * 45}° clockwise each time.`;
  } else if (kind === 'grow') {
    const a = randInt(rand, 1, 2);
    const s = randInt(rand, 1, 2);
    const dot = pickOne(rand, ['●', '★', '■']);
    const show = 5;
    seq = Array.from({ length: show }, (_, i) => dot.repeat(a + i * s));
    next = dot.repeat(a + show * s);
    pool = [1, 2, 3, -1, -2].map((k) => dot.repeat(Math.max(1, a + show * s + k)));
    why = `One more group of ${s} each step: ${a + show * s} next.`;
  } else if (kind === 'mirror') {
    // A B C C B A, A B C … palindrome-cycle.
    const unit = shuffle(SYMBOLS, rand).slice(0, 3);
    const cyc = [unit[0]!, unit[1]!, unit[2]!, unit[2]!, unit[1]!, unit[0]!];
    const off = randInt(rand, 0, 5);
    seq = Array.from({ length: len }, (_, i) => cyc[(off + i) % 6]!);
    next = cyc[(off + len) % 6]!;
    pool = SYMBOLS;
    why = `It goes ${unit.join(' ')} then back again: ${cyc.join(' ')}.`;
  } else {
    // Colour cycles every p, shape (circle/square) every q.
    const p = randInt(rand, 2, 3);
    const q = p === 2 ? 3 : 2;
    const cols = shuffle([0, 1, 2, 3, 4, 5], rand).slice(0, p);
    const at = (i: number) => SHAPE_SETS[i % q === 0 ? 0 : 1]![cols[i % p]!]!;
    seq = Array.from({ length: len }, (_, i) => at(i));
    next = at(len);
    pool = [...SHAPE_SETS[0]!, ...SHAPE_SETS[1]!];
    why = `Colours repeat every ${p}, and the shape is a circle every ${q}th step.`;
  }
  const opts = choices(
    rand,
    next,
    shuffle(
      pool.filter((x) => x !== next),
      rand,
    ),
  );
  return {
    label: 'Pattern recognition',
    view: {
      prompt: 'What comes next?',
      hero: { text: `${seq.join(' ')}  ❓`, bg: '#EEF2FF', fg: '#1E1B4B' },
    },
    kind: 'choice',
    ...opts,
    explain: why,
  };
}
const nextpattern = puzzleRules('brain-nextpattern', (rand, d) => ({
  items: Array.from({ length: 10 }, () => patternItem(rand, d)),
}));

// ------------------------------------------------------------------ G. Object counting

const counting = puzzleRules('brain-counting', (rand, d) => {
  const r = difficultyRank(d);
  const n = byLevel(d, 4, 5, 5, 6, 7, 8);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 8; q++) {
    const cats = shuffle(Object.keys(CATEGORY_NAMES), rand).slice(0, byLevel(d, 2, 2, 3, 3, 4, 4));
    const cellCats = Array.from({ length: n * n }, () => pickOne(rand, cats));
    const cells = cellCats.map((c) => ({
      text: rand() < 0.15 && r <= 1 ? '' : pickOne(rand, EMOJI_THEMES[c]!),
    }));
    cells.forEach((c, i) => !c.text && (cellCats[i] = ''));
    const a = cats[0]!;
    const b = cats[1]!;
    const countA = cellCats.filter((c) => c === a).length;
    const countB = cellCats.filter((c) => c === b).length;
    const diff = r >= 4 && rand() < 0.5;
    const right = diff ? Math.abs(countA - countB) : countA;
    const opts = choices(
      rand,
      String(right),
      [right + 1, right - 1, right + 2, right - 2, right + 3].filter((x) => x >= 0).map(String),
    );
    const board: PuzzleBoard = { cols: n, rows: n, cells, fontScale: 0.6, gap: 3 };
    const prompt = diff
      ? `How many more ${CATEGORY_NAMES[countA >= countB ? a : b]} than ${CATEGORY_NAMES[countA >= countB ? b : a]}?`
      : `How many ${CATEGORY_NAMES[a]}?`;
    items.push({
      label: 'Object counting',
      view: d === 'impossible' ? { prompt } : { prompt, boards: [board] },
      // Impossible: the picture is only shown for a moment.
      study: d === 'impossible' ? { prompt: 'Count fast!', boards: [board], ms: 4000 } : undefined,
      kind: 'choice',
      ...opts,
      limitMs: byLevel(d, 0, 30_000, 25_000, 20_000, 18_000, 10_000),
      explain: diff
        ? `${countA} ${CATEGORY_NAMES[a]} and ${countB} ${CATEGORY_NAMES[b]}: a difference of ${right}.`
        : `There were ${countA} ${CATEGORY_NAMES[a]}.`,
    });
  }
  return { items };
});

// ------------------------------------------------------------------ H. Visual memory test

const visualmem = puzzleRules('brain-visualmem', (rand, d) => {
  const n = byLevel(d, 3, 3, 4, 4, 5, 6);
  const objects = byLevel(d, 4, 5, 7, 8, 11, 15);
  const ms = byLevel(d, 7000, 6000, 5000, 4500, 4000, 3000);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 5; q++) {
    const pool = EMOJI_THEMES[pickOne(rand, ['fruit', 'animals', 'travel', 'sports'])]!;
    const cells: string[] = Array(n * n).fill('');
    const spots = shuffle(
      cells.map((_, i) => i),
      rand,
    );
    spots.slice(0, objects).forEach((i) => (cells[i] = pickOne(rand, pool)));
    const after = [...cells];
    // One change: something new appears, disappears, or turns into something else.
    const mode = pickOne(rand, ['swap', 'appear', 'vanish']);
    let changed: number;
    if (mode === 'appear') {
      changed = spots[objects]!;
      after[changed] = pickOne(rand, pool);
    } else {
      changed = spots[randInt(rand, 0, objects - 1)]!;
      if (mode === 'vanish') after[changed] = '';
      else {
        let e = cells[changed]!;
        while (e === cells[changed]) e = pickOne(rand, pool);
        after[changed] = e;
      }
    }
    items.push({
      label: 'Visual memory test',
      study: {
        prompt: 'Remember this picture',
        ms,
        boards: [{ cols: n, rows: n, cells: cells.map((text) => ({ text })) }],
      },
      view: {
        prompt: 'One square changed. Tap it.',
        boards: [{ cols: n, rows: n, cells: after.map((text) => ({ text })) }],
      },
      kind: 'set',
      answer: [changed],
      limitMs: byLevel(d, 0, 0, 20_000, 15_000, 12_000, 10_000),
      explain:
        mode === 'appear'
          ? `${after[changed]} appeared in an empty square.`
          : mode === 'vanish'
            ? `${cells[changed]} disappeared.`
            : `${cells[changed]} turned into ${after[changed]}.`,
    });
  }
  return { items, cfg: { penalty: false } };
});

// ------------------------------------------------------------------ I. Reaction & attention (go / no-go)

const gonogo = puzzleRules('brain-gonogo', (rand, d) => {
  const r = difficultyRank(d);
  const frameMs = byLevel(d, 1100, 950, 800, 650, 520, 420);
  const len = byLevel(d, 18, 20, 24, 26, 30, 34);
  const target = '🟢';
  const decoys =
    r <= 1 ? ['🔴'] : r <= 3 ? ['🔴', '🟡', '🟩'] : ['🔴', '🟩', '💚', '🍏', '🟡', '🔵'];
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 2; q++) {
    const isT = Array.from({ length: len }, (_, i) => i > 0 && rand() < 0.35);
    items.push({
      label: 'Reaction & attention',
      view: { prompt: `Tap only on ${target}. Ignore everything else.` },
      kind: 'stream',
      stream: {
        frames: isT.map((t) => ({ text: t ? target : pickOne(rand, decoys), bg: '#0F172A' })),
        targets: isT,
        frameMs,
        gapMs: 250,
      },
      answer: 0,
      explain: `${isT.filter(Boolean).length} green circles came up. Each wrong tap takes one hit away.`,
    });
  }
  return { items, cfg: { limitMs: 0, winShare: 0.5 } };
});

// ------------------------------------------------------------------ J. Distraction control (flanker)

const flanker = puzzleRules('brain-flanker', (rand, d) => {
  const r = difficultyRank(d);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 16; q++) {
    const mid = rand() < 0.5 ? '←' : '→';
    const other = mid === '←' ? '→' : '←';
    const congruent = rand() < byLevel(d, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15);
    const side = r >= 2 && rand() < 0.3 ? pickOne(rand, ['↑', '↓', '•']) : congruent ? mid : other;
    const w = r >= 3 ? 3 : 2;
    const text = `${side.repeat(w)}${mid}${side.repeat(w)}`.split('').join(' ');
    // Expert and Impossible: an orange card means "answer the opposite way".
    const flip = r >= 4 && rand() < (d === 'impossible' ? 0.45 : 0.3);
    const right = flip ? other : mid;
    items.push({
      label: 'Distraction control',
      view: {
        prompt: flip
          ? 'ORANGE card: tap the OPPOSITE of the middle arrow'
          : 'Which way does the MIDDLE arrow point?',
        hero: { text, bg: flip ? '#FDBA74' : '#E0F2FE', fg: '#0F172A' },
      },
      kind: 'choice',
      options: [{ label: '← Left' }, { label: 'Right →' }],
      answer: right === '←' ? 0 : 1,
      limitMs: byLevel(d, 5000, 4000, 3000, 2500, 2000, 1500),
      explain: flip
        ? `The middle arrow pointed ${mid === '←' ? 'left' : 'right'}, and orange flips it.`
        : `Only the middle arrow counts: it pointed ${mid === '←' ? 'left' : 'right'}.`,
    });
  }
  return { items, cfg: { winShare: 0.75 } };
});

export const ATTENTION_RULES = {
  'brain-differences': differences,
  'brain-hidden': hidden,
  'brain-numfinder': numfinder,
  'brain-stroop': stroop,
  'brain-focus': focus,
  'brain-nextpattern': nextpattern,
  'brain-counting': counting,
  'brain-visualmem': visualmem,
  'brain-gonogo': gonogo,
  'brain-flanker': flanker,
};
