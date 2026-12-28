import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AdminConnectCommunity,
  AdminConnectPost,
  ConnectCommunity,
  ConnectPeoplePage,
  ConnectPost,
  ConnectPostPage,
  ConnectVibe,
  ConnectionRequest,
  MyEntitlements,
  PanelAnalytics,
  PanelAuditEntry,
  PanelLaunchTicket,
  PanelPersonInput,
  PanelReportQueue,
  ProvisionResult,
  Session,
} from '@sampledge/contracts';
import { api, device, startHarness, type Harness } from './harness.js';

/**
 * What MADP publishes in Connect and what members do with it, the Network directory, and MADP's
 * reports, log and numbers (docs/panel-network.md).
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let key = '';
let ana: Session, bo: Session, cy: Session, tim: Session;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const person = (id: string, over: Partial<PanelPersonInput> = {}): PanelPersonInput => ({
  personId: `demo-${id}`,
  displayName: `Demo ${id}`,
  audience: 'adult',
  accounts: [{ panel: 't2o', externalUserId: `demo-${id}` }],
  noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
  ...over,
});
const provision = async (...people: PanelPersonInput[]) => {
  const r = await admin<ProvisionResult>('POST', 'people', { people });
  expect(r.body.outcomes?.filter((o) => o.error)).toEqual([]);
};
const open = async (externalUserId: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId },
  });
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  expect(s.status, JSON.stringify([t.body, s.body])).toBe(200);
  return s.body;
};
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, `/v1/${path}`, { token: s.accessToken, body });
const befriend = async (a: Session, b: Session) => {
  const r = await as<ConnectionRequest>(a, 'POST', 'network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  const y = await as(b, 'POST', `network/requests/${r.body.requestId}/respond`, {
    accept: true,
    circle: 'friends',
    clientActionId: randomUUID(),
  });
  expect(y.status, JSON.stringify(y.body)).toBe(200);
};
const publish = async (over: object = {}) => {
  const r = await admin<AdminConnectPost>('POST', 'posts', {
    place: 'publish',
    title: 'Demo news',
    status: 'published',
    ...over,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const feed = async (s: Session, path = 'connect/publish') =>
  (await as<ConnectPostPage>(s, 'GET', path)).body;

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', { name: 'T2O', origins: [], enabled: true, listing: 'notice' });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  await provision(
    person('ana', { displayName: 'Ana Núñez', groups: ['g1'] }),
    person('bo', { displayName: 'Bo Demo' }),
    person('cy', { displayName: 'Cy Demo' }),
    person('tim', { audience: 'teen', guardianConsentAt: new Date().toISOString() }),
  );
  [ana, bo, cy, tim] = [
    await open('demo-ana'),
    await open('demo-bo'),
    await open('demo-cy'),
    await open('demo-tim'),
  ];
}, 60_000);
afterAll(() => h?.close());

describe('Publish', () => {
  it('is written by MADP only and shows to whom it was meant for', async () => {
    for (const path of ['posts', 'communities', 'media'])
      expect(
        (await as(ana, 'POST', `panel-network/admin/${path}`, { place: 'publish', title: 'x' }))
          .status,
      ).toBe(401);
    expect((await as(ana, 'POST', 'connect/publish', { title: 'x' })).status).toBe(404);
    expect((await as(ana, 'POST', 'network/posts', { text: 'x' })).status).toBe(404);

    await publish({ title: 'All adults' });
    await publish({ title: 'Group one', audience: { groups: ['g1'] } });
    await publish({ title: 'Teens', audience: { adults: false, teens: true } });
    await publish({ title: 'Draft', status: 'draft' });
    const later = await publish({
      title: 'Tomorrow',
      publishAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(later.status).toBe('scheduled');
    const titles = async (s: Session) => (await feed(s)).items.map((p) => p.title);
    expect(await titles(ana)).toEqual(['Group one', 'All adults']);
    expect(await titles(bo)).toEqual(['All adults']);
    expect(await titles(tim)).toEqual(['Teens']);
    // What somebody can't see does not exist for them either.
    const put = await as(ana, 'PUT', `connect/posts/${later.postId}/reaction`, { emoji: '👍' });
    expect(put.status).toBe(404);

    await admin('PATCH', `posts/${later.postId}`, { publishAt: null });
    await admin('PATCH', `posts/${later.postId}`, { pinned: true });
    expect((await titles(bo))[0]).toBe('Tomorrow');
    await admin('PATCH', `posts/${later.postId}`, { status: 'removed' });
    expect(await titles(bo)).toEqual(['All adults']);
  });
  it('counts one reaction, one vote and one save per person', async () => {
    const p = await publish({ title: 'Vote', options: ['Yes', 'No'] });
    const at = `connect/posts/${p.postId}`;
    await Promise.all([1, 2, 3].map(() => as(ana, 'PUT', `${at}/reaction`, { emoji: '👍' })));
    await as(bo, 'PUT', `${at}/reaction`, { emoji: '👍' });
    const changed = await as<ConnectPost>(ana, 'PUT', `${at}/reaction`, { emoji: '🎉' });
    expect(changed.body).toMatchObject({ myReaction: '🎉', reactions: { '👍': 1, '🎉': 1 } });
    expect((await as(ana, 'PUT', `${at}/reaction`, { emoji: 'buy now' })).status).toBe(400);
    const off = await as<ConnectPost>(ana, 'DELETE', `${at}/reaction`);
    expect(off.body).toMatchObject({ myReaction: null, reactions: { '🎉': 0 } });

    expect((await feed(bo)).items[0]!.options[0]!.votes).toBeNull();
    await as(ana, 'PUT', `${at}/vote`, { option: 0 });
    const v = await as<ConnectPost>(ana, 'PUT', `${at}/vote`, { option: 1 });
    expect(v.body.options.map((o) => o.votes)).toEqual([0, 1]);
    expect((await as(ana, 'PUT', `${at}/vote`, { option: 5 })).status).toBe(400);
    expect((await admin('PATCH', `posts/${p.postId}`, { options: ['A', 'B'] })).status).toBe(409);

    await as(ana, 'PUT', `${at}/save`);
    expect((await feed(ana, 'connect/publish?saved=1')).items.map((x) => x.title)).toEqual([
      'Vote',
    ]);
    expect((await feed(bo, 'connect/publish?saved=1')).items).toEqual([]);
  });
  it('goes on page by page without missing or repeating one', async () => {
    for (let i = 0; i < 5; i++) await publish({ title: `Page ${i}`, pinned: i === 2 });
    const all = (await feed(bo, 'connect/publish?limit=30')).items.map((p) => p.postId);
    const seen: string[] = [];
    let next: string | null = '';
    while (next !== null) {
      const page: ConnectPostPage = await feed(
        bo,
        `connect/publish?limit=2${next ? `&cursor=${next}` : ''}`,
      );
      seen.push(...page.items.map((p) => p.postId));
      next = page.next;
    }
    expect(seen).toEqual(all);
    expect((await as(bo, 'GET', 'connect/publish?cursor=x')).status).toBe(400);
  });
  it('takes pictures by what they are, up to 1 MB', async () => {
    const send = (bytes: Buffer, type = 'image/png') =>
      fetch(`${h.url}/v1/panel-network/admin/media`, {
        method: 'POST',
        headers: { authorization: `Bearer ${MADP}`, 'content-type': type },
        body: new Uint8Array(bytes),
      }).catch(() => new Response(null, { status: 413 }));
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    expect((await send(Buffer.from('<script>alert(1)</script>'))).status).toBeOneOf([400, 422]);
    expect((await send(Buffer.concat([png, Buffer.alloc(1024 * 1024)]))).status).toBe(413);
    const ok = await send(png);
    expect(ok.status).toBe(201);
    const m = (await ok.json()) as { mediaId: string; url: string };
    await publish({ title: 'Picture', mediaIds: [m.mediaId] });
    const [p] = (await feed(bo)).items.filter((x) => x.title === 'Picture');
    const shown = await fetch(`${h.url}${p!.media[0]!.url}`);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await shown.arrayBuffer()).equals(png)).toBe(true);
    expect((await fetch(`${h.url}/v1/connect/media/nope`)).status).toBe(404);
  });
});

describe('Communities', () => {
  it('are made by MADP; members join, read and leave', async () => {
    const c = (await admin<AdminConnectCommunity>('POST', 'communities', { name: 'Demo readers' }))
      .body;
    const closed = await admin<AdminConnectCommunity>('POST', 'communities', {
      name: 'Group one',
      groups: ['g1'],
    });
    await publish({ place: 'community', communityId: c.communityId, title: 'Welcome' });
    const list = async (s: Session) =>
      (await as<{ items: ConnectCommunity[] }>(s, 'GET', 'connect/communities')).body.items;
    expect((await list(ana)).map((x) => x.name)).toEqual(['Demo readers', 'Group one']);
    expect((await list(bo)).map((x) => x.name)).toEqual(['Demo readers']);
    const at = `connect/communities/${c.communityId}`;
    expect((await as(bo, 'GET', `${at}/posts`)).status).toBe(403);
    await Promise.all([as(bo, 'POST', `${at}/join`), as(bo, 'POST', `${at}/join`)]);
    expect((await feed(bo, `${at}/posts`)).items.map((p) => p.title)).toEqual(['Welcome']);
    expect((await list(bo))[0]).toMatchObject({ members: 1, joined: true });
    const other = `connect/communities/${closed.body.communityId}/join`;
    expect((await as(bo, 'POST', other)).status).toBe(404);
    expect((await as(bo, 'POST', `${at}/posts`, { title: 'mine' })).status).toBe(404);
    expect((await as(tim, 'GET', 'connect/communities')).status).toBe(403);
    await as(bo, 'POST', `${at}/leave`);
    expect((await list(bo))[0]).toMatchObject({ members: 0, joined: false });
    // Never mixed into Publish.
    expect((await feed(bo)).items.some((p) => p.title === 'Welcome')).toBe(false);
  });
});

describe('Vibe', () => {
  it('shares a mood from a fixed list with connections only', async () => {
    await befriend(ana, bo);
    expect((await as(ana, 'PUT', 'connect/vibe/mood', { mood: 'call me' })).status).toBe(400);
    await as(ana, 'PUT', 'connect/vibe/mood', { mood: 'happy' });
    const seen = async (s: Session) =>
      (await as<ConnectVibe>(s, 'GET', 'connect/vibe')).body.people.map((p) => p.mood);
    expect(await seen(bo)).toEqual(['happy']);
    expect(await seen(cy)).toEqual([]);
    const cheer = (s: Session) =>
      as<ConnectVibe>(s, 'PUT', `connect/vibe/people/${ana.user.userId}/cheer`, { emoji: '🎉' });
    expect((await cheer(cy)).status).toBe(403);
    expect((await cheer(bo)).body.people[0]!.myCheer).toBe('🎉');
    expect((await as<ConnectVibe>(ana, 'GET', 'connect/vibe')).body.mine!.cheers).toBe(1);
    await as(ana, 'PUT', 'connect/vibe/mood', { mood: 'calm', seenBy: 'me' });
    expect(await seen(bo)).toEqual([]);
    expect((await as(tim, 'GET', 'connect/vibe')).status).toBe(403);
  });
});

describe('the Network directory', () => {
  const people = async (s: Session, q = '') =>
    (await as<ConnectPeoplePage>(s, 'GET', `connect/people?${q}`)).body;
  it('shows everyone page by page, by name or newest', async () => {
    await provision(
      ...Array.from({ length: 30 }, (_, i) =>
        person(`d${i}`, { displayName: `Person ${String(i).padStart(2, '0')}` }),
      ),
    );
    for (const sort of ['name', 'newest']) {
      const seen: string[] = [];
      let next: string | null = '';
      while (next !== null) {
        const p: ConnectPeoplePage = await people(
          cy,
          `sort=${sort}&limit=7${next ? `&cursor=${next}` : ''}`,
        );
        if (!next) expect(p.total).toBe(32);
        seen.push(...p.items.map((x) => x.person.displayName));
        next = p.next;
      }
      expect(new Set(seen).size).toBe(32);
      expect(seen).not.toContain('Demo tim');
      if (sort === 'name') expect(seen).toEqual([...seen].sort());
    }
    expect((await as(cy, 'GET', 'connect/people?cursor=bm9wZQ')).status).toBe(400);
    expect((await as(tim, 'GET', 'connect/people')).status).toBe(403);
  });
  it('finds by name, Connect ID and shown details, and nothing that is hidden', async () => {
    const names = async (q: string) => (await people(cy, q)).items.map((x) => x.person.displayName);
    expect(await names('q=nunez')).toEqual(['Ana Núñez']);
    expect(await names('q=an%20nu')).toEqual(['Ana Núñez']);
    expect(await names('q=.*')).toHaveLength(24);
    const patch = (body: object) => as(ana, 'PATCH', 'me/profile/full', body);
    const r = await patch({ skills: ['Watercolour'] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await names('q=water')).toEqual(['Ana Núñez']);
    expect(await names('interest=water')).toEqual(['Ana Núñez']);
    expect(await names('title=water')).toEqual([]);
    expect((await patch({ privacy: { skills: 'connections' } })).status).toBe(200);
    expect(await names('q=water')).toEqual([]);
    expect((await people(cy, 'q=nunez')).items[0]!.card.skills).toEqual([]);
    // Neither side of a block finds the other.
    await as(ana, 'PUT', `network/blocks/${cy.user.userId}`);
    expect(await names('q=nunez')).toEqual([]);
    expect((await people(ana, 'q=cy')).items).toEqual([]);
    await as(ana, 'DELETE', `network/blocks/${cy.user.userId}`);
    // Nothing about where somebody comes from.
    expect(JSON.stringify(await people(cy))).not.toMatch(/t2o|"panel|demo-|invalid|g1"/i);
  });
});

describe('Live', () => {
  it('is started only by the people MADP names', async () => {
    expect((await as(bo, 'GET', 'network/live')).status).toBe(200);
    expect((await as(bo, 'POST', 'network/live', { title: 'Demo' })).status).toBe(403);
    const can = async (s: Session) => {
      const r = await as<MyEntitlements>(s, 'GET', 'me/entitlements');
      return r.body.features?.['live.broadcast']?.access ?? 'on';
    };
    expect(await can(bo)).toBe('off');
    await provision(person('host', { host: true }));
    const host = await open('demo-host');
    expect(await can(host)).toBe('on');
    const r = await as(host, 'POST', 'network/live', { title: 'Demo' });
    expect(JSON.stringify(r.body)).not.toContain('Only the team');
    expect(r.status).not.toBe(404);
    await provision(person('host', { host: false }));
    expect(await can(host)).toBe('off');
  });
});

describe('MADP', () => {
  it('reviews reports, suspends the person and sees who did what', async () => {
    const r = await as<{ reportId: string }>(bo, 'POST', 'network/reports', {
      targetType: 'user',
      targetId: cy.user.userId,
      reason: 'spam',
      details: 'Demo',
      clientActionId: randomUUID(),
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    const q = await admin<PanelReportQueue>('GET', 'reports');
    expect(q.body.reports[0]).toMatchObject({ subjectPersonId: 'demo-cy', status: 'open' });
    const act = (body: object) =>
      fetch(`${h.url}/v1/panel-network/admin/reports/${r.body.reportId}/action`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${MADP}`,
          'content-type': 'application/json',
          'x-madp-actor': 'demo-admin',
        },
        body: JSON.stringify(body),
      });
    expect((await act({ action: 'suspend_user', note: '' })).status).toBe(400);
    const done = await act({ action: 'suspend_user', note: 'Spam to members' });
    expect(done.status, await done.text()).toBe(200);
    expect((await as(cy, 'GET', 'connect/people')).status).toBe(401);
    expect((await admin<PanelReportQueue>('GET', 'reports')).body.counts.open).toBe(0);
    const log = (await admin<{ items: PanelAuditEntry[] }>('GET', 'audit')).body.items;
    expect(log.map((e) => e.action)).toContain('panel_network.suspend');
    expect(log.find((e) => e.action === 'panel_network.suspend')!.by).toContain('demo-admin');
    const n = (await admin<PanelAnalytics>('GET', 'analytics')).body;
    expect(n.days).toHaveLength(30);
    expect(n.days.at(-1)).toMatchObject({ connections: 1 });
    expect(n.days.at(-1)!.opened).toBeGreaterThan(1);
    expect(n.totals).toMatchObject({ connections: 1, openReports: 0 });
  });
});
