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
  withGamingCenter,
  unifiedMenu,
} from './modules';

const menu = unifiedMenu(MODULES, true);
const entries = (side: 'work' | 'social' | 'business') =>
  menuForSide(menu, side)
    .filter((m) => !m.hidden)
    .map((m) => m.id);

describe('Work | Social menu (docs/navigation.md)', () => {
  it('Work is the communication and productivity entries, Messages first', () => {
    expect(entries('work').slice(0, 13)).toEqual([
      'messages',
      'calls',
      'contacts',
      'team-status',
      'channels',
      'meetings',
      'projects',
      'tasks',
      'approvals',
      'analytics',
      'knowledge',
      'vault',
      'apps',
    ]);
    // AI Assistant and the admin areas live in Settings; nothing else follows.
    for (const id of entries('work').slice(13)) expect(['platform']).toContain(id);
  });

  it('Social opens on Home and holds the engagement entries', () => {
    expect(entries('social')).toEqual([
      'home',
      'my-calendy',
      'journey',
      'feed',
      'streaks',
      'rankings',
      'benefits',
      'avatar',
      'publishing',
      'celebrations',
      'insights',
      'communities',
      'games',
      'brain',
      'people',
      'live-now',
      'community-posts',
      'jobs',
      'voice',
      'reading',
      'my-notes',
      'learning',
      'languages',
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
      'bookings',
      'orders',
      'catalog',
      'campaigns',
      'broadcasts',
      'automation',
      'chatbot',
      'webchat',
      'business-reports',
      'loyalty',
      'business-integrations',
      'support-desk',
      'business-profile',
    ]);
    for (const id of entries('business')) {
      expect(entries('work')).not.toContain(id);
      expect(sideOf(id)).toBe('business');
    }
    // Who gets Business is an owner-only Settings tab.
    expect(navEntryOf('business-access')).toBe('settings');
  });

  it('Vault is its own Work entry, with Recordings as its tab, and never in Connect', () => {
    const work = menuForSide(menu, 'work');
    expect(tabsOf('vault', work, () => true).map((m) => m.id)).toEqual(['vault', 'recordings']);
    expect(tabsOf('channels', work, () => true)).toEqual([]);
    expect(entries('social')).not.toContain('vault');
    // Personal accounts have one too.
    expect(NETWORK_MODULES.map((m) => m.id)).toContain('vault');
    expect(accountOf('vault')).toBe('current');
  });

  it('Work Analytics is the one Work section for figures, and Insights has none of it', () => {
    const work = menuForSide(menu, 'work');
    expect(tabsOf('analytics', work, () => true).map((m) => m.id)).toEqual([]);
    expect(tabsOf('insights', menuForSide(menu, 'social'), () => true)).toEqual([]);
    expect(entries('social')).not.toContain('analytics');
    // A personal account has no work to show.
    const personal = NETWORK_MODULES.map((m) => m.id);
    expect(personal).not.toContain('analytics');
    expect(accountOf('analytics')).toBe('work');
  });

  it('a link to a section opens its side', () => {
    expect(sideOf('messages')).toBe('work');
    expect(sideOf('approvals')).toBe('work');
    expect(sideOf('team-status')).toBe('work');
    expect(sideOf('integrations')).toBe('both');
    expect(sideOf('home')).toBe('social');
    expect(sideOf('network-home')).toBe('social');
    expect(sideOf('content')).toBe('social');
    expect(sideOf('analytics')).toBe('work');
    expect(sideOf('insights')).toBe('social');
    expect(sideOf('vault')).toBe('work');
    expect(sideOf('recordings')).toBe('work');
    expect(sideOf('settings')).toBe('both');
    expect(sideOf('notifications')).toBe('both');
  });
});

describe('One Settings area (docs/settings.md)', () => {
  const admin = [
    'ai',
    'admin',
    'integrations',
    'apps-admin',
    'billing',
    'branding',
    'settings-recording',
    'compliance',
  ] as const;
  // Business access sits before Call recording (docs/business.md).
  const workspaceTabs = [...admin.slice(0, 6), 'business-access', ...admin.slice(6)];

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

describe('your own menu order (docs/navigation.md)', () => {
  const ids = (order: Parameters<typeof menuForSide>[2], list = menu) =>
    menuForSide(list, 'work', order)
      .filter((m) => !m.hidden)
      .map((m) => m.id);

  it('sorts only the side it was saved for and adds or removes nothing', () => {
    const order = { work: ['tasks', 'messages', 'calls'] };
    expect(ids(order).slice(0, 2)).toEqual(['tasks', 'approvals']);
    expect([...ids(order)].sort()).toEqual([...ids(null)].sort());
    expect(menuForSide(menu, 'social', order)).toEqual(menuForSide(menu, 'social'));
  });

  it('never brings back a section this person may not open', () => {
    const without = menu.filter((m) => m.id !== 'tasks');
    expect(ids({ work: ['tasks', 'calls'] }, without)).not.toContain('tasks');
  });

  it('wins over the console order', () => {
    const ranked = menu.map((m) => (m.id === 'approvals' ? { ...m, order: 1 } : m));
    expect(ids(null, ranked)[0]).toBe('approvals');
    const mine = ids(null).toReversed();
    expect(ids({ work: mine }, ranked)).toEqual(mine);
  });

  it('keeps MySpace in place in both accounts', () => {
    const net = menuForSide(NETWORK_MODULES, 'social', { social: ['feed', 'home', 'games'] });
    expect(net.slice(0, 1).map((m) => m.id)).toEqual(['feed']);
    expect(net.findIndex((m) => m.id === 'network-home')).toBeLessThan(
      net.findIndex((m) => m.id === 'games'),
    );
  });
});

describe('Gaming Center: one entry for both halves (docs/gaming-center.md)', () => {
  const pick = (...ids: string[]) => NETWORK_MODULES.filter((m) => ids.includes(m.id));

  it('lists it once, and keeps both sections reachable', () => {
    const list = withGamingCenter(pick('games', 'brain', 'people'));
    expect(list.filter((m) => !m.hidden && m.id !== 'people').map((m) => [m.id, m.label])).toEqual([
      ['games', 'Gaming Center'],
    ]);
    expect(navEntryOf('brain', list)).toBe('games');
    expect(tabsOf('brain', list, () => true)).toEqual([]);
    expect(withGamingCenter(list)).toEqual(list);
  });

  it('with only one half open, that one has the entry', () => {
    expect(withGamingCenter(pick('brain')).map((m) => [m.label, !!m.hidden])).toEqual([
      ['Gaming Center', false],
    ]);
    const locked = pick('games', 'brain').map((m) => ({ ...m, locked: m.id === 'games' }));
    expect(withGamingCenter(locked).filter((m) => !m.hidden)).toHaveLength(2);
  });
});
