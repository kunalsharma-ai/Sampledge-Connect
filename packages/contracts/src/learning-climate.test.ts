import { describe, expect, it } from 'vitest';
import {
  CLIMATE_FROM, CLIMATE_ICE, CLIMATE_ICE_FROM, CLIMATE_MODES, CLIMATE_SEA_STEPS, CLIMATE_SEA_TOP, CLIMATE_SOURCES,
  CLIMATE_THINGS, CLIMATE_WARMER, climateMetres, climateSeaStep,
} from './learning-climate.js'; // prettier-ignore

describe('Climate Explorer', () => {
  it('has things of every kind, each with facts and a source, and every source is used', () => {
    expect(new Set(CLIMATE_THINGS.map((t) => t.id)).size).toBe(CLIMATE_THINGS.length);
    for (const m of CLIMATE_MODES)
      expect(CLIMATE_THINGS.filter((t) => t.mode === m).length).toBeGreaterThan(1);
    const used = new Set([
      ...CLIMATE_THINGS.flatMap((t) => t.facts.map((f) => f.src)),
      ...CLIMATE_SEA_STEPS.map((s) => s[2]),
    ]);
    expect(Object.keys(CLIMATE_SOURCES).filter((s) => !used.has(s as never))).toEqual([]);
    for (const t of CLIMATE_THINGS) expect(t.facts.length, t.id).toBeGreaterThan(0);
  });
  it('names only places that lie inside the piece of coast that is shown', () => {
    for (const t of CLIMATE_THINGS.filter((x) => x.mode === 'sea')) {
      const wide = t.tall! / Math.cos((t.at![0] * Math.PI) / 180);
      for (const [name, lat, lon] of t.names!) {
        expect(Math.abs(lat - t.at![0]), name).toBeLessThan(t.tall! / 2);
        expect(Math.abs(lon - t.at![1]), name).toBeLessThan(wide / 2);
      }
    }
  });
  it('raises the sea slowly first, and says what each height would take', () => {
    expect([climateMetres(0), climateMetres(1)]).toEqual([0, CLIMATE_SEA_TOP]);
    expect(climateMetres(0.25)).toBeLessThan(1.2);
    expect(climateSeaStep(0)[1]).toContain('today');
    expect(climateSeaStep(0.6)[2]).toBe('ipcc');
    expect(climateSeaStep(7)[2]).toBe('greenland');
    expect(climateSeaStep(70)[2]).toBe('allice');
    const m = CLIMATE_SEA_STEPS.map((s) => s[0]);
    expect(m).toEqual([...m].sort((a, b) => a - b));
  });
  it('has the measured years: 2024 the warmest, 2012 with the least ice', () => {
    expect(CLIMATE_FROM + CLIMATE_WARMER.indexOf(Math.max(...CLIMATE_WARMER) as never)).toBe(2024);
    expect(CLIMATE_ICE_FROM + CLIMATE_ICE.indexOf(Math.min(...CLIMATE_ICE) as never)).toBe(2012);
    // NSIDC gives 4.38 million square kilometres for September 2024.
    expect(Math.abs(CLIMATE_ICE[2024 - CLIMATE_ICE_FROM]! - 4.38)).toBeLessThan(0.1);
  });
});
