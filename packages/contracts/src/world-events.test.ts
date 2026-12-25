import { describe, expect, it } from 'vitest';
import type { CalendySchedule } from './calendy.js';
import {
  CreateWorldEventSchema,
  calendyIcs,
  countriesOfRegion,
  countryFlag,
  eventCountdown,
  nextWorldOccurrence,
  regionOfCountry,
  worldEventIdOf,
  worldEventPath,
  worldSpan,
} from './world-events.js';

const at = (s: string) => new Date(s);
const ny: CalendySchedule = {
  allDay: false,
  date: '2026-03-07',
  time: '09:00',
  durationMinutes: 60,
  days: 1,
  timeZone: 'America/New_York',
  repeat: { frequency: 'daily', interval: 1 },
  skipped: [],
};
const day: CalendySchedule = {
  ...ny,
  allDay: true,
  time: null,
  date: '2026-06-05',
  repeat: null,
};
const id = '01a2abbf-70af-78f4-a5aa-19dd9a9e6b44';

describe('shared event times', () => {
  it('keep their local hour when the clocks change', () => {
    // 8 March 2026: New York moves to summer time.
    expect(nextWorldOccurrence(ny, at('2026-03-07T12:00:00Z'))!.start.toISOString()).toBe(
      '2026-03-07T14:00:00.000Z',
    );
    expect(nextWorldOccurrence(ny, at('2026-03-07T16:00:00Z'))!.start.toISOString()).toBe(
      '2026-03-08T13:00:00.000Z',
    );
  });

  it('keep an all-day event on until its day has ended everywhere', () => {
    expect(nextWorldOccurrence(day, at('2026-06-06T11:00:00Z'))?.date).toBe('2026-06-05');
    expect(nextWorldOccurrence(day, at('2026-06-06T13:00:00Z'))).toBeNull();
    const s = worldSpan(day);
    expect([s.from.toISOString(), s.to.toISOString()]).toEqual([
      '2026-06-04T10:00:00.000Z',
      '2026-06-06T12:00:00.000Z',
    ]);
  });

  it('count down in the reader’s own zone', () => {
    // 5 June begins in India 5½ hours before it does in London winter time (UTC).
    const now = at('2026-06-04T17:30:00Z');
    expect(eventCountdown(day, now, 'Asia/Kolkata')).toMatchObject({ days: 0, hours: 1 });
    expect(eventCountdown(day, now, 'UTC')).toMatchObject({ days: 0, hours: 6, minutes: 30 });
    expect(eventCountdown(day, at('2026-06-05T10:00:00Z'), 'UTC').state).toBe('live');
    expect(eventCountdown(day, at('2026-06-07T10:00:00Z'), 'UTC').state).toBe('over');
  });
});

describe('publishing', () => {
  const body = {
    eventId: id,
    title: 'Launch',
    category: 'launch',
    allDay: false,
    date: '2026-06-05',
    time: '10:00',
    timeZone: 'Asia/Kolkata',
    audience: { kind: 'public' },
  };
  const ok = (extra: object) => CreateWorldEventSchema.safeParse({ ...body, ...extra }).success;
  it('needs a start time, and somebody it is for', () => {
    expect(ok({})).toBe(true);
    expect(ok({ time: null })).toBe(false);
    expect(ok({ audience: { kind: 'groups' } })).toBe(false);
    expect(ok({ audience: { kind: 'people', userIds: [] } })).toBe(false);
    expect(ok({ countries: ['XX'] })).toBe(false);
    expect(ok({ link: 'javascript:alert(1)' })).toBe(false);
    expect(ok({ coverUrl: 'https://evil.test/x.png' })).toBe(false);
  });
});

describe('links, places and calendar files', () => {
  it('knows its own links only', () => {
    const url = `https://app.test${worldEventPath(id)}`;
    expect(worldEventIdOf(url, 'https://app.test')).toBe(id);
    expect(worldEventIdOf(url, 'https://other.test')).toBeNull();
    expect(worldEventIdOf('https://app.test/e/nope')).toBeNull();
  });
  it('puts countries in regions', () => {
    expect(regionOfCountry('IN')).toBe('asia');
    expect(countriesOfRegion('oceania')).toContain('NZ');
    expect(countryFlag('IN')).toBe('🇮🇳');
  });
  it('writes a file other calendars read', () => {
    const ics = calendyIcs([
      {
        ...ny,
        eventId: id,
        title: 'Tea; cake, "more"',
        description: 'é'.repeat(80),
        location: '',
        link: null,
      },
    ]);
    expect(ics).toContain('DTSTART;TZID=America/New_York:20260307T090000');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('SUMMARY:Tea\\; cake\\, "more"');
    for (const l of ics.split('\r\n'))
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
});
