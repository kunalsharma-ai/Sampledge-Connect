import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import type {
  BookingConfirmation,
  BookingPage,
  BookingSlotsResponse,
  CalendarAdminOverview,
  CalendarApiKeyIssued,
  CalendarFeed,
  CalendarPrefs,
  CalendarStats,
  ManagedBooking,
  Meeting,
  MySampforceSync,
  SampforceSyncNowResult,
  Session,
} from '@sampledge/contracts';
import {
  api,
  grantSampforce,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { SampforceSyncService } from '../src/calendar/sampforce-sync.service.js';
import { CalendarService } from '../src/calendar/calendar.service.js';
import { GuestsService } from '../src/meetings/guests.service.js';

const DAY = 86_400_000;
const SECRET = 'whsec_test_sampforce_shared_secret';

let h: Harness;
let mongo: MongoClient;
let owner: Session;
let ravi: Session;
let key: string;
let server: Server;
let hookUrl: string;
/** What the stand-in SampForce answers next. */
let answer = 200;
const received: {
  body: string;
  signature: string;
  json: { id: string; event: string; data: Record<string, unknown> };
}[] = [];

const sf = <T>(method: string, path: string, body?: unknown, k = key) =>
  fetch(`${h.url}${path}`, {
    method,
    headers: { authorization: `Bearer ${k}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({
    status: r.status,
    body: (r.status === 204 ? null : await r.json().catch(() => null)) as T,
  }));
const sync = () => h.app.get(SampforceSyncService);
const deliver = async () => {
  await sync().flush();
  await sync().deliverDue();
  await sync().flush();
};
const at = (days: number, hourUtc: number) => {
  const d = new Date(Date.now() + days * DAY);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
};
const plus = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60_000).toISOString();
const feed = async (s: Session, extra = '') =>
  (
    await api<CalendarFeed>(
      h,
      'GET',
      `/v1/schedule/feed?from=${new Date(Date.now() - 2 * DAY).toISOString()}&to=${new Date(Date.now() + 30 * DAY).toISOString()}${extra}`,
      { token: s.accessToken },
    )
  ).body;
const verify = (r: (typeof received)[number]) => {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(r.signature);
  if (!m) return false;
  const want = createHmac('sha256', SECRET).update(`${m[1]}.${r.body}`).digest('hex');
  return want === m[2] && Math.abs(Date.now() / 1000 - Number(m[1])) < 300;
};

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      received.push({
        body,
        signature: String(req.headers['x-sampforce-signature'] ?? ''),
        json: JSON.parse(body),
      });
      res.statusCode = answer;
      res.end(answer === 200 ? '{"ok":true}' : '{"error":"nope"}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  hookUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1/hooks/sampconnect-calendar/conn_1`;
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://connect.acme.test',
    SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  });
  mongo = await MongoClient.connect(process.env.MONGO_URL ?? 'mongodb://localhost:27017');
  const t = await registerTenant(h);
  owner = t.session;
  await grantSampforce(h, owner.tenant.tenantId);
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  // Everyone works around the clock in UTC, so tests don't depend on the hour they run.
  for (const s of [owner, ravi])
    await api(h, 'PUT', '/v1/me/working-hours', {
      token: s.accessToken,
      body: {
        timeZone: 'UTC',
        days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:59' })),
      },
    });
});
afterAll(async () => {
  await mongo?.close();
  await h?.close();
  server?.close();
});

describe('SampForce connection', () => {
  it('admins issue an API key; SampForce checks it with health', async () => {
    const issued = await api<CalendarApiKeyIssued>(h, 'POST', '/v1/admin/calendar/keys', {
      token: owner.accessToken,
      body: { name: 'SampForce production' },
    });
    expect(issued.status).toBe(201);
    key = issued.body.key;
    expect(key).toMatch(/^sck_[0-9a-f]{24}_/);
    const members = await api(h, 'POST', '/v1/admin/calendar/keys', { token: ravi.accessToken });
    expect(members.status).toBe(403);

    const health = await sf<{ calendar: { id: string; name: string; timeZone: string } }>(
      'GET',
      '/v1/calendar/health',
    );
    expect(health.status).toBe(200);
    expect(health.body.calendar).toEqual({
      id: owner.user.email,
      name: `Acme Research · ${owner.user.displayName}`,
      timeZone: 'UTC',
    });
    expect((await sf('GET', '/v1/calendar/health', undefined, 'sck_nope')).status).toBe(401);
    expect(
      (await sf('GET', '/v1/calendar/health', undefined, `${key.slice(0, -2)}xx`)).status,
    ).toBe(401);
    // The key is stored hashed only.
    const stored = await mongo.db(h.dbName).collection('calendar_keys').findOne({});
    expect(JSON.stringify(stored)).not.toContain(key.slice(30));
  });

  it('saves the webhook address and secret in the database and pings SampForce', async () => {
    const saved = await api(h, 'PUT', '/v1/admin/integrations/sampforce.calendar', {
      token: owner.accessToken,
      body: { enabled: true, values: { webhookUrl: hookUrl, signingSecret: SECRET } },
    });
    expect(saved.status).toBe(200);
    const test = await api<{ ok: boolean; message: string }>(
      h,
      'POST',
      '/v1/admin/integrations/sampforce.calendar/test',
      { token: owner.accessToken, body: {} },
    );
    expect(test.body.ok).toBe(true);
    const ping = received.at(-1)!;
    expect(ping.json.event).toBe('ping');
    expect(verify(ping)).toBe(true);
    received.length = 0;
  });
});

describe('meetings booked in SampForce', () => {
  let eventId: string;
  const sfId = 'mtg_0001';
  const start = at(3, 10);

  it('PUT creates the meeting with a room link, team and client; repeats are safe', async () => {
    const body = {
      title: 'Discovery with Northwind',
      description: 'Scope the Q1 tracker',
      start,
      end: plus(start, 45),
      timeZone: 'Asia/Kolkata',
      status: 'tentative',
      attendees: [
        { name: 'Ravi Kumar', email: ravi.user.email, role: 'team' },
        { name: 'Neha Client', email: 'neha@northwind.example', role: 'client' },
      ],
      link: 'https://sampforce.example/meetings/1',
      mtgRef: 'MTG-0001',
      company: { name: 'Northwind', domain: 'northwind.example' },
      revision: 1,
      type: 'Demo',
    };
    const r = await sf<{ id: string; joinUrl: string }>('PUT', `/v1/calendar/events/${sfId}`, body);
    expect(r.status).toBe(200);
    eventId = r.body.id;
    expect(r.body.joinUrl).toMatch(/^https:\/\/connect\.acme\.test\/join\//);
    const again = await sf<{ id: string; joinUrl: string }>(
      'PUT',
      `/v1/calendar/events/${sfId}`,
      body,
    );
    expect(again.body).toEqual(r.body);

    const m = (await feed(owner)).events.find((e) => e.meetingId === eventId)!;
    expect(m.title).toBe('Discovery with Northwind');
    expect(m.attendees.map((a) => a.userId).sort()).toEqual(
      [owner.user.userId, ravi.user.userId].sort(),
    );
    expect(m.guests?.[0]).toMatchObject({
      email: 'neha@northwind.example',
      invite: { status: 'external' },
    });
    expect(m.calendar).toMatchObject({
      source: 'sampforce',
      state: 'tentative',
      category: 'demo',
      client: { name: 'Neha Client', email: 'neha@northwind.example', company: 'Northwind' },
      sampforce: { id: sfId, url: 'https://sampforce.example/meetings/1', mtgRef: 'MTG-0001' },
      sync: { state: 'synced' },
    });
    expect((await feed(ravi)).events.some((e) => e.meetingId === eventId)).toBe(true);
    // SampForce's own change is never sent back to it.
    await deliver();
    expect(received).toEqual([]);
  });

  it('a newer revision moves it; an older one arriving late is ignored', async () => {
    const moved = at(4, 11);
    const base = {
      title: 'Discovery with Northwind',
      start: moved,
      end: plus(moved, 30),
      status: 'confirmed',
    };
    expect((await sf('PUT', `/v1/calendar/events/${sfId}`, { ...base, revision: 3 })).status).toBe(
      200,
    );
    const late = at(5, 9);
    await sf('PUT', `/v1/calendar/events/${sfId}`, {
      ...base,
      start: late,
      end: plus(late, 30),
      revision: 2,
    });
    const m = (await feed(owner)).events.find((e) => e.meetingId === eventId)!;
    expect(m.startsAt).toBe(moved);
    expect(m.calendar).toMatchObject({ state: 'confirmed', rescheduled: true });
  });

  it('busy times list it with its sampforceId; DELETE cancels it', async () => {
    const busy = await sf<{ busy: { id: string; sampforceId?: string; title?: string }[] }>(
      'GET',
      `/v1/calendar/busy?from=${new Date().toISOString()}&to=${new Date(Date.now() + 20 * DAY).toISOString()}`,
    );
    expect(busy.status).toBe(200);
    expect(busy.body.busy.find((b) => b.id === eventId)).toMatchObject({ sampforceId: sfId });
    const del = await sf('DELETE', `/v1/calendar/events/${sfId}?eventId=${eventId}`);
    expect(del.status).toBe(204);
    expect((await sf('DELETE', '/v1/calendar/events/mtg_unknown')).status).toBe(404);
    const m = (await feed(owner)).events.find((e) => e.meetingId === eventId)!;
    expect(m.status).toBe('cancelled');
    await deliver();
    expect(received).toEqual([]);
  });

  it('a PUT with status "cancelled" cancels too', async () => {
    const start = at(9, 10);
    const r = await sf<{ id: string }>('PUT', '/v1/calendar/events/mtg_0009', {
      title: 'Short-lived',
      start,
      end: plus(start, 30),
      revision: 1,
    });
    expect(r.status).toBe(200);
    const c = await sf('PUT', '/v1/calendar/events/mtg_0009', {
      title: 'Short-lived',
      start,
      end: plus(start, 30),
      status: 'cancelled',
      revision: 2,
    });
    expect(c.status).toBe(200);
    const m = (await feed(owner)).events.find((e) => e.meetingId === r.body.id)!;
    expect(m.status).toBe('cancelled');
    await deliver();
    expect(received).toEqual([]);
  });
});

describe('blocks from SampForce', () => {
  it('show as busy in SampConnect and close booking slots', async () => {
    const start = at(6, 9);
    const r = await sf<{ id: string }>('PUT', '/v1/calendar/blocks/blk_1', {
      start,
      end: plus(start, 240),
      title: 'Offsite',
      person: '',
      source: { app: 'sampforce', type: 'block' },
    });
    expect(r.status).toBe(200);
    const f = await feed(ravi);
    expect(f.blocks.find((b) => b.blockId === r.body.id)).toMatchObject({
      source: 'sampforce',
      userId: null,
      sampforceBlockId: 'blk_1',
    });
    const free = await api<{ slots: { startsAt: string }[] }>(
      h,
      'POST',
      '/v1/meetings/find-times',
      {
        token: owner.accessToken,
        body: {
          attendeeIds: [],
          durationMinutes: 30,
          from: start,
          to: plus(start, 240),
          limit: 10,
        },
      },
    );
    expect(free.body.slots).toEqual([]);
    const busy = await sf<{ busy: { sampforceBlockId?: string }[] }>(
      'GET',
      `/v1/calendar/busy?from=${start}&to=${plus(start, 300)}`,
    );
    expect(busy.body.busy.some((b) => b.sampforceBlockId === 'blk_1')).toBe(true);
    // Not editable here: it belongs to SampForce.
    expect(
      (await api(h, 'DELETE', `/v1/schedule/blocks/${r.body.id}`, { token: owner.accessToken }))
        .status,
    ).toBe(409);
    expect((await sf('DELETE', '/v1/calendar/blocks/blk_1')).status).toBe(204);
    expect((await feed(ravi)).blocks.some((b) => b.blockId === r.body.id)).toBe(false);
  });
});

describe('meetings made in SampConnect go to SampForce', () => {
  let meeting: Meeting;

  it('created: a signed webhook with a unique id, revision and room link', async () => {
    received.length = 0;
    const start = at(7, 10);
    const res = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Proposal review',
        startsAt: start,
        endsAt: plus(start, 60),
        attendeeIds: [ravi.user.userId],
        guests: [{ email: 'li@contoso.example', name: 'Li Wei' }],
        calendar: {
          category: 'sales',
          client: { company: 'Contoso', phone: '+44 20 7946 0000' },
          notes: 'internal only',
        },
      },
    });
    expect(res.status).toBe(201);
    meeting = res.body;
    await deliver();
    const created = received.find((r) => r.json.event === 'calendar.event.created')!;
    expect(verify(created)).toBe(true);
    expect(created.json.id).toMatch(/^scd_/);
    expect(created.json.data).toMatchObject({
      eventId: meeting.meetingId,
      title: 'Proposal review',
      start: meeting.startsAt,
      status: 'confirmed',
      revision: 1,
      changedBy: 'sampconnect',
      company: { name: 'Contoso', domain: 'contoso.example' },
    });
    expect(String(created.json.data.joinUrl)).toMatch(/\/join\//);
    expect(created.body).not.toContain('internal only');
    expect(received.some((r) => r.json.event === 'calendar.busy.changed')).toBe(true);
    // Marked as ours, so SampForce can tell it apart from its own changes.
    expect(
      received
        .filter((r) => r.json.event.startsWith('calendar.'))
        .every((r) => r.json.data.changedBy === 'sampconnect'),
    ).toBe(true);
    const m = (await feed(owner)).events.find((e) => e.meetingId === meeting.meetingId)!;
    expect(m.calendar?.sync.state).toBe('synced');
  });

  it('SampForce links its record (PUT with eventId); a move then goes out as updated', async () => {
    const link = await sf<{ id: string }>('PUT', '/v1/calendar/events/mtg_0002', {
      title: 'Proposal review',
      start: meeting.startsAt,
      end: meeting.endsAt,
      eventId: meeting.meetingId,
      revision: 1,
    });
    expect(link.body.id).toBe(meeting.meetingId);
    received.length = 0;
    const moved = at(8, 12);
    await api(h, 'PATCH', `/v1/meetings/${meeting.meetingId}`, {
      token: owner.accessToken,
      body: { startsAt: moved, endsAt: plus(moved, 60) },
    });
    await deliver();
    const upd = received.find((r) => r.json.event === 'calendar.event.updated')!;
    expect(upd.json.data).toMatchObject({
      eventId: meeting.meetingId,
      sampforceId: 'mtg_0002',
      start: moved,
      revision: 2,
    });
    expect(received.filter((r) => r.json.id === upd.json.id)).toHaveLength(1);
  });

  it('failed deliveries are retried, then marked failed, and Retry sends them again', async () => {
    received.length = 0;
    answer = 500;
    await api(h, 'PATCH', `/v1/meetings/${meeting.meetingId}`, {
      token: owner.accessToken,
      body: { title: 'Proposal review (v2)' },
    });
    await deliver();
    const db = mongo.db(h.dbName);
    const d = await db
      .collection('calendar_webhooks')
      .findOne({ event: 'calendar.event.updated', status: 'pending' });
    expect(d).toMatchObject({ attempts: 1 });
    expect(d!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 20_000);
    let m = (await feed(owner)).events.find((e) => e.meetingId === meeting.meetingId)!;
    expect(m.calendar?.sync.state).toBe('pending');
    // Jump to the last try.
    await db
      .collection('calendar_webhooks')
      .updateOne({ _id: d!._id }, { $set: { attempts: 7, nextAttemptAt: new Date() } });
    await deliver();
    m = (await feed(owner)).events.find((e) => e.meetingId === meeting.meetingId)!;
    expect(m.calendar?.sync).toMatchObject({ state: 'failed' });
    expect(m.calendar?.sync.error).toContain('500');
    const overview = await api<CalendarAdminOverview>(h, 'GET', '/v1/admin/calendar', {
      token: owner.accessToken,
    });
    expect(overview.body.sync.failed).toBeGreaterThan(0);
    expect(overview.body.log.some((l) => !l.ok && l.direction === 'out')).toBe(true);
    expect(overview.body.apiBaseUrl).toBe('https://connect.acme.test/api');

    answer = 200;
    const retry = await api<{ queued: number }>(
      h,
      'POST',
      `/v1/schedule/sync/retry/${meeting.meetingId}`,
      {
        token: owner.accessToken,
      },
    );
    expect(retry.body.queued).toBe(1);
    await deliver();
    m = (await feed(owner)).events.find((e) => e.meetingId === meeting.meetingId)!;
    expect(m.calendar?.sync.state).toBe('synced');
    // The same delivery id was sent each time (SampForce applies it once).
    const ids = received
      .filter((r) => r.json.event === 'calendar.event.updated')
      .map((r) => r.json.id);
    expect(new Set(ids).size).toBe(1);
  });

  it('cancelling it in SampConnect sends calendar.event.deleted', async () => {
    received.length = 0;
    await api(h, 'POST', `/v1/meetings/${meeting.meetingId}/cancel`, { token: owner.accessToken });
    await deliver();
    const del = received.find((r) => r.json.event === 'calendar.event.deleted')!;
    expect(del.json.data).toMatchObject({
      eventId: meeting.meetingId,
      sampforceId: 'mtg_0002',
      status: 'cancelled',
    });
  });
});

describe('availability, booking links and the calendar', () => {
  let page: BookingPage;

  it('holidays, breaks and daily limits close free times', async () => {
    const day = new Date(Date.now() + 10 * DAY).toISOString().slice(0, 10);
    const prefs = await api<CalendarPrefs>(h, 'PUT', '/v1/schedule/prefs', {
      token: ravi.accessToken,
      body: {
        holidays: [{ date: day, label: 'Diwali' }],
        breaks: [{ day: null, start: '12:00', end: '13:00', label: 'Lunch' }],
        reminders: [1440, 60, 15],
      },
    });
    expect(prefs.status).toBe(200);
    const find = (from: string, to: string) =>
      api<{ slots: { startsAt: string }[] }>(h, 'POST', '/v1/meetings/find-times', {
        token: owner.accessToken,
        body: { attendeeIds: [ravi.user.userId], durationMinutes: 30, from, to, limit: 50 },
      });
    expect((await find(`${day}T00:00:00.000Z`, `${day}T23:59:00.000Z`)).body.slots).toEqual([]);
    const other = at(11, 0).slice(0, 10);
    const lunch = (await find(`${other}T11:00:00.000Z`, `${other}T14:00:00.000Z`)).body.slots.map(
      (s) => s.startsAt,
    );
    expect(lunch.some((s) => s.includes('T12:'))).toBe(false);
    expect(lunch.some((s) => s.includes('T11:'))).toBe(true);
    const f = await feed(ravi);
    expect(f.holidays.map((x) => x.label)).toContain('Diwali');
  });

  it('booking links get an unguessable tail and can be regenerated', async () => {
    const res = await api<BookingPage>(h, 'POST', '/v1/booking-pages', {
      token: ravi.accessToken,
      body: {
        title: 'Intro with Ravi',
        durationMinutes: 30,
        durationOptions: [15, 60],
        minNoticeMinutes: 0,
        horizonDays: 30,
        questions: [
          { key: 'company', required: true },
          { key: 'phone', required: false },
        ],
        category: 'discovery',
        cancelNoticeMinutes: 60,
      },
    });
    expect(res.status).toBe(201);
    page = res.body;
    expect(page.slug).toMatch(/^intro-with-ravi-[a-z2-9]{6}$/);
    expect(page.durationOptions).toEqual([15, 30, 60]);
    const again = await api<BookingPage>(
      h,
      'POST',
      `/v1/booking-pages/${page.bookingPageId}/regenerate`,
      {
        token: ravi.accessToken,
        body: {},
      },
    );
    expect(again.body.slug).not.toBe(page.slug);
    expect((await api(h, 'GET', `/v1/book/${page.slug}`)).status).toBe(404);
    page = again.body;
  });

  it('clients book with required details; the meeting carries the client and goes to SampForce', async () => {
    received.length = 0;
    const view = await api<{
      durationOptions: number[];
      questions: unknown[];
      hostTimeZone: string;
    }>(h, 'GET', `/v1/book/${page.slug}`);
    expect(view.body.durationOptions).toEqual([15, 30, 60]);
    const from = at(12, 0);
    const slots = (
      await api<BookingSlotsResponse>(
        h,
        'GET',
        `/v1/book/${page.slug}/slots?from=${from}&to=${plus(from, 1440)}&duration=60`,
      )
    ).body.slots;
    expect(slots.length).toBeGreaterThan(0);
    expect(Date.parse(slots[0]!.endsAt) - Date.parse(slots[0]!.startsAt)).toBe(60 * 60_000);
    const missing = await api(h, 'POST', `/v1/book/${page.slug}`, {
      body: {
        startsAt: slots[0]!.startsAt,
        name: 'Ana',
        email: 'ana@fabrikam.example',
        durationMinutes: 60,
      },
    });
    expect(missing.status).toBe(400);
    const bot = await api(h, 'POST', `/v1/book/${page.slug}`, {
      body: {
        startsAt: slots[0]!.startsAt,
        name: 'Bot',
        email: 'b@x.example',
        company: 'X',
        website: 'spam.example',
      },
    });
    expect(bot.status).toBe(400);
    const ok = await api<BookingConfirmation>(h, 'POST', `/v1/book/${page.slug}`, {
      body: {
        startsAt: slots[0]!.startsAt,
        name: 'Ana',
        email: 'ana@fabrikam.example',
        company: 'Fabrikam',
        phone: '+91 98100 00000',
        purpose: 'Pricing',
        durationMinutes: 60,
      },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.manageUrl).toMatch(/\/book\/manage\//);
    const taken = await api(h, 'POST', `/v1/book/${page.slug}`, {
      body: {
        startsAt: slots[0]!.startsAt,
        name: 'Bo',
        email: 'bo@x.example',
        company: 'Y',
        durationMinutes: 60,
      },
    });
    expect(taken.status).toBe(409);
    const m = (await feed(ravi, '&q=fabrikam')).events[0]!;
    expect(m.calendar).toMatchObject({
      source: 'booking',
      category: 'discovery',
      client: {
        name: 'Ana',
        email: 'ana@fabrikam.example',
        phone: '+91 98100 00000',
        company: 'Fabrikam',
      },
      bookingPageId: page.bookingPageId,
    });
    expect(m.remindMinutes).toEqual([1440, 60, 15]);
    await deliver();
    expect(
      received.some(
        (r) => r.json.event === 'calendar.event.created' && r.json.data.eventId === m.meetingId,
      ),
    ).toBe(true);

    // The client moves it, then cancels it, from their own link.
    const token = ok.body.manageUrl!.split('/book/manage/')[1]!;
    const managed = await api<ManagedBooking>(h, 'GET', `/v1/book/manage/${token}`);
    expect(managed.body).toMatchObject({
      canCancel: true,
      canReschedule: true,
      status: 'scheduled',
    });
    const moved = await api<ManagedBooking>(h, 'POST', `/v1/book/manage/${token}/reschedule`, {
      body: { startsAt: slots[3]!.startsAt },
    });
    expect(moved.status).toBe(201);
    expect(moved.body.startsAt).toBe(slots[3]!.startsAt);
    const cancelled = await api<ManagedBooking>(h, 'POST', `/v1/book/manage/${token}/cancel`, {
      body: { reason: 'Budget moved to Q2' },
    });
    expect(cancelled.body.status).toBe('cancelled');
    const after = (await feed(ravi, '&q=fabrikam')).events[0]!;
    expect(after.calendar?.notes).toContain('Budget moved to Q2');
  });

  it('stats, history, notes and exports come from real data', async () => {
    const stats = await api<CalendarStats>(
      h,
      'GET',
      `/v1/schedule/stats?from=${new Date(Date.now() - DAY).toISOString()}&to=${new Date(Date.now() + 30 * DAY).toISOString()}`,
      { token: owner.accessToken },
    );
    expect(stats.status).toBe(200);
    expect(stats.body.cancelled).toBe(3); // includes the one cancelled by a PUT with status "cancelled"
    expect(stats.body.availableSlots).toBeGreaterThan(0);
    expect(stats.body.sync.connected).toBe(true);
    expect(stats.body.bySource.length).toBeGreaterThanOrEqual(0);

    const history = await api<{ title: string }[]>(
      h,
      'GET',
      '/v1/schedule/history?email=ana@fabrikam.example',
      {
        token: ravi.accessToken,
      },
    );
    expect(history.body).toHaveLength(1);

    const csv = await fetch(
      `${h.url}/v1/schedule/export.csv?from=${new Date(Date.now() - DAY).toISOString()}&to=${new Date(Date.now() + 30 * DAY).toISOString()}`,
      { headers: { authorization: `Bearer ${owner.accessToken}` } },
    ).then((r) => r.text());
    expect(csv).toContain('Proposal review (v2)');
    expect(csv).not.toContain('internal only');
    const ics = await fetch(
      `${h.url}/v1/schedule/export.ics?from=${new Date(Date.now() - DAY).toISOString()}&to=${new Date(Date.now() + 30 * DAY).toISOString()}`,
      { headers: { authorization: `Bearer ${owner.accessToken}` } },
    ).then((r) => r.text());
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('STATUS:CANCELLED');
  });

  it('an ended meeting with no call is marked missed; a person can mark it completed', async () => {
    const db = mongo.db(h.dbName);
    const start = at(2, 10);
    const res = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Old call',
        startsAt: start,
        endsAt: plus(start, 30),
        attendeeIds: [ravi.user.userId],
      },
    });
    await db.collection('meetings').updateOne(
      { _id: res.body.meetingId as never },
      {
        $set: {
          startsAt: new Date(Date.now() - 3 * 3600_000),
          endsAt: new Date(Date.now() - 2 * 3600_000),
        },
      },
    );
    expect(await h.app.get(CalendarService).sweepOutcomes()).toBeGreaterThan(0);
    let m = (await feed(owner)).events.find((e) => e.meetingId === res.body.meetingId)!;
    expect(m.calendar?.state).toBe('missed');
    const done = await api<Meeting>(h, 'PATCH', `/v1/schedule/events/${res.body.meetingId}`, {
      token: owner.accessToken,
      body: { state: 'completed', outcome: 'Agreed next steps', notes: 'Send deck' },
    });
    expect(done.status).toBe(200);
    expect(done.body.calendar).toMatchObject({ state: 'completed', outcome: 'Agreed next steps' });
    const notesOnly = await api(h, 'PATCH', `/v1/schedule/events/${res.body.meetingId}`, {
      token: ravi.accessToken,
      body: { state: 'missed' },
    });
    expect(notesOnly.status).toBe(403);
    await h.app.get(CalendarService).sweepOutcomes();
    m = (await feed(owner)).events.find((e) => e.meetingId === res.body.meetingId)!;
    expect(m.calendar?.state).toBe('completed');
    await h.app.get(GuestsService).flush();
  });
});

describe('every SampConnect meeting and block reaches SampForce (Kunal 2026-12-16)', () => {
  it('internal meetings (no client) go too, because the default is every meeting', async () => {
    received.length = 0;
    const start = at(9, 9);
    const res = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Team stand-up',
        startsAt: start,
        endsAt: plus(start, 15),
        attendeeIds: [ravi.user.userId],
      },
    });
    expect(res.status).toBe(201);
    await deliver();
    const created = received.find(
      (r) =>
        r.json.event === 'calendar.event.created' && r.json.data.eventId === res.body.meetingId,
    );
    expect(created?.json.data).toMatchObject({ title: 'Team stand-up', status: 'confirmed' });
  });

  it('each meeting of a recurring series goes as its own event; cancelling the series deletes them', async () => {
    received.length = 0;
    const start = at(10, 11);
    const res = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Weekly pipeline',
        startsAt: start,
        endsAt: plus(start, 30),
        attendeeIds: [ravi.user.userId],
        recurrence: { frequency: 'weekly', endsAfter: 3 },
      },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    await deliver();
    const made = received.filter(
      (r) => r.json.event === 'calendar.event.created' && r.json.data.title === 'Weekly pipeline',
    );
    expect(made).toHaveLength(3);
    expect(new Set(made.map((r) => r.json.data.eventId)).size).toBe(3);

    received.length = 0;
    await api(h, 'POST', `/v1/meetings/${res.body.meetingId}/cancel`, {
      token: owner.accessToken,
      body: { scope: 'series' },
    });
    await deliver();
    const gone = received.filter((r) => r.json.event === 'calendar.event.deleted');
    expect(gone.length).toBe(3);
  });

  it('busy blocks made here appear in SampForce as "Busy" events and follow changes', async () => {
    received.length = 0;
    const start = at(11, 13);
    const b = await api<{ blockId: string }>(h, 'POST', '/v1/schedule/blocks', {
      token: owner.accessToken,
      body: { startsAt: start, endsAt: plus(start, 120), title: 'Dentist' },
    });
    expect(b.status).toBe(201);
    await deliver();
    const made = received.find(
      (r) => r.json.event === 'calendar.event.created' && r.json.data.type === 'block',
    )!;
    expect(made.json.data).toMatchObject({
      eventId: b.body.blockId,
      title: 'Busy', // titles stay private unless "Show meeting titles in busy times" is on
      start,
      calendar: owner.user.email,
      category: 'busy',
    });
    received.length = 0;
    await api(h, 'DELETE', `/v1/schedule/blocks/${b.body.blockId}`, { token: owner.accessToken });
    await deliver();
    expect(
      received.find(
        (r) => r.json.event === 'calendar.event.deleted' && r.json.data.eventId === b.body.blockId,
      ),
    ).toBeTruthy();
  });

  it('each person sees their own sync, can Sync now (no duplicates) and turn it off', async () => {
    const mine = await api<MySampforceSync>(h, 'GET', '/v1/schedule/sampforce', {
      token: owner.accessToken,
    });
    expect(mine.body).toMatchObject({ available: true, enabled: true, scope: 'all' });
    expect(mine.body.synced).toBeGreaterThan(0);
    expect(mine.body.lastSuccessAt).toBeTruthy();

    received.length = 0;
    const now = await api<SampforceSyncNowResult>(h, 'POST', '/v1/schedule/sampforce/sync', {
      token: owner.accessToken,
    });
    expect(now.status).toBe(200);
    expect(now.body.queued).toBeGreaterThan(0);
    await deliver();
    // Already-sent meetings go again as updates with the same eventId, never as new events.
    const again = received.filter((r) => r.json.data?.title === 'Team stand-up');
    expect(again.length).toBeGreaterThan(0);
    expect(again.every((r) => r.json.event === 'calendar.event.updated')).toBe(true);

    const off = await api<MySampforceSync>(h, 'PATCH', '/v1/schedule/sampforce', {
      token: ravi.accessToken,
      body: { enabled: false },
    });
    expect(off.body.enabled).toBe(false);
    received.length = 0;
    const start = at(12, 15);
    const r = await api<Meeting>(h, 'POST', '/v1/meetings', {
      token: ravi.accessToken,
      body: {
        title: 'Ravi private prep',
        startsAt: start,
        endsAt: plus(start, 30),
        attendeeIds: [owner.user.userId],
      },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    await deliver();
    expect(received.some((x) => x.json.data?.title === 'Ravi private prep')).toBe(false);
    const refused = await api(h, 'POST', '/v1/schedule/sampforce/sync', {
      token: ravi.accessToken,
    });
    expect(refused.status).toBe(400);
  });
});
