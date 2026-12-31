import { afterAll, beforeAll, expect, it } from 'vitest';
import type {
  CrmContactDetail,
  CrmContactList,
  CrmDeal,
  CrmDuplicateGroup,
  CrmReport,
  PipelineView,
  Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** CRM reports and forecast, duplicates, merging and export (docs/business.md). */
let h: Harness;
let owner: Session;
let sara: Session;
let tenantId: string;
let stages: PipelineView['stages'];
const CRM = '/v1/business/crm';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const db = () => h.app.get(TenantDb).for(tenantId);
const contact = async (body: object, by = owner) => {
  const r = await as<CrmContactDetail>(by, 'POST', `${CRM}/contacts`, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const deal = async (contactId: string, value: number, stage: string, more: object = {}) => {
  const r = await as<CrmDeal>(owner, 'POST', `${CRM}/deals`, {
    title: `Deal ${value}`,
    contactId,
    value,
    currency: 'INR',
    stageId: stages.find((s) => s.name === stage)!.id,
    ...more,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};

beforeAll(async () => {
  h = await startHarness();
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  sara = await inviteAndLogin(h, owner, ws.slug, 'Sara Sales');
  await enableBusiness(h, tenantId, [sara.user.userId]);
  stages = (await as<PipelineView>(owner, 'GET', `${CRM}/pipeline`)).body.stages;
}, 90_000);
afterAll(() => h.close());

it('weighs the pipeline, forecasts by month, and compares sources, reasons and the team', async () => {
  const nina = await contact({ name: 'Nina Rao', source: 'referral', ownerId: sara.user.userId });
  await contact({ name: 'Om', source: 'website', lifecycle: 'qualified' });
  await deal(nina.id, 1000, 'Won');
  await deal(nina.id, 500, 'Won', { ownerId: sara.user.userId });
  await deal(nina.id, 2000, 'Negotiation', { expectedCloseAt: '2027-03-10T00:00:00.000Z' });
  await deal(nina.id, 1000, 'New Lead');
  const lost = await deal(nina.id, 300, 'New Lead');
  await as(owner, 'PATCH', `${CRM}/deals/${lost.id}`, {
    stageId: stages.find((s) => s.kind === 'lost')!.id,
    lostReason: 'Price: twice the others',
  });
  const r = (await as<CrmReport>(owner, 'GET', `${CRM}/reports?days=90`)).body;
  expect(r.days).toBe(90);
  expect(r.leads).toEqual({ added: 2, qualified: 2, customers: 1, repeat: 1 });
  expect(r.deals).toMatchObject({ created: 5, won: 2, lost: 1, winRate: 67, daysToWin: 0 });
  expect(r.deals.wonValue).toEqual({ INR: 1500 });
  expect(r.stages.find((s) => s.name === 'Negotiation')).toMatchObject({
    probability: 80,
    value: { INR: 2000 },
    weighted: { INR: 1600 },
  });
  expect(r.forecast).toEqual([
    { month: '2027-03', count: 1, value: { INR: 2000 }, weighted: { INR: 1600 } },
    { month: null, count: 1, value: { INR: 1000 }, weighted: { INR: 100 } },
  ]);
  expect(r.lostReasons).toEqual([{ reason: 'Price', count: 1 }]);
  expect(r.sources.find((s) => s.source === 'referral')).toEqual({
    source: 'referral',
    added: 1,
    customers: 1,
    wonValue: { INR: 1500 },
  });
  expect(r.team).toHaveLength(3);
  // Others see their own row only.
  const own = (await as<CrmReport>(sara, 'GET', `${CRM}/reports`)).body.team;
  expect(own).toHaveLength(1);
  expect(own[0]).toMatchObject({ person: { displayName: 'Sara Sales' }, won: 1, contacts: 1 });
  const list = await as<CrmContactList>(owner, 'GET', `${CRM}/contacts?q=nina`);
  expect(list.body.items[0]).toMatchObject({ wonDeals: 2, openDeals: 2 });
});

it('changes the chance of a stage; won and lost stay 100 and 0', async () => {
  const put = await as<PipelineView['stages']>(owner, 'PUT', `${CRM}/pipeline/stages`, {
    stages: stages.map(({ id, name, color, kind }) => ({
      id,
      name,
      color,
      kind,
      probability: name === 'Contacted' || kind === 'won' ? 33 : undefined,
    })),
  });
  expect(put.status, JSON.stringify(put.body)).toBeLessThan(300);
  const p = Object.fromEntries(put.body.map((s) => [s.name, s.probability]));
  expect(p).toMatchObject({ Contacted: 33, Qualified: 40, Won: 100, Lost: 0 });
});

it('finds and merges duplicates without losing anything, and a no stays a no', async () => {
  const a = await contact({
    name: 'Priya Shah',
    emails: ['priya@x.test'],
    consent: { email: 'opted_in' },
    tags: ['a'],
  });
  const b = await contact({
    name: 'P. Shah',
    emails: ['priya@x.test', 'p@y.test'],
    phones: ['+919876543210'],
    consent: { email: 'opted_out' },
    tags: ['b'],
    birthday: '1990-04-23',
  });
  const co = await contact({ name: 'Priya Shah', kind: 'company' });
  const d = await deal(b.id, 700, 'Qualified');
  const groups = (await as<CrmDuplicateGroup[]>(owner, 'GET', `${CRM}/duplicates`)).body;
  expect(groups.map((g) => [g.why, g.value, g.contacts.map((c) => c.id)])).toEqual([
    ['email', 'priya@x.test', [a.id, b.id]],
  ]);
  const list = await db().marketing_audiences.insertOne({
    name: 'L',
    kind: 'list',
    createdBy: owner.user.userId,
  } as never);
  for (const contactId of [a.id, b.id])
    await db().marketing_audience_members.insertOne({
      audienceId: list._id,
      contactId,
      addedAt: new Date(),
    });
  const merge = (s: Session, keepId: string, mergeId: string) =>
    as<CrmContactDetail>(s, 'POST', `${CRM}/contacts/merge`, { keepId, mergeId });
  expect((await merge(sara, a.id, b.id)).status).toBe(403);
  expect((await merge(owner, a.id, co.id)).status).toBe(400);
  expect((await merge(owner, a.id, a.id)).status).toBe(400);
  const m = await merge(owner, a.id, b.id);
  expect(m.status, JSON.stringify(m.body)).toBe(200);
  expect(m.body).toMatchObject({
    name: 'Priya Shah',
    emails: ['priya@x.test', 'p@y.test'],
    phones: ['+919876543210'],
    consent: { email: 'opted_out' },
    tags: ['a', 'b'],
    birthday: '1990-04-23',
  });
  expect(m.body.deals.map((x) => x.id)).toEqual([d.id]);
  expect(await db().marketing_audience_members.countDocuments({ audienceId: list._id })).toBe(1);
  expect((await as(owner, 'GET', `${CRM}/contacts/${b.id}`)).status).toBe(404);
  expect((await as<CrmDuplicateGroup[]>(owner, 'GET', `${CRM}/duplicates`)).body).toEqual([]);
});

it('exports what is on screen for managers, safe to open in a spreadsheet', async () => {
  await contact({ name: '=HYPERLINK("http://x")', tags: ['danger'], phones: ['+911234567890'] });
  expect((await as(sara, 'GET', `${CRM}/contacts/export`)).status).toBe(403);
  const res = await fetch(`${h.url}${CRM}/contacts/export?q=danger`, {
    headers: { authorization: `Bearer ${owner.accessToken}` },
  });
  expect(res.headers.get('content-type')).toContain('text/csv');
  const lines = (await res.text()).split('\r\n');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
  expect(lines[1]).toContain(',+911234567890,');
  expect(await db().audit_logs.countDocuments({ action: 'crm.contacts_exported' })).toBe(1);
});

it('refuses a birthday that is no date', async () => {
  const r = await as(owner, 'POST', `${CRM}/contacts`, { name: 'X', birthday: '1990-02-31' });
  expect(r.status).toBe(400);
});
