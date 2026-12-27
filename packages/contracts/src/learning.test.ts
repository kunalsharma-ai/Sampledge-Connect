import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GEO_COUNTRIES } from './brain-geo-data.js';
import {
  LEARN_CONTINENTS,
  LEARN_FILES,
  learnCity,
  learnIntro,
  learnOfDay,
  learnRank,
  learnStatus,
  type LearnCityRow,
  type LearnCountry,
} from './learning.js';
import { readWorld, sunAt, whatIsAt, type LearnTopo } from './learning-map.js';
import { learnIndex, learnSearch } from './learning-search.js';

const load = <T>(f: string): T =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../apps/web/public', f), 'utf8')) as T;
const countries = load<LearnCountry[]>(LEARN_FILES.countries);
const cities = load<LearnCityRow[]>(LEARN_FILES.cities).map(learnCity);
const world = readWorld(load<LearnTopo>(LEARN_FILES.world));
const by = new Map(countries.map((c) => [c.code, c]));
const nameOf = (c: string) => by.get(c)?.name;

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
