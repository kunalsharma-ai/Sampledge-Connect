import { describe, expect, it } from 'vitest';
import { GEAR_3D, GEAR_SLOTS, MOVES_3D } from '@sampledge/contracts';
import { EFFECTS } from './effects';
import { gearMakers } from './gear';
import { MOVES, moveAt } from './moves';

describe('3D powers, moves and effects', () => {
  it('can make everything on the shelves', () => {
    for (const slot of GEAR_SLOTS)
      expect([...gearMakers(slot)].sort()).toEqual(GEAR_3D[slot].map((g) => g.id).sort());
    expect(Object.keys(MOVES).sort()).toEqual(MOVES_3D.map((m) => m.id).sort());
  });

  it('ends every move where it begins, so it can play round and round', () => {
    const numbers = (x: unknown): number[] =>
      typeof x === 'number'
        ? [x]
        : x && typeof x === 'object'
          ? Object.values(x).flatMap(numbers)
          : [];
    for (const { id } of MOVES_3D) {
      const [a, b] = [numbers(moveAt(id, 0)), numbers(moveAt(id, 0.99999))];
      expect(a.length, id).toBe(b.length);
      a.forEach((v, i) => expect(Math.abs(v - b[i]!), id).toBeLessThan(0.02));
      expect(a.every(Number.isFinite), id).toBe(true);
    }
  });

  it('has whole colour matrices', () => {
    for (const e of EFFECTS) if (e.matrix) expect(e.matrix, e.id).toHaveLength(20);
  });
});
