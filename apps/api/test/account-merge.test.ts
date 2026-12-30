import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  type AccountMergePreview,
  type AccountMergeRecord,
  type AccountPairPreview,
  type AccountTwinPage,
  type Conversation,
  type ConnectionRequest,
  type MyConnect,
  type PanelLaunchTicket,
  type ProvisionResult,
  type SamePersonSent,
  type Session,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';
import { MONGO_DB } from '../src/database/database.module.js';
import { EmailKeys } from '../src/network/email-keys.service.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { renamed } from '../src/network/account-merge-data.js';
import { MailerService, type OutgoingMail } from '../src/mail/mailer.service.js';

/** Two accounts of one person become one, and can be two again (docs/network.md → One e-mail, one account). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const PASSWORD = 'correct horse battery staple';
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
let h: Harness;
let mails: OutgoingMail[] = [];
const keys: Record<string, string> = {};
type Err = { error: { message: string; details?: { reason?: string } } };

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const keyOf = async (email: string) => (await h.app.get(EmailKeys).keyOf(email))!;
const signup = async (email: string, displayName: string) => {
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: { displayName, email, password: PASSWORD, device: device() },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const provision = async (id: string, over: object = {}) => {
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 'mho', externalUserId: `demo-mho-${id}` }],
        ...over,
      },
    ],
  });
  expect(r.body.outcomes[0]!.error).toBe(null);
  return r.body.outcomes[0]!;
};
const launch = (id: string, panel = 'mho', over: object = { terms: AGREED }) =>
  api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: keys[panel],
    body: { externalUserId: `demo-${panel}-${id}`, ...over },
  });
const enter = async (code: string) => {
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code, device: device('Browser') },
  });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return s.body;
};
const open = async (id: string, panel = 'mho') => enter((await launch(id, panel)).body.code);
const as = <T = Err>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const join = (s: Session) => as<MyConnect>(s, 'POST', '/v1/panel-network/me/join');
const befriend = async (a: Session, b: Session) => {
  const r = await as<ConnectionRequest>(a, 'POST', '/v1/network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const ok = await as(b, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    accept: true,
    clientActionId: randomUUID(),
    circle: 'friends',
  });
  expect(ok.status, JSON.stringify(ok.body)).toBeLessThan(300);
};
const write = async (a: Session, b: Session, text: string) => {
  const c = await as<Conversation>(a, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [b.user.userId],
  });
  expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
  const conversationId = c.body.conversationId;
  const m = await as(a, 'POST', `/v1/conversations/${conversationId}/messages`, {
    clientMessageId: uuidv7(),
    conversationId,
    content: { text },
  });
  expect(m.status, JSON.stringify(m.body)).toBeLessThan(300);
  return conversationId;
};
const texts = async (s: Session, conversationId: string) => {
  const r = await as<{ senderId: string; content: { text: string } }[]>(
    s,
    'GET',
    `/v1/conversations/${conversationId}/messages`,
  );
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.map((m) => [m.senderId, m.content.text]);
};
const signIn = (email: string) =>
  api<Session>(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: 'sampledge-network', email, password: PASSWORD, device: device() },
  });

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  const mailer = h.app.get(MailerService);
  vi.spyOn(mailer, 'enabled').mockResolvedValue(true);
  vi.spyOn(mailer, 'send').mockImplementation(((_t: unknown, m: OutgoingMail) => {
    mails.push(m);
    return Promise.resolve();
  }) as never);
  await admin('PATCH', 'settings', { enabled: true });
  for (const id of ['t2o', 'mfr', 'mho']) {
    await admin('PUT', `panels/${id}`, {
      name: id.toUpperCase(),
      origins: [`https://${id}.example.invalid`],
      enabled: true,
      listing: 'join',
    });
    keys[id] = (await admin<{ key: string }>('POST', `panels/${id}/key`)).body.key;
  }
}, 60_000);
afterAll(() => h?.close());

describe('putting the kept account in place of the other', () => {
  it('changes ids, pairs and lists, never words or files', () => {
    const d = {
      userId: 'b',
      pairKey: 'a2:b',
      dmKey: 'b:c:sampcrew',
      people: [
        { userId: 'b', n: 1 },
        { userId: 'a', n: 2 },
        { userId: 'c', n: 3 },
      ],
      userIds: ['b', 'c', 'a'],
      cards: { b: 1, c: 2 },
      person: 't:b',
      text: 'b',
      storageKey: 'b',
      at: new Date(0),
    };
    expect(renamed(d, 'b', 'a')).toEqual({
      ...d,
      userId: 'a',
      pairKey: 'a:a2',
      dmKey: 'a:c:sampcrew',
      people: [
        { userId: 'a', n: 2 },
        { userId: 'c', n: 3 },
      ],
      userIds: ['c', 'a'],
      cards: { a: 1, c: 2 },
      person: 't:a',
    });
    expect(renamed(d, 'nobody', 'a')).toBe(d);
  });
});

describe('a panel member who already signed up themselves', () => {
  it('gets no second account: they show with a code that it is theirs, and are in', async () => {
    const own = await signup('demo-asha@example.test', 'Demo Asha');
    const out = await provision('asha', { emailKeys: [await keyOf('Demo-Asha+x@example.test')] });
    expect(out.state).toBe('waiting');
    const s = await open('asha');
    const me = await as<MyConnect>(s, 'GET', '/v1/panel-network/me');
    expect(me.body).toMatchObject({ state: 'waiting', samePerson: true });
    const refused = await join(s);
    expect(refused.status).toBe(403);
    expect((refused.body as unknown as Err).error.details!.reason).toBe('same_person');

    mails = [];
    const sent = await as<SamePersonSent>(s, 'POST', '/v1/panel-network/me/same-person/code');
    expect(sent.body.email).toBe('d•••@example.test');
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toMatchObject({ email: 'demo-asha@example.test' });
    const code = /\b(\d{3}) ?(\d{3})\b/.exec(mails[0]!.text!)!.slice(1).join('');
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await as(s, 'POST', '/v1/panel-network/me/same-person', { code: wrong })).status).toBe(
      400,
    );
    const t = await as<PanelLaunchTicket>(s, 'POST', '/v1/panel-network/me/same-person', { code });
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    const inside = await enter(t.body.code);
    expect(inside.user.userId).toBe(own.user.userId);
    expect((await as<MyConnect>(inside, 'GET', '/v1/panel-network/me')).body.state).toBe('listed');

    // Inside the panel its rules decide; their own app stays the whole app, and signed in.
    expect((await as(inside, 'GET', '/v1/posts')).status).toBe(404);
    expect((await as(own, 'GET', '/v1/network/me')).status).toBe(200);
    expect((await as(own, 'GET', '/v1/network/communities')).status).toBe(200);
    expect((await as(s, 'GET', '/v1/panel-network/me')).status).toBe(401);
    // MADP's next round changes nothing, and the panel opens the same account.
    await provision('asha', { emailKeys: [await keyOf('demo-asha@example.test')] });
    expect((await open('asha')).user.userId).toBe(own.user.userId);
    const net = await h.app.get(NetworkTenant).scoped();
    expect(await net.network_profiles.countDocuments({ displayName: /^Demo Asha$/i })).toBe(1);

    // Closed by MADP: only what the panel opened ends.
    await provision('asha', { active: false });
    expect((await as(inside, 'GET', '/v1/panel-network/me')).status).toBe(401);
    expect((await as(own, 'GET', '/v1/network/me')).status).toBe(200);
  });

  it('stops after five wrong codes', async () => {
    await signup('demo-ben@example.test', 'Demo Ben');
    await provision('ben', { emailKeys: [await keyOf('demo-ben@example.test')] });
    const s = await open('ben');
    mails = [];
    await as(s, 'POST', '/v1/panel-network/me/same-person/code');
    const code = /\b(\d{3}) ?(\d{3})\b/.exec(mails[0]!.text!)!.slice(1).join('');
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++)
      await as(s, 'POST', '/v1/panel-network/me/same-person', { code: wrong });
    expect((await as(s, 'POST', '/v1/panel-network/me/same-person', { code })).status).toBe(400);
  });

  it('cannot sign up beside the panel account, and is not told what kind it is', async () => {
    await provision('cara', { emailKeys: [await keyOf('demo-cara@example.test')] });
    const r = await api<Err>(h, 'POST', '/v1/network/public/signup', {
      body: {
        displayName: 'Demo Cara',
        email: 'demo-cara@example.test',
        password: PASSWORD,
        device: device(),
      },
    });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).not.toMatch(/panel|mho|health/i);
  });
});

describe('joining two that are both in use', () => {
  it('brings everything into one, and an undo gives both back', async () => {
    const db = h.app.get<Db>(MONGO_DB);
    const friend = await signup('demo-friend@example.test', 'Demo Friend');
    const other = await signup('demo-other@example.test', 'Demo Other');
    await provision('dev');
    const panel = await open('dev');
    expect((await join(panel)).body.state).toBe('listed');
    const own = await signup('demo-dev@example.test', 'Demo Dev');
    await befriend(panel, friend);
    await befriend(own, friend);
    await befriend(panel, other);
    const c1 = await write(panel, friend, 'from the panel');
    const c2 = await write(own, friend, 'from my own');
    const c3 = await write(other, panel, 'hello');
    const xp = (userId: string) => db.collection('reward_profiles').findOne({ userId });
    const [a, b] = [panel.user.userId, own.user.userId];
    for (const [userId, n] of [
      [a, 40],
      [b, 100],
    ] as const)
      await db.collection('reward_profiles').updateOne(
        { userId },
        {
          $set: { xp: n },
          $setOnInsert: { _id: randomUUID() as never, tenantId: panel.tenant.tenantId },
        },
        { upsert: true },
      );
    // Each has a Brain Arena rank, a Player ID and a gaming name.
    for (const [userId, rating, rank, best, name] of [
      [a, 640, 7, 8, 'Demo Panda'],
      [b, 310, 4, 5, 'Demo Tiger'],
    ] as const) {
      const row = { tenantId: panel.tenant.tenantId, userId };
      await db.collection('player_ranks').insertOne({
        _id: randomUUID() as never,
        ...row,
        ...{ system: 'brain', rating, rank, best, bestAt: new Date(rating), runs: rank, v: 1 },
        ...{ games: ['brain-digits', `brain-${rank}`], variety: 2, upTo: rating },
      });
      await db.collection('gaming_identities').insertOne({
        _id: randomUUID() as never,
        ...row,
        ...{ playerId: `SC-DEMO-${rank}`, name, key: name.toLowerCase().replace(' ', '') },
      });
    }
    const brain = (userId: string) =>
      db.collection('player_ranks').findOne({ userId, system: 'brain' });
    const player = (userId: string) => db.collection('gaming_identities').findOne({ userId });

    // The panel checked the e-mail later: both stay open, and MADP sees the pair, masked.
    await provision('dev', { emailKeys: [await keyOf('demo-dev@example.test')] });
    expect((await as<MyConnect>(panel, 'GET', '/v1/panel-network/me')).body.state).toBe('listed');
    const page = await admin<AccountTwinPage>('GET', 'twins');
    const pair = page.body.twins.find((t) => t.userIds.includes(a))!;
    expect(pair.email).toBe('d•••@example.test');
    expect(pair.personIds).toContain('demo-dev');
    expect(JSON.stringify(page.body)).not.toContain('demo-dev@');

    const q = `a=${a}&b=${b}`;
    const look = await admin<AccountMergePreview>('GET', `twins/preview?${q}`);
    expect(look.body.keep).toMatchObject({ userId: b, kind: 'signup' });
    expect(look.body.from).toMatchObject({ userId: a, kind: 'panel' });
    expect(look.body.from.counts).toMatchObject({
      connections: 2,
      messages: 1,
      chats: 2,
      points: 40,
    });
    expect(look.body.blocks).toEqual([]);
    const never = await admin<Err>('POST', 'merges', { a, b: friend.user.userId, reason: 'test' });
    expect(never.status).toBe(409);

    const done = await admin<AccountMergeRecord>('POST', 'merges', { a, b, reason: 'Same person' });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({ keepUserId: b, fromUserId: a, state: 'done', by: 'admin' });
    expect(
      (await admin<AccountTwinPage>('GET', 'twins')).body.twins.some((t) => t.userIds.includes(a)),
    ).toBe(false);

    // An admin can't know who made the sign-up: signed out, and the password is set again by e-mail.
    expect((await as(own, 'GET', '/v1/network/me')).status).toBe(401);
    expect((await signIn('demo-dev@example.test')).status).toBe(401);
    const now = await open('dev');
    expect(now.user.userId).toBe(b);
    expect(await texts(friend, c1)).toEqual([[b, 'from the panel']]);
    expect(await texts(friend, c2)).toEqual([[b, 'from my own']]);
    expect((await xp(b))!.xp).toBe(140);
    expect(await xp(a)).toBe(null);
    expect(await brain(b)).toMatchObject({ rating: 640, rank: 7, best: 8, runs: 11, variety: 3 });
    expect(await player(b)).toMatchObject({ playerId: 'SC-DEMO-4', name: 'Demo Tiger' });
    expect([await brain(a), await player(a)]).toEqual([null, null]);
    const net = await h.app.get(NetworkTenant).scoped();
    const circle = async (userId: string) =>
      (await net.network_connections.find({ userId }).toArray()).map((x) => x.otherUserId).sort();
    expect(await circle(b)).toEqual([friend.user.userId, other.user.userId].sort());
    expect(await circle(friend.user.userId)).toEqual([b]);
    expect(await net.network_profiles.findOne({ userId: a })).toBe(null);
    // They go on writing in the chat that came along.
    const more = await as(now, 'POST', `/v1/conversations/${c3}/messages`, {
      clientMessageId: uuidv7(),
      conversationId: c3,
      content: { text: 'still here' },
    });
    expect(more.status, JSON.stringify(more.body)).toBeLessThan(300);
    await db.collection('reward_profiles').updateOne({ userId: b }, { $inc: { xp: 5 } });
    // Writing earns points too, a moment later.
    await new Promise((r) => setTimeout(r, 500));
    const before = (await xp(b))!.xp as number;
    expect(before).toBeGreaterThanOrEqual(145);

    const undone = await admin<AccountMergeRecord>('POST', `merges/${done.body.id}/undo`, {
      reason: 'Two different people',
    });
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect(undone.body.state).toBe('undone');
    expect((await open('dev')).user.userId).toBe(a);
    expect((await signIn('demo-dev@example.test')).status).toBe(200);
    expect(await circle(a)).toEqual([friend.user.userId, other.user.userId].sort());
    expect(await circle(b)).toEqual([friend.user.userId]);
    expect(await circle(friend.user.userId)).toEqual([a, b].sort());
    expect(await texts(friend, c1)).toEqual([[a, 'from the panel']]);
    expect(await texts(friend, c2)).toEqual([[b, 'from my own']]);
    expect((await xp(a))!.xp).toBe(40);
    expect(await brain(a)).toMatchObject({ rating: 640, rank: 7, best: 8 });
    expect(await brain(b)).toMatchObject({ rating: 310, rank: 4, best: 5, runs: 4, variety: 2 });
    expect(await player(a)).toMatchObject({ playerId: 'SC-DEMO-7', name: 'Demo Panda' });
    expect((await xp(b))!.xp).toBe(before - 40);
    // Again: the same undo changes nothing more, and the pair can be joined another time.
    expect(
      (await admin<AccountMergeRecord>('POST', `merges/${done.body.id}/undo`, { reason: 'again' }))
        .body.state,
    ).toBe('undone');
    expect((await admin('POST', 'merges', { a, b, reason: 'Same person after all' })).status).toBe(
      200,
    );
  });

  it('finishes a run that stopped half way', async () => {
    const db = h.app.get<Db>(MONGO_DB);
    const x = await signup('demo-half@example.test', 'Demo Half');
    const y = await signup('demo-half-two@example.test', 'Demo Half');
    const friend = await signup('demo-half-friend@example.test', 'Demo Pal');
    await befriend(x, friend);
    await write(x, friend, 'one');
    await h.app.get(EmailKeys).noteTwin(x.user.userId, y.user.userId);
    const [a, b] = [x.user.userId, y.user.userId];
    const r = await admin<AccountMergeRecord>('POST', 'merges', { a, b, reason: 'Same person' });
    // As if it had stopped before the last lines: running again ends the same.
    await db
      .collection('account_merges')
      .updateOne({ _id: r.body.id as never }, { $set: { state: 'running' } });
    await h.app.get(EmailKeys).noteTwin(a, b);
    const again = await admin<AccountMergeRecord>('POST', 'merges', {
      a,
      b,
      reason: 'Same person',
    });
    expect(again.body).toMatchObject({ id: r.body.id, state: 'done' });
  });

  it('leaves teens, companies and suspended accounts alone', async () => {
    const own = await signup('demo-teen@example.test', 'Demo Teen');
    await provision('teen', {
      audience: 'teen',
      teenAccess: true,
      guardianConsentAt: new Date().toISOString(),
      emailKeys: [await keyOf('demo-teen@example.test')],
    });
    const twins = (await admin<AccountTwinPage>('GET', 'twins')).body.twins;
    const pair = twins.find((t) => t.userIds.includes(own.user.userId))!;
    const [a, b] = pair.userIds;
    const r = await admin<Err>('POST', 'merges', { a, b, reason: 'Same person' });
    expect(r.status).toBe(409);
    expect(r.body.error.details!.reason).toBe('teen');
  });
});

describe('a company login and an own account with one e-mail, from before', () => {
  it('become one when the person signs in to both', async () => {
    const work = await registerTenant(h, 'Demo Works');
    const email = work.session.user.email!;
    const link = (path = '', body = {}) =>
      api<Session>(h, 'POST', `/v1/network/link${path}`, {
        token: work.session.accessToken,
        body: { device: device(), ...body },
      });
    const net = (await link()).body;
    const friend = await signup('demo-work-friend@example.test', 'Demo Mate');
    await befriend(net, friend);
    const chat = await write(net, friend, 'from work');
    // Made before the rule: the sign-up would be refused now.
    const own = await signup('demo-work-own@example.test', 'Demo Owner');
    const scoped = await h.app.get(NetworkTenant).scoped();
    await scoped.users.updateOne({ _id: own.user.userId }, { $set: { email } });
    await scoped.network_profiles.updateOne({ userId: own.user.userId }, { $set: { email } });
    await h.app.get(EmailKeys).noteTwin(own.user.userId, net.user.userId);
    const byAdmin = await admin<Err>('POST', 'merges', {
      a: own.user.userId,
      b: net.user.userId,
      reason: 'Same person',
    });
    expect(byAdmin.body.error.details!.reason).toBe('work');
    const both = await link('/existing', { email, password: PASSWORD });
    expect(both.status, JSON.stringify(both.body)).toBe(200);
    expect(both.body.user.userId).toBe(own.user.userId);
    expect(await texts(both.body, chat)).toEqual([[own.user.userId, 'from work']]);
    expect((await link()).body.user.userId).toBe(own.user.userId);
  });
});

describe('MADP merges two people', () => {
  it('says which persons are behind two accounts, and both open the kept one', async () => {
    const emailKeys = ['a'.repeat(64)];
    await provision('m3', {
      accounts: [{ panel: 't2o', externalUserId: 'demo-t2o-m3' }],
      emailKeys,
    });
    await provision('m4', {
      accounts: [{ panel: 'mfr', externalUserId: 'demo-mfr-m4' }],
      emailKeys,
    });
    const [s3, s4] = [await open('m3', 't2o'), await open('m4', 'mfr')];
    const pair = { a: s3.user.userId, b: s4.user.userId };
    const look = await admin<AccountPairPreview>(
      'GET',
      `twins/preview?${new URLSearchParams(pair)}`,
    );
    expect([...look.body.keepPersonIds, ...look.body.fromPersonIds].sort()).toEqual([
      'demo-m3',
      'demo-m4',
    ]);
    const r = await admin<AccountMergeRecord>('POST', 'merges', { ...pair, reason: 'Same person' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const [id, panel] of [
      ['m3', 't2o'],
      ['m4', 'mfr'],
    ] as const)
      expect((await open(id, panel)).user.userId).toBe(r.body.keepUserId);
  });
  it('keeps what the closed account did, for joining the two', async () => {
    await provision('m1', { accounts: [{ panel: 't2o', externalUserId: 'demo-t2o-m1' }] });
    await provision('m2', { accounts: [{ panel: 'mfr', externalUserId: 'demo-mfr-m2' }] });
    const [s1, s2] = [await open('m1', 't2o'), await open('m2', 'mfr')];
    await join(s1);
    await join(s2);
    await provision('m1', {
      accounts: [{ panel: 'mfr', externalUserId: 'demo-mfr-m2' }],
      mergedFrom: ['demo-m2'],
    });
    // Only one panel opens it now, and what the other one had opened has ended.
    expect((await launch('m1', 't2o')).status).toBe(404);
    expect((await as(s1, 'GET', '/v1/panel-network/me')).status).toBe(401);
    expect((await open('m2', 'mfr')).user.userId).toBe(s1.user.userId);
    const r = await admin<AccountMergeRecord>('POST', 'merges', {
      a: s1.user.userId,
      b: s2.user.userId,
      reason: 'Joined in MADP',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await open('m2', 'mfr')).user.userId).toBe(r.body.keepUserId);
  });
});
