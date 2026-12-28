import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type ConnectedSocialAccount,
  type HubBrand,
  type HubChannelPage,
  type HubHome,
  type HubListPage,
  type HubPost,
  type Notification,
  type Session,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialHistoryItem,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { webhookAdapter } from '../src/social-publishing/adapters.js';
import { SocialPublishingService } from '../src/social-publishing/social-publishing.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session; // manages the hub
let ravi: Session; // may publish
let mia: Session; // follows the channel, may not publish
let other: Session; // another company
let svc: SocialPublishingService;
let hook: Server;
let hookUrl = '';
let hookDown = false;
let hits = 0;
let channelId: string;
let x: ConnectedSocialAccount;
let wh: ConnectedSocialAccount;
let followers: number | 'refused' | 'busy' = 1234;

const S = '/v1/hub/social';
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const text = (extra: Record<string, unknown> = {}) => ({
  clientId: uuidv7(),
  format: 'text',
  caption: 'We are hiring',
  targets: [{ accountId: wh.id }],
  ...extra,
});
const compose = (s: Session, extra: Record<string, unknown> = {}) =>
  call<SocialPostView>(s, 'POST', `${S}/posts`, text(extra));
const ok = async (s: Session, extra: Record<string, unknown> = {}) => {
  const r = await compose(s, extra);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const review = (s: Session, p: SocialPostView, decision: string, note = '') =>
  call<SocialPostView>(s, 'POST', `${S}/posts/${p.id}/review`, {
    decision,
    note,
    seen: p.updatedAt,
  });
const bell = async (s: Session, kind: string, postId: string) => {
  for (let i = 0; i < 40; i++) {
    const r = await call<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50');
    const found = r.body.items.filter((n) => n.kind === kind && n.hubPostId === postId);
    if (found.length) return found;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
};

const fakeX: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1')) return fetch(input, init);
  const json = (status: number, v: unknown) =>
    new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/2/oauth2/token'))
    return json(200, {
      access_token: 'company-access',
      refresh_token: 'company-refresh',
      expires_in: 7200,
      scope: 'tweet.write users.read',
    });
  if (url.includes('user.fields=public_metrics')) {
    if (followers === 'refused') return json(403, { title: 'Forbidden' });
    if (followers === 'busy') return json(503, {});
    return json(200, { data: { id: '7', public_metrics: { followers_count: followers } } });
  }
  if (url.includes('/2/users/me'))
    return json(200, { data: { id: '7', name: 'Acme', username: 'acme' } });
  if (url.endsWith('/2/oauth2/revoke')) return json(200, { revoked: true });
  return json(404, {});
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  other = (await registerTenant(h)).session;
  svc = h.app.get(SocialPublishingService);
  svc.fetch = fakeX;
  webhookAdapter.allowHttp = true;
  hook = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      hits++;
      res.statusCode = hookDown ? 400 : 200;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: `p${hits}`, url: `https://example.com/p/${hits}` }));
    });
  });
  await new Promise<void>((r) => hook.listen(0, '127.0.0.1', () => r()));
  hookUrl = `http://127.0.0.1:${(hook.address() as { port: number }).port}/in`;
  const c = await call<HubChannelPage>(owner, 'POST', '/v1/hub/channels', {
    clientId: uuidv7(),
    type: 'company',
    visibility: 'open',
    name: 'Company News',
    rules: { post: 'everyone', comment: 'everyone' },
  });
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  channelId = c.body.channelId;
  await call(owner, 'PUT', '/v1/admin/integrations/social.x', {
    enabled: true,
    values: { clientId: 'client-abc', clientSecret: 'secret-xyz' },
  });
});
afterAll(async () => {
  hook?.close();
  await h.close();
});

describe('who may use the company accounts', () => {
  it('nobody but hub managers at first, and only they choose who publishes', async () => {
    for (const s of [ravi, mia]) {
      expect((await call(s, 'GET', S)).status).toBe(403);
      expect((await call(s, 'GET', `${S}/posts`)).status).toBe(403);
      expect(
        (await call(s, 'PUT', `${S}/settings`, { publisherIds: [s.user.userId] })).status,
      ).toBe(403);
    }
    const menu = async (s: Session) =>
      (await call<HubHome>(s, 'GET', '/v1/hub')).body.menu.map((m) => m.id);
    expect(await menu(owner)).toContain('social');
    expect(await menu(ravi)).not.toContain('social');
    expect(await menu(ravi)).toContain('brand');
    const set = await call(owner, 'PUT', `${S}/settings`, {
      publisherIds: [ravi.user.userId],
      approval: true,
    });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(await menu(ravi)).toContain('social');
    // Someone from another company can't be put on the list.
    expect(
      (await call(owner, 'PUT', `${S}/settings`, { publisherIds: [other.user.userId] })).status,
    ).toBe(400);
  });

  it('managers connect accounts with the platform’s own sign-in, for the company', async () => {
    expect((await call(ravi, 'POST', `${S}/connect`, { platform: 'x' })).status).toBe(403);
    const start = await call<{ authorizeUrl: string }>(owner, 'POST', `${S}/connect`, {
      platform: 'x',
    });
    expect(start.status).toBe(200);
    const state = new URL(start.body.authorizeUrl).searchParams.get('state')!;
    await fetch(`${h.url}/v1/social-publishing/oauth/callback?state=${state}&code=ok`, {
      redirect: 'manual',
    });
    const r = await call<{ accounts: ConnectedSocialAccount[] }>(
      owner,
      'POST',
      `${S}/connect-direct`,
      { platform: 'webhook', target: hookUrl },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    wh = r.body.accounts[0]!;
    const seen = (await call<SocialOverview>(ravi, 'GET', S)).body;
    expect(seen.accounts.map((a) => a.platform).sort()).toEqual(['webhook', 'x']);
    x = seen.accounts.find((a) => a.platform === 'x')!;
    expect(x.company!.owner).toBe(owner.user.displayName);
    expect(seen.company).toMatchObject({ manager: false, approval: true, settings: null });
    expect(JSON.stringify(seen)).not.toContain('company-access');
    const row = await h.app
      .get(TenantDb)
      .for(owner.tenant.tenantId)
      .social_accounts.findOne({ _id: x.id });
    expect(row!.tokens).not.toContain('company-access');
  });

  it('company accounts and personal ones never mix, not even by address', async () => {
    const own = '/v1/social-publishing';
    for (const s of [owner, ravi])
      expect((await call<SocialOverview>(s, 'GET', own)).body.accounts).toEqual([]);
    expect((await call(owner, 'DELETE', `${own}/accounts/${x.id}`)).status).toBe(404);
    expect((await call(owner, 'POST', `${own}/posts`, text())).status).toBe(404);
    const mine = await call<{ accounts: ConnectedSocialAccount[] }>(
      ravi,
      'POST',
      `${own}/connect-direct`,
      { platform: 'webhook', target: hookUrl },
    );
    const id = mine.body.accounts[0]!.id;
    expect((await compose(ravi, { targets: [{ accountId: id }] })).status).toBe(404);
    expect((await call(owner, 'DELETE', `${S}/accounts/${id}`)).status).toBe(404);
    // A publisher uses accounts but can't take them away; another company sees nothing.
    expect((await call(ravi, 'DELETE', `${S}/accounts/${x.id}`)).status).toBe(403);
    expect((await call(ravi, 'PATCH', `${S}/accounts/${x.id}`, { name: 'Mine' })).status).toBe(403);
    expect((await call(other, 'DELETE', `${S}/accounts/${x.id}`)).status).toBe(404);
  });
});

describe('followers', () => {
  const now = async () =>
    (await call<SocialOverview>(owner, 'GET', S)).body.accounts.find((a) => a.id === x.id)!
      .company!;

  it('come from the platform, and stay empty when it doesn’t say', async () => {
    expect((await now()).followers).toBeNull();
    expect((await call(ravi, 'POST', `${S}/accounts/${x.id}/sync`)).status).toBe(200);
    expect(await now()).toMatchObject({ followers: 1234, syncedAt: expect.any(String) });
    followers = 'busy';
    await call(owner, 'POST', `${S}/accounts/${x.id}/sync`);
    expect((await now()).followers).toBe(1234);
    followers = 'refused';
    await call(owner, 'POST', `${S}/accounts/${x.id}/sync`);
    expect((await now()).followers).toBeNull();
    followers = 1240;
    await svc.syncDue(new Date(Date.now() + 1000));
    expect((await now()).followers).toBe(1240);
    const stats = await h.app
      .get(TenantDb)
      .for(owner.tenant.tenantId)
      .social_stats.find({ accountId: x.id })
      .toArray();
    expect(stats.map((s) => s.followers)).toEqual([1240]);
  });
});

describe('approval', () => {
  it('a publisher’s post waits, goes back with a note, and goes out once approved', async () => {
    const before = hits;
    const p = await ok(ravi, { hubChannelId: channelId });
    expect(p.status).toBe('review');
    expect(p.company).toMatchObject({ review: { state: 'waiting' }, can: { review: false } });
    await svc.runDue();
    expect(hits).toBe(before);
    expect(await bell(owner, 'hub_social_review', p.id)).toHaveLength(1);
    expect((await call<HubHome>(owner, 'GET', '/v1/hub')).body.toApprove).toBe(1);

    expect((await review(ravi, p, 'approve')).status).toBe(403);
    expect((await review(mia, p, 'approve')).status).toBe(403);
    expect((await review(owner, p, 'changes')).status).toBe(400); // says why
    const back = await review(owner, p, 'changes', 'Add the link');
    expect(back.body).toMatchObject({ status: 'draft', company: { review: { state: 'changes' } } });
    expect(await bell(ravi, 'hub_social_update', p.id)).toHaveLength(1);
    // It is Ravi's draft again.
    expect((await call(owner, 'GET', `${S}/posts/${p.id}`)).status).toBe(404);

    const again = await call<SocialPostView>(ravi, 'PUT', `${S}/posts/${p.id}`, {
      ...text({ caption: 'We are hiring, see acme.test/jobs', hubChannelId: channelId }),
    });
    expect(again.body.status).toBe('review');
    // Nobody approves words they haven't read.
    expect((await review(owner, p, 'approve')).status).toBe(409);
    const yes = await review(owner, again.body, 'approve');
    expect(yes.status, JSON.stringify(yes.body)).toBe(200);
    expect((await review(owner, again.body, 'approve')).status).toBe(409);
    await svc.runDue();
    expect(hits).toBe(before + 1);
    const done = (await call<SocialPostView>(ravi, 'GET', `${S}/posts/${p.id}`)).body;
    expect(done.status).toBe('published');

    // Followers of the channel see it in SampConnect, with where else it is.
    const feed = (
      await call<HubListPage<HubPost>>(
        mia,
        'GET',
        `/v1/hub/feed?view=latest&channelId=${channelId}`,
      )
    ).body.items;
    const shown = feed.find((f) => f.postId === done.company!.hubPostId)!;
    expect(shown.text).toContain('acme.test/jobs');
    expect(shown.author.userId).toBe(ravi.user.userId);
    expect(shown.social).toEqual([
      { platform: 'webhook', account: wh.name, url: expect.stringContaining('https://') },
    ]);
    expect(feed.filter((f) => f.social)).toHaveLength(1);
  });

  it('a changed approved post waits again, and managers publish at once', async () => {
    const at = new Date(Date.now() + 86400_000).toISOString();
    const p = await ok(ravi, { scheduledAt: at });
    const yes = (await review(owner, p, 'approve')).body;
    expect(yes.status).toBe('scheduled');
    const edited = await call<SocialPostView>(
      ravi,
      'PUT',
      `${S}/posts/${p.id}`,
      text({ caption: 'Other words', scheduledAt: at }),
    );
    expect(edited.body.status).toBe('review');
    // Mia isn't a publisher, and another company never gets in.
    for (const s of [mia, other])
      for (const [m, path] of [
        ['GET', ''],
        ['POST', '/cancel'],
        ['DELETE', ''],
      ] as const)
        expect([403, 404]).toContain((await call(s, m, `${S}/posts/${p.id}${path}`)).status);
    expect((await ok(owner, { caption: 'From the top' })).status).not.toBe('review');
    await svc.runDue();
    // A manager's post is not a publisher's to change.
    const mine = await ok(owner, { scheduledAt: at });
    expect((await call(ravi, 'DELETE', `${S}/posts/${mine.id}`)).status).toBe(403);

    const range = `from=${new Date().toISOString()}&to=${new Date(Date.now() + 7 * 86400_000).toISOString()}`;
    const cal = (await call<SocialCalendar>(ravi, 'GET', `${S}/calendar?${range}`)).body.items;
    expect(cal.map((c) => c.id).sort()).toEqual([p.id, mine.id].sort());
    expect(cal.find((c) => c.id === mine.id)!.company!.author.name).toBe(owner.user.displayName);
    expect((await call(mia, 'GET', `${S}/calendar?${range}`)).status).toBe(403);
    expect(
      (await call<SocialPostPage>(owner, 'GET', `${S}/posts?tab=review`)).body.items,
    ).toHaveLength(1);
    const a = (await call<SocialAnalytics>(ravi, 'GET', `${S}/analytics?days=7`)).body;
    expect(a.totals.published).toBe(2);
    expect(
      (await call<SocialAnalytics>(ravi, 'GET', '/v1/social-publishing/analytics')).body.totals
        .published,
    ).toBe(0);
  });

  it('a failed post says so and shows in no channel; a channel you can’t post in is refused', async () => {
    hookDown = true;
    const p = await ok(owner, { hubChannelId: channelId, caption: 'Broken' });
    await svc.runDue();
    hookDown = false;
    const v = (await call<SocialPostView>(owner, 'GET', `${S}/posts/${p.id}`)).body;
    expect(v.status).toBe('failed');
    expect(v.company!.hubPostId).toBeNull();
    const secret = await call<HubChannelPage>(owner, 'POST', '/v1/hub/channels', {
      clientId: uuidv7(),
      type: 'private',
      visibility: 'invite',
      name: 'Board',
    });
    expect((await compose(ravi, { hubChannelId: secret.body.channelId })).status).toBe(404);
  });
});

describe('the company page', () => {
  it('managers write it, everyone reads it, with real accounts and typed handles', async () => {
    expect((await call(ravi, 'PUT', '/v1/hub/brand', { tagline: 'Mine' })).status).toBe(403);
    expect(
      (
        await call(owner, 'PUT', '/v1/hub/brand', {
          handles: [{ platform: 'discord', handle: 'acme' }],
        })
      ).status,
    ).toBe(400);
    const r = await call<HubBrand>(owner, 'PUT', '/v1/hub/brand', {
      tagline: 'Research that helps',
      website: 'https://acme.test',
      channelId,
      handles: [
        { platform: 'instagram', handle: '@acme.co' },
        { platform: 'x', handle: 'ACME' },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const page = (await call<HubBrand>(mia, 'GET', '/v1/hub/brand')).body;
    expect(page).toMatchObject({
      tagline: 'Research that helps',
      channel: { channelId, following: true },
      can: { edit: false },
      handles: [],
    });
    // @acme on X is connected, so it is there once, with the platform's own number.
    expect(page.links).toEqual([
      expect.objectContaining({ platform: 'x', connected: true, followers: 1240 }),
      expect.objectContaining({
        platform: 'instagram',
        connected: false,
        followers: null,
        url: 'https://www.instagram.com/acme.co',
      }),
    ]);
    expect((await call<HubBrand>(other, 'GET', '/v1/hub/brand')).body.links).toEqual([]);
    // The settings survive a page change and the other way round.
    expect(
      (await call<SocialOverview>(owner, 'GET', S)).body.company!.settings!.publisherIds,
    ).toEqual([ravi.user.userId]);
  });

  it('keeps the history of connections', async () => {
    expect((await call(owner, 'DELETE', `${S}/accounts/${x.id}`)).status).toBe(200);
    const items = (await call<{ items: SocialHistoryItem[] }>(owner, 'GET', `${S}/history`)).body
      .items;
    expect(items.map((i) => [i.platform, i.action.split('.')[1]])).toEqual([
      ['x', 'disconnected'],
      ['webhook', 'connected'],
      ['x', 'connected'],
    ]);
    expect((await call(ravi, 'GET', `${S}/history`)).status).toBe(403);
  });
});
