import { learnPageAt, learnPages } from './learning-books.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_POLICY,
  LEARN_HOME,
  LEARN_PALETTES,
  LearnPolicySchema,
  learnBannerShown,
  learnCategories,
  learnHome,
} from './learning-design.js';
import { LEARN_FACT_KINDS, type LearnFact } from './learning-facts.js';
import {
  LEARN_KINDS,
  LEARN_SHELVES,
  learnYear,
  type LearnShelf,
  type LearnThing,
  type LearnTopic,
} from './learning-library.js';
import {
  LEARN_LEVEL_IDS,
  LEARN_QUIZ_IDS,
  learnRound,
  learnRoundSize,
  learnWeekOf,
  learnStreakNext,
  learnStreakNow,
  type LearnBank,
  type LearnStreakState,
} from './learning-me.js';
import { LEARN_PATHS, learnNextLesson, learnPathDone } from './learning-paths.js';
import {
  LEARN_MODULES,
  LEARN_SOURCES,
  LEARN_SUBJECTS,
  type LearnCountry,
  type LearnSubject,
  type LearnSubjectIndex,
} from './learning.js';

const dir = join(import.meta.dirname, '../../../apps/web/public/learn');
const load = <T>(f: string): T =>
  JSON.parse(readFileSync(join(dir, 'data', `${f}.json`), 'utf8')) as T;
const countries = new Set(load<LearnCountry[]>('countries').map((c) => c.code));
const shelves = Object.fromEntries(LEARN_SHELVES.map((k) => [k, load<LearnThing[]>(k)])) as Record<LearnShelf, LearnThing[]>; // prettier-ignore

describe('the library', () => {
  it.each(LEARN_SHELVES)('%s: every record is whole and in a known place', (shelf) => {
    const list = shelves[shelf];
    expect(list.length).toBeGreaterThan(100);
    expect(new Set(list.map((t) => t.q)).size).toBe(list.length);
    for (const t of list) {
      expect(t.q, t.name).toMatch(/^Q\d+$/);
      expect(t.name.trim(), t.q).not.toBe('');
      expect(t.name, t.q).not.toMatch(/^Q\d+$/);
      expect(LEARN_KINDS[shelf], t.name).toHaveProperty(t.kind);
      for (const c of t.cc) expect(countries.has(c), `${t.name} ${c}`).toBe(true);
      if (t.at) {
        expect(Math.abs(t.at[0])).toBeLessThanOrEqual(90);
        expect(Math.abs(t.at[1])).toBeLessThanOrEqual(180);
      }
      if (t.from !== undefined && t.to !== undefined)
        expect(t.to, t.name).toBeGreaterThanOrEqual(t.from);
    }
  });
  it('only shows people from the past', () => {
    // Without a year of death only people of long ago, whose years nobody knows.
    const open = shelves.people.filter((p) => p.to === undefined);
    for (const p of open) expect(p.from ?? 0, p.name).toBeLessThan(1700);
  });
  it('has pictures only with a maker and a free licence, and every file is there', () => {
    const { credits } = load<{ credits: Record<string, [string, string, string]> }>('pictures');
    for (const [q, [by, licence, file]] of Object.entries(credits)) {
      expect(by && file, q).toBeTruthy();
      expect(licence, q).toMatch(/^(public domain|cc0|cc by(-sa)? \d)/i);
      expect(existsSync(join(dir, 'pics', `${q}.webp`)), q).toBe(true);
    }
  });
  it('writes years before the common era as people do', () => {
    expect([learnYear(1969), learnYear(0), learnYear(-286), learnYear(-2000)]).toEqual(['1969', '1 BC', '287 BC', '2000 BC']); // prettier-ignore
  });
  it('finds every thing it lists in search', () => {
    const rows = load<string[][]>('search');
    const all = LEARN_SHELVES.reduce((n, k) => n + shelves[k].length, 0);
    expect(rows).toHaveLength(all + load<LearnTopic[]>('topics').length);
  });
});

describe('facts', () => {
  const facts = load<LearnFact[]>('facts');
  it('each says something whole and names its source', () => {
    expect(new Set(facts.map((f) => f.id)).size).toBe(facts.length);
    for (const f of facts) {
      expect(LEARN_FACT_KINDS).toHaveProperty(f.kind);
      expect(LEARN_SOURCES, f.id).toHaveProperty(f.source);
      expect(f.text, f.id).not.toMatch(/undefined|NaN|Infinity|null/);
      expect(f.text, f.id).toMatch(/[.!?]$/);
    }
  });
  it('covers every kind', () => {
    for (const k of Object.keys(LEARN_FACT_KINDS)) expect(facts.some((f) => f.kind === k), k).toBe(true); // prettier-ignore
  });
});

describe('quizzes', () => {
  const bank = load<LearnBank>('bank');
  it('the server marks with the same facts people practise with', () => {
    const src = readFileSync(
      join(import.meta.dirname, '../../../apps/api/src/learning/bank.ts'),
      'utf8',
    );
    const text = /BANK_JSON\s*=\s*("(?:[^"\\]|\\.)*")/.exec(src)![1]!;
    expect(JSON.parse(JSON.parse(text) as string)).toEqual(bank);
  });
  it.each(LEARN_QUIZ_IDS)('%s: whole rounds with one right answer, on every level', (quiz) => {
    for (const level of LEARN_LEVEL_IDS)
      for (const seed of ['a', 'b', 'c', '2026-12-27']) {
        const round = learnRound(bank, quiz, level, seed);
        expect(round, `${level} ${seed}`).toHaveLength(learnRoundSize(quiz));
        for (const q of round) {
          expect(new Set(q.options).size).toBe(q.options.length);
          expect(q.options.length).toBeGreaterThanOrEqual(3);
          expect(q.options[q.right]).toBeTruthy();
        }
        expect(learnRound(bank, quiz, level, seed)).toEqual(round);
      }
  });
  it('counts days in a row, and starts again after a missed one', () => {
    let s: LearnStreakState = { last: null, n: 0, best: 0 };
    s = learnStreakNext(s, '2026-12-30');
    s = learnStreakNext(s, '2026-12-31');
    s = learnStreakNext(s, '2026-12-31');
    s = learnStreakNext(s, '2027-01-01');
    expect(s).toMatchObject({ n: 3, best: 3 });
    expect(learnStreakNow(s, '2027-01-02')).toBe(3);
    expect(learnStreakNow(s, '2027-01-03')).toBe(0);
    expect(learnStreakNext(s, '2027-01-03')).toMatchObject({ n: 1, best: 3 });
  });
});

describe('the 18 subjects', () => {
  const index = load<LearnSubjectIndex>('subjects/index');
  it.each(LEARN_SUBJECTS.map((s) => s.id))('%s is whole and names its sources', (id) => {
    const s = load<LearnSubject>(`subjects/${id}`);
    expect(s.facts.length).toBeGreaterThanOrEqual(6);
    expect(s.reads).toHaveLength(2);
    expect(s.terms).toHaveLength(6);
    expect(s.lab).toBeTruthy();
    for (const x of [...s.facts, ...s.reads, s.chart]) {
      expect(x.src.length, x.title).toBeGreaterThan(0);
      for (const [name, url] of x.src) {
        expect(name).toBeTruthy();
        expect(new URL(url).protocol).toBe('https:');
      }
    }
    expect(index.facts.filter((f) => f.subject === id)).toHaveLength(s.facts.length);
  });
  it('never say the same thing twice', () => {
    for (const list of [
      index.facts.map((f) => f.title),
      index.facts.map((f) => f.text),
      index.reads.map((r) => r.title),
    ])
      // prettier-ignore
      expect(new Set(list).size).toBe(list.length);
  });
  it('the weekly challenge has one question of each', () => {
    const bank = load<LearnBank>('bank');
    const round = learnRound(bank, 'weekly', 'intermediate', 'weekly 2026-12-28');
    for (const [i, s] of LEARN_SUBJECTS.entries())
      expect(
        bank.subjects[s.id]!.some((q) => q[0] === round[i]!.ask),
        s.id,
      ).toBe(true);
    expect([learnWeekOf('2026-12-28'), learnWeekOf('2027-01-03'), learnWeekOf('2027-01-04')]).toEqual(['2026-12-28', '2026-12-28', '2027-01-04']); // prettier-ignore
  });
});

describe('paths', () => {
  it('only lead to pages and topics that exist', () => {
    const topics = new Set(load<LearnTopic[]>('topics').map((t) => t.id));
    for (const p of LEARN_PATHS) {
      expect(new Set(p.lessons.map((l) => l.id)).size, p.id).toBe(p.lessons.length);
      for (const { open } of p.lessons)
        if ('topic' in open) expect(topics.has(open.topic), open.topic).toBe(true);
        else if ('page' in open) expect(LEARN_MODULES.some((m) => m.id === open.page)).toBe(true);
    }
  });
  it('remember where somebody is', () => {
    const p = LEARN_PATHS.find((x) => x.id === 'world-basics')!;
    const ids = p.lessons.map((l) => l.id);
    expect(learnNextLesson(p, undefined)?.id).toBe(ids[0]);
    expect(learnNextLesson(p, [ids[0]!, ids[2]!])?.id).toBe(ids[1]);
    expect(learnPathDone(p, ids.slice(1))).toBe(false);
    expect(learnPathDone(p, ids)).toBe(true);
  });
});

describe('the look', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]; // prettier-ignore
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number];
    return (x + 0.05) / (y + 0.05);
  };
  it.each(Object.entries(LEARN_PALETTES))('%s can be read, light and dark', (_, p) => {
    expect(contrast('#ffffff', p.deep)).toBeGreaterThan(4.5);
    expect(contrast('#ffffff', p.mid)).toBeGreaterThan(4.5);
    expect(contrast(p.ink, '#f6f8fc')).toBeGreaterThan(4.5);
    expect(contrast(p.inkDark, '#131b2e')).toBeGreaterThan(4.5);
  });
  it('follows the console: words, order, visibility, own categories, sections', () => {
    const policy = LearnPolicySchema.parse({
      categories: { food: { label: 'Kitchens', palette: 'mint' }, space: { on: false } },
      own: [{ id: 'olympics', label: 'Olympics' }],
      order: ['olympics', 'food'],
      home: [{ id: 'facts', on: true }, { id: 'today', on: false }],
    }); // prettier-ignore
    const list = learnCategories(policy);
    expect(list.slice(0, 2).map((c) => [c.label, c.module])).toEqual([['Olympics', undefined], ['Kitchens', 'food']]); // prettier-ignore
    expect(list.find((c) => c.id === 'space')?.on).toBe(false);
    expect(list).toHaveLength(LEARN_MODULES.length + 1);
    const home = learnHome(policy);
    expect(home.indexOf('facts')).toBeLessThan(home.indexOf('board'));
    expect(learnHome(policy)).not.toContain('today');
    expect(learnHome(DEFAULT_LEARN_POLICY)).toEqual(Object.keys(LEARN_HOME));
    // An order saved before new sections existed: they come in at their usual place.
    const old = LearnPolicySchema.parse({ home: ['progress', 'today', 'stories'].map((id) => ({ id, on: true })) }); // prettier-ignore
    expect(learnHome(old).slice(0, 6)).toEqual(['spark', 'news', 'books', 'challenge', 'progress', 'subjects']); // prettier-ignore
  });
  it('takes the banner away after its last day', () => {
    const b = { ...DEFAULT_LEARN_POLICY.banner, on: true, title: 'Hello', until: '2026-12-31' };
    expect(learnBannerShown(b, '2026-12-31')).toBe(true);
    expect(learnBannerShown(b, '2027-01-01')).toBe(false);
    expect(learnBannerShown({ ...b, title: '' }, '2026-12-01')).toBe(false);
  });
});

describe('pages of a book', () => {
  const contents = [{ words: 600 }, { words: 0 }, { words: 250 }];
  it('are counted the same on every screen, one after another through the chapters', () => {
    expect(learnPages(contents)).toBe(5);
    expect(learnPageAt(contents, 0, 0)).toBe(1);
    expect(learnPageAt(contents, 0, 0.5)).toBe(2);
    expect(learnPageAt(contents, 0, 1)).toBe(3);
    expect(learnPageAt(contents, 1, 1)).toBe(4);
    expect(learnPageAt(contents, 2, 1)).toBe(5);
  });
});
