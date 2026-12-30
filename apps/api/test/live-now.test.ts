import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
  DEFAULT_NETWORK_PRESENCE_SETTINGS,
  DEFAULT_NETWORK_SETTINGS,
  SAM_TERMS_VERSION,
  type ConnectionRequest,
  type LiveNowBeat,
  type LiveNowPage,
  type LiveNowPulse,
  type MyConnect,
  type PanelLaunchTicket,
  type PanelNetworkSettings,
  type PresenceSettings,
  type Session,
} from '@sampledge/contracts';
import { NetworkSettingsService } from '../src/network/network-settings.service.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { REDIS } from '../src/redis/redis.module.js';
import { api, connect, device, startHarness, type Harness } from './harness.js';

/** LIVE NOW (docs/live-now.md): members of the panels, each with real connections. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let key: string;
const all: Record<string, Session> = {};
const open: Socket[] = [];

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const live = async (s: Session, q = '') =>
  (await as<LiveNowPage>(s, 'GET', `/v1/network/live-now${q}`)).body;
const names = (p: LiveNowPage) => p.items.map((i) => i.person.displayName).sort();
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 60; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('It never became true');
};
/** Opens the app on one device, and waits until the server knows. */
const online = async (s: Session) => {
  const sock = await connect(h, s.accessToken);
  open.push(sock);
  const t = await h.app.get(NetworkTenant).id();
  const redis = h.app.get<{ hlen(k: string): Promise<number> }>(REDIS);
  await until(async () => (await redis.hlen(`presence:${t}:${s.user.userId}`)) > 0);
  return sock;
};
const settings = (s: Session, over: Partial<PresenceSettings>) =>
  as<PresenceSettings>(s, 'PUT', '/v1/me/presence-settings', {
    ...DEFAULT_NETWORK_PRESENCE_SETTINGS,
    ...over,
  });
const ask = (from: Session, to: Session) =>
  as<ConnectionRequest>(from, 'POST', '/v1/network/requests', {
    toUserId: to.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  const who = ['ann', 'bob', 'cat', 'dan', 'eve', 'teen'];
  await admin('POST', 'people', {
    people: who.map((id) => ({
      personId: `demo-${id}`,
      displayName: `Demo ${id}`,
      audience: id === 'teen' ? 'teen' : 'adult',
      teenAccess: id === 'teen',
      guardianConsentAt: id === 'teen' ? '2026-12-01T00:00:00.000Z' : null,
      accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
      noticeAt: '2026-11-01T00:00:00.000Z',
      place: { country: id === 'cat' ? 'DE' : 'IN', city: null },
    })),
  });
  for (const id of who) {
    const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
      token: key,
      body: {
        externalUserId: `demo-t2o-${id}`,
        terms: { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' },
      },
    });
    all[id] = (
      await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
        body: { code: t.body.code, device: device() },
      })
    ).body;
  }
  // Ann and Bob know each other; nobody else does.
  const r = await ask(all.ann!, all.bob!);
  await as(all.bob!, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    accept: true,
    circle: 'friends',
    clientActionId: randomUUID(),
  });
}, 60_000);
afterEach(async () => {
  for (const s of open.splice(0)) s.disconnect();
  await until(async () => (await live(all.eve!)).counts.online === 0);
  // Each test starts without anybody who left a moment ago.
  const t = await h.app.get(NetworkTenant).id();
  await h.app.get<{ del(k: string): Promise<number> }>(REDIS).del(`presence-left:${t}`);
});
afterAll(() => h?.close());

describe('who is online', () => {
  it('counts real connections only and lists everybody, connected or not', async () => {
    const { ann, bob, cat } = all as Record<string, Session>;
    expect((await live(ann!)).counts).toMatchObject({ online: 0, recent: 0 });
    await online(ann!);
    await online(bob!);
    await online(cat!);
    const p = await live(ann!);
    expect(names(p)).toEqual(['Demo bob', 'Demo cat']);
    expect(p.counts).toEqual({
      online: 2,
      available: 2,
      connections: 1,
      new: 1,
      playing: 0,
      recent: 0,
    });
    const rel = Object.fromEntries(
      p.items.map((i) => [i.person.displayName, i.relationship.connection]),
    );
    expect(rel).toEqual({ 'Demo bob': 'connected', 'Demo cat': 'none' });
    expect(names(await live(ann!, '?group=connections'))).toEqual(['Demo bob']);
    expect(names(await live(ann!, '?group=new'))).toEqual(['Demo cat']);
  });

  it('two devices are one person, and only the last one going takes them out', async () => {
    const { ann, cat } = all as Record<string, Session>;
    const one = await online(cat!);
    const two = await online(cat!);
    expect((await live(ann!)).counts.online).toBe(1);
    one.disconnect();
    await new Promise((r) => setTimeout(r, 500));
    expect((await live(ann!)).counts.online).toBe(1);
    two.disconnect();
    await until(async () => (await live(ann!)).counts.online === 0);
    const recent = await live(ann!, '?group=recent');
    expect(names(recent)).toEqual(['Demo cat']);
    expect(recent.items[0]!.live).toMatchObject({ status: 'offline', recent: true });
    // The exact minute is theirs to show (Last seen), not told here.
    expect(JSON.stringify(recent)).not.toContain('leftAt');
    await online(cat!);
    expect((await live(ann!)).counts).toMatchObject({ online: 1, recent: 0 });
  });

  it('the beat says who changed and who is gone', async () => {
    const { ann, bob, cat } = all as Record<string, Session>;
    await online(bob!);
    const ids = `${bob!.user.userId},${cat!.user.userId}`;
    const beat = async () =>
      (await as<LiveNowBeat>(ann!, 'GET', `/v1/network/live-now/beat?ids=${ids}`)).body;
    const b = await beat();
    expect(b.states[bob!.user.userId]).toMatchObject({ status: 'available', recent: false });
    expect(b.states[cat!.user.userId]).toBeNull();
    await as(bob!, 'PUT', '/v1/me/status', { availability: 'busy' });
    await until(async () => (await beat()).states[bob!.user.userId]?.status === 'busy');
    expect((await beat()).counts).toMatchObject({ online: 1, available: 0 });
    await as(bob!, 'PUT', '/v1/me/status', { availability: 'auto' });
  });
});

describe('connecting from here', () => {
  it('a stranger gets a request without words, it waits, and no chat opens before Accept', async () => {
    const { dan, cat } = all as Record<string, Session>;
    await online(cat!);
    const first = (await live(dan!)).items[0]!;
    expect(first.relationship).toMatchObject({
      connection: 'none',
      canRequest: true,
      canMessage: false,
    });
    const r = await as<ConnectionRequest>(dan!, 'POST', '/v1/network/requests', {
      toUserId: cat!.user.userId,
      circle: 'friends',
      message: 'Hello you',
      clientActionId: randomUUID(),
    });
    expect(r.body.message).toBe('');
    expect((await live(dan!)).items[0]!.relationship.connection).toBe('outgoing');
    const dm = await as(dan!, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [cat!.user.userId],
    });
    expect(dm.status).toBe(403);
    await as(cat!, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
      accept: true,
      circle: 'friends',
      clientActionId: randomUUID(),
    });
    expect((await live(dan!)).items[0]!.relationship).toMatchObject({
      connection: 'connected',
      canMessage: true,
    });
  });

  it('MADP limits how many requests a member sends in an hour', async () => {
    const { eve, ann, bob } = all as Record<string, Session>;
    expect((await admin('PATCH', 'settings', { requestsPerHour: 1 })).status).toBe(200);
    expect((await ask(eve!, ann!)).status).toBeLessThan(300);
    expect((await ask(eve!, bob!)).status).toBe(403);
    await admin('PATCH', 'settings', { requestsPerHour: 15 });
  });
});

describe('who does not want to be seen', () => {
  it('each choice holds, for the list, the numbers and the beat', async () => {
    const { ann, bob, eve } = all as Record<string, Session>;
    await online(bob!);
    const both = async () => [(await live(ann!)).counts.online, (await live(eve!)).counts.online];
    expect(await both()).toEqual([1, 1]);
    await settings(bob!, { liveNow: 'connections' });
    expect(await both()).toEqual([1, 0]);
    await settings(bob!, { liveNow: 'nobody' });
    expect(await both()).toEqual([0, 0]);
    expect((await live(bob!)).me.hiddenBy).toBe('choice');
    // An older app sends everything it knows, without LIVE NOW: the choice stays.
    expect((await settings(bob!, { awayAfterMinutes: 7 })).body).toMatchObject({
      liveNow: 'nobody',
      awayAfterMinutes: 7,
    });
    expect(await both()).toEqual([0, 0]);
    await settings(bob!, { liveNow: 'everyone', showOnline: 'nobody' });
    expect(await both()).toEqual([0, 0]);
    await settings(bob!, { liveNow: 'everyone' });
    expect(await both()).toEqual([1, 1]);
  });

  it('appear offline: gone at once, and not recently active either', async () => {
    const { ann, bob } = all as Record<string, Session>;
    const s = await online(bob!);
    await as(bob!, 'PUT', '/v1/me/status', { availability: 'offline' });
    expect((await live(ann!)).counts).toMatchObject({ online: 0, recent: 0 });
    expect((await live(bob!)).me.hiddenBy).toBe('offline');
    s.disconnect();
    await new Promise((r) => setTimeout(r, 500));
    expect((await live(ann!)).counts).toMatchObject({ online: 0, recent: 0 });
    await as(bob!, 'PUT', '/v1/me/status', { availability: 'auto' });
  });

  it('a block hides both from each other; undiscoverable is for connections only', async () => {
    const { ann, bob, eve } = all as Record<string, Session>;
    await online(bob!);
    await online(eve!);
    await as(eve!, 'PUT', `/v1/network/blocks/${bob!.user.userId}`);
    expect(names(await live(eve!))).toEqual([]);
    expect(names(await live(bob!))).toEqual([]);
    await as(eve!, 'DELETE', `/v1/network/blocks/${bob!.user.userId}`);
    expect(names(await live(eve!))).toEqual(['Demo bob']);
    await as(bob!, 'PATCH', '/v1/network/me', { privacy: { discoverableInSearch: false } });
    expect(names(await live(eve!))).toEqual([]);
    expect(names(await live(ann!))).toContain('Demo bob');
    expect((await live(bob!)).me.visibility).toBe('connections');
    await as(bob!, 'PATCH', '/v1/network/me', { privacy: { discoverableInSearch: true } });
  });

  it('teens are neither in it nor on it', async () => {
    const { ann, teen } = all as Record<string, Session>;
    const s = await connect(h, teen!.accessToken).catch(() => null);
    if (s) open.push(s);
    expect((await as(teen!, 'GET', '/v1/network/live-now')).status).toBe(403);
    expect((await live(ann!)).items).toEqual([]);
  });

  it('never says which panel somebody comes from', async () => {
    const { ann, cat } = all as Record<string, Session>;
    await online(cat!);
    expect(JSON.stringify(await live(ann!))).not.toMatch(/t2o|panel|personId/i);
  });
});

describe('search, filters and pages', () => {
  it('finds by name and country, and says what there is to choose', async () => {
    const { ann, bob, cat, dan } = all as Record<string, Session>;
    for (const s of [bob!, cat!, dan!]) await online(s);
    expect(names(await live(ann!, '?q=ca'))).toEqual(['Demo cat']);
    expect(names(await live(ann!, '?q=nobodylikethis'))).toEqual([]);
    expect(names(await live(ann!, '?q=%3F%3F'))).toEqual([]);
    expect(names(await live(ann!, '?country=DE'))).toEqual(['Demo cat']);
    const p = await live(ann!);
    expect(p.options!.countries).toEqual([
      { value: 'in', label: 'India', count: 2 },
      { value: 'de', label: 'Germany', count: 1 },
    ]);
    // Something somebody typed about themselves (their health, say) is no filter.
    expect(names(await live(ann!, '?interest=diabetes'))).toEqual([]);
    const seen: string[] = [];
    let cursor = '';
    do {
      const x = await live(ann!, `?limit=1${cursor && `&cursor=${cursor}`}`);
      seen.push(...names(x));
      cursor = x.next ?? '';
    } while (cursor);
    expect(seen.sort()).toEqual(['Demo bob', 'Demo cat', 'Demo dan']);
    expect((await as(ann!, 'GET', '/v1/network/live-now?cursor=abc')).status).toBe(400);
  });

  it('Community Pulse holds totals only', async () => {
    const { ann, bob } = all as Record<string, Session>;
    await online(bob!);
    const p = (await as<LiveNowPulse>(ann!, 'GET', '/v1/network/live-now/pulse')).body;
    expect(p).toMatchObject({ playing: 0, jobsToday: 0, communities: null, topics: [] });
    expect(p.newMembers).toBeGreaterThanOrEqual(5);
  });
});

describe('what MADP and the Console decide', () => {
  it('the switch, the usual visibility and how long an idle app counts', async () => {
    const { ann, eve, dan } = all as Record<string, Session>;
    await online(dan!);
    const sections = async () =>
      (await as<MyConnect>(ann!, 'GET', '/v1/panel-network/me')).body.sections;
    expect(await sections()).toContain('live-now');
    await admin('PATCH', 'settings', { sectionsOff: ['live-now'] });
    expect(await sections()).not.toContain('live-now');
    expect((await as(ann!, 'GET', '/v1/network/live-now')).status).toBe(403);
    const s = await admin<PanelNetworkSettings>('PATCH', 'settings', {
      sectionsOff: [],
      liveVisibility: 'connections',
    });
    expect(s.body.liveVisibility).toBe('connections');
    // Dan chose nothing: now only his connections find him.
    expect(names(await live(eve!))).toEqual([]);
    await admin('PATCH', 'settings', { liveVisibility: 'everyone', liveAwayMinutes: 5 });
    expect(names(await live(eve!))).toEqual(['Demo dan']);
    const t = await h.app.get(NetworkTenant).id();
    const redis = h.app.get<{
      hkeys(k: string): Promise<string[]>;
      hset(k: string, f: string, v: string): Promise<number>;
      set(k: string, v: string): Promise<string>;
    }>(REDIS);
    const k = `presence:${t}:${dan!.user.userId}`;
    const since = Date.now() - 6 * 60_000;
    for (const f of await redis.hkeys(k)) await redis.hset(k, f, `idle:${since}`);
    await redis.set(`presence:seen:${t}:${dan!.user.userId}`, String(since));
    expect(names(await live(eve!))).toEqual([]);
    await admin('PATCH', 'settings', { liveAwayMinutes: 30 });
    expect((await live(eve!)).items[0]!.live.status).toBe('away');
    expect((await admin('PATCH', 'settings', { liveAwayMinutes: 1 })).status).toBe(400);
  });

  it('switched off in the Console: closed, and nobody is on it', async () => {
    const { ann } = all as Record<string, Session>;
    const c = await MongoClient.connect(h.mongoUrl);
    const put = async (on: boolean) => {
      await c
        .db(h.dbName)
        .collection<{ _id: string }>('platform_settings')
        .updateOne(
          { _id: 'network' },
          {
            $set: {
              updatedAt: new Date(),
              updatedBy: null,
              settings: {
                ...DEFAULT_NETWORK_SETTINGS,
                parts: { ...DEFAULT_NETWORK_SETTINGS.parts, liveNow: { on, notFor: [] } },
              },
            },
          },
          { upsert: true },
        );
      (h.app.get(NetworkSettingsService) as unknown as { cache: null }).cache = null;
    };
    await put(false);
    expect((await as(ann!, 'GET', '/v1/network/live-now')).status).toBe(403);
    await put(true);
    expect((await as(ann!, 'GET', '/v1/network/live-now')).status).toBe(200);
    await c.close();
  });
});

describe('many people at once', () => {
  it('5,000 online: exact number, a page at a time, in good time', async () => {
    const { ann } = all as Record<string, Session>;
    const c = await MongoClient.connect(h.mongoUrl);
    const db = c.db(h.dbName);
    const t = await h.app.get(NetworkTenant).id();
    const u = (await db.collection('users').findOne({ _id: all.cat!.user.userId as never }))!;
    const p = (await db.collection('network_profiles').findOne({ userId: all.cat!.user.userId }))!;
    const N = 5000;
    const ids = Array.from({ length: N }, (_, i) =>
      (0xabc000000 + i).toString(16).padStart(24, 'f'),
    );
    const drop = ['_id', 'email', 'username', 'usernameLower', 'emailLower'];
    const clone = (d: object, over: object) =>
      ({
        ...Object.fromEntries(Object.entries(d).filter(([k]) => !drop.includes(k))),
        ...over,
      }) as never;
    await db
      .collection('users')
      .insertMany(ids.map((id, i) => clone(u, { _id: id, email: `demo-${i}@example.invalid` })));
    await db
      .collection('network_profiles')
      .insertMany(
        ids.map((id, i) =>
          clone(p, { _id: `e${id.slice(1)}`, userId: id, handle: `demo.many.${i}`, email: null }),
        ),
      );
    const redis = h.app.get<{
      pipeline(): {
        zadd(k: string, s: number, m: string): unknown;
        zrem(k: string, m: string): unknown;
        hset(k: string, f: string, v: string): unknown;
        del(k: string): unknown;
        exec(): Promise<unknown>;
      };
    }>(REDIS);
    const m = redis.pipeline();
    for (const id of ids) {
      m.zadd(`presence-online:${t}`, Date.now(), id);
      m.hset(`presence:${t}:${id}`, 'demo', 'active');
    }
    await m.exec();
    const from = Date.now();
    const page = await live(ann!);
    const ms = Date.now() - from;
    expect(page.counts.online).toBe(N);
    expect(page.items).toHaveLength(24);
    expect(page.next).not.toBeNull();
    console.log(`5,000 online, nothing cached: ${ms} ms`);
    expect(ms).toBeLessThan(5000);
    const off = redis.pipeline();
    for (const id of ids) {
      off.zrem(`presence-online:${t}`, id);
      off.del(`presence:${t}:${id}`);
    }
    await off.exec();
    await c.close();
  }, 60_000);
});
