import { describe, expect, it } from 'vitest';
import type { Meeting } from '@sampledge/contracts';
import { agenda, matches, monthGrid } from './calendar';

const m = (over: Partial<Meeting>): Meeting =>
  ({
    meetingId: 'm1',
    title: 'Discovery with Acme',
    startsAt: '2026-12-10T10:00:00.000Z',
    endsAt: '2026-12-10T10:30:00.000Z',
    status: 'scheduled',
    calendar: null,
    ...over,
  }) as Meeting;

describe('calendar helpers', () => {
  it('builds a 6-week grid starting on Monday', () => {
    const g = monthGrid(new Date(2026, 11, 15));
    expect(g).toHaveLength(42);
    expect(g[0]!.getDay()).toBe(1);
    expect(g.some((d) => d.getDate() === 1 && d.getMonth() === 11)).toBe(true);
  });

  it('filters by search and status', () => {
    const a = m({});
    expect(matches(a, 'acme', null)).toBe(true);
    expect(matches(a, 'zeta', null)).toBe(false);
    expect(matches(a, '', 'confirmed')).toBe(true);
    expect(matches(m({ status: 'cancelled' }), '', 'confirmed')).toBe(false);
  });

  it('groups meetings and blocks by day, in order', () => {
    const groups = agenda(
      [m({ meetingId: 'b', startsAt: '2026-12-11T09:00:00.000Z' }), m({ meetingId: 'a' })],
      [],
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]![1][0]!.kind).toBe('meeting');
  });
});
