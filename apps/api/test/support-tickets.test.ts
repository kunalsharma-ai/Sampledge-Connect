import { activityAbout } from '../src/business/activity/business-activity.service.js';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BUSINESS_ACTIVITY,
  type BusinessAccessView,
  type BusinessActivityPage,
  type BusinessMe,
  type HelpArticle,
  type PublicHelp,
  type PublicTicket,
  type Session,
  type SupportHome,
  type Ticket,
  type TicketFile,
  type TicketList,
} from '@sampledge/contracts';
import { TicketsService } from '../src/business/tickets/tickets.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Tickets & Help, roles and activity (docs/support-tickets.md, docs/business-roles.md). */
let h: Harness;
let owner: Session;
let mia: Session;
let sam: Session;
let other: Session;
let tenantId: string;
const S = '/v1/business/support';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const pub = <T = unknown>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1${path}`, body === undefined ? {} : { body });
const db = () => h.app.get(TenantDb).for(tenantId);
const role = (s: Session, roleId: string) =>
  as<BusinessAccessView>(owner, 'PUT', `/v1/business/access/${s.user.userId}`, { seat: true, roleId }); // prettier-ignore
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

beforeAll(async () => {
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    FILES_URL_SECRET: 'a secret that is long enough for the tests',
  });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Office');
  sam = await inviteAndLogin(h, owner, ws.slug, 'Sam Sales');
  await enableBusiness(h, tenantId, [mia.user.userId, sam.user.userId]);
  other = (await registerTenant(h, 'Contoso')).session;
  await enableBusiness(h, other.tenant.tenantId);
}, 120_000);
afterAll(() => h?.close());

describe('roles', () => {
  it('hold every request to look, work or manage', async () => {
    expect((await role(mia, 'support')).status).toBe(200);
    expect((await role(sam, 'analyst')).status).toBe(200);
    const me = (await as<BusinessMe>(mia, 'GET', '/v1/business/me')).body;
    expect(me.levels).toMatchObject({ support: 'work', orders: 'view' });
    expect(me.modules).not.toContain('broadcasts');
    expect(me.canManage).toBe(false);
    // Work: contacts yes, the pipeline no. Look: nothing.
    const c = { name: 'Lena', emails: ['lena@shopper.test'] };
    expect((await as(mia, 'POST', '/v1/business/crm/contacts', c)).status).toBe(201);
    expect((await as(sam, 'GET', '/v1/business/crm/contacts')).status).toBe(200);
    const no = await as(sam, 'POST', '/v1/business/crm/contacts', { name: 'X', emails: ['x@y.test'] }); // prettier-ignore
    expect(no.status).toBe(403);
    expect(JSON.stringify(no.body)).toContain('view_only');
    expect((await as(mia, 'GET', '/v1/business/broadcasts/overview')).status).toBe(403);
    // Only somebody who may give Business sees or changes who has it.
    expect((await role(mia, 'admin')).status).toBe(200);
    expect((await as(mia, 'GET', '/v1/business/access')).status).toBe(403);
    expect((await as(mia, 'POST', '/v1/business/access/roles', { name: 'Boss', levels: { crm: 'manage' } })).status).toBe(403); // prettier-ignore
    const shop = await as(mia, 'GET', '/v1/business/shop');
    expect(shop.body).toMatchObject({ canManage: true });
  });

  it('of your own reach everybody who has them, at once', async () => {
    const make = await as<BusinessAccessView>(owner, 'POST', '/v1/business/access/roles', {
      name: 'Front desk',
      levels: { bookings: 'work', crm: 'view' },
    });
    expect(make.status, JSON.stringify(make.body)).toBe(201);
    const id = make.body.roles.find((r) => r.name === 'Front desk')!.id;
    await role(sam, id);
    expect((await as(sam, 'GET', '/v1/business/crm/contacts')).status).toBe(200);
    await as(owner, 'PUT', `/v1/business/access/roles/${id}`, {
      name: 'Front desk',
      levels: { bookings: 'manage' },
    });
    expect((await as(sam, 'GET', '/v1/business/crm/contacts')).status).toBe(403);
    expect((await as<BusinessMe>(sam, 'GET', '/v1/business/me')).body.levels).toEqual({ bookings: 'manage' }); // prettier-ignore
    const gone = await as<BusinessAccessView>(owner, 'DELETE', `/v1/business/access/roles/${id}`);
    const now = gone.body.people.find((p) => p.userId === sam.user.userId)!;
    expect(now).toMatchObject({ roleId: null, levels: { bookings: 'manage' } });
    expect((await as(owner, 'DELETE', '/v1/business/access/roles/admin')).status).toBe(404);
    expect((await as(other, 'PUT', `/v1/business/access/roles/${id}`, { name: 'Z2', levels: { crm: 'view' } })).status).toBe(404); // prettier-ignore
  });
});

describe('tickets', () => {
  let home: SupportHome;
  let slug: string;
  let link: string;
  let id: string;
  const token = () => link.split('/').at(-1)!;
  const file = async (path: string, bytes: Buffer, session?: Session) => {
    const res = await fetch(`${h.url}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: new Uint8Array(bytes),
    });
    return { status: res.status, body: (await res.json()) as TicketFile };
  };

  it('take questions only while the page is open', async () => {
    await role(mia, 'support');
    await role(sam, 'support_manager');
    home = (await as<SupportHome>(owner, 'GET', `${S}/home`)).body;
    slug = home.settings.slug;
    expect((await pub('GET', `/support-pages/${slug}`)).status).toBe(404);
    const settings = {
      ...home.settings,
      on: true,
      lateTo: owner.user.userId,
      categories: [{ id: 'delivery', name: 'Delivery', ownerId: mia.user.userId }],
    };
    expect((await as(mia, 'PUT', `${S}/settings`, settings)).status).toBe(403);
    expect((await as(sam, 'PUT', `${S}/settings`, settings)).status).toBe(200);
    const page = (await pub<PublicHelp>('GET', `/support-pages/${slug}`)).body;
    expect(page.categories).toEqual([{ id: 'delivery', name: 'Delivery' }]);
    expect(JSON.stringify(page)).not.toMatch(/ownerId|lateTo|due/);
    const theirs = (await as<SupportHome>(other, 'GET', `${S}/home`)).body.settings;
    expect((await as(other, 'PUT', `${S}/settings`, { ...theirs, slug })).status).toBe(409);
  });

  it('are made once, given to the right person, and nobody is added twice', async () => {
    const body = {
      key: randomUUID(),
      name: 'Lena',
      email: 'Lena@Shopper.test',
      subject: 'Parcel is late',
      text: 'Where is it?',
      categoryId: 'delivery',
    };
    const r = await pub<{ link: string }>('POST', `/support-pages/${slug}/tickets`, body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    link = r.body.link;
    const twice = await pub<{ link: string }>('POST', `/support-pages/${slug}/tickets`, body);
    expect(twice.body.link).toBe(link);
    const list = (await as<TicketList>(mia, 'GET', `${S}/tickets?view=mine`)).body;
    expect(list.tickets).toHaveLength(1);
    expect(list.tickets[0]).toMatchObject({ number: 1, status: 'new', assigneeId: mia.user.userId }); // prettier-ignore
    id = list.tickets[0]!.id;
    expect(await db().crm_contacts.countDocuments({ emails: 'lena@shopper.test' })).toBe(1);
    const bell = await as(mia, 'GET', '/v1/notifications');
    expect(JSON.stringify(bell.body)).toContain('sent ticket 1');
    // A program is told that all is well, and nothing happens.
    await pub('POST', `/support-pages/${slug}/tickets`, { ...body, key: randomUUID(), website: 'x' }); // prettier-ignore
    expect(await db().support_tickets.countDocuments({})).toBe(1);
    expect((await as(other, 'GET', `${S}/tickets/${id}`)).status).toBe(404);
  });

  it('keep notes and events away from the customer, and the link to whoever has it', async () => {
    await as(mia, 'POST', `${S}/tickets/${id}/note`, {
      key: randomUUID(),
      text: 'Carrier lost it',
    });
    const r = await as<Ticket>(mia, 'POST', `${S}/tickets/${id}/reply`, {
      key: randomUUID(),
      text: 'Which street?',
    });
    expect(r.body, JSON.stringify(r.body)).toMatchObject({ status: 'waiting', replyDueAt: null });
    // No mail server here: the team sees that it did not reach the customer.
    expect(r.body.messages.at(-1)!.problem).toBeTruthy();
    const seen = await pub<PublicTicket>('GET', `/support-tickets/${token()}`);
    expect(seen.body.messages.map((m) => m.text)).toEqual(['Where is it?', 'Which street?']);
    expect(JSON.stringify(seen.body)).not.toMatch(/Carrier|problem|assignee/);
    expect((await pub('GET', `/support-tickets/${token().slice(0, -2)}xx`)).status).toBe(404);
    expect((await pub('GET', `/support-tickets/${id}`)).status).toBe(404);
  });

  it('take pictures by what they are, not by their name', async () => {
    const bad = await file(`/v1/support-tickets/${token()}/files?name=a.png`, Buffer.from('Just some words')); // prettier-ignore
    expect(bad.status).toBe(400);
    const ok = await file(`/v1/support-tickets/${token()}/files?name=../door.png`, PNG);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.name).toBe('..door.png');
    const r = await pub<PublicTicket>('POST', `/support-tickets/${token()}/reply`, {
      key: randomUUID(),
      text: 'Hill Street 4',
      files: [ok.body.id],
    });
    expect(r.body.status).toBe('open');
    expect(r.body.messages.at(-1)!.files[0]!.url).toBeTruthy();
    // Not a file of another ticket.
    const two = await as<Ticket>(mia, 'POST', `${S}/tickets`, { name: 'Bo', subject: 'Refund', text: 'Please' }); // prettier-ignore
    const steal = await as(mia, 'POST', `${S}/tickets/${two.body.id}/reply`, { key: randomUUID(), text: 'x', files: [ok.body.id] }); // prettier-ignore
    expect(steal.status).toBe(400);
  });

  it('are late by the clock, once, and can be escalated', async () => {
    const tickets = h.app.get(TicketsService);
    await tickets.sweep(new Date(Date.now() + 30 * 3_600_000));
    await tickets.sweep(new Date(Date.now() + 31 * 3_600_000));
    const bell = JSON.stringify((await as(owner, 'GET', '/v1/notifications')).body);
    expect(bell.split('ticket 1 needs an answer now').length).toBeGreaterThan(1);
    expect(await db().notifications.countDocuments({ userId: owner.user.userId, businessTarget: `support:${id}`, actorId: 'late' } as never)).toBe(1); // prettier-ignore
    const e = await as<Ticket>(mia, 'POST', `${S}/tickets/${id}/escalate`, { toId: sam.user.userId, note: 'Third time' }); // prettier-ignore
    expect(e.body).toMatchObject({
      escalated: true,
      priority: 'high',
      assigneeId: sam.user.userId,
    });
    const bad = await as(mia, 'PATCH', `${S}/tickets/${id}`, { assigneeId: other.user.userId });
    expect(bad.status).toBe(400);
  });

  it('are solved, opened again by the customer, and close by themselves', async () => {
    const tickets = h.app.get(TicketsService);
    await as(sam, 'PATCH', `${S}/tickets/${id}`, {
      status: 'solved',
      resolution: 'New parcel sent',
    });
    let t = (await pub<PublicTicket>('GET', `/support-tickets/${token()}`)).body;
    expect(t).toMatchObject({ status: 'solved', resolution: 'New parcel sent', open: true });
    await pub('POST', `/support-tickets/${token()}/reply`, {
      key: randomUUID(),
      text: 'Wrong one',
    });
    const again = (await as<Ticket>(sam, 'GET', `${S}/tickets/${id}`)).body;
    expect(again).toMatchObject({ status: 'open', reopened: 1, solvedAt: null });
    expect(again.replyDueAt).not.toBeNull();
    await as(sam, 'POST', `${S}/tickets/${id}/reply`, { key: randomUUID(), text: 'Now the right one', status: 'solved' }); // prettier-ignore
    await tickets.sweep(new Date(Date.now() + 8 * 86_400_000));
    t = (await pub<PublicTicket>('GET', `/support-tickets/${token()}`)).body;
    expect(t).toMatchObject({ status: 'closed', open: false });
    const late = await pub('POST', `/support-tickets/${token()}/reply`, { key: randomUUID(), text: 'Hi' }); // prettier-ignore
    expect(late.status).toBe(409);
    const num = await as<{ sections: { metrics: { key: string; value: number }[] }[] }>(owner, 'GET', '/v1/business/reports?period=7&parts=support'); // prettier-ignore
    expect(num.status, JSON.stringify(num.body)).toBe(200);
    const of = (k: string) => num.body.sections[0]!.metrics.find((m) => m.key === k)?.value;
    expect([of('tickets_new'), of('tickets_solved'), of('tickets_reopened')]).toEqual([2, 1, 1]);
  });

  it('answer the same for every address that asks for its link', async () => {
    const a = await pub('POST', `/support-pages/${slug}/find`, { email: 'lena@shopper.test' });
    const b = await pub('POST', `/support-pages/${slug}/find`, { email: 'nobody@shopper.test' });
    expect(a.body).toEqual(b.body);
    expect(JSON.stringify(a.body)).not.toContain('ticket');
  });
});

describe('help', () => {
  it('shows what a manager put online, never drafts or what is for the team', async () => {
    const { slug } = (await as<SupportHome>(owner, 'GET', `${S}/home`)).body.settings;
    const add = (s: Session, a: object) =>
      as<HelpArticle>(s, 'POST', `${S}/articles`, { title: 'Sending back', body: 'Within 14 days', ...a }); // prettier-ignore
    expect((await add(mia, { live: true })).status).toBe(403);
    const draft = await add(mia, {});
    expect(draft.status).toBe(201);
    await add(owner, { title: 'Our secret prices', live: true, team: true });
    await add(owner, {
      title: 'Closed on Monday',
      kind: 'notice',
      live: true,
      until: '2020-01-01',
    });
    const page = async () => (await pub<PublicHelp>('GET', `/support-pages/${slug}`)).body;
    expect(await page()).toMatchObject({ articles: [], notices: [] });
    await as(sam, 'PUT', `${S}/articles/${draft.body.id}`, { title: 'Sending back', body: 'Within 14 days', live: true }); // prettier-ignore
    expect((await page()).articles).toMatchObject([{ title: 'Sending back' }]);
    expect((await as(mia, 'PUT', `${S}/articles/${draft.body.id}`, { title: 'Mine', body: 'No' })).status).toBe(403); // prettier-ignore
    await pub('GET', `/support-pages/${slug}/articles/${draft.body.id}`);
    await pub('POST', `/support-pages/${slug}/articles/${draft.body.id}/helped`, { yes: true });
    const a = (await as<SupportHome>(sam, 'GET', `${S}/home`)).body.articles;
    expect(a.find((x) => x.id === draft.body.id)).toMatchObject({ views: 1, helped: 1 });
  });
});

describe('activity', () => {
  it('has words for every change that Business can make', () => {
    const missing: string[] = [];
    const walk = (
      stack: {
        route?: { path: string; methods: Record<string, boolean> };
        handle?: { stack?: never[] };
      }[],
    ) => {
      // prettier-ignore
      for (const l of stack) {
        const path = /^\/api\/v1\/business\/(.+?)\/?$/.exec(l.route?.path ?? '')?.[1];
        if (path)
          for (const m of Object.keys(l.route!.methods)) {
            const what = `${m.toUpperCase()} ${path}`;
            if (m !== 'get' && m !== '_all' && !(what in BUSINESS_ACTIVITY)) missing.push(what);
          }
        if (l.handle?.stack) walk(l.handle.stack);
      }
    };
    const { router } = h.app.getHttpAdapter().getInstance() as { router: { stack: never[] } };
    walk(router.stack);
    expect(missing).toEqual([]);
  });

  it('says who did what to managers, without names of customers', async () => {
    expect((await as(mia, 'GET', '/v1/business/activity')).status).toBe(403);
    const page = (await as<BusinessActivityPage>(owner, 'GET', '/v1/business/activity')).body;
    const lines = page.rows.map((r) => `${r.who.name} ${r.words} ${r.about}`.trim());
    expect(lines).toContain('Mia Office added a contact');
    expect(lines).toContain('Sam Sales changed the support settings');
    expect(lines.some((l) => l.includes('changed who has Business Mia Office'))).toBe(true);
    expect(JSON.stringify(page)).not.toContain('Lena');
    // Only what the business named itself; of customers' records a number at most.
    const lena = { name: 'Lena', title: 'Lena', code: 'LENA1' };
    for (const what of Object.keys(BUSINESS_ACTIVITY).filter((k) =>
      /loyalty|crm|enquiries|suppressions|enrol|runs|orders|tickets|bookings$|bookings\/:/.test(k),
    ))
      expect(`${what} ${activityAbout(what, lena, lena)}`).toBe(`${what} `);
    expect(activityAbout('POST orders', { number: 12, name: 'Lena' }, {})).toBe('12');
    expect(activityAbout('POST campaigns', { name: 'Spring' }, {})).toBe('Spring');
    const mine = (await as<BusinessActivityPage>(owner, 'GET', '/v1/business/activity?module=support&userId=' + mia.user.userId)).body; // prettier-ignore
    expect(mine.rows.every((r) => r.module === 'support' && r.who.name === 'Mia Office')).toBe(true); // prettier-ignore
  });
});
