import { randomUUID } from 'node:crypto';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  BookingSlots,
  BookingsHome,
  CrmContact,
  MyVisit,
  Notification,
  Order,
  Product,
  PublicBookings,
  PublicVisit,
  Session,
  Visit,
  VisitList,
} from '@sampledge/contracts';
import { addDays, freeDays, leftAt, startsOn } from '../src/business/bookings/slots.js';
import {
  ServiceBookingsService,
  nextReminder,
} from '../src/business/bookings/service-bookings.service.js';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { AutomationEngine } from '../src/business/marketing/automation.engine.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  device,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Bookings (docs/bookings.md): free times worked out by the server, a place that can't be given
 * twice, people whose calendar is busy, and what customer and team can do. Real API and database.
 */
let h: Harness;
let owner: Session;
let mia: Session; // Business seat, not a manager
let outsider: Session;
let asha: Session; // a person on SampConnect
let tenantId: string;
let home: BookingsHome;
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const pub = <T = unknown>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, body === undefined ? {} : { body });
const B = '/v1/business/bookings';
const db = () => h.app.get(TenantDb).for(tenantId);
const eventually = async (check: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 60; i++) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
const mails: { to: string[]; raw: string }[] = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    stream.on('end', () => {
      mails.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
      cb();
    });
  },
});

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '10:00', end: '13:00' }));
/** A day of the business far enough ahead for every notice. */
const day = (n: number) =>
  addDays(new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10), n);
const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`).toISOString();
const customer = { name: 'Ravi Kumar', email: 'ravi@guest.test', phone: '' };
const svc = (name: string) => home.services.find((s) => s.name === name)!;
const slots = async (name: string, date: string, extra = '') =>
  (
    await pub<BookingSlots>(
      'GET',
      `/v1/bookings/${home.settings.slug}/slots?serviceId=${svc(name).id}&from=${date}&days=1${extra}`,
    )
  ).body.days[0]!.slots;
const book = (name: string, startsAt: string, extra: object = {}, s?: Session) => {
  const body = { key: randomUUID(), serviceId: svc(name).id, startsAt, customer, ...extra };
  const slug = home.settings.slug;
  return s
    ? as<{ token: string }>(s, 'POST', `/v1/network/bookings/${slug}`, body)
    : pub<{ token: string }>('POST', `/v1/bookings/${slug}`, body);
};
const visit = async (id: string) => (await as<Visit>(owner, 'GET', `${B}/${id}`)).body;
const idOf = (token: string) => token.split('.')[0]!;
const settings = async (more: object) => {
  const r = await as<BookingsHome>(owner, 'PUT', `${B}/settings`, { ...home.settings, ...more });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  home = r.body;
};
const service = async (body: object) => {
  const r = await as<BookingsHome>(owner, 'POST', `${B}/services`, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  home = r.body;
};

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Stylist');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Olaf Outside');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const saved = await as(owner, 'PUT', '/v1/admin/integrations/smtp', {
    enabled: true,
    values: {
      host: '127.0.0.1',
      port: (smtp.server.address() as AddressInfo).port,
      security: 'none',
      from: 'Northwind <hello@northwind.test>',
    },
  });
  expect(saved.status).toBe(200);
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Asha Rao',
      email: 'asha@people.test',
      password: 'a long enough password',
      device: device(),
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  asha = r.body;
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp.close();
});

describe('free times', () => {
  const s = { id: 's', minutes: 60, bufferMinutes: 15, seats: 1 };
  const T = Date.parse('2027-01-04T10:00:00Z');
  const min = (n: number) => new Date(T + n * 60_000);

  it('keeps the time after a booking free, and one person does one thing at a time', () => {
    const taken = [{ serviceId: 'x', staffId: 'a', startsAt: min(0), freeAt: min(75), people: 1 }];
    const left = (start: number, more = {}) =>
      leftAt({ service: s, staff: ['a', 'b'], taken, busy: [], ...more }, T + start * 60_000).map(
        (x) => x.left,
      );
    expect(left(60)).toEqual([0, 1]);
    expect(left(75)).toEqual([1, 1]);
    // Its own time to clean up counts as well.
    expect(left(-60)).toEqual([0, 1]);
    expect(left(-75)).toEqual([1, 1]);
    const busy = [{ userId: 'b', startsAt: min(100), endsAt: min(110) }];
    expect(left(75, { busy })).toEqual([1, 0]);
  });

  it('shares a class only at the same start, and counts a room by who is there', () => {
    const cls = { ...s, seats: 5 };
    const t = { serviceId: 's', startsAt: min(0), freeAt: min(75), people: 3 };
    const one = (staff: string[] | null, start: number) =>
      leftAt({ service: cls, staff, taken: [{ ...t, staffId: staff ? 'a' : null }], busy: [] }, T + start * 60_000)[0]!.left; // prettier-ignore
    expect([one(['a'], 0), one(['a'], 30)]).toEqual([2, 0]);
    expect([one(null, 0), one(null, 30), one(null, 75)]).toEqual([2, 2, 5]);
  });

  it('follows the clock of the business when it changes, breaks and days off', () => {
    const o = {
      timeZone: 'Europe/Berlin',
      hours: [
        { day: 0, start: '09:00', end: '10:00' },
        { day: 0, start: '14:00', end: '15:30' },
      ],
      daysOff: [{ date: '2027-04-04' }],
      minutes: 60,
      stepMinutes: 30,
    };
    const iso = (d: string) => startsOn(d, o).map((x) => new Date(x).toISOString().slice(11, 16));
    expect(iso('2027-03-21')).toEqual(['08:00', '13:00', '13:30']);
    expect(iso('2027-03-28')).toEqual(['07:00', '12:00', '12:30']);
    expect([iso('2027-04-04'), iso('2027-03-29')]).toEqual([[], []]);
    const f = freeDays({ service: s, staff: [], taken: [], busy: [] }, ['2027-03-21'], {
      ...o,
      people: 1,
      earliest: 0,
      latest: Infinity,
    });
    expect(f.days[0]!.slots).toEqual([]);
  });

  it('reminds at the next moment that is still ahead', () => {
    const start = min(0);
    const H = 3_600_000;
    expect(nextReminder(start, [24, 2], T - 30 * H)?.getTime()).toBe(T - 24 * H);
    expect(nextReminder(start, [24, 2], T - 24 * H)?.getTime()).toBe(T - 2 * H);
    expect(nextReminder(start, [24, 2], T - H)).toBeNull();
  });
});

describe('setting it up', () => {
  it('is for people with the module; only managers change it; closed pages do not exist', async () => {
    expect((await as(outsider, 'GET', `${B}/home`)).status).toBe(403);
    home = (await as<BookingsHome>(owner, 'GET', `${B}/home`)).body;
    expect(home).toMatchObject({ ready: false, settings: { open: false }, services: [] });
    expect((await pub('GET', `/v1/bookings/${home.settings.slug}`)).status).toBe(404);
    expect((await as(mia, 'PUT', `${B}/settings`, home.settings)).status).toBe(403);
    expect((await as(mia, 'POST', `${B}/services`, { name: 'x', minutes: 30 })).status).toBe(403);
    const overlap = await as(owner, 'PUT', `${B}/settings`, {
      ...home.settings,
      hours: [
        { day: 1, start: '09:00', end: '12:00' },
        { day: 1, start: '11:00', end: '13:00' },
      ],
    });
    expect(overlap.status).toBe(400);
    await settings({
      open: true,
      timeZone: 'Asia/Kolkata',
      hours: EVERY_DAY,
      noticeHours: 1,
      changeHours: 12,
      daysOff: [{ date: day(5), label: 'Holiday' }],
    });
  });

  it('offers services with the people who do them, within the limit from the Console', async () => {
    const wrong = await as(owner, 'POST', `${B}/services`, {
      name: 'Cut',
      minutes: 60,
      staffIds: [outsider.user.userId],
    });
    expect(wrong.status).toBe(400);
    await service({
      name: 'Haircut',
      minutes: 60,
      stepMinutes: 60,
      price: 50_000,
      staffIds: [mia.user.userId, owner.user.userId],
      chooseStaff: true,
      placeText: '12 MG Road',
    });
    await service({ name: 'Yoga', minutes: 60, stepMinutes: 60, seats: 3 });
    await service({
      name: 'Advice',
      minutes: 30,
      place: 'online',
      placeText: 'https://meet.example.test/advice',
    });
    await service({ name: 'Hidden', minutes: 30, live: false });
    const tenants = h.app.get(TenantDb).tenants;
    await tenants.updateOne({ _id: tenantId }, { $set: { 'businessSupport.maxServices': 4 } });
    const more = await as(owner, 'POST', `${B}/services`, { name: 'Five', minutes: 30 });
    expect(more.status).toBe(409);
    await tenants.updateOne({ _id: tenantId }, { $unset: { 'businessSupport.maxServices': '' } });

    const p = await pub<PublicBookings>('GET', `/v1/bookings/${home.settings.slug}`);
    expect(p.body.services.map((s) => s.name)).toEqual(['Haircut', 'Yoga', 'Advice']);
    expect(p.body.services[0]!.staff.map((s) => s.name).sort()).toContain('Mia Stylist');
    // The link is for people who booked.
    expect(JSON.stringify(p.body)).not.toContain('meet.example.test');
    expect(await slots('Haircut', day(5))).toEqual([]);
    expect((await slots('Haircut', day(2))).map((s) => s.at)).toEqual(
      ['10:00', '11:00', '12:00'].map((t) => at(day(2), t)),
    );
  });
});

describe('booking', () => {
  let token: string;

  it('takes a guest once, tells both sides, makes a lead and fills the calendar', async () => {
    const start = at(day(2), '10:00');
    const body = { key: randomUUID(), staffId: mia.user.userId };
    const [a, b] = await Promise.all([book('Haircut', start, body), book('Haircut', start, body)]);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.body.token).toBe(a.body.token);
    token = a.body.token;
    const v = await visit(idOf(token));
    expect(v).toMatchObject({
      number: 1,
      status: 'confirmed',
      staffId: mia.user.userId,
      price: 50_000,
      source: 'page',
    });
    expect(await eventually(() => mails.some((m) => m.to[0] === 'ravi@guest.test'))).toBe(true);
    const told = await eventually(async () => {
      const r = await as<{ items: Notification[] }>(mia, 'GET', '/v1/notifications');
      return r.body.items.some((n) => n.serviceBookingId === v.id);
    });
    expect(told).toBe(true);
    const c = await as<CrmContact>(owner, 'GET', `/v1/business/crm/contacts/${v.contactId}`);
    expect(JSON.stringify(c.body)).toContain('"source":"bookings"');
    const block = await db().calendar_blocks.findOne({ serviceBookingId: v.id });
    expect(block).toMatchObject({ userId: mia.user.userId, source: 'business' });
    const del = await as(mia, 'DELETE', `/v1/schedule/blocks/${block!._id}`);
    expect(del.status).toBe(409);
  });

  it('never gives a place twice, and gives the other person when nobody was chosen', async () => {
    const start = at(day(2), '10:00');
    const again = await book('Haircut', start, { staffId: mia.user.userId });
    expect(again.status).toBe(409);
    const mixed = await Promise.all(
      ['a', 'b', 'c'].map((x) =>
        book('Haircut', start, { customer: { ...customer, email: `${x}@guest.test` } }),
      ),
    );
    expect(mixed.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect((await slots('Haircut', day(2))).map((s) => s.at)).not.toContain(start);
    const odd = await book('Haircut', at(day(2), '10:30'));
    const off = await book('Haircut', at(day(5), '10:00'));
    const far = await book('Haircut', at(day(300), '10:00'));
    expect([odd.status, off.status, far.status]).toEqual([409, 409, 409]);
  });

  it('counts the places of a class', async () => {
    const start = at(day(3), '10:00');
    expect((await book('Yoga', start, { people: 4 })).status).toBe(400);
    const two = await Promise.all([
      book('Yoga', start, { people: 2, customer: { ...customer, email: 'd@guest.test' } }),
      book('Yoga', start, { people: 2, customer: { ...customer, email: 'e@guest.test' } }),
    ]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await slots('Yoga', day(3)))[0]).toEqual({ at: start, left: 1 });
    expect((await slots('Yoga', day(3), '&people=2')).map((s) => s.at)).not.toContain(start);
  });

  it('does not offer somebody who has a meeting or blocked the time', async () => {
    const start = at(day(4), '11:00');
    for (const s of [owner, mia])
      expect(
        (
          await as(s, 'POST', '/v1/schedule/blocks', {
            startsAt: start,
            endsAt: at(day(4), '11:30'),
            title: 'Dentist',
          })
        ).status,
      ).toBeLessThan(300);
    expect((await slots('Haircut', day(4))).map((s) => s.at)).not.toContain(start);
    const team = await as(owner, 'POST', B, {
      key: randomUUID(),
      serviceId: svc('Haircut').id,
      startsAt: start,
      customer,
    });
    expect(team.status).toBe(409);
  });

  it('lets the customer move and cancel in time, with their link only', async () => {
    const V = `/v1/booking-visits/${token}`;
    expect((await pub('GET', `${V.slice(0, -3)}abc`)).status).toBe(404);
    const free = await pub<BookingSlots>('GET', `${V}/slots?serviceId=x&from=${day(2)}&days=1`);
    // Their own place does not stand in their way.
    expect(free.body.days[0]!.slots.map((s) => s.at)).toContain(at(day(2), '10:00'));
    const to = at(day(6), '12:00');
    const moved = await pub<PublicVisit>('POST', `${V}/move`, { startsAt: to });
    expect(moved.body, JSON.stringify(moved.body)).toMatchObject({ startsAt: to, canChange: true });
    expect(moved.body).not.toHaveProperty('teamNote');
    const block = await db().calendar_blocks.findOne({ serviceBookingId: idOf(token) });
    expect(block!.startsAt.toISOString()).toBe(to);

    await settings({ changeHours: 720 });
    const late = await pub<{ error: { message: string } }>('POST', `${V}/cancel`, {});
    expect(late.status).toBe(409);
    await settings({ changeHours: 12 });
    const gone = await pub<PublicVisit>('POST', `${V}/cancel`, {});
    expect(gone.body).toMatchObject({ status: 'cancelled', canChange: false });
    expect(await db().calendar_blocks.countDocuments({ serviceBookingId: idOf(token) })).toBe(0);
    expect((await slots('Haircut', day(6))).map((s) => s.at)).toContain(to);
  });

  it('waits for a yes when the business wants that, and tells the link only then', async () => {
    await settings({ autoConfirm: false });
    const r = await book(
      'Advice',
      at(day(2), '10:30'),
      { customer: { ...customer, email: 'asha@people.test' } },
      asha,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const see = async () => (await pub<PublicVisit>('GET', `/v1/booking-visits/${r.body.token}`)).body; // prettier-ignore
    expect(await see()).toMatchObject({ status: 'pending', placeText: '' });
    const id = idOf(r.body.token);
    expect((await db().service_bookings.findOne({ _id: id }))!.remindAt).toBeNull();
    const list = await as<VisitList>(mia, 'GET', `${B}?filter=pending`);
    expect(list.body.bookings.map((b) => b.id)).toEqual([id]);
    const early = await as(mia, 'PATCH', `${B}/${id}`, { status: 'completed' });
    expect(early.status).toBe(409);
    const yes = await as<Visit>(mia, 'PATCH', `${B}/${id}`, { status: 'confirmed' });
    expect(yes.body, JSON.stringify(yes.body)).toMatchObject({ status: 'confirmed', signedIn: true, contactGuess: false }); // prettier-ignore
    expect(await see()).toMatchObject({ placeText: 'https://meet.example.test/advice' });
    const mine = await as<{ bookings: MyVisit[] }>(asha, 'GET', '/v1/network/bookings');
    expect(mine.body.bookings).toMatchObject([{ serviceName: 'Advice', status: 'confirmed' }]);
    await settings({ autoConfirm: true });
  });
});

describe('afterwards', () => {
  it('reminds once, only who is confirmed', async () => {
    const r = await book('Yoga', at(day(3), '12:00'), {
      customer: { ...customer, email: 'remind@guest.test' },
    });
    const id = idOf(r.body.token);
    const to = () => mails.filter((m) => m.to[0] === 'remind@guest.test' && /reminder/i.test(m.raw)); // prettier-ignore
    const remind = (d: Date) => h.app.get(ServiceBookingsService).remind(d);
    await remind(new Date());
    expect(to()).toHaveLength(0);
    const due = new Date(Date.parse(at(day(3), '12:00')) - 24 * 3_600_000 + 1000);
    await Promise.all([remind(due), remind(due)]);
    expect(await eventually(() => to().length === 1)).toBe(true);
    await remind(due);
    expect(to()).toHaveLength(1);
    expect((await db().service_bookings.findOne({ _id: id }))!.remindAt).toBeNull();
  });

  it('is closed by the team, makes an order for what it sells, and starts a workflow', async () => {
    const A = '/v1/business/automation/workflows';
    const wf = await as<{ id: string }>(owner, 'POST', A, {
      name: 'Did not come',
      trigger: { type: 'booking_status', bookingStatus: 'no_show' },
      start: 'a',
      steps: [
        { id: 'a', next: null, type: 'update_contact', lifecycle: null, addTags: ['missed'], removeTags: [] }, // prettier-ignore
      ],
    });
    expect((await as(owner, 'POST', `${A}/${wf.body.id}/activate`)).status).toBeLessThan(300);

    const p = await as<Product>(owner, 'POST', '/v1/business/shop/products', {
      kind: 'service',
      name: 'Haircut',
      price: 50_000,
    });
    const { id: _, url: _u, upcoming: _n, ...cut } = svc('Haircut');
    const linked = await as<BookingsHome>(owner, 'PUT', `${B}/services/${svc('Haircut').id}`, {
      ...cut,
      productId: p.body.id,
    });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    // The team may agree on a time outside the opening times.
    const made = await as<Visit>(mia, 'POST', B, {
      key: randomUUID(),
      serviceId: svc('Haircut').id,
      startsAt: at(day(7), '20:15'),
      customer: { ...customer, email: 'late@guest.test' },
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = made.body.id;
    const first = await as<Visit>(owner, 'POST', `${B}/${id}/order`, {});
    const second = await as<Visit>(owner, 'POST', `${B}/${id}/order`, {});
    expect(first.body.orderId, JSON.stringify(first.body)).toBeTruthy();
    expect(second.body.orderId).toBe(first.body.orderId);
    const o = await as<Order>(owner, 'GET', `/v1/business/orders/${first.body.orderId}`);
    expect(o.body).toMatchObject({ total: 50_000, customer: { email: 'late@guest.test' } });

    await db().service_bookings.updateOne({ _id: id }, { $set: { startsAt: new Date(Date.now() - 3_600_000), endsAt: new Date() } }); // prettier-ignore
    const missed = await as<Visit>(mia, 'PATCH', `${B}/${id}`, { status: 'no_show' });
    expect(missed.body).toMatchObject({ status: 'no_show', next: ['completed'] });
    const seen = await pub<PublicVisit>('GET', `/v1/booking-visits/${made.body.link.split('/').at(-1)}`); // prettier-ignore
    expect(JSON.stringify(seen.body)).not.toMatch(/no_show|Did not come/);
    expect(seen.body.orderLink).toContain('/shop/order/');
    const tagged = await eventually(async () => {
      await h.app.get(AutomationBus).idle();
      await h.app.get(AutomationEngine).runDue();
      return !!(await db().crm_contacts.findOne({ emails: 'late@guest.test', tags: 'missed' }));
    });
    expect(tagged).toBe(true);
    expect((await as(mia, 'GET', `${B}/export`)).status).toBe(403);
    const n = await as<{ noShow: number }>(mia, 'GET', `${B}/numbers?days=7`);
    expect(n.body.noShow).toBe(1);
  });
});
