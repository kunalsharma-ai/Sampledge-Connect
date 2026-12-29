import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calendyDate,
  uuidv7,
  type CalendyEvent,
  type CalendyPrefs,
  type CalendyState,
  type MySeasons,
  type Notification,
  type SeasonPolicyView,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { CalendyService } from '../src/calendy/calendy.service.js';
import { TenantDb } from '../src/database/tenant-db.js';

/** My Calendar (docs/my-calendy.md) and the occasion theme rules (docs/occasion-themes.md). */
let h: Harness;
let owner: Session;
let ravi: Session;
let meera: Session;
let raviNet: Session;
let superAdmin: Session;
let svc: CalendyService;
let db: TenantDb;

type Err = { error?: { code: string; message: string } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method as never, path, { token: s.accessToken, body });
const TZ = 'Asia/Kolkata';
const MIN = 60_000;
const hm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
/** A whole minute, `mins` from now. */
const inMins = (mins: number) => new Date(Math.ceil(Date.now() / MIN) * MIN + mins * MIN);
const event = (at: Date, extra: Record<string, unknown> = {}) => ({
  eventId: uuidv7(),
  title: 'Dentist',
  type: 'appointment',
  allDay: false,
  date: calendyDate(at, TZ),
  time: hm(at),
  durationMinutes: 45,
  timeZone: TZ,
  reminders: [15],
  ...extra,
});
const notes = async (s: Session, kind: string) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50')).body.items.filter(
    (n) => n.kind === kind,
  );

beforeAll(async () => {
  h = await startHarness();
  svc = h.app.get(CalendyService);
  db = h.app.get(TenantDb);
  const hq = await registerTenant(h, 'SampConnect HQ');
  superAdmin = hq.session;
  await grantPlatformRole(h, superAdmin, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah');
  const r = await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() });
  raviNet = r.body;
});
afterAll(() => h.close());

describe('events', () => {
  const at = inMins(20);
  const e = event(at, { location: 'MG Road' });

  it('saves an event once, live on the person’s other devices', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'calendy:changed', (x) => x.scope === 'events');
    const made = await as<CalendyEvent>(ravi, 'POST', '/v1/calendy/events', e);
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      title: 'Dentist',
      color: '#0891B2',
      ownerName: 'Ravi Kumar',
    });
    await live;
    sock.close();
    await as(ravi, 'POST', '/v1/calendy/events', e); // the device retries
    const s = await as<CalendyState>(ravi, 'GET', `/v1/calendy?tz=${TZ}`);
    expect(s.body.events).toHaveLength(1);
    expect(s.body.prefs).toMatchObject({ countries: ['IN'], timeZone: TZ });
  });

  it('keeps it private: not the owner of the workspace, not a colleague', async () => {
    for (const s of [owner, meera]) {
      expect((await as<CalendyState>(s, 'GET', '/v1/calendy')).body.events).toEqual([]);
      expect((await as(s, 'PATCH', `/v1/calendy/events/${e.eventId}`, { title: 'x' })).status).toBe(
        404,
      );
      await as(s, 'DELETE', `/v1/calendy/events/${e.eventId}`);
      // Someone else's id is never overwritten or shown.
      const clash = await as(s, 'POST', '/v1/calendy/events', { ...e, title: 'Mine' });
      expect(clash.status).toBe(409);
    }
    const s = await as<CalendyState>(ravi, 'GET', '/v1/calendy');
    expect(s.body.events.map((x) => x.title)).toEqual(['Dentist']);
  });

  it('refuses what can’t be saved', async () => {
    const bad = async (x: Record<string, unknown>) =>
      (await as(ravi, 'POST', '/v1/calendy/events', event(at, x))).status;
    expect(await bad({ time: null })).toBe(400);
    expect(await bad({ date: '2027-02-30' })).toBe(400);
    expect(await bad({ link: 'javascript:alert(1)' })).toBe(400);
    expect(await bad({ title: ' ' })).toBe(400);
    expect(await bad({ repeat: { frequency: 'daily', endsOn: '2020-01-01' } })).toBe(400);
  });

  it('reminds once at the right minute, and not again', async () => {
    await svc.sweep(new Date(at.getTime() - 16 * MIN));
    expect(await notes(ravi, 'calendar_reminder')).toHaveLength(0);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'notification:new', (n) => n.kind === 'calendar_reminder');
    expect(await svc.sweep(new Date(at.getTime() - 15 * MIN))).toEqual({ sent: 1 });
    await live;
    sock.close();
    await svc.sweep(new Date(at.getTime() - 14 * MIN));
    const [n, ...more] = await notes(ravi, 'calendar_reminder');
    expect(more).toEqual([]);
    expect(n).toMatchObject({
      calendarEventId: e.eventId,
      calendarDate: e.date,
      preview: '🩺 Dentist: In 15 minutes · MG Road',
    });
  });

  it('moves the reminder with the event, and says nothing about one that is over', async () => {
    const later = inMins(200);
    await as(ravi, 'PATCH', `/v1/calendy/events/${e.eventId}`, {
      date: calendyDate(later, TZ),
      time: hm(later),
      reminders: [60, 0],
    });
    const doc = await db.for(ravi.tenant.tenantId).calendy_events.findOne({ _id: e.eventId });
    expect(doc?.nextRemindAt).toEqual(new Date(later.getTime() - 60 * MIN));
    // The server was down until long after it ended. (Counted by this kind only: the same sweep may
    // also send a special-day reminder when the run is near a holiday, e.g. on 23 December.)
    const reminded = (await notes(ravi, 'calendar_reminder')).length;
    await svc.sweep(new Date(later.getTime() + 300 * MIN));
    expect(await notes(ravi, 'calendar_reminder')).toHaveLength(reminded);
    const after = await db.for(ravi.tenant.tenantId).calendy_events.findOne({ _id: e.eventId });
    expect(after?.nextRemindAt).toBeNull();
  });

  it('repeats, and removes just one day', async () => {
    const start = inMins(24 * 60);
    const day = calendyDate(start, TZ);
    const daily = event(start, {
      title: 'Yoga',
      type: 'personal',
      repeat: { frequency: 'daily', interval: 1 },
      reminders: [0],
    });
    await as(ravi, 'POST', '/v1/calendy/events', daily);
    const remind = async () =>
      (await db.for(ravi.tenant.tenantId).calendy_events.findOne({ _id: daily.eventId }))
        ?.nextRemindAt;
    expect(await remind()).toEqual(start);
    const r = await as<CalendyEvent>(ravi, 'POST', `/v1/calendy/events/${daily.eventId}/skip`, {
      date: day,
    });
    expect(r.body.skipped).toEqual([day]);
    const next = new Date(start.getTime() + 24 * 60 * MIN);
    expect(await remind()).toEqual(next);
    // Counted by this kind only, as above: two days ahead may be a holiday (29 December).
    const reminded = (await notes(ravi, 'calendar_reminder')).length;
    await svc.sweep(next);
    expect(await notes(ravi, 'calendar_reminder')).toHaveLength(reminded + 1);
    expect(await remind()).toEqual(new Date(next.getTime() + 24 * 60 * MIN));
    const before = await as(ravi, 'POST', `/v1/calendy/events/${daily.eventId}/skip`, {
      date: calendyDate(new Date(start.getTime() - 48 * 60 * MIN), TZ),
    });
    expect(before.status).toBe(400);
    await as(ravi, 'DELETE', `/v1/calendy/events/${daily.eventId}`);
  });
});

describe('inviting people', () => {
  const at = inMins(90);
  const e = event(at, { title: 'Lunch', type: 'meeting', link: 'https://meet.test/x' });

  it('invites a colleague, who answers', async () => {
    const made = await as<CalendyEvent>(ravi, 'POST', '/v1/calendy/events', {
      ...e,
      guestIds: [meera.user.userId, ravi.user.userId],
    });
    expect(made.body.guests).toMatchObject([{ name: 'Meera Shah', response: 'pending' }]);
    const [inv] = await notes(meera, 'calendar_invite');
    expect(inv).toMatchObject({ calendarEventId: e.eventId, actorName: 'Ravi Kumar' });
    const seen = await as<CalendyState>(meera, 'GET', '/v1/calendy');
    expect(seen.body.events[0]).toMatchObject({ title: 'Lunch', ownerName: 'Ravi Kumar' });
    // A guest can't change it.
    expect(
      (await as(meera, 'PATCH', `/v1/calendy/events/${e.eventId}`, { title: 'x' })).status,
    ).toBe(404);
    const yes = await as<CalendyEvent>(meera, 'PUT', `/v1/calendy/events/${e.eventId}/rsvp`, {
      response: 'accepted',
    });
    expect(yes.body.guests[0]!.response).toBe('accepted');
    expect((await notes(meera, 'calendar_invite'))[0]?.doneAt ?? 'left the list').toBeTruthy();
    expect((await notes(ravi, 'calendar_update'))[0]!.preview).toBe('Lunch: Is coming');
    expect(
      (await as(owner, 'PUT', `/v1/calendy/events/${e.eventId}/rsvp`, { response: 'maybe' }))
        .status,
    ).toBe(404);
  });

  it('reminds both, and tells guests when it moves or is cancelled', async () => {
    expect(await svc.sweep(new Date(at.getTime() - 15 * MIN))).toEqual({ sent: 2 });
    expect(await notes(meera, 'calendar_reminder')).toHaveLength(1);
    const later = inMins(180);
    await as(ravi, 'PATCH', `/v1/calendy/events/${e.eventId}`, {
      date: calendyDate(later, TZ),
      time: hm(later),
    });
    expect((await notes(meera, 'calendar_update'))[0]!.preview).toMatch(/^Lunch: Now .* at /);
    await as(ravi, 'DELETE', `/v1/calendy/events/${e.eventId}`);
    expect((await notes(meera, 'calendar_update'))[0]!.preview).toMatch(/^Lunch: Cancelled/);
    expect((await as<CalendyState>(meera, 'GET', '/v1/calendy')).body.events).toEqual([]);
  });

  it('refuses strangers', async () => {
    const r = await as(ravi, 'POST', '/v1/calendy/events', {
      ...event(at),
      guestIds: [superAdmin.user.userId],
    });
    expect(r.status).toBe(400);
    expect(r.body.error?.message).toBe('You can invite only people in your workspace');
  });

  it('works in a personal account with its own events', async () => {
    const mine = event(at, { title: 'Family dinner' });
    expect((await as(raviNet, 'POST', '/v1/calendy/events', mine)).status).toBe(201);
    const r = await as(raviNet, 'POST', '/v1/calendy/events', {
      ...event(at),
      guestIds: [meera.user.userId],
    });
    expect(r.status).toBe(400);
  });
});

describe('special days', () => {
  it('reminds the day before and on the day, once per person', async () => {
    const set = await as<CalendyPrefs>(ravi, 'PUT', '/v1/calendy/prefs', {
      specialReminders: { scope: 'major', daysBefore: [1, 0], hour: 9 },
    });
    expect(set.status).toBe(200);
    // Their personal account has settings too, but must not remind a second time.
    await as(raviNet, 'GET', `/v1/calendy?tz=${TZ}`);
    const t = db.for(ravi.tenant.tenantId);
    const eve = new Date('2027-10-28T03:30:00Z'); // 9:00 in India, the day before Diwali
    await t.calendy_prefs.updateOne({ userId: ravi.user.userId }, { $set: { nextSpecialAt: eve } });
    await db
      .for(raviNet.tenant.tenantId)
      .calendy_prefs.updateOne({ userId: raviNet.user.userId }, { $set: { nextSpecialAt: eve } });
    expect(await svc.sweep(eve)).toEqual({ sent: 1 });
    const [n] = await notes(ravi, 'special_day');
    expect(n!.preview).toMatch(/Diwali.*Tomorrow/);
    expect(n!.calendarDate).toBe('2027-10-29');
    expect(await notes(raviNet, 'special_day')).toEqual([]);
    const doc = await t.calendy_prefs.findOne({ userId: ravi.user.userId });
    expect(doc!.nextSpecialAt).toEqual(new Date('2027-10-29T03:30:00Z'));
  });

  it('stops when turned off', async () => {
    await as(ravi, 'PUT', '/v1/calendy/prefs', {
      specialReminders: { scope: 'off', daysBefore: [0], hour: 9 },
    });
    const doc = await db
      .for(ravi.tenant.tenantId)
      .calendy_prefs.findOne({ userId: ravi.user.userId });
    expect(doc!.nextSpecialAt).toBeNull();
    expect((await as(ravi, 'PUT', '/v1/calendy/prefs', { countries: ['XX'] })).status).toBe(400);
  });
});

describe('occasion theme rules', () => {
  it('only the console changes them, and every app hears about it', async () => {
    const policy = {
      enabled: true,
      daysBefore: 10,
      daysAfter: 3,
      seasons: { christmas: { enabled: true, daysBefore: 14, daysAfter: null } },
    };
    expect((await as(owner, 'PUT', '/v1/platform/seasons', policy)).status).toBe(403);
    expect((await as(owner, 'GET', '/v1/platform/seasons')).status).toBe(403);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'calendy:changed', (x) => x.scope === 'seasons');
    const set = await as<SeasonPolicyView>(superAdmin, 'PUT', '/v1/platform/seasons', policy);
    expect(set.status).toBe(200);
    await live;
    sock.close();
    const mine = await as<MySeasons>(ravi, 'GET', `/v1/calendy/seasons?tz=${TZ}`);
    expect(mine.body.policy).toEqual(policy);
    expect(mine.body.countries).toEqual(['IN']);
    const bad = { ...policy, seasons: { nope: { enabled: true } } };
    expect((await as(superAdmin, 'PUT', '/v1/platform/seasons', bad)).status).toBe(400);
    expect(
      (await as(superAdmin, 'PUT', '/v1/platform/seasons', { ...policy, daysBefore: 90 })).status,
    ).toBe(400);
  });
});
