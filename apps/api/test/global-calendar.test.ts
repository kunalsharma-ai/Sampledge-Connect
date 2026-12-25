import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDaysYmd,
  calendyDate,
  uuidv7,
  worldEventPath,
  type CalendyEvent,
  type CalendyFile,
  type CalendyState,
  type Notification,
  type PublicWorldEvent,
  type Session,
  type WorldComment,
  type WorldEvent,
  type WorldHolidays,
  type WorldHome,
  type WorldModeration,
  type WorldModerationItem,
  type WorldOptions,
  type WorldPage,
  type WorldParticipant,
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
import { WorldJobs } from '../src/calendy/world-jobs.service.js';
import { TenantDb } from '../src/database/tenant-db.js';

/** Shared events (docs/global-calendar.md). */
let h: Harness;
let db: TenantDb;
let jobs: WorldJobs;
let console_: Session;
/** Acme: owner, Ravi (Sales), Meera (HR). Globex: another organization. Priya: a personal account. */
let owner: Session;
let ravi: Session;
let meera: Session;
let other: Session;
let raviNet: Session;
let teamId: string;

type Err = { error?: { code: string; message: string } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method as never, path, { token: s.accessToken, body });
const W = '/v1/calendy/world';
const TZ = 'Asia/Kolkata';
const today = calendyDate(new Date(), TZ);
const day = (n: number) => addDaysYmd(today, n);
const hm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
const draft = (kind: string, extra: Record<string, unknown> = {}, audience: object = {}) => ({
  eventId: uuidv7(),
  title: 'World Environment Day',
  category: 'international',
  allDay: false,
  date: day(3),
  time: '10:00',
  durationMinutes: 60,
  timeZone: TZ,
  audience: { kind, ...audience },
  ...extra,
});
const feed = async (s: Session) =>
  (await as<WorldEvent[]>(s, 'GET', `${W}/feed?from=${day(-20)}T00:00:00Z&to=${day(40)}T00:00:00Z`))
    .body;
const sees = async (s: Session, id: string) => (await feed(s)).some((e) => e.eventId === id);
const notes = async (s: Session, kind: string, eventId?: string) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50')).body.items.filter(
    (n) => n.kind === kind && (!eventId || n.calendarEventId === eventId),
  );
/** Telling people happens in the background. */
const soon = <T>(fn: () => Promise<T>) => expect.poll(fn, { timeout: 5000, interval: 100 });
const publish = async (s: Session, body: object) => {
  const r = await as<WorldEvent>(s, 'POST', `${W}/events`, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};

beforeAll(async () => {
  h = await startHarness();
  db = h.app.get(TenantDb);
  jobs = h.app.get(WorldJobs);
  const hq = await registerTenant(h, 'SampConnect HQ');
  console_ = hq.session;
  await grantPlatformRole(h, console_, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah');
  other = (await registerTenant(h, 'Globex')).session;
  raviNet = (await as<Session>(ravi, 'POST', '/v1/network/link', { device: device() })).body;
  const tdb = db.for(owner.tenant.tenantId);
  await tdb.users.updateOne({ _id: ravi.user.userId }, { $set: { department: 'Sales' } });
  await tdb.users.updateOne({ _id: meera.user.userId }, { $set: { department: 'HR' } });
  const now = new Date();
  teamId = (
    await tdb.member_groups.insertOne({
      name: 'Launch team',
      description: '',
      color: '#123456',
      memberIds: [ravi.user.userId],
      createdBy: owner.user.userId,
      createdAt: now,
      updatedAt: now,
    })
  )._id;
});
afterAll(() => h.close());

describe('public events', () => {
  let e: WorldEvent;

  it('is one record that appears on everybody’s calendar at once', async () => {
    const sock = await connect(h, other.accessToken);
    const live = nextEvent(sock, 'calendy:changed', (x) => x.scope === 'world');
    const body = draft('public', { countries: ['IN'], city: 'Pune', reminders: [30] });
    e = await publish(owner, body);
    expect(e).toMatchObject({
      status: 'live',
      canEdit: true,
      organizer: { organization: 'Acme Research' },
    });
    await live;
    sock.disconnect();
    for (const s of [ravi, meera, other, raviNet]) expect(await sees(s, e.eventId)).toBe(true);
    // A retry from the same device saves nothing new.
    expect((await as(owner, 'POST', `${W}/events`, body)).status).toBe(201);
    expect(await db.world.events.countDocuments({ _id: e.eventId })).toBe(1);
    // Nobody got a copy: only the organizer has a row of their own.
    expect(await db.world.people.countDocuments({ eventId: e.eventId })).toBe(1);
  });

  it('is changed by its organizer only', async () => {
    for (const s of [ravi, other]) {
      expect((await as(s, 'PATCH', `${W}/events/${e.eventId}`, { title: 'Mine' })).status).toBe(
        403,
      );
      expect((await as(s, 'DELETE', `${W}/events/${e.eventId}`)).status).toBe(403);
      expect((await as(s, 'POST', `${W}/events/${e.eventId}/cancel`, {})).status).toBe(403);
    }
    // Who it is for is told only to the organizer.
    const seen = (await as<WorldEvent>(other, 'GET', `${W}/events/${e.eventId}`)).body;
    expect(seen.canEdit).toBe(false);
    expect(seen.audience).toEqual({ kind: 'public', names: [] });
  });

  it('has a page without signing in; private ones don’t', async () => {
    const open = await api<PublicWorldEvent & Err>(h, 'GET', `${W}/public/${e.eventId}`);
    expect(open.body).toMatchObject({
      title: e.title,
      organizer: { organization: 'Acme Research' },
    });
    expect(JSON.stringify(open.body)).not.toContain(owner.user.userId);
    const hidden = await publish(owner, draft('people', {}, { userIds: [ravi.user.userId] }));
    expect((await api(h, 'GET', `${W}/public/${hidden.eventId}`)).status).toBe(404);
    expect(worldEventPath(e.eventId)).toBe(`/e/${e.eventId}`);
  });

  it('counts answers, reactions and comments once per person', async () => {
    const me = (s: Session, b: object) =>
      as<WorldEvent>(s, 'PUT', `${W}/events/${e.eventId}/me`, b);
    await Promise.all([
      me(ravi, { answer: 'going' }),
      me(ravi, { answer: 'going' }),
      me(other, { answer: 'interested', reaction: '🎉' }),
    ]);
    const r = await me(other, { answer: 'going' });
    expect(r.body.counts).toMatchObject({ going: 2, interested: 0, reactions: { '🎉': 1 } });
    // The Social side of the same person is the same person.
    expect((await feed(raviNet)).find((x) => x.eventId === e.eventId)!.mine.answer).toBe('going');
    expect((await me(raviNet, { saved: true })).body.counts.going).toBe(2);
    await soon(async () => (await notes(owner, 'calendar_update', e.eventId)).length).toBe(3);

    const c = await as<WorldComment>(other, 'POST', `${W}/events/${e.eventId}/comments`, {
      commentId: uuidv7(),
      text: 'See you there',
    });
    expect(c.status).toBe(201);
    const path = `${W}/events/${e.eventId}/comments/${c.body.commentId}`;
    expect((await as(ravi, 'DELETE', path)).status).toBe(403);
    expect((await as(owner, 'DELETE', path)).status).toBe(204);
    const people = await as<WorldPage<WorldParticipant>>(
      ravi,
      'GET',
      `${W}/events/${e.eventId}/people`,
    );
    expect(people.body.items.map((p) => p.name).sort()).toContain('Ravi Kumar');
  });

  it('respects what the organizer switched off', async () => {
    await as(owner, 'PATCH', `${W}/events/${e.eventId}`, {
      options: { comments: false, reactions: false, participants: false, sharing: false },
    });
    const at = `${W}/events/${e.eventId}`;
    expect((await as(ravi, 'GET', `${at}/people`)).status).toBe(403);
    expect((await as(owner, 'GET', `${at}/people`)).status).toBe(200);
    expect((await as(ravi, 'PUT', `${at}/me`, { reaction: '🔥' })).status).toBe(403);
    expect(
      (await as(ravi, 'POST', `${at}/comments`, { commentId: uuidv7(), text: 'Hi' })).status,
    ).toBe(403);
    expect((await as(ravi, 'POST', `${at}/invite`, { userIds: [meera.user.userId] })).status).toBe(
      403,
    );
    expect((await as<WorldEvent>(ravi, 'GET', at)).body.counts.going).toBe(0);
  });

  it('tells those coming when it moves, and when it is cancelled', async () => {
    await as(owner, 'PATCH', `${W}/events/${e.eventId}`, { date: day(4), time: '12:30' });
    await soon(async () => (await notes(ravi, 'calendar_update', e.eventId))[0]?.preview).toMatch(
      /Now .*12:30/,
    );
    const mine = await db.world.people.findOne({ eventId: e.eventId, userId: ravi.user.userId });
    expect(mine!.nextRemindAt!.toISOString()).toBe(`${day(4)}T06:30:00.000Z`);
    await as(owner, 'POST', `${W}/events/${e.eventId}/cancel`, { reason: 'Heavy rain' });
    await soon(async () => (await notes(ravi, 'calendar_update', e.eventId))[0]?.preview).toMatch(
      /Cancelled.*Heavy rain/,
    );
    // Those coming still see it, struck through; others don't meet it any more.
    expect((await feed(ravi)).find((x) => x.eventId === e.eventId)?.status).toBe('cancelled');
    expect(await sees(meera, e.eventId)).toBe(false);
    expect((await as(ravi, 'PUT', `${W}/events/${e.eventId}/me`, { answer: 'going' })).status).toBe(
      409,
    );
  });

  it('gives the last seat to one person', async () => {
    const full = await publish(
      owner,
      draft('public', {
        title: 'Workshop',
        registration: { required: true, capacity: 1, closesOn: null },
      }),
    );
    const r = await Promise.all(
      [ravi, meera, other].map((s) =>
        as(s, 'PUT', `${W}/events/${full.eventId}/me`, { answer: 'going' }),
      ),
    );
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect((await db.world.events.findOne({ _id: full.eventId }))!.counts.going).toBe(1);
  });
});

describe('SampConnect’s approval', () => {
  let e: WorldEvent;
  const list = async (status: string) =>
    (
      await as<WorldPage<WorldModerationItem>>(
        console_,
        'GET',
        `/v1/platform/calendar/events?status=${status}`,
      )
    ).body.items;

  it('holds a member’s public event until it is approved', async () => {
    await as(meera, 'PUT', `${W}/follows/${ravi.user.userId}`);
    e = await publish(ravi, draft('public', { title: 'Yoga in the park' }));
    expect(e.status).toBe('review');
    expect(await sees(ravi, e.eventId)).toBe(true);
    expect(await sees(other, e.eventId)).toBe(false);
    expect((await as(other, 'GET', `${W}/events/${e.eventId}`)).status).toBe(404);
    expect((await api(h, 'GET', `${W}/public/${e.eventId}`)).status).toBe(404);
    expect((await list('review')).map((i) => i.event.eventId)).toContain(e.eventId);
    const r = await as<WorldModeration>(
      console_,
      'POST',
      `/v1/platform/calendar/events/${e.eventId}`,
      {
        action: 'approve',
      },
    );
    expect(r.body.counts.review).toBe(0);
    expect(await sees(other, e.eventId)).toBe(true);
    await soon(async () => (await notes(ravi, 'calendar_update', e.eventId))[0]?.preview).toMatch(
      /Approved/,
    );
  });

  it('looks at it again when its words change, not when its time does', async () => {
    const at = `${W}/events/${e.eventId}`;
    expect((await as<WorldEvent>(ravi, 'PATCH', at, { time: '11:00' })).body.status).toBe('live');
    expect((await as<WorldEvent>(ravi, 'PATCH', at, { title: 'Cheap pills' })).body.status).toBe(
      'review',
    );
    expect(await sees(other, e.eventId)).toBe(false);
    await as(console_, 'POST', `/v1/platform/calendar/events/${e.eventId}`, { action: 'approve' });
  });

  it('takes a reported event down, and never sees private ones', async () => {
    const at = `${W}/events/${e.eventId}`;
    expect((await as(other, 'POST', `${at}/report`, { reason: 'It is an advert' })).status).toBe(
      204,
    );
    expect((await list('reported'))[0]).toMatchObject({ reports: [{ reason: 'It is an advert' }] });
    const secret = await publish(owner, draft('organization', { title: 'Pay review' }));
    expect(
      (
        await as(console_, 'POST', `/v1/platform/calendar/events/${secret.eventId}`, {
          action: 'remove',
        })
      ).status,
    ).toBe(404);
    expect((await as(console_, 'GET', `${W}/events/${secret.eventId}`)).status).toBe(404);
    await as(console_, 'POST', `/v1/platform/calendar/events/${e.eventId}`, {
      action: 'remove',
      reason: 'Advertising',
    });
    expect(await sees(other, e.eventId)).toBe(false);
    expect((await as<WorldEvent>(ravi, 'GET', at)).body).toMatchObject({
      status: 'removed',
      note: 'Advertising',
    });
    expect((await as(ravi, 'PATCH', at, { title: 'Again' })).status).toBe(409);
    for (const s of [owner, ravi])
      expect((await as(s, 'GET', '/v1/platform/calendar')).status).toBe(403);
  });

  it('can switch member publishing off', async () => {
    const { policy } = (await as<WorldModeration>(console_, 'GET', '/v1/platform/calendar')).body;
    await as(console_, 'PUT', '/v1/platform/calendar', { ...policy, members: 'off' });
    expect((await as<WorldOptions>(ravi, 'GET', `${W}/options`)).body.public).toBe('off');
    expect((await as(ravi, 'POST', `${W}/events`, draft('public'))).status).toBe(403);
    await as(console_, 'PUT', '/v1/platform/calendar', policy);
  });
});

describe('inside an organization', () => {
  it('reaches the whole organization and nobody else', async () => {
    const e = await publish(owner, draft('organization', { title: 'Town hall' }));
    expect(await sees(ravi, e.eventId)).toBe(true);
    expect(await sees(meera, e.eventId)).toBe(true);
    expect(await sees(other, e.eventId)).toBe(false);
    for (const [method, path] of [
      ['GET', ''],
      ['GET', '/people'],
      ['GET', '/comments'],
      ['PUT', '/me'],
    ] as const)
      expect(
        (
          await as(
            other,
            method,
            `${W}/events/${e.eventId}${path}`,
            method === 'PUT' ? {} : undefined,
          )
        ).status,
      ).toBe(404);
    await soon(async () => (await notes(meera, 'calendar_event', e.eventId)).length).toBe(1);
    expect(await notes(other, 'calendar_event', e.eventId)).toEqual([]);
    expect((await as(ravi, 'POST', `${W}/events`, draft('organization'))).status).toBe(403);
  });

  it('reaches a team or department only', async () => {
    const team = await publish(owner, draft('groups', { title: 'Sprint' }, { groupIds: [teamId] }));
    expect(team.audience.names).toEqual(['Launch team']);
    expect(await sees(ravi, team.eventId)).toBe(true);
    expect(await sees(meera, team.eventId)).toBe(false);
    expect((await as(meera, 'GET', `${W}/events/${team.eventId}`)).status).toBe(404);
    const hr = await publish(meera, draft('departments', {}, { departments: ['HR'] }));
    expect(await sees(ravi, hr.eventId)).toBe(false);
    // Not a member of that team, or of that department.
    for (const b of [
      draft('groups', {}, { groupIds: [teamId] }),
      draft('departments', {}, { departments: ['Sales'] }),
    ])
      expect((await as(meera, 'POST', `${W}/events`, b)).status).toBe(403);
    // An invitation from somebody else doesn't open it.
    const ask = `${W}/events/${team.eventId}/invite`;
    expect((await as(ravi, 'POST', ask, { userIds: [meera.user.userId] })).status).toBe(403);
    expect((await as(owner, 'POST', ask, { userIds: [meera.user.userId] })).body).toEqual({
      invited: 1,
    });
    expect(await sees(meera, team.eventId)).toBe(true);
  });

  it('reaches chosen people, who are invited by name', async () => {
    const e = await publish(
      ravi,
      draft('people', { title: 'Surprise party' }, { userIds: [meera.user.userId] }),
    );
    await soon(async () => (await notes(meera, 'calendar_invite', e.eventId)).length).toBe(1);
    expect(await sees(meera, e.eventId)).toBe(true);
    // Not even the organization's owner.
    expect(await sees(owner, e.eventId)).toBe(false);
    expect((await as(owner, 'GET', `${W}/events/${e.eventId}`)).status).toBe(404);
    const log = await db.for(owner.tenant.tenantId).audit_logs.findOne({
      action: 'calendar.event_published',
      actorId: ravi.user.userId,
      'metadata.audience': 'people',
    } as never);
    expect(log).toBeTruthy();
    expect(JSON.stringify(log)).not.toContain('Surprise');
    const r = await as<WorldEvent>(meera, 'PUT', `${W}/events/${e.eventId}/me`, {
      answer: 'going',
    });
    expect(r.body.mine).toMatchObject({ answer: 'going', invitedBy: 'Ravi Kumar' });
    expect(
      (await as(ravi, 'POST', `${W}/events`, draft('people', {}, { userIds: [other.user.userId] })))
        .status,
    ).toBe(400);
  });

  it('follows the rules a Super Admin sets', async () => {
    const policy = { organization: 'everyone', teams: 'admins', public: 'nobody' };
    expect((await as(ravi, 'PUT', `${W}/policy`, policy)).status).toBe(403);
    expect((await as(owner, 'PUT', `${W}/policy`, policy)).status).toBe(200);
    expect((await as<WorldOptions>(ravi, 'GET', `${W}/options`)).body).toMatchObject({
      public: 'off',
      organization: true,
      groups: [],
    });
    expect((await as(ravi, 'POST', `${W}/events`, draft('public'))).status).toBe(403);
    await as(owner, 'PUT', `${W}/policy`, {
      organization: 'admins',
      teams: 'members',
      public: 'everyone',
    });
  });

  it('makes one video meeting for the event, and moves and cancels it along', async () => {
    const e = await publish(owner, draft('organization', { title: 'All hands', videoCall: true }));
    expect(e.meetingId).toBeTruthy();
    expect(e.link).toMatch(/^https?:/);
    expect(
      (await as<WorldEvent>(ravi, 'GET', `${W}/events/${e.eventId}`)).body.meetingId,
    ).toBeNull();
    await as(owner, 'PATCH', `${W}/events/${e.eventId}`, { time: '15:00' });
    const m = () => db.for(owner.tenant.tenantId).meetings.findOne({ _id: e.meetingId! });
    expect((await m())!.startsAt.toISOString()).toBe(`${day(3)}T09:30:00.000Z`);
    await as(owner, 'DELETE', `${W}/events/${e.eventId}`);
    expect((await m())!.status).toBe('cancelled');
  });
});

describe('discovering', () => {
  it('searches, filters and pages', async () => {
    for (const [title, country] of [
      ['Hanami picnic', 'JP'],
      ['Carnaval do Rio', 'BR'],
    ] as const)
      await publish(owner, draft('public', { title, countries: [country], category: 'festival' }));
    const find = async (q: string) =>
      (await as<WorldPage<WorldEvent>>(ravi, 'GET', `${W}/discover?${q}`)).body;
    expect((await find('q=hanami')).items.map((e) => e.title)).toEqual(['Hanami picnic']);
    expect((await find('q=brazil')).items.map((e) => e.title)).toEqual(['Carnaval do Rio']);
    expect((await find('region=asia&category=festival')).items).toHaveLength(1);
    expect((await find('country=BR')).items).toHaveLength(1);
    expect((await find(`date=${day(3)}&tz=${TZ}&q=picnic`)).items).toHaveLength(1);
    expect((await find(`date=${day(5)}&tz=${TZ}&q=picnic`)).items).toHaveLength(0);
    expect((await find('when=today')).items).toHaveLength(0);
    const first = await find('limit=1');
    expect(first.next).toBe('1');
    expect((await find('list=mine')).items.every((e) => e.canEdit)).toBe(true);
    const home = (await as<WorldHome>(other, 'GET', `${W}/home`)).body;
    expect(home.countries.map((c) => c.code).sort()).toEqual(['BR', 'JP']);
    expect(home.soon.length).toBeGreaterThan(1);
  });

  it('hides people who blocked each other', async () => {
    const net = db.for(raviNet.tenant.tenantId);
    const otherNet = (await as<Session>(other, 'POST', '/v1/network/link', { device: device() }))
      .body;
    const e = await publish(other, draft('public', { title: 'Globex expo' }));
    expect(await sees(ravi, e.eventId)).toBe(true);
    await net.network_blocks.insertOne({
      userId: otherNet.user.userId,
      blockedUserId: raviNet.user.userId,
      createdAt: new Date(),
    });
    expect(await sees(ravi, e.eventId)).toBe(false);
    expect((await as(ravi, 'GET', `${W}/events/${e.eventId}`)).status).toBe(404);
    expect(await sees(meera, e.eventId)).toBe(true);
  });

  it('knows each country’s own holidays', async () => {
    const get = async (q: string) =>
      (await as<WorldHolidays>(ravi, 'GET', `${W}/holidays?${q}`)).body;
    const year = 'from=2026-01-01&to=2026-12-31';
    const us = await get(`country=US&${year}`);
    expect(us.items).toContainEqual(
      expect.objectContaining({ date: '2026-07-04', type: 'public', country: 'US' }),
    );
    const de = await get(`country=DE&${year}`);
    expect(de.items.some((x) => x.date === '2026-07-04')).toBe(false);
    expect(de.items.some((x) => x.date === '2026-10-03')).toBe(true);
  });
});

describe('reminders', () => {
  it('reminds whoever asked, once, in their own time, and moves repeats on', async () => {
    const at = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + 20 * 60_000);
    const e = await publish(
      owner,
      draft('organization', {
        title: 'Daily stand-up',
        date: calendyDate(at, TZ),
        time: hm(at),
        durationMinutes: 15,
        repeat: { frequency: 'daily' },
        reminders: [15],
      }),
    );
    await as(ravi, 'PUT', `${W}/events/${e.eventId}/me`, { answer: 'going', reminders: [15, 5] });
    const due = new Date(at.getTime() - 15 * 60_000 + 1000);
    await Promise.all([jobs.sweep(due), jobs.sweep(due)]);
    expect((await notes(ravi, 'calendar_reminder', e.eventId)).length).toBe(1);
    expect((await notes(owner, 'calendar_reminder', e.eventId)).length).toBe(1);
    expect(await notes(meera, 'calendar_reminder', e.eventId)).toEqual([]);
    await jobs.sweep(new Date(at.getTime() - 4 * 60_000));
    expect((await notes(ravi, 'calendar_reminder', e.eventId)).length).toBe(2);
    await jobs.sweep(new Date(at.getTime() + 16 * 60_000));
    const next = await db.world.events.findOne({ _id: e.eventId });
    expect(next!.nextDate).toBe(addDaysYmd(e.date, 1));
  });

  it('doesn’t remind somebody who can no longer see it', async () => {
    const at = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + 30 * 60_000);
    const e = await publish(
      owner,
      draft(
        'groups',
        { date: calendyDate(at, TZ), time: hm(at), reminders: [10] },
        { groupIds: [teamId] },
      ),
    );
    await as(ravi, 'PUT', `${W}/events/${e.eventId}/me`, { answer: 'going' });
    const groups = db.for(owner.tenant.tenantId).member_groups;
    await groups.updateOne({ _id: teamId }, { $set: { memberIds: [] } });
    await jobs.sweep(new Date(at.getTime() - 9 * 60_000));
    expect(await notes(ravi, 'calendar_reminder', e.eventId)).toEqual([]);
    await groups.updateOne({ _id: teamId }, { $set: { memberIds: [ravi.user.userId] } });
  });
});

describe('files, ticks and settings', () => {
  const upload = (s: Session, name: string, type: string) =>
    fetch(`${h.url}/v1/calendy/files`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${s.accessToken}`,
        'content-type': type,
        'x-file-name': encodeURIComponent(name),
      },
      body: Buffer.from('%PDF-1.4 agenda'),
    });
  const open = (s: Session, id: string) =>
    fetch(`${h.url}/v1/calendy/files/${id}`, {
      headers: { authorization: `Bearer ${s.accessToken}` },
    });

  it('opens a document for whoever can open its event', async () => {
    const f = (await (await upload(ravi, 'Agenda.pdf', 'application/pdf')).json()) as CalendyFile;
    expect(f).toMatchObject({ fileName: 'Agenda.pdf', mimeType: 'application/pdf' });
    expect((await upload(ravi, 'x.exe', 'application/x-msdownload')).status).toBe(400);
    expect((await open(meera, f.fileId)).status).toBe(404);
    // Somebody else can't put my upload on their event.
    expect(
      (
        await as(
          meera,
          'POST',
          `${W}/events`,
          draft('departments', { fileIds: [f.fileId] }, { departments: ['HR'] }),
        )
      ).status,
    ).toBe(400);
    const e = await publish(ravi, draft('groups', { fileIds: [f.fileId] }, { groupIds: [teamId] }));
    expect(e.files).toEqual([f]);
    expect(await (await open(ravi, f.fileId)).text()).toContain('agenda');
    expect((await open(meera, f.fileId)).status).toBe(404);
    await as(ravi, 'DELETE', `${W}/events/${e.eventId}`);
    expect((await open(ravi, f.fileId)).status).toBe(404);

    const p = (await (await upload(ravi, 'Report.pdf', 'application/pdf')).json()) as CalendyFile;
    const mine = await as<CalendyEvent>(ravi, 'POST', '/v1/calendy/events', {
      eventId: uuidv7(),
      title: 'Doctor',
      type: 'appointment',
      allDay: true,
      date: day(1),
      timeZone: TZ,
      fileIds: [p.fileId],
    });
    expect(mine.body.files).toHaveLength(1);
    expect((await open(ravi, p.fileId)).status).toBe(200);
    expect((await open(owner, p.fileId)).status).toBe(404);
  });

  it('ticks a reminder off, so it isn’t sent, and puts events away', async () => {
    const at = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + 20 * 60_000);
    const id = uuidv7();
    await as(ravi, 'POST', '/v1/calendy/events', {
      eventId: id,
      title: 'Pay the rent',
      type: 'reminder',
      allDay: false,
      date: calendyDate(at, TZ),
      time: hm(at),
      durationMinutes: 15,
      timeZone: TZ,
      reminders: [10],
    });
    const done = await as<CalendyEvent>(ravi, 'PUT', `/v1/calendy/events/${id}/done`, {
      date: calendyDate(at, TZ),
      done: true,
    });
    expect(done.body.done).toEqual([calendyDate(at, TZ)]);
    await h.app.get(CalendyService).sweep(new Date(at.getTime() - 9 * 60_000));
    expect(await notes(ravi, 'calendar_reminder', id)).toEqual([]);
    const put = await as<CalendyEvent>(ravi, 'PATCH', `/v1/calendy/events/${id}`, {
      archived: true,
    });
    expect(put.body.archived).toBe(true);
    expect(
      (await as(meera, 'PUT', `/v1/calendy/events/${id}/done`, { date: day(0), done: true }))
        .status,
    ).toBe(404);
  });

  it('keeps settings saved by an older app, and merges switches', async () => {
    const state = async () =>
      (await as<CalendyState>(meera, 'GET', `/v1/calendy?tz=${TZ}`)).body.prefs;
    await state();
    // As it was saved before this version: none of the new settings.
    await db.for(owner.tenant.tenantId).calendy_prefs.updateOne({ userId: meera.user.userId }, {
      $set: { 'prefs.layers': { meetings: false, birthdays: true }, 'prefs.weekStart': 0 },
      $unset: { 'prefs.clock': '', 'prefs.cities': '', 'prefs.look': '', 'prefs.fixedZone': '' },
    } as never);
    expect(await state()).toMatchObject({
      weekStart: 0,
      layers: { meetings: false, global: true },
      clock: { style: 'digital' },
    });
    await as(meera, 'PUT', '/v1/calendy/prefs', { layers: { global: false } });
    await as(meera, 'PUT', '/v1/calendy/prefs', { fixedZone: 'Europe/London' });
    expect(await state()).toMatchObject({
      layers: { meetings: false, global: false, team: true },
      timeZone: 'Europe/London',
      fixedZone: 'Europe/London',
    });
  });
});

describe('many people and events', () => {
  it('answers a busy month quickly from one record per event', async () => {
    const base = (await db.world.events.findOne({ scope: 'public', status: 'live' }))!;
    await db.world.events.insertMany(
      Array.from({ length: 5000 }, (_, i) => ({
        ...base,
        _id: uuidv7(),
        title: `Event ${i}`,
        score: i % 100,
      })),
    );
    const start = performance.now();
    const events = await feed(meera);
    const took = performance.now() - start;
    expect(events.length).toBeGreaterThan(200);
    expect(events.length).toBeLessThan(900);
    expect(took).toBeLessThan(2500);
  });
});
