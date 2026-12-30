import { describe, expect, it } from 'vitest';
import {
  MYSPACE_WIDGETS,
  MySpacePrefsSchema,
  memoryWhen,
  moveMySpaceWidget,
  mySpaceFeedPath,
  mySpaceLayout,
  RADAR_ME_SIZE,
  RADAR_RINGS,
  RADAR_RING_CAPS,
  RADAR_SWEEP_S,
  radarPing,
  radarPlacement,
  radarPrimaryRel,
  type RadarPerson,
  type RadarRelation,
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

describe('radar', () => {
  const person = (i: number, ring: 1 | 2 | 3, rels: RadarRelation[]): RadarPerson => ({
    person: { userId: `u${i}`, displayName: `P${i}`, handle: `p${i}`, avatarUrl: null },
    rels,
    ring,
    active: null,
  });

  it('caps each ring and counts the rest as more', () => {
    const people = [
      ...Array.from({ length: 10 }, (_, i) => person(i, 1, ['friend'])),
      ...Array.from({ length: 3 }, (_, i) => person(100 + i, 3, ['follower'])),
    ];
    const { placed, more } = radarPlacement(people);
    expect(placed.filter((x) => x.p.ring === 1)).toHaveLength(RADAR_RING_CAPS[0]);
    expect(placed.filter((x) => x.p.ring === 3)).toHaveLength(3);
    expect(more).toBe(10 - RADAR_RING_CAPS[0]);
    // Order kept: the first people of a ring get a dot.
    expect(placed[0]?.p.person.userId).toBe('u0');
  });

  it('keeps faces apart, also on full rings and while the rings turn', () => {
    const ring = [RADAR_RINGS[1], RADAR_RINGS[2], RADAR_RINGS[3]];
    // 2% of the width: room for the coloured edge round an active face.
    ring.forEach((r, i) => {
      const next = 2 * r.radius * Math.sin(Math.PI / RADAR_RING_CAPS[i]!);
      expect(next - r.size).toBeGreaterThan(0.02);
      const inner = ring[i - 1] ?? { radius: 0, size: RADAR_ME_SIZE };
      expect(r.radius - inner.radius - (r.size + inner.size) / 2).toBeGreaterThan(0.02);
    });
    expect(ring[2]!.radius + ring[2]!.size / 2).toBeLessThan(0.5);
  });

  it('knows when the light passes a face on a turning ring', () => {
    for (const ring of [1, 2, 3] as const)
      for (const angle of [-Math.PI / 2, 0, 1, 4]) {
        const { every, first } = radarPing(ring, angle);
        for (const t of [first, first + every]) {
          const light = -0.25 + t / RADAR_SWEEP_S;
          const face = angle / (2 * Math.PI) + t / RADAR_RINGS[ring].orbit;
          expect(Math.abs(light - face - Math.round(light - face))).toBeLessThan(1e-9);
        }
        expect(first).toBeGreaterThanOrEqual(0);
        expect(first).toBeLessThan(every);
      }
  });

  it('colours by the closest relation', () => {
    expect(radarPrimaryRel(['following', 'colleague'])).toBe('colleague');
    expect(radarPrimaryRel(['follower', 'friend'])).toBe('friend');
    expect(radarPrimaryRel(['follower'])).toBe('follower');
  });
});
