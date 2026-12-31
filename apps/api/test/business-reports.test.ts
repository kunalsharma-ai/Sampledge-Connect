import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  reportRange,
  type BusinessReport,
  type BusinessReportsHome,
  type Notification,
  type ReportMetricKey,
  type Session,
} from '@sampledge/contracts';
import {
  BusinessReportsService,
  nextSend,
} from '../src/business/reports/business-reports.service.js';
import { median } from '../src/business/reports/report-numbers.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Analytics & Reports (docs/business-reports.md): numbers from real records, files, emails. */
let h: Harness;
let owner: Session;
let mia: Session; // Business seat, not a manager
let outsider: Session;
let tenantId: string;
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const R = '/v1/business/reports';
const db = () => h.app.get(TenantDb).for(tenantId);
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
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
const metric = (r: BusinessReport, key: ReportMetricKey) =>
  r.sections.flatMap((s) => s.metrics).find((m) => m.key === key)!;
const table = (r: BusinessReport, key: string) =>
  r.sections.flatMap((s) => s.tables).find((t) => t.key === key);

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Sales');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Olaf Outside');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const t = db();
  const contact = async (n: number, days: number, lifecycle: string, source: string) =>
    (
      await t.crm_contacts.insertOne({
        kind: 'person',
        name: `Person ${n}`,
        nameLower: `person ${n}`,
        emails: [],
        phones: [],
        source,
        lifecycle,
        ownerId: null,
        tags: [],
        customFields: {},
        consent: {},
        createdBy: owner.user.userId,
        createdAt: ago(days),
        updatedAt: ago(days),
      } as never)
    )._id;
  const a = await contact(1, 2, 'customer', 'shop');
  await contact(2, 3, 'lead', 'website');
  await contact(3, 4, 'qualified', 'website');
  await contact(4, 40, 'lead', 'website');
  const deal = (o: object) =>
    t.crm_deals.insertOne({
      title: 'Deal',
      contactId: a,
      companyId: null,
      value: 1000,
      currency: 'INR',
      stageId: 's',
      status: 'won',
      ownerId: mia.user.userId,
      expectedCloseAt: null,
      closedAt: ago(1),
      lostReason: null,
      source: null,
      order: 0,
      createdBy: owner.user.userId,
      createdAt: ago(5),
      updatedAt: ago(1),
      ...o,
    } as never);
  await deal({});
  await deal({ closedAt: ago(35), createdAt: ago(36), value: 500 });
  await deal({ status: 'lost', ownerId: owner.user.userId });
  await deal({ currency: 'USD', value: 99 });
  const send = (o: object) =>
    t.marketing_sends.insertOne({
      broadcastId: 'b1',
      run: 1,
      contactId: Math.random().toString(36).slice(2),
      contactName: 'x',
      channel: 'email',
      to: 'x@x.test',
      status: 'sent',
      skipReason: null,
      error: null,
      attempts: 1,
      dueAt: ago(1),
      leaseUntil: null,
      providerMessageId: null,
      links: [],
      clicks: 0,
      sentAt: ago(1),
      deliveredAt: null,
      readAt: null,
      clickedAt: null,
      repliedAt: null,
      unsubscribedAt: null,
      createdAt: ago(1),
      updatedAt: ago(1),
      ...o,
    } as never);
  await send({ status: 'read', repliedAt: ago(1) });
  await send({ status: 'delivered' });
  await send({ status: 'delivered', channel: 'whatsapp' });
  await send({});
  await send({ status: 'failed' });
  const chat = (n: number, o: object) =>
    t.external_conversations.insertOne({
      connectorId: 'c',
      provider: 'telegram',
      externalThreadId: `t${n}`,
      replyContext: {},
      clientId: 'x',
      subject: 'Chat',
      status: 'open',
      priority: 'normal',
      assigneeId: mia.user.userId,
      tags: [],
      links: [],
      awaitingReply: 0,
      createdAt: ago(1),
      updatedAt: ago(1),
      slaDueAt: null,
      waitingSince: null,
      firstResponseAt: null,
      resolvedAt: null,
      escalation: null,
      ...o,
    } as never);
  const after = (min: number) => new Date(ago(1).getTime() + min * 60_000);
  await chat(1, { firstResponseAt: after(4), firstResponseMet: true, resolvedAt: after(60) });
  await chat(2, { firstResponseAt: after(10), firstResponseMet: false });
  await chat(3, { slaDueAt: ago(0.5), waitingSince: ago(1) });
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp.close();
});

describe('periods', () => {
  it('compares with the days before, the month before or the year before', () => {
    expect(reportRange({ period: '7', compare: 'before' }, '2027-01-10')).toEqual({
      from: '2027-01-04',
      to: '2027-01-10',
      compareFrom: '2026-12-28',
      compareTo: '2027-01-03',
    });
    expect(reportRange({ period: 'last_month', compare: 'before' }, '2027-03-10')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
      compareFrom: '2027-01-01',
      compareTo: '2027-01-31',
    });
    expect(
      reportRange(
        { period: 'custom', from: '2027-01-01', to: '2027-01-02', compare: 'year' },
        '2027-03-10',
      ),
    ).toMatchObject({ compareFrom: '2026-01-01', compareTo: '2026-01-02' });
    expect(median([1, 100, 2])).toBe(2);
    expect(median([])).toBeNull();
  });
  it('sends at the clock of the business', () => {
    const send = { every: 'week' as const, time: '09:00', weekday: 1, monthDay: 1, to: [] };
    // Monday 4 January, 09:00 in India is 03:30 UTC.
    expect(nextSend(send, 'Asia/Kolkata', new Date('2027-01-04T03:00:00Z')).toISOString()).toBe(
      '2027-01-04T03:30:00.000Z',
    );
    expect(nextSend(send, 'Asia/Kolkata', new Date('2027-01-04T03:30:00Z')).toISOString()).toBe(
      '2027-01-11T03:30:00.000Z',
    );
    expect(
      nextSend(
        { ...send, every: 'month', monthDay: 28 },
        'UTC',
        new Date('2027-01-29T00:00:00Z'),
      ).toISOString(),
    ).toBe('2027-02-28T09:00:00.000Z');
  });
});

describe('numbers', () => {
  it('counts each part next to the period before', async () => {
    const { status, body: r } = await as<BusinessReport>(owner, 'GET', `${R}?period=30`);
    expect(status, JSON.stringify(r)).toBe(200);
    expect(r.days).toHaveLength(30);
    expect(metric(r, 'contacts_added')).toMatchObject({ value: 3, before: 1 });
    expect(metric(r, 'leads_qualified').value).toBe(2);
    expect(metric(r, 'customers_new').value).toBe(1);
    // Won before and again now.
    expect(metric(r, 'customers_repeat').value).toBe(1);
    expect(metric(r, 'customers_kept').value).toBe(100);
    // Dollars are named, not added to rupees.
    expect(metric(r, 'deals_value')).toMatchObject({ value: 1000, before: 500 });
    expect(r.leftOut).toEqual(['USD']);
    expect(metric(r, 'deals_win_rate').value).toBe(66.7);
    expect(metric(r, 'messages_sent').value).toBe(4);
    expect(metric(r, 'messages_delivered').value).toBe(75);
    expect(metric(r, 'messages_read').value).toBe(25);
    expect(metric(r, 'messages_failed').value).toBe(1);
    expect(metric(r, 'chats_first_reply').value).toBe(7);
    expect(metric(r, 'chats_in_time').value).toBe(50);
    expect(metric(r, 'chats_solve_time').value).toBe(60);
    // Nothing to work it out from is not a zero.
    expect(metric(r, 'orders_average').value).toBeNull();
    const sum = r.sections[0]!.series[0]!.values.reduce((a, b) => a + b, 0);
    expect(sum).toBe(3);
    expect(table(r, 'sources')!.rows[0]).toEqual(['Website', 2, 0]);
  });
  it('takes only the numbers, parts and channel that were asked for', async () => {
    const r = (
      await as<BusinessReport>(
        owner,
        'GET',
        `${R}?parts=messages&metrics=messages_sent&channel=whatsapp`,
      )
    ).body;
    expect(r.sections.map((s) => s.part)).toEqual(['messages']);
    expect(r.sections[0]!.metrics).toMatchObject([{ key: 'messages_sent', value: 1 }]);
    expect((await as(owner, 'GET', `${R}?period=custom&from=2027-02-01`)).status).toBe(400);
  });
  it('shows a manager the team, and the others only themselves', async () => {
    const all = (await as<BusinessReport>(owner, 'GET', R)).body;
    expect(table(all, 'sales_team')!.rows).toHaveLength(2);
    const mine = (await as<BusinessReport>(mia, 'GET', R)).body;
    expect(table(mine, 'sales_team')!.rows).toEqual([['Mia Sales', 2, 0, 1000]]);
    expect((await as(outsider, 'GET', R)).status).toBe(403);
  });
  it('says what waits now', async () => {
    const home = (await as<BusinessReportsHome>(owner, 'GET', `${R}/home`)).body;
    expect(home.waiting).toContainEqual(
      expect.objectContaining({ key: 'chats_late', count: 1, section: 'business-inbox' }),
    );
    expect(home.people.map((p) => p.name)).toContain('Mia Sales');
    expect((await as<BusinessReportsHome>(mia, 'GET', `${R}/home`)).body).toMatchObject({
      canManage: false,
      people: [{ name: 'Mia Sales' }],
    });
  });
});

describe('files', () => {
  const file = async (format: string) => {
    const res = await fetch(`${h.url}${R}/file/${format}?period=30&name=My%20numbers`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    return { res, body: Buffer.from(await res.arrayBuffer()) };
  };
  it('makes Excel, PDF and CSV with the same numbers', async () => {
    const x = await file('xlsx');
    expect(x.res.status).toBe(200);
    const book = unzipSync(new Uint8Array(x.body));
    const first = strFromU8(book['xl/worksheets/sheet1.xml']!);
    expect(first).toContain('New contacts');
    expect(first).toContain('<v>1000</v>');
    const names = [...strFromU8(book['xl/workbook.xml']!).matchAll(/sheet name="([^"]+)"/g)].map(
      (m) => m[1]!,
    );
    expect(new Set(names).size).toBe(names.length);
    expect(Math.max(...names.map((n) => n.length))).toBeLessThanOrEqual(31);
    const p = await file('pdf');
    expect(p.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(p.res.headers.get('content-disposition')).toContain('My%20numbers');
    expect((await file('csv')).body.toString()).toContain('Deals won');
    expect((await file('exe')).res.status).toBe(404);
  });
});

describe('saved reports by email', () => {
  let home: BusinessReportsHome;
  it('is for managers, and only goes to people who have Analytics', async () => {
    const input = {
      name: 'Monday numbers',
      period: '7',
      parts: ['customers'],
      send: { every: 'week', time: '09:00', weekday: 1, to: [mia.user.userId] },
    };
    expect((await as(mia, 'POST', `${R}/saved`, input)).status).toBe(403);
    expect(
      (
        await as(owner, 'POST', `${R}/saved`, {
          ...input,
          send: { ...input.send, to: [outsider.user.userId] },
        })
      ).status,
    ).toBe(400);
    const made = await as<BusinessReportsHome>(owner, 'POST', `${R}/saved`, input);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    home = made.body;
    expect(home.saved[0]).toMatchObject({ name: 'Monday numbers', problem: null });
    expect(home.saved[0]!.nextAt).toBeTruthy();
  });
  it('says so when email is not set up', async () => {
    const r = await as<BusinessReportsHome>(owner, 'POST', `${R}/saved/${home.saved[0]!.id}/send`);
    expect(r.body.saved[0]).toMatchObject({ lastSentAt: null });
    expect(r.body.saved[0]!.problem).toContain('Email is not set up');
  });
  it('sends when it is due, once, with a link to the report', async () => {
    await as(owner, 'PUT', '/v1/admin/integrations/smtp', {
      enabled: true,
      values: {
        host: '127.0.0.1',
        port: (smtp.server.address() as AddressInfo).port,
        security: 'none',
        from: 'Northwind <hello@northwind.test>',
      },
    });
    mails.length = 0;
    const id = home.saved[0]!.id;
    const service = h.app.get(BusinessReportsService);
    const due = new Date(Date.parse(home.saved[0]!.nextAt!) + 1000);
    await Promise.all([service.sendDue(due), service.sendDue(due)]);
    await service.sendDue(due);
    const mine = mails.filter((m) => m.raw.includes('Monday numbers'));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.to).toEqual([mia.user.email]);
    const row = (await db().business_reports.findOne({ _id: id }))!;
    expect(row.problem).toBeNull();
    expect(row.lastSentAt).toBeTruthy();
    expect(row.nextAt!.getTime()).toBeGreaterThan(due.getTime());
    const bell = (await as<{ items?: Notification[]; notifications?: Notification[] }>(mia, 'GET', '/v1/notifications')).body; // prettier-ignore
    expect(JSON.stringify(bell)).toContain(`reports:${id}`);
    expect((await as<BusinessReport>(mia, 'GET', `${R}?id=${id}`)).body.name).toBe(
      'Monday numbers',
    );
  });
  it('keeps the limit of the Console and can be deleted', async () => {
    await h.app
      .get(TenantDb)
      .tenants.updateOne({ _id: tenantId }, { $set: { 'businessSupport.maxReports': 1 } as never });
    const r = await as(owner, 'POST', `${R}/saved`, { name: 'Second' });
    expect(r.status).toBe(409);
    const gone = await as<BusinessReportsHome>(owner, 'DELETE', `${R}/saved/${home.saved[0]!.id}`);
    expect(gone.body.saved).toEqual([]);
  });
});
