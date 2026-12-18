import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GEO_BY_CODE, GEO_COUNTRIES, GEO_FLAG_LOOKALIKES, GEO_TINY } from './brain-geo-data.js';
import { GEO_LANDMARK_ART } from './brain-geo-landmark-art.js';
import { GEO_LANDMARKS } from './brain-geo-landmarks.js';
import {
  GEO_BRAIN_GAMES,
  GEO_LEVELS,
  geoCurrencyLabel,
  geoDeal,
  geoMatchCapital,
  geoMatchCountry,
  geoRules,
  type GeoGameId,
  type GeoQuestion,
  type GeoState,
} from './brain-geo.js';
import { brainGamesIn } from './brain-registry.js';
import { replaySolo } from './games-hub.js';
import { DIFFICULTIES } from './games-solo.js';

/** The app's flags (country-flag-icons, copied to /flags when the web app builds). */
const flagSrc = (code: string) =>
  fileURLToPath(
    new URL(`../../../apps/web/node_modules/country-flag-icons/3x2/${code}.svg`, import.meta.url),
  );
const pub = (p: string) =>
  fileURLToPath(new URL(`../../../apps/web/public/brain/${p}`, import.meta.url));

/** The action that answers a question right (and the picks a map/pairs question needs first). */
function rightActions(q: GeoQuestion, t: number): Record<string, unknown>[] {
  if (q.input === 'choice') return [{ pick: q.answer, t }];
  if (q.input === 'map') return [{ map: q.answer, t }];
  if (q.input === 'multi')
    return [...(q.answer as string[]).map((c) => ({ toggle: c, t })), { done: true, t }];
  if (q.input === 'pairs')
    return (q.answer as string[]).map((c, i) => ({ pair: [c, c], t: t + i * 200 }));
  const c = GEO_BY_CODE[q.answer as string]!;
  return [{ text: q.textKind === 'capital' ? c.capital : c.name, t }];
}

function playPerfect(rulesId: string, seed: number, d: (typeof DIFFICULTIES)[number]) {
  const [game, variant] = rulesId.split('/') as [GeoGameId, string | undefined];
  const r = geoRules(game, variant ?? 'world');
  let s = r.create(seed, d);
  const log: unknown[] = [];
  let t = 0;
  while (!s.over) {
    t += 1000;
    if (s.review) {
      log.push({ next: true, t });
      s = r.apply(s, { next: true, t });
      t += 1000;
    }
    for (const a of rightActions(s.qs[s.i]!, t)) {
      log.push(a);
      s = r.apply(s, a);
      t = Math.max(t, a.t as number);
    }
  }
  return { s, log };
}

describe('geography data', () => {
  it('has the 195 countries (193 UN members + 2 observers), unique and complete', () => {
    expect(GEO_COUNTRIES.length).toBe(195);
    expect(new Set(GEO_COUNTRIES.map((c) => c.code)).size).toBe(195);
    for (const c of GEO_COUNTRIES) {
      expect(c.capital, c.code).toBeTruthy();
      expect(c.languages.length, c.code).toBeGreaterThan(0);
      expect(c.currencies.length, c.code).toBeGreaterThan(0);
      for (const k of c.currencies) expect(geoCurrencyLabel(k), k).toBeTruthy();
      expect(Math.abs(c.cap[0]) <= 90 && Math.abs(c.cap[1]) <= 180, c.code).toBe(true);
    }
    expect(GEO_BY_CODE.VA && GEO_BY_CODE.PS).toBeTruthy();
    expect(GEO_COUNTRIES.filter((c) => c.landlocked).length).toBe(44);
  });
  it('has symmetric land borders', () => {
    for (const c of GEO_COUNTRIES)
      for (const n of c.neighbours)
        expect(GEO_BY_CODE[n]?.neighbours, `${c.code}-${n}`).toContain(c.code);
    expect(GEO_BY_CODE.FR!.neighbours).toEqual(
      expect.arrayContaining(['BE', 'DE', 'ES', 'IT', 'CH']),
    );
    expect(GEO_BY_CODE.LS!.neighbours).toEqual(['ZA']);
    expect(GEO_BY_CODE.JP!.neighbours).toEqual([]);
  });
  it('ships a flag and a map shape for every country, and art for every landmark', () => {
    const world = JSON.parse(readFileSync(pub('geo/world.json'), 'utf8')) as {
      countries: Record<string, unknown>;
    };
    const outlines = JSON.parse(readFileSync(pub('geo/outlines.json'), 'utf8')) as Record<
      string,
      string
    >;
    for (const c of GEO_COUNTRIES) {
      expect(existsSync(flagSrc(c.code)), c.code).toBe(true);
      expect(world.countries[c.code], c.code).toBeTruthy();
      if (!GEO_TINY.includes(c.code)) expect(outlines[c.code], c.code).toBeTruthy();
    }
    for (const l of GEO_LANDMARKS) {
      expect(GEO_BY_CODE[l.country], l.id).toBeTruthy();
      expect(GEO_LANDMARK_ART[l.id], l.id).toMatch(/^<svg/);
    }
    for (const g of GEO_FLAG_LOOKALIKES) for (const x of g) expect(GEO_BY_CODE[x], x).toBeTruthy();
  });
});

describe('typed answers', () => {
  it('reads country names, aliases and small typos, never a near neighbour', () => {
    expect(geoMatchCountry('Niger')).toBe('NE');
    expect(geoMatchCountry('nigeria')).toBe('NG');
    expect(geoMatchCountry('Iran')).toBe('IR');
    expect(geoMatchCountry('Iraq')).toBe('IQ');
    expect(geoMatchCountry('ivory coast')).toBe('CI');
    expect(geoMatchCountry("Côte d'Ivoire")).toBe('CI');
    expect(geoMatchCountry('Untied States')).toBe('US');
    expect(geoMatchCountry('st lucia')).toBe('LC');
    expect(geoMatchCountry('Turkey')).toBe('TR');
    expect(geoMatchCountry('Austria')).toBe('AT');
    expect(geoMatchCountry('Australia')).toBe('AU');
    expect(geoMatchCountry('xyz')).toBeNull();
  });
  it('reads capitals with second capitals and old spellings', () => {
    expect(geoMatchCapital('La Paz')).toBe('BO');
    expect(geoMatchCapital('Kiev')).toBe('UA');
    expect(geoMatchCapital('canberra')).toBe('AU');
    expect(geoMatchCapital('Sydney')).toBeNull();
    expect(geoMatchCapital('Reykjavik')).toBe('IS');
  });
});

describe('geography games', () => {
  const ids: string[] = [];
  for (const g of GEO_BRAIN_GAMES)
    for (const v of g.variants?.map((x) => x.id) ?? [null]) ids.push(v ? `${g.id}/${v}` : g.id);

  it('are listed in the Geography and Flags arenas', () => {
    expect(brainGamesIn('geography').length).toBe(10);
    expect(brainGamesIn('flags').map((g) => g.id)).toContain('brain-flag-guess');
  });

  it('deal valid, unrepeated questions for every game, way to play and level', () => {
    for (const id of ids)
      for (const d of DIFFICULTIES) {
        const [game, variant] = id.split('/') as [GeoGameId, string | undefined];
        const qs = geoDeal(game, variant ?? 'world', 7, d);
        expect(qs.length, `${id} ${d}`).toBeGreaterThan(
          game === 'brain-flag-pairs' ? 1 : game === 'brain-geo-landmark' ? 5 : 3,
        );
        expect(new Set(qs.map((q) => q.subject)).size, `${id} ${d}`).toBe(qs.length);
        for (const q of qs) {
          if (q.input === 'choice') {
            const labels = q.options!.map((o) => o.label);
            expect(new Set(labels).size, `${id} ${d} ${q.ask} ${labels}`).toBe(labels.length);
            expect(labels[q.answer as number], q.ask).toBe(q.answerText);
          }
          if (q.input === 'text') expect(GEO_LEVELS[d].typed || variant === 'type').toBe(true);
        }
        // Same seed, same game.
        expect(geoDeal(game, variant ?? 'world', 7, d)).toEqual(qs);
      }
  });

  it('a perfect game replays on the server as won with full accuracy', () => {
    for (const id of ids)
      for (const d of ['beginner', 'hard', 'impossible'] as const) {
        const { s, log } = playPerfect(id, 11, d);
        const rep = replaySolo(id, 11, d, log);
        expect(rep.status.done, `${id} ${d}`).toBe(true);
        expect(rep.status.won, `${id} ${d}`).toBe(true);
        expect(rep.status.score).toBe(s.score);
        const st = rep.state as GeoState;
        expect(st.correct / st.qs.length, `${id} ${d}`).toBeCloseTo(1);
      }
  });

  it('refuses answers that are too fast and timeouts that are too early', () => {
    const r = geoRules('brain-flag-guess', 'world');
    const s = r.create(3, 'medium');
    expect(() => r.apply(s, { pick: 0, t: 50 })).toThrow(/Too fast/);
    expect(() => r.apply(s, { timeout: true, t: 2_000 })).toThrow(/Too early/);
    const after = r.apply(s, { timeout: true, t: 20_000 });
    expect(after.wrong).toBe(1);
    expect(after.score).toBe(0);
    expect(() => r.apply(after, { pick: 0, t: 21_000 })).toThrow(/Next/);
    expect(r.apply(after, { next: true, t: 25_000 }).qStart).toBe(25_000);
  });

  it('counts a late answer as out of time', () => {
    const r = geoRules('brain-geo-capital', 'to-capital');
    const s = r.create(5, 'hard');
    const q = s.qs[0]!;
    const after = r.apply(s, { pick: q.answer, t: 60_000 });
    expect(after.right).toBe(0);
    expect(after.hist[0]!.given).toBe('Timed out');
  });

  it('ends Impossible when the lives run out', () => {
    const r = geoRules('brain-flag-guess', 'world');
    let s = r.create(9, 'impossible');
    let t = 0;
    while (!s.over)
      s = r.apply(s, s.review ? { next: true, t: (t += 500) } : { text: 'zzzz', t: (t += 1000) });
    expect(s.lives).toBe(0);
    expect(s.i).toBe(3);
    expect(r.status(s).won).toBe(false);
  });

  it('runs Flag Sprint on one clock where wrong answers cost time', () => {
    const r = geoRules('brain-flag-sprint', 'world');
    let s = r.create(4, 'medium');
    const end = s.endT!;
    const q = s.qs[0]!;
    s = r.apply(s, { pick: ((q.answer as number) + 1) % q.options!.length, t: 1000 });
    expect(s.endT).toBe(end - 3000);
    s = r.apply(s, { timeout: true, t: s.endT! });
    expect(s.over).toBe(true);
  });

  it('costs points for extra clues in Guess the Country', () => {
    const r = geoRules('brain-geo-country', 'choose');
    const s0 = r.create(2, 'easy');
    const q = s0.qs[0]!;
    const quick = r.apply(s0, { pick: q.answer, t: 5000 });
    let s = r.apply(s0, { clue: true, t: 1000 });
    s = r.apply(s, { clue: true, t: 2000 });
    const slow = r.apply(s, { pick: q.answer, t: 5000 });
    expect(slow.score).toBeLessThan(quick.score);
  });

  it('only accepts the exact set of neighbours on the map', () => {
    const r = geoRules('brain-geo-map', 'neighbours');
    const s0 = r.create(8, 'medium');
    const q = s0.qs[0]!;
    const all = q.answer as string[];
    let s = s0;
    for (const c of all.slice(1)) s = r.apply(s, { toggle: c, t: 500 });
    s = r.apply(s, { done: true, t: 3000 });
    expect(s.right).toBe(0);
    expect(() => r.apply(s0, { toggle: q.subject, t: 500 })).toThrow();
  });
});
