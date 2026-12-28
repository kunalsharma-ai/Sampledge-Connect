import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  CompanyMatchView,
  Conversation,
  LaunchTicket,
  Message,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerProduct,
  Session,
  SyncResponse,
} from '@sampledge/contracts';
import { appChatsMigration } from '../src/database/migrations/159-app-chats.js';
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
 * A separate chat for each Samp app (docs/app-chats.md): Asha and Meera both use SampForce and SampBidx, Omar only
 * SampBidx, Lena only SampForce.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let tenantId: string;
const keys: Record<string, string> = {};
const moduleKeys: Record<string, string> = {};
const id: Record<string, string> = {};
const orgId = { sampforce: 'f-1', sampbidx: 'b-1' } as Record<PartnerProduct, string>;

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
const people = (p: PartnerProduct, list: object[]) =>
  call(keys[p]!, 'PUT', `/v1/partner/orgs/${orgId[p]}/people`, { people: list });
const launch = async (p: PartnerProduct, name: string, more: object = {}) =>
  call<LaunchTicket>(moduleKeys[p]!, 'POST', '/v1/integration/launch', {
    user: { externalUserId: name },
    view: 'embed',
    mode: 'communication',
    ...more,
  });
/** SampConnect opened inside the app; `full` = the whole SampConnect in its own tab. */
const signIn = async (p: PartnerProduct, name: string, full = false) => {
  const t = await launch(p, name, full ? { view: 'tab', mode: 'full' } : {});
  expect(t.status).toBe(201);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status).toBe(200);
  return s.body.accessToken;
};
const open = (token: string, to: string, app?: PartnerProduct | null) =>
  api<Conversation>(h, 'POST', '/v1/conversations', {
    token,
    body: { kind: 'dm', memberIds: [id[to]], ...(app === undefined ? {} : { app }) },
  });
const say = (token: string, conversationId: string, text: string) =>
  api<Message>(h, 'POST', `/v1/conversations/${conversationId}/messages`, {
    token,
    body: {
      clientMessageId: crypto.randomUUID(),
      messageType: 'text',
      content: { text },
    },
  });
const list = async (token: string) =>
  (await api<Conversation[]>(h, 'GET', '/v1/conversations', { token })).body;
const dms = async (token: string, other: string) =>
  (await list(token))
    .filter((c) => c.kind === 'dm' && c.memberIds.includes(id[other]!))
    .map((c) => c.app ?? 'sc')
    .sort();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  for (const product of ['sampforce', 'sampbidx'] as const)
    keys[product] = (
      await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
        token: admin.accessToken,
        body: { product, origins: [`https://${product}.example.com`] },
      })
    ).body.partnerKey;
  const org = (p: PartnerProduct) =>
    call<PartnerOrgResult>(keys[p]!, 'PUT', `/v1/partner/orgs/${orgId[p]}`, {
      name: 'Northwind',
      owner: person('asha'),
      issueModuleKey: true,
    });
  const force = (await org('sampforce')).body;
  tenantId = force.tenantId;
  moduleKeys.sampforce = force.moduleKey!.connectApiKey;
  await people('sampforce', [person('asha', { role: 'admin' }), person('meera'), person('lena')]);
  expect((await org('sampbidx')).status).toBe(409);
  const [m] = (
    await api<CompanyMatchView[]>(h, 'GET', '/v1/platform/partners/company-matches', {
      token: admin.accessToken,
    })
  ).body;
  await api(h, 'POST', `/v1/platform/partners/company-matches/${m!.requestId}`, {
    token: admin.accessToken,
    body: { decision: 'join', tenantId },
  });
  moduleKeys.sampbidx = (await org('sampbidx')).body.moduleKey!.connectApiKey;
  await people('sampbidx', [person('asha', { role: 'admin' }), person('meera'), person('omar')]);
  for (const u of await db.collection('users').find({ tenantId }).toArray())
    id[String(u.email).split('@')[0]!] = String(u._id);
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('a chat for each app', () => {
  it('keeps every app apart, and SampConnect-only out of all of them', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    const force = await open(asha, 'meera', 'sampforce');
    expect(force.status).toBe(201);
    expect(force.body).toMatchObject({ app: 'sampforce', sharedApps: ['sampforce', 'sampbidx'] });
    const bidx = (await open(asha, 'meera', 'sampbidx')).body;
    const only = (await open(asha, 'meera', null)).body;
    expect(only.app).toBeUndefined();
    expect(
      new Set([force.body.conversationId, bidx.conversationId, only.conversationId]).size,
    ).toBe(3);
    // Asking again opens the same chat.
    expect((await open(asha, 'meera', 'sampforce')).body.conversationId).toBe(
      force.body.conversationId,
    );
    await say(asha, only.conversationId, 'lunch?');
    await say(asha, force.body.conversationId, 'the lead list');
    await say(asha, bidx.conversationId, 'bid 2291');

    expect(await dms(asha, 'meera')).toEqual(['sampbidx', 'sampforce', 'sc']);
    const inForce = await signIn('sampforce', 'meera');
    const inBidx = await signIn('sampbidx', 'meera');
    expect(await dms(inForce, 'asha')).toEqual(['sampforce']);
    expect(await dms(inBidx, 'asha')).toEqual(['sampbidx']);
    // Not by its address either: reading, writing, sync or launching into it.
    for (const c of [bidx, only]) {
      const r = await api(h, 'GET', `/v1/conversations/${c.conversationId}/messages`, {
        token: inForce,
      });
      expect(r.status).toBe(404);
      expect((await say(inForce, c.conversationId, 'x')).status).toBe(404);
      expect(
        (await launch('sampforce', 'meera', { conversationId: c.conversationId })).status,
      ).toBe(404);
    }
    const sync = await api<SyncResponse>(h, 'POST', '/v1/sync', {
      token: inForce,
      body: { cursors: [] },
    });
    const texts = sync.body.results.flatMap((r) => r.changes.map((m) => m.content.text));
    expect(texts).toContain('the lead list');
    expect(texts).not.toContain('bid 2291');
    expect(texts).not.toContain('lunch?');
  });

  it('delivers live only to the right app', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    const s = await connect(h, await signIn('sampforce', 'meera'));
    const got: string[] = [];
    s.on('message:new', (m: Message) => got.push(m.content.text));
    await wait(300);
    await say(asha, (await open(asha, 'meera', 'sampbidx')).body.conversationId, 'for SampBidx');
    await say(asha, (await open(asha, 'meera', null)).body.conversationId, 'for SampConnect');
    await say(asha, (await open(asha, 'meera', 'sampforce')).body.conversationId, 'for SampForce');
    await wait(400);
    s.disconnect();
    expect(got).toEqual(['for SampForce']);
  });

  it('opens the app chat from inside an app, and only for people in it', async () => {
    const inForce = await signIn('sampforce', 'asha');
    expect((await open(inForce, 'meera')).body.app).toBe('sampforce');
    expect((await open(inForce, 'meera', 'sampbidx')).status).toBe(403);
    // Omar shares SampBidx with Asha, not SampForce.
    expect((await open(inForce, 'omar')).status).toBe(403);
    const t = await launch('sampbidx', 'asha', { withUser: { externalUserId: 'omar' } });
    const address = new URLSearchParams(t.body.url.split('#')[1]);
    expect(address.get('app')).toBe('sampbidx');
    const c = address.get('c');
    expect(await db.collection('conversations').findOne({ _id: c as never })).toMatchObject({
      app: 'sampbidx',
    });
  });

  it('refuses an app the other person is not in, and reopens the chat used last', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    expect((await open(asha, 'lena', 'sampbidx')).status).toBe(403);
    const bidx = (await open(asha, 'meera', 'sampbidx')).body;
    await say(asha, bidx.conversationId, 'latest');
    expect((await open(asha, 'meera')).body.conversationId).toBe(bidx.conversationId);
  });

  it('keeps the one chat of colleagues who share no app visible in both apps', async () => {
    const lena = await signIn('sampforce', 'lena');
    const c = await open(lena, 'omar');
    expect(c.status).toBe(201);
    expect(c.body.app).toBeUndefined();
    await say(lena, c.body.conversationId, 'hello');
    expect(await dms(await signIn('sampbidx', 'omar'), 'lena')).toEqual(['sc']);
  });

  it('reaches the app the other person uses, also when the sender does not use it', async () => {
    // Lena has only SampForce, Omar only SampBidx.
    const lena = await signIn('sampforce', 'lena', true);
    const omarInBidx = await signIn('sampbidx', 'omar');
    const omar = await signIn('sampbidx', 'omar', true);
    const live: string[] = [];
    const s = await connect(h, omarInBidx);
    s.on('message:new', (m: Message) => live.push(m.content.text));
    await wait(300);
    const before = await db.collection('users').countDocuments({ tenantId });

    const c = await open(lena, 'omar', 'sampbidx');
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ app: 'sampbidx', sharedApps: ['sampbidx'] });
    const id_ = c.body.conversationId;
    expect((await say(lena, id_, 'your bid is ready')).status).toBe(200);
    await wait(300);
    s.disconnect();
    expect(live).toEqual(['your bid is ready']);
    expect((await list(omarInBidx)).find((x) => x.conversationId === id_)).toMatchObject({
      sharedApps: ['sampbidx'],
    });

    // Omar answers inside SampBidx, Lena reads it in SampConnect. Her SampForce panel never shows it.
    expect((await say(omarInBidx, id_, 'thank you')).status).toBe(200);
    const read = JSON.stringify(
      (await api(h, 'GET', `/v1/conversations/${id_}/messages`, { token: lena })).body,
    );
    expect(read.match(/thank you/g)).toHaveLength(1);
    expect((await list(lena)).find((x) => x.conversationId === id_)).toMatchObject({
      app: 'sampbidx',
      sharedApps: ['sampbidx'],
    });
    const inForce = await signIn('sampforce', 'lena');
    expect((await list(inForce)).map((x) => x.conversationId)).not.toContain(id_);
    // Omar sees SampForce for Lena, and this chat stays writable for him in SampConnect.
    const his = (await list(omar)).find((x) => x.conversationId === id_)!;
    expect([...his.sharedApps!].sort()).toEqual(['sampbidx', 'sampforce']);
    // One chat, and nobody got an account from it.
    expect((await open(omar, 'lena', 'sampbidx')).body.conversationId).toBe(id_);
    expect(await db.collection('users').countDocuments({ tenantId })).toBe(before);

    const no = await api<{ error: { message: string } }>(h, 'POST', '/v1/conversations', {
      token: omar,
      body: { kind: 'dm', memberIds: [id.asha], app: 'samptrek' },
    });
    expect(no.status).toBe(403);
    expect(no.body.error.message).toContain("a message can't reach them there");
  });

  it('makes an app chat read-only once someone leaves that app', async () => {
    const asha = await signIn('sampforce', 'asha', true);
    const c = (await open(asha, 'lena', 'sampforce')).body;
    expect((await say(asha, c.conversationId, 'hi')).status).toBe(200);
    await people('sampforce', [person('lena', { status: 'removed' })]);
    expect((await say(asha, c.conversationId, 'still there?')).status).toBe(403);
    expect(
      (await api(h, 'GET', `/v1/conversations/${c.conversationId}/messages`, { token: asha }))
        .status,
    ).toBe(200);
    expect(
      (await list(asha)).find((x) => x.conversationId === c.conversationId)?.sharedApps,
    ).not.toContain('sampforce');
  });
});

describe('chats made before', () => {
  it('move to the app both people use, once, with nothing else changed', async () => {
    const convs = db.collection('conversations');
    const pair = [id.asha!, id.meera!].sort().join(':');
    const cross = [id.lena!, id.omar!].sort().join(':');
    await convs.deleteMany({ tenantId, dmKey: { $regex: `^${pair}:` } });
    const before = await convs.findOne({ tenantId, dmKey: pair });
    await appChatsMigration.up(db);
    await appChatsMigration.up(db);
    expect(await convs.findOne({ _id: before!._id })).toEqual({
      ...before,
      app: 'sampforce',
      dmKey: `${pair}:sampforce`,
    });
    expect((await convs.findOne({ tenantId, dmKey: cross }))?.app).toBeUndefined();
  });
});
