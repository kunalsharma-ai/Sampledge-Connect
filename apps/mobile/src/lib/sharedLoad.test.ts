import { describe, expect, it, vi } from 'vitest';
import { sharedLoad } from './sharedLoad';

const tick = () => new Promise((r) => setTimeout(r));

describe('sharedLoad', () => {
  it('loads once for many readers, tells them all, and stops with the last one', async () => {
    const engine = {};
    let change = () => undefined as void;
    const stop = vi.fn();
    const load = vi.fn(async () => load.mock.calls.length);
    const shared = sharedLoad<object, number>({
      load,
      watch: (_, reload) => {
        change = reload;
        reload();
        return stop;
      },
    });
    const a = vi.fn();
    const b = vi.fn();
    const offA = shared.subscribe(engine, a);
    const offB = shared.subscribe(engine, b);
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    expect([a.mock.calls.length, b.mock.calls.length, shared.get(engine)]).toEqual([1, 1, 1]);
    change();
    await tick();
    expect(shared.get(engine)).toBe(2);
    offA();
    expect(stop).not.toHaveBeenCalled();
    offB();
    expect(stop).toHaveBeenCalledTimes(1);
    // The next reader has the last answer at once, and it is asked again.
    shared.subscribe(engine, a);
    expect(shared.get(engine)).toBe(2);
    expect(load).toHaveBeenCalledTimes(3);
    expect(shared.get({})).toBeNull();
  });

  it('never lets a slow older answer replace a newer one', async () => {
    const answers: ((v: string) => void)[] = [];
    const engine = {};
    const shared = sharedLoad<object, string>({
      load: () => new Promise((r) => answers.push(r)),
      watch: (_, reload) => (reload(), () => undefined),
    });
    shared.subscribe(engine, () => undefined);
    shared.reload(engine);
    answers[1]!('new');
    answers[0]!('old');
    await tick();
    expect(shared.get(engine)).toBe('new');
  });
});
