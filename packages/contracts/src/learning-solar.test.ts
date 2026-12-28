import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEARN_POLICY, LEARN_LEVELS, LearnPolicySchema, SOLAR_BODIES, SOLAR_MOONS, SOLAR_MOON_COUNTS,
  SOLAR_PLANETS, SOLAR_QUIZZES, SOLAR_SOURCES, SPACE_FACTS, SPACE_MISSIONS, SPACE_MYTHS, SPACE_PLACES,
  SPACE_SOURCES, learnRound, solarBody, solarMoons, solarWeight, spaceMissions, spacePlace,
  type LearnBank, type LearnLevel, type LearnQuizId,
} from './index.js'; // prettier-ignore

const G = 6.6743e-11;
const near = (a: number, b: number, part: number, what: string) =>
  expect(Math.abs(a / b - 1), `${what}: ${a} and ${b}`).toBeLessThan(part);
const from = (id: string) => id in SOLAR_SOURCES || id in SPACE_SOURCES;

describe('the numbers fit each other', () => {
  it('eight planets in order, each with all its facts', () => {
    expect(SOLAR_PLANETS.map((p) => p.id)).toEqual(['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']); // prettier-ignore
    for (const p of SOLAR_PLANETS)
      for (const k of ['across', 'gravity', 'temp', 'day', 'spin', 'year', 'far', 'range', 'lean', 'speed', 'escape', 'ground', 'orbit', 'airText'] as const)
        expect(p[k], `${p.id} ${k}`).toBeDefined(); // prettier-ignore
  });
  it('gravity and escape speed follow from mass and size', () => {
    for (const b of SOLAR_BODIES.filter((x) => ['planet', 'moon', 'dwarf', 'star'].includes(x.kind) && x.radius > 400)) {
      const r = b.across ? b.across * 500 : b.radius * 1000;
      // Jupiter and Saturn turn so fast that things weigh clearly less at their equator, where the
      // table's gravity is measured.
      if (b.gravity) near((G * b.mass) / r / r, b.gravity, ['jupiter', 'saturn'].includes(b.id) ? 0.17 : 0.08, `${b.id} gravity`);
      if (b.escape) near(Math.sqrt((2 * G * b.mass) / r) / 1000, b.escape, 0.05, `${b.id} escape`);
    }
  }); // prettier-ignore
  it('years follow from distances (Kepler), for planets and for moons', () => {
    for (const p of SOLAR_PLANETS) near((p.far! / 149.598) ** 1.5 * 365.25, p.year!, 0.015, p.id);
    for (const m of SOLAR_MOONS) {
      const t = 2 * Math.PI * Math.sqrt((m.from! * 1000) ** 3 / (G * (solarBody(m.parent!)!.mass + m.mass)));
      near(t / 86_400, Math.abs(m.period!), 0.02, m.id);
    }
  }); // prettier-ignore
  it('mass is not weight', () => {
    expect(solarWeight(60, solarBody('moon')!.gravity!)).toBeCloseTo(9.9, 1);
    expect(solarWeight(60, 9.80665)).toBeCloseTo(60, 5);
  });
  it('everything names a source and leads somewhere real', () => {
    const missions = new Set<string>(SPACE_MISSIONS.map((m) => m.id));
    const ids = new Set(SPACE_PLACES.map((p) => p.id));
    expect(ids.size).toBe(SPACE_PLACES.length);
    for (const b of SOLAR_BODIES) {
      expect(ids.has(b.id), `${b.id} is a world and a place`).toBe(false);
      for (const s of [b.src, ...b.facts.map((f) => f.src)]) expect(from(s), `${b.id} ${s}`).toBe(true);
      for (const m of b.missions ?? []) expect(missions.has(m), `${b.id} ${m}`).toBe(true);
    }
    for (const x of [...SPACE_PLACES, ...SPACE_MISSIONS, ...SPACE_FACTS, ...SPACE_MYTHS]) expect(from(x.src), x.id).toBe(true);
    for (const f of [...SPACE_FACTS, ...SPACE_MYTHS]) {
      const to = f.open?.replace(/^mission:/, '');
      if (to) expect(solarBody(to) ?? spacePlace(to) ?? missions.has(to), `${f.id} opens ${to}`).toBeTruthy();
    }
  }); // prettier-ignore
});

describe('the console keeps changing numbers right', () => {
  const url = 'https://science.nasa.gov/saturn/moons/';
  const policy = (solar: object) => LearnPolicySchema.parse({ solar });
  it('a newer count is used, an older one is not', () => {
    const ours = SOLAR_MOON_COUNTS.saturn!;
    expect(solarMoons(DEFAULT_LEARN_POLICY, 'saturn')!.n).toBe(ours.n);
    expect(solarMoons(policy({ moons: { saturn: { n: 300, asOf: '2027-03', url } } }), 'saturn')).toMatchObject({ n: 300, asOf: '2027-03', name: 'science.nasa.gov' }); // prettier-ignore
    expect(solarMoons(policy({ moons: { saturn: { n: 5, asOf: '2019-03', url } } }), 'saturn')!.n).toBe(ours.n); // prettier-ignore
  });
  it('a mission gets its new state; a source must be a safe address', () => {
    const p = policy({ missions: { clipper: { state: 'active', now: 'Going round Jupiter.', asOf: '2030-05-01' } } }); // prettier-ignore
    const id = SPACE_MISSIONS[0]!.id;
    expect(spaceMissions(p)).toHaveLength(SPACE_MISSIONS.length);
    expect(spaceMissions(policy({ missions: { [id]: { state: 'ended', now: 'Over.', asOf: '2030-05-01' } } }))[0]).toMatchObject({ state: 'ended', now: 'Over.' }); // prettier-ignore
    expect(LearnPolicySchema.safeParse({ solar: { moons: { mars: { n: 2, asOf: '2027-01', url: 'javascript:alert(1)' } } } }).success).toBe(false); // prettier-ignore
  });
});

describe('space quizzes', () => {
  const bank = JSON.parse(readFileSync(join(import.meta.dirname, '../../../apps/web/public/learn/data/bank.json'), 'utf8')) as LearnBank; // prettier-ignore
  it('ten different questions with one right answer among four, the same for the same seed', () => {
    for (const quiz of Object.keys(SOLAR_QUIZZES) as LearnQuizId[])
      for (const level of Object.keys(LEARN_LEVELS) as LearnLevel[])
        for (let seed = 0; seed < 25; seed++) {
          const r = learnRound(bank, quiz, level, `s${seed}`);
          expect(r).toHaveLength(10);
          expect(new Set(r.map((q) => `${q.ask}${q.body ?? ''}${q.options}`)).size, `${quiz} ${level} ${seed}`).toBe(10);
          for (const q of r) {
            expect(new Set(q.options).size, q.ask).toBe(q.options.length);
            expect(q.options[q.right], q.ask).toBeTruthy();
            expect(q.why, q.ask).toBeTruthy();
          }
          expect(learnRound(bank, quiz, level, `s${seed}`)).toEqual(r);
        }
  }); // prettier-ignore
});
