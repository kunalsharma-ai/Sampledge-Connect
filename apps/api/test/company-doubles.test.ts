import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  CompanyDoubleView,
  CompanyMatchView,
  Conversation,
  LaunchTicket,
  Message,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerPeopleResult,
  Session,
  SyncResponse,
} from '@sampledge/contracts';
import { moveOrganization, replaceIds, twinAccounts } from '../src/partner/org-merge.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * One account per person (docs/company-chat.md): a company that already uses SampConnect gets no second organization
 * from its Samp app, and one that got it earlier is put together with every chat kept.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let admin: Session;
let owner: Session;
let force: PartnerOrgResult;
let forceKey: string;
let moduleKey: string;

const call = async <T>(key: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const console_ = <T>(method: 'GET' | 'POST', path: string, body?: unknown, who = admin) =>
  api<T>(h, method, `/v1/platform/partners${path}`, { token: who.accessToken, body });
const putOrg = (externalId: string, o: { name: string; email: string }) =>
  call<PartnerOrgResult & { error?: unknown }>(forceKey, 'PUT', `/v1/partner/orgs/${externalId}`, {
    name: o.name,
    owner: { externalUserId: 'f_owner', email: o.email, name: 'Kunal S' },
    issueModuleKey: true,
  });
const putPeople = (externalId: string, people: object[]) =>
  call<PartnerPeopleResult>(forceKey, 'PUT', `/v1/partner/orgs/${externalId}/people`, { people });
const launch = async (externalUserId: string) => {
  const t = await call<LaunchTicket>(moduleKey, 'POST', '/v1/integration/launch', {
    user: { externalUserId },
    view: 'embed',
    mode: 'communication',
  });
  expect(t.status).toBe(201);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status).toBe(200);
  return s.body;
};
const say = (s: Session, conversationId: string, text: string, more: object = {}) =>
  api<Message>(h, 'POST', `/v1/conversations/${conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: crypto.randomUUID(), messageType: 'text', content: { text }, ...more },
  });
const dm = (s: Session, other: string, app?: string | null) =>
  api<Conversation>(h, 'POST', '/v1/conversations', {
    token: s.accessToken,
    body: { kind: 'dm', memberIds: [other], ...(app === undefined ? {} : { app }) },
  });
const list = async (s: Session) =>
  (await api<Conversation[]>(h, 'GET', '/v1/conversations', { token: s.accessToken })).body;
const texts = async (s: Session, id: string) =>
  JSON.stringify(
    (await api<unknown>(h, 'GET', `/v1/conversations/${id}/messages`, { token: s.accessToken }))
      .body,
  );
const accounts = (email: string) =>
  db.collection('users').countDocuments({ email, status: 'active' });

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  forceKey = (
    await console_<PartnerCredentials>('POST', '', {
      product: 'sampforce',
      origins: ['https://sampforce.example.com'],
    })
  ).body.partnerKey;
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('a company that already uses SampConnect by itself', () => {
  it('gets no second organization, and its people keep their account', async () => {
    const mine = await registerTenant(h, 'Harbor Works');
    const invited = await inviteAndLogin(h, mine.session, mine.slug, 'Tara');
    // Invited, never opened the mail: nobody knows a password for it.
    await db
      .collection('users')
      .updateOne({ tenantId: mine.session.tenant.tenantId, email: invited.user.email }, {
        $unset: { emailVerifiedAt: 1, passwordUnset: 1 },
      } as never);
    const ask = { name: 'Harbor Works', email: mine.session.user.email };
    expect((await putOrg('harbor', ask)).status).toBe(409);
    const [m] = (await console_<CompanyMatchView[]>('GET', '/company-matches')).body;
    expect(m!.candidates).toMatchObject([{ tenantId: mine.session.tenant.tenantId, products: [] }]);
    await console_('POST', `/company-matches/${m!.requestId}`, {
      decision: 'join',
      tenantId: mine.session.tenant.tenantId,
    });
    const r = await putOrg('harbor', ask);
    expect(r.body).toMatchObject({ created: false, tenantId: mine.session.tenant.tenantId });
    const people = await putPeople('harbor', [
      { externalUserId: 'f_owner', email: mine.session.user.email, name: 'Kunal S', role: 'admin' },
      { externalUserId: 'f_tara', email: invited.user.email, name: 'Tara' },
    ]);
    expect(people.body.results.map((x) => [x.outcome, x.userId])).toEqual([
      ['linked', mine.session.user.userId],
      ['linked', invited.user.userId],
    ]);
    expect(await accounts(mine.session.user.email)).toBe(1);
    expect(await accounts(invited.user.email)).toBe(1);
  });
});

describe('a company that is here twice', () => {
  const email = (n: string) => `${n}@acme-double.test`;
  let ids: { forceDm: string; workDm: string; file: string; oldOwner: string };

  it('is shown to Console Admins only', async () => {
    // The app made its organization first, under a name and address nothing matched at the time.
    const made = await putOrg('acme', { name: 'Acme', email: email('kunal') });
    expect(made.body.created).toBe(true);
    force = made.body;
    moduleKey = force.moduleKey!.connectApiKey;
    await putPeople('acme', [
      { externalUserId: 'f_owner', email: email('kunal'), name: 'Kunal S', role: 'admin' },
      { externalUserId: 'f_manish', email: email('manish'), name: 'Manish Arora' },
      { externalUserId: 'f_priya', email: email('priya'), name: 'Priya Nair' },
    ]);
    const kunal = await launch('f_owner');
    const manish = await launch('f_manish');
    const chat = await dm(kunal, manish.user.userId);
    expect(chat.body.app).toBe('sampforce');
    await say(kunal, chat.body.conversationId, 'Hello in SampForce');
    const bytes = Buffer.from('quarterly numbers');
    const ticket = await api<{ uploadId: string }>(h, 'POST', '/v1/uploads', {
      token: kunal.accessToken,
      body: {
        conversationId: chat.body.conversationId,
        fileName: 'plan.txt',
        mimeType: 'text/plain',
        sizeBytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    });
    expect(ticket.status).toBeLessThan(300);
    const up = await fetch(`${h.url}/v1/uploads/${ticket.body.uploadId}/content`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${kunal.accessToken}`,
        'content-type': 'application/octet-stream',
      },
      body: bytes,
    });
    expect(up.status).toBeLessThan(300);
    const file = (
      await api<{ attachmentId: string }>(
        h,
        'POST',
        `/v1/uploads/${ticket.body.uploadId}/complete`,
        { token: kunal.accessToken },
      )
    ).body.attachmentId;
    const sent = await say(kunal, chat.body.conversationId, 'The file', { attachmentIds: [file] });
    expect(sent.status).toBeLessThan(300);

    // The same people in SampConnect itself, with their own accounts.
    const own = await registerTenant(h, 'Acme');
    const other = await inviteAndLogin(h, own.session, own.slug, 'Manish');
    const tenantId = own.session.tenant.tenantId;
    await db
      .collection('users')
      .updateOne({ tenantId, email: own.session.user.email }, { $set: { email: email('kunal') } });
    await db
      .collection('users')
      .updateOne({ tenantId, email: other.user.email }, { $set: { email: email('manish') } });
    owner = own.session;
    const work = await dm(owner, other.user.userId);
    await say(owner, work.body.conversationId, 'Hello in SampConnect');
    ids = {
      forceDm: chat.body.conversationId,
      workDm: work.body.conversationId,
      file,
      oldOwner: kunal.user.userId,
    };
    expect(await accounts(email('kunal'))).toBe(2);

    expect((await console_('GET', '/company-doubles', undefined, owner)).status).toBe(403);
    const doubles = (await console_<CompanyDoubleView[]>('GET', '/company-doubles')).body;
    expect(doubles).toMatchObject([
      {
        into: { tenantId, products: [] },
        from: { tenantId: force.tenantId, products: ['sampforce'] },
        samePeople: 2,
        blocked: null,
        unfinished: false,
      },
    ]);
    const body = {
      decision: 'together',
      intoTenantId: tenantId,
      fromTenantId: force.tenantId,
    };
    expect((await console_('POST', '/company-doubles', body, owner)).status).toBe(403);
    // Only a pair the Console shows can be put together, never any two organizations.
    const swapped = { ...body, intoTenantId: force.tenantId, fromTenantId: tenantId };
    expect((await console_('POST', '/company-doubles', swapped)).status).toBe(404);
    const done = await console_<CompanyDoubleView[]>('POST', '/company-doubles', body);
    expect(done.body).toEqual([]);
    expect(done.status).toBe(200);
  }, 60_000);

  it('leaves one account each, with both chats and the switch', async () => {
    expect(
      await db
        .collection('users')
        .countDocuments({ tenantId: owner.tenant.tenantId, email: email('kunal') }),
    ).toBe(1);
    const chats = (await list(owner)).filter((c) => c.kind === 'dm');
    expect(chats.map((c) => [c.conversationId, c.app ?? 'sc']).sort()).toEqual(
      [
        [ids.workDm, 'sc'],
        [ids.forceDm, 'sampforce'],
      ].sort(),
    );
    expect(chats.every((c) => c.sharedApps?.includes('sampforce'))).toBe(true);
    expect(chats[0]!.memberIds.sort()).toEqual(chats[1]!.memberIds.sort());
    const old = await texts(owner, ids.forceDm);
    expect(old).toContain('Hello in SampForce');
    // The old account's messages are the kept account's now.
    expect(old).toContain(owner.user.userId);
    expect(old).not.toContain(ids.oldOwner);
    expect(await texts(owner, ids.workDm)).toContain('Hello in SampConnect');
    const link = await api<{ url: string }>(h, 'GET', `/v1/attachments/${ids.file}/url`, {
      token: owner.accessToken,
    });
    expect(link.status).toBe(200);
    const url = link.body.url.replace(/^https?:\/\/[^/]+(\/api)?/, '');
    expect(await (await fetch(h.url + url)).text()).toBe('quarterly numbers');
  });

  it('works on from SampForce with the key it had, in the same account', async () => {
    const kunal = await launch('f_owner');
    expect(kunal.user.userId).toBe(owner.user.userId);
    expect(kunal.tenant.tenantId).toBe(owner.tenant.tenantId);
    // Written in SampForce, read in SampConnect, and back.
    await say(kunal, ids.forceDm, 'From SampForce again');
    expect(await texts(owner, ids.forceDm)).toContain('From SampForce again');
    await say(owner, ids.forceDm, 'From SampConnect to SampForce');
    const manish = await launch('f_manish');
    expect(await texts(manish, ids.forceDm)).toContain('From SampConnect to SampForce');
    // The person who had no second account moved as they were.
    const priya = await launch('f_priya');
    expect(priya.tenant.tenantId).toBe(owner.tenant.tenantId);
    const again = await putPeople('acme', [
      { externalUserId: 'f_manish', email: email('manish'), name: 'Manish Arora' },
    ]);
    expect(again.body.results[0]!.outcome).not.toBe('created');
    expect(await db.collection('messages').countDocuments({ tenantId: force.tenantId })).toBe(0);
    const sync = await api<SyncResponse>(h, 'POST', '/v1/sync', {
      token: owner.accessToken,
      body: { cursors: [] },
    });
    expect(JSON.stringify(sync.body)).toContain('Hello in SampForce');
  });

  it('never opens the empty organization again', async () => {
    const r = await api(h, 'POST', `/v1/platform/orgs/${force.tenantId}/restore`, {
      token: admin.accessToken,
      body: {},
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    const t = await db.collection('tenants').findOne({ _id: force.tenantId as never });
    expect(t).toMatchObject({ mergedInto: owner.tenant.tenantId, status: 'suspended' });
  });
});

describe('the move itself', () => {
  const A = 'a'.repeat(24);
  const B = 'b'.repeat(24);
  const oid = (c: string, n: number) => c.repeat(20) + String(n).padStart(4, '0');

  it('changes ids inside keys, addresses and joined ids, never where a file lies', () => {
    const map = new Map([[A, B]]);
    expect(
      replaceIds(
        {
          _id: 'x',
          storageKey: `${A}/file`,
          url: `/v1/avatars/${A}/1`,
          reactions: { [A]: '👍' },
          people: [A, B],
          at: new Date(0),
          n: null,
        },
        map,
      ),
    ).toEqual({
      _id: 'x',
      storageKey: `${A}/file`,
      url: `/v1/avatars/${B}/1`,
      reactions: { [B]: '👍' },
      people: [B],
      at: new Date(0),
      n: null,
    });
  });

  it('finishes after it stopped half way, and keeps chats both organizations have', async () => {
    const raw = mongo.db(`${h.dbName}_move`);
    const [from, into] = [oid('c', 1), oid('d', 1)];
    const [k1, m1, k2, m2, solo] = [
      oid('c', 11),
      oid('c', 12),
      oid('d', 11),
      oid('d', 12),
      oid('c', 13),
    ];
    const put = (name: string, docs: object[]) => raw.collection(name).insertMany(docs as never);
    await raw
      .collection('conversations')
      .createIndex(
        { tenantId: 1, dmKey: 1 },
        { unique: true, partialFilterExpression: { dmKey: { $gt: '' } } },
      );
    await put('workspaces', [
      { _id: oid('c', 91), tenantId: from, isDefault: true },
      { _id: oid('d', 91), tenantId: into, isDefault: true },
    ]);
    await put('users', [
      { _id: k1, tenantId: from, email: 'k@x.test' },
      { _id: m1, tenantId: from, email: 'm@x.test' },
      { _id: solo, tenantId: from, email: 's@x.test' },
      { _id: k2, tenantId: into, email: 'k@x.test' },
      { _id: m2, tenantId: into, email: 'm@x.test' },
    ]);
    await put('memberships', [
      { _id: 'ms', tenantId: from, userId: solo, role: 'owner', workspaceId: oid('c', 91) },
    ]);
    const at = new Date();
    const dm = (id: string, tenantId: string, a: string, b: string, app?: string, last = at) => ({
      _id: id,
      tenantId,
      kind: 'dm',
      dmKey: [a, b].sort().join(':') + (app ? `:${app}` : ''),
      ...(app ? { app } : {}),
      lastMessageAt: last,
    });
    await put('conversations', [
      dm('c1', from, k1, m1),
      dm('c2', from, k1, m1, 'sampforce'),
      dm('c3', into, k2, m2),
      { _id: 'c4', tenantId: from, kind: 'personal', dmKey: `self:${k1}`, lastMessageAt: null },
      { _id: 'c5', tenantId: into, kind: 'personal', dmKey: `self:${k2}`, lastMessageAt: at },
      { _id: 'c6', tenantId: from, kind: 'channel_public', name: 'general', lastMessageAt: at },
      { _id: 'c8', tenantId: from, kind: 'channel_public', name: 'help', lastMessageAt: null },
      { _id: 'c9', tenantId: into, kind: 'channel_public', name: 'help', lastMessageAt: null },
      { _id: 'c7', tenantId: into, kind: 'channel_public', name: 'general', lastMessageAt: at },
      // Nobody chatted here, but there is a post on its page.
      { _id: 'ca', tenantId: from, kind: 'channel_public', name: 'news', lastMessageAt: null },
      { _id: 'cb', tenantId: into, kind: 'channel_public', name: 'news', lastMessageAt: null },
    ]);
    await put('hub_channels', [
      { _id: 'c8', tenantId: from, departmentId: null },
      { _id: 'ca', tenantId: from, departmentId: null },
    ]);
    await put('hub_follows', [
      { _id: 'f1', tenantId: from, channelId: 'c8', userId: k1 },
      { _id: 'f2', tenantId: from, channelId: 'ca', userId: k1 },
    ]);
    await put('hub_posts', [{ _id: 'p1', tenantId: from, channelId: 'ca', authorId: k1 }]);
    await put('hub_reactions', [{ _id: 'r1', tenantId: from, postId: 'p1', userId: m1 }]);
    await put('hub_limits', [
      { _id: 'l1', tenantId: from, userId: k1, channelId: 'ca', limit: 'mute' },
    ]);
    await put('social_deliveries', [
      { _id: 's1', tenantId: from, userId: k1, status: 'queued' },
      { _id: 's2', tenantId: from, userId: k1, status: 'publishing' },
    ]);
    await put('hub_badges', [{ _id: 'b1', tenantId: from, userId: k1, badgeId: 'helper' }]);
    await put('kh_items', [{ _id: 'n1', tenantId: from, ownerId: k1, title: 'Plan' }]);
    // Signed for the address as it was: it must stay letter for letter.
    const picture = `/v1/creative/media/${'s'.repeat(32)}/${from}.${oid('e', 1)}`;
    await put('creative_items', [{ _id: 'i1', tenantId: from, userId: k1, data: { picture } }]);
    await put('conversation_members', [
      { _id: 'cm1', tenantId: from, conversationId: 'c1', userId: k1 },
      { _id: 'cm4', tenantId: from, conversationId: 'c4', userId: k1 },
    ]);
    await put(
      'messages',
      Array.from({ length: 1200 }, (_, i) => ({
        _id: `m${String(i).padStart(5, '0')}`,
        tenantId: from,
        conversationId: 'c1',
        senderId: i % 2 ? k1 : m1,
        content: { text: 'hi' },
      })),
    );
    await put('applications', [
      {
        _id: 'a1',
        tenantId: from,
        identifier: 'sampforce',
        oidc: { clientId: 'sc_1' },
        access: {},
      },
      { _id: 'a2', tenantId: into, identifier: 'sampforce', oidc: null, categoryId: 'cat' },
    ]);
    const plan = { from: { id: from, name: 'Old' }, into: { id: into }, app: 'sampforce' };
    // Suspended in the old organization: joining the two must not let them back in.
    const lock = { until: null, restore: 'console', owner: `${from}:${k1}`, caseNo: 'SC-1' };
    const standing = (tenantId: string, userId: string, more: object) => ({
      _id: `${tenantId}:${userId}`,
      tenantId,
      userId,
      points: 0,
      violations: 0,
      restrictions: { publishUntil: null, messageUntil: null, suspendedUntil: null },
      banned: null,
      lock: null,
      ...more,
    });
    await put('safety_accounts', [
      standing(from, k1, { lock, points: 2 }),
      standing(into, k2, { points: 1 }),
      standing(from, solo, { banned: { caseNo: 'SC-2' } }),
    ]);
    await put('safety_cases', [{ _id: 'sc1', subject: { tenantId: from, userId: k1 } }]);
    const twins = await twinAccounts(raw, from, into);
    expect(twins).toEqual(
      new Map([
        [k1, k2],
        [m1, m2],
      ]),
    );
    let writes = 0;
    const flaky = new Proxy(raw, {
      get(target, key) {
        if (key !== 'collection') return Reflect.get(target, key) as unknown;
        return (name: string) => {
          const col = target.collection(name);
          if (name !== 'messages') return col;
          return new Proxy(col, {
            get: (c, k) =>
              k === 'bulkWrite' && ++writes === 2
                ? () => Promise.reject(new Error('the server stopped'))
                : ((v: unknown) => (typeof v === 'function' ? (v.bind(c) as unknown) : v))(
                    Reflect.get(c, k),
                  ),
          });
        };
      },
    });
    await expect(moveOrganization(flaky, plan, twins)).rejects.toThrow('the server stopped');
    expect(await raw.collection('messages').countDocuments({ tenantId: from })).toBe(700);
    await moveOrganization(raw, plan, twins);
    const safety = raw.collection<{ _id: string }>('safety_accounts');
    expect(await safety.countDocuments()).toBe(2);
    expect(await safety.findOne({ _id: `${into}:${k2}` })).toMatchObject({
      points: 2,
      lock: { caseNo: 'SC-1', owner: `${into}:${k2}` },
    });
    expect(await safety.findOne({ _id: `${into}:${solo}` })).toMatchObject({
      userId: solo,
      banned: { caseNo: 'SC-2' },
    });
    expect(await raw.collection('safety_cases').findOne()).toMatchObject({
      subject: { tenantId: into, userId: k2 },
    });

    expect(await raw.collection('messages').countDocuments({ tenantId: from })).toBe(0);
    expect(await raw.collection('messages').countDocuments({ senderId: k2 })).toBe(600);
    const chat = (id: string) => raw.collection('conversations').findOne({ _id: id as never });
    expect(await chat('c2')).toMatchObject({ dmKey: `${k2}:${m2}:sampforce`, tenantId: into });
    // SampConnect-only chat in both: the old one stays readable, the kept one is untouched.
    expect(await chat('c1')).toMatchObject({ kind: 'group', name: 'Earlier chat (Old)' });
    expect(await chat('c3')).toMatchObject({ kind: 'dm', dmKey: `${k2}:${m2}` });
    // Never written in: it stays behind with its member row.
    expect(await chat('c4')).toMatchObject({ tenantId: from });
    expect(
      await raw.collection('conversation_members').findOne({ _id: 'cm4' as never }),
    ).toMatchObject({
      tenantId: from,
    });
    expect(await chat('c8')).toMatchObject({ tenantId: from });
    expect(await chat('ca')).toMatchObject({ tenantId: into, name: 'news (Old)' });
    const row = (name: string, id: string) => raw.collection(name).findOne({ _id: id as never });
    expect(await row('hub_channels', 'c8')).toMatchObject({ tenantId: from });
    expect(await row('hub_channels', 'ca')).toMatchObject({ tenantId: into });
    expect(await row('hub_follows', 'f1')).toMatchObject({ tenantId: from });
    expect(await row('hub_follows', 'f2')).toMatchObject({ tenantId: into, userId: k2 });
    expect(await row('hub_posts', 'p1')).toMatchObject({ tenantId: into, authorId: k2 });
    expect(await row('hub_reactions', 'r1')).toMatchObject({ tenantId: into, userId: m2 });
    expect(await row('hub_limits', 'l1')).toMatchObject({ tenantId: into, userId: k2 });
    expect(await row('social_deliveries', 's1')).toMatchObject({ tenantId: into, userId: k2 });
    expect(await row('social_deliveries', 's2')).toMatchObject({ tenantId: from });
    expect(await row('hub_badges', 'b1')).toMatchObject({ tenantId: into, userId: k2 });
    expect(await row('kh_items', 'n1')).toMatchObject({ tenantId: into, ownerId: k2 });
    expect(await row('creative_items', 'i1')).toMatchObject({
      tenantId: into,
      userId: k2,
      data: { picture },
    });
    expect(await chat('c6')).toMatchObject({ tenantId: into, name: 'general (Old)' });
    expect(await raw.collection('memberships').findOne({ _id: 'ms' as never })).toMatchObject({
      tenantId: into,
      role: 'admin',
      workspaceId: oid('d', 91),
    });
    expect(await raw.collection('applications').find().toArray()).toMatchObject([
      { _id: 'a1', tenantId: into, oidc: { clientId: 'sc_1' }, categoryId: 'cat' },
    ]);
    await raw.dropDatabase();
  });
});
