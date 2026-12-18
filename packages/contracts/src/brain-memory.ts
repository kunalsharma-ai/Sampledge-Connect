/**
 * Brain & Skills Arena: Memory & Intelligence Training (Kunal's brief section 7). Ten new games;
 * Sequence memory and Card matching already exist in the Games hub and are listed in the arena
 * as they are (no copies). All rounds are generated from the seed. Scores are game scores for
 * practice, never an IQ or a clinical measure. docs/brain-arena-games.md.
 */
import {
  puzzleRules,
  byLevel,
  choices,
  difficultyRank,
  pickOne,
  randInt,
  shuffle,
  type PuzzleItem,
} from './brain-kit.js';
import { EMOJI_THEMES } from './brain-attention.js';

/** Plain, picturable words for Word recall (original list). */
export const RECALL_WORDS = [
  'apple',
  'river',
  'candle',
  'tiger',
  'window',
  'garden',
  'pencil',
  'rocket',
  'bridge',
  'violin',
  'cloud',
  'basket',
  'mirror',
  'castle',
  'island',
  'ladder',
  'pepper',
  'turtle',
  'wallet',
  'blanket',
  'forest',
  'hammer',
  'kettle',
  'lemon',
  'marble',
  'needle',
  'orange',
  'parrot',
  'pillow',
  'rabbit',
  'saddle',
  'teapot',
  'umbrella',
  'velvet',
  'whistle',
  'anchor',
  'button',
  'compass',
  'dolphin',
  'engine',
  'feather',
  'guitar',
  'helmet',
  'iceberg',
  'jacket',
  'kitten',
  'lantern',
  'magnet',
  'napkin',
  'oyster',
  'planet',
  'quilt',
  'ribbon',
  'spoon',
  'tractor',
  'unicorn',
  'volcano',
  'walnut',
  'yogurt',
  'zebra',
  'bottle',
  'carpet',
  'desert',
  'eagle',
  'falcon',
  'glove',
  'harbor',
  'jungle',
  'lizard',
  'meadow',
  'noodle',
  'onion',
  'peanut',
  'rose',
  'salmon',
  'tunnel',
  'valley',
  'wizard',
  'cherry',
  'piano',
];

const W = '#FFFFFF';
const LIT = '#6366F1';
const blank = (n: number) => Array.from({ length: n * n }, () => ({ text: '', bg: '#E2E8F0' }));

// ------------------------------------------------------------------ Number memory (digit span)

const digits = puzzleRules('brain-digits', (rand, d) => {
  const start = byLevel(d, 3, 4, 5, 6, 7, 8);
  const items: PuzzleItem[] = Array.from({ length: 8 }, (_, q) => {
    const len = start + q;
    const num = Array.from({ length: len }, (_, i) =>
      String(randInt(rand, i === 0 ? 1 : 0, 9)),
    ).join('');
    return {
      label: 'Number memory',
      study: {
        prompt: `Remember this ${len}-digit number`,
        ms: byLevel(d, 1200, 1000, 900, 800, 700, 550) * len,
        hero: { text: num.replace(/(\d{3})(?=\d)/g, '$1 '), bg: '#1E1B4B', fg: W },
      },
      view: { prompt: 'Type the number' },
      kind: 'text',
      answer: [num],
      placeholder: 'Digits only',
      limitMs: 0,
      explain: `It was ${num}. Tip: group digits in threes, like a phone number.`,
      weight: 0.6 + q * 0.15,
    };
  });
  return { items, cfg: { winShare: 0.6 } };
});

// ------------------------------------------------------------------ Picture memory

const picmem = puzzleRules('brain-picmem', (rand, d) => {
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 6; q++) {
    const pool =
      EMOJI_THEMES[
        pickOne(
          rand,
          d === 'impossible' || d === 'expert'
            ? ['faces', 'clocks', 'moons']
            : ['fruit', 'animals', 'travel', 'sports'],
        )
      ]!;
    const count = Math.min(pool.length - 3, byLevel(d, 3, 4, 5, 6, 6, 7) + Math.floor(q / 2));
    const all = shuffle(pool, rand);
    const shown = all.slice(0, count);
    const notShown = all.slice(count);
    const askShown = rand() < 0.5 || notShown.length < 3;
    const right = askShown ? pickOne(rand, shown) : pickOne(rand, notShown);
    const decoys = askShown
      ? shuffle(notShown, rand).slice(0, 3)
      : shuffle(shown, rand).slice(0, 3);
    items.push({
      label: 'Picture memory',
      study: {
        prompt: 'Remember these pictures',
        ms: byLevel(d, 6000, 5000, 4500, 4000, 3500, 3000),
        boards: [{ cols: count, rows: 1, cells: shown.map((text) => ({ text })), fontScale: 0.6 }],
      },
      view: {
        prompt: askShown ? 'Which one WAS in the picture?' : 'Which one was NOT in the picture?',
      },
      kind: 'choice',
      ...choices(rand, right, decoys),
      explain: `The pictures were ${shown.join(' ')}.`,
    });
  }
  return { items };
});

// ------------------------------------------------------------------ Word recall

const wordrecall = puzzleRules('brain-wordrecall', (rand, d) => {
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 3; q++) {
    const count = byLevel(d, 4, 5, 6, 8, 10, 12);
    const pool = shuffle(RECALL_WORDS, rand);
    const shown = pool.slice(0, count);
    const lures = pool.slice(count, count + byLevel(d, 4, 4, 6, 8, 10, 12));
    const grid = shuffle([...shown, ...lures], rand);
    const cols = grid.length > 12 ? 4 : 3;
    items.push({
      label: 'Word recall',
      study: {
        prompt: `Remember these ${count} words`,
        ms: byLevel(d, 1500, 1300, 1200, 1000, 900, 700) * count,
        lines: [shown.join(' · ')],
      },
      view: {
        prompt: `Tap the ${count} words you saw`,
        boards: [
          {
            cols,
            rows: Math.ceil(grid.length / cols),
            cells: grid.map((text) => ({ text, bg: W })),
            fontScale: 0.28,
          },
        ],
      },
      kind: 'set',
      answer: shown.map((w) => grid.indexOf(w)),
      maxMisses: byLevel(d, 3, 2, 2, 2, 1, 0),
      explain: `The words were: ${shown.join(', ')}.`,
    });
  }
  return { items, cfg: { penalty: false, winShare: 0.66 } };
});

// ------------------------------------------------------------------ Pattern memory

const patternmem = puzzleRules('brain-patternmem', (rand, d) => {
  const n = byLevel(d, 3, 4, 4, 5, 5, 6);
  const items: PuzzleItem[] = Array.from({ length: 7 }, (_, q) => {
    const lit = shuffle(
      Array.from({ length: n * n }, (_, i) => i),
      rand,
    ).slice(0, Math.min(n * n - 2, byLevel(d, 3, 4, 5, 6, 7, 9) + q));
    return {
      label: 'Pattern memory',
      study: {
        prompt: 'Remember the lit squares',
        ms: byLevel(d, 3000, 2500, 2200, 2000, 1600, 1200),
        boards: [
          {
            cols: n,
            rows: n,
            cells: blank(n).map((c, i) => (lit.includes(i) ? { ...c, bg: LIT } : c)),
          },
        ],
      },
      view: {
        prompt: `Tap the ${lit.length} squares that were lit`,
        boards: [{ cols: n, rows: n, cells: blank(n) }],
      },
      kind: 'set',
      answer: lit,
      maxMisses: byLevel(d, 2, 1, 1, 1, 0, 0),
      explain: 'Try to see the lit squares as one shape rather than single squares.',
      weight: 0.7 + q * 0.1,
    };
  });
  return { items, cfg: { penalty: false, winShare: 0.6 } };
});

// ------------------------------------------------------------------ Spatial memory (order of flashes)

const spatial = puzzleRules('brain-spatial', (rand, d) => {
  const n = byLevel(d, 3, 3, 4, 4, 5, 5);
  const items: PuzzleItem[] = Array.from({ length: 6 }, (_, q) => {
    const len = byLevel(d, 3, 3, 4, 5, 6, 7) + Math.floor(q / 2);
    const order = shuffle(
      Array.from({ length: n * n }, (_, i) => i),
      rand,
    ).slice(0, len);
    return {
      label: 'Spatial memory',
      study: {
        prompt: 'Watch the order the squares light up',
        ms: 0,
        boards: [{ cols: n, rows: n, cells: blank(n) }],
        flash: {
          frames: order.map((cell) => ({ text: '', cell, bg: LIT })),
          frameMs: byLevel(d, 900, 800, 700, 600, 500, 420),
          gapMs: 200,
        },
      },
      view: {
        prompt: 'Tap them in the same order',
        boards: [{ cols: n, rows: n, cells: blank(n) }],
      },
      kind: 'tap',
      answer: order,
      maxMisses: 0,
      explain: `The order was ${order.map((c) => `row ${Math.floor(c / n) + 1} col ${(c % n) + 1}`).join(' → ')}.`,
      weight: 0.7 + q * 0.12,
    };
  });
  return { items, cfg: { penalty: false, winShare: 0.6 } };
});

// ------------------------------------------------------------------ Sound recognition

const SCALE = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];
const NOTE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'high C'];
const sound = puzzleRules('brain-sound', (rand, d) => {
  const r = difficultyRank(d);
  const len = byLevel(d, 3, 4, 4, 5, 6, 7);
  const ms = byLevel(d, 520, 460, 400, 340, 300, 250);
  const items: PuzzleItem[] = [];
  for (let q = 0; q < 8; q++) {
    const a = Array.from({ length: len }, () => randInt(rand, 0, 7));
    const same = rand() < 0.5;
    const b = [...a];
    let at = -1;
    if (!same) {
      at = randInt(rand, 0, len - 1);
      // Hard and up: the changed note is only one step away.
      const step = r >= 3 ? (a[at]! >= 7 ? -1 : a[at]! <= 0 ? 1 : pickOne(rand, [-1, 1])) : 0;
      if (step) b[at] = a[at]! + step;
      else while (b[at] === a[at]) b[at] = randInt(rand, 0, 7);
    }
    const tune = (xs: number[]) => xs.map((k) => ({ hz: SCALE[k]!, ms }));
    items.push({
      label: 'Sound recognition',
      study: {
        prompt: 'Listen to the first tune',
        ms: len * ms + 1500,
        hero: { text: '🎵', bg: '#312E81', fg: W },
        sound: { id: `${q}-a`, notes: tune(a) },
      },
      view: {
        prompt: 'Is the second tune the same?',
        hero: { text: '🎶', bg: '#4C1D95', fg: W },
        sound: { id: `${q}-b`, notes: tune(b) },
      },
      kind: 'choice',
      options: [{ label: 'Same' }, { label: 'Different' }],
      answer: same ? 0 : 1,
      limitMs: 0,
      explain: same
        ? `They were the same: ${a.map((k) => NOTE_NAMES[k]).join(' ')}.`
        : `Note ${at + 1} changed from ${NOTE_NAMES[a[at]!]} to ${NOTE_NAMES[b[at]!]}.`,
    });
  }
  return { items, cfg: { winShare: 0.75 } };
});

// ------------------------------------------------------------------ Object arrangement

const arrange = puzzleRules('brain-arrange', (rand, d) => {
  const items: PuzzleItem[] = Array.from({ length: 5 }, (_, q) => {
    const pool = EMOJI_THEMES[pickOne(rand, ['fruit', 'animals', 'travel', 'sports'])]!;
    const len = byLevel(d, 3, 4, 5, 6, 7, 8) + Math.floor(q / 2);
    const row = shuffle(pool, rand).slice(0, Math.min(len, pool.length));
    let mixed = shuffle(row, rand);
    while (mixed.join() === row.join()) mixed = shuffle(row, rand);
    const cols = Math.min(row.length, 5);
    return {
      label: 'Object arrangement',
      study: {
        prompt: 'Remember the order, left to right',
        ms: byLevel(d, 1500, 1200, 1000, 900, 750, 600) * row.length,
        boards: [
          { cols, rows: Math.ceil(row.length / cols), cells: row.map((text) => ({ text })) },
        ],
      },
      view: {
        prompt: 'Tap them back in the original order',
        boards: [
          { cols, rows: Math.ceil(mixed.length / cols), cells: mixed.map((text) => ({ text })) },
        ],
      },
      kind: 'tap',
      answer: row.map((e) => mixed.indexOf(e)),
      maxMisses: byLevel(d, 2, 1, 1, 0, 0, 0),
      explain: `The order was ${row.join(' ')}.`,
    };
  });
  return { items, cfg: { penalty: false, winShare: 0.6 } };
});

// ------------------------------------------------------------------ Reverse sequence

const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const reverse = puzzleRules('brain-reverse', (rand, d) => {
  const r = difficultyRank(d);
  const items: PuzzleItem[] = Array.from({ length: 6 }, (_, q) => {
    const len = byLevel(d, 3, 3, 4, 5, 6, 7) + Math.floor(q / 2);
    const mixed = r >= 3;
    const seq = Array.from({ length: len }, () =>
      mixed && rand() < 0.5
        ? LETTERS[randInt(rand, 0, LETTERS.length - 1)]!
        : String(randInt(rand, 1, 9)),
    );
    const back = [...seq].reverse().join('');
    return {
      label: 'Reverse sequence',
      study: {
        prompt: 'Watch the sequence',
        ms: 0,
        flash: {
          frames: seq.map((text) => ({ text, bg: '#0F172A' })),
          frameMs: byLevel(d, 1000, 900, 800, 700, 600, 500),
          gapMs: 250,
        },
      },
      view: { prompt: 'Type it BACKWARDS (last one first)' },
      kind: 'text',
      answer: [back],
      placeholder: 'e.g. 4 7 2 → 274',
      limitMs: 0,
      explain: `Shown: ${seq.join(' ')}. Backwards: ${back.split('').join(' ')}.`,
      weight: 0.7 + q * 0.12,
    };
  });
  return { items, cfg: { winShare: 0.6 } };
});

// ------------------------------------------------------------------ Remember the position

const position = puzzleRules('brain-position', (rand, d) => {
  const n = byLevel(d, 3, 3, 4, 4, 5, 5);
  const objects = byLevel(d, 3, 4, 5, 7, 9, 12);
  const items: PuzzleItem[] = Array.from({ length: 6 }, () => {
    const pool = shuffle(
      EMOJI_THEMES[pickOne(rand, ['fruit', 'animals', 'travel', 'sports'])]!,
      rand,
    ).slice(0, objects);
    const spots = shuffle(
      Array.from({ length: n * n }, (_, i) => i),
      rand,
    ).slice(0, objects);
    const cells = blank(n).map((c) => ({ ...c, bg: W }));
    spots.forEach((s, i) => (cells[s] = { text: pool[i]!, bg: W }));
    const ask = randInt(rand, 0, objects - 1);
    return {
      label: 'Remember the position',
      study: {
        prompt: 'Remember where everything is',
        ms: byLevel(d, 5000, 4500, 4000, 4000, 3500, 3000),
        boards: [{ cols: n, rows: n, cells }],
      },
      view: { prompt: `Where was ${pool[ask]}?`, boards: [{ cols: n, rows: n, cells: blank(n) }] },
      kind: 'set',
      answer: [spots[ask]!],
      explain: `${pool[ask]} was in row ${Math.floor(spots[ask]! / n) + 1}, column ${(spots[ask]! % n) + 1}.`,
    };
  });
  return { items, cfg: { penalty: false } };
});

// ------------------------------------------------------------------ Rapid recall

const rapid = puzzleRules('brain-rapid', (rand, d) => {
  const items: PuzzleItem[] = Array.from({ length: 12 }, () => {
    const pool = EMOJI_THEMES[pickOne(rand, ['fruit', 'animals', 'travel', 'sports'])]!;
    const e = pickOne(rand, pool);
    const num = randInt(rand, 10, byLevel(d, 30, 50, 99, 99, 999, 999));
    const pair = `${e} ${num}`;
    const near = [
      num + 1,
      num - 1,
      num + 10,
      Number(String(num).split('').reverse().join('')),
    ].filter((x) => x !== num && x > 0);
    const decoys = [
      `${e} ${pickOne(rand, near)}`,
      `${pickOne(
        rand,
        pool.filter((x) => x !== e),
      )} ${num}`,
      `${pickOne(
        rand,
        pool.filter((x) => x !== e),
      )} ${pickOne(rand, near)}`,
      `${e} ${pickOne(
        rand,
        near.filter((x) => x !== num),
      )}`,
    ];
    return {
      label: 'Rapid recall',
      study: {
        prompt: 'Quick!',
        ms: 0,
        flash: {
          frames: [{ text: pair, bg: '#0F172A' }],
          frameMs: byLevel(d, 1500, 1200, 900, 700, 500, 350),
        },
      },
      view: { prompt: 'What flashed?' },
      kind: 'choice',
      ...choices(rand, pair, shuffle(decoys, rand)),
      limitMs: byLevel(d, 0, 8000, 6000, 5000, 4000, 3000),
      explain: `It was ${pair}.`,
    };
  });
  return { items, cfg: { winShare: 0.75 } };
});

export const MEMORY_RULES = {
  'brain-digits': digits,
  'brain-picmem': picmem,
  'brain-wordrecall': wordrecall,
  'brain-patternmem': patternmem,
  'brain-spatial': spatial,
  'brain-sound': sound,
  'brain-arrange': arrange,
  'brain-reverse': reverse,
  'brain-position': position,
  'brain-rapid': rapid,
};
