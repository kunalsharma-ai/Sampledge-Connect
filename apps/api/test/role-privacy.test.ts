import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import type { Conversation, Session, UserSummary } from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { internalRolesMigration } from '../src/database/migrations/191-internal-roles.js';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Internal roles are private (docs/role-privacy.md): what members get, read as raw JSON the way a
 * browser's network tab shows it, never says who is a Super Admin, an admin or an owner.
 */
let h: Harness;
let owner: Session;
let admin: Session;
let member: Session;
let ownerNet: Session;
let memberNet: Session;
let group: Conversation;

const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const act = () => ({ clientActionId: randomUUID() });
const net = async (s: Session) => {
  const r = await as<Session>(s, 'POST', '/v1/network/link', { device: device() });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};

const LABEL = /super[\s_-]*admin|primary admin|adminAccess|internalRoleText|"tenantRole"/i;
const ROLE_KEYS = new Set(['role', 'orgRole', 'tenantRole', 'roleLabel', 'platformRole']);
/** Every place in an answer that says what somebody other than the reader may do. */
function leaks(body: unknown, me: Session): string[] {
  const out: string[] = [];
  const text = JSON.stringify(body) ?? '';
  const label = LABEL.exec(text);
  if (label) out.push(text.slice(Math.max(0, label.index - 60), label.index + 60));
  const walk = (v: unknown, path: string) => {
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    const mine = o.userId === me.user.userId;
    for (const [k, x] of Object.entries(o)) {
      if (!mine && ROLE_KEYS.has(k) && typeof x === 'string' && !['member', 'guest'].includes(x))
        out.push(`${path}.${k}=${x}`);
      if (k === 'superAdmin' || (k === 'adminIds' && (x as unknown[]).length))
        out.push(`${path}.${k}`);
      walk(x, `${path}.${k}`);
    }
  };
  walk(body, '');
  return out;
}

beforeAll(async () => {
  h = await startHarness();
  const demo = await registerTenant(h, 'Demo Role Privacy');
  owner = demo.session;
  admin = await inviteAndLogin(h, owner, demo.slug, 'Demo Asha', 'admin');
  member = await inviteAndLogin(h, owner, demo.slug, 'Demo Ravi');
  ownerNet = await net(owner);
  memberNet = await net(member);
  // What the live accounts looked like: the role written into the title, headline, name and job.
  const tid = (await as<{ tenant: { tenantId: string } }>(owner, 'GET', '/v1/me')).body.tenant
    .tenantId;
  await h.app
    .get(TenantDb)
    .for(tid)
    .users.updateOne(
      { _id: owner.user.userId },
      {
        $set: {
          title: 'Primary Super Admin',
          headline: 'Super Admin',
          displayName: 'Demo Kunal Super Admin',
        },
      },
    );
  const nid = await h.app.get(NetworkTenant).id();
  await h.app
    .get(TenantDb)
    .for(nid)
    .network_profiles.updateOne(
      { userId: ownerNet.user.userId },
      {
        $set: {
          displayName: 'Demo Kunal Super Admin',
          headline: 'Research lead | Super Admin',
        },
      },
    );
  await h.app
    .get(TenantDb)
    .for(nid)
    .users.updateOne(
      { _id: ownerNet.user.userId },
      {
        $set: {
          displayName: 'Demo Kunal Super Admin',
          'profileSections.experience': [
            { id: 'a', title: 'Super Admin', company: 'Demo Co', start: { year: 2020, month: 1 } },
          ],
        } as never,
      },
    );
  const mongo = await MongoClient.connect(h.mongoUrl);
  await internalRolesMigration.up(mongo.db(h.dbName));
  await internalRolesMigration.up(mongo.db(h.dbName)); // twice changes nothing more
  await mongo.close();
  const g = await as<Conversation>(owner, 'POST', '/v1/conversations', {
    kind: 'group',
    name: 'Demo group',
    memberIds: [admin.user.userId, member.user.userId],
  });
  expect(g.status, JSON.stringify(g.body)).toBeLessThan(300);
  group = g.body;
}, 90_000);
afterAll(() => h.close());

describe('what members see of somebody who runs the place', () => {
  it('the stored designations are gone and kept aside, the rest of the text stays', async () => {
    const card = await as<UserSummary>(member, 'GET', `/v1/users/${owner.user.userId}`);
    expect(card.body).toMatchObject({ displayName: 'Demo Kunal', title: null, role: 'member' });
    const p = await as<{ displayName: string; headline: string }>(
      memberNet,
      'GET',
      `/v1/profiles/${ownerNet.user.userId}`,
    );
    expect(p.body).toMatchObject({ displayName: 'Demo Kunal', headline: 'Research lead' });
  });

  it('no answer of a member-facing address says who has which role', async () => {
    const id = owner.user.userId;
    const nid = ownerNet.user.userId;
    const work = [
      '/v1/users',
      `/v1/users/${id}`,
      `/v1/profiles/${id}`,
      '/v1/conversations',
      `/v1/conversations/${group.conversationId}`,
      '/v1/search?q=Demo%20Kunal',
      '/v1/contacts',
      '/v1/team-status',
    ];
    const network = [
      '/v1/users',
      '/v1/network/discover',
      '/v1/network/discover?q=Demo',
      '/v1/network/suggestions',
      `/v1/profiles/${ownerNet.user.userId}`,
      '/v1/network/connections',
      '/v1/network/requests',
      '/v1/search?q=Demo%20Kunal',
      '/v1/network/statuses',
      '/v1/games/ranks',
      '/v1/games/leaderboard',
    ];
    const read: string[] = [];
    for (const [who, paths] of [
      [member, work],
      [memberNet, network],
    ] as const)
      for (const path of paths) {
        const r = await as(who, 'GET', path);
        if (r.status === 404 || r.status === 403) continue; // not in this plan: nothing is said
        expect(r.status, path).toBe(200);
        read.push(path);
        expect(leaks(r.body, who), path).toEqual([]);
      }
    // The ones he named are really among them.
    for (const p of [
      '/v1/users',
      '/v1/conversations',
      '/v1/search?q=Demo%20Kunal',
      '/v1/network/discover',
      `/v1/profiles/${ownerNet.user.userId}`,
    ])
      expect(read).toContain(p);
  });

  it('a designation can’t be written again, and a real job title can', async () => {
    const r = await as<UserSummary>(owner, 'PATCH', '/v1/me/profile', { title: 'Super Admin' });
    expect(r.body.title).toBeNull();
    const n = await as<{ headline: string }>(ownerNet, 'PATCH', '/v1/network/me', {
      ...act(),
      headline: 'Founder, Super Admin',
    });
    expect(n.body.headline).toBe('Founder');
    const j = await as<UserSummary>(owner, 'PATCH', '/v1/me/profile', { title: 'Sales manager' });
    expect(j.body.title).toBe('Sales manager');
  });

  it('those who manage people still see and use roles', async () => {
    const all = await as<UserSummary[]>(owner, 'GET', '/v1/users');
    expect(all.body.find((u) => u.userId === admin.user.userId)?.role).toBe('admin');
    expect((await as<{ user: UserSummary }>(owner, 'GET', '/v1/me')).body.user.role).toBe('owner');
    const mine = await as<Conversation>(owner, 'GET', `/v1/conversations/${group.conversationId}`);
    expect(mine.body).toMatchObject({ myRole: 'owner', ownerId: owner.user.userId });
    // The member's own role is theirs to know.
    expect((await as<{ user: UserSummary }>(member, 'GET', '/v1/me')).body.user.role).toBe(
      'member',
    );
  });
});
