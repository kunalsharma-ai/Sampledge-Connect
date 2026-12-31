import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_FEATURES,
  CONNECT_SECTIONS,
  PANEL_FEATURES,
  PanelNetworkSettingsSchema,
  PanelPersonSchema,
} from '@sampledge/contracts';
import { ROUTE_RULES } from '../entitlements/entitlements.interceptor.js';
import { memberRoute, panelRouteExists, routePath } from './panel-routes.js';
import { sectionsFor } from './panel-access.js';
import { stateOf, type StateFacts } from './panel-network.service.js';

const now = Date.parse('2027-01-31T00:00:00Z');
const at = (d: string) => new Date(`${d}T00:00:00Z`);
const adult: StateFacts = {
  audience: 'adult',
  active: true,
  noticeAt: null,
  optedOutAt: null,
  guardianConsentAt: null,
  joinedAt: null,
  leftAt: null,
  suspended: null,
  mergedInto: null,
  deletedAt: null,
  noticePanel: true,
  accounts: 1,
};
const state = (f: Partial<StateFacts>) => stateOf({ ...adult, ...f }, 14, now);

describe('who is listed in the Network', () => {
  it('lists an adult only after the notice and its waiting time', () => {
    expect(state({})).toBe('waiting');
    expect(state({ noticeAt: at('2027-01-20') })).toBe('waiting');
    expect(state({ noticeAt: at('2027-01-17') })).toBe('listed');
  });
  it('never lists by notice on a panel where members join themselves', () => {
    expect(state({ noticePanel: false, noticeAt: at('2027-01-01') })).toBe('waiting');
    expect(state({ noticePanel: false, joinedAt: at('2027-01-02') })).toBe('listed');
  });
  it('keeps an opt-out until the person joins later themselves', () => {
    const noticeAt = at('2027-01-01');
    expect(state({ noticeAt, optedOutAt: at('2027-01-05') })).toBe('left');
    expect(state({ noticeAt, leftAt: at('2027-01-20') })).toBe('left');
    expect(state({ optedOutAt: at('2027-01-05'), joinedAt: at('2027-01-06') })).toBe('listed');
    expect(state({ optedOutAt: at('2027-01-07'), joinedAt: at('2027-01-06') })).toBe('left');
  });
  it('keeps SampConnect closed for a teen until MADP switches it on, and then waits for a parent', () => {
    const joined = { noticeAt: at('2027-01-01'), joinedAt: at('2027-01-02') };
    const yes = { guardianConsentAt: at('2027-01-02') };
    expect(state({ audience: 'teen', ...joined, ...yes })).toBe('off');
    expect(state({ audience: 'teen', teenAccess: true, ...joined })).toBe('guardian');
    expect(state({ audience: 'teen', teenAccess: true, ...joined, ...yes })).toBe('teen');
  });
  it('closes accounts that are inactive, merged, without a panel or suspended', () => {
    const joinedAt = at('2027-01-02');
    expect(state({ joinedAt, active: false })).toBe('off');
    expect(state({ joinedAt, mergedInto: 'p2' })).toBe('off');
    expect(state({ joinedAt, accounts: 0 })).toBe('off');
    expect(state({ joinedAt, suspended: { at: joinedAt, reason: 'x', by: 'y' } })).toBe(
      'suspended',
    );
  });
});

describe('the sections', () => {
  const on = PanelNetworkSettingsSchema.parse({ enabled: true });
  const m = { state: 'listed', audience: 'adult', groups: [] as string[] } as const;
  it('has exactly the names that were asked for', () => {
    expect(CONNECT_SECTIONS.map((s) => s.label)).toEqual([
      'Messages',
      'Network',
      'LIVE NOW',
      'Community Posts',
      'Jobs',
      'My Space',
      'My Calendar',
      'My Journey',
      'Streaks & Rewards',
      'Rankings',
      'Rewards & Benefits',
      'Avatar Studio',
      'Celebration',
      'Insights',
      'Games',
      'Brain Arena',
      'Knowledge Hub',
      'My Notes',
      'Discovery Hub',
      'Language Universe',
    ]);
  });
  it('gives nothing while Connect is off, or before joining', () => {
    expect(
      sectionsFor(PanelNetworkSettingsSchema.parse({}), { ...m, groups: [], terms: true }),
    ).toEqual([]);
    expect(sectionsFor(on, { ...m, state: 'waiting', groups: [], terms: true })).toEqual([]);
  });
  it('follows the switches for everyone and for a group', () => {
    const s = {
      ...on,
      sectionsOff: ['games' as const],
      sectionsOffFor: { g2: ['insights' as const] },
    };
    expect(sectionsFor(s, { ...m, groups: [], terms: true })).toContain('insights');
    expect(sectionsFor(s, { ...m, groups: ['g2'], terms: true })).not.toContain('insights');
    expect(sectionsFor(s, { ...m, groups: [], terms: true })).not.toContain('games');
  });
  it('closes My Notes with the Knowledge Hub, and alone', () => {
    const off = (x: 'knowledge-hub' | 'my-notes') =>
      sectionsFor({ ...on, sectionsOff: [x] }, { ...m, groups: [], terms: true });
    expect(off('knowledge-hub')).not.toContain('my-notes');
    expect(off('my-notes')).toContain('knowledge-hub');
    expect(off('my-notes')).not.toContain('my-notes');
  });
  it('never gives a teen Network or Messages, whatever MADP sets', () => {
    const s = { ...on, teenSections: ['games' as const, 'messages' as const] };
    const teen = { audience: 'teen' as const, groups: [], terms: true };
    expect(sectionsFor(s, { state: 'off', ...teen })).toEqual([]);
    expect(sectionsFor(s, { state: 'guardian', ...teen })).toEqual([]);
    expect(sectionsFor(s, { state: 'teen', ...teen })).toEqual(['games']);
  });
});

describe('routes', () => {
  it('has no way to call, sign up, sign in with a password, post or invite', () => {
    for (const [m, p] of [
      ['GET', '/v1/calls/config'],
      ['GET', '/v1/calls/history'],
      ['POST', '/v1/conversations/c1/calls'],
      ['GET', '/v1/conversations/c1/calls/active'],
      ['GET', '/v1/call-records'],
      ['POST', '/v1/auth/register'],
      ['POST', '/v1/auth/login'],
      ['POST', '/v1/auth/password/forgot'],
      ['GET', '/v1/auth/social/start'],
      ['POST', '/v1/network/public/signup'],
      ['POST', '/v1/network/link'],
      ['POST', '/v1/uploads'],
      ['GET', '/v1/network/live'],
      ['GET', '/v1/connect/vibe'],
      ['POST', '/v1/network/invites'],
      ['POST', '/v1/network/posts'],
      ['POST', '/v1/network/communities'],
      ['POST', '/v1/games/rooms/r1/chat'],
      ['GET', '/v1/games/admin/overview'],
      ['GET', '/v1/platform/partners'],
      ['PUT', '/v1/partner/orgs/x'],
      ['POST', '/v1/safety/appeals/public'],
      ['GET', '/v1/conversations/c1/export'],
      ['PUT', '/v1/me/email'],
    ] as const)
      expect(panelRouteExists(m, p), `${m} ${p}`).toBe(false);
  });
  it('reads addresses the way the router does', () => {
    expect(routePath('/api/v1/conversations/?x=1')).toBe('/v1/conversations');
    expect(routePath('/api//v1//calls/config')).toBe('/v1/calls/config');
    expect(memberRoute('GET', '/v1/games/x%2f..%2fadmin')).toBeNull();
    expect(memberRoute('GET', '/v1/games/../calls')).toBeNull();
    expect(memberRoute('HEAD', '/v1/conversations')).not.toBeNull();
  });
});

describe('what MADP may send about a person', () => {
  const ok = {
    personId: 'p-1',
    displayName: 'Demo Person',
    audience: 'adult',
    accounts: [{ panel: 't2o', externalUserId: 'demo-1' }],
  };
  it('takes neutral group codes only, and no e-mail address as an id', () => {
    expect(PanelPersonSchema.safeParse({ ...ok, groups: ['g3'] }).success).toBe(true);
    expect(PanelPersonSchema.safeParse({ ...ok, groups: ['patients'] }).success).toBe(false);
    expect(PanelPersonSchema.safeParse({ ...ok, personId: 'a@example.invalid' }).success).toBe(
      false,
    );
  });
});

describe('features of the members', () => {
  it('every route open to them has its feature too, so nothing asks for a plan', () => {
    const missing = ROUTE_RULES.filter(
      (r) => typeof r.feature !== 'function' && memberRoute(r.method, r.path.replace(/:\w+/g, 'x')),
    ).flatMap((r) => [r.feature].flat().filter((f) => !PANEL_FEATURES.has(String(f))));
    expect(missing).toEqual([]);
    for (const f of BUILT_IN_FEATURES.filter((x) => /^personalisation\.app_/.test(x.key)))
      expect(PANEL_FEATURES.has(f.key), f.key).toBe(true);
  });
});
