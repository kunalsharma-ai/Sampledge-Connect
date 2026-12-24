import { describe, expect, it } from 'vitest';
import {
  changesBetween,
  restored,
  stable,
  valueFields,
  withPlan,
  type ConfigState,
  type PlanState,
} from './config-state.js';

const plan = (x: Partial<PlanState> = {}): PlanState => ({
  name: 'Pro',
  audience: 'workspace',
  isDefault: false,
  highlight: null,
  color: null,
  rules: {},
  ...x,
});
const state = (x: Partial<ConfigState> = {}): ConfigState => ({
  plans: {},
  features: {},
  menus: [],
  content: {},
  storage: {},
  signup: { workspaceSignup: false },
  healthAlerts: {},
  permissions: {},
  safety: {},
  ...x,
});

describe('going back', () => {
  it('keeps settings that did not exist when the version was saved', () => {
    const live = state({ content: { limits: { text: 1, fresh: 5 }, formats: ['photo'] } });
    const old = state({ content: { limits: { text: 9 }, formats: ['photo', 'reel'] } });
    expect(restored(live, old, ['content']).state.content).toEqual({
      limits: { text: 9, fresh: 5 },
      formats: ['photo', 'reel'],
    });
  });

  it('never leaves an audience without its default plan, or with two', () => {
    const live = state({ plans: { a: plan({ isDefault: true }), b: plan() } });
    // The default then was a plan that is gone now.
    const gone = state({ plans: { a: plan(), c: plan({ isDefault: true, name: 'Old' }) } });
    const r = restored(live, gone, ['plans']);
    expect(r.state.plans.a!.isDefault).toBe(true);
    expect(r.missing.plans).toEqual(['Old']);
    const other = state({ plans: { b: plan({ isDefault: true }) } });
    const s = restored(live, other, ['plans']).state.plans;
    expect([s.a!.isDefault, s.b!.isDefault]).toEqual([false, true]);
  });

  it('only touches the parts asked for', () => {
    const live = state();
    const old = state({ signup: { workspaceSignup: true }, storage: { workspaceBytes: 1 } });
    expect(changesBetween(live, restored(live, old, ['storage']).state).map((c) => c.part)).toEqual(
      ['storage'],
    );
  });
});

it('one default plan per audience', () => {
  const out = withPlan(
    { a: plan({ isDefault: true }), p: plan({ audience: 'personal', isDefault: true }) },
    'b',
    plan({ isDefault: true }),
  );
  expect([out.a!.isDefault, out.b!.isDefault, out.p!.isDefault]).toEqual([false, true, true]);
});

it('compares by value, not by the order of fields', () => {
  expect(stable({ a: 1, b: { c: 2, d: 3 } })).toBe(stable({ b: { d: 3, c: 2 }, a: 1 }));
});

it('says what a value was in words', () => {
  expect(
    valueFields(
      { workspaceBytes: 1024 ** 3, on: true, recipients: null },
      { workspaceBytes: null, on: false, recipients: ['u1', 'u2'] },
    ),
  ).toEqual([
    { field: 'Workspace bytes', before: '1 GB', after: 'No limit' },
    { field: 'On', before: 'On', after: 'Off' },
    { field: 'Recipients', before: 'Every admin', after: '2 chosen' },
  ]);
});
