import { describe, expect, it } from 'vitest';
import { BUILT_IN_FEATURES } from '@sampledge/contracts';
import {
  resolveAll,
  resolveFeature,
  windowFor,
  type CatalogueEntry,
  type Distribution,
} from './resolve.js';

const cat: CatalogueEntry[] = BUILT_IN_FEATURES.map((f) => ({
  ...f,
  rollout: 'live',
  addOnPrice: null,
}));
const get = (key: string) => cat.find((f) => f.key === key)!;
const none = { plan: null, addOns: [], platform: [], workspace: [] };

describe('entitlement rules', () => {
  it('leaves everything on and unlimited without a plan (Business stays off)', () => {
    const all = resolveAll(cat, none);
    const [business, rest] = [
      Object.entries(all).filter(([k]) => k.startsWith('business.')),
      Object.entries(all).filter(([k]) => !k.startsWith('business.')),
    ];
    expect(rest.every(([, r]) => r.access === 'on' && r.limits.length === 0)).toBe(true);
    // Business is off until a plan or the console turns it on (docs/business.md).
    expect(business.length).toBeGreaterThan(1);
    expect(business.every(([, r]) => r.access === 'off')).toBe(true);
    const on = { access: 'on', limits: [], allow: null };
    const turned = resolveAll(cat, {
      ...none,
      platform: [{ 'business.hub': on, 'business.crm': on }],
    });
    expect(turned['business.crm']!.access).toBe('on');
    expect(turned['business.inbox']!.access).toBe('off');
    // A module follows the Business switch.
    const noHub = resolveAll(cat, { ...none, platform: [{ 'business.crm': on }] });
    expect(noHub['business.crm']!.access).toBe('off');
  });

  it('applies a plan’s access and limits', () => {
    const r = resolveFeature(get('calls.video'), {
      ...none,
      plan: { 'calls.video': { access: 'on', limits: [{ period: 'month', amount: 20 }] } },
    });
    expect(r.access).toBe('on');
    expect(r.limits).toEqual([
      { unit: 'uses', period: 'month', days: null, amount: 20, scope: 'member' },
    ]);
    const locked = resolveFeature(get('ai.assistant'), {
      ...none,
      plan: { 'ai.assistant': { access: 'locked' } },
    });
    expect(locked).toMatchObject({ access: 'locked', reason: 'plan' });
  });

  it('add-ons unlock and add to matching limits', () => {
    const r = resolveFeature(get('calls.video'), {
      ...none,
      plan: { 'calls.video': { access: 'locked', limits: [{ period: 'month', amount: 10 }] } },
      addOns: [
        {
          quantity: 2,
          rules: { 'calls.video': { access: 'on', limits: [{ period: 'month', amount: 5 }] } },
        },
      ],
    });
    expect(r.access).toBe('on');
    expect(r.limits[0]!.amount).toBe(20);
  });

  it('super admin overrides replace, workspace owners only narrow', () => {
    const plan = { 'calls.voice': { access: 'locked' } };
    const granted = resolveFeature(get('calls.voice'), {
      ...none,
      plan,
      platform: [{ 'calls.voice': { access: 'on' } }],
    });
    expect(granted.access).toBe('on');
    const widened = resolveFeature(get('calls.voice'), {
      ...none,
      plan,
      workspace: [{ 'calls.voice': { access: 'on' } }],
    });
    expect(widened.access).toBe('locked');
    const narrowed = resolveFeature(get('calls.voice'), {
      ...none,
      workspace: [{ 'calls.voice': { access: 'off', limits: [{ period: 'day', amount: 3 }] } }],
    });
    expect(narrowed).toMatchObject({ access: 'off', reason: 'workspace' });
    expect(narrowed.limits).toHaveLength(1);
  });

  it('distribution: person beats group beats role, never beyond the allocation', () => {
    const role = { 'calls.video': { access: 'off' } };
    const d = (x: Partial<Distribution>) => ({ role, groups: [], member: null, ...x });
    // Role takes it away.
    expect(resolveFeature(get('calls.video'), { ...none, distribution: d({}) })).toMatchObject({
      access: 'off',
      reason: 'workspace',
    });
    // A group gives it back; several groups give the most generous.
    const viaGroup = resolveFeature(get('calls.video'), {
      ...none,
      distribution: d({
        groups: [
          { 'calls.video': { access: 'off' } },
          { 'calls.video': { access: 'on', limits: [{ period: 'day', amount: 5 }] } },
        ],
      }),
    });
    expect(viaGroup.access).toBe('on');
    expect(viaGroup.limits).toHaveLength(1);
    // The person's own rule wins over groups.
    expect(
      resolveFeature(get('calls.video'), {
        ...none,
        distribution: d({
          groups: [{ 'calls.video': { access: 'on' } }],
          member: { 'calls.video': { access: 'off' } },
        }),
      }).access,
    ).toBe('off');
    // Giving a person something SampConnect locked for the workspace changes nothing.
    const clamped = resolveFeature(get('calls.video'), {
      ...none,
      platform: [{ 'calls.video': { access: 'locked', limits: [] } }],
      distribution: d({ member: { 'calls.video': { access: 'on' } } }),
    });
    expect(clamped.access).toBe('locked');
    // The allocation's limits always stay on top of the person's own.
    const limited = resolveFeature(get('calls.video'), {
      ...none,
      platform: [{ 'calls.video': { access: 'on', limits: [{ period: 'month', amount: 10 }] } }],
      distribution: d({ member: { 'calls.video': { access: 'on' } } }),
    });
    expect(limited.limits.map((l) => l.amount)).toEqual([10]);
  });

  it('choice lists: plans set them, owners intersect', () => {
    const r = resolveFeature(get('games.library'), {
      ...none,
      plan: { 'games.library': { allow: ['chess', 'ludo'] } },
      workspace: [{ 'games.library': { allow: ['chess', 'carrom'] } }],
    });
    expect(r.allow).toEqual(['chess']);
  });

  it('looks are in every plan, but a rule for one workspace still counts', () => {
    const icons = get('personalisation.app_icons');
    const plan = { 'personalisation.app_icons': { access: 'locked', allow: ['classic'] } };
    expect(resolveFeature(icons, { ...none, plan })).toMatchObject({ access: 'on', allow: null });
    const off = { 'personalisation.app_icons': { access: 'off' } };
    expect(resolveFeature(icons, { ...none, plan, platform: [off] }).access).toBe('off');
  });

  it('switching a feature off everywhere wins over any plan', () => {
    const f = { ...get('social.posts'), rollout: 'off' as const };
    expect(
      resolveFeature(f, { ...none, plan: { 'social.posts': { access: 'on' } } }),
    ).toMatchObject({
      access: 'off',
      reason: 'rollout',
    });
  });

  it('a mandatory feature can’t be narrowed by the workspace, but the console still decides', () => {
    const f = { ...get('calls.voice'), mandatory: true };
    const distribution: Distribution = {
      role: { 'calls.voice': { access: 'off' } },
      groups: [],
      member: { 'calls.voice': { access: 'off' } },
    };
    expect(resolveFeature(f, { ...none, distribution }).access).toBe('on');
    expect(
      resolveFeature(f, {
        ...none,
        platform: [{ 'calls.voice': { access: 'off', limits: [] } }],
        distribution,
      }).access,
    ).toBe('off');
  });

  it('a hidden feature stays usable by its rule and carries the mark for the apps', () => {
    const f = { ...get('messaging.polls'), hidden: true };
    expect(resolveFeature(f, none)).toMatchObject({ access: 'on', hidden: true });
    expect(resolveFeature(get('messaging.polls'), none).hidden).toBeUndefined();
  });

  it('a feature follows what it depends on', () => {
    const all = resolveAll(cat, { ...none, plan: { 'messaging.chat': { access: 'locked' } } });
    expect(all['messaging.groups']).toMatchObject({ access: 'locked', reason: 'dependency' });
  });

  it('ignores limits in a unit the feature can’t count', () => {
    const r = resolveFeature(get('social.posts'), {
      ...none,
      plan: { 'social.posts': { limits: [{ unit: 'minutes', period: 'day', amount: 1 }] } },
    });
    expect(r.limits).toEqual([]);
  });
});

describe('usage windows', () => {
  const now = new Date('2026-12-10T19:00:00Z'); // a Thursday
  it('day, week (from Monday), month and custom', () => {
    expect(windowFor('day', null, now).key).toBe('day:2026-12-10');
    const w = windowFor('week', null, now);
    expect(w.key).toBe('week:2026-12-07');
    expect(w.end.toISOString()).toBe('2026-12-14T00:00:00.000Z');
    const m = windowFor('month', null, now);
    expect(m.key).toBe('month:2026-12');
    expect(m.end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    const c = windowFor('custom', 14, now);
    expect(c.key.startsWith('d14:')).toBe(true);
    expect(c.end.getTime() - c.start.getTime()).toBe(14 * 86_400_000);
    expect(c.start <= now && now < c.end).toBe(true);
  });
});
