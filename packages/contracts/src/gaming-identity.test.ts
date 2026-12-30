import { describe, expect, it } from 'vitest';
import {
  PLAYER_ID,
  competitiveScore,
  gamerNameKey,
  gamingNameIdeas,
  gamingNameProblem,
  playerIdFrom,
} from './index.js';

describe('gaming names', () => {
  it('compare without capitals, spaces and look-alike digits', () => {
    expect(gamerNameKey('Shadow Knight')).toBe(gamerNameKey('SHADOW_KN1GHT'));
  });
  it('refuse rude, reserved, blocked and mixed names', () => {
    expect(gamingNameProblem('ShadowKnight')).toBeNull();
    expect(gamingNameProblem('अर्जुन')).toBeNull();
    expect(gamingNameProblem('Admin 7')).toMatch(/reserved/);
    expect(gamingNameProblem('Samp C0nnect')).toMatch(/reserved/);
    expect(gamingNameProblem('Shаdow')).toMatch(/one alphabet/); // Cyrillic а
    expect(gamingNameProblem('Demo-Brand Fan', ['demobrand'])).toMatch(/allowed/);
  });
  it('gives ideas that could be taken as they are', () => {
    for (const from of ['ShadowKnight', 'x', '', 'Nova Player Number 1', 'अर्जुन'])
      for (const seed of [0, 5, 99]) {
        const ideas = gamingNameIdeas(from, seed);
        expect(ideas.length).toBeGreaterThan(3);
        for (const i of ideas) expect(gamingNameProblem(i)).toBeNull();
      }
  });
});
it('makes Player IDs without look-alike letters', () => {
  for (let i = 0; i < 250; i++)
    expect(playerIdFrom(new Uint8Array(8).map((_, j) => i + j))).toMatch(PLAYER_ID);
});
it('scores both ranks alike, from 0 to 1,000', () => {
  const r = (rank: number, progress: number) => ({ rank, progress });
  expect(competitiveScore(r(1, 0), r(1, 0))).toBe(0);
  expect(competitiveScore(r(10, 1), r(10, 1))).toBe(1000);
  expect(competitiveScore(r(5, 0.5), r(1, 0))).toBe(competitiveScore(r(1, 0), r(5, 0.5)));
});
