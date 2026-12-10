import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type PresenceView, type Session } from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Presence and last seen in SampConnect Network (personal / friends accounts). */
let h: Harness;
let ann: Session;
let bob: Session; // Ann's connection
let cat: Session; // a stranger to Ann

const link = async (s: Session) =>
  (
    await api<Session>(h, 'POST', '/v1/network/link', {
      token: s.accessToken,
      body: { device: device() },
    })
  ).body;

const lookup = async (viewer: Session, id: string) =>
  (
    await api<{ items: PresenceView[] }>(h, 'GET', `/v1/presence?userIds=${id}`, {
      token: viewer.accessToken,
    })
  ).body.items[0]!;

beforeAll(async () => {
  h = await startHarness();
  ann = await link((await registerTenant(h, 'Ann Co')).session);
  bob = await link((await registerTenant(h, 'Bob Co')).session);
  cat = await link((await registerTenant(h, 'Cat Co')).session);
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: ann.accessToken,
    body: { clientActionId: uuidv7(), toUserId: bob.user.userId, circle: 'friends', message: 'Hi' },
  });
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: bob.accessToken,
    body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
  });
}, 60_000);
afterAll(() => h.close());

describe('network presence', () => {
  it('connections see you live; strangers see nothing by default', async () => {
    const bobSock = await connect(h, bob.accessToken);
    const catSock = await connect(h, cat.accessToken);
    const strangerHeard: PresenceView[] = [];
    catSock.on('presence:update', (e) => e.userId === ann.user.userId && strangerHeard.push(e));

    const online = nextEvent(
      bobSock,
      'presence:update',
      (e) => e.userId === ann.user.userId && e.status === 'available',
    );
    const annSock = await connect(h, ann.accessToken);
    await online;
    expect((await lookup(bob, ann.user.userId)).status).toBe('available');
    expect((await lookup(cat, ann.user.userId))?.status ?? null).toBeNull();

    const off = nextEvent(
      bobSock,
      'presence:update',
      (e) => e.userId === ann.user.userId && e.status === 'offline',
    );
    annSock.disconnect();
    expect((await off).lastSeenAt).not.toBeNull();
    expect((await lookup(cat, ann.user.userId))?.lastSeenAt ?? null).toBeNull();
    expect(strangerHeard).toEqual([]);

    // Ann opens it to everyone: now the stranger can look it up too.
    await api(h, 'PUT', '/v1/me/presence-settings', {
      token: ann.accessToken,
      body: {
        showOnline: 'everyone',
        showLastSeen: 'everyone',
        showActive: 'everyone',
        awayAfterMinutes: 5,
      },
    });
    expect((await lookup(cat, ann.user.userId)).lastSeenAt).not.toBeNull();

    // Blocking hides everything, whatever the settings say.
    await api(h, 'PUT', `/v1/network/blocks/${cat.user.userId}`, { token: ann.accessToken });
    const v = await lookup(cat, ann.user.userId);
    expect(v?.lastSeenAt ?? null).toBeNull();
    bobSock.disconnect();
    catSock.disconnect();
  });
});
