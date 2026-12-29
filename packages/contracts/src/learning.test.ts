import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GEO_COUNTRIES } from './brain-geo-data.js';
import {
  LEARN_CONTINENTS,
  LEARN_FILES,
  LEARN_SOURCES,
  learnCity,
  learnKinds,
  learnRegionFile,
  learnIntro,
  learnOfDay,
  learnRank,
  learnStatus,
  type LearnCityRow,
  type LearnCountry,
  type LearnCoverage,
  type LearnRegionRow,
  type LearnRegionsFile,
} from './learning.js';
import { readWorld, sunAt, whatIsAt, type LearnTopo } from './learning-map.js';
import { learnAbout } from './learning-facts.js';
import { learnIndex, learnSearch } from './learning-search.js';

const load = <T>(f: string): T =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../apps/web/public', f), 'utf8')) as T;
const countries = load<LearnCountry[]>(LEARN_FILES.countries);
const cities = load<LearnCityRow[]>(LEARN_FILES.cities).map(learnCity);
const world = readWorld(load<LearnTopo>(LEARN_FILES.world));
const by = new Map(countries.map((c) => [c.code, c]));
const nameOf = (c: string) => by.get(c)?.name;

describe('what World Explorer tells about a place', () => {
  it('has something for every country and territory, always with its source', () => {
    for (const c of countries) {
      const facts = learnAbout(c, countries);
      expect(facts.length, c.name).toBeGreaterThan(1);
      expect(new Set(facts.map((f) => f.id)).size, c.name).toBe(facts.length);
      for (const f of facts) {
        expect(LEARN_SOURCES[f.source], f.id).toBeTruthy();
        expect(f.text, f.id).not.toMatch(/undefined|null|NaN|Infinity|(?<![.\d])1 people/);
      }
    }
  });
  it('leaves out what is not known', () => {
    const c = { ...by.get('JP')!, area: undefined, pop: undefined } as unknown as LearnCountry;
    const ids = learnAbout(c, countries).map((f) => f.id);
    for (const id of ['area', 'people', 'share', 'dense'])
      expect(ids).not.toContain(`about-${id}-JP`);
  });
});

describe('the country records', () => {
  it('cover all 249 ISO codes and Kosovo, 193 of them UN members', () => {
    expect(countries).toHaveLength(250);
    expect(new Set(countries.map((c) => c.code)).size).toBe(250);
    expect(countries.filter((c) => c.status === 'un')).toHaveLength(193);
    for (const g of GEO_COUNTRIES) expect(by.has(g.code), g.name).toBe(true);
  });
  it('say what a territory belongs to, and explain every special status', () => {
    for (const c of countries) {
      if (c.status === 'territory') expect(nameOf(c.owner ?? ''), c.name).toBeTruthy();
      if (c.status === 'disputed' || c.status === 'none') expect(c.note, c.name).toBeTruthy();
      expect(c.continents.length, c.name).toBeGreaterThan(0);
      for (const k of c.continents) expect(LEARN_CONTINENTS[k]).toBeTruthy();
    }
  });
  it('give every figure a year and a source, and never a zero for "unknown"', () => {
    for (const c of countries)
      for (const f of [c.pop, c.gdp])
        if (f) {
          expect(f.v, c.name).toBeGreaterThan(0);
          expect(f.y, c.name).toBeGreaterThan(1990);
          expect(['worldbank', 'naturalearth']).toContain(f.src);
        }
  });
  it('have borders that agree with each other', () => {
    for (const c of GEO_COUNTRIES)
      for (const b of by.get(c.code)!.borders)
        if (GEO_COUNTRIES.some((g) => g.code === b))
          expect(by.get(b)!.borders, `${c.code}-${b}`).toContain(c.code);
  });
  it('use time zones this device knows', () => {
    for (const c of countries)
      for (const z of c.zones)
        expect(() => new Intl.DateTimeFormat('en', { timeZone: z })).not.toThrow();
  });
  it('know India', () => {
    const c = by.get('IN')!;
    expect(c.capitals[0]!.name).toBe('New Delhi');
    expect(c.cur[0]).toMatchObject({ code: 'INR', symbol: '₹' });
    expect(c.call).toEqual(['+91']);
    expect(c.zones).toEqual(['Asia/Kolkata']);
    expect(c.langs.official.map((l) => l.name)).toEqual(['Hindi', 'English']);
    expect(c.langs.regional.map((l) => l.name)).toEqual(expect.arrayContaining(['Tamil', 'Urdu']));
    expect(c.drive).toBe('left');
    expect(learnRank(countries, c, 'pop')).toBe(1);
  });
  it('write an introduction from the facts only', () => {
    expect(learnIntro(by.get('JP')!, nameOf)).toMatch(
      /^Japan is a country in Eastern Asia\. Its capital is Tokyo\. About \d+ million people/,
    );
    expect(learnIntro(by.get('US')!, nameOf)).toMatch(/^The United States is a country/);
    expect(learnStatus(by.get('HK')!, nameOf)).toBe('Special administrative region of China');
    for (const c of countries) expect(learnIntro(c, nameOf), c.name).not.toMatch(/undefined|NaN/);
  });
});

describe('the map', () => {
  it('finds the country under a point on every continent', () => {
    const at: [string, number, number][] = [
      ['IN', 22, 79],
      ['JP', 36, 138],
      ['CN', 35, 105],
      ['FR', 47, 2],
      ['BR', -10, -52],
      ['US', 39, -98],
      ['AU', -25, 134],
      ['ZA', -30, 24],
      ['GL', 72, -40],
      ['GF', 4, -53],
      ['RE', -21.1, 55.5],
      ['SJ', 78.7, 16],
      ['AQ', -80, 60],
    ];
    for (const [code, lat, lon] of at) expect(whatIsAt(world, lat, lon).code, code).toBe(code);
    expect(whatIsAt(world, 0, -30)).toEqual({ code: null, area: null });
  });
  it('puts each capital in its own country', () => {
    // Capitals on a coast or in a city state can fall just outside a simplified outline.
    const wrong = GEO_COUNTRIES.filter((c) => {
      const at = by.get(c.code)!.capitals[0]!.at!;
      const spot = whatIsAt(world, at[0], at[1]);
      return spot.code && spot.code !== c.code;
    }).map((c) => c.code);
    expect(wrong.filter((c) => !['IL', 'VA'].includes(c))).toEqual([]);
  });
  it('shows disputed areas in neutral words, and Crimea in no country', () => {
    const crimea = whatIsAt(world, 45.2, 34.3);
    expect(crimea.area?.name).toBe('Crimea');
    expect(crimea.code).toBeNull();
    for (const a of world.areas) for (const c of a.countries) expect(by.has(c), a.name).toBe(true);
    expect(world.disputed.length).toBeGreaterThan(20);
    expect(world.borders.length).toBeGreaterThan(200);
  });
  it('only leaves three places without a shape', () => {
    const drawn = new Set(world.shapes.map((s) => s.code));
    expect(countries.filter((c) => !drawn.has(c.code)).map((c) => c.code)).toEqual([
      'BV',
      'GI',
      'UM',
    ]);
    expect(countries.filter((c) => !!c.map !== drawn.has(c.code))).toEqual([]);
  });
  it('knows where the sun is', () => {
    const [lat, lon] = sunAt(new Date('2026-06-21T12:00:00Z'));
    expect(lat).toBeCloseTo(23.4, 0);
    expect(Math.abs(lon)).toBeLessThan(2);
    expect(sunAt(new Date('2026-12-21T00:00:00Z'))[0]).toBeCloseTo(-23.4, 0);
    expect(Math.abs(sunAt(new Date('2026-12-21T00:00:00Z'))[1])).toBeGreaterThan(178);
  });
});

describe('search', () => {
  const index = learnIndex(countries, cities);
  const now = new Date('2026-01-15T12:00:00Z');
  const ask = (q: string) => learnSearch(index, q, { now });
  const first = (q: string) => {
    const h = ask(q).hits[0];
    return h?.kind === 'country' ? h.country.code : h?.kind === 'city' ? h.city.name : h?.name;
  };
  it('finds places by other names, other scripts and with typos', () => {
    expect(first('india')).toBe('IN');
    expect(first('भारत')).toBe('IN');
    expect(first('Holland')).toBe('NL');
    expect(first('Deutschland')).toBe('DE');
    expect(first('USA')).toBe('US');
    expect(first('Burma')).toBe('MM');
    expect(first('cote divoire')).toBe('CI');
    expect(first('austrlia')).toBe('AU');
    expect(first('Niger')).toBe('NE');
    expect(first('mumbai')).toBe('Mumbai');
    expect(first('Bombay')).toBe('Mumbai');
    expect(first('asia')).toBe('Asia');
    expect(first('show me Japan')).toBe('JP');
    expect(ask('zzzzqqq')).toEqual({ answer: null, hits: [] });
  });
  it('answers questions from the records', () => {
    expect(ask('What is the capital of Japan?').answer).toMatchObject({
      title: 'Tokyo',
      countries: ['JP'],
    });
    expect(ask('capital of the united states').answer?.title).toBe('Washington, D.C.');
    const euro = ask('Which countries use the Euro?').answer!;
    expect(euro.countries).toEqual(expect.arrayContaining(['DE', 'FR', 'IT', 'ES', 'BG', 'HR']));
    expect(euro.countries).not.toContain('PL');
    expect(ask('currency of India').answer?.text).toContain('INR (₹)');
    expect(ask('+81').answer?.countries).toEqual(['JP']);
    expect(ask('which countries speak Portuguese').answer?.countries).toEqual(
      expect.arrayContaining(['BR', 'PT', 'AO']),
    );
    expect(ask('countries in South America').answer?.countries).toHaveLength(12);
    expect(ask('population of brazil').answer?.title).toMatch(/million/);
    expect(ask('neighbours of Portugal').answer?.title).toBe('Spain');
  });
  it('compares clocks, with daylight saving', () => {
    expect(ask('Show the time difference between Delhi and London').answer?.text).toBe(
      'It is 17:30 in Delhi and 12:00 in London. London is 5½ hours behind.',
    );
    const summer = learnSearch(index, 'time difference between Delhi and London', {
      now: new Date('2026-07-15T12:00:00Z'),
    });
    expect(summer.answer?.text).toContain('4½ hours behind');
    expect(ask('time in Tokyo').answer?.text).toBe('21:00, Thursday, 15 January 2026');
  });
});

describe('daily picks', () => {
  it('is the same for a date and visits everyone before repeating', () => {
    const list = countries.map((c) => c.code);
    expect(learnOfDay(list, '2026-12-27')).toBe(learnOfDay(list, '2026-12-27'));
    const seen = new Set(
      list.map((_, i) =>
        learnOfDay(list, new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)),
      ),
    );
    expect(seen.size).toBe(list.length);
    expect(learnOfDay([], '2026-12-27')).toBeUndefined();
  });
});

describe('the regions of every country', () => {
  const files = new Map(
    countries.map((c) => [c.code, load<LearnRegionsFile>(learnRegionFile(c.code))]),
  );
  const kinds = (code: string) => learnKinds(files.get(code)!.regions);
  const rows = load<LearnRegionRow[]>(LEARN_FILES.regions);
  const index = learnIndex(countries, cities, rows);
  const answer = (q: string) => learnSearch(index, q).answer;

  it("use each country's own structure and words", () => {
    expect(kinds('JP')).toBe('47 prefectures');
    expect(kinds('IN')).toBe('28 states and 8 union territories');
    expect(kinds('CN')).toBe(
      '22 provinces, 5 autonomous regions, 4 municipalities and 2 special administrative regions',
    );
    expect(kinds('CA')).toBe('10 provinces and 3 territories');
    expect(kinds('KE')).toBe('47 counties');
    expect(kinds('CH')).toBe('26 cantons');
    expect(kinds('US')).toMatch(/^50 states/);
    expect(kinds('AU')).toBe('6 states and 2 territories');
    expect(kinds('BR')).toBe('26 states and 1 federal district');
  });
  it('are found on the map where they are', () => {
    const at = (code: string, lat: number, lon: number) =>
      whatIsAt(readWorld(files.get(code)!.topo!), lat, lon).code;
    expect(at('DE', 48.137, 11.575)).toBe('DE-BY');
    expect(at('IN', 10.52, 76.21)).toBe('IN-KL');
    expect(at('US', 34.05, -118.24)).toBe('US-CA');
    expect(at('BR', -12.97, -38.45)).toBe('BR-BA');
    expect(at('ZA', -33.93, 18.42)).toBe('ZA-WC');
    expect(at('AU', -37.81, 144.96)).toBe('AU-VIC');
    expect(at('IR', 35.69, 51.39)).toBe('IR-23');
  });
  it('agree with the search list and the coverage counts', () => {
    const coverage = load<LearnCoverage[]>(LEARN_FILES.coverage);
    expect(coverage).toHaveLength(250);
    expect(rows).toHaveLength(coverage.reduce((n, c) => n + c.regions, 0));
    for (const c of coverage) {
      const f = files.get(c.code)!;
      expect(f.regions, c.code).toHaveLength(c.regions);
      expect(
        f.regions.filter((r) => r.at),
        c.code,
      ).toHaveLength(c.drawn);
      expect(f.cities, c.code).toHaveLength(c.cities);
      // Borders always say where they come from.
      expect(!!f.topo, c.code).toBe(!!f.borders);
      if (f.borders) expect(f.borders.licence, c.code).toBeTruthy();
      for (const r of f.regions) {
        expect(r.name, r.id).toMatch(/^[^²³†]+$/);
        if (r.own) expect(by.has(r.own), r.id).toBe(true);
      }
    }
  });
  it('are found by name, local script and question, wherever they are', () => {
    const first = (q: string) => learnSearch(index, q).hits[0];
    expect(first('Bayern')).toMatchObject({ kind: 'region', id: 'DE-BY' });
    expect(first('Guangdong')).toMatchObject({ kind: 'region', id: 'CN-GD' });
    expect(first('Georgia')).toMatchObject({ kind: 'country' });
    expect(answer('Explore all states of India')?.title).toMatch(/28 states/);
    expect(answer('Discover cities in Japan')?.text).toMatch(/^Tokyo/);
    expect(answer('Explore provinces of China')?.countries).toEqual(['CN']);
    expect(answer('Compare cities in Australia and Germany')?.countries).toEqual(['AU', 'DE']);
    expect(answer('Find the capital cities of Canada')?.text).toContain('Edmonton (Alberta)');
    expect(answer('capital of Bavaria')?.title).toBe('Munich');
    expect(answer('capital of Punjab')?.title).toBe('Chandigarh and Lahore');
    expect(answer('population of California')).toBeNull();
  });
});
