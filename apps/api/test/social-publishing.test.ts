import { createServer, type Server } from 'node:http';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type ConnectedSocialAccount,
  type NotificationPage,
  type Session,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
  type UploadTicket,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';
import { SocialPublishingService } from '../src/social-publishing/social-publishing.service.js';
import { webhookAdapter } from '../src/social-publishing/adapters.js';
import { TenantDb } from '../src/database/tenant-db.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let svc: SocialPublishingService;
let hook: Server;
let hookUrl = '';
const hookHits: { body: string; sig: string }[] = [];

/** What the fake X API saw, and how it should answer next. */
const xSeen: { url: string; method: string; body: string }[] = [];
let xMode: 'ok' | 'down' | 'forbidden' = 'ok';
const revoked: string[] = [];

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });

/** A fake platform layer: X answers here; localhost (the webhook) goes to the real network. */
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1')) return fetch(input, init);
  let body = '';
  if (typeof init?.body === 'string') body = init.body;
  else if (init?.body && typeof (init.body as ReadableStream).getReader === 'function') {
    const chunks: Uint8Array[] = [];
    const r = (init.body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      chunks.push(value);
    }
    body = Buffer.concat(chunks).toString('latin1');
  } else if (init?.body instanceof Uint8Array) body = Buffer.from(init.body).toString('latin1');
  xSeen.push({ url, method: init?.method ?? 'GET', body });
  const json = (status: number, v: unknown) =>
    new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/2/oauth2/token'))
    return json(200, {
      access_token: 'x-access-1',
      refresh_token: 'x-refresh-1',
      expires_in: 7200,
      scope: 'tweet.write users.read',
    });
  if (url.endsWith('/2/oauth2/revoke')) {
    revoked.push('x');
    return json(200, { revoked: true });
  }
  if (url.includes('/2/users/me'))
    return json(200, {
      data: {
        id: '42',
        name: 'Ravi Kumar',
        username: 'ravi_k',
        profile_image_url: 'https://pbs/r.jpg',
      },
    });
  if (url.endsWith('/2/media/upload/initialize')) return json(200, { data: { id: 'm-1' } });
  if (url.includes('/2/media/upload/m-1/append')) return new Response(null, { status: 204 });
  if (url.includes('/2/media/upload/m-1/finalize')) return json(200, { data: { id: 'm-1' } });
  if (url.includes('/2/media/upload?command=STATUS')) return json(200, { data: { id: 'm-1' } });
  if (url.endsWith('/2/tweets')) {
    if (xMode === 'down') return json(503, { title: 'Service Unavailable' });
    if (xMode === 'forbidden')
      return json(403, {
        detail: 'You are not permitted to create a Tweet with duplicate content.',
      });
    return json(201, { data: { id: '1800000000000000001', text: 'ok' } });
  }
  if (url.includes('/2/tweets/1800000000000000001'))
    return json(200, {
      data: {
        public_metrics: {
          impression_count: 900,
          like_count: 40,
          reply_count: 5,
          retweet_count: 3,
          quote_count: 1,
        },
      },
    });
  return json(404, { error: `fake: no route for ${url}` });
};

async function uploadPhoto(s: Session, width = 1080, height = 1350) {
  const bytes = Buffer.alloc(2048, 7);
  const t = await call<UploadTicket>(s, 'POST', '/v1/social-publishing/uploads', {
    fileName: 'launch.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: bytes.length,
    width,
    height,
  });
  expect(t.status).toBe(201);
  const put = await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  expect(put.status).toBe(200);
  const done = await call<Attachment>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
  expect(done.body.status).toBe('ready');
  return {
    attachmentId: done.body.attachmentId,
    mimeType: 'image/jpeg',
    sizeBytes: bytes.length,
    width,
    height,
    durationMs: null,
  };
}

const compose = (s: Session, body: Record<string, unknown>) =>
  call<SocialPostView>(s, 'POST', '/v1/social-publishing/posts', { clientId: uuidv7(), ...body });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  svc = h.app.get(SocialPublishingService);
  svc.fetch = fakeFetch;
  webhookAdapter.allowHttp = true;
  hook = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      hookHits.push({ body: b, sig: String(req.headers['x-sampconnect-signature'] ?? '') });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'zap-1', url: 'https://example.com/zap/1' }));
    });
  });
  await new Promise<void>((r) => hook.listen(0, '127.0.0.1', () => r()));
  hookUrl = `http://127.0.0.1:${(hook.address() as { port: number }).port}/hooks/social`;
});
afterAll(async () => {
  hook?.close();
  await h.close();
});

describe('social publishing', () => {
  let x: ConnectedSocialAccount;
  let wa: ConnectedSocialAccount;
  let webhook: ConnectedSocialAccount;
  let signingSecret = '';

  it('lists every platform with an honest support level, none ready before the app keys are set', async () => {
    const o = (await call<SocialOverview>(ravi, 'GET', '/v1/social-publishing')).body;
    expect(o.platforms).toHaveLength(18);
    const xs = o.platforms.find((p) => p.platform === 'x')!;
    expect(xs.ready).toBe(false);
    expect(xs.reason).toMatch(/Settings → Integrations/);
    // Platforms without an app (Telegram, Bluesky, webhook, WhatsApp) are ready straight away.
    expect(o.platforms.find((p) => p.platform === 'telegram')!.ready).toBe(true);
    expect(o.redirectUri).toMatch(/\/v1\/social-publishing\/oauth\/callback$/);
    const start = await call(ravi, 'POST', '/v1/social-publishing/connect', { platform: 'x' });
    expect(start.status).toBe(403);
  });

  it('the owner sets the X app keys in Integrations (encrypted, test explains the redirect URL)', async () => {
    const saved = await call<{ enabled: boolean; saved: { secretsSet: string[] } }>(
      owner,
      'PUT',
      '/v1/admin/integrations/social.x',
      { enabled: true, values: { clientId: 'client-abc', clientSecret: 'secret-xyz' } },
    );
    expect(saved.status).toBe(200);
    expect(saved.body.saved.secretsSet).toEqual(['clientSecret']);
    const test = await call<{ ok: boolean; message: string }>(
      owner,
      'POST',
      '/v1/admin/integrations/social.x/test',
    );
    expect(test.body.ok).toBe(true);
    expect(test.body.message).toMatch(/redirect URL/);
    // Members can't change app keys.
    expect(
      (await call(ravi, 'PUT', '/v1/admin/integrations/social.x', { enabled: false, values: {} }))
        .status,
    ).toBe(403);
  });

  it('connects X with the official sign-in (PKCE): no password, tokens stored encrypted', async () => {
    const start = await call<{ authorizeUrl: string }>(
      ravi,
      'POST',
      '/v1/social-publishing/connect',
      {
        platform: 'x',
        brand: 'Ravi personal',
      },
    );
    expect(start.status).toBe(200);
    const u = new URL(start.body.authorizeUrl);
    expect(u.origin).toBe('https://x.com');
    expect(u.searchParams.get('client_id')).toBe('client-abc');
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    const state = u.searchParams.get('state')!;
    const back = await fetch(
      `${h.url}/v1/social-publishing/oauth/callback?state=${state}&code=good-code`,
      { redirect: 'manual' },
    );
    expect(back.status).toBe(302);
    const loc = new URL(back.headers.get('location')!);
    expect(loc.searchParams.get('social_connected')).toBe('x');
    // The same state can't be used twice.
    const again = await fetch(
      `${h.url}/v1/social-publishing/oauth/callback?state=${state}&code=good-code`,
      { redirect: 'manual' },
    );
    expect(new URL(again.headers.get('location')!).searchParams.get('social_error')).toMatch(
      /Try connecting again/,
    );

    const o = (await call<SocialOverview>(ravi, 'GET', '/v1/social-publishing')).body;
    x = o.accounts.find((a) => a.platform === 'x')!;
    expect(x).toMatchObject({
      name: 'Ravi Kumar',
      handle: '@ravi_k',
      brand: 'Ravi personal',
      status: 'connected',
    });
    expect(JSON.stringify(o)).not.toContain('x-access-1');
    const raw = await h.app
      .get(TenantDb)
      .raw.collection('social_accounts')
      .findOne({ _id: x.id as never });
    expect(String(raw?.tokens)).not.toContain('x-access-1');
    // Someone else's list doesn't show it.
    expect(
      (await call<SocialOverview>(mia, 'GET', '/v1/social-publishing')).body.accounts,
    ).toHaveLength(0);
  });

  it('adds a webhook (signing secret shown once) and a WhatsApp Channel to finish by hand', async () => {
    const w = await call<{ accounts: ConnectedSocialAccount[]; signingSecret: string }>(
      ravi,
      'POST',
      '/v1/social-publishing/connect-direct',
      { platform: 'webhook', target: hookUrl },
    );
    expect(w.status).toBe(200);
    webhook = w.body.accounts[0]!;
    signingSecret = w.body.signingSecret;
    expect(signingSecret.length).toBeGreaterThan(20);
    const m = await call<{ accounts: ConnectedSocialAccount[] }>(
      ravi,
      'POST',
      '/v1/social-publishing/connect-direct',
      {
        platform: 'whatsapp_channel',
        target: 'Ravi’s updates',
      },
    );
    wa = m.body.accounts[0]!;
    expect(wa).toMatchObject({ platform: 'whatsapp_channel', name: 'Ravi’s updates' });
    const bad = await call<{ message: string }>(
      ravi,
      'POST',
      '/v1/social-publishing/connect-direct',
      {
        platform: 'bluesky',
        target: 'ravi.bsky.social',
        secret: 'my real password',
      },
    );
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toMatch(/app password/);
  });

  it('checks each platform before publishing: too long for X is refused with a plain reason', async () => {
    const photo = await uploadPhoto(ravi);
    const res = await compose(ravi, {
      format: 'image',
      caption: 'a'.repeat(400),
      media: [photo],
      targets: [{ accountId: x.id }],
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/X \(Twitter\) allows 280 characters/);
  });

  it('one click publishes to X, the webhook and WhatsApp (finish in app), with per-platform captions', async () => {
    const photo = await uploadPhoto(ravi);
    const res = await compose(ravi, {
      format: 'image',
      caption: 'Our new research dashboard is live',
      hashtags: ['research', 'launch'],
      media: [photo],
      targets: [
        { accountId: x.id, variant: { caption: 'Dashboard is live 🚀' } },
        { accountId: webhook.id },
        { accountId: wa.id },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.deliveries.map((d) => d.status).sort()).toEqual([
      'needs_action',
      'queued',
      'queued',
    ]);
    expect(await svc.runDue()).toBe(2);
    const post = (
      await call<SocialPostView>(ravi, 'GET', `/v1/social-publishing/posts/${res.body.id}`)
    ).body;
    const byPlatform = Object.fromEntries(post.deliveries.map((d) => [d.platform, d]));
    expect(byPlatform.x).toMatchObject({
      status: 'published',
      remoteUrl: 'https://x.com/ravi_k/status/1800000000000000001',
    });
    expect(byPlatform.webhook).toMatchObject({
      status: 'published',
      remoteUrl: 'https://example.com/zap/1',
    });
    expect(byPlatform.whatsapp_channel!.status).toBe('needs_action');
    expect(byPlatform.whatsapp_channel!.manualSteps?.length).toBeGreaterThan(2);
    expect(post.status).toBe('needs_action');

    // X got the media through the chunked upload and its own caption.
    const tweet = xSeen.find((s) => s.url.endsWith('/2/tweets'))!;
    expect(JSON.parse(tweet.body)).toEqual({
      text: 'Dashboard is live 🚀\n\n#research #launch',
      media: { media_ids: ['m-1'] },
    });
    expect(xSeen.some((s) => s.url.includes('/append') && s.body.includes('segment_index'))).toBe(
      true,
    );
    // The webhook got signed JSON with a media link.
    const hit = hookHits.at(-1)!;
    expect(hit.sig).toBe(
      `sha256=${createHmac('sha256', signingSecret).update(hit.body).digest('hex')}`,
    );
    const payload = JSON.parse(hit.body);
    expect(payload).toMatchObject({
      event: 'social.publish',
      format: 'image',
      caption: 'Our new research dashboard is live',
    });
    expect(payload.media[0].url).toMatch(/\/v1\/files\//);

    // The bell says to finish WhatsApp; marking it posted completes the job.
    let notes = (await call<NotificationPage>(ravi, 'GET', '/v1/notifications')).body.items;
    expect(notes.find((n) => n.messageId === post.id)).toMatchObject({ kind: 'social_action' });
    const done = await call<SocialPostView>(
      ravi,
      'POST',
      `/v1/social-publishing/posts/${post.id}/deliveries/${byPlatform.whatsapp_channel!.id}/posted`,
      { url: 'https://whatsapp.com/channel/abc' },
    );
    expect(done.body.status).toBe('published');
    notes = (await call<NotificationPage>(ravi, 'GET', '/v1/notifications')).body.items;
    expect(notes.find((n) => n.messageId === post.id)).toMatchObject({
      kind: 'social_published',
      doneLabel: 'Published',
    });

    // Analytics from the platform.
    const m = await call<SocialPostView>(
      ravi,
      'POST',
      `/v1/social-publishing/posts/${post.id}/metrics`,
    );
    expect(m.body.totals).toMatchObject({ views: 900, likes: 40, comments: 5, shares: 4 });
    const a = (
      await call<{ totals: { published: number }; byPlatform: { platform: string }[] }>(
        ravi,
        'GET',
        '/v1/social-publishing/analytics?days=30',
      )
    ).body;
    expect(a.totals.published).toBe(3);
    expect(a.byPlatform.map((p) => p.platform)).toContain('x');

    // Other people can't see or act on it.
    expect((await call(mia, 'GET', `/v1/social-publishing/posts/${post.id}`)).status).toBe(404);
  });

  it('retries by itself when the platform is down, stops on a refusal, and retries on request', async () => {
    xMode = 'down';
    const res = await compose(ravi, {
      format: 'text',
      caption: 'Hello from SampConnect',
      targets: [{ accountId: x.id }],
    });
    await svc.runDue();
    let post = (
      await call<SocialPostView>(ravi, 'GET', `/v1/social-publishing/posts/${res.body.id}`)
    ).body;
    expect(post.deliveries[0]).toMatchObject({
      status: 'queued',
      attempts: 1,
      error: { code: 'platform_error', retryable: true },
    });
    xMode = 'forbidden';
    await h.app
      .get(TenantDb)
      .raw.collection('social_deliveries')
      .updateMany({ postId: post.id }, { $set: { dueAt: new Date() } });
    await svc.runDue();
    post = (await call<SocialPostView>(ravi, 'GET', `/v1/social-publishing/posts/${res.body.id}`))
      .body;
    expect(post.status).toBe('failed');
    expect(post.deliveries[0]!.error?.message).toMatch(/duplicate content/);
    const notes = (await call<NotificationPage>(ravi, 'GET', '/v1/notifications')).body.items;
    expect(notes.find((n) => n.messageId === post.id)).toMatchObject({ kind: 'social_failed' });
    const failedTab = (
      await call<SocialPostPage>(ravi, 'GET', '/v1/social-publishing/posts?tab=failed')
    ).body;
    expect(failedTab.items.map((p) => p.id)).toContain(post.id);

    xMode = 'ok';
    expect(
      (await call(ravi, 'POST', `/v1/social-publishing/posts/${post.id}/retry`, {})).status,
    ).toBe(200);
    await svc.runDue();
    post = (await call<SocialPostView>(ravi, 'GET', `/v1/social-publishing/posts/${res.body.id}`))
      .body;
    expect(post.status).toBe('published');
  });

  it('schedules for later, keeps drafts, and cancels', async () => {
    const at = new Date(Date.now() + 3600_000).toISOString();
    const s = await compose(ravi, {
      format: 'text',
      caption: 'Tomorrow’s webinar',
      targets: [{ accountId: x.id }],
      scheduledAt: at,
    });
    expect(s.body.status).toBe('scheduled');
    expect(s.body.deliveries[0]!.status).toBe('scheduled');
    expect(await svc.runDue()).toBe(0);
    const d = await compose(ravi, { format: 'text', caption: 'Idea for next week', draft: true });
    expect(d.status).toBe(201);
    expect(d.body.status).toBe('draft');
    const tabs = (await call<SocialPostPage>(ravi, 'GET', '/v1/social-publishing/posts?tab=drafts'))
      .body;
    expect(tabs.items.map((p) => p.id)).toContain(d.body.id);
    // Edit the draft into a real post.
    const edited = await call<SocialPostView>(
      ravi,
      'PUT',
      `/v1/social-publishing/posts/${d.body.id}`,
      {
        format: 'text',
        caption: 'Idea for next week, now ready',
        targets: [{ accountId: x.id }],
        scheduledAt: at,
      },
    );
    expect(edited.body.status).toBe('scheduled');
    const c = await call<SocialPostView>(
      ravi,
      'POST',
      `/v1/social-publishing/posts/${s.body.id}/cancel`,
    );
    expect(c.body.status).toBe('canceled');
  });

  it('disconnect revokes on the platform and forgets the tokens', async () => {
    expect((await call(ravi, 'DELETE', `/v1/social-publishing/accounts/${x.id}`)).status).toBe(200);
    expect(revoked).toContain('x');
    const o = (await call<SocialOverview>(ravi, 'GET', '/v1/social-publishing')).body;
    expect(o.accounts.find((a) => a.id === x.id)).toBeUndefined();
    expect(
      await h.app
        .get(TenantDb)
        .raw.collection('social_accounts')
        .countDocuments({ _id: x.id as never }),
    ).toBe(0);
  });
});
