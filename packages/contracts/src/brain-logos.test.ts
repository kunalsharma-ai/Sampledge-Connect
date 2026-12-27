import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOGO_ART } from './brain-logo-art.js';
import { LOGO_BRANDS, LOGO_DECOYS, LOGO_TOPICS } from './brain-logo-data.js';
import { LOGO_BRAIN_RULES, logoMark } from './brain-logos.js';
import { nearly, type PuzzleState } from './brain-kit.js';
import { STREAK_TARGET, geoRules } from './brain-geo.js';
import { DIFFICULTIES } from './games-solo.js';
import { replaySolo } from './games-hub.js';

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');

const files = join(__dirname, '../../../apps/web/public/logos');

describe('Logo Challenge brands', () => {
  it('has a drawing and an ink map for every brand', () => {
    expect(new Set(LOGO_BRANDS.map((b) => b.slug)).size).toBe(LOGO_BRANDS.length);
    for (const b of LOGO_BRANDS) {
      expect(LOGO_ART[b.slug], b.slug).toMatch(/^[0-9A-F]{6}\d{36}$/);
      const svg = readFileSync(join(files, `${b.slug}.svg`), 'utf8');
      expect(svg, b.slug).toContain(`fill="#${LOGO_ART[b.slug]!.slice(0, 6)}"`);
      expect(existsSync(join(files, `${b.slug}.svg`))).toBe(true);
    }
    expect(Object.keys(LOGO_ART).length).toBe(LOGO_BRANDS.length);
  });

  it('never names the brand in its own clues', () => {
    for (const b of LOGO_BRANDS) {
      expect(b.fact && b.look && [1, 2, 3].includes(b.fame), b.slug).toBeTruthy();
      for (const text of [b.look, b.fact])
        for (const n of b.accepts.filter((x) => plain(x).length > 3))
          expect(plain(text).includes(plain(n)), `${b.name}: ${text}`).toBe(false);
    }
  });

  it('has no two brands that a typed name could mean', () => {
    const names = LOGO_BRANDS.flatMap((b) => b.accepts.map((n) => [plain(n), b.slug] as const));
    for (const [n, slug] of names)
      for (const [m, other] of names)
        if (slug !== other) expect(n === m, `${n} / ${other}`).toBe(false);
    for (const t of LOGO_TOPICS)
      for (const d of LOGO_DECOYS[t.id])
        expect(
          LOGO_BRANDS.some((b) => b.topic === t.id && b.name === d),
          d,
        ).toBe(false);
  });

  it('puts pale logos on a dark card', () => {
    expect(logoMark('snapchat').bg).toBe('#0F172A');
    expect(logoMark('facebook').bg).toBe('#FFFFFF');
  });
});

describe('typing slips', () => {
  it('forgives small slips only', () => {
    expect(nearly('starbucks', 'starbuks')).toBe(true);
    expect(nearly('nike', 'nikee')).toBe(false);
    expect(nearly('tesla', 'toyota')).toBe(false);
  });
});

const play = (id: string, d: (typeof DIFFICULTIES)[number], seed: number, wrong = false) => {
  const rules = LOGO_BRAIN_RULES[id]!;
  let s = rules.create(seed, d) as PuzzleState;
  const log: Record<string, unknown>[] = [];
  let t = 0;
  while (s.phase !== 'over' && log.length < 300) {
    const it = s.items[s.i]!;
    t += 900;
    const a =
      s.cfg.totalMs && t >= s.cfg.totalMs
        ? { end: true, t }
        : s.phase === 'review'
          ? { next: true, t }
          : it.kind === 'text'
            ? { text: wrong ? 'zzzz' : (it.answer as string[])[0]!, t }
            : {
                answer: wrong
                  ? ((it.answer as number) + 1) % it.options!.length
                  : (it.answer as number),
                t,
              };
    log.push(a);
    s = rules.apply(s, a) as PuzzleState;
  }
  return { rules, s, log };
};

describe('Logo Challenge games', () => {
  for (const id of Object.keys(LOGO_BRAIN_RULES))
    it(`${id}: every level can be won, lost and replayed`, () => {
      for (const d of DIFFICULTIES) {
        const good = play(id, d, 77);
        expect(good.rules.status(good.s), `${id} ${d}`).toMatchObject({ done: true, won: true });
        const again = replaySolo(id, 77, d, good.log);
        expect(again.status.score).toBe(good.rules.status(good.s).score);
        const bad = play(id, d, 78, true);
        expect(bad.rules.status(bad.s)).toMatchObject({ done: true, won: false });
      }
    });

  it('keeps enough of a logo in sight and never repeats a brand or an option', () => {
    for (const id of ['brain-logo/hidden', 'brain-logo/missing', 'brain-logo/mixed'])
      for (const d of DIFFICULTIES)
        for (let seed = 1; seed < 25; seed++) {
          const s = LOGO_BRAIN_RULES[id]!.create(seed, d) as PuzzleState;
          expect(new Set(s.items.map((i) => i.explain)).size).toBe(s.items.length);
          for (const it of s.items) {
            const labels = it.options!.map((o) => o.label);
            expect(new Set(labels).size, labels.join()).toBe(labels.length);
            const m = it.view.mark;
            if (m?.cover) {
              const ink = [...LOGO_ART[m.src.slice(7, -4)]!.slice(6)].map(Number);
              const all = ink.reduce((a, b) => a + b, 0);
              const open = ink.reduce((a, b, i) => a + (m.cover!.cells.includes(i) ? 0 : b), 0);
              expect(open / all).toBeGreaterThan(0.15);
              expect(open).toBeLessThan(all);
            }
            if (m?.gaps) expect(m.gaps.length).toBeGreaterThan(0);
          }
        }
  });
});

describe('Guess the Flag: typed and streak', () => {
  it('asks for typing on every level', () => {
    const r = geoRules('brain-flag-guess', 'type');
    for (const d of DIFFICULTIES)
      expect(r.create(5, d).qs.every((q) => q.input === 'text' && q.show.flag)).toBe(true);
  });

  it('ends a streak run at the first mistake and counts only what was reached', () => {
    const r = geoRules('brain-flag-guess', 'streak');
    let s = r.create(9, 'easy');
    let t = 0;
    for (let k = 0; k < STREAK_TARGET('easy'); k++) {
      s = r.apply(s, { pick: s.qs[s.i]!.answer, t: (t += 1000) });
      s = r.apply(s, { next: true, t: (t += 300) });
    }
    const q = s.qs[s.i]!;
    s = r.apply(s, { pick: ((q.answer as number) + 1) % q.options!.length, t: (t += 1000) });
    expect(r.status(s)).toMatchObject({ done: true, won: true });
    expect(s.qs.length).toBe(STREAK_TARGET('easy') + 1);
  });
});
