import { describe, expect, it } from 'vitest';
import {
  CreateCalendyEventSchema,
  DEFAULT_SEASON_POLICY,
  MOVABLE_DATES_LAST_YEAR,
  SEASONS,
  SPECIAL_DAYS,
  activeSeason,
  calendyDates,
  calendyOccurrences,
  calendyWhen,
  defaultCalendyPrefs,
  easterSunday,
  greetingOccasion,
  nextCalendyReminder,
  nextSpecialDayReminder,
  specialDayDates,
  specialDayDef,
  specialDaysBetween,
  addMonthsYmd,
  calendyByDay,
  calendyItems,
  calendyMonthDays,
  calendySlots,
  overlayCalendy,
  type CalendyEvent,
  type CalendySchedule,
} from './index.js';

const base: CalendySchedule = {
  allDay: false,
  date: '2026-12-23',
  time: '09:00',
  durationMinutes: 60,
  days: 1,
  timeZone: 'Asia/Kolkata',
  repeat: null,
  skipped: [],
};

describe('special days', () => {
  it('knows fixed, weekday, Easter and moving dates', () => {
    const on = (id: string, y: number) => specialDayDates(specialDayDef(id)!, y);
    expect(on('christmas', 2027)).toEqual(['2027-12-25']);
    expect(on('thanksgiving', 2026)).toEqual(['2026-11-26']);
    expect(on('memorial-day', 2027)).toEqual(['2027-05-31']);
    expect([2026, 2027, 2028, 2030].map(easterSunday)).toEqual([
      '2026-04-05',
      '2027-03-28',
      '2028-04-16',
      '2030-04-21',
    ]);
    expect(on('good-friday', 2027)).toEqual(['2027-03-26']);
    // Government of India gazetted holidays 2027.
    expect(on('holi', 2027)).toEqual(['2027-03-23']);
    expect(on('diwali', 2027)).toEqual(['2027-10-29']);
    expect(on('dussehra', 2027)).toEqual(['2027-10-09']);
    expect(on('eid-ul-fitr', 2027)).toEqual(['2027-03-10']);
    expect(specialDayDates(specialDayDef('eid-ul-fitr')!, 2027, 'AE')).toEqual(['2027-03-09']);
  });
  it('has dates for every moving festival, for at least two more years', () => {
    const until = Math.min(MOVABLE_DATES_LAST_YEAR, new Date().getFullYear() + 2);
    for (const d of SPECIAL_DAYS)
      for (let y = 2026; y <= until; y++)
        expect(specialDayDates(d, y).length, `${d.id} ${y}`).toBeGreaterThan(0);
    expect(MOVABLE_DATES_LAST_YEAR).toBeGreaterThanOrEqual(new Date().getFullYear() + 2);
  });
  it('points only at greeting cards that exist, with unique ids', () => {
    expect(new Set(SPECIAL_DAYS.map((d) => d.id)).size).toBe(SPECIAL_DAYS.length);
    for (const d of SPECIAL_DAYS)
      if (d.greeting) expect(greetingOccasion(d.greeting)?.id, d.id).toBe(d.greeting);
  });
  it('tells official holidays from cultural days, by country and category', () => {
    const p = defaultCalendyPrefs('Asia/Kolkata');
    const find = (id: string, prefs = p) =>
      specialDaysBetween('2027-01-01', '2027-12-31', prefs).find((d) => d.id === id);
    expect(find('diwali')?.kind).toBe('official');
    expect(find('halloween')?.kind).toBe('cultural');
    expect(find('environment-day')?.kind).toBe('observance');
    expect(find('us-independence-day')).toBeUndefined();
    const us = defaultCalendyPrefs('America/New_York');
    expect(find('diwali', us)?.kind).toBe('cultural');
    expect(find('us-independence-day', us)?.kind).toBe('official');
    expect(find('onam', us)).toBeUndefined();
    expect(find('halloween', { ...p, categories: { world: false } })).toBeUndefined();
    expect(find('onam', { ...p, regions: ['north'] })).toBeUndefined();
    expect(find('holi', { ...p, hidden: ['holi'] })).toBeUndefined();
  });
});

describe('My Calendar events', () => {
  it('repeats daily, weekly, monthly and yearly', () => {
    const r = (repeat: CalendySchedule['repeat'], date: string, from: string, to: string) =>
      calendyDates({ date, repeat, skipped: [] }, from, to);
    expect(
      r({ frequency: 'daily', interval: 3 }, '2026-01-01', '2026-12-23', '2026-12-30'),
    ).toEqual(['2026-12-24', '2026-12-27', '2026-12-30']);
    expect(
      r(
        { frequency: 'weekly', interval: 2, weekdays: [1, 4] },
        '2026-12-23',
        '2026-12-23',
        '2027-01-15',
      ),
    ).toEqual(['2026-12-24', '2027-01-04', '2027-01-07']);
    expect(
      r({ frequency: 'monthly', interval: 1 }, '2026-10-31', '2026-10-01', '2027-03-31'),
    ).toEqual(['2026-10-31', '2026-12-31', '2027-01-31', '2027-03-31']);
    expect(
      r({ frequency: 'yearly', interval: 1 }, '2024-02-29', '2026-01-01', '2028-12-31'),
    ).toEqual(['2026-02-28', '2027-02-28', '2028-02-29']);
    expect(
      r(
        { frequency: 'daily', interval: 1, endsAfter: 3 },
        '2026-12-23',
        '2026-12-24',
        '2027-01-30',
      ),
    ).toEqual(['2026-12-24', '2026-12-25']);
    expect(
      r(
        { frequency: 'daily', interval: 1, endsOn: '2026-12-24' },
        '2026-12-23',
        '2026-12-01',
        '2027-01-30',
      ),
    ).toEqual(['2026-12-23', '2026-12-24']);
  });
  it('leaves out removed days and keeps the wall-clock time across daylight saving', () => {
    const s: CalendySchedule = {
      ...base,
      date: '2027-03-13',
      timeZone: 'America/New_York',
      repeat: { frequency: 'daily', interval: 1 },
      skipped: ['2027-03-14'],
    };
    const o = calendyOccurrences(
      s,
      new Date('2027-03-13T00:00:00Z'),
      new Date('2027-03-16T00:00:00Z'),
      'UTC',
    );
    expect(o.map((x) => x.start.toISOString())).toEqual([
      '2027-03-13T14:00:00.000Z',
      '2027-03-15T13:00:00.000Z',
    ]);
  });
  it('shows an event that started before the range and all-day events on the viewer’s day', () => {
    const late = { ...base, time: '23:30', durationMinutes: 120 };
    const day = [new Date('2026-12-23T18:30:00Z'), new Date('2026-12-24T18:30:00Z')] as const;
    expect(calendyOccurrences(late, ...day, 'Asia/Kolkata')).toHaveLength(1);
    const all = { ...base, allDay: true, time: null, days: 2 };
    expect(calendyOccurrences(all, ...day, 'Asia/Kolkata')[0]!.date).toBe('2026-12-23');
  });
  it('finds the next reminder, once each', () => {
    const s = { ...base, reminders: [2880, 15] };
    const a = nextCalendyReminder(s, new Date('2026-12-20T00:00:00Z'))!;
    expect(a).toMatchObject({ minutes: 2880, date: '2026-12-23' });
    expect(a.at.toISOString()).toBe('2026-12-21T03:30:00.000Z');
    const b = nextCalendyReminder(s, a.at)!;
    expect(b.at.toISOString()).toBe('2026-12-23T03:15:00.000Z');
    expect(nextCalendyReminder(s, b.at)).toBeNull();
  });
  it('finds reminders far ahead, for all-day and yearly events', () => {
    const far = { ...base, date: '2031-05-01', reminders: [60] };
    expect(nextCalendyReminder(far, new Date('2026-12-23T00:00:00Z'))?.date).toBe('2031-05-01');
    const anniversary = {
      ...base,
      allDay: true,
      time: null,
      date: '1998-02-14',
      repeat: { frequency: 'yearly' as const, interval: 1 },
      reminders: [1440],
    };
    // 9:00 in India, the day before.
    expect(
      nextCalendyReminder(anniversary, new Date('2026-12-23T00:00:00Z'))?.at.toISOString(),
    ).toBe('2027-02-13T03:30:00.000Z');
    const ended = {
      ...anniversary,
      repeat: { frequency: 'yearly' as const, interval: 1, endsOn: '2020-01-01' },
    };
    expect(nextCalendyReminder(ended, new Date('2026-12-23T00:00:00Z'))).toBeNull();
  });
  it('says how far away it is', () => {
    expect(calendyWhen(base, '2026-12-23', new Date('2026-12-23T03:15:00Z'))).toBe('in 15 minutes');
    expect(calendyWhen(base, '2026-12-23', new Date('2026-12-21T03:30:00Z'))).toBe(
      'in 2 days, at 09:00',
    );
  });
  it('refuses bad events', () => {
    const ok = {
      eventId: '01890000-0000-7000-8000-000000000001',
      title: 'Dentist',
      type: 'appointment',
      allDay: false,
      date: '2027-01-04',
      time: '10:00',
      timeZone: 'Asia/Kolkata',
    };
    expect(CreateCalendyEventSchema.safeParse(ok).success).toBe(true);
    for (const bad of [
      { time: null },
      { date: '2027-02-30' },
      { timeZone: 'Mars/Base' },
      { link: 'javascript:alert(1)' },
      { title: '  ' },
      { ownerId: 'x' },
    ])
      expect(
        CreateCalendyEventSchema.safeParse({ ...ok, ...bad }).success,
        JSON.stringify(bad),
      ).toBe(false);
  });
  it('reminds about major special days the day before and on the day', () => {
    const p = defaultCalendyPrefs('Asia/Kolkata');
    const a = nextSpecialDayReminder(p, new Date('2026-12-23T08:00:00Z'))!;
    expect(a.at.toISOString()).toBe('2026-12-24T03:30:00.000Z');
    expect(a.days.map((d) => [d.day.id, d.daysBefore])).toEqual([['christmas', 1]]);
    expect(
      nextSpecialDayReminder(
        { ...p, specialReminders: { ...p.specialReminders, scope: 'off' } },
        a.at,
      ),
    ).toBeNull();
  });
});

describe('occasion themes', () => {
  const on = (d: string, c = ['IN'], theme = 'auto', policy = DEFAULT_SEASON_POLICY) =>
    activeSeason(d, policy, c, { theme })?.season.id ?? null;
  it('runs a week before to a week after, and the closest day wins', () => {
    expect(on('2026-12-17')).toBeNull();
    expect(on('2026-12-18')).toBe('christmas');
    expect(on('2026-12-28')).toBe('christmas');
    expect(on('2026-12-29')).toBe('new-year');
    expect(on('2027-01-07')).not.toBe('christmas');
    expect(on('2027-10-29')).toBe('diwali');
  });
  it('follows your country, your choice and the console', () => {
    expect(on('2027-01-26')).toBe('republic-day');
    expect(on('2027-01-26', ['US'])).not.toBe('republic-day');
    expect(on('2026-12-25', ['IN'], 'off')).toBeNull();
    expect(on('2026-06-20', ['IN'], 'diwali')).toBe('diwali');
    const p = {
      ...DEFAULT_SEASON_POLICY,
      seasons: { christmas: { enabled: false, daysBefore: null, daysAfter: null } },
    };
    expect(on('2026-12-24', ['IN'], 'auto', p)).toBeNull();
    expect(on('2026-12-24', ['IN'], 'christmas', p)).toBeNull();
    const longer = { ...DEFAULT_SEASON_POLICY, daysBefore: 14 };
    expect(on('2026-12-12', ['IN'], 'auto', longer)).toBe('christmas');
    expect(
      on('2026-12-25', ['IN'], 'auto', { ...DEFAULT_SEASON_POLICY, enabled: false }),
    ).toBeNull();
  });
  it('every theme is tied to a real day', () => {
    for (const s of SEASONS) expect(specialDayDef(s.day), s.id).not.toBeNull();
  });
});

describe('what the screens draw', () => {
  const prefs = defaultCalendyPrefs('Asia/Kolkata');
  const base = {
    ownerId: 'me',
    ownerName: 'Me',
    type: 'personal' as const,
    color: '#059669',
    description: '',
    location: '',
    link: null,
    days: 1,
    timeZone: 'Asia/Kolkata',
    repeat: null,
    skipped: [],
    reminders: [],
    guests: [],
    createdAt: '',
    updatedAt: '',
  };
  const ev = (eventId: string, time: string, durationMinutes: number): CalendyEvent => ({
    ...base,
    eventId,
    title: eventId,
    allDay: false,
    date: '2027-03-01',
    time,
    durationMinutes,
  });
  const draw = (events: CalendyEvent[], from = '2027-03-01', to = '2027-03-02') =>
    calendyItems({ events, prefs, me: 'me', from, to, zone: 'Asia/Kolkata', specialDays: false });

  it('places events that overlap side by side, never on top of each other', () => {
    const items = draw([
      ev('a', '09:00', 120),
      ev('b', '09:30', 30),
      ev('c', '10:00', 60),
      ev('d', '12:00', 30),
    ]);
    const slots = calendySlots(items, '2027-03-01', 'Asia/Kolkata');
    expect(slots.map((s) => [s.item.title, s.lane, s.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 1, 2],
      ['d', 0, 1],
    ]);
  });

  it('shows an overnight event on both days', () => {
    const items = draw([ev('party', '22:00', 240)]);
    expect([...calendyByDay(items).keys()]).toEqual(['2027-03-01', '2027-03-02']);
    expect(calendySlots(items, '2027-03-02', 'Asia/Kolkata')[0]).toMatchObject({
      top: 0,
      bottom: 120,
    });
  });

  it('starts the month grid on the chosen weekday', () => {
    expect(calendyMonthDays('2027-03-15', 1)[0]).toBe('2027-03-01');
    expect(calendyMonthDays('2027-03-15', 0)[0]).toBe('2027-02-28');
    expect(addMonthsYmd('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonthsYmd('2027-01-31', -2)).toBe('2026-11-30');
  });

  it('shows changes made offline before they are sent', () => {
    const me = { userId: 'me', name: 'Me' };
    const s = overlayCalendy(
      { events: [ev('a', '09:00', 30), ev('b', '10:00', 30)], prefs },
      [
        { method: 'PATCH', path: '/v1/calendy/events/a', body: { title: 'Moved', time: '11:00' } },
        { method: 'DELETE', path: '/v1/calendy/events/b' },
        {
          method: 'POST',
          path: '/v1/calendy/events',
          body: { eventId: 'c', title: 'New', type: 'birthday', allDay: true, date: '2027-03-02' },
        },
        { method: 'PUT', path: '/v1/calendy/prefs', body: { weekStart: 0 } },
      ],
      me,
    );
    expect(s.events.map((e) => [e.eventId, e.title, e.time])).toEqual([
      ['a', 'Moved', '11:00'],
      ['c', 'New', null],
    ]);
    expect(s.prefs.weekStart).toBe(0);
  });
});
