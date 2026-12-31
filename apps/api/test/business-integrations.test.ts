import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiContact,
  ApiPage,
  CrmContact,
  FormAnswerList,
  HookDelivery,
  IntegrationsHome,
  PublicForm,
  PublicLinks,
  Session,
} from '@sampledge/contracts';
import { EventHooks, hookSender } from '../src/business/integrations/event-hooks.service.js';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Integrations (docs/business-integrations.md): what other systems may see, and never see. */
let h: Harness;
let owner: Session;
let mia: Session;
let other: Session;
let tenantId: string;
let home: IntegrationsHome;
let key: string;
const I = '/v1/business/integrations';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const rest = <T = unknown>(method: string, path: string, body?: unknown, k = key) =>
  api<T>(h, method, `/v1/business-api${path}`, {
    token: k,
    ...(body === undefined ? {} : { body }),
  });
const pub = <T = unknown>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/business-pages${path}`, body === undefined ? {} : { body });
const db = () => h.app.get(TenantDb).for(tenantId);
const eventually = async (check: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 60; i++) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
const got: { url: string; body: Record<string, unknown> }[] = [];
let answer: string | null = null;
const real = hookSender.post;

beforeAll(async () => {
  hookSender.post = (url, _secret, body) => {
    got.push({ url, body });
    return Promise.resolve(answer);
  };
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    FILES_URL_SECRET: 'a secret that is long enough for the tests',
  });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Office');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const second = await registerTenant(h, 'Contoso');
  other = second.session;
  await enableBusiness(h, other.tenant.tenantId);
}, 120_000);
afterAll(async () => {
  hookSender.post = real;
  await h?.close();
});

describe('keys and the REST API', () => {
  it('shows a key once, to managers only, and keeps only its hash', async () => {
    const input = { name: 'Shop system', scopes: ['contacts:read', 'contacts:write'] };
    expect((await as(mia, 'POST', `${I}/keys`, input)).status).toBe(403);
    const r = await as<{ key: string; home: IntegrationsHome }>(owner, 'POST', `${I}/keys`, input);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    key = r.body.key;
    home = (await as<IntegrationsHome>(owner, 'GET', `${I}/home`)).body;
    expect(home.keys).toHaveLength(1);
    expect(JSON.stringify(home)).not.toContain(key);
    expect(JSON.stringify(await db().business_api_keys.find({}).toArray())).not.toContain(key);
    expect((await as<IntegrationsHome>(mia, 'GET', `${I}/home`)).body.keys).toEqual([]);
    expect((await rest('GET', '/me')).body).toMatchObject({ business: 'Northwind' });
    expect((await rest('GET', '/me', undefined, `scb_${'x'.repeat(40)}`)).status).toBe(401);
    // A person's session is no key, and a key is no session.
    expect((await rest('GET', '/me', undefined, owner.accessToken)).status).toBe(401);
    expect((await api(h, 'GET', '/v1/business/crm/contacts', { token: key })).status).toBe(401);
  });

  it('adds nobody twice, and never turns a "no" into a "yes"', async () => {
    const add = (body: object) =>
      rest<{ created: boolean; contact: ApiContact }>('POST', '/contacts', body);
    const a = await add({
      name: 'Ravi Kumar',
      email: 'Ravi@Shopper.test',
      tags: ['web'],
      consent: { email: 'opted_out' },
    });
    expect(a.body, JSON.stringify(a.body)).toMatchObject({
      created: true,
      contact: { emails: ['ravi@shopper.test'], source: 'api', consent: { email: 'opted_out' } },
    });
    const b = await add({
      name: 'R. K.',
      email: 'ravi@shopper.test',
      phone: '+91 98765 43210',
      fields: { Size: 'L' },
      consent: { email: 'opted_in', sms: 'opted_in' },
    });
    expect(b.body).toMatchObject({
      created: false,
      contact: {
        id: a.body.contact.id,
        name: 'Ravi Kumar',
        phones: ['+91 98765 43210'],
        fields: { Size: 'L' },
        consent: { email: 'opted_out', sms: 'opted_in' },
      },
    });
    const c = await add({ name: 'Lena', email: 'lena@shopper.test' });
    const clash = await rest('PATCH', `/contacts/${c.body.contact.id}`, { email: 'ravi@shopper.test' }); // prettier-ignore
    expect(clash.status).toBe(409);
    const ok = await rest<ApiContact>('PATCH', `/contacts/${c.body.contact.id}`, { city: 'Pune' });
    expect(ok.body.city).toBe('Pune');
    expect((await add({ name: 'Nobody' })).status).toBe(400);
  });

  it('gives page after page, only what the key may see, only of this business', async () => {
    const one = await rest<ApiPage<ApiContact>>('GET', '/contacts?limit=1');
    expect(one.body.data).toHaveLength(1);
    const two = await rest<ApiPage<ApiContact>>('GET', `/contacts?limit=1&cursor=${one.body.next}`);
    expect(two.body.data[0]!.id).not.toBe(one.body.data[0]!.id);
    expect(two.body.next).toBeNull();
    expect((await rest('GET', '/contacts?cursor=zzz')).status).toBe(400);
    expect((await rest('GET', '/orders')).status).toBe(403);
    expect(JSON.stringify(one.body)).not.toMatch(/tenantId|ownerId|notes/);
    const theirs = await as<CrmContact>(other, 'POST', '/v1/business/crm/contacts', { name: 'Zoe', emails: ['zoe@contoso.test'] }); // prettier-ignore
    expect((await rest('GET', `/contacts/${theirs.body.id}`)).status).toBe(404);
    expect(JSON.stringify((await rest('GET', '/contacts')).body)).not.toContain('Zoe');
  });

  it('stops with the module, its end date, or when it is removed', async () => {
    await db().business_api_keys.updateOne({}, { $set: { endsAt: new Date(Date.now() - 1000) } });
    expect((await rest('GET', '/me')).status).toBe(401);
    await db().business_api_keys.updateOne({}, { $set: { endsAt: null } });
    expect((await rest('GET', '/me')).status).toBe(200);
    const tenants = h.app.get(TenantDb).tenants;
    await tenants.updateOne({ _id: tenantId }, { $set: { 'businessSupport.maxApiKeys': 1 } });
    const more = await as(owner, 'POST', `${I}/keys`, { name: 'Two', scopes: ['contacts:read'] });
    expect(more.status).toBe(409);
    await as(owner, 'DELETE', `${I}/keys/${home.keys[0]!.id}`);
    expect((await rest('GET', '/me')).status).toBe(401);
  });
});

describe('events', () => {
  const hook = { name: 'Accounts', url: 'https://hooks.example.com/in', events: ['contact.added'] };
  let id: string;
  const list = async () =>
    (await as<{ deliveries: HookDelivery[] }>(owner, 'GET', `${I}/hooks/${id}/deliveries`)).body
      .deliveries;

  it('go to public https addresses only', async () => {
    expect((await as(mia, 'POST', `${I}/hooks`, hook)).status).toBe(403);
    for (const url of ['http://hooks.example.com', 'https://127.0.0.1/x', 'https://localhost/x'])
      expect((await as(owner, 'POST', `${I}/hooks`, { ...hook, url })).status, url).toBe(400);
    const r = await as<IntegrationsHome>(owner, 'POST', `${I}/hooks`, hook);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    id = r.body.hooks[0]!.id;
    expect(r.body.hooks[0]!.secret).toMatch(/^whsec_/);
  });

  it('are written down first, sent once, and tried again when nobody answers', async () => {
    await as(owner, 'POST', '/v1/business/crm/contacts', {
      name: 'Mo',
      emails: ['mo@shopper.test'],
      notes: 'Pays late',
    });
    await h.app.get(AutomationBus).idle();
    expect(await eventually(async () => (await list()).length === 1)).toBe(true);
    answer = 'answered with 500';
    await h.app.get(EventHooks).sendDue();
    let [d] = await list();
    expect(d).toMatchObject({ state: 'waiting', tries: 1, problem: 'answered with 500' });
    await h.app.get(EventHooks).sendDue();
    expect(got).toHaveLength(1); // not before its time
    answer = null;
    await h.app.get(EventHooks).sendDue(new Date(Date.now() + 90_000));
    [d] = await list();
    expect(d).toMatchObject({ state: 'sent', tries: 2 });
    expect(got[0]!.body.id).toBe(got[1]!.body.id);
    expect(got[1]!.body).toMatchObject({ event: 'contact.added', data: { contact: { name: 'Mo' } } }); // prettier-ignore
    expect(JSON.stringify(got[1]!.body)).not.toContain('Pays late');
  });

  it('give up in the end, and switch an address off that is gone for days', async () => {
    answer = 'did not answer in time';
    await db().business_hooks.updateOne({}, { $set: { failingSince: new Date(Date.now() - 4 * 86_400_000) } }); // prettier-ignore
    await as(owner, 'POST', '/v1/business/crm/contacts', { name: 'Jo', emails: ['jo@x.test'] });
    expect(await eventually(async () => (await list()).length === 2)).toBe(true);
    await h.app.get(EventHooks).sendDue();
    const now = (await as<IntegrationsHome>(owner, 'GET', `${I}/home`)).body.hooks[0]!;
    expect(now).toMatchObject({ on: false, stopped: true, problem: 'did not answer in time' });
    answer = null;
    const t = await as<{ deliveries: HookDelivery[] }>(owner, 'POST', `${I}/hooks/${id}/test`);
    expect(t.body.deliveries[0]).toMatchObject({ event: 'test', state: 'sent' });
  });
});

describe('enquiry forms and the links page', () => {
  let formKey: string;
  const send = (body: object) =>
    pub('POST', `/form/${formKey}`, { key: randomUUID(), name: 'Kim', email: 'kim@shopper.test', ...body }); // prettier-ignore

  it('asks what the business wants to know, and checks the answers', async () => {
    const form = {
      name: 'Website',
      title: 'Ask for a price',
      fields: [
        { id: 'what', label: 'What do you need?', kind: 'choice', required: true, options: ['Table', 'Chair'] }, // prettier-ignore
        { id: 'many', label: 'How many?', kind: 'number' },
      ],
      offers: 'Send me offers by email',
      domains: ['northwind.example'],
      tag: 'website',
    };
    expect((await as(mia, 'POST', `${I}/forms`, form)).status).toBe(403);
    expect((await as(owner, 'POST', `${I}/forms`, { ...form, email: 'no', phone: 'no' })).status).toBe(400); // prettier-ignore
    const r = await as<IntegrationsHome>(owner, 'POST', `${I}/forms`, form);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    formKey = r.body.forms[0]!.url.split('/').at(-1)!;
    const p = await pub<PublicForm>('GET', `/form/${formKey}`);
    expect(p.body).toMatchObject({ title: 'Ask for a price', business: { name: 'Northwind' } });
    expect(JSON.stringify(p.body)).not.toMatch(/domains|ownerId|"tag"/);
    expect((await pub('GET', `/frame/form/${formKey}`)).body).toEqual({
      origins: ['https://northwind.example', 'https://www.northwind.example'],
    });
    expect((await send({})).status).toBe(400);
    expect((await send({ answers: { what: 'Boat' } })).status).toBe(400);
  });

  it('makes a lead with the consent they gave, tells the team, and takes it once', async () => {
    const key = randomUUID();
    const body = { key, answers: { what: 'Table', many: '4' }, offers: true, page: 'https://northwind.example/contact?token=abc' }; // prettier-ignore
    expect((await send(body)).status).toBe(200);
    expect((await send(body)).status).toBe(200);
    const list = (await as<FormAnswerList>(mia, 'GET', `${I}/enquiries`)).body;
    expect(list.open).toBe(1);
    expect(list.answers[0]).toMatchObject({
      name: 'Kim',
      guess: false,
      page: 'https://northwind.example/contact',
      answers: [
        { label: 'What do you need?', value: 'Table' },
        { label: 'How many?', value: '4' },
      ],
    });
    const c = await db().crm_contacts.findOne({ emails: 'kim@shopper.test' });
    expect(c).toMatchObject({ source: 'website', tags: ['website'], consent: { email: 'opted_in' } }); // prettier-ignore
    const bell = await as(mia, 'GET', '/v1/notifications');
    expect(JSON.stringify(bell.body)).toContain('sent the form “Website”');
    await as(mia, 'POST', `${I}/enquiries/${list.answers[0]!.id}/done`, { done: true });
    expect((await as<FormAnswerList>(mia, 'GET', `${I}/enquiries?open=1`)).body.answers).toEqual(
      [],
    );
  });

  it('lets nobody say yes for somebody else, and ignores programs', async () => {
    await db().crm_contacts.updateOne({ emails: 'kim@shopper.test' }, { $set: { consent: { email: 'opted_out' } } }); // prettier-ignore
    await send({ answers: { what: 'Chair' }, offers: true });
    const c = await db().crm_contacts.findOne({ emails: 'kim@shopper.test' });
    expect(c!.consent).toEqual({ email: 'opted_out' });
    await send({ answers: { what: 'Chair' }, website: 'http://spam.test' });
    expect((await as<FormAnswerList>(mia, 'GET', `${I}/enquiries`)).body.answers).toHaveLength(2);
  });

  it('shows the links page only when it is on, with what is open', async () => {
    const { page } = (await as<IntegrationsHome>(owner, 'GET', `${I}/home`)).body;
    expect((await pub('GET', `/links/${page.slug}`)).status).toBe(404);
    const taken = await as(other, 'PUT', `${I}/page`, { ...page, on: true });
    expect(taken.status).toBe(409);
    await as(owner, 'PUT', `${I}/page`, { ...page, on: true, title: 'All about us' });
    const r = await pub<PublicLinks>('GET', `/links/${page.slug}`);
    expect(r.body).toMatchObject({ title: 'All about us', links: [{ kind: 'form', label: 'Ask for a price' }] }); // prettier-ignore
  });
});
