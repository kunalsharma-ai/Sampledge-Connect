import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  CompanyMatchView,
  Conversation,
  LaunchTicket,
  Message,
  PartnerAppInfo,
  PartnerAppView,
  PartnerCredentials,
  PartnerOrgResult,
  Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * An app nobody planned for (docs/app-chats.md → Adding an app): added in the Console, it gets its own separate chat
 * with its name, logo, colour and sound, with no change to the code.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let admin: string;
let tenantId: string;
const keys: Record<string, string> = {};
const moduleKeys: Record<string, string> = {};
const id: Record<string, string> = {};

/** 1×1 pictures. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_2 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const consoleApps = <T = PartnerAppView[]>(method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/platform/samp-apps${path}`, { token: admin, body });
const call = async <T>(key: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const person = (name: string, more: object = {}) => ({
  externalUserId: name,
  email: `${name}@northwind.test`,
  name,
  ...more,
});
const makeKey = (product: string) =>
  api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
    token: admin,
    body: { product, origins: [`https://${product}.example.com`] },
  });
const org = (p: string) =>
  call<PartnerOrgResult>(keys[p]!, 'PUT', `/v1/partner/orgs/${p}-1`, {
    name: 'Northwind',
    owner: person('asha'),
    issueModuleKey: true,
  });
const signIn = async (p: string, name: string, full = false) => {
  const t = await call<LaunchTicket>(moduleKeys[p]!, 'POST', '/v1/integration/launch', {
    user: { externalUserId: name },
    ...(full ? { view: 'tab', mode: 'full' } : { view: 'embed', mode: 'communication' }),
  });
  expect(t.status).toBe(201);
  expect(new URLSearchParams(t.body.url.split('#')[1]).get('app')).toBe(full ? null : p);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  return s.body.accessToken;
};
const open = (token: string, to: string, app: string | null) =>
  api<Conversation>(h, 'POST', '/v1/conversations', {
    token,
    body: { kind: 'dm', memberIds: [id[to]], app },
  });
const say = (token: string, conversationId: string, text: string) =>
  api<Message>(h, 'POST', `/v1/conversations/${conversationId}/messages`, {
    token,
    body: { clientMessageId: crypto.randomUUID(), messageType: 'text', content: { text } },
  });
const mine = async (token: string) =>
  (await api<PartnerAppInfo[]>(h, 'GET', '/v1/me/samp-apps', { token })).body;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const hq = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, hq);
  admin = hq.accessToken;
  keys.sampforce = (await makeKey('sampforce')).body.partnerKey;
  const force = (await org('sampforce')).body;
  tenantId = force.tenantId;
  moduleKeys.sampforce = force.moduleKey!.connectApiKey;
  await call(keys.sampforce, 'PUT', '/v1/partner/orgs/sampforce-1/people', {
    people: [person('asha', { role: 'admin' }), person('meera'), person('lena')],
  });
  for (const u of await db.collection('users').find({ tenantId }).toArray())
    id[String(u.email).split('@')[0]!] = String(u._id);
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('Samp apps in the Console', () => {
  it('lists the apps that come with SampConnect, for operators only', async () => {
    const r = await consoleApps('GET');
    expect(r.body.map((a) => a.key)).toEqual([
      'sampforce',
      'sampcrew',
      'sampbidx',
      'samptrek',
      'samp360diy',
      'madp',
      'sampbuzz',
    ]);
    expect(r.body.every((a) => a.builtIn && !a.removable)).toBe(true);
    const asha = await signIn('sampforce', 'asha', true);
    const body = { key: 'sampdesk', name: 'SampDesk', color: '#0ea5e9' };
    for (const [method, path] of [
      ['GET', ''],
      ['POST', ''],
      ['PATCH', '/sampforce'],
      ['DELETE', '/sampforce'],
    ] as const)
      expect(
        (
          await api(h, method, `/v1/platform/samp-apps${path}`, {
            token: asha,
            body: method === 'GET' || method === 'DELETE' ? undefined : body,
          })
        ).status,
      ).toBeGreaterThanOrEqual(403);
  });

  it('refuses a name, id or picture that would not work', async () => {
    const ok = { key: 'sampdesk', name: 'SampDesk', color: '#0ea5e9' };
    for (const [bad, status] of [
      [{ ...ok, key: 'Samp Desk' }, 400],
      [{ ...ok, key: 'social' }, 400],
      [{ ...ok, key: 'sampforce' }, 409],
      [{ ...ok, name: 'Samp Force' }, 409],
      [{ ...ok, name: 'SampConnect' }, 409],
      [{ ...ok, color: 'blue' }, 400],
      [{ ...ok, sound: 'loud' }, 400],
      [{ ...ok, logo: 'https://example.com/a.png' }, 400],
      [{ ...ok, logo: 'data:image/svg+xml;base64,PHN2Zy8+' }, 400],
      // Says PNG, is a web page.
      [{ ...ok, logo: `data:image/png;base64,${btoa('<script>alert(1)</script>')}` }, 422],
      [{ ...ok, logo: `data:image/png;base64,${'A'.repeat(360_000)}` }, 400],
    ] as const)
      expect((await consoleApps('POST', '', bad)).status, JSON.stringify(bad).slice(0, 90)).toBe(
        status,
      );
    // No key for an app that isn't there.
    expect((await makeKey('sampdesk')).status).toBeGreaterThanOrEqual(400);
  });

  it('gives a new app its own separate chat, name, logo and live update', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    const s = await connect(h, asha);
    let changes = 0;
    s.on('samp-apps:changed', () => changes++);
    await wait(200);

    const added = await consoleApps('POST', '', {
      key: 'sampdesk',
      name: 'SampDesk',
      color: '#7dd3fc',
      sound: 'app-wave',
      logo: PNG,
    });
    expect(added.status).toBe(201);
    const desk = added.body.at(-1)!;
    expect(desk).toMatchObject({ key: 'sampdesk', name: 'SampDesk', sound: 'app-wave' });
    expect(desk).toMatchObject({ builtIn: false, removable: true });
    await wait(300);
    expect(changes).toBe(1);
    expect((await consoleApps('POST', '', { ...desk, color: '#0ea5e9', logo: null })).status).toBe(
      409,
    );
    // Other companies' apps are not named to people who don't use them.
    expect((await mine(asha)).map((a) => a.key)).not.toContain('sampdesk');

    const logo = await fetch(h.url + desk.logo);
    expect(logo.status).toBe(200);
    expect(logo.headers.get('content-type')).toBe('image/png');
    expect(logo.headers.get('cache-control')).toContain('immutable');
    expect(Buffer.from(await logo.arrayBuffer()).toString('base64')).toBe(PNG.split(',')[1]);

    keys.sampdesk = (await makeKey('sampdesk')).body.partnerKey;
    expect((await org('sampdesk')).status).toBe(409);
    const matches = await api<CompanyMatchView[]>(
      h,
      'GET',
      '/v1/platform/partners/company-matches',
      { token: admin },
    );
    await api(h, 'POST', `/v1/platform/partners/company-matches/${matches.body[0]!.requestId}`, {
      token: admin,
      body: { decision: 'join', tenantId },
    });
    await wait(300);
    // Joining the company tells its people about the app.
    expect(changes).toBe(2);
    s.disconnect();
    expect((await mine(asha)).at(-1)).toMatchObject({ key: 'sampdesk', name: 'SampDesk' });
    const linked = await org('sampdesk');
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    moduleKeys.sampdesk = linked.body.moduleKey!.connectApiKey;
    await call(keys.sampdesk, 'PUT', '/v1/partner/orgs/sampdesk-1/people', {
      people: [person('asha', { role: 'admin' }), person('meera')],
    });

    const chat = await open(asha, 'meera', 'sampdesk');
    expect(chat.status).toBe(201);
    expect(chat.body).toMatchObject({ app: 'sampdesk', sharedApps: ['sampforce', 'sampdesk'] });
    const force = (await open(asha, 'meera', 'sampforce')).body;
    expect(force.conversationId).not.toBe(chat.body.conversationId);

    const inDesk = await signIn('sampdesk', 'meera');
    const inForce = await signIn('sampforce', 'meera');
    const live = { desk: [] as string[], force: [] as string[] };
    const [a, b] = [await connect(h, inDesk), await connect(h, inForce)];
    a.on('message:new', (m: Message) => live.desk.push(m.content.text));
    b.on('message:new', (m: Message) => live.force.push(m.content.text));
    await wait(200);
    await say(asha, chat.body.conversationId, 'ticket 14');
    await say(asha, force.conversationId, 'the lead list');
    await wait(400);
    a.disconnect();
    b.disconnect();
    expect(live).toEqual({ desk: ['ticket 14'], force: ['the lead list'] });
    expect(
      (
        await api(h, 'GET', `/v1/conversations/${chat.body.conversationId}/messages`, {
          token: inForce,
        })
      ).status,
    ).toBe(404);
  });

  it('names the app where the server writes to people', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    const r = await api<{ error: { message: string } }>(h, 'POST', '/v1/conversations', {
      token: asha,
      body: { kind: 'dm', memberIds: [id.lena], app: 'sampdesk' },
    });
    expect(r.status).toBe(403);
    expect(r.body.error.message).toContain('are not both in SampDesk');
  });

  it('restyles any app, and goes back to the official logo', async () => {
    const r = await consoleApps('PATCH', '/sampforce', { logo: PNG_2, sound: 'app-crystal' });
    const force = r.body.find((a) => a.key === 'sampforce')!;
    // Only what was changed: the official colours stay.
    expect(force).toMatchObject({ colors: ['#d92d20', '#a3180f'], sound: 'app-crystal' });
    expect(force.logo).toContain('/sampforce/logo?v=');
    expect(r.body.map((a) => a.key)[0]).toBe('sampforce');
    const back = await consoleApps('PATCH', '/sampforce', { logo: null });
    expect(back.body.find((a) => a.key === 'sampforce')!.logo).toBeNull();
    const renamed = await consoleApps('PATCH', '/sampdesk', { name: 'SampHelp' });
    expect(renamed.body.at(-1)).toMatchObject({ key: 'sampdesk', name: 'SampHelp' });
    expect((await consoleApps('PATCH', '/sampdesk', { name: 'SampForce' })).status).toBe(409);
    expect((await consoleApps('PATCH', '/nothere', { name: 'Nope' })).status).toBe(404);
  });

  it('removes only an app that never had a key', async () => {
    expect((await consoleApps('DELETE', '/sampforce')).status).toBe(409);
    expect((await consoleApps('DELETE', '/sampdesk')).status).toBe(409);
    await consoleApps('POST', '', { key: 'samptypo', name: 'SampTypo', color: '#16a34a' });
    const r = await consoleApps('DELETE', '/samptypo');
    expect(r.status).toBe(200);
    expect(r.body.map((a) => a.key)).not.toContain('samptypo');
  });
});
