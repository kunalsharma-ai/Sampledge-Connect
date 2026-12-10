import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Notification,
  type PersonWithRelationship,
  type RichProfile,
  type Session,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Private accounts: follow requests, approval, and what non-followers see. */
let h: Harness;
let maya: Session;
let leo: Session;
let zoe: Session;
const act = () => ({ clientActionId: uuidv7() });

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}
const rel = async (viewer: Session, of: Session) =>
  (
    await api<{ relationship: PersonWithRelationship['relationship'] }>(
      h,
      'GET',
      `/v1/network/people/${of.user.userId}`,
      { token: viewer.accessToken },
    )
  ).body.relationship;
const follow = (s: Session, of: Session) =>
  api(h, 'PUT', `/v1/network/follows/user/${of.user.userId}`, {
    token: s.accessToken,
    body: act(),
  });
const setPrivate = (s: Session, on: boolean) =>
  api(h, 'PATCH', '/v1/network/me', {
    token: s.accessToken,
    body: { privacy: { privateAccount: on } },
  });
const kinds = async (s: Session) =>
  (
    await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', { token: s.accessToken })
  ).body.items.map((n) => n.kind);

beforeAll(async () => {
  h = await startHarness();
  maya = await link((await registerTenant(h, 'Maya Studio')).session);
  leo = await link((await registerTenant(h, 'Leo Labs')).session);
  zoe = await link((await registerTenant(h, 'Zoe Works')).session);
}, 60_000);
afterAll(async () => {
  await h?.close();
});

describe('private accounts', () => {
  it('asks to follow, shows only the basics until approved, then lets them in', async () => {
    expect((await setPrivate(maya, true)).status).toBe(200);
    // Not a follower: the profile is limited and says it's private.
    const before = await api<RichProfile>(h, 'GET', `/v1/profiles/${maya.user.userId}`, {
      token: leo.accessToken,
    });
    expect(before.body).toMatchObject({ limited: true, privateAccount: true });

    expect((await follow(leo, maya)).status).toBeLessThan(300);
    expect(await rel(leo, maya)).toMatchObject({
      following: false,
      followRequested: true,
      privateAccount: true,
    });
    expect(await kinds(maya)).toContain('follow_request');
    const waiting = await api<{ incoming: PersonWithRelationship[] }>(
      h,
      'GET',
      '/v1/network/follow-requests',
      { token: maya.accessToken },
    );
    expect(waiting.body.incoming.map((p) => p.person.userId)).toEqual([leo.user.userId]);

    expect(
      (
        await api(h, 'POST', `/v1/network/follow-requests/${leo.user.userId}/accept`, {
          token: maya.accessToken,
        })
      ).status,
    ).toBe(204);
    expect(await rel(leo, maya)).toMatchObject({ following: true, followRequested: false });
    expect(await kinds(leo)).toContain('follow_accepted');
    const after = await api<RichProfile>(h, 'GET', `/v1/profiles/${maya.user.userId}`, {
      token: leo.accessToken,
    });
    expect(after.body.limited).toBe(false);
  });

  it("shows a private account's public statuses only to approved followers", async () => {
    const st = await api<{ statusId: string }>(h, 'POST', '/v1/network/statuses', {
      token: maya.accessToken,
      body: { clientStatusId: uuidv7(), kind: 'text', text: 'Studio day', audience: 'public' },
    });
    expect(st.status).toBeLessThan(300);
    const see = (s: Session) =>
      api(h, 'GET', `/v1/network/statuses/${st.body.statusId}`, { token: s.accessToken });
    expect((await see(leo)).status).toBe(200);
    expect((await see(zoe)).status).toBe(404);
  });

  it('declines quietly, cancels, and going public approves everyone waiting', async () => {
    await follow(zoe, maya);
    await api(h, 'DELETE', `/v1/network/follow-requests/${zoe.user.userId}`, {
      token: maya.accessToken,
    });
    expect(await rel(zoe, maya)).toMatchObject({ following: false, followRequested: false });
    expect(await kinds(zoe)).not.toContain('follow_accepted');

    await follow(zoe, maya);
    await api(h, 'DELETE', `/v1/network/follows/user/${maya.user.userId}`, {
      token: zoe.accessToken,
      body: act(),
    });
    expect((await rel(zoe, maya)).followRequested).toBe(false);

    await follow(zoe, maya);
    await setPrivate(maya, false);
    expect(await rel(zoe, maya)).toMatchObject({ following: true, privateAccount: false });
    // A public account is followed straight away.
    expect((await follow(maya, leo)).status).toBeLessThan(300);
    expect((await rel(maya, leo)).following).toBe(true);
  });
});
