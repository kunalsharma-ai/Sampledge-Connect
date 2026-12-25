import { nextFullHour } from './calendy.js';
import { describe, expect, it } from 'vitest';
import {
  zoneClock,
  dayThere,
  isSummerTime,
  nextClockChange,
  zoneDifference,
  zoneOffsetMinutes,
} from './world-clock.js';

const at = new Date('2026-12-25T18:29:59Z');
describe('clocks', () => {
  it('read hours, minutes, seconds and the day anywhere', () => {
    expect(zoneClock(at, 'Asia/Kolkata', '12')).toMatchObject({
      hour: '11',
      minute: '59',
      second: '59',
      period: 'PM',
      date: '2026-12-25',
      part: 'night',
      dayOfYear: 359,
    });
    expect(zoneClock(new Date(at.getTime() + 1000), 'Asia/Kolkata', '12')).toMatchObject({
      hour: '12',
      period: 'AM',
      second: '00',
      date: '2026-12-26',
    });
    expect(zoneClock(at, 'Asia/Tokyo', '24')).toMatchObject({ hour: '03', period: null });
  });
  it('follow summer time', () => {
    const summer = new Date('2026-07-01T12:00:00Z');
    expect([
      zoneOffsetMinutes(at, 'Europe/London'),
      zoneOffsetMinutes(summer, 'Europe/London'),
    ]).toEqual([0, 60]);
    expect(isSummerTime(summer, 'Europe/London')).toBe(true);
    expect(isSummerTime(summer, 'Asia/Kolkata')).toBe(false);
    // The southern summer: December.
    expect(isSummerTime(at, 'Australia/Sydney')).toBe(true);
    expect(isSummerTime(summer, 'Australia/Sydney')).toBe(false);
    expect(nextClockChange(new Date('2026-03-20T00:00:00Z'), 'Europe/London')).toEqual({
      at: new Date('2026-03-29T01:00:00Z'),
      minutes: 60,
    });
    expect(nextClockChange(at, 'Asia/Kolkata')).toBeNull();
  });
  it('say how far a city is', () => {
    expect(zoneDifference(at, 'Asia/Kolkata', 'Europe/London')).toBe('5½ hours ahead');
    expect(zoneDifference(at, 'America/New_York', 'Europe/London')).toBe('5 hours behind');
    expect(zoneDifference(at, 'Asia/Kathmandu', 'Asia/Kolkata')).toBe('¼ hour ahead');
    expect(zoneDifference(at, 'Asia/Kolkata', 'Asia/Kolkata')).toBe('Same time');
    expect(dayThere(at, 'Asia/Tokyo', 'Asia/Kolkata')).toBe('Tomorrow');
    expect(dayThere(at, 'Europe/London', 'Asia/Tokyo')).toBe('Yesterday');
  });
});

describe('nextFullHour', () => {
  const at = new Date('2026-12-25T06:40:00Z');
  it('starts today at the next full hour where the person is, other days at the usual time', () => {
    expect(nextFullHour('2026-12-25', at, 'Asia/Kolkata')).toBe('13:00');
    expect(nextFullHour('2026-12-26', at, 'Asia/Kolkata')).toBe('10:00');
    expect(nextFullHour('2026-12-25', new Date('2026-12-25T23:30:00Z'), 'UTC')).toBe('23:00');
  });
});
