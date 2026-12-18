import { describe, expect, it } from 'vitest';
import {
  MODULES,
  NETWORK_MODULES,
  accountOf,
  menuForSide,
  navEntryOf,
  settingsTabs,
  sideOf,
  tabsOf,
  unifiedMenu,
} from './modules';

const menu = unifiedMenu(MODULES, true);
const entries = (side: 'work' | 'social' | 'business') =>
  menuForSide(menu, side)
    .filter((m) => !m.hidden)
    .map((m) => m.id);

describe('Work | Social menu (docs/navigation.md)', () => {
  it('Work is the eight communication and productivity entries, Messages first', () => {
    expect(entries('work').slice(0, 8)).toEqual([
      'messages',
      'calls',
      'contacts',
      'channels',
      'meetings',
      'projects',
      'tasks',
      'approvals',
    ]);
    // Then the Brain & Skills Arena (docs/brain-arena.md).
    expect(entries('work')[8]).toBe('brain');
    // AI Assistant and the admin areas live in Settings; nothing else follows.
    for (const id of entries('work').slice(9)) expect(['platform']).toContain(id);
  });

  it('Social opens on Home and holds the engagement entries', () => {
    expect(entries('social')).toEqual([
      'home',
      'feed',
      'streaks',
      'avatar',
      'publishing',
      'team-status',
      'celebrations',
      'insights',
      'communities',
      'games',
      'people',
      'files',
    ]);
  });

  it('every menu entry is on exactly one side and Client Inbox is on neither', () => {
    const listed = menu.filter((m) => !m.hidden).map((m) => m.id);
    for (const id of listed) {
      const n =
        Number(entries('work').includes(id)) +
        Number(entries('social').includes(id)) +
        Number(entries('business').includes(id));
      expect(n, id).toBe(1);
    }
    expect([...entries('work'), ...entries('social'), ...entries('business')]).not.toContain(
      'client-inbox',
    );
  });

  it('Business is its own side, never inside Work (docs/business.md)', () => {
    expect(entries('business')).toEqual([
      'business-inbox',
      'crm',
      'campaigns',
      'broadcasts',
      'automation',
      'business-profile',
    ]);
    for (const id of entries('business')) {
      expect(entries('work')).not.toContain(id);
      expect(sideOf(id)).toBe('business');
    }
    // Who gets Business is an owner-only Settings tab.
    expect(navEntryOf('business-access')).toBe('settings');
  });

  it('in Work, Files and Recordings are tabs of Teams & Channels', () => {
    const work = menuForSide(menu, 'work');
    expect(navEntryOf('files', work)).toBe('channels');
    const tabs = tabsOf('channels', work, () => true).map((m) => m.id);
    expect(tabs).toEqual(['channels', 'files', 'recordings']);
    // In Social, Files is its own entry.
    expect(navEntryOf('files', menuForSide(menu, 'social'))).toBe('files');
  });

  it('a link to a section opens its side', () => {
    expect(sideOf('messages')).toBe('work');
    expect(sideOf('approvals')).toBe('work');
    expect(sideOf('integrations')).toBe('both');
    expect(sideOf('home')).toBe('social');
    expect(sideOf('network-home')).toBe('social');
    expect(sideOf('content')).toBe('social');
    expect(sideOf('analytics')).toBe('social');
    expect(sideOf('files')).toBe('both');
    expect(sideOf('settings')).toBe('both');
    expect(sideOf('notifications')).toBe('both');
  });
});

describe('One Settings area (docs/settings.md)', () => {
  const admin = [
    'ai',
    'admin',
    'integrations',
    'billing',
    'branding',
    'settings-recording',
    'compliance',
  ] as const;
  // Business access sits before Call recording (docs/business.md).
  const workspaceTabs = [...admin.slice(0, 5), 'business-access', ...admin.slice(5)];

  it('admin, billing, integrations, branding and compliance are Settings tabs, not menu entries', () => {
    for (const side of ['work', 'social'] as const)
      for (const id of admin) expect(entries(side), `${side} ${id}`).not.toContain(id);
    for (const id of admin) {
      expect(navEntryOf(id), id).toBe('settings');
      expect(sideOf(id), id).toBe('both');
    }
  });

  it('every Settings tab is grouped, and the workspace group keeps its access rules', () => {
    const groups = settingsTabs(MODULES);
    expect(groups.map((g) => g.group.id)).toEqual(['account', 'app', 'workspace', 'support']);
    const ws = groups.find((g) => g.group.id === 'workspace')!.tabs;
    expect(ws.map((m) => m.id)).toEqual([...workspaceTabs]);
    for (const m of ws) expect(!!m.ownerOnly || !!m.complianceOnly, m.id).toBe(true);
    expect(ws.find((m) => m.id === 'integrations')!.needs).toEqual(['integrations.manage']);
  });

  it('a person without workspace powers sees only their own settings', () => {
    const plain = MODULES.filter((m) => !m.ownerOnly && !m.complianceOnly && !m.platformOnly);
    expect(settingsTabs(plain).map((g) => g.group.id)).toEqual(['account', 'app', 'support']);
    expect(settingsTabs(NETWORK_MODULES).map((g) => g.group.id)).toEqual([
      'account',
      'app',
      'support',
    ]);
  });

  it('every settings tab id is a real section in both accounts where it is personal', () => {
    const personal = settingsTabs(MODULES)
      .filter((g) => g.group.id !== 'workspace')
      .flatMap((g) => g.tabs.map((m) => m.id));
    for (const id of personal)
      expect(
        NETWORK_MODULES.some((m) => m.id === id),
        id,
      ).toBe(true);
  });
});

describe('Recordings & transcripts (docs/call-records.md)', () => {
  it('is a tab of Calls on the Work side, in both accounts', () => {
    expect(navEntryOf('call-records')).toBe('calls');
    expect(sideOf('call-records')).toBe('work');
    expect(tabsOf('calls', MODULES, () => true).map((m) => m.id)).toEqual([
      'calls',
      'call-records',
    ]);
    expect(NETWORK_MODULES.some((m) => m.id === 'call-records')).toBe(true);
    // Kept by the organization: opens in the work account (network tokens are refused).
    expect(accountOf('call-records')).toBe('work');
  });
});
