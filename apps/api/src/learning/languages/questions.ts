import {
  luPlain,
  luTidy,
  luTiles,
  type LuAsk,
  type LuAsked,
  type LuHear,
  type LuStep,
} from '@sampledge/contracts';
import { tell, type Book, type Course, type Lesson, type Live } from './book.js';
import type { LuKey, LuQuestion } from './docs.js';

/**
 * Questions made from the words and sentences themselves (docs/language-universe.md → A lesson), so
 * every lesson has its exercises without anybody writing them. Pure; the answers stay on the server.
 */
export type Dice = () => number;
export function shuffle<T>(list: readonly T[], dice: Dice): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(dice() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
type Item = Live<'word' | 'sentence'>;
type Pick = Extract<LuStep, { k: 'pick' }>;

export class Maker {
  private n = 0;
  readonly keys: Record<string, LuKey> = {};
  constructor(
    private readonly book: Book,
    private readonly lang: string,
    private readonly base: string,
    private readonly dice: Dice,
    /** What wrong answers are taken from. */
    private readonly pool: Item[],
  ) {}

  private add(step: LuQuestion['step'], key: LuKey) {
    this.keys[step.q] = key;
    return step;
  }
  private why = (e: Item) => `${e.data.text} = ${this.book.mean(e, this.base)}`;

  /** Two or three wrong answers of the same kind, never one that would be right too. */
  private others(e: Item, show: (x: Item) => string, most: number): string[] {
    const word = e.kind === 'word' ? (e as Live<'word'>).data : null;
    const mine = new Set([luPlain(e.data.text), luPlain(this.book.mean(e, this.base))]);
    const seen = new Set([luTidy(show(e))]);
    const out: string[] = [];
    const like = (x: Item) => (word && (x as Live<'word'>).data.type === word.type ? 0 : 1);
    for (const x of shuffle(this.pool, this.dice).sort((a, b) => like(a) - like(b))) {
      if (x.kind !== e.kind || x.id === e.id) continue;
      if (mine.has(luPlain(x.data.text)) || mine.has(luPlain(this.book.mean(x, this.base))))
        continue;
      const t = show(x);
      if (!t || seen.has(luTidy(t))) continue;
      seen.add(luTidy(t));
      out.push(t);
      if (out.length === most) break;
    }
    return out;
  }
  pick(e: Item, ask: Exclude<LuAsk, 'own'>, test = false): Pick | null {
    const text = (x: Item) => x.data.text;
    const mean = (x: Item) => this.book.mean(x, this.base);
    const show = ask === 'mean' || ask === 'heard-mean' ? mean : text;
    const wrong = this.others(e, show, e.kind === 'word' ? 3 : 2);
    if (!wrong.length) return null;
    const opts = shuffle([show(e), ...wrong], this.dice);
    const heard = ask === 'hear' || ask === 'heard-mean';
    return this.add(
      { k: 'pick', q: this.n++, ask, text: ask === 'say' ? mean(e) : text(e), ...(ask === 'hear' ? { mean: mean(e) } : {}), hear: ask === 'say' ? null : this.book.hear(e.id), opts, test },
      { is: 'pick', right: opts.indexOf(show(e)), answer: show(e), why: this.why(e), heard, tries: 0 },
    ) as Pick; // prettier-ignore
  }
  /** Written by a person: its answers keep their order, because some name each other. */
  own(a: LuAsked, test = false, hear: LuHear | null = null): Pick {
    const opts = a.opts.map((o) => (typeof o === 'string' ? o : tell(o, this.base)));
    return this.add(
      { k: 'pick', q: this.n++, ask: 'own', text: tell(a.q, this.base), hear, opts, test },
      { is: 'pick', right: a.right, answer: opts[a.right]!, why: tell(a.why, this.base), heard: false, tries: 0 },
    ) as Pick; // prettier-ignore
  }
  order(e: Live<'sentence'>, test = false): LuStep | null {
    const right = luTiles(e.data.text);
    if (right.length < 3 || right.length > 9) return null;
    let tiles = shuffle(right, this.dice);
    if (tiles.join(' ') === right.join(' ')) tiles = [...right.slice(1), right[0]!];
    return this.add(
      { k: 'order', q: this.n++, text: this.book.mean(e, this.base), tiles, test },
      { is: 'text', accept: [e.data.text, ...e.data.also], answer: e.data.text, why: this.why(e), tries: 0 },
    ); // prettier-ignore
  }
  write(e: Item, test = false): LuStep {
    return this.add(
      { k: 'write', q: this.n++, text: this.book.mean(e, this.base), test },
      { is: 'text', accept: [e.data.text, ...e.data.also], answer: e.data.text, why: this.why(e), tries: 0 },
    ); // prettier-ignore
  }
}

const some = (list: (LuStep | null)[]) => list.filter((s): s is LuStep => !!s);
const words = (book: Book, lang: string, l: Lesson) =>
  l.data.words.map((k) => book.get(lang, 'word', k)!);
const sentences = (book: Book, lang: string, l: Lesson) =>
  l.data.sentences.map((k) => book.get(lang, 'sentence', k)!);
export const itemsOf = (book: Book, lang: string, lessons: Lesson[]): Item[] =>
  lessons.flatMap((l): Item[] => [...words(book, lang, l), ...sentences(book, lang, l)]);
/** Easy to type: short, and one of the two when a sentence has two parts. */
const writable = (list: Item[]) =>
  [...list]
    .filter((e) => e.data.text.length >= 2)
    .sort((a, b) => Math.abs(a.data.text.length - 12) - Math.abs(b.data.text.length - 12));

/** Words in small groups with a question after each, sentences, grammar, reading, speaking, a test. */
export function lessonSteps(book: Book, course: Course, at: number, base: string, dice: Dice) {
  const { lang } = course;
  const lesson = course.lessons[at]!;
  // Wrong answers from this lesson first; a first lesson borrows from the next ones.
  const near = course.lessons.slice(Math.max(0, at - 4), at + 1);
  const pool = itemsOf(book, lang, near.length > 2 ? near : course.lessons.slice(0, at + 3));
  const m = new Maker(book, lang, base, dice, pool);
  const w = words(book, lang, lesson);
  const s = sentences(book, lang, lesson);
  const steps: LuStep[] = [{ k: 'intro' }];
  for (let i = 0; i < w.length; i += 4) {
    const group = w.slice(i, i + 4);
    steps.push(...group.map((e): LuStep => ({ k: 'word', word: book.word(e, base) })));
    const two = shuffle(group, dice);
    steps.push(...some([m.pick(two[0]!, 'hear'), two[1] ? m.pick(two[1], 'mean') : null]));
  }
  for (let i = 0; i < s.length; i += 5)
    steps.push({ k: 'sentences', list: s.slice(i, i + 5).map((e) => book.sentence(e, base)) });
  const mixed = shuffle(s, dice);
  steps.push(...some([m.pick(mixed[0]!, 'heard-mean')]));
  const built = mixed.flatMap((e) => some([m.order(e)]).slice(0, 1));
  for (const o of built.slice(2)) if ('q' in o) delete m.keys[o.q];
  steps.push(...built.slice(0, 2));
  const { grammar, talk, reading } = lesson.data;
  if (grammar) {
    const g = book.get(lang, 'grammar', grammar)!;
    steps.push({ k: 'grammar', grammar: book.grammar(g, base) });
    steps.push(...g.data.quiz.slice(0, 2).map((q) => m.own(q)));
  }
  if (reading) {
    const r = book.get(lang, 'reading', reading)!;
    steps.push({ k: 'reading', reading: book.reading(r, base) });
    steps.push(...r.data.quiz.slice(0, 3).map((q) => m.own(q)));
  }
  if (talk) steps.push({ k: 'talk', talk: book.talk(book.get(lang, 'talk', talk)!, base) });
  const easy = writable([...s, ...w]);
  steps.push(...easy.slice(0, 1).map((e) => m.write(e)));
  const aloud = [...s].sort((a, b) => b.data.text.length - a.data.text.length)[Math.floor(s.length / 2)]; // prettier-ignore
  if (aloud) steps.push({ k: 'speak', sentence: book.sentence(aloud, base) });
  const last = shuffle(w, dice);
  steps.push(
    ...some([
      m.pick(last[0]!, 'say', true),
      m.pick(mixed[1] ?? mixed[0]!, 'say', true),
      last[1] ? m.pick(last[1], 'heard-mean', true) : null,
      last[2] ? m.pick(last[2], 'mean', true) : null,
      m.pick(mixed.at(-1)!, 'mean', true),
    ]),
  );
  return { steps, keys: m.keys, words: w.map((e) => e.id) };
}

/** `n` different questions over what these lessons taught. */
export function mixSteps(book: Book, course: Course, lessons: Lesson[], base: string, n: number, how: 'test' | 'listen' | 'daily', dice: Dice) {
  const pool = itemsOf(book, course.lang, lessons);
  const wide = pool.length > 12 ? pool : itemsOf(book, course.lang, course.lessons.slice(0, 4));
  const m = new Maker(book, course.lang, base, dice, wide);
  const steps: LuStep[] = [];
  const s = shuffle(pool.filter((e) => e.kind === 'sentence'), dice);
  const w = shuffle(pool.filter((e) => e.kind === 'word'), dice);
  const test = how !== 'listen';
  for (let i = 0; i < pool.length * 2 && steps.length < n; i++) {
    const long = i % 2 === 1;
    const e = (long ? s : w)[i >> 1];
    if (!e) continue;
    const turn = (i >> 1) % 4;
    const step =
      how === 'listen' ? m.pick(e, i % 3 ? 'heard-mean' : 'hear')
      : long && turn === 0 ? m.order(e as Live<'sentence'>, true)
      : long && turn === 2 && e.data.text.length < 28 ? m.write(e, true)
      : m.pick(e, turn === 1 ? 'heard-mean' : turn === 3 ? 'mean' : 'say', test);
    if (step) steps.push(step);
  }
  return { steps, keys: m.keys };
} // prettier-ignore

/** Questions unit by unit, for finding somebody's level. */
export function ladder(book: Book, course: Course, base: string, each: number, dice: Dice) {
  const m = new Maker(book, course.lang, base, dice, itemsOf(book, course.lang, course.lessons));
  const pool = course.units.map((u) => {
    const all = shuffle(itemsOf(book, course.lang, u.lessons), dice);
    const half = [...all.filter((e) => e.kind === 'sentence'), ...all.filter((e) => e.kind === 'word')]; // prettier-ignore
    return half.slice(0, each * 2).flatMap((e, i): LuQuestion[] => {
      const step = m.pick(e, i % 2 ? 'say' : 'mean', true);
      return step ? [{ step, key: m.keys[step.q]! }] : [];
    });
  });
  return pool.map((p) => p.slice(0, each));
}
