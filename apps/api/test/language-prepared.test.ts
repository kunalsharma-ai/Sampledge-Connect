import { describe, expect, it } from 'vitest';
import {
  LU_DATA,
  LU_LANGUAGES,
  LuEntryInputSchema,
  luId,
  luIssues,
  luTidy,
  luTiles,
  type LuData,
  type LuEntryInput,
} from '@sampledge/contracts';
import { Book, type Live } from '../src/learning/languages/book.js';
import { lessonSteps } from '../src/learning/languages/questions.js';
import { PREPARED } from '../src/learning/languages/prepared/index.js';

const all = Object.fromEntries(
  await Promise.all(Object.entries(PREPARED).map(async ([l, f]) => [l, await f()] as const)),
) as Record<string, LuEntryInput[]>;
const live = (list: LuEntryInput[]) =>
  list.map((e) => ({ ...e, id: luId(e.lang, e.kind, e.key), data: LU_DATA[e.kind].parse(e.data) }) as Live); // prettier-ignore
const book = new Book(Object.values(all).flatMap(live), [...LU_LANGUAGES], new Map());

describe('prepared courses of Language Universe', () => {
  it('are there for the first four languages', () =>
    expect(Object.keys(all).sort()).toEqual(['en', 'es', 'fr', 'hi']));

  describe.each(Object.keys(all))('%s', (code) => {
    const list = all[code]!;
    const lang = LU_LANGUAGES.find((l) => l.code === code)!;

    it('has only entries the desk would take, each once', () => {
      const bad = list.flatMap((e) => {
        const whole = LuEntryInputSchema.safeParse(e);
        const data = LU_DATA[e.kind].safeParse(e.data);
        const wrong = [whole, data].flatMap((r) => (r.success ? [] : r.error.issues.map((i) => i.message))); // prettier-ignore
        const stops = data.success
          ? luIssues(lang, e.kind, data.data as LuData).filter((i) => i.stop).map((i) => i.text)
          : []; // prettier-ignore
        return [...wrong, ...stops].map((t) => `${e.kind} ${e.key}: ${t}`);
      });
      expect(bad).toEqual([]);
      expect(new Set(list.map((e) => `${e.kind}:${e.key}`)).size).toBe(list.length);
    });

    it('has every lesson whole, nothing empty and nothing left over', () => {
      const course = book.courseOf(code, 'a1')!;
      expect(course.lessons.length).toBe(list.filter((e) => e.kind === 'lesson').length);
      expect(course.lessons.length).toBe(42);
      const used = (kind: 'words' | 'sentences') => course.lessons.flatMap((l) => l.data[kind]);
      const of = (kind: string) => list.filter((e) => e.kind === kind).map((e) => e.key).sort(); // prettier-ignore
      expect(used('words').sort()).toEqual(of('word'));
      expect(used('sentences').sort()).toEqual(of('sentence'));
      for (const k of ['grammar', 'talk', 'reading'] as const)
        expect(course.lessons.flatMap((l) => l.data[k] ?? []).sort()).toEqual(of(k));
      // From each of the other three languages it can be learned without a gap.
      expect(course.bases).toEqual(expect.arrayContaining(['en', 'es', 'fr', 'hi'].filter((b) => b !== code))); // prettier-ignore
    });

    it('makes a full lesson out of each one', () => {
      const course = book.courseOf(code, 'a1')!;
      const base = code === 'en' ? 'hi' : 'en';
      course.lessons.forEach((l, i) => {
        if (l.data.test) return;
        const { steps, keys } = lessonSteps(book, course, i, base, Math.random);
        const kinds = steps.map((s) => s.k);
        expect(kinds.filter((k) => k === 'word').length).toBe(l.data.words.length);
        for (const k of ['pick', 'order', 'write', 'speak'])
          expect(kinds, `${l.key} ${k}`).toContain(k);
        for (const s of steps)
          if (s.k === 'pick') {
            expect(new Set(s.opts.map(luTidy)).size, `${l.key} ${s.opts.join()}`).toBe(s.opts.length); // prettier-ignore
            expect(keys[s.q]).toBeTruthy();
          }
      });
    });

    it('has help with the sound for every word', () => {
      const silent = list
        .filter((e) => e.kind === 'word' && !(e.data['ipa'] as string))
        .map((e) => e.key);
      expect(silent).toEqual([]);
    });

    it('has other answers that are really other ones', () => {
      const odd = list
        .filter((e) => e.kind === 'sentence')
        .filter((e) =>
          (e.data['also'] as string[]).some((a) => luTidy(a) === luTidy(e.data['text'] as string)),
        ) // prettier-ignore
        .map((e) => e.key);
      expect(odd).toEqual([]);
      expect(list.filter((e) => e.kind === 'sentence' && luTiles(e.data['text'] as string).length > 14)).toEqual([]); // prettier-ignore
    });
  });
});
