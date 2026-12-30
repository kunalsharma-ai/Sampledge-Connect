import { describe, expect, it } from 'vitest';
import { matchTextProblem } from './games-match.js';
import {
  READY_GROUPS,
  READY_LINES,
  READY_LINE_MAX,
  READY_PLACES,
  withReadyLine,
  type ReadyLine,
  readyGroupsFor,
  readyLang,
  readyLineOf,
  readyPage,
} from './ready-lines.js';

describe('ready-made messages', () => {
  it('has short lines in both languages, no line twice, and nothing a match chat refuses', () => {
    expect(READY_LINES.length).toBeGreaterThanOrEqual(170);
    expect(new Set(READY_LINES.map((l) => l.id)).size).toBe(READY_LINES.length);
    for (const lang of ['en', 'hi'] as const) {
      const all = READY_LINES.map((l) => l[lang]);
      expect(all.filter((t, i) => all.indexOf(t) !== i)).toEqual([]);
      for (const t of all) {
        expect(t.length).toBeLessThanOrEqual(READY_LINE_MAX);
        expect(matchTextProblem(t), t).toBeNull();
        expect(t).toBe(t.trim());
      }
    }
    for (const l of READY_LINES) expect(l.hi, l.id).toMatch(/[\u0900-\u097f]/);
  });

  it('never gives a panel or anything about health away', () => {
    for (const l of READY_LINES)
      expect(l.en).not.toMatch(/turn2|t2o|mfr|mho|panel|survey|health|patient|doctor/i);
  });

  it('gives every place its own groups, and members of a panel no work talk', () => {
    for (const p of READY_PLACES)
      expect(readyGroupsFor(p, READY_LINES, true).length, p).toBeGreaterThan(0);
    expect(readyGroupsFor('request', READY_LINES, true).map((g) => g.id)).toEqual([
      'req-friendly',
      'req-learning',
    ]);
    expect(readyGroupsFor('chat', READY_LINES, false)).toHaveLength(8);
    expect(readyGroupsFor('chat', READY_LINES, true)).toHaveLength(6);
    expect(readyGroupsFor('game', READY_LINES, false).map((g) => g.id)).toEqual(['play']);
    expect(readyGroupsFor('chat', [], false)).toEqual([]);
    expect(READY_GROUPS.every((g) => READY_LINES.some((l) => l.group === g.id))).toBe(true);
  });

  it('shows other lines each time and never one twice on a page', () => {
    const l = [1, 2, 3, 4, 5];
    expect(readyPage(l, 0, 3)).toEqual([1, 2, 3]);
    expect(readyPage(l, 1, 3)).toEqual([4, 5, 1]);
    expect(readyPage([1, 2], 7, 4)).toEqual([1, 2]);
    expect(readyPage([], 1, 4)).toEqual([]);
  });

  it('knows an unchanged line and the language', () => {
    const l = READY_LINES[0]!;
    expect(readyLineOf(READY_LINES, ` ${l.hi} `)).toBe(l);
    expect(readyLineOf(READY_LINES, `${l.en} Call me`)).toBeUndefined();
    expect(readyLineOf(READY_LINES, '')).toBeUndefined();
    expect([readyLang('hi-IN'), readyLang('ta'), readyLang(null)]).toEqual(['hi', 'en', 'en']);
  });

  it('a picked line replaces another line, never own words', () => {
    const [a, b] = READY_LINES as [ReadyLine, ReadyLine];
    expect(withReadyLine('', a.en, READY_LINES)).toBe(a.en);
    expect(withReadyLine(`${a.hi} `, b.en, READY_LINES)).toBe(b.en);
    expect(withReadyLine('Hi Asha! ', b.en, READY_LINES)).toBe(`Hi Asha! ${b.en}`);
  });
});
