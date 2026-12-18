import { describe, expect, it } from 'vitest';
import {
  SIDE_TRANSITION_MS,
  coverRadius,
  onSideTransition,
  playSideTransition,
  sparkles,
  type SideTransition,
} from './side-transition';

describe('side switch animation', () => {
  it('covers the whole screen from any tap point', () => {
    expect(coverRadius(0, 0, 300, 400)).toBe(500);
    expect(coverRadius(150, 200, 300, 400)).toBe(250);
    expect(coverRadius(290, 10, 300, 400)).toBeGreaterThanOrEqual(Math.hypot(290, 390) - 1);
  });

  it('stays short so it never feels slow', () => {
    for (const ms of Object.values(SIDE_TRANSITION_MS)) {
      expect(ms).toBeGreaterThanOrEqual(450);
      expect(ms).toBeLessThanOrEqual(750);
    }
  });

  it('lays sparkles out the same way every time, spread all round', () => {
    const a = sparkles();
    expect(a).toEqual(sparkles());
    expect(a).toHaveLength(18);
    expect(new Set(a.map((s) => Math.floor(s.angle / 90))).size).toBe(4);
  });

  it('tells listeners, with a fresh id per play and the tap point', () => {
    const got: SideTransition[] = [];
    const off = onSideTransition((t) => got.push(t));
    playSideTransition('social', { x: 10, y: 20 });
    playSideTransition('work', { x: 5, y: 6 });
    off();
    playSideTransition('social');
    expect(got.map((t) => t.to)).toEqual(['social', 'work']);
    expect(got[0]).toMatchObject({ x: 10, y: 20 });
    expect(got[1]!.id).toBeGreaterThan(got[0]!.id);
  });
});
