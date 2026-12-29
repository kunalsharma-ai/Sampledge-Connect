import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  type NetworkStatus,
  type Notification,
  type Session,
  type StatusAlerts,
  type StatusFeed,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';
import { StatusService } from '../src/network/status.service.js';

/**
 * Status duration and countdown (docs/network.md → Duration and countdown): 24 hours by
 * default, presets and a custom end time, extend/shorten afterwards (author only, moderators
 * only shorten), an organization maximum, the expiry sweep and the author's reminders, and
 * ended statuses unreachable everywhere.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
const act = () => ({ clientActionId: uuidv7() });
const H = 3_600_000;

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

async function connectPair(a: Session, b: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: a.accessToken,
    body: { ...act(), toUserId: b.user.userId, circle: 'friends', message: 'Hi' },
  });
  expect(req.status).toBe(201);
  const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { ...act(), accept: true, circle: 'friends' },
  });
  expect(ok.status).toBe(200);
}

const feed = async (s: Session) =>
  (await api<StatusFeed>(h, 'GET', '/v1/network/statuses', { token: s.accessToken })).body;

const post = (s: Session, body: Record<string, unknown> = {}) =>
  api<NetworkStatus>(h, 'POST', '/v1/network/statuses', {
    token: s.accessToken,
    body: { clientStatusId: uuidv7(), kind: 'text', text: 'Hello', ...body },
  });

const setExpiry = (s: Session, id: string, expiresAt: string) =>
  api<NetworkStatus>(h, 'PUT', `/v1/network/statuses/${id}/expiry`, {
    token: s.accessToken,
    body: { ...act(), expiresAt },
  });

const notes = async (s: Session) =>
  (await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', { token: s.accessToken }))
    .body.items;

const life = (s: NetworkStatus) => Date.parse(s.expiresAt) - Date.parse(s.createdAt);

let acme: Awaited<ReturnType<typeof registerTenant>>;
let asha: Session; // author (Acme owner)
let ben: Session; // a connection of Asha
let cara: Session; // not connected

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  acme = await registerTenant(h, 'Acme Expiry');
  const globex = await registerTenant(h, 'Globex Expiry');
  const third = await registerTenant(h, 'Initech Expiry');
  asha = await link(acme.session);
  ben = await link(globex.session);
  cara = await link(third.session);
  await connectPair(asha, ben);
}, 60_000);

afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('choosing a duration', () => {
  it('gives every new status 24 hours by default, with the server clock in the feed', async () => {
    const before = Date.now();
    const r = await post(asha);
    expect(r.status).toBe(201);
    expect(life(r.body)).toBe(24 * H);
    expect(r.body.durationMinutes).toBe(24 * 60);
    expect(r.body.expiryUpdatedAt).toBeNull();
    const f = await feed(asha);
    expect(Math.abs(Date.parse(f.serverTime!) - Date.now())).toBeLessThan(5_000);
    // Stored in UTC: the ISO string ends in Z whatever the device's zone.
    expect(r.body.expiresAt.endsWith('Z')).toBe(true);
    expect(Date.parse(r.body.expiresAt)).toBeGreaterThanOrEqual(before + 24 * H - 1000);
  });

  it('takes shorter and longer presets and refuses more than 7 days', async () => {
    for (const hours of [1, 3, 6, 12, 48, 72, 168]) {
      const r = await post(asha, { expiresInHours: hours });
      expect(r.status, `${hours}h`).toBe(201);
      expect(life(r.body)).toBe(hours * H);
    }
    expect((await post(asha, { expiresInHours: 169 })).status).toBe(400);
  });

  it('takes an exact end time in any time zone and keeps it in UTC', async () => {
    // 18:30 in India is 13:00 UTC: the same moment, whichever way the app sends it.
    const target = new Date(Date.now() + 30 * H);
    target.setUTCSeconds(0, 0);
    const ist = new Date(target.getTime() + 5.5 * H).toISOString().replace('Z', '+05:30');
    const r = await post(asha, { expiresAt: ist });
    expect(r.status).toBe(201);
    expect(r.body.expiresAt).toBe(target.toISOString());
    // In the past, too soon, or past the 7-day maximum: refused with a reason.
    for (const bad of [
      new Date(Date.now() - 60_000).toISOString(),
      new Date(Date.now() + 20_000).toISOString(),
      new Date(Date.now() + 8 * 24 * H).toISOString(),
    ]) {
      const x = await post(asha, { expiresAt: bad });
      expect(x.status, bad).toBe(400);
    }
  });

  it('keeps every status on its own timer (a new one never resets the others)', async () => {
    const a = (await post(asha, { expiresInHours: 5 })).body;
    const b = (await post(asha, { expiresInHours: 12 })).body;
    const c = (await post(asha, { expiresInHours: 23 })).body;
    const mine = (await feed(asha)).mine;
    const byId = new Map(mine.map((s) => [s.statusId, s]));
    expect(byId.get(a.statusId)?.expiresAt).toBe(a.expiresAt);
    expect(byId.get(b.statusId)?.expiresAt).toBe(b.expiresAt);
    expect(byId.get(c.statusId)?.expiresAt).toBe(c.expiresAt);
    expect(new Set([a, b, c].map(life)).size).toBe(3);
  });
});

describe('changing the duration after posting', () => {
  it('extends and shortens, and viewers see the new end at once', async () => {
    const s = (await post(asha, { text: 'Extend me' })).body;
    const c = await api(h, 'POST', `/v1/network/statuses/${s.statusId}/comments`, {
      token: ben.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Nice' },
    });
    expect(c.status).toBe(201);

    const longer = new Date(Date.parse(s.createdAt) + 48 * H).toISOString();
    const r = await setExpiry(asha, s.statusId, longer);
    expect(r.status).toBe(200);
    expect(r.body.expiresAt).toBe(longer);
    expect(r.body.durationMinutes).toBe(48 * 60);
    expect(r.body.expiryUpdatedAt).toBeTruthy();
    const seen = (await feed(ben)).people.flatMap((p) => p.statuses);
    expect(seen.find((x) => x.statusId === s.statusId)?.expiresAt).toBe(longer);
    // Comments go with their status.
    const comment = await db
      .collection('network_status_comments')
      .findOne({ statusId: s.statusId });
    expect((comment?.expiresAt as Date).toISOString()).toBe(longer);

    const shorter = new Date(Date.now() + 2 * H).toISOString();
    const r2 = await setExpiry(asha, s.statusId, shorter);
    expect(r2.status).toBe(200);
    expect(r2.body.expiresAt).toBe(shorter);

    // Back to the 24-hour default (from when it was posted).
    const back = new Date(Date.parse(s.createdAt) + 24 * H).toISOString();
    expect((await setExpiry(asha, s.statusId, back)).body.durationMinutes).toBe(24 * 60);
  });

  it('refuses times too soon, past the 7-day maximum, and anyone but the author', async () => {
    const s = (await post(asha)).body;
    expect(
      (await setExpiry(asha, s.statusId, new Date(Date.now() + 5_000).toISOString())).status,
    ).toBe(400);
    expect(
      (await setExpiry(asha, s.statusId, new Date(Date.parse(s.createdAt) + 169 * H).toISOString()))
        .status,
    ).toBe(400);
    // A viewer, and a stranger: both get "not found" (ids can't be probed).
    const later = new Date(Date.now() + 30 * H).toISOString();
    expect((await setExpiry(ben, s.statusId, later)).status).toBe(404);
    expect((await setExpiry(cara, s.statusId, later)).status).toBe(404);
    expect((await setExpiry(asha, 'nope', later)).status).toBe(404);
  });

  it('lets a moderator only shorten, and tells the author', async () => {
    const s = (await post(asha, { text: 'Moderate me' })).body;
    const svc = h.app.get(StatusService);
    const mod = { tenantId: acme.session.tenant.tenantId, userId: acme.session.user.userId };
    await expect(
      svc.setExpiryAsModerator(s.statusId, mod, {
        expiresAt: new Date(Date.parse(s.expiresAt) + H).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const shorter = new Date(Date.now() + H).toISOString();
    const r = await svc.setExpiryAsModerator(s.statusId, mod, { expiresAt: shorter });
    expect(r.expiresAt).toBe(shorter);
    const n = (await notes(asha)).find(
      (x) => x.kind === 'status_duration' && x.statusId === s.statusId,
    );
    expect(n?.preview).toContain('Moderate me');
  });
});

describe('ending', () => {
  it('makes an ended status unreachable by feed, link, API and change', async () => {
    const s = (await post(asha, { text: 'Gone soon' })).body;
    // It ended a minute ago (the row stays for the sweep's grace hour).
    await db
      .collection('network_statuses')
      .updateOne(
        { _id: s.statusId as never },
        { $set: { expiresAt: new Date(Date.now() - 60_000) } },
      );
    expect((await feed(asha)).mine.some((x) => x.statusId === s.statusId)).toBe(false);
    expect(
      (await feed(ben)).people.flatMap((p) => p.statuses).some((x) => x.statusId === s.statusId),
    ).toBe(false);
    for (const who of [asha, ben]) {
      const one = await api(h, 'GET', `/v1/network/statuses/${s.statusId}`, {
        token: who.accessToken,
      });
      expect(one.status).toBe(404);
    }
    const like = await api(h, 'PUT', `/v1/network/statuses/${s.statusId}/like`, {
      token: ben.accessToken,
    });
    expect(like.status).toBe(404);
    const edit = await api(h, 'PATCH', `/v1/network/statuses/${s.statusId}`, {
      token: asha.accessToken,
      body: { text: 'Back?' },
    });
    expect(edit.status).toBe(404);
    // Never brought back silently: post it again instead.
    const again = await setExpiry(asha, s.statusId, new Date(Date.now() + 5 * H).toISOString());
    expect(again.status).toBe(410);
  });

  it('sweeps: marks it expired once, clears "new status" notifications, reminds the author', async () => {
    const svc = h.app.get(StatusService);
    // Ending reminders on for Asha (off by default).
    const set = await api<StatusAlerts>(h, 'PUT', '/v1/network/status-settings', {
      token: asha.accessToken,
      body: { expired: true },
    });
    expect(set.body).toMatchObject({ expiringSoon: true, expired: true, durationUpdated: true });
    const got = await api<StatusAlerts>(h, 'GET', '/v1/network/status-settings', {
      token: asha.accessToken,
    });
    expect(got.body.expired).toBe(true);

    const s = (await post(asha, { text: 'Sweep me', expiresInHours: 6 })).body;
    expect((await notes(ben)).some((n) => n.kind === 'status' && n.statusId === s.statusId)).toBe(
      true,
    );
    const end = Date.parse(s.expiresAt);

    // 20 minutes before the end: one "expiring soon" reminder, never twice.
    const soon1 = await svc.sweepExpiry(new Date(end - 20 * 60_000));
    expect(soon1.reminded).toBeGreaterThanOrEqual(1);
    const soon2 = await svc.sweepExpiry(new Date(end - 19 * 60_000));
    expect(soon2.reminded).toBe(0);
    expect(
      (await notes(asha)).filter((n) => n.kind === 'status_expiring' && n.statusId === s.statusId),
    ).toHaveLength(1);

    // Past the end: marked expired once.
    const past = new Date(Date.now() - 1000);
    await db
      .collection('network_statuses')
      .updateOne({ _id: s.statusId as never }, { $set: { expiresAt: past, sweepAt: past } });
    const r1 = await svc.sweepExpiry(new Date());
    expect(r1.expired).toBeGreaterThanOrEqual(1);
    const row = await db.collection('network_statuses').findOne({ _id: s.statusId as never });
    expect(row?.expiredAt).toBeInstanceOf(Date);
    expect(row?.sweepAt).toBeNull();
    const r2 = await svc.sweepExpiry(new Date());
    expect(r2.expired).toBe(0);
    // Ben's "posted a new status" is gone; Asha heard it ended (and the "soon" one was replaced).
    expect((await notes(ben)).some((n) => n.kind === 'status' && n.statusId === s.statusId)).toBe(
      false,
    );
    const mine = (await notes(asha)).filter((n) => n.statusId === s.statusId);
    expect(mine.map((n) => n.kind)).toEqual(['status_expired']);
  });

  it('re-arms the reminder when the end moves, and skips it when switched off', async () => {
    const svc = h.app.get(StatusService);
    const s = (await post(asha, { text: 'Moved', expiresInHours: 6 })).body;
    const later = new Date(Date.parse(s.createdAt) + 30 * H).toISOString();
    await setExpiry(asha, s.statusId, later);
    // Not due at the old time any more.
    const r = await svc.sweepExpiry(new Date(Date.parse(s.expiresAt) - 20 * 60_000));
    const old = (await notes(asha)).filter(
      (n) => n.kind === 'status_expiring' && n.statusId === s.statusId,
    );
    expect(old).toHaveLength(0);
    expect(r.expired).toBe(0);
    await api(h, 'PUT', '/v1/network/status-settings', {
      token: asha.accessToken,
      body: { expiringSoon: false },
    });
    await svc.sweepExpiry(new Date(Date.parse(later) - 20 * 60_000));
    expect(
      (await notes(asha)).some((n) => n.kind === 'status_expiring' && n.statusId === s.statusId),
    ).toBe(false);
  });
});

describe('organization maximum', () => {
  it('caps durations and extensions, and keeps the default posting', async () => {
    const view = await api<{ policy: Record<string, unknown> }>(h, 'GET', '/v1/admin/network', {
      token: acme.session.accessToken,
    });
    expect(view.body.policy.maxStatusHours).toBe(168);
    const put = await api(h, 'PUT', '/v1/admin/network', {
      token: acme.session.accessToken,
      body: { ...view.body.policy, maxStatusHours: 12 },
    });
    expect(put.status).toBe(200);
    // The policy is cached for 15 s.
    await new Promise((r) => setTimeout(r, 15_500));
    const def = await post(asha);
    expect(def.status).toBe(201);
    expect(life(def.body)).toBe(12 * H);
    expect((await post(asha, { expiresInHours: 48 })).status).toBe(400);
    const ext = await setExpiry(
      asha,
      def.body.statusId,
      new Date(Date.parse(def.body.createdAt) + 13 * H).toISOString(),
    );
    expect(ext.status).toBe(400);
    // Other organizations are untouched.
    expect(life((await post(ben, { expiresInHours: 48 })).body)).toBe(48 * H);
    await api(h, 'PUT', '/v1/admin/network', {
      token: acme.session.accessToken,
      body: { ...view.body.policy, maxStatusHours: 168 },
    });
  }, 40_000);
});
