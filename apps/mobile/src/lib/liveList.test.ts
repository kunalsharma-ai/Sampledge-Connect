import { describe, expect, it } from 'vitest';
import { keepSame, oneAtATime } from './liveList';

const tick = () => new Promise((r) => setTimeout(r));

describe('live lists', () => {
  it('reads again once after a burst of changes, and always after the last one', async () => {
    let runs = 0;
    let release = () => undefined as void;
    const ask = oneAtATime(() => {
      runs++;
      return new Promise<void>((r) => (release = r));
    });
    for (let i = 0; i < 50; i++) ask();
    expect(runs).toBe(1);
    release();
    await tick();
    expect(runs).toBe(2);
    release();
    await tick();
    expect(runs).toBe(2);
    ask();
    expect(runs).toBe(3);
  });

  it('goes on after a failed read', async () => {
    let runs = 0;
    const ask = oneAtATime(async () => {
      runs++;
      throw new Error('closed');
    });
    ask();
    await tick();
    ask();
    await tick();
    expect(runs).toBe(2);
  });

  it('keeps unchanged items, and the list itself when nothing changed', () => {
    const id = (x: { id: string }) => x.id;
    const a = [
      { id: '1', text: 'a' },
      { id: '2', text: 'b' },
    ];
    expect(keepSame(a, structuredClone(a), id)).toBe(a);
    const next = keepSame(
      a,
      [
        { id: '3', text: 'c' },
        { id: '1', text: 'a' },
        { id: '2', text: 'edited' },
      ],
      id,
    );
    expect(next[1]).toBe(a[0]);
    expect(next[2]).toEqual({ id: '2', text: 'edited' });
    expect(keepSame(a, [structuredClone(a[1]!), structuredClone(a[0]!)], id)).toEqual([a[1], a[0]]);
  });
});
