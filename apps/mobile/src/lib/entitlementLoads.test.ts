import { describe, expect, it, vi } from 'vitest';
import { keepEntitlementsFresh } from './entitlementLoads';

function fakeEngine(connectivity: string) {
  const subs: Record<string, ((v: unknown) => void)[]> = {};
  return {
    state: { connectivity },
    events: {
      on: (k: string, f: (v: unknown) => void) => {
        (subs[k] ??= []).push(f);
        return () => (subs[k] = subs[k]!.filter((x) => x !== f));
      },
    },
    emit: (k: string, v: unknown) => subs[k]?.forEach((f) => f(v)),
  };
}

describe('keepEntitlementsFresh', () => {
  it('asks again when the connection comes up, on each change, and stops when released', () => {
    const e = fakeEngine('offline');
    const load = vi.fn();
    const off = keepEntitlementsFresh(e as never, load);
    expect(load).toHaveBeenCalledTimes(1);
    e.emit('state', { connectivity: 'connecting' });
    expect(load).toHaveBeenCalledTimes(1);
    e.emit('state', { connectivity: 'online' });
    e.emit('state', { connectivity: 'online' });
    expect(load).toHaveBeenCalledTimes(2);
    e.emit('entitlements', {});
    expect(load).toHaveBeenCalledTimes(3);
    off();
    e.emit('entitlements', {});
    expect(load).toHaveBeenCalledTimes(3);
  });
});
