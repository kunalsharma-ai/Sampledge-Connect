import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PresenceSettings, PresenceView, Session, UserSummary } from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session; // the viewer
let ravi: Session; // whose presence we watch
let gina: Session; // a guest
let watcher: ClientSocket;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const lookup = async (s: Session, id: string) =>
  (
    await api<{ items: PresenceView[] }>(h, 'GET', `/v1/presence?userIds=${id}`, {
      token: s.accessToken,
    })
  ).body.items[0]!;

const dirEntry = async (s: Session, id: string) =>
  (await api<UserSummary[]>(h, 'GET', '/v1/users', { token: s.accessToken })).body.find(
    (u) => u.userId === id,
  )!;

const ofRavi = (status: PresenceView['status']) => (e: PresenceView) =>
  e.userId === ravi.user.userId && e.status === status;

const setSettings = (s: Session, body: Partial<PresenceSettings>) =>
  api<PresenceSettings>(h, 'PUT', '/v1/me/presence-settings', {
    token: s.accessToken,
    body: {
      showOnline: 'everyone',
      showLastSeen: 'everyone',
      showActive: 'everyone',
      awayAfterMinutes: 5,
      ...body,
    },
  });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  gina = await inviteAndLogin(h, owner, t.slug, 'Gina Guest', 'guest');
  watcher = await connect(h, owner.accessToken);
});
afterAll(async () => {
  watcher.disconnect();
  await h.close();
});

describe('presence', () => {
  it('signing in makes you Available; logging off makes you Offline with a last seen', async () => {
    expect((await lookup(owner, ravi.user.userId)).status).toBe('offline');
    const online = nextEvent(watcher, 'presence:update', ofRavi('available'));
    const r1 = await connect(h, ravi.accessToken);
    await online;
    expect(await lookup(owner, ravi.user.userId)).toMatchObject({
      status: 'available',
      lastSeenAt: null,
      activeAt: null,
    });
    expect((await dirEntry(owner, ravi.user.userId)).presence?.status).toBe('available');

    const offline = nextEvent(watcher, 'presence:update', ofRavi('offline'));
    r1.disconnect();
    const e = await offline;
    expect(e.lastSeenAt).not.toBeNull();
    expect(Date.now() - Date.parse(e.lastSeenAt!)).toBeLessThan(10_000);
  });

  it('a network blip inside the grace period changes nothing', async () => {
    const r1 = await connect(h, ravi.accessToken);
    await sleep(100);
    const seen: PresenceView[] = [];
    const on = (e: PresenceView) => e.userId === ravi.user.userId && seen.push(e);
    watcher.on('presence:update', on);
    r1.disconnect();
    const r2 = await connect(h, ravi.accessToken); // back within the grace period
    await sleep(600);
    watcher.off('presence:update', on);
    expect(seen.filter((e) => e.status === 'offline')).toEqual([]);
    r2.disconnect();
    await nextEvent(watcher, 'presence:update', ofRavi('offline'));
  });

  it('a page reload reads the last state, not Offline, before its new connection is in', async () => {
    const r1 = await connect(h, ravi.accessToken);
    await sleep(100);
    r1.disconnect();
    await sleep(50); // the old tab is gone, the reloaded one hasn't connected yet
    // Before: lookups said Offline here, and no push corrected it later (nothing changed).
    expect((await lookup(owner, ravi.user.userId)).status).toBe('available');
    expect((await lookup(ravi, ravi.user.userId)).status).toBe('available');
    await nextEvent(watcher, 'presence:update', ofRavi('offline'));
    expect((await lookup(owner, ravi.user.userId)).status).toBe('offline');
  });

  it('goes Away when every device is idle, and back when one is used', async () => {
    const phone = await connect(h, ravi.accessToken);
    const laptop = await connect(h, ravi.accessToken);
    await sleep(100);
    laptop.emit('presence:activity', { state: 'idle' });
    await sleep(200);
    // One device still in use: still Available.
    expect((await lookup(owner, ravi.user.userId)).status).toBe('available');
    const away = nextEvent(watcher, 'presence:update', ofRavi('away'));
    phone.emit('presence:activity', { state: 'background' });
    const e = await away;
    expect(e.activeAt).not.toBeNull(); // "Away · active 5 min ago"
    expect(e.lastSeenAt).toBeNull(); // never last seen while online

    const back = nextEvent(watcher, 'presence:update', ofRavi('available'));
    laptop.emit('presence:activity', { state: 'active' });
    await back;

    // Closing one device keeps you online (multi-device).
    phone.disconnect();
    await sleep(600);
    expect((await lookup(owner, ravi.user.userId)).status).toBe('available');
    laptop.disconnect();
    await nextEvent(watcher, 'presence:update', ofRavi('offline'));
  });

  it('manual Busy / DND / BRB win over activity; Appear offline hides you and freezes last seen', async () => {
    const r = await connect(h, ravi.accessToken);
    await nextEvent(watcher, 'presence:update', ofRavi('available'));

    const busy = nextEvent(watcher, 'presence:update', ofRavi('busy'));
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'busy' },
    });
    await busy;
    r.emit('presence:activity', { state: 'active' }); // activity doesn't override Busy
    await sleep(200);
    expect((await lookup(owner, ravi.user.userId)).status).toBe('busy');

    const dnd = nextEvent(watcher, 'presence:update', ofRavi('dnd'));
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'dnd' },
    });
    await dnd;

    const brb = nextEvent(watcher, 'presence:update', ofRavi('brb'));
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'brb' },
    });
    await brb;

    const hidden = nextEvent(watcher, 'presence:update', ofRavi('offline'));
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'offline' },
    });
    const frozen = (await hidden).lastSeenAt;
    expect(frozen).not.toBeNull();
    // Nobody else can tell they chose to appear offline.
    expect((await dirEntry(owner, ravi.user.userId)).userStatus?.availability ?? 'auto').toBe(
      'auto',
    );
    // ...but their own devices know.
    expect((await dirEntry(ravi, ravi.user.userId)).userStatus?.availability).toBe('offline');
    // Using the app while invisible doesn't move last seen, nor does leaving.
    r.emit('presence:activity', { state: 'idle' });
    r.emit('presence:activity', { state: 'active' });
    r.disconnect();
    await sleep(700);
    expect((await lookup(owner, ravi.user.userId)).lastSeenAt).toBe(frozen);

    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'auto' },
    });
  });

  it('a manual status for a limited time goes back to automatic by itself', async () => {
    const r = await connect(h, ravi.accessToken);
    await nextEvent(watcher, 'presence:update', ofRavi('available'));
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'busy', expiresAt: new Date(Date.now() + 1500).toISOString() },
    });
    expect((await lookup(owner, ravi.user.userId)).status).toBe('busy');
    await sleep(1700);
    const restored = nextEvent(watcher, 'presence:update', ofRavi('available'));
    const svc = h.app.get((await import('../src/presence/presence.service.js')).PresenceService);
    await svc.sweepExpired();
    await restored;
    r.disconnect();
    await nextEvent(watcher, 'presence:update', ofRavi('offline'));
  });

  it('privacy is enforced on the server: badge, last seen and activity each', async () => {
    const r = await connect(h, ravi.accessToken);
    await nextEvent(watcher, 'presence:update', ofRavi('available'));

    // Hide the badge from everyone: the viewer is told live, and lookups/directory hide it.
    const gone = nextEvent(watcher, 'presence:update', ofRavi(null));
    await setSettings(ravi, { showOnline: 'nobody' });
    await gone;
    expect((await lookup(owner, ravi.user.userId)).status).toBeNull();
    expect((await dirEntry(owner, ravi.user.userId)).presence?.status).toBeNull();
    // They still see themselves.
    expect((await lookup(ravi, ravi.user.userId)).status).toBe('available');

    // Connections only: colleagues see it, a guest doesn't.
    await setSettings(ravi, { showOnline: 'connections', showLastSeen: 'nobody' });
    expect((await lookup(owner, ravi.user.userId)).status).toBe('available');
    expect((await lookup(gina, ravi.user.userId)).status).toBeNull();

    // Contacts only: someone you have a direct chat with.
    await setSettings(ravi, { showOnline: 'contacts' });
    expect((await lookup(owner, ravi.user.userId)).status).toBeNull();
    await api(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    });
    expect((await lookup(owner, ravi.user.userId)).status).toBe('available');

    // Last seen hidden: offline but no time.
    await setSettings(ravi, { showLastSeen: 'nobody' });
    r.disconnect();
    const off = await nextEvent(watcher, 'presence:update', ofRavi('offline'));
    expect(off.lastSeenAt).toBeNull();
    expect((await lookup(owner, ravi.user.userId)).lastSeenAt).toBeNull();
    expect((await lookup(ravi, ravi.user.userId)).lastSeenAt).not.toBeNull();

    // Activity hidden: Away without "active X min ago".
    await setSettings(ravi, { showActive: 'nobody' });
    const r2 = await connect(h, ravi.accessToken);
    await nextEvent(watcher, 'presence:update', ofRavi('available'));
    const away = nextEvent(watcher, 'presence:update', ofRavi('away'));
    r2.emit('presence:activity', { state: 'idle' });
    expect((await away).activeAt).toBeNull();
    r2.disconnect();
    await nextEvent(watcher, 'presence:update', ofRavi('offline'));
    await setSettings(ravi, {});
  });

  it('validates input', async () => {
    const bad = await api(h, 'PUT', '/v1/me/presence-settings', {
      token: ravi.accessToken,
      body: { showOnline: 'friends', awayAfterMinutes: 0 },
    });
    expect(bad.status).toBe(400);
    const many = Array.from({ length: 201 }, (_, i) => `u${i}`).join(',');
    expect(
      (await api(h, 'GET', `/v1/presence?userIds=${many}`, { token: owner.accessToken })).status,
    ).toBe(400);
    expect((await api(h, 'GET', '/v1/presence?userIds=x')).status).toBe(401);
  });
});
