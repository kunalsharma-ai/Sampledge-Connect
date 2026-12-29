import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  type ConsoleAccountDetail,
  type DirectoryPage,
  type InvitedMember,
  type ManagedAccount,
  type ManagedAccounts,
  type NetworkLinkStatus,
  type NetworkSuspensions,
  type PlatformAuditPage,
  type Session,
} from '@sampledge/contracts';
import { DiscoveryIndexer } from '../src/network/discovery-index.js';
import {
  activate,
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * The console deletes anyone it can find (docs/account-management.md): members, admins and Super
 * Admins of an organization, the primary one included, and personal accounts.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let boss: Session;
let support: Session;
let owner: Session;
let slug: string;
let org: string;
const PW = 'temporary password 123';
const ids: Record<string, string> = {};

type Res<T> = {
  status: number;
  body: T & { error?: { message: string; details?: { reason?: string } } };
};
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const find = async (q: string, extra = '') =>
  (await as<DirectoryPage>(boss, 'GET', `/v1/platform/people?q=${encodeURIComponent(q)}${extra}`))
    .body.items;
const base = (tenantId: string, userId: string) =>
  `/v1/platform/orgs/${tenantId}/accounts/${userId}`;
const archive = (tenantId: string, userId: string, more: object = {}) =>
  as<ManagedAccount>(boss, 'POST', `${base(tenantId, userId)}/actions`, {
    action: 'archive',
    reason: 'Asked us to delete it',
    ...more,
  });
const erase = (tenantId: string, userId: string, confirm: string, by = boss) =>
  as(by, 'DELETE', base(tenantId, userId), { confirm, reason: 'Asked us to erase it' });
const works = async (s: Session) => (await as(s, 'GET', '/v1/me')).status;
const signup = async (name: string) => {
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: name,
      email: `${name.toLowerCase().replace(/ /g, '.')}@home.test`,
      password: PW,
      device: device(),
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const join = async (name: string, role: string) => {
  const r = await as<InvitedMember>(owner, 'POST', '/v1/users', {
    email: `${name.toLowerCase()}@${slug}.test`,
    displayName: name,
    role,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await activate(h, r.body.invite, PW);
  ids[name] = r.body.userId;
  const s = await api<Session>(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: slug, email: r.body.email, password: PW, device: device() },
  });
  return s.body;
};
const post = async (s: Session, text: string) => {
  const r = await as<{ postId: string }>(s, 'POST', '/v1/network/posts', {
    clientPostId: uuidv7(),
    format: 'text',
    text,
    audience: 'public',
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body.postId;
};

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
  support = (await registerTenant(h, 'SampConnect Support')).session;
  await grantPlatformRole(h, support, 'support');
  const r = await registerTenant(h, 'Acme Research');
  owner = r.session;
  slug = r.slug;
  org = owner.tenant.tenantId;
}, 120_000);

afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('personal accounts', () => {
  let asha: Session;
  let ben: Session;
  let net: string;

  beforeAll(async () => {
    asha = await signup('Asha Personal');
    ben = await signup('Ben Personal');
    net = asha.tenant.tenantId;
  });

  it('are found in the same search as everyone else', async () => {
    const [p] = await find('asha');
    expect(p).toMatchObject({ userId: asha.user.userId, space: 'personal', state: 'active' });
    const d = await as<ConsoleAccountDetail>(boss, 'GET', base(net, asha.user.userId));
    expect(d.body).toMatchObject({ personal: true, canErase: true, onHold: false });
    expect(d.body.replacements).toEqual([]);
  });

  it('deleting needs a reason, signs them out, hides them and can be undone', async () => {
    const id = asha.user.userId;
    const seen = () => as(ben, 'GET', `/v1/network/people/${id}`);
    expect((await seen()).status).toBe(200);
    expect((await archive(net, id, { reason: '' })).status).toBe(400);
    expect((await erase(net, id, 'Asha Personal')).status, 'archive first').toBe(409);

    const r = await archive(net, id);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.state).toBe('archived');
    expect(await works(asha)).toBe(401);
    expect((await seen()).status).toBe(404);
    expect((await find('asha', '&status=archived')).map((p) => p.userId)).toEqual([id]);
    expect(await find('asha', '&status=active')).toEqual([]);
    // It isn't a moderator's suspension, so moderation neither lists nor lifts it.
    const s = await as<NetworkSuspensions>(boss, 'GET', '/v1/platform/network/suspensions');
    expect(JSON.stringify(s.body)).not.toContain(id);

    const back = await as<ManagedAccount>(boss, 'POST', `${base(net, id)}/actions`, {
      action: 'reactivate',
    });
    expect(back.body.state).toBe('active');
    expect((await seen()).status).toBe(200);
    const again = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: { email: asha.user.email, password: PW, device: device() },
    });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    asha = again.body;
  });

  it('deleting for good erases what was theirs, keeps other people’s, and frees the email', async () => {
    const id = asha.user.userId;
    const hers = await post(asha, 'Asha wrote this');
    const his = await post(ben, 'Ben wrote this');
    const c = await as(asha, 'POST', `/v1/network/posts/${his}/comments`, {
      clientCommentId: uuidv7(),
      text: 'Asha commented',
    });
    expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
    const com = await as<{ communityId: string }>(asha, 'POST', '/v1/network/communities', {
      clientActionId: uuidv7(),
      name: 'Asha’s club',
      visibility: 'public',
    });
    expect(com.status, JSON.stringify(com.body)).toBeLessThan(300);
    expect(
      (await as(ben, 'POST', `/v1/network/communities/${com.body.communityId}/join`)).status,
    ).toBeLessThan(300);

    await archive(net, id);
    expect((await erase(net, id, 'Asha Personal', support)).status).toBe(403);
    expect((await erase(net, id, 'Asha')).status, 'name typed in full').toBe(400);
    const r = await erase(net, id, 'Asha Personal');
    expect(r.status, JSON.stringify(r.body)).toBe(200);

    expect(await find('asha')).toEqual([]);
    expect((await as(boss, 'GET', base(net, id))).status).toBe(404);
    const left = JSON.stringify([
      await db.collection('users').findOne({ _id: id as never }),
      await db.collection('network_profiles').findOne({ userId: id }),
    ]);
    expect(left).not.toMatch(/asha/i);
    // Nor does the next start put them back in the list of names.
    const indexer = h.app.get(DiscoveryIndexer);
    await indexer.backfill();
    await indexer.reindex(id);
    expect(await db.collection('network_profiles').findOne({ userId: id })).not.toHaveProperty(
      'directory',
    );
    expect(await db.collection('posts').countDocuments({ _id: hers as never })).toBe(0);
    expect(await db.collection('post_comments').countDocuments({ authorId: id })).toBe(0);
    expect(await db.collection('posts').countDocuments({ _id: his as never })).toBe(1);
    const club = await db.collection('communities').findOne({ _id: com.body.communityId as never });
    expect(club).toMatchObject({ ownerId: ben.user.userId });
    expect((await signup('Asha Personal')).user.userId).not.toBe(id);

    const log = await as<PlatformAuditPage>(boss, 'GET', '/v1/platform/audit?area=accounts');
    const entry = log.body.items.find((e) => e.action === 'platform.member_deleted_permanently');
    expect(entry?.reason).toBe('Asked us to erase it');
  });

  it('a legal hold keeps the account in the archive', async () => {
    const id = ben.user.userId;
    await db.collection('legal_holds').insertOne({
      _id: 'hold-ben' as never,
      tenantId: net,
      status: 'active',
      scope: { all: false, userIds: [id], conversationIds: [], from: null, to: null },
      createdAt: new Date(),
    });
    await archive(net, id);
    const d = await as<ConsoleAccountDetail>(boss, 'GET', base(net, id));
    expect(d.body.onHold).toBe(true);
    const r = await erase(net, id, 'Ben Personal');
    expect(r.status).toBe(409);
    expect(r.body.error?.details?.reason).toBe('legal_hold');
  });
});

describe('organizations', () => {
  it('deletes a member, an admin and a Super Admin, with their Social side', async () => {
    for (const [name, role] of [
      ['Mia', 'member'],
      ['Adam', 'admin'],
      ['Sue', 'super_admin'],
    ] as const) {
      const s = await join(name, role);
      const social = await api<Session>(h, 'POST', '/v1/network/link', {
        token: s.accessToken,
        body: { device: device() },
      });
      expect(social.status, JSON.stringify(social.body)).toBe(200);
      const id = ids[name]!;
      expect((await archive(org, id)).body.state).toBe('archived');
      expect(await works(s)).toBe(401);
      const netId = social.body.user.userId;
      const profile = () => db.collection('network_profiles').findOne({ userId: netId });
      expect(await profile()).toMatchObject({ accountOff: true });
      const r = await erase(org, id, name);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(await profile()).toMatchObject({ displayName: 'Deleted user', homeUserId: null });
      expect(await works(social.body)).toBe(401);
      expect(await find(`${name.toLowerCase()}@${slug}`)).toEqual([]);
    }
  });

  it('says whose Social side a row is, and why it is closed once deleted', async () => {
    const s = await join('Kim', 'member');
    const link = () =>
      api<Session & { error?: { message: string } }>(h, 'POST', '/v1/network/link', {
        token: s.accessToken,
        body: { device: device() },
      });
    const social = (await link()).body;
    const net = social.tenant.tenantId;
    const id = social.user.userId;
    const side = { tenantId: org, userId: ids.Kim, orgName: 'Acme Research' };
    const rows = await find('Kim');
    expect(rows.find((p) => p.userId === id)).toMatchObject({ socialSideOf: side, methods: [] });
    expect(rows.find((p) => p.userId === ids.Kim)).toMatchObject({ socialSideOf: null });
    const d = await as<ConsoleAccountDetail>(boss, 'GET', base(net, id));
    expect(d.body.socialSideOf).toMatchObject(side);

    expect((await archive(net, id)).body.state).toBe('archived');
    expect(await works(s), 'the work account is untouched').toBe(200);
    const refused = await link();
    expect(refused.status).toBe(403);
    expect(refused.body.error?.message).toMatch(/console.*support to restore/);
    expect(refused.body.error?.message).not.toMatch(/suspended/);
    // Insights and Feed show this reason instead of a Join button that can't work.
    const status = () =>
      api<NetworkLinkStatus>(h, 'GET', '/v1/network/link', { token: s.accessToken });
    expect((await status()).body).toMatchObject({
      allowed: false,
      linked: true,
      reason: refused.body.error?.message,
    });
    const back = await as<ManagedAccount>(boss, 'POST', `${base(net, id)}/actions`, {
      action: 'reactivate',
    });
    expect(back.body.state).toBe('active');
    expect((await status()).body).toMatchObject({ allowed: true, reason: null });
    expect((await link()).status).toBe(200);

    // Left marked off by a restore that was cut short: opening it repairs the mark.
    await db
      .collection('network_profiles')
      .updateOne({ userId: id }, { $set: { suspendedAt: new Date(), accountOff: true } });
    expect((await status()).body.allowed).toBe(true);
    expect((await link()).status).toBe(200);
    // A moderator's suspension is never lifted that way.
    await db
      .collection('network_profiles')
      .updateOne(
        { userId: id },
        { $set: { suspendedAt: new Date(), suspendedReason: 'private note', accountOff: false } },
      );
    const held = await link();
    expect(held.status).toBe(403);
    expect(held.body.error?.message).toMatch(/moderator suspended.*support/);
    expect(held.body.error?.message).not.toContain('private note');
    await archive(org, ids.Kim!);
  });

  it('deletes the primary Super Admin only with someone to take over', async () => {
    const me = owner.user.userId;
    const alone = await archive(org, me);
    expect(alone.status).toBe(409);
    expect(alone.body.error?.details?.reason).toBe('replacement_required');
    await join('Nina', 'member');
    const d = await as<ConsoleAccountDetail>(boss, 'GET', base(org, me));
    expect(d.body.replacements.map((x) => x.userId)).toEqual([ids.Nina]);
    // Not themselves, and nobody from elsewhere.
    expect((await archive(org, me, { replacementId: me })).status).toBe(400);
    expect((await archive(org, me, { replacementId: boss.user.userId })).status).toBe(404);
    expect(await works(owner)).toBe(200);

    const r = await archive(org, me, { replacementId: ids.Nina });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'archived', primary: false });
    const list = await as<ManagedAccounts>(boss, 'GET', `/v1/platform/orgs/${org}/accounts`);
    expect(list.body.accounts.filter((a) => a.primary).map((a) => a.userId)).toEqual([ids.Nina]);
    expect(await works(owner)).toBe(401);
    expect((await erase(org, me, owner.user.email)).status).toBe(200);
  });

  it('is only for the console', async () => {
    const nina = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email: `nina@${slug}.test`, password: PW, device: device() },
    });
    for (const s of [nina.body, support])
      expect((await as(s, 'GET', base(org, ids.Nina!))).status).toBe(403);
  });
});
