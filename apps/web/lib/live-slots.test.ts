import { describe, expect, it } from 'vitest';
import { LiveSlots } from './live-slots';

describe('avatars that move at once', () => {
  const make = (most: number) => {
    const slots = new LiveSlots(() => most);
    const on = new Set<string>();
    const join = (id: string, tapped = false) =>
      slots.join({ tapped, set: (x) => void (x ? on.add(id) : on.delete(id)) });
    return { on, join };
  };
  it('never lets more move than allowed, and the next one follows when one leaves', () => {
    const { on, join } = make(2);
    const leave = join('a');
    join('b');
    join('c');
    expect([...on]).toEqual(['a', 'b']);
    leave();
    expect([...on].sort()).toEqual(['b', 'c']);
  });
  it('gives the place to what was tapped last', () => {
    const { on, join } = make(1);
    join('a');
    const leave = join('b', true);
    expect([...on]).toEqual(['b']);
    join('c', true);
    expect([...on]).toEqual(['c']);
    leave();
    expect([...on]).toEqual(['c']);
  });
});
