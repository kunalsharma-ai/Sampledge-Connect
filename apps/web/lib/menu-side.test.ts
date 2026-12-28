import { beforeEach, describe, expect, it, vi } from 'vitest';

const workplace = vi.hoisted(() => ({ on: false }));
vi.mock('./workplace', () => ({ isWorkplace: () => workplace.on, openedFrom: () => null }));

/** The same browser holds the full app and SampCrew's workplace view, so they share the remembered side. */
describe('menu side', () => {
  beforeEach(() => {
    vi.resetModules();
    const store = new Map<string, string>([['sampconnect.menuSide', 'social']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });

  it('opens the side the person used last in the full app', async () => {
    workplace.on = false;
    const m = await import('./menu-side');
    m.initMenuSide('u1');
    expect(m.getMenuSide()).toBe('social');
  });

  it('has no Connect side in the workplace view, and leaves the full app its choice', async () => {
    workplace.on = true;
    const m = await import('./menu-side');
    m.initMenuSide('u1');
    expect(m.getMenuSide()).toBe('work');
    m.initMenuSide('u1', 'social');
    m.setMenuSide('social');
    expect(m.getMenuSide()).toBe('work');
    expect(localStorage.getItem('sampconnect.menuSide')).toBe('social');
  });
});
