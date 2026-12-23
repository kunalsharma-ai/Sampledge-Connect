import { describe, expect, it } from 'vitest';
import {
  TIME_ZONES,
  canonicalTimeZone,
  searchTimeZones,
  timeZoneName,
  timeZoneOffset,
} from './time-zones.js';

describe('time zones', () => {
  it('lists each zone once, all of them valid', () => {
    expect(new Set(TIME_ZONES.map((z) => z.id)).size).toBe(TIME_ZONES.length);
    for (const z of TIME_ZONES) expect(timeZoneOffset(z.id), z.id).toMatch(/^GMT/);
  });

  it('has every zone a browser can report', () => {
    const ids = new Set(TIME_ZONES.map((z) => z.id));
    for (const z of Intl.supportedValuesOf('timeZone'))
      expect(ids.has(canonicalTimeZone(z)), z).toBe(true);
  });

  it('finds India by city, country, old name and abbreviation', () => {
    for (const q of ['kolk', 'India', 'Asia/Calcutta', 'IST', 'new delhi'])
      expect(searchTimeZones(q)[0]?.id, q).toBe('Asia/Kolkata');
    expect(searchTimeZones('zzz')).toEqual([]);
  });

  it('names zones and shows the offset for the date', () => {
    expect(timeZoneName('Asia/Calcutta')).toBe('Kolkata, India');
    expect(timeZoneName('UTC')).toBe('UTC');
    expect(timeZoneOffset('Asia/Kolkata')).toBe('GMT+5:30');
    expect(timeZoneOffset('America/New_York', new Date('2026-01-15T12:00:00Z'))).toBe('GMT-5');
    expect(timeZoneOffset('America/New_York', new Date('2026-07-15T12:00:00Z'))).toBe('GMT-4');
  });
});
