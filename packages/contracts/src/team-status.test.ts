import { describe, expect, it } from 'vitest';
import {
  matchesTeamFilter,
  signedInToday,
  sortTeam,
  teamBucketOf,
  teamCounts,
} from './team-status.js';
import {
  mergeNotificationPrefs,
  DEFAULT_NOTIFICATION_PREFS,
  notificationCategoryOf,
} from './notification-prefs.js';
import type { PresenceView } from './presence.js';

const now = new Date(2026, 11, 10, 15, 0);
const v = (p: Partial<PresenceView>): PresenceView => ({
  userId: 'x',
  status: 'available',
  inCall: false,
  lastSeenAt: null,
  activeAt: null,
  ...p,
});

describe('team status', () => {
  it('buckets presence, call first', () => {
    expect(teamBucketOf(v({}))).toBe('available');
    expect(teamBucketOf(v({ status: 'busy', inCall: true }))).toBe('in_call');
    expect(teamBucketOf(v({ status: 'dnd' }))).toBe('busy');
    expect(teamBucketOf(v({ status: 'brb' }))).toBe('away');
    expect(teamBucketOf(v({ status: 'offline' }))).toBe('offline');
    expect(teamBucketOf(v({ status: null }))).toBe('hidden');
    expect(teamBucketOf(undefined)).toBe('hidden');
  });

  it('signed in today uses online or last seen today only', () => {
    expect(signedInToday(v({ status: 'away' }), now)).toBe(true);
    expect(
      signedInToday(
        v({ status: 'offline', lastSeenAt: new Date(2026, 11, 10, 9).toISOString() }),
        now,
      ),
    ).toBe(true);
    expect(
      signedInToday(
        v({ status: 'offline', lastSeenAt: new Date(2026, 11, 9, 23).toISOString() }),
        now,
      ),
    ).toBe(false);
    expect(signedInToday(v({ status: null }), now)).toBe(false);
  });

  it('counts every bucket', () => {
    const c = teamCounts(
      [
        v({}),
        v({ status: 'busy', inCall: true }),
        v({ status: 'away' }),
        v({ status: 'offline' }),
        v({ status: null }),
      ],
      now,
    );
    expect(c.total).toBe(5);
    expect(c.online).toBe(3);
    expect(c.signedInToday).toBe(3);
    expect(c.byBucket).toMatchObject({ available: 1, in_call: 1, away: 1, offline: 1, hidden: 1 });
  });

  it('filters and sorts most reachable first, favourites first', () => {
    const views: Record<string, PresenceView> = {
      a: v({ userId: 'a', status: 'offline' }),
      b: v({ userId: 'b' }),
      c: v({ userId: 'c' }),
    };
    const list = sortTeam(
      [
        { userId: 'a', displayName: 'Ann', favourite: true },
        { userId: 'b', displayName: 'Bob', favourite: false },
        { userId: 'c', displayName: 'Cid', favourite: true },
      ],
      (id) => views[id],
    );
    expect(list.map((m) => m.userId)).toEqual(['c', 'b', 'a']);
    expect(matchesTeamFilter({ favourite: false }, views.a, 'offline')).toBe(true);
    expect(matchesTeamFilter({ favourite: true }, views.a, 'favourites')).toBe(true);
  });
});

describe('online alert settings', () => {
  it('has its own category, push off by default', () => {
    expect(DEFAULT_NOTIFICATION_PREFS.categories.online).toMatchObject({
      push: false,
      inApp: true,
    });
    expect(notificationCategoryOf({ type: 'presence.online' })).toBe('online');
  });
  it('merges who and cooldown separately', () => {
    const p = mergeNotificationPrefs(DEFAULT_NOTIFICATION_PREFS, {
      onlineAlerts: { who: 'favourites' },
    });
    expect(p.onlineAlerts).toEqual({ who: 'favourites', cooldownMinutes: 60 });
  });
});
