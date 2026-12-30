import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type NotificationPrefsState,
  type OnlineAlertEvent,
  type PresenceView,
  type Session,
  type TeamStatusResponse,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/** Team status (docs/team-status.md): the list, favourites and "X is online now" pop-ups. */
let h: Harness;
let owner: Session;
let ravi: Session;
let gina: Session; // guest
let watcher: ClientSocket;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const team = async (s: Session) =>
  (await api<TeamStatusResponse>(h, 'GET', '/v1/team-status', { token: s.accessToken })).body;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  gina = await inviteAndLogin(h, owner, t.slug, 'Gina Guest', 'guest');
  watcher = await connect(h, owner.accessToken);
}, 60_000);
afterAll(async () => {
  watcher.disconnect();
  await h.close();
});

describe('team status (work)', () => {
  it('lists every member but you, with filtered presence', async () => {
    const r = await team(owner);
    expect(r.scope).toBe('workspace');
    const ids = r.members.map((m) => m.userId);
    expect(ids).toContain(ravi.user.userId);
    expect(ids).toContain(gina.user.userId);
    expect(ids).not.toContain(owner.user.userId);
    expect(r.members.find((m) => m.userId === gina.user.userId)?.guest).toBe(true);
    expect(r.members.find((m) => m.userId === ravi.user.userId)?.presence.status).toBe('offline');
  });

  it('hides presence the person keeps from you', async () => {
    await api(h, 'PUT', '/v1/me/presence-settings', {
      token: ravi.accessToken,
      body: {
        showOnline: 'nobody',
        showLastSeen: 'nobody',
        showActive: 'nobody',
        awayAfterMinutes: 5,
      },
    });
    const r = await team(owner);
    expect(r.members.find((m) => m.userId === ravi.user.userId)?.presence).toMatchObject({
      status: null,
      lastSeenAt: null,
    });
    await api(h, 'PUT', '/v1/me/presence-settings', {
      token: ravi.accessToken,
      body: {
        showOnline: 'everyone',
        showLastSeen: 'everyone',
        showActive: 'everyone',
        awayAfterMinutes: 5,
      },
    });
  });

  it('stars people privately and syncs to your devices', async () => {
    const other = await connect(h, owner.accessToken);
    const synced = nextEvent(other, 'team-status:favourites');
    const r = await api<{ favourites: string[] }>(h, 'PUT', '/v1/me/team-status/favourites', {
      token: owner.accessToken,
      body: { userId: ravi.user.userId, favourite: true },
    });
    expect(r.body.favourites).toEqual([ravi.user.userId]);
    expect((await synced).favourites).toEqual([ravi.user.userId]);
    other.disconnect();
    expect((await team(owner)).members.find((m) => m.userId === ravi.user.userId)?.favourite).toBe(
      true,
    );
    expect((await team(ravi)).favourites).toEqual([]);
  });

  it('pops up "online now" once per cooldown, with the chosen tone', async () => {
    // Ravi is known to be offline (his presence was published by the settings change above).
    const alert = nextEvent(
      watcher,
      'presence:online',
      (e: OnlineAlertEvent) => e.userId === ravi.user.userId,
    );
    const s = await connect(h, ravi.accessToken);
    const e = await alert;
    expect(e).toMatchObject({ displayName: 'Ravi Kumar', reason: 'login', space: 'work' });
    expect(e.sound).toBe('tone-sparkle');

    // Signs out and back in at once: throttled.
    const heard: OnlineAlertEvent[] = [];
    const on = (x: OnlineAlertEvent) => heard.push(x);
    watcher.on('presence:online', on);
    const off = nextEvent(
      watcher,
      'presence:update',
      (x: PresenceView) => x.userId === ravi.user.userId && x.status === 'offline',
    );
    s.disconnect();
    await off;
    const s2 = await connect(h, ravi.accessToken);
    await sleep(500);
    watcher.off('presence:online', on);
    expect(heard).toEqual([]);
    s2.disconnect();
  });

  it('respects the switch and "favourites only"', async () => {
    const set = (body: unknown) =>
      api<NotificationPrefsState>(h, 'PUT', '/v1/me/notification-prefs', {
        token: owner.accessToken,
        body,
      });
    const heard: OnlineAlertEvent[] = [];
    const on = (x: OnlineAlertEvent) => heard.push(x);
    watcher.on('presence:online', on);
    // Gina isn't starred: favourites only keeps her quiet.
    await set({ onlineAlerts: { who: 'favourites' } });
    const off = nextEvent(
      watcher,
      'presence:update',
      (e: PresenceView) => e.userId === gina.user.userId && e.status === 'offline',
    );
    const g = await connect(h, gina.accessToken);
    await sleep(150);
    g.disconnect();
    await off;
    const g2 = await connect(h, gina.accessToken);
    await sleep(500);
    expect(heard).toEqual([]);
    g2.disconnect();
    // Category off: nothing, even for everyone.
    const p = await set({
      onlineAlerts: { who: 'everyone' },
      categories: { online: { inApp: false } },
    });
    expect(p.body.prefs.categories.online.inApp).toBe(false);
    await sleep(500);
    const g3 = await connect(h, gina.accessToken);
    await sleep(500);
    watcher.off('presence:online', on);
    expect(heard).toEqual([]);
    g3.disconnect();
  });
});

describe('team status (network)', () => {
  it('lists connections only, never blocked people', async () => {
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const ann = await link((await registerTenant(h, 'Ann Co')).session);
    const bob = await link((await registerTenant(h, 'Bob Co')).session);
    const cat = await link((await registerTenant(h, 'Cat Co')).session);
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: ann.accessToken,
      body: {
        clientActionId: uuidv7(),
        toUserId: bob.user.userId,
        circle: 'friends',
        message: 'Hi',
      },
    });
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: bob.accessToken,
      body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
    });
    const r = await team(ann);
    expect(r.scope).toBe('connections');
    expect(r.members.map((m) => m.userId)).toEqual([bob.user.userId]);
    expect(r.members.map((m) => m.userId)).not.toContain(cat.user.userId);

    // Nobody is told that a connection came online: the list shows it.
    const heard: unknown[] = [];
    const seen = await connect(h, ann.accessToken);
    seen.on('presence:online', (e: unknown) => heard.push(e));
    const online = nextEvent(
      seen,
      'presence:update',
      (x: PresenceView) => x.userId === bob.user.userId && x.status !== 'offline',
    );
    const there = await connect(h, bob.accessToken);
    await online;
    await sleep(500);
    expect(heard).toEqual([]);
    there.disconnect();
    seen.disconnect();

    await api(h, 'PUT', `/v1/network/blocks/${bob.user.userId}`, { token: ann.accessToken });
    expect((await team(ann)).members).toEqual([]);
  });
});
