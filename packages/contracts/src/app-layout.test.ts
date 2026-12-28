import { describe, expect, it } from 'vitest';
import {
  APP_LAYOUT_SECTIONS,
  FULL_LAYOUT,
  SaveAppLayoutSchema,
  hiddenCount,
  withAppLayout,
} from './app-layout.js';
import type { MyEntitlements } from './entitlements.js';
import { sectionState } from './sections.js';

const mine = {
  features: {},
  sections: { games: { label: 'Play', order: 3, hidden: false } },
} as unknown as MyEntitlements;

describe('app layout', () => {
  it('hides only what was chosen and keeps the names and places the console set', () => {
    const r = withAppLayout(mine, { connect: true, hidden: ['games'] })!;
    expect(r.sections.games).toEqual({ label: 'Play', order: 3, hidden: true });
    expect(sectionState('tasks', r.features, r.sections.tasks)).toBe('shown');
    expect(mine.sections.games!.hidden).toBe(false);
    expect(withAppLayout(mine, { connect: true, hidden: [] })).toBe(mine);
  });

  it('leaves the whole Connect side out, and nothing of Work', () => {
    const r = withAppLayout(mine, { connect: false, hidden: [] })!;
    for (const s of APP_LAYOUT_SECTIONS)
      expect(!!r.sections[s.id]?.hidden, s.id).toBe(s.side === 'social');
  });

  it('never hides Messages or MySpace on their own, or something unknown', () => {
    for (const id of ['messages', 'home', 'nope'])
      expect(SaveAppLayoutSchema.safeParse({ ...FULL_LAYOUT, hidden: [id] }).success).toBe(false);
    expect(
      SaveAppLayoutSchema.parse({ ...FULL_LAYOUT, hidden: ['games', 'games'] }).hidden,
    ).toEqual(['games']);
  });

  it('counts a hidden Connect side once per section', () => {
    const connect = APP_LAYOUT_SECTIONS.filter((s) => s.side === 'social').length;
    expect(hiddenCount({ open: true, connect: false, hidden: ['games', 'tasks'] })).toBe(
      connect + 1,
    );
    expect(hiddenCount(FULL_LAYOUT)).toBe(0);
  });
});
