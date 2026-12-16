import { describe, expect, it } from 'vitest';
import { MODULES, menuForSide, navEntryOf, sideOf, tabsOf, unifiedMenu } from './modules';

const menu = unifiedMenu(MODULES, true);
const entries = (side: 'work' | 'social') =>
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
    // Only owner/admin tools may follow.
    for (const id of entries('work').slice(8))
      expect(['ai', 'admin', 'compliance', 'platform']).toContain(id);
  });

  it('Social opens on Home and holds the engagement entries', () => {
    expect(entries('social')).toEqual([
      'home',
      'feed',
      'team-status',
      'celebrations',
      'insights',
      'communities',
      'people',
      'files',
    ]);
  });

  it('every menu entry is on exactly one side and Client Inbox is on neither', () => {
    const listed = menu.filter((m) => !m.hidden).map((m) => m.id);
    for (const id of listed) {
      const n = Number(entries('work').includes(id)) + Number(entries('social').includes(id));
      expect(n, id).toBe(1);
    }
    expect([...entries('work'), ...entries('social')]).not.toContain('client-inbox');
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
    expect(sideOf('integrations')).toBe('work');
    expect(sideOf('home')).toBe('social');
    expect(sideOf('network-home')).toBe('social');
    expect(sideOf('content')).toBe('social');
    expect(sideOf('analytics')).toBe('social');
    expect(sideOf('files')).toBe('both');
    expect(sideOf('settings')).toBe('both');
    expect(sideOf('notifications')).toBe('both');
  });
});
