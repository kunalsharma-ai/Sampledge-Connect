import { createECDH, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as webpush from 'web-push';
import {
  uuidv7,
  type Conversation,
  type IntegrationTestResult,
  type IntegrationView,
  type PushStatus,
  type SendMessageAck,
  type Session,
  type WebPushConfig,
  type WebPushPayload,
} from '@sampledge/contracts';
import { PushProviders, webUrl } from '../src/push/push-provider.js';
import type { Db } from 'mongodb';
import { MONGO_DB } from '../src/database/database.module.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

/** What the server handed to the Web Push library, before encryption. */
let sent: { sub: webpush.PushSubscription; payload: WebPushPayload; publicKey: string }[] = [];
let failWith: number | null = null;

/** A subscription shaped like a browser's, with real P-256 keys so encryption works. */
function browserSubscription() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `https://push.example.test/send/${randomBytes(8).toString('hex')}`,
    expirationTime: null,
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
}

const webConfig = (s: Session) =>
  api<WebPushConfig>(h, 'GET', '/v1/push/web', { token: s.accessToken });
const subscribe = (s: Session, sub: unknown) =>
  api<PushStatus>(h, 'POST', '/v1/push/token', {
    token: s.accessToken,
    body: { provider: 'webpush', token: JSON.stringify(sub), platform: 'web' },
  });
const send = async (s: Session, text: string) =>
  (
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: s.accessToken,
      body: { clientMessageId: uuidv7(), content: { text, mentions: [] }, replyToMessageId: null },
    })
  ).body.message;
const settle = () => new Promise((r) => setTimeout(r, 300));

beforeAll(async () => {
  h = await startHarness({ SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64') });
  h.app.get(PushProviders).webSender = async (sub, payload, opts) => {
    // Encrypting for real proves the stored keys and subscription are usable.
    webpush.generateRequestDetails(sub, payload ?? undefined, opts);
    if (failWith) throw Object.assign(new Error('gone'), { statusCode: failWith });
    sent.push({
      sub,
      payload: JSON.parse(String(payload)) as WebPushPayload,
      publicKey: opts!.vapidDetails!.publicKey,
    });
    return {};
  };
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
});

afterAll(async () => {
  await h?.close();
});

describe('browser notifications (Web Push)', () => {
  it('is on by default: one platform key pair is generated on first use and stored encrypted', async () => {
    const a = (await webConfig(ravi)).body;
    expect(a).toMatchObject({ enabled: true, subscribed: false, fcm: null, provider: null });
    expect(a.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect((await webConfig(owner)).body.publicKey).toBe(a.publicKey);

    // Stored once, for the platform (so work and personal accounts share one browser key).
    const rows = await h.app
      .get<Db>(MONGO_DB)
      .collection('integration_settings')
      .find({ providerId: 'push.web' })
      .toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tenantId).toBeNull();
    expect(rows[0]!.values.publicKey).toBe(a.publicKey);
    expect(rows[0]!.values.privateKey).toBeUndefined();
    expect(Object.keys(rows[0]!.secrets as object)).toContain('privateKey');
  });

  it('an admin can turn browser notifications off for the organization, and on again', async () => {
    const key = (await webConfig(ravi)).body.publicKey;
    const off = await api<IntegrationView>(h, 'PUT', '/v1/admin/integrations/push.web', {
      token: owner.accessToken,
      body: { enabled: false, values: {} },
    });
    expect(off.status).toBe(200);
    expect((await webConfig(ravi)).body).toMatchObject({ enabled: false, publicKey: null });
    expect((await subscribe(ravi, browserSubscription())).status).toBe(409);

    const saved = await api<IntegrationView>(h, 'PUT', '/v1/admin/integrations/push.web', {
      token: owner.accessToken,
      body: { enabled: true, values: { subject: 'ops@acme.example' } },
    });
    expect(saved.status).toBe(200);
    // Same key as before: browsers that subscribed stay subscribed.
    expect((await webConfig(ravi)).body).toMatchObject({ enabled: true, publicKey: key });

    const test = await api<IntegrationTestResult>(
      h,
      'POST',
      '/v1/admin/integrations/push.web/test',
      { token: owner.accessToken, body: {} },
    );
    expect(test.body.ok).toBe(true);
  });

  it('validates subscriptions', async () => {
    expect((await subscribe(ravi, { endpoint: 'not a url' })).status).toBe(400);
    expect(
      (await subscribe(ravi, { ...browserSubscription(), endpoint: 'http://insecure.test/x' }))
        .status,
    ).toBe(400);
    const ok = await subscribe(ravi, browserSubscription());
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ enabled: true, provider: 'webpush', tokenRegistered: true });
    expect((await webConfig(ravi)).body.subscribed).toBe(true);
  });

  it('sends an encrypted notification with a link to the message', async () => {
    sent = [];
    const m = await send(owner, 'Can you review the Mexico quotas?');
    await settle();
    expect(sent).toHaveLength(1);
    const p = sent[0]!.payload;
    expect(p.title).toBe(owner.user.displayName);
    expect(p.body).toBe('Can you review the Mexico quotas?');
    // The link names the account it belongs to, so that account opens it (docs/notifications.md).
    expect(p.url).toBe(`/app?space=work&c=${dm.conversationId}&m=${m.messageId}`);
    expect(p.data).toMatchObject({ type: 'message', kind: 'dm' });
    expect(p.data).not.toHaveProperty('__provider');
    expect(sent[0]!.publicKey).toBe((await webConfig(ravi)).body.publicKey);
  });

  it('hides message text when previews are off', async () => {
    await api(h, 'PUT', '/v1/admin/integrations/push.web', {
      token: owner.accessToken,
      body: { enabled: true, values: { subject: 'ops@acme.example', showPreviews: false } },
    });
    sent = [];
    await send(owner, 'Confidential pricing');
    await settle();
    expect(sent[0]!.payload.body).toBe('New message');
  });

  it('forgets a subscription the browser has dropped (410)', async () => {
    failWith = 410;
    await send(owner, 'Are you there?');
    await settle();
    failWith = null;
    expect((await webConfig(ravi)).body.subscribed).toBe(false);
  });

  it('the service worker can swap in a renewed subscription while SampConnect is closed', async () => {
    const first = browserSubscription();
    const st = await subscribe(ravi, first);
    const ticket = st.body.renewTicket!;
    expect(ticket).toMatch(/^[^.]+\.[^.]+\.[^.]+$/);
    const renewed = browserSubscription();
    const renew = (body: unknown) =>
      api<{ renewed: number }>(h, 'POST', '/v1/push/renew', { body });
    // A forged ticket or a different old endpoint changes nothing.
    const forged = ticket.replace(/\.[^.]+$/, '.AAAA');
    expect(
      (await renew({ tickets: [forged], oldEndpoint: first.endpoint, subscription: renewed })).body,
    ).toEqual({ renewed: 0 });
    expect(
      (
        await renew({
          tickets: [ticket],
          oldEndpoint: 'https://push.example.test/send/other',
          subscription: renewed,
        })
      ).body,
    ).toEqual({ renewed: 0 });
    const ok = await renew({
      tickets: [ticket],
      oldEndpoint: first.endpoint,
      subscription: renewed,
    });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ renewed: 1 });
    sent = [];
    await send(owner, 'Still reaching you?');
    await settle();
    expect(sent.map((x) => x.sub.endpoint)).toEqual([renewed.endpoint]);
  });
});

describe('where a click on a browser notification lands (webUrl)', () => {
  it('carries what every kind needs to open the right place', () => {
    const q = (d: Record<string, unknown>) => new URLSearchParams(webUrl(d).split('?')[1]);
    const game = q({ type: 'game', kind: 'game_turn', roomId: 'r1', space: 'network' });
    expect([game.get('t'), game.get('k'), game.get('room'), game.get('space')]).toEqual([
      'game',
      'game_turn',
      'r1',
      'network',
    ]);
    const social = q({ type: 'social', kind: 'social_failed', postId: 'p1' });
    expect([social.get('t'), social.get('post')]).toEqual(['social', 'p1']);
    const bday = q({ type: 'celebration', kind: 'birthday_today', notificationId: 'n1' });
    expect([bday.get('t'), bday.get('k'), bday.get('n')]).toEqual([
      'celebration',
      'birthday_today',
      'n1',
    ]);
    const streak = q({
      type: 'celebration',
      kind: 'streak_at_risk',
      notificationId: 'n2',
      messageId: 'fs:c1',
    });
    expect([streak.get('k'), streak.get('m')]).toEqual(['streak_at_risk', 'fs:c1']);
    const follow = q({
      type: 'network',
      kind: 'follow',
      notificationId: 'n3',
      actorId: 'u1',
      messageId: 'f1',
    });
    expect([follow.get('k'), follow.get('n'), follow.get('person')]).toEqual([
      'follow',
      'n3',
      'u1',
    ]);
    const online = q({ type: 'presence.online', userId: 'u2' });
    expect([online.get('t'), online.get('uid')]).toEqual(['presence.online', 'u2']);
    expect(q({ type: 'support', queryId: 'q1' }).get('t')).toBe('support');
    // Chats keep their short link.
    expect(webUrl({ type: 'message', kind: 'dm', conversationId: 'c1', messageId: 'm1' })).toBe(
      '/app?c=c1&m=m1',
    );
  });
});
