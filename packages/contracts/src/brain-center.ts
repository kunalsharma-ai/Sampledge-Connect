/**
 * Five Brain Arena games of the Gaming Center (docs/games-center.md → Brain Arena). Algebra Challenge
 * and Sentence Builder are runs of questions (brain-kit.ts); Code Breaker, River Crossing and Logic
 * Grid have rules of their own and play through their scene. Every puzzle is made by code from its
 * seed and checked by code: a crossing is solved before it is given, and a logic grid has exactly one
 * answer. Pure, so the server replays them.
 */
import type { BrainGame, BrainRules } from './brain-arena.js';
import {
  byLevel,
  choices,
  difficultyRank,
  fromPool,
  pickOne,
  puzzleRules,
  randInt,
  seededRandom,
  shuffle,
  type AsmlRow,
  type Difficulty,
  type PuzzleItem,
} from './brain-kit.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import { clone, fail, isInt, tOf } from './games-solo.js';

type Rand = () => number;

// ================================================================ Algebra Challenge

const minus = (n: number) => (n < 0 ? `−${-n}` : String(n));
const plus = (n: number) => (n < 0 ? `− ${-n}` : `+ ${n}`);
const xs = (a: number) => (a === 1 ? 'x' : `${a}x`);

/** One equation of a kind: what to solve, the answer, and how it is done. */
const EQUATIONS: ((r: Rand) => { lines: string[]; ask: string; x: number; traps: number[]; how: string })[] = [
  (r) => {
    const [x, a] = [randInt(r, 2, 20), randInt(r, 2, 15)];
    return r() < 0.5
      ? { lines: [`x + ${a} = ${x + a}`], ask: 'x', x, traps: [x + 2 * a, x + a], how: `Take ${a} from both sides: x = ${x + a} − ${a} = ${x}.` }
      : { lines: [`x − ${a} = ${minus(x - a)}`], ask: 'x', x, traps: [x - 2 * a, x - a], how: `Add ${a} to both sides: x = ${minus(x - a)} + ${a} = ${x}.` };
  },
  (r) => {
    const [x, a] = [randInt(r, 2, 12), randInt(r, 2, 9)];
    return r() < 0.6
      ? { lines: [`${a}x = ${a * x}`], ask: 'x', x, traps: [a * x - a, x + a], how: `Divide both sides by ${a}: x = ${a * x} ÷ ${a} = ${x}.` }
      : { lines: [`x ÷ ${a} = ${x}`], ask: 'x', x: a * x, traps: [x, x + a], how: `Multiply both sides by ${a}: x = ${x} × ${a} = ${a * x}.` };
  },
  (r) => {
    const [x, a] = [randInt(r, -4, 12), randInt(r, 2, 9)];
    const b = randInt(r, 1, 15) * (r() < 0.5 ? -1 : 1);
    const c = a * x + b;
    return { lines: [`${a}x ${plus(b)} = ${minus(c)}`], ask: 'x', x, traps: [-x, x + b, Math.round((c + b) / a)], how: `Move the ${Math.abs(b)}: ${a}x = ${minus(c - b)}. Divide by ${a}: x = ${minus(x)}.` };
  },
  (r) => {
    const [x, a] = [randInt(r, -5, 10), randInt(r, 2, 6)];
    if (r() < 0.45) {
      const b = randInt(r, 1, 8) * (r() < 0.5 ? -1 : 1);
      return { lines: [`${a}(x ${plus(b)}) = ${minus(a * (x + b))}`], ask: 'x', x, traps: [x + b, x + 2 * b, -x], how: `Divide by ${a}: x ${plus(b)} = ${minus(x + b)}. So x = ${minus(x)}.` };
    }
    const c = randInt(r, 1, a - 1);
    const b = randInt(r, 1, 12) * (r() < 0.5 ? -1 : 1);
    const d = (a - c) * x + b;
    return { lines: [`${a}x ${plus(b)} = ${xs(c)} ${plus(d)}`], ask: 'x', x, traps: [-x, x + c, x - b], how: `Bring the x together: ${xs(a - c)} = ${minus(d - b)}.${a - c > 1 ? ` So x = ${minus(x)}.` : ''}` };
  },
  (r) => {
    const [x, y, a] = [randInt(r, 2, 12), randInt(r, 1, 9), randInt(r, 2, 4)];
    return r() < 0.5
      ? { lines: [`x + y = ${x + y}`, `x − y = ${minus(x - y)}`], ask: 'x', x, traps: [y, x + y, 2 * x], how: `Add the two: 2x = ${2 * x}, so x = ${x} (and y = ${y}).` }
      : { lines: [`${a}x + y = ${a * x + y}`, `x + y = ${x + y}`], ask: 'y', x: y, traps: [x, x + y, a * y], how: `Take the second from the first: ${xs(a - 1)} = ${(a - 1) * x}. With x = ${x}, y is ${y}.` };
  },
  (r) => {
    const p = randInt(r, 1, 6);
    const q = randInt(r, p + 1, 11);
    return { lines: [`x² − ${p + q}x + ${p * q} = 0`], ask: 'the bigger x', x: q, traps: [p, p + q, p * q, -q], how: `It is (x − ${p})(x − ${q}) = 0, so x is ${p} or ${q}. The bigger one is ${q}.` };
  },
]; // prettier-ignore

function algebraItem(rand: Rand, d: Difficulty): PuzzleItem {
  const rank = difficultyRank(d);
  const e = EQUATIONS[rand() < 0.35 ? Math.max(0, rank - 1) : rank]!(rand);
  const traps = [...new Set(e.traps)].filter((v) => v !== e.x);
  for (let k = 1; traps.length < 6; k++)
    for (const v of [e.x + k, e.x - k]) if (!traps.includes(v)) traps.push(v);
  return {
    label: 'Equation',
    view: { prompt: `What is ${e.ask}?`, hero: { text: e.lines.join('\n') } },
    kind: 'choice',
    ...choices(rand, minus(e.x), traps.map(minus)),
    explain: e.how,
  };
}

/** A run without the same equation twice. */
function algebraItems(rand: Rand, d: Difficulty, count: number): PuzzleItem[] {
  const out = new Map<string, PuzzleItem>();
  while (out.size < count) {
    const x = algebraItem(rand, d);
    out.set(x.view.hero!.text, x);
  }
  return [...out.values()];
}

// ================================================================ Sentence Builder

/** Written so that one order is right: the capital marks the start and the full stop the end. */
const SENTENCES: { tier: 1 | 2 | 3; text: string; why: string }[] = [
  ...[
    ['She drinks tea every morning.', 'Who, what they do, then when.'],
    ['My brother plays football on Sundays.', 'Who, what they do, then when.'],
    ['The baby is sleeping now.', '“Is” comes before the -ing word.'],
    ['We live near a big river.', 'The describing word stands before its noun.'],
    ['Can you open the window?', 'A question starts with the helping verb.'],
    ['Birds build nests in trees.', 'Who, what they do, then where.'],
    ['He reads a book before bed.', 'Who, what they do, then when.'],
    ['The bus arrived ten minutes late.', 'The time stands before “late”.'],
    ['I forgot my keys at home.', 'Who, what they did, then where.'],
    ['They are waiting for the train.', 'We wait “for” something.'],
    ['This soup needs more salt.', '“More” stands before the noun.'],
    ['Her new shoes are red.', 'Whose, what kind, then the noun.'],
    ['We planted flowers in our garden.', 'What, then where.'],
    ['Where did you buy that hat?', 'After “where” comes “did”, then who.'],
    ['My friend lives next door.', '“Next door” stays together.'],
    ['The shop opens at nine.', '“At” stands before a time.'],
    ['It is raining very hard outside.', '“Very” stands before the word it makes stronger.'],
    ['He wants to learn the guitar.', '“Want to” is followed by the plain verb.'],
    ['Dogs like to chase balls.', '“Like to” is followed by the plain verb.'],
  ].map(([text, why]) => ({ tier: 1 as const, text: text!, why: why! })),
  ...[
    ['Although it was raining, we went for a walk.', '“Although” opens the part that is a surprise.'],
    ['She has never eaten such a delicious mango before.', '“Never” stands between “has” and the verb.'],
    ['If they finish early, you may go home.', '“If” opens the condition.'],
    ['The teacher asked us to write a short story.', 'Ask somebody “to” do something.'],
    ['The boy was so tired that he fell asleep.', '“So … that” links cause and result.'],
    ['I would rather walk than wait for another bus.', '“Would rather … than” compares two choices.'],
    ['My aunt taught me how to bake fresh bread.', '“How to” is followed by the plain verb.'],
    ['They had just left when our taxi arrived.', '“Just” stands between “had” and the verb.'],
    ['Nobody knew why all the lights had gone out.', 'After “why” the subject comes before the verb here.'],
    ['The film was much better than I had expected.', '“Much” makes “better” stronger.'],
    ['Always wash your hands before eating a meal.', 'After “before” the verb ends in -ing.'],
    ['She speaks French better than her older sister.', 'Compare with “better than”.'],
    ['Our museum is closed on the first Monday.', '“On” stands before a day.'],
    ['We could not hear him because of the noise.', '“Because of” is followed by a noun.'],
    ['How long does it take to reach the airport?', '“How long does it take to …” asks for a time.'],
    ['The letter was written by his old friend.', '“By” names who did it.'],
  ].map(([text, why]) => ({ tier: 2 as const, text: text!, why: why! })),
  ...[
    ['Had she told me earlier, I would have helped.', '“Had she told” means “if she had told”.'],
    ['The older my uncle gets, the more stories he tells.', '“The older …, the more …” grow together.'],
    ['Despite feeling ill, she insisted on finishing her speech.', '“Despite” and “on” are followed by an -ing word.'],
    ['Hardly had the concert begun when it started to rain.', 'After “hardly” at the start, “had” comes before the subject.'],
    ['The scientist whose work changed medicine never won a prize.', '“Whose work changed medicine” describes the scientist.'],
    ['Neither of my parents has ever learned to swim.', '“Neither of” takes “has”.'],
    ['By the time help arrived, most people had gone home.', 'What happened first takes “had”.'],
    ['It was the smell of coffee that finally woke me.', '“It was … that” puts weight on one thing.'],
    ['Unless prices fall soon, nobody will be able to buy.', '“Unless” means “if not”.'],
    ['What surprised us most was how calm he remained.', '“How calm he remained” keeps the usual order.'],
    ['She would have finished sooner if someone had helped.', '“Would have” goes with “if … had”.'],
    ['The bridge, which took years to build, opened in May.', 'The part between commas tells more about the bridge.'],
    ['Such was his courage that even strangers spoke of it.', '“Such was … that” is a strong way to say “so great”.'],
    ['No sooner had we sat down than the phone rang.', '“No sooner … than” links two quick events.'],
    ['Having lost his map, Omar followed the river home.', 'The first part tells what happened before.'],
    ['Few visitors realise that this castle was never finished.', '“That” opens what they realise.'],
    ['So quickly did the storm pass that nobody was hurt.', 'After “so quickly” at the start, “did” comes before the subject.'],
  ].map(([text, why]) => ({ tier: 3 as const, text: text!, why: why! })),
]; // prettier-ignore
export const SENTENCE_POOL: readonly { text: string }[] = SENTENCES;

function sentenceItem(rand: Rand, d: Difficulty, x: (typeof SENTENCES)[number]): PuzzleItem {
  const words = x.text.split(' ');
  const at = shuffle([...words.keys()], rand);
  const cols = 3;
  return {
    label: 'Sentence',
    view: {
      prompt: 'Tap the words in the right order.',
      boards: [
        {
          cols,
          rows: Math.ceil(words.length / cols),
          fontScale: 0.18,
          big: true,
          bg: '#E0E7FF',
          cells: at.map((i) => ({ text: words[i]!, bg: '#FFFFFF' })),
        },
      ],
    },
    kind: 'tap',
    answer: words.map((_, i) => at.indexOf(i)),
    maxMisses: byLevel(d, 3, 2, 2, 1, 1, 0),
    explain: `${x.text} ${x.why}`,
    weight: x.tier === 1 ? 1 : x.tier === 2 ? 1.2 : 1.4,
  };
}

export const CENTER_KIT_RULES = {
  'brain-algebra': puzzleRules('brain-algebra', (rand, d) => ({
    items: algebraItems(rand, d, byLevel(d, 6, 8, 8, 10, 10, 10)),
    cfg: { limitMs: byLevel(d, 0, 0, 45_000, 40_000, 40_000, 35_000) },
  })),
  'brain-sentencebuild': puzzleRules('brain-sentencebuild', (rand, d) => ({
    items: fromPool(
      rand,
      d === 'beginner' ? SENTENCES.filter((x) => x.tier === 1) : SENTENCES,
      d,
      byLevel(d, 5, 6, 6, 8, 8, 8),
    ).map((x) => sentenceItem(rand, d, x)),
    cfg: { limitMs: byLevel(d, 0, 0, 60_000, 50_000, 45_000, 35_000) },
  })),
};

const NEW = { addedAt: '2026-12-31' };
export const CENTER_KIT_CATALOGUE: AsmlRow[] = [
  ['math', 'brain-algebra', 'Algebra Challenge', '🧮', 'Find x. From one easy step to two equations at once.', ['#D97706', '#0B7A54'], ['Read the equation and find the number behind the letter.', 'Pick one of four answers. The wrong ones are the usual slips.', 'Every answer shows how it is done.', 'Expert has two equations at once, Impossible has x².'], ['equations', 'mental arithmetic'], { ...NEW, featured: true, minutes: '3-5' }], // prettier-ignore
  ['language', 'brain-sentencebuild', 'Sentence Builder', '🧱', 'The words are mixed up. Put the sentence back together.', ['#0B7A54', '#F59E0B'], ['Tap the words in the right order.', 'The capital letter starts the sentence, the full stop ends it.', 'A few slips are allowed, on Impossible none.', 'After each one you see the rule behind it.'], ['grammar', 'word order'], { ...NEW, featured: true }], // prettier-ignore
];

// ================================================================ the three with their own rules

/** What the three have in common: one puzzle, a number of tries, and a clock that only adds points. */
interface Own {
  difficulty: Difficulty;
  over: 'won' | 'lost' | null;
  score: number;
  mistakes: number;
  start: number;
  lastT: number;
}
const own = (difficulty: Difficulty): Own => ({ difficulty, over: null, score: 0, mistakes: 0, start: 0, lastT: 0 }); // prettier-ignore
const BASE = (d: Difficulty) => byLevel(d, 200, 300, 450, 650, 900, 1250);
/** Up to half as much again for being quick. */
const quick = (d: Difficulty, t: number, secs: number) =>
  Math.round(BASE(d) * 0.5 * Math.max(0, 1 - t / 1000 / secs));
function step<S extends Own>(s: S, a: unknown): [S, number] {
  if (s.over) fail('This puzzle is over');
  const n = clone(s);
  n.lastT = Math.max(n.lastT, tOf(a));
  return [n, n.lastT];
}
/** `parts`: how many things had to be worked out, so one puzzle weighs as much as a run of questions. */
const ownStats = (s: Own, parts: number) => {
  const right = s.over === 'won' ? parts : 0;
  return { right, wrong: s.mistakes, accuracy: right ? Math.round((100 * right) / (right + s.mistakes)) : 0, seconds: Math.round(s.lastT / 1000), score: s.score }; // prettier-ignore
};
const quit = (s: Own) => {
  s.over = 'lost';
  return s;
};

// ---------------------------------------------------------------- Code Breaker

/** Every colour also has its number, so nobody needs to tell colours apart. */
const PEGS = [
  '#EF4444',
  '#2563EB',
  '#16A34A',
  '#CA8A04',
  '#9333EA',
  '#0891B2',
  '#DB2777',
  '#475569',
];
export interface CodeState extends Own {
  code: number[];
  colours: number;
  tries: number;
  repeats: boolean;
  guesses: number[][];
  now: number[];
}
/** Right place, and right colour in another place. */
export function codeMarks(code: readonly number[], guess: readonly number[]): [number, number] {
  const exact = code.filter((v, i) => guess[i] === v).length;
  let both = 0;
  for (const v of new Set(code))
    both += Math.min(code.filter((x) => x === v).length, guess.filter((x) => x === v).length);
  return [exact, both - exact];
}
const codebreaker: BrainRules<CodeState> = {
  create(seed, difficulty) {
    const rand = seededRandom(seed ^ 0x2c9277b5);
    const size = byLevel(difficulty, 3, 4, 4, 4, 5, 5);
    const colours = byLevel(difficulty, 5, 5, 6, 7, 7, 8);
    const repeats = difficultyRank(difficulty) >= 3;
    const all = shuffle([...Array(colours).keys()], rand);
    return {
      ...own(difficulty),
      code: repeats
        ? Array.from({ length: size }, () => randInt(rand, 0, colours - 1))
        : all.slice(0, size),
      colours,
      tries: byLevel(difficulty, 10, 10, 9, 9, 9, 8),
      repeats,
      guesses: [],
      now: [],
    };
  },
  apply(s, a) {
    const [n, t] = step(s, a);
    if (a?.quit) return quit(n) as CodeState;
    if (a?.undo) {
      if (!n.now.length) fail('Nothing to take back');
      n.now.pop();
      return n;
    }
    if (a?.check) {
      if (n.now.length < n.code.length) fail('Fill every place first');
      n.guesses.push(n.now);
      n.now = [];
      const [exact] = codeMarks(n.code, n.guesses.at(-1)!);
      if (exact === n.code.length) {
        n.over = 'won';
        n.score =
          BASE(n.difficulty) +
          Math.round((BASE(n.difficulty) * (n.tries - n.guesses.length)) / n.tries) +
          quick(n.difficulty, t, 240);
      } else {
        n.mistakes++;
        if (n.guesses.length >= n.tries) n.over = 'lost';
      }
      return n;
    }
    const k = isInt(a?.put, 0, n.colours - 1) ? (a.put as number) : fail('Pick a colour');
    if (n.now.length >= n.code.length) fail('Check this row first');
    if (!n.repeats && n.now.includes(k)) fail('No colour comes twice on this level');
    n.now.push(k);
    return n;
  },
  status: (s) => ({
    done: !!s.over,
    won: s.over === 'won',
    score: s.score,
    summary: s.over === 'won' ? `Code found in ${s.guesses.length}` : `Not found in ${s.guesses.length}`, // prettier-ignore
  }),
  scene(s) {
    const size = s.code.length;
    const peg = (v: number | undefined): SceneCell =>
      v === undefined
        ? { bg: '#CBD5E1', round: true }
        : { text: String(v + 1), bg: PEGS[v], fg: '#FFFFFF', round: true };
    const rows = [...s.guesses, ...(s.over ? [] : [s.now])];
    const cells = rows.flatMap((g, r) => {
      const [exact, near] = r < s.guesses.length ? codeMarks(s.code, g) : [-1, 0];
      return [
        ...Array.from({ length: size }, (_, i) => peg(g[i])),
        { text: exact < 0 ? '' : `✓${exact}`, bg: '#F8FAFC', fg: SCENE.good },
        { text: exact < 0 ? '' : `↔${near}`, bg: '#F8FAFC', fg: '#B45309' },
      ];
    });
    return {
      promptLabel: `Row ${Math.min(s.tries, s.guesses.length + 1)} of ${s.tries}`,
      prompt: s.over ? 'The code was' : `Find the ${size} hidden colours.`,
      clues: s.over
        ? undefined
        : [
            '✓ right colour in the right place · ↔ right colour in another place',
            s.repeats ? 'A colour can come more than once.' : 'No colour comes twice.',
          ],
      grids: [
        ...(s.over
          ? [{ cols: size, rows: 1, cells: s.code.map(peg), bg: '#E2E8F0', label: 'The code' }]
          : []),
        { cols: size + 2, rows: rows.length, cells, gap: 5, fontScale: 0.42, bg: '#E2E8F0' },
      ],
      status: s.over ? (s.over === 'won' ? 'You found it!' : 'No rows left') : s.now.length < size ? 'Pick the next colour' : 'Check this row', // prettier-ignore
      statusTone: s.over ? (s.over === 'won' ? 'good' : 'bad') : 'info',
      buttons: s.over
        ? undefined
        : Array.from({ length: s.colours }, (_, i) => ({
            label: String(i + 1),
            color: PEGS[i],
            action: { put: i },
            disabled: s.now.length >= size || (!s.repeats && s.now.includes(i)),
          })),
      buttonLayout: 'row',
      controls: s.over
        ? undefined
        : [
            { label: 'Take back', action: { undo: true }, tone: 'plain', disabled: !s.now.length },
            { label: 'Check', action: { check: true }, tone: 'primary', disabled: s.now.length < size }, // prettier-ignore
          ],
      keys: {
        ...Object.fromEntries(Array.from({ length: s.colours }, (_, i) => [String(i + 1), { put: i }])), // prettier-ignore
        Backspace: { undo: true },
        Enter: { check: true },
      },
    };
  },
  stats: (s) => ownStats(s, s.code.length * 2),
};

// ---------------------------------------------------------------- River Crossing

interface Rider {
  emoji: string;
  name: string;
  /** Minutes to walk the bridge, only where the clock counts. */
  mins?: number;
  weight: number;
  /** Can row. */
  row: boolean;
  /** Its group, where one group must not be more than the other. */
  team?: 0 | 1;
}
export interface RiverPuzzle {
  title: string;
  rules: string[];
  riders: Rider[];
  /** How many fit, and how heavy together. */
  seats: number;
  load: number;
  /** Pairs [who eats, who is eaten] that must not be left without a rower. */
  eats: [number, number][];
  /** The fewest crossings (or minutes) there are. */
  best: number;
  /** What is allowed on this level. */
  limit: number;
}
export interface RiverState extends Own {
  p: RiverPuzzle;
  /** Bit i set: rider i is on the far bank. */
  over_: number;
  /** The boat is at the far bank. */
  far: boolean;
  boat: number[];
  used: number;
  slips: number;
  said: string | null;
}
const bits = (n: number, count: number) => [...Array(count).keys()].filter((i) => n & (1 << i));

const many = (w: string) => (w === 'sheep' ? w : w === 'fox' ? 'foxes' : w === 'wolf' ? 'wolves' : `${w}s`); // prettier-ignore

/** What goes wrong on a bank without the boat (or null). */
function trouble(p: Omit<RiverPuzzle, 'best' | 'limit'>, who: number[]): string | null {
  if (p.eats.length && !who.some((i) => p.riders[i]!.row))
    for (const [a, b] of p.eats)
      if (who.includes(a) && who.includes(b))
        return `The ${p.riders[a]!.name} would get the ${p.riders[b]!.name}.`;
  const [hunters, others] = [1, 0].map((t) => who.filter((i) => p.riders[i]!.team === t).length);
  if (others && hunters! > others) {
    const [a, b] = [0, 1].map((t) => many(p.riders.find((x) => x.team === t)!.name));
    return `There would be more ${b} than ${a} on one bank.`;
  }
  return null;
}
const fits = (p: Omit<RiverPuzzle, 'best' | 'limit'>, crew: number[]) =>
  crew.length <= p.seats && crew.reduce((a, i) => a + p.riders[i]!.weight, 0) <= p.load && crew.some((i) => p.riders[i]!.row); // prettier-ignore
const costOf = (p: Pick<RiverPuzzle, 'riders'>, crew: number[]) =>
  Math.max(...crew.map((i) => p.riders[i]!.mins ?? 1));

/** The cheapest way across by trying every one (at most 2^10 banks), or null. */
export function riverPath(p: Omit<RiverPuzzle, 'best' | 'limit'>): { cost: number; crews: number[][] } | null {
  const n = p.riders.length;
  const all = (1 << n) - 1;
  const seen = new Map<number, { cost: number; from: number; crew: number[] }>([[0, { cost: 0, from: -1, crew: [] }]]);
  const open = new Set([0]);
  while (open.size) {
    let key = -1;
    for (const k of open) if (key < 0 || seen.get(k)!.cost < seen.get(key)!.cost) key = k;
    open.delete(key);
    const [bank, far] = [key >> 1, (key & 1) === 1];
    const here = seen.get(key)!;
    if (bank === all) {
      const crews: number[][] = [];
      for (let k = key; k !== 0; k = seen.get(k)!.from) crews.unshift(seen.get(k)!.crew);
      return { cost: here.cost, crews };
    }
    const side = bits(far ? bank : all & ~bank, n);
    for (let m = 1; m < 1 << side.length; m++) {
      const crew = side.filter((_, i) => m & (1 << i));
      if (!fits(p, crew)) continue;
      const moved = crew.reduce((a, i) => a | (1 << i), 0);
      const next = bank ^ moved;
      const left = side.filter((i) => !crew.includes(i));
      if (trouble(p, left) || trouble(p, bits(far ? all & ~next : next, n))) continue;
      const k = (next << 1) | (far ? 0 : 1);
      const cost = here.cost + costOf(p, crew);
      if ((seen.get(k)?.cost ?? Infinity) <= cost) continue;
      seen.set(k, { cost, from: key, crew });
      open.add(k);
    }
  }
  return null;
} // prettier-ignore

const CHAINS: [string, string, [string, string, string], [string, string]][] = [
  ['A farmer’s day', '👩‍🌾 farmer', ['🐺 wolf', '🐐 goat', '🥬 cabbage'], ['wolf eats the goat', 'goat eats the cabbage']],
  ['The baker’s trip', '👨‍🍳 baker', ['🐈 cat', '🐁 mouse', '🧀 cheese'], ['cat hunts the mouse', 'mouse eats the cheese']],
  ['The gardener’s trip', '🧑‍🌾 gardener', ['🦊 fox', '🐔 hen', '🌽 corn'], ['fox hunts the hen', 'hen eats the corn']],
]; // prettier-ignore
const named = (t: string) => ({ emoji: t.split(' ')[0]!, name: t.split(' ')[1]! });

type Bare = Omit<RiverPuzzle, 'best' | 'limit'>;
function chain(rand: Rand): Bare {
  const [title, boss, three, eats] = pickOne(rand, CHAINS);
  return {
    title,
    riders: [
      { ...named(boss), weight: 1, row: true },
      ...three.map((t) => ({ ...named(t), weight: 1, row: false })),
    ],
    seats: 2,
    load: 9,
    eats: [[1, 2], [2, 3]],
    rules: [
      `Only the ${named(boss).name} can row, with one more in the boat.`,
      `Left alone, the ${eats[0]} and the ${eats[1]}.`,
    ],
  }; // prettier-ignore
}
function groups(rand: Rand, size: number, seats: number): Bare {
  const [a, b] = pickOne(rand, [['🐔 hen', '🦊 fox'], ['🐑 sheep', '🐺 wolf'], ['🐰 rabbit', '🐍 snake']] as const); // prettier-ignore
  const side = (t: string, team: 0 | 1) => Array.from({ length: size }, () => ({ ...named(t), weight: 1, row: true, team })); // prettier-ignore
  const [x, y] = [named(a).name, named(b).name];
  return {
    title: `${size} ${many(x)} and ${size} ${many(y)}`,
    riders: [...side(a, 0), ...side(b, 1)],
    seats,
    load: 9,
    eats: [],
    rules: [
      `Everyone can row. The boat holds ${seats}.`,
      `Where there are any ${many(x)}, there may never be more ${many(y)} than ${many(x)}. That counts on both banks.`,
    ],
  };
}
function family(adults: number): Bare {
  return {
    title: 'The family and the small boat',
    riders: [
      ...['👩 mother', '👨 father', '🧓 grandfather'].slice(0, adults).map((t) => ({ ...named(t), weight: 2, row: true })), // prettier-ignore
      { ...named('👧 girl'), weight: 1, row: true },
      { ...named('👦 boy'), weight: 1, row: true },
    ],
    seats: 2,
    load: 2,
    eats: [],
    rules: ['Everyone can row.', 'The boat holds one grown-up, or the two children.'],
  };
}
function torch(rand: Rand, count: number): Bare {
  const mins = pickOne(rand, count === 4 ? [[1, 2, 5, 10], [1, 2, 7, 8], [2, 3, 6, 9], [1, 3, 6, 8]] : [[1, 3, 6, 8, 12], [1, 2, 5, 10, 11], [2, 3, 5, 9, 10], [1, 2, 4, 7, 10]]); // prettier-ignore
  const who = shuffle(['🧕 Sana', '👨 Ravi', '👩 Mina', '🧔 Omar', '👵 Leela', '👦 Kabir'], rand);
  return {
    title: 'One torch, one bridge',
    riders: mins.map((m, i) => ({ ...named(who[i]!), mins: m, weight: 1, row: true })),
    seats: 2,
    load: 9,
    eats: [],
    rules: [
      'It is dark: every crossing needs the only torch, and the bridge holds two.',
      'Two walk as fast as the slower one. The number is the minutes each needs.',
    ],
  };
}
export function riverPuzzle(rand: Rand, d: Difficulty): RiverPuzzle {
  const make = pickOne<() => Bare>(
    rand,
    byLevel(
      d,
      [() => family(1), () => groups(rand, 2, 2)],
      [() => chain(rand), () => groups(rand, 2, 2)],
      [() => chain(rand), () => family(2)],
      [() => torch(rand, 4), () => groups(rand, 3, 2)],
      [() => torch(rand, 5), () => groups(rand, 3, 2), () => family(3)],
      [() => torch(rand, 5), () => groups(rand, 5, 3), () => groups(rand, 3, 2)],
    ),
  );
  const p = make();
  const best = riverPath(p)!.cost;
  const timed = p.riders[0]!.mins !== undefined;
  // Room for detours: crossings come back in pairs, minutes one by one.
  const spare = timed ? byLevel(d, 9, 8, 6, 4, 2, 0) : byLevel(d, 8, 6, 6, 4, 2, 0);
  return { ...p, best, limit: best + spare };
}
const isTimed = (p: RiverPuzzle) => p.riders[0]!.mins !== undefined;

const river: BrainRules<RiverState> = {
  create(seed, difficulty) {
    return {
      ...own(difficulty),
      p: riverPuzzle(seededRandom(seed ^ 0x71b34e2d), difficulty),
      over_: 0,
      far: false,
      boat: [],
      used: 0,
      slips: byLevel(difficulty, 5, 4, 3, 3, 2, 1),
      said: null,
    };
  },
  apply(s, a) {
    const [n, t] = step(s, a);
    if (a?.quit) return quit(n) as RiverState;
    const { p } = n;
    const count = p.riders.length;
    n.said = null;
    if (a?.go) {
      if (!n.boat.length) fail('Pick who goes first');
      if (!n.boat.some((i) => p.riders[i]!.row)) fail('Somebody has to row');
      const moved = n.boat.reduce((x, i) => x | (1 << i), 0);
      const next = n.over_ ^ moved;
      const all = (1 << count) - 1;
      // Both banks as they are once the boat has landed.
      const bad = trouble(p, bits(n.far ? next : all & ~next, count)) ?? trouble(p, bits(n.far ? all & ~next : next, count)); // prettier-ignore
      n.used += costOf(p, n.boat);
      if (bad) {
        // Nobody is hurt: they turn back, and it costs a slip and the way.
        n.said = bad;
        n.mistakes++;
        n.boat = [];
        if (n.mistakes >= n.slips) n.over = 'lost';
      } else {
        n.over_ = next;
        n.far = !n.far;
        n.boat = [];
        if (next === all) {
          n.over = 'won';
          const room = Math.max(1, p.limit - p.best);
          n.score = BASE(n.difficulty) + Math.round((BASE(n.difficulty) * 0.6 * Math.max(0, p.limit - n.used)) / room) + quick(n.difficulty, t, 300) - Math.round(BASE(n.difficulty) * 0.1 * n.mistakes); // prettier-ignore
          if (p.limit === p.best) n.score += Math.round(BASE(n.difficulty) * 0.6);
        }
      }
      if (!n.over && n.used >= p.limit) n.over = 'lost';
      return n;
    }
    const i = isInt(a?.pick, 0, count - 1) ? (a.pick as number) : fail('Pick somebody');
    if (n.boat.includes(i)) n.boat = n.boat.filter((x) => x !== i);
    else {
      if (!!(n.over_ & (1 << i)) !== n.far) fail('The boat is on the other side');
      const crew = [...n.boat, i];
      if (crew.length > p.seats || crew.reduce((x, k) => x + p.riders[k]!.weight, 0) > p.load)
        fail('That is too much for one crossing');
      n.boat = crew;
    }
    return n;
  },
  status: (s) => ({
    done: !!s.over,
    won: s.over === 'won',
    score: s.score,
    summary: `${s.used} ${isTimed(s.p) ? 'minutes' : 'crossings'}, the best is ${s.p.best}`,
  }),
  scene(s) {
    const { p } = s;
    const n = p.riders.length;
    const unit = isTimed(p) ? 'Minutes' : 'Crossings';
    const cols = n > 6 ? 5 : n > 4 ? n : 4;
    const here = (i: number) => !!(s.over_ & (1 << i));
    const bank = (far: boolean): SceneCell[] =>
      Array.from({ length: cols * Math.ceil(n / cols) }, (_, i) => {
        const x = p.riders[i];
        if (!x || here(i) !== far || s.boat.includes(i)) return { bg: far ? '#86EFAC' : '#BBF7D0' };
        return {
          text: x.emoji,
          corner: x.mins ? String(x.mins) : undefined,
          bg: '#FFFFFF',
          ...(far === s.far && !s.over ? { action: { pick: i } } : {}),
        };
      });
    const boat: SceneCell[] = Array.from({ length: p.seats }, (_, k) => {
      const i = s.boat[k];
      return i === undefined
        ? { bg: '#B45309' }
        : { text: p.riders[i]!.emoji, corner: p.riders[i]!.mins ? String(p.riders[i]!.mins) : undefined, bg: '#FDE68A', action: { pick: i } }; // prettier-ignore
    });
    const rows = Math.ceil(n / cols);
    const word = isTimed(p) ? 'Torch' : 'Boat';
    return {
      promptLabel: p.title,
      prompt: s.over ? undefined : 'Bring everyone to the far bank.',
      clues: p.rules,
      stats: [
        { label: unit, value: `${s.used} / ${p.limit}`, color: p.limit - s.used <= 2 ? SCENE.bad : undefined }, // prettier-ignore
        { label: 'Slips left', value: String(Math.max(0, s.slips - s.mistakes)) },
      ],
      grids: [
        {
          cols,
          rows,
          cells: bank(true),
          bg: '#15803D',
          fontScale: 0.6,
          label: 'Far bank',
        },
        { cols: p.seats, rows: 1, cells: boat, bg: '#0EA5E9', fontScale: 0.6, label: `${word} · at the ${s.far ? 'far' : 'near'} bank` }, // prettier-ignore
        {
          cols,
          rows,
          cells: bank(false),
          bg: '#15803D',
          fontScale: 0.6,
          label: 'Near bank',
        },
      ],
      status:
        s.over === 'won'
          ? 'Everyone is across!'
          : s.over
            ? `Not this time. ${p.best} is enough.`
            : (s.said ?? (s.boat.length ? 'Ready to cross' : `Tap who goes from the ${s.far ? 'far' : 'near'} bank`)), // prettier-ignore
      statusTone: s.over === 'won' ? 'good' : s.over || s.said ? 'bad' : 'info',
      controls: s.over
        ? undefined
        : [{ label: s.far ? 'Go back ↓' : 'Go across ↑', action: { go: true }, tone: 'primary', disabled: !s.boat.length }], // prettier-ignore
      keys: {
        ...Object.fromEntries(p.riders.slice(0, 9).map((_, i) => [String(i + 1), { pick: i }])),
        Enter: { go: true },
      },
    };
  },
  stats: (s) => ownStats(s, isTimed(s.p) ? 2 * s.p.riders.length - 3 : s.p.best),
};

// ---------------------------------------------------------------- Logic Grid

const TOPICS = [
  { name: 'Pet', yes: (o: string) => `has the ${o}`, no: (o: string) => `does not have the ${o}`, of: ['🐱 cat', '🐶 dog', '🐦 bird', '🐟 fish', '🐰 rabbit'] },
  { name: 'Drink', yes: (o: string) => `drinks ${o}`, no: (o: string) => `does not drink ${o}`, of: ['🍵 tea', '☕ coffee', '🥛 milk', '🧃 juice', '💧 water'] },
  { name: 'Hobby', yes: (o: string) => `likes ${o}`, no: (o: string) => `does not like ${o}`, of: ['♟️ chess', '🎨 painting', '🎵 music', '🏊 swimming', '📷 photography'] },
  { name: 'Fruit', yes: (o: string) => `brought the ${o}`, no: (o: string) => `did not bring the ${o}`, of: ['🍎 apple', '🍌 banana', '🥭 mango', '🍇 grapes', '🍊 orange'] },
] as const; // prettier-ignore
const PEOPLE_NAMES = [
  'Asha',
  'Bilal',
  'Clara',
  'Dev',
  'Emma',
  'Farid',
  'Grace',
  'Hiro',
  'Isha',
  'Jonas',
];

type Clue =
  | { k: 'has'; p: number; t: number; o: number }
  | { k: 'not'; p: number; t: number; o: number }
  | { k: 'either'; p: number; t: number; o: number; q: number }
  | { k: 'with'; t: number; o: number; u: number; v: number }
  | { k: 'without'; t: number; o: number; u: number; v: number };
/** world[t][p] = what person p has in topic t. */
type World = number[][];
const holds = (w: World, c: Clue): boolean => {
  if (c.k === 'has') return w[c.t]![c.p] === c.o;
  if (c.k === 'not') return w[c.t]![c.p] !== c.o;
  if (c.k === 'either') return w[c.t]![c.p] === c.o || w[c.t]![c.p] === c.q;
  return (w[c.u]![w[c.t]!.indexOf(c.o)] === c.v) === (c.k === 'with');
};
function orders(n: number): number[][] {
  if (n === 1) return [[0]];
  return orders(n - 1).flatMap((o) =>
    Array.from({ length: n }, (_, i) => [...o.slice(0, i), n - 1, ...o.slice(i)]),
  );
}
export interface GridState extends Own {
  names: string[];
  topics: { name: string; of: string[] }[];
  answer: World;
  clues: string[];
  /** marks[t][p * size + o]: 0 empty, 1 no, 2 yes. */
  marks: number[][];
  tries: number;
  said: string | null;
}
export function gridPuzzle(rand: Rand, d: Difficulty) {
  const size = byLevel(d, 3, 3, 4, 4, 5, 4);
  const count = byLevel(d, 1, 2, 2, 2, 2, 3);
  const names = shuffle(PEOPLE_NAMES, rand).slice(0, size).sort();
  const topics = shuffle(TOPICS, rand).slice(0, count).map((x) => ({ ...x, of: shuffle(x.of, rand).slice(0, size) })); // prettier-ignore
  const one = orders(size);
  const worlds = Array.from({ length: count - 1 }).reduce<World[]>(
    (all) => all.flatMap((w) => one.map((o) => [...w, o])),
    one.map((o) => [o]),
  );
  const answer = pickOne(rand, worlds);
  const direct: Clue[] = [];
  const sly: Clue[] = [];
  for (let t = 0; t < count; t++)
    for (let p = 0; p < size; p++)
      for (let o = 0; o < size; o++) {
        const mine = answer[t]![p] === o;
        if (mine) direct.push({ k: 'has', p, t, o });
        else {
          sly.push({ k: 'not', p, t, o });
          sly.push({ k: 'either', p, t, o: Math.min(o, answer[t]![p]!), q: Math.max(o, answer[t]![p]!) }); // prettier-ignore
        }
        for (let u = t + 1; u < count; u++)
          for (let v = 0; v < size; v++) {
            const together = answer[u]![answer[t]!.indexOf(o)] === v;
            // Each pair once, not once for every person.
            if (p === 0) sly.push({ k: together ? 'with' : 'without', t, o, u, v });
          }
      }
  const easy = byLevel(d, 1, 2, 1, 0, 0, 0);
  let left = worlds;
  let used: Clue[] = [];
  for (const c of [...shuffle(direct, rand).slice(0, easy), ...shuffle(sly, rand)]) {
    if (left.length === 1) break;
    const next = left.filter((w) => holds(w, c));
    if (next.length === left.length) continue;
    left = next;
    used.push(c);
  }
  // No clue that the others already say.
  for (const c of [...used].reverse()) {
    const rest = used.filter((x) => x !== c);
    if (worlds.filter((w) => rest.every((x) => holds(w, x))).length === 1) used = rest;
  }
  const word = (t: number, o: number) => topics[t]!.of[o]!.replace(/^\S+ /, '');
  const say = (c: Clue) => {
    if (c.k === 'has') return `${names[c.p]} ${topics[c.t]!.yes(word(c.t, c.o))}.`;
    if (c.k === 'not') return `${names[c.p]} ${topics[c.t]!.no(word(c.t, c.o))}.`;
    if (c.k === 'either')
      return `${names[c.p]} ${topics[c.t]!.yes(word(c.t, c.o))} or ${topics[c.t]!.name === 'Pet' || topics[c.t]!.name === 'Fruit' ? 'the ' : ''}${word(c.t, c.q)}.`; // prettier-ignore
    return `Whoever ${topics[c.t]!.yes(word(c.t, c.o))} ${topics[c.u]![c.k === 'with' ? 'yes' : 'no'](word(c.u, c.v))}.`; // prettier-ignore
  };
  return {
    names,
    topics: topics.map((x) => ({ name: x.name, of: [...x.of] })),
    answer,
    clues: shuffle(used, rand).map(say),
    /** How many answers fit all clues: always one (checked in the tests). */
    fits: worlds.filter((w) => used.every((x) => holds(w, x))).length,
  };
}
const logicgrid: BrainRules<GridState> = {
  create(seed, difficulty) {
    const { fits: _, ...p } = gridPuzzle(seededRandom(seed ^ 0x1f83d9ab), difficulty);
    return {
      ...own(difficulty),
      ...p,
      marks: p.topics.map(() => Array<number>(p.names.length ** 2).fill(0)),
      tries: byLevel(difficulty, 4, 3, 3, 2, 2, 1),
      said: null,
    };
  },
  apply(s, a) {
    const [n, t] = step(s, a);
    if (a?.quit) return quit(n) as GridState;
    const size = n.names.length;
    n.said = null;
    if (a?.clear) {
      n.marks = n.marks.map((m) => m.map(() => 0));
      return n;
    }
    if (a?.check) {
      for (const m of n.marks)
        for (let p = 0; p < size; p++)
          if (!m.slice(p * size, (p + 1) * size).includes(2)) fail('Give everybody a ✓ first');
      const right = n.marks.every((m, k) => n.answer[k]!.every((o, p) => m[p * size + o] === 2));
      if (right) {
        n.over = 'won';
        n.score = BASE(n.difficulty) + Math.round((BASE(n.difficulty) * 0.6 * (n.tries - n.mistakes)) / n.tries) + quick(n.difficulty, t, 360); // prettier-ignore
      } else {
        n.mistakes++;
        n.said = 'Something does not fit yet. Read the clues again.';
        if (n.mistakes >= n.tries) n.over = 'lost';
      }
      return n;
    }
    const m = n.marks[isInt(a?.topic, 0, n.marks.length - 1) ? (a.topic as number) : fail('Pick a square')]!; // prettier-ignore
    const i = isInt(a?.cell, 0, size * size - 1) ? (a.cell as number) : fail('Pick a square');
    m[i] = (m[i]! + 1) % 3;
    if (m[i] === 2) {
      // One each: the rest of the row and the column can't be.
      const [p, o] = [Math.floor(i / size), i % size];
      for (let k = 0; k < size; k++)
        for (const j of [p * size + k, k * size + o]) if (j !== i) m[j] = 1;
    }
    return n;
  },
  status: (s) => ({
    done: !!s.over,
    won: s.over === 'won',
    score: s.score,
    summary: s.over === 'won' ? `Solved${s.mistakes ? ` with ${s.mistakes} wrong` : ' first time'}` : 'Not solved', // prettier-ignore
  }),
  scene(s) {
    const size = s.names.length;
    return {
      promptLabel: 'Logic Grid',
      prompt: s.over ? undefined : 'Who goes with what?',
      clues: s.clues.map((c, i) => `${i + 1}. ${c}`),
      grids: s.topics.map((x, t) => ({
        label: x.name,
        cols: size + 1,
        rows: size + 1,
        gap: 3,
        fontScale: 0.34,
        bg: '#CBD5E1',
        cells: [
          { bg: '#CBD5E1' },
          ...x.of.map((o) => ({ text: o.split(' ')[0]!, bg: '#F8FAFC' })),
          ...s.names.flatMap((name, p) => [
            { text: name, bg: '#F8FAFC', fg: SCENE.ink },
            ...x.of.map((_, o): SceneCell => {
              const v = s.marks[t]![p * size + o]!;
              const truth = s.over && s.answer[t]![p] === o;
              return {
                text: s.over ? (truth ? '✓' : '') : ['', '✗', '✓'][v],
                bg: truth || (!s.over && v === 2) ? '#BBF7D0' : '#FFFFFF',
                fg: v === 1 && !s.over ? '#DC2626' : '#15803D',
                ...(s.over ? {} : { action: { topic: t, cell: p * size + o } }),
              };
            }),
          ]),
        ],
      })),
      stats: [{ label: 'Checks left', value: String(Math.max(0, s.tries - s.mistakes)) }],
      status: s.over ? (s.over === 'won' ? 'Solved!' : 'This is the answer') : (s.said ?? 'Tap a square: once for ✗, twice for ✓'), // prettier-ignore
      statusTone: s.over === 'won' ? 'good' : s.over || s.said ? 'bad' : 'info',
      controls: s.over
        ? undefined
        : [
            { label: 'Clear', action: { clear: true }, tone: 'plain' },
            { label: 'Check', action: { check: true }, tone: 'primary' },
          ],
      keys: { Enter: { check: true } },
    } satisfies Scene;
  },
  stats: (s) => ownStats(s, s.names.length * s.topics.length),
};

export const CENTER_BRAIN_RULES: Record<string, BrainRules> = {
  'brain-codebreaker': codebreaker,
  'brain-river': river,
  'brain-logicgrid': logicgrid,
};

const card = (
  arena: BrainGame['arena'],
  id: string,
  title: string,
  emoji: string,
  blurb: string,
  colors: [string, string],
  howTo: string[],
  skills: string[],
): BrainGame => ({
  id,
  title,
  emoji,
  blurb,
  category: 'brain',
  modes: ['solo'],
  players: { min: 1, max: 1 },
  minutes: '2-5',
  difficulty: true,
  colors,
  howTo,
  tags: [arena, ...skills],
  solo: id,
  resumable: true,
  genres: ['brain', 'puzzle'],
  arena,
  skills,
  featured: true,
  ...NEW,
});
export const CENTER_BRAIN_GAMES: BrainGame[] = [
  card('logic', 'brain-codebreaker', 'Code Breaker', '🔐', 'A hidden row of colours. Every guess tells you a little more.', ['#1E293B', '#DB2777'], ['Pick a colour for every place, then press Check.', '✓ counts colours in the right place, ↔ colours that belong somewhere else.', 'Use what each row tells you and find the code before the rows run out.', 'From Hard on a colour can come more than once.'], ['deduction', 'planning']),
  card('iq', 'brain-river', 'River Crossing', '🛶', 'Everyone has to get across, but not everyone can be left together.', ['#0369A1', '#16A34A'], ['Tap who goes into the boat, then press Go across.', 'Read the rules: some must not be left together, and the boat is small.', 'Somebody always has to bring the boat back.', 'Stay within the crossings (or minutes) you are given.'], ['planning', 'problem solving']),
  card('logic', 'brain-logicgrid', 'Logic Grid', '🗂️', 'A few clues, one answer. Who has the cat, and who drinks tea?', ['#1D4737', '#12A37A'], ['Read the clues above the grid.', 'Tap a square once for ✗ and twice for ✓. A ✓ crosses out its row and column.', 'When everybody has a ✓, press Check.', 'There is always exactly one answer, and no need to guess.'], ['deduction', 'reasoning']),
]; // prettier-ignore
