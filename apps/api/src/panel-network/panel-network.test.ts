import { describe, expect, it } from 'vitest';
import {
  CONNECT_SECTIONS,
  PanelNetworkSettingsSchema,
  PanelPersonSchema,
} from '@sampledge/contracts';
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
  it('never lists a teen, with or without a guardian', () => {
    const joined = { noticeAt: at('2027-01-01'), joinedAt: at('2027-01-02') };
    expect(state({ audience: 'teen', ...joined })).toBe('guardian');
    expect(state({ audience: 'teen', ...joined, guardianConsentAt: at('2027-01-02') })).toBe(
      'teen',
    );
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

describe('the 16 sections', () => {
  const on = PanelNetworkSettingsSchema.parse({ enabled: true });
  const m = { state: 'listed', audience: 'adult', groups: [] as string[] } as const;
  it('has exactly the names that were asked for', () => {
    expect(CONNECT_SECTIONS.map((s) => s.label)).toEqual([
      'My Space',
      'My Calendar',
      'My Journey',
      'Live',
      'Vibe',
      'Streaks & Rewards',
      'Avatar Studio',
      'Publish',
      'Celebration',
      'Insights',
      'Communities',
      'Games',
      'Brain Arena',
      'Learning Hub',
      'Network',
      'Messages',
    ]);
  });
  it('gives nothing while Connect is off, or before joining', () => {
    expect(
      sectionsFor(PanelNetworkSettingsSchema.parse({}), { ...m, groups: [], host: false }),
    ).toEqual([]);
    expect(sectionsFor(on, { ...m, state: 'waiting', groups: [], host: false })).toEqual([]);
  });
  it('follows the switches for everyone and for a group', () => {
    const s = { ...on, sectionsOff: ['games' as const], sectionsOffFor: { g2: ['live' as const] } };
    expect(sectionsFor(s, { ...m, groups: [], host: false })).toContain('live');
    expect(sectionsFor(s, { ...m, groups: ['g2'], host: false })).not.toContain('live');
    expect(sectionsFor(s, { ...m, groups: [], host: false })).not.toContain('games');
  });
  it('never gives a teen Network or Messages, whatever MADP sets', () => {
    const s = { ...on, teenSections: ['games' as const, 'messages' as const, 'network' as const] };
    expect(sectionsFor(s, { state: 'teen', audience: 'teen', groups: [], host: false })).toEqual([
      'games',
    ]);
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
      ['POST', '/v1/network/invites'],
      ['POST', '/v1/network/posts'],
      ['POST', '/v1/network/statuses'],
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
  it('keeps going live for the hosts MADP names', () => {
    for (const [m, p] of [
      ['POST', '/v1/network/live'],
      ['POST', '/v1/network/live/l1/start'],
      ['POST', '/v1/network/live/events'],
      ['PUT', '/v1/network/live/l1/stage/request'],
    ] as const)
      expect(memberRoute(m, p)?.host, `${m} ${p}`).toBe(true);
    expect(memberRoute('POST', '/v1/network/live/l1/join')?.host).toBeUndefined();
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
