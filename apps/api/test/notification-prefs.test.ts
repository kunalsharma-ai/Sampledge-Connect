import { createECDH, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as webpush from 'web-push';
import {
  DEFAULT_NOTIFICATION_PREFS,
  uuidv7,
  type Conversation,
  type IntegrationTestResult,
  type NotificationPrefsState,
  type PushStatus,
  type SendMessageAck,
  type Session,
  type WebPushConfig,
  type WebPushPayload,
} from '@sampledge/contracts';
import { FcmPushProvider, PushProviders } from '../src/push/push-provider.js';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Stand-in for the Expo Push API. */
let expo: Server;
let expoPushed: {
  to: string;
  title: string;
  body: string;
  sound?: string | null;
  channelId?: string;
  data: Record<string, unknown>;
}[] = [];
/** What went to the Web Push library. */
let webSent: { endpoint: string; payload: WebPushPayload }[] = [];
/** What went to Google (token exchange and FCM sends). */
let google: { url: string; body: string }[] = [];
let fcmFail: string | null = null;

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let dm: Conversation;
let group: Conversation;

const settle = () => new Promise((r) => setTimeout(r, 350));
const send = async (s: Session, c: Conversation, text: string, mentions: string[] = []) =>
  (
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
      token: s.accessToken,
      body: { clientMessageId: uuidv7(), content: { text, mentions }, replyToMessageId: null },
    })
  ).body.message;
const prefs = (s: Session, body?: unknown) =>
  body === undefined
    ? api<NotificationPrefsState>(h, 'GET', '/v1/me/notification-prefs', { token: s.accessToken })
    : api<NotificationPrefsState>(h, 'PUT', '/v1/me/notification-prefs', {
        token: s.accessToken,
        body,
      });
const registerExpo = (s: Session, token: string) =>
  api<PushStatus>(h, 'POST', '/v1/push/token', {
    token: s.accessToken,
    body: { provider: 'expo', token, platform: 'android' },
  });

function browserSubscription() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `https://push.example.test/send/${randomBytes(8).toString('hex')}`,
    keys: {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
}

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: 'sampconnect-test',
  client_email: 'push@sampconnect-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  token_uri: 'https://oauth2.googleapis.com/token',
});

beforeAll(async () => {
  expo = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const batch = JSON.parse(raw) as typeof expoPushed;
      expoPushed.push(...batch);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: batch.map(() => ({ status: 'ok', id: uuidv7() })) }));
    });
  });
  await new Promise<void>((r) => expo.listen(0, '127.0.0.1', r));
  const port = (expo.address() as { port: number }).port;
  h = await startHarness({
    PUSH_PROVIDER: 'expo',
    EXPO_PUSH_URL: `http://127.0.0.1:${port}/push`,
    SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
  });
  const providers = h.app.get(PushProviders);
  providers.webSender = async (sub, payload, opts) => {
    webpush.generateRequestDetails(sub, payload ?? undefined, opts);
    webSent.push({ endpoint: sub.endpoint, payload: JSON.parse(String(payload)) });
    return {};
  };
  providers.fcmFetch = async (url, init) => {
    google.push({ url, body: String(init.body) });
    if (url.includes('oauth2'))
      return Response.json({ access_token: 'ya29.test', expires_in: 3600 });
    if (fcmFail)
      return Response.json(
        {
          error: {
            status: 'NOT_FOUND',
            details: [
              {
                '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError',
                errorCode: fcmFail,
              },
            ],
          },
        },
        { status: 404 },
      );
    return Response.json({ name: 'projects/sampconnect-test/messages/1' });
  };
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  await registerExpo(ravi, 'ExponentPushToken[ravi]');
  await registerExpo(mia, 'ExponentPushToken[mia]');
});

afterAll(async () => {
  await h?.close();
  expo.close();
});

describe('notification settings', () => {
  it('start with defaults, merge per category and sync to the person’s other devices', async () => {
    const r = await prefs(ravi);
    expect(r.status).toBe(200);
    expect(r.body.prefs).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(r.body.prefs.categories.messages).toEqual({
      push: true,
      inApp: true,
      sound: 'tone-pop',
      preview: 'default',
      priority: 'normal',
      vibrate: true,
    });

    const sock = await connect(h, ravi.accessToken);
    const heard = nextEvent(sock, 'notification-prefs:changed');
    const put = await prefs(ravi, {
      volume: 55,
      categories: { reactions: { sound: 'tone-tap' }, comments: { push: false } },
    });
    expect(put.status).toBe(200);
    expect(put.body.prefs.volume).toBe(55);
    expect(put.body.prefs.categories.reactions).toMatchObject({
      push: true,
      inApp: true,
      sound: 'tone-tap',
    });
    expect(put.body.prefs.categories.comments.push).toBe(false);
    expect(put.body.prefs.categories.messages.sound).toBe('tone-pop');
    expect((await heard).prefs.volume).toBe(55);
    sock.disconnect();

    expect((await prefs(ravi, { categories: { nope: { push: false } } })).status).toBe(400);
    expect((await prefs(ravi, { volume: 101 })).status).toBe(400);
    // Personal per account: Mia's are untouched.
    expect((await prefs(mia)).body.prefs.volume).toBe(80);
  });

  it('stamps pushes with their category, tone and phone channel', async () => {
    expoPushed = [];
    await send(owner, dm, 'Pricing locked?');
    await settle();
    expect(expoPushed).toHaveLength(1);
    expect(expoPushed[0]).toMatchObject({
      to: 'ExponentPushToken[ravi]',
      sound: 'tone_pop.wav',
      channelId: 'notify-pop',
    });
    expect(expoPushed[0]!.data).toMatchObject({
      category: 'messages',
      sound: 'tone-pop',
      space: 'work',
    });
  });

  it('notifies group members of every group message, and people added to a group', async () => {
    expoPushed = [];
    group = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
      })
    ).body;
    await settle();
    const added = expoPushed.filter((p) => p.data.kind === 'group_added');
    expect(added.map((p) => p.to).sort()).toEqual([
      'ExponentPushToken[mia]',
      'ExponentPushToken[ravi]',
    ]);
    expect(added[0]).toMatchObject({
      title: owner.user.displayName,
      body: 'Added you to Bid team',
      channelId: 'notify-chirp',
    });

    expoPushed = [];
    await send(owner, group, 'Kick-off at 3');
    await settle();
    expect(expoPushed.map((p) => p.to).sort()).toEqual([
      'ExponentPushToken[mia]',
      'ExponentPushToken[ravi]',
    ]);
    expect(expoPushed[0]!.data).toMatchObject({ kind: 'group', category: 'groups' });
    expect(expoPushed[0]!.title).toBe(`${owner.user.displayName} in Bid team`);
  });

  it('a category switched off sends no push; a silent tone sends a silent push', async () => {
    await prefs(mia, { categories: { groups: { push: false }, mentions: { sound: 'none' } } });
    expoPushed = [];
    await send(owner, group, 'Lunch?');
    await settle();
    expect(expoPushed.map((p) => p.to)).toEqual(['ExponentPushToken[ravi]']);

    expoPushed = [];
    await send(owner, group, '@Mia Chen numbers?', [mia.user.userId]);
    await settle();
    const toMia = expoPushed.find((p) => p.to === 'ExponentPushToken[mia]')!;
    expect(toMia.data.category).toBe('mentions');
    expect(toMia.sound).toBeNull();
    expect(toMia.channelId).toBe('notify-silent');
    await prefs(mia, { categories: { groups: { push: true }, mentions: { sound: 'tone-ping' } } });
  });

  it('do not disturb holds pushes, except from priority people', async () => {
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'dnd', text: 'Focus' },
    });
    expoPushed = [];
    await send(owner, dm, 'Quick one');
    await settle();
    expect(expoPushed).toHaveLength(0);

    const r = await prefs(ravi, { priorityUserIds: [owner.user.userId, ravi.user.userId] });
    // You can't be your own priority person.
    expect(r.body.prefs.priorityUserIds).toEqual([owner.user.userId]);
    expoPushed = [];
    await send(owner, dm, 'Urgent: client on the line');
    await settle();
    expect(expoPushed).toHaveLength(1);
    expect(expoPushed[0]!.data.priority).toBe(true);

    await prefs(ravi, { priorityUserIds: [] });
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'auto' },
    });
  });

  it('Notification studio: hidden people, mute, previews, quiet delivery and frequency', async () => {
    // Hide a person: their messages never reach the phone.
    await prefs(ravi, { content: { hiddenSenderIds: [owner.user.userId] } });
    expoPushed = [];
    await send(owner, dm, 'Hidden one');
    await settle();
    expect(expoPushed).toHaveLength(0);
    await prefs(ravi, { content: { hiddenSenderIds: [] } });

    // Temporary mute.
    await prefs(ravi, { mutedUntil: new Date(Date.now() + 3_600_000).toISOString() });
    expoPushed = [];
    await send(owner, dm, 'Muted one');
    await settle();
    expect(expoPushed).toHaveLength(0);
    await prefs(ravi, { mutedUntil: null });

    // How much a push says outside the app.
    await prefs(ravi, { content: { pushPreviewMode: 'short' } });
    expoPushed = [];
    await send(owner, dm, 'This is a long message that will be cut short on the lock screen ok');
    await settle();
    expect(expoPushed[0]!.body.length).toBeLessThanOrEqual(48);
    expect(expoPushed[0]!.body.endsWith('…')).toBe(true);
    await prefs(ravi, { content: { pushPreviewMode: 'hidden' } });
    expoPushed = [];
    await send(owner, dm, 'Secret plan');
    await settle();
    expect(expoPushed[0]).toMatchObject({ title: 'SampConnect', body: 'New notification' });
    const r = await prefs(ravi, { content: { pushPreviewMode: 'same' } });
    expect(r.body.prefs.showPreviews).toBe(true);
    // Codes stay off the lock screen.
    expoPushed = [];
    await send(owner, dm, 'Your login code is 482913');
    await settle();
    expect(expoPushed[0]!.body).toBe('Sensitive content hidden');

    // Deliver quietly: a silent, non-urgent push.
    await prefs(ravi, { categories: { messages: { priority: 'low' } } });
    expoPushed = [];
    await send(owner, dm, 'Low key');
    await settle();
    expect(expoPushed[0]!.sound).toBeNull();
    expect(expoPushed[0]!.data.quiet).toBe(true);
    await prefs(ravi, { categories: { messages: { priority: 'normal' } } });

    // At most one push per chat in the window.
    await prefs(ravi, { timing: { frequency: '5m' } });
    expoPushed = [];
    await send(owner, dm, 'One');
    await send(owner, dm, 'Two');
    await settle();
    expect(expoPushed).toHaveLength(1);
    await prefs(ravi, { timing: { frequency: 'instant' } });
  });

  it('uploads, serves and deletes your own tones', async () => {
    const wav = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WAVEfmt '),
      Buffer.alloc(64),
    ]);
    const up = await fetch(
      `${h.url}/v1/me/notification-tones?name=Office%20bell&fallback=tone-ding`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${ravi.accessToken}`, 'content-type': 'audio/wav' },
        body: wav,
      },
    );
    expect(up.status).toBe(201);
    const { tone, prefs: p } = (await up.json()) as {
      tone: { id: string; url: string; name: string };
      prefs: NotificationPrefsState['prefs'];
    };
    expect(tone.name).toBe('Office bell');
    expect(p.customTones).toHaveLength(1);
    const got = await fetch(`${h.url}${tone.url}`);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('audio/wav');
    // Phones play the built-in fallback outside the app.
    await prefs(ravi, { categories: { messages: { sound: tone.id } } });
    expoPushed = [];
    await send(owner, dm, 'With my tone');
    await settle();
    expect(expoPushed[0]!.channelId).toBe('notify-ding');
    const bad = await fetch(`${h.url}/v1/me/notification-tones`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ravi.accessToken}` },
      body: Buffer.from('not audio at all'),
    });
    expect(bad.status).toBe(400);
    const del = await api<NotificationPrefsState>(
      h,
      'DELETE',
      `/v1/me/notification-tones/${tone.id}`,
      {
        token: ravi.accessToken,
      },
    );
    expect(del.body.prefs.customTones).toHaveLength(0);
    expect(del.body.prefs.categories.messages.sound).toBe('tone-pop');
    expect((await fetch(`${h.url}${tone.url}`)).status).toBe(404);
  });

  it('sends a test notification to this device, even in do not disturb', async () => {
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'dnd' },
    });
    expoPushed = [];
    const r = await api<{ sent: number; devices: number }>(
      h,
      'POST',
      '/v1/me/notification-prefs/test',
      { token: ravi.accessToken, body: { category: 'connections' } },
    );
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ sent: 1, devices: 1 });
    expect(expoPushed[0]).toMatchObject({ channelId: 'notify-knock' });
    expect(expoPushed[0]!.body).toContain('connection request');
    await api(h, 'PUT', '/v1/me/status', {
      token: ravi.accessToken,
      body: { availability: 'auto' },
    });

    const none = await api<{ sent: number; error?: string }>(
      h,
      'POST',
      '/v1/me/notification-prefs/test',
      { token: owner.accessToken, body: {} },
    );
    expect(none.body).toMatchObject({ sent: 0, error: 'no-device' });
  });
});

describe('browsers', () => {
  it('get pushes even while a tab is connected (the service worker decides), with routing data', async () => {
    const sub = browserSubscription();
    const ok = await api<PushStatus>(h, 'POST', '/v1/push/token', {
      token: owner.accessToken,
      body: { provider: 'webpush', token: JSON.stringify(sub), platform: 'web' },
    });
    expect(ok.status).toBe(200);
    const sock = await connect(h, owner.accessToken);
    webSent = [];
    const m = await send(ravi, dm, 'Seen the deck?');
    await settle();
    expect(webSent).toHaveLength(1);
    expect(webSent[0]!.payload).toMatchObject({
      title: ravi.user.displayName,
      body: 'Seen the deck?',
      category: 'messages',
      sound: 'tone-pop',
      space: 'work',
      url: `/app?space=work&c=${dm.conversationId}&m=${m.messageId}`,
      tag: dm.conversationId,
    });
    sock.disconnect();
  });
});

describe('Firebase Cloud Messaging', () => {
  it('is configured in Integrations and tested by signing in to Google', async () => {
    const save = await api(h, 'PUT', '/v1/admin/integrations/push.fcm', {
      token: owner.accessToken,
      body: {
        enabled: true,
        values: {
          serviceAccount: SERVICE_ACCOUNT,
          apiKey: 'AIzaTest',
          appId: '1:42:web:abc',
          messagingSenderId: '42',
          vapidKey: 'BTestVapidKey',
        },
      },
    });
    expect(save.status).toBe(200);
    google = [];
    const test = await api<IntegrationTestResult>(
      h,
      'POST',
      '/v1/admin/integrations/push.fcm/test',
      { token: owner.accessToken, body: {} },
    );
    expect(test.body.ok).toBe(true);
    expect(test.body.message).toContain('sampconnect-test');
    expect(google[0]!.url).toContain('oauth2.googleapis.com');
    // A signed JWT assertion, not the key itself.
    expect(google[0]!.body).toContain('assertion=');
    expect(google[0]!.body).not.toContain('PRIVATE');

    const cfg = await api<WebPushConfig>(h, 'GET', '/v1/push/web', { token: mia.accessToken });
    expect(cfg.body.fcm).toEqual({
      apiKey: 'AIzaTest',
      projectId: 'sampconnect-test',
      appId: '1:42:web:abc',
      messagingSenderId: '42',
      vapidKey: 'BTestVapidKey',
    });
  });

  it('delivers to Firebase browser tokens (data-only) and Android tokens (channel + sound)', async () => {
    await api(h, 'POST', '/v1/push/token', {
      token: mia.accessToken,
      body: { provider: 'fcm', token: 'fcm-web-token-mia-0001', platform: 'web' },
    });
    expect(
      (await api<WebPushConfig>(h, 'GET', '/v1/push/web', { token: mia.accessToken })).body,
    ).toMatchObject({ subscribed: true, provider: 'fcm' });
    await api(h, 'POST', '/v1/push/token', {
      token: ravi.accessToken,
      body: { provider: 'fcm', token: 'fcm-android-token-ravi-01', platform: 'android' },
    });

    google = [];
    await send(owner, group, '@Mia Chen @Ravi Kumar budget?', [mia.user.userId, ravi.user.userId]);
    await settle();
    const sends = google
      .filter((g) => g.url.includes('messages:send'))
      .map((g) => JSON.parse(g.body).message as Record<string, unknown>);
    const web = sends.find((m) => m.token === 'fcm-web-token-mia-0001')!;
    expect(web.notification).toBeUndefined();
    const payload = JSON.parse((web.data as { payload: string }).payload) as WebPushPayload;
    expect(payload).toMatchObject({ category: 'mentions', sound: 'tone-ping', space: 'work' });
    const android = sends.find((m) => m.token === 'fcm-android-token-ravi-01')!;
    expect(android.android).toMatchObject({
      notification: { channel_id: 'notify-ping', sound: 'tone_ping.wav' },
    });
    expect((android.data as Record<string, string>).category).toBe('mentions');
  });

  it('forgets tokens Firebase reports as unregistered', async () => {
    fcmFail = 'UNREGISTERED';
    await send(owner, group, '@Mia Chen ping', [mia.user.userId]);
    await settle();
    fcmFail = null;
    expect(
      (await api<WebPushConfig>(h, 'GET', '/v1/push/web', { token: mia.accessToken })).body,
    ).toMatchObject({ subscribed: false });
  });

  it('builds incoming-call messages that ring on the calls channel and expire with the ring', () => {
    const m = FcmPushProvider.message({
      token: 't',
      platform: 'android',
      title: 'Ravi',
      body: 'Incoming video call',
      data: { type: 'call', callId: 'c1' },
      call: { ttlSeconds: 30 },
    });
    expect(m.android).toMatchObject({
      priority: 'HIGH',
      ttl: '30s',
      notification: { channel_id: 'calls', sound: 'sampconnect_ring.wav', tag: 'call-c1' },
    });
  });
});
