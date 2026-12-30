import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  BookingConfirmation,
  BookingFileInfo,
  BookingFileTicket,
  BookingPage,
  BookingProfile,
  BookingSlotsResponse,
  CalendarApiKeyIssued,
  ConnectedCalendar,
  Meeting,
  PublicBookingPage,
  SampforceAvailability,
  Session,
} from '@sampledge/contracts';
import {
  busyFromIcs,
  CalendarFeedsService,
  isPrivateAddress,
} from '../src/calendar/calendar-feeds.service.js';
import { guestEmail, hostBookingEmail } from '../src/meetings/guest-email.js';
import {
  api,
  grantSampforce,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let kunal: Session;
let priya: Session;
let profile: BookingProfile;
const DAY = 86_400_000;

const pub = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/book/${path}`, { body });
/** From one look at the clock: 14 days are the most a page gives, and a millisecond more is refused. */
const range = (days = 10, now = Date.now()) =>
  `from=${new Date(now).toISOString()}&to=${new Date(now + days * DAY).toISOString()}`;
const meetingsOf = async (s: Session) =>
  (
    await api<Meeting[]>(
      h,
      'GET',
      `/v1/meetings?from=${new Date().toISOString()}&to=${new Date(Date.now() + 40 * DAY).toISOString()}`,
      { token: s.accessToken },
    )
  ).body;
const allDay = {
  timeZone: 'UTC',
  days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:59' })),
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.acme.test' });
  const t = await registerTenant(h);
  owner = t.session;
  await grantSampforce(h, owner.tenant.tenantId);
  kunal = await inviteAndLogin(h, owner, t.slug, 'Kunal Sharma');
  priya = await inviteAndLogin(h, owner, t.slug, 'Priya Rao');
  for (const s of [kunal, priya])
    await api(h, 'PUT', '/v1/me/working-hours', { token: s.accessToken, body: allDay });
});
afterAll(async () => {
  await h?.close();
});

describe('personal booking link', () => {
  it('is made on first use, with a meeting type, and shows only free times', async () => {
    const res = await api<BookingProfile>(h, 'GET', '/v1/booking-profile', {
      token: kunal.accessToken,
    });
    expect(res.status).toBe(200);
    profile = res.body;
    expect(profile.handle).toMatch(/^kunal-sharma/);
    expect(profile.url).toBe(`https://connect.acme.test/book/${profile.handle}`);
    const pages = (
      await api<BookingPage[]>(h, 'GET', '/v1/booking-pages', { token: kunal.accessToken })
    ).body;
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ title: 'Meeting with Kunal', durationMinutes: 30 });
    // Reading it again doesn't make a second link.
    const again = await api<BookingProfile>(h, 'GET', '/v1/booking-profile', {
      token: kunal.accessToken,
    });
    expect(again.body.handle).toBe(profile.handle);

    await api(h, 'PUT', '/v1/booking-profile', {
      token: kunal.accessToken,
      body: { intro: 'Research partnerships, panels and quotes.' },
    });
    const view = await pub<PublicBookingPage>('GET', profile.handle);
    expect(view.status).toBe(200);
    expect(view.body.personal).toMatchObject({
      handle: profile.handle,
      intro: 'Research partnerships, panels and quotes.',
    });
    expect(view.body.personal!.types.map((x) => x.title)).toEqual(['Meeting with Kunal']);
    expect(view.body.slug).toBe(pages[0]!.slug);
    expect(view.body.nextAvailable).toBeTruthy();
    expect(view.body.hostTimeZone).toBe('UTC');
    expect(JSON.stringify(view.body)).not.toContain('@');
  });

  it('handles and link slugs never clash; handles can be changed', async () => {
    const taken = await api(h, 'PUT', '/v1/booking-profile', {
      token: priya.accessToken,
      body: { handle: profile.handle },
    });
    expect(taken.status).toBe(409);
    const clash = await api(h, 'POST', '/v1/booking-pages', {
      token: priya.accessToken,
      body: { title: 'x', slug: profile.handle, secureTail: false },
    });
    expect(clash.status).toBe(409);
    const renamed = await api<BookingProfile>(h, 'PUT', '/v1/booking-profile', {
      token: kunal.accessToken,
      body: { handle: 'kunal' },
    });
    expect(renamed.body.url).toBe('https://connect.acme.test/book/kunal');
    expect((await pub('GET', profile.handle)).status).toBe(404);
    profile = renamed.body;
    expect((await pub('GET', 'kunal')).status).toBe(200);
  });
});

describe('booking form', () => {
  let page: BookingPage;

  it('asks for title, agenda and company; invites colleagues; keeps documents', async () => {
    page = (await api<BookingPage[]>(h, 'GET', '/v1/booking-pages', { token: kunal.accessToken }))
      .body[0]!;
    expect(page.questions.filter((q) => q.required).map((q) => q.key)).toEqual([
      'title',
      'agenda',
      'company',
    ]);
    const slots = (await pub<BookingSlotsResponse>('GET', `${page.slug}/slots?${range()}`)).body
      .slots;
    const missing = await pub('POST', page.slug, {
      startsAt: slots[0]!.startsAt,
      name: 'Anna Schmidt',
      email: 'anna@client.example',
    });
    expect(missing.status).toBe(400);

    // A document first (raw body), then the booking that uses it.
    const up = await fetch(`${h.url}/v1/book/${page.slug}/files`, {
      method: 'POST',
      headers: {
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent('Brief.pdf'),
      },
      body: Buffer.from('%PDF-1.4 test'),
    });
    expect(up.status).toBe(201);
    const file = (await up.json()) as BookingFileTicket;
    const bad = await fetch(`${h.url}/v1/book/${page.slug}/files`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-msdownload', 'x-file-name': 'a.exe' },
      body: Buffer.from('MZ'),
    });
    expect([400, 422]).toContain(bad.status);

    const res = await pub<BookingConfirmation>('POST', page.slug, {
      startsAt: slots[0]!.startsAt,
      name: 'Anna Schmidt',
      email: 'anna@client.example',
      company: 'Acme GmbH',
      title: 'Panel for DACH',
      agenda: 'Scope and timeline',
      description: 'B2B decision makers',
      purpose: 'Agree a quote',
      notes: 'Thursday works best',
      participants: [
        { name: 'Ben Ott', email: 'ben@client.example' },
        { name: 'Priya Rao', email: priya.user.email },
      ],
      fileIds: [file.fileId],
    });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Panel for DACH');
    const m = (await meetingsOf(kunal)).find((x) => x.title === 'Panel for DACH')!;
    expect(m.agenda).toContain('Agenda:\nScope and timeline');
    expect(m.agenda).toContain('Company: Acme GmbH');
    expect(m.agenda).toContain('Comments:\nThursday works best');
    expect(m.guests!.map((g) => g.email).sort()).toEqual([
      'anna@client.example',
      'ben@client.example',
    ]);
    // A colleague who is in the organization joins as an attendee.
    expect(m.attendees.map((a) => a.userId)).toContain(priya.user.userId);
    const files = await api<BookingFileInfo[]>(
      h,
      'GET',
      `/v1/schedule/events/${m.meetingId}/files`,
      { token: kunal.accessToken },
    );
    expect(files.body.map((f) => f.fileName)).toEqual(['Brief.pdf']);
    const dl = await fetch(`${h.url}${files.body[0]!.url}`, {
      headers: { authorization: `Bearer ${kunal.accessToken}` },
    });
    expect(await dl.text()).toBe('%PDF-1.4 test');
    const stranger = await fetch(`${h.url}${files.body[0]!.url}`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(stranger.status).toBe(404);
    // The booked time is gone from the public page.
    const after = (await pub<BookingSlotsResponse>('GET', `${page.slug}/slots?${range()}`)).body
      .slots;
    expect(after.some((s) => s.startsAt === slots[0]!.startsAt)).toBe(false);
  });

  it('two overlapping bookings at the same moment: only one goes through', async () => {
    await api(h, 'PATCH', `/v1/booking-pages/${page.bookingPageId}`, {
      token: kunal.accessToken,
      body: { durationOptions: [30, 60], questions: [] },
    });
    const day = new Date(Date.now() + 5 * DAY);
    day.setUTCHours(10, 0, 0, 0);
    const a = day.toISOString();
    const b = new Date(day.getTime() + 30 * 60_000).toISOString();
    const [x, y] = await Promise.all([
      pub('POST', page.slug, { startsAt: a, durationMinutes: 60, name: 'X', email: 'x@c.example' }),
      pub('POST', page.slug, { startsAt: b, durationMinutes: 30, name: 'Y', email: 'y@c.example' }),
    ]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
  });

  it('in-person and external formats need their place', async () => {
    const noPlace = await api(h, 'PATCH', `/v1/booking-pages/${page.bookingPageId}`, {
      token: kunal.accessToken,
      body: { format: 'in_person' },
    });
    expect(noPlace.status).toBe(400);
    const ok = await api<BookingPage>(h, 'PATCH', `/v1/booking-pages/${page.bookingPageId}`, {
      token: kunal.accessToken,
      body: { format: 'external', externalUrl: 'https://zoom.example/j/1' },
    });
    expect(ok.body).toMatchObject({ format: 'external', media: 'video' });
    const audio = await api<BookingPage>(h, 'PATCH', `/v1/booking-pages/${page.bookingPageId}`, {
      token: kunal.accessToken,
      body: { format: 'audio' },
    });
    expect(audio.body.media).toBe('audio');
  });

  it('a weekly limit closes the rest of that week', async () => {
    await api(h, 'PUT', '/v1/schedule/prefs', {
      token: priya.accessToken,
      body: { maxPerWeek: 1 },
    });
    const p = await api<BookingPage>(h, 'POST', '/v1/booking-pages', {
      token: priya.accessToken,
      body: { title: 'Priya intro', minNoticeMinutes: 0, horizonDays: 30, questions: [] },
    });
    // Priya already attends Anna's meeting this or next week: count her weeks after booking one more.
    const slots = (await pub<BookingSlotsResponse>('GET', `${p.body.slug}/slots?${range(14)}`)).body
      .slots;
    expect(slots.length).toBeGreaterThan(0);
    const first = slots[0]!;
    const booked = await pub('POST', p.body.slug, {
      startsAt: first.startsAt,
      name: 'Zed',
      email: 'zed@c.example',
    });
    expect(booked.status).toBe(201);
    const mondayOf = (iso: string) => {
      const d = new Date(iso);
      const back = (d.getUTCDay() + 6) % 7;
      return new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back),
      ).getTime();
    };
    const after = (await pub<BookingSlotsResponse>('GET', `${p.body.slug}/slots?${range(14)}`)).body
      .slots;
    expect(after.some((s) => mondayOf(s.startsAt) === mondayOf(first.startsAt))).toBe(false);
  });
});

describe('SampForce availability', () => {
  it('gives free times and detail-free busy times for a calendar', async () => {
    const issued = await api<CalendarApiKeyIssued>(h, 'POST', '/v1/admin/calendar/keys', {
      token: owner.accessToken,
      body: { name: 'SampForce' },
    });
    const from = new Date().toISOString();
    const to = new Date(Date.now() + 10 * DAY).toISOString();
    const res = await fetch(
      `${h.url}/v1/calendar/availability?calendar=${encodeURIComponent(kunal.user.email)}&from=${from}&to=${to}&duration=30`,
      { headers: { authorization: `Bearer ${issued.body.key}` } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as SampforceAvailability;
    expect(body).toMatchObject({
      calendar: kunal.user.email,
      timeZone: 'UTC',
      durationMinutes: 30,
    });
    expect(body.slots.length).toBeGreaterThan(20);
    expect(body.busy.length).toBeGreaterThan(0);
    expect(Object.keys(body.busy[0]!).sort()).toEqual(['end', 'start']);
    expect(body.bookingUrl).toBe('https://connect.acme.test/book/kunal');
    // A booked time is never offered.
    const m = (await meetingsOf(kunal)).find((x) => x.title === 'Panel for DACH')!;
    expect(body.slots.some((s) => s.start === m.startsAt)).toBe(false);
  });
});

describe('outside calendars', () => {
  const ics = (start: string, end: string, extra = '') =>
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:one@example',
      `DTSTART:${start}`,
      `DTEND:${end}`,
      'SUMMARY:Dentist',
      extra,
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:free@example',
      `DTSTART:${start}`,
      `DTEND:${end}`,
      'TRANSP:TRANSPARENT',
      'SUMMARY:Reminder only',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .filter(Boolean)
      .join('\r\n');
  const stamp = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');

  it('reads busy times, repeats included, and skips free events', () => {
    const s = new Date(Date.now() + DAY);
    s.setUTCHours(9, 0, 0, 0);
    const e = new Date(s.getTime() + 3_600_000);
    const busy = busyFromIcs(
      ics(stamp(s), stamp(e), 'RRULE:FREQ=DAILY;COUNT=3'),
      new Date(),
      new Date(Date.now() + 10 * DAY),
    );
    expect(busy.map((b) => b.start.toISOString())).toEqual(
      [0, 1, 2].map((i) => new Date(s.getTime() + i * DAY).toISOString()),
    );
  });

  it('refuses private addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1'])
      expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress('142.250.72.14')).toBe(false);
  });

  it('a connected calendar closes booking slots, and SampForce sees it as busy', async () => {
    const feeds = h.app.get(CalendarFeedsService);
    const s = new Date(Date.now() + 3 * DAY);
    s.setUTCHours(14, 0, 0, 0);
    const e = new Date(s.getTime() + 3_600_000);
    const original = feeds.fetcher;
    feeds.fetcher = async (url) => {
      expect(url).toBe('https://calendar.google.com/calendar/ical/x/private-abc/basic.ics');
      return ics(stamp(s), stamp(e));
    };
    try {
      const res = await api<ConnectedCalendar>(h, 'POST', '/v1/schedule/calendars', {
        token: kunal.accessToken,
        body: {
          provider: 'google',
          url: 'webcal://calendar.google.com/calendar/ical/x/private-abc/basic.ics',
        },
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'ok', busyCount: 1, name: 'Google Calendar' });
      expect(res.body.addressHint).not.toContain('private-abc');
      const page = (
        await api<BookingPage[]>(h, 'GET', '/v1/booking-pages', { token: kunal.accessToken })
      ).body[0]!;
      const slots = (await pub<BookingSlotsResponse>('GET', `${page.slug}/slots?${range()}`)).body
        .slots;
      expect(slots.some((x) => x.startsAt === s.toISOString())).toBe(false);
      const list = await api<ConnectedCalendar[]>(h, 'GET', '/v1/schedule/calendars', {
        token: kunal.accessToken,
      });
      expect(list.body).toHaveLength(1);
      // Removing it frees the time again.
      await api(h, 'DELETE', `/v1/schedule/calendars/${res.body.feedId}`, {
        token: kunal.accessToken,
      });
      const free = (await pub<BookingSlotsResponse>('GET', `${page.slug}/slots?${range()}`)).body
        .slots;
      expect(free.some((x) => x.startsAt === s.toISOString())).toBe(true);
    } finally {
      feeds.fetcher = original;
    }
  });
});

describe('emails', () => {
  it('reminders and host emails carry the time and place', () => {
    const base = {
      title: 'Panel for DACH',
      agenda: '',
      startsAt: new Date('2026-12-15T10:00:00Z'),
      endsAt: new Date('2026-12-15T10:30:00Z'),
      timeZone: 'Asia/Kolkata',
      organizerName: 'Kunal Sharma',
      organizationName: 'Acme',
      poweredBy: null,
      guestName: 'Anna',
      url: 'https://connect.acme.test/join/x',
      place: 'In person: 12 MG Road',
    };
    const r = guestEmail('reminder', { ...base, minutesBefore: 1440 });
    expect(r.subject).toBe('Reminder: Panel for DACH starts in 24 hours');
    expect(r.text).toContain('In person: 12 MG Road');
    const host = hostBookingEmail('booked', {
      hostName: 'Kunal',
      title: 'Panel for DACH',
      agenda: 'Agenda',
      startsAt: base.startsAt,
      endsAt: base.endsAt,
      timeZone: 'Asia/Kolkata',
      guests: ['Anna <anna@client.example>'],
      place: null,
      url: 'https://connect.acme.test/?calendar=1',
    });
    expect(host.subject).toBe('New booking: Panel for DACH');
    expect(host.text).toContain('15:30');
  });
});
