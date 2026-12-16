import { describe, expect, it } from 'vitest';
import {
  MYSPACE_WIDGETS,
  MySpacePrefsSchema,
  memoryWhen,
  moveMySpaceWidget,
  mySpaceFeedPath,
  mySpaceLayout,
} from './myspace.js';
import { HomePrefsSchema } from './home.js';

describe('MySpace layout', () => {
  it('shows every widget in the default order without prefs', () => {
    expect(mySpaceLayout(null).map((s) => s.id)).toEqual(MYSPACE_WIDGETS.map((w) => w.id));
  });

  it('puts pinned first, leaves hidden out and keeps new widgets in place', () => {
    const slots = mySpaceLayout({
      order: ['feed', 'stories'],
      hidden: ['games'],
      pinned: ['streaks', 'games'],
    });
    const ids = slots.map((s) => s.id);
    expect(ids[0]).toBe('streaks');
    expect(slots[0]!.pinned).toBe(true);
    expect(ids).not.toContain('games');
    expect(ids.filter((x) => x === 'streaks')).toHaveLength(1);
    // Saved order kept, missing ones joined after their default neighbour.
    expect(ids.indexOf('feed')).toBeLessThan(ids.indexOf('stories'));
    expect(ids).toHaveLength(MYSPACE_WIDGETS.length - 1);
  });

  it('moves a widget one step', () => {
    const order = moveMySpaceWidget(null, 'feed', -1);
    expect(order.indexOf('feed')).toBe(order.indexOf('mission') - 1);
    expect(moveMySpaceWidget(null, 'stories', -1)[0]).toBe('stories');
  });

  it('validates prefs inside Home prefs', () => {
    expect(
      HomePrefsSchema.safeParse({
        clock: '12h',
        theme: 'mood',
        autoNight: false,
        myspace: { hidden: ['feed'], density: 'compact', animations: false, feedTab: 'trending' },
      }).success,
    ).toBe(true);
    expect(MySpacePrefsSchema.safeParse({ hidden: ['crm'] }).success).toBe(false);
    expect(
      MySpacePrefsSchema.safeParse({ pinned: ['feed', 'games', 'radar', 'events', 'memories'] })
        .success,
    ).toBe(false);
  });

  it('maps feed tabs to the posts API', () => {
    expect(mySpaceFeedPath('/p', 'friends')).toBe('/p/feed?who=friends');
    expect(mySpaceFeedPath('/p', 'trending')).toBe('/p/discover?sort=trending');
    expect(mySpaceFeedPath('/p', 'for-you')).toBe('/p/feed');
  });
});

describe('memoryWhen', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  it('finds years, a month and a week back', () => {
    expect(memoryWhen(new Date('2025-12-16T22:00:00Z'), now)).toBe('1 year ago today');
    expect(memoryWhen(new Date('2023-12-16T01:00:00Z'), now)).toBe('3 years ago today');
    expect(memoryWhen(new Date('2026-11-16T05:00:00Z'), now)).toBe('1 month ago today');
    expect(memoryWhen(new Date('2026-12-09T05:00:00Z'), now)).toBe('1 week ago today');
    expect(memoryWhen(new Date('2026-12-10T05:00:00Z'), now)).toBeNull();
  });
});
