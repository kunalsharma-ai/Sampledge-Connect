import { createECDH, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as webpush from 'web-push';
import {
  gameOf,
  uuidv7,
  type Conversation,
  type Meeting,
  type Message,
  type NotificationHealth,
  type SendMessageAck,
  type Session,
  type TestNotificationResult,
  type WebPushPayload,
} from '@sampledge/contracts';
import { PushProviders } from '../src/push/push-provider.js';
import {
  api,
  connect,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Every kind of activity reaches people outside the app (docs/notifications.md): the kinds that
 * used to stay in the app (chat reactions, games, meeting answers, guests in the lobby), push
 * urgency, phones in the background, the delayed and every-type tests, and the health check.
 */

let expo: Server;
let expoPushed: {
  to: string;
  title: string;
  body: string;
  priority?: string;
  data: Record<string, unknown>;
}[] = [];
let webSent: { endpoint: string; payload: WebPushPayload; urgency?: string }[] = [];
let webFail: number | null = null;

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;

const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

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
const subscribeBrowser = async (s: Session) => {
  const sub = browserSubscription();
  const r = await api(h, 'POST', '/v1/push/token', {
    token: s.accessToken,
    body: { provider: 'webpush', token: JSON.stringify(sub), platform: 'web' },
  });
  expect(r.status).toBe(200);
  return sub.endpoint;
};
const toOwner = () => webSent.filter((w) => w.endpoint === ownerEndpoint);
let ownerEndpoint = '';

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
    SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  });
  h.app.get(PushProviders).webSender = async (sub, payload, opts) => {
    webpush.generateRequestDetails(sub, payload ?? undefined, opts);
    if (webFail) throw Object.assign(new Error('Push service error'), { statusCode: webFail });
    webSent.push({
      endpoint: sub.endpoint,
      payload: JSON.parse(String(payload)),
      urgency: (opts as { urgency?: string } | undefined)?.urgency,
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
  ownerEndpoint = await subscribeBrowser(owner);
});

afterAll(async () => {
  await h?.close();
  expo.close();
});

describe('kinds that used to stay inside the app', () => {
  it('a reaction to your chat message notifies you, high urgency, one per message', async () => {
    const m = (
      await api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
        token: owner.accessToken,
        body: { clientMessageId: uuidv7(), content: { text: 'Pricing locked?', mentions: [] } },
      })
    ).body.message;
    webSent = [];
    await api(h, 'PUT', `/v1/messages/${m.messageId}/reactions/${encodeURIComponent('❤️')}`, {
      token: ravi.accessToken,
    });
    await settle();
    expect(toOwner()).toHaveLength(1);
    expect(toOwner()[0]).toMatchObject({
      urgency: 'high',
      payload: {
        title: 'Ravi Kumar',
        body: 'Reacted ❤️ to: Pricing locked?',
        category: 'reactions',
        tag: `reaction-${m.messageId}`,
      },
    });
    // Reacting to your own message notifies nobody.
    webSent = [];
    await api(h, 'PUT', `/v1/messages/${m.messageId}/reactions/${encodeURIComponent('👍')}`, {
      token: owner.accessToken,
    });
    await settle();
    expect(toOwner()).toHaveLength(0);
  });

  it('games: game on, your move (once a minute per game) and the result, as Games', async () => {
    let m = (
      await api<Message>(h, 'POST', `/v1/conversations/${dm.conversationId}/games`, {
        token: owner.accessToken,
        body: { clientMessageId: uuidv7(), kind: 'tictactoe' },
      })
    ).body;
    webSent = [];
    m = (
      await api<Message>(h, 'POST', `/v1/messages/${m.messageId}/game`, {
        token: ravi.accessToken,
        body: { action: 'join' },
      })
    ).body;
    await settle();
    expect(toOwner().map((w) => w.payload.category)).toEqual(['games']);
    expect(toOwner()[0]!.payload.title).toBe('Tic-tac-toe: game on');

    const play = async (s: Session, cell: number) => {
      m = (
        await api<Message>(h, 'POST', `/v1/messages/${m.messageId}/game`, {
          token: s.accessToken,
          body: { action: 'move', move: { cell }, version: gameOf(m)!.version },
        })
      ).body;
    };
    await play(owner, 0);
    webSent = [];
    await play(ravi, 3);
    await settle();
    expect(toOwner()).toHaveLength(1);
    expect(toOwner()[0]!.payload).toMatchObject({
      title: 'Your move in Tic-tac-toe',
      category: 'games',
      tag: `game-${m.messageId}`,
    });
    await play(owner, 1);
    webSent = [];
    await play(ravi, 4);
    await settle();
    expect(toOwner()).toHaveLength(0); // already told within the minute
    // Owner wins: Ravi isn't subscribed here, so subscribe him to hear the result.
    const raviEndpoint = await subscribeBrowser(ravi);
    webSent = [];
    await play(owner, 2);
    await settle();
    const result = webSent.filter((w) => w.endpoint === raviEndpoint);
    expect(result).toHaveLength(1);
    expect(result[0]!.payload).toMatchObject({
      title: 'Tic-tac-toe: game over',
      category: 'games',
    });
    expect(result[0]!.payload.body).toMatch(/beat Ravi/);
  });

  it('the organizer hears when someone accepts or declines a meeting', async () => {
    const m = (
      await api<Meeting>(h, 'POST', '/v1/meetings', {
        token: owner.accessToken,
        body: {
          title: 'Wave 3 review',
          startsAt: inMinutes(60),
          endsAt: inMinutes(90),
          timeZone: 'Europe/Berlin',
          attendeeIds: [ravi.user.userId],
        },
      })
    ).body;
    webSent = [];
    const rsvp = (response: string) =>
      api(h, 'POST', `/v1/meetings/${m.meetingId}/rsvp`, {
        token: ravi.accessToken,
        body: { response },
      });
    await rsvp('declined');
    await settle();
    expect(toOwner().map((w) => w.payload)).toMatchObject([
      { title: 'Wave 3 review', body: 'Ravi Kumar declined', category: 'meetings' },
    ]);
    webSent = [];
    await rsvp('declined'); // no change, no push
    await settle();
    expect(toOwner()).toHaveLength(0);
  });
});

describe('phones', () => {
  it('a phone app that went to the background gets pushes again, sent high priority', async () => {
    await api(h, 'POST', '/v1/push/token', {
      token: ravi.accessToken,
      body: { provider: 'expo', token: 'ExponentPushToken[ravi]', platform: 'android' },
    });
    const sock = await connect(h, ravi.accessToken);
    const say = (text: string) =>
      api(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
        token: owner.accessToken,
        body: { clientMessageId: uuidv7(), content: { text, mentions: [] } },
      });
    expoPushed = [];
    await say('App open: the app shows it');
    await settle();
    expect(expoPushed).toHaveLength(0);

    sock.emit('presence:activity', { state: 'background' });
    await settle(200);
    await say('App in the background');
    await settle();
    expect(expoPushed).toHaveLength(1);
    expect(expoPushed[0]).toMatchObject({ priority: 'high', body: 'App in the background' });
    sock.disconnect();
  });
});

describe('Settings → Notifications', () => {
  it('reports health: server, your subscribed devices and when each last got one', async () => {
    const r = await api<NotificationHealth>(h, 'GET', '/v1/me/notification-health', {
      token: owner.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body.server).toEqual({ browsers: true, firebase: false, phones: true });
    expect(r.body.devices).toHaveLength(1);
    expect(r.body.devices[0]).toMatchObject({
      platform: 'web',
      provider: 'webpush',
      thisDevice: true,
      lastError: null,
    });
    expect(r.body.devices[0]!.lastSentAt).not.toBeNull();
    expect(r.body).toMatchObject({ dnd: false, soundsOff: false });
    expect(r.body.pushOff).toEqual(['online', 'announcements']);
  });

  it('records why a device failed, and the test says so', async () => {
    webFail = 403;
    const t = await api<TestNotificationResult>(h, 'POST', '/v1/me/notification-prefs/test', {
      token: owner.accessToken,
      body: { category: 'messages' },
    });
    webFail = null;
    expect(t.body).toMatchObject({ sent: 0, devices: 1, error: 'failed' });
    expect(t.body.reason).toMatch(/refused the key/);
    const r = await api<NotificationHealth>(h, 'GET', '/v1/me/notification-health', {
      token: owner.accessToken,
    });
    expect(r.body.devices[0]!.lastError).toMatch(/refused the key/);
    // The next success clears it.
    await api(h, 'POST', '/v1/me/notification-prefs/test', {
      token: owner.accessToken,
      body: { category: 'messages' },
    });
    const again = await api<NotificationHealth>(h, 'GET', '/v1/me/notification-health', {
      token: owner.accessToken,
    });
    expect(again.body.devices[0]!.lastError).toBeNull();
  });

  it('sends a test later (to close the app first) and one of every type', async () => {
    webSent = [];
    const later = await api<TestNotificationResult>(h, 'POST', '/v1/me/notification-prefs/test', {
      token: owner.accessToken,
      body: { category: 'calls', delaySeconds: 1 },
    });
    expect(later.body).toMatchObject({ sent: 0, devices: 1 });
    expect(later.body.scheduled).toBeTruthy();
    expect(toOwner()).toHaveLength(0);
    await settle(1500);
    expect(toOwner().map((w) => w.payload)).toMatchObject([
      { title: 'Incoming call', category: 'calls', tag: 'test-calls' },
    ]);

    webSent = [];
    const all = await api<TestNotificationResult>(h, 'POST', '/v1/me/notification-prefs/test', {
      token: owner.accessToken,
      body: { category: 'all' },
    });
    expect(all.body.scheduled).toBeTruthy();
    await settle(1500 * 3 + 500);
    const cats = toOwner().map((w) => w.payload.category);
    expect(cats.slice(0, 3)).toEqual(['messages', 'groups', 'mentions']);
  }, 20_000);

  it('rejects a test more than two minutes away', async () => {
    expect(
      (
        await api(h, 'POST', '/v1/me/notification-prefs/test', {
          token: owner.accessToken,
          body: { delaySeconds: 500 },
        })
      ).status,
    ).toBe(400);
  });
});
