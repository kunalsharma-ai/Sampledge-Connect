import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  type AdminSupportPage,
  type MyConnect,
  type NotificationKind,
  type NotificationPage,
  type PanelLaunchTicket,
  type PanelNews,
  type PanelPersonInput,
  type Session,
} from '@sampledge/contracts';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { PanelAccess } from '../src/panel-network/panel-access.js';
import { PushProviders } from '../src/push/push-provider.js';
import { api, device, startHarness, type Harness } from './harness.js';

/** What may make itself heard on the Connect side (docs/notifications.md → What makes a sound). DEMO people only. */
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let key: string;
let net: string;
const sent: { to: string; payload: { title: string; body: string; data?: { quiet?: boolean } } }[] =
  [];

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
/** A place on earth where it is this hour now. */
const zoneAt = (hour: number) => {
  const d = (hour - new Date().getUTCHours() + 24) % 24;
  return d <= 14 ? `Etc/GMT${d ? `-${d}` : ''}` : `Etc/GMT+${24 - d}`;
};
async function member(id: string, hour = 12, over: Partial<PanelPersonInput> = {}) {
  const r = await admin('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
        noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        ...over,
      },
    ],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId: `demo-t2o-${id}`, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
  const db = await h.app.get(NetworkTenant).scoped();
  await db.users.updateOne({ _id: s.user.userId }, { $set: { detectedTimeZone: zoneAt(hour) } });
  await api(h, 'POST', '/v1/panel-network/push', {
    token: key,
    body: {
      action: 'start',
      externalUserId: `demo-t2o-${id}`,
      subscription: {
        endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
        keys: { p256dh: 'demo-p256dh-key-0123456789', auth: 'demo-auth-0123' },
      },
    },
  });
  return s;
}
const say = (s: Session, kind: NotificationKind, about = randomUUID()) =>
  h.app.get(NotificationsService).notifyEvent(net, [s.user.userId], {
    kind,
    key: about,
    actorId: 'sampconnect',
    preview: '',
    push: { title: kind, body: 'demo', data: { type: 'network', kind, messageId: about } },
  });
const rows = async (s: Session) =>
  (await h.app.get(NetworkTenant).scoped()).notifications
    .find({ userId: s.user.userId }, { sort: { _id: 1 } })
    .toArray();
const pushes = (id: string) => sent.filter((x) => x.to === id).map((x) => x.payload);
const news = async (id: string) =>
  (
    await api<PanelNews>(h, 'POST', '/v1/panel-network/news', {
      token: key,
      body: { externalUserId: `demo-t2o-${id}` },
    })
  ).body.items;
const rules = async (notifications: unknown) => {
  const r = await admin('PATCH', 'settings', { notifications });
  h.app.get(PanelAccess).forget();
  return r.status;
};

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  expect((await admin('PATCH', 'settings', { enabled: true })).status).toBe(200);
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  net = await h.app.get(NetworkTenant).id();
  h.app.get(PushProviders).webSender = async (s, payload) => {
    sent.push({ to: s.endpoint.split('/').at(-1)!, payload: JSON.parse(String(payload)) });
  };
}, 60_000);
afterAll(() => h?.close());

describe('what is heard', () => {
  it('likes, followers and results wait in the bell; a request taken back is told to nobody', async () => {
    const s = await member('bell');
    for (const k of ['follow', 'status_like', 'game_result', 'streak_milestone'] as const)
      await say(s, k);
    await say(s, 'request_cancelled');
    await say(s, 'game_turn');
    expect((await rows(s)).map((n) => [n.kind, !!n.quiet])).toEqual([
      ['follow', true],
      ['status_like', true],
      ['game_result', true],
      ['streak_milestone', true],
      ['game_turn', false],
    ]);
    expect(pushes('bell').map((p) => p.title)).toEqual(['game_turn']);
    // The app is told which ones are only for the bell.
    const list = (await as<NotificationPage>(s, 'GET', '/v1/notifications')).body.items;
    expect(list.filter((n) => !n.quiet).map((n) => n.kind)).toEqual(['game_turn']);
    // The dashboard counts all of them, and pops up only the one that is heard, saying what it is.
    const up = (await news('bell')).find((i) => i.kind === 'updates')!;
    expect(up.alerts.map((a) => a.text)).toEqual(['Your move in a game']);
    expect(up.alert).toEqual(up.alerts[0]);
  });

  it('new Community Posts three times a day, less urgent things six times together', async () => {
    const s = await member('soft');
    for (let i = 0; i < 4; i++) await say(s, 'cpost_new');
    for (let i = 0; i < 4; i++) await say(s, 'benefit_order');
    expect((await rows(s)).map((n) => !n.quiet)).toEqual([
      ...[true, true, true, false],
      ...[true, true, true, false],
    ]);
    // Something that matters now is never held back by them.
    await say(s, 'game_turn');
    expect(pushes('soft')).toHaveLength(7);
    expect((await news('soft')).find((i) => i.kind === 'updates')!.alerts.at(-1)!.text).toBe(
      'New Community Post',
    );
  });

  it('nothing less urgent at night, where the member is', async () => {
    const s = await member('night', 23);
    await say(s, 'cpost_new');
    await say(s, 'game_turn');
    expect((await rows(s)).map((n) => !!n.quiet)).toEqual([true, false]);
    expect(pushes('night').map((p) => p.title)).toEqual(['game_turn']);
  });

  it('what the member switched off takes nothing from the day', async () => {
    const s = await member('own');
    await as(s, 'PUT', '/v1/me/notification-prefs', {
      categories: { community_posts: { inApp: false, push: false } },
    });
    for (let i = 0; i < 5; i++) await say(s, 'cpost_new');
    for (let i = 0; i < 6; i++) await say(s, 'benefit_order');
    expect(pushes('own').map((p) => p.title)).toEqual(Array(6).fill('benefit_order'));
  });

  it('one chat rings once a minute', async () => {
    const s = await member('chat');
    const n = h.app.get(NotificationsService);
    for (const chat of ['c1', 'c1', 'c2'])
      await n.deliver(
        net,
        [s.user.userId],
        { kind: 'dm', actorId: 'demo', groupKey: chat },
        () => ({ title: chat, body: '', data: { type: 'message' } }),
      );
    expect(pushes('chat').map((p) => [p.title, !!p.data?.quiet])).toEqual([
      ['c1', false],
      ['c1', true],
      ['c2', false],
    ]);
  });

  it('the safety of the account always, whatever is switched off', async () => {
    const s = await member('safe', 23);
    await as(s, 'PUT', '/v1/me/notification-prefs', {
      categories: { security: { inApp: false, push: false } },
      mutedUntil: new Date(Date.now() + 3_600_000).toISOString(),
    });
    await say(s, 'security_result');
    expect(pushes('safe')).toHaveLength(1);
    expect((await news('safe'))[0]!.alert).not.toBeNull();
  });
});

describe('a teen', () => {
  it('hears from the Support Team and about safety, and of nothing else', async () => {
    const s = await member('teen', 12, {
      audience: 'teen',
      teenAccess: true,
      guardianConsentAt: new Date().toISOString(),
    });
    const n = h.app.get(NotificationsService);
    for (const k of ['cpost_new', 'streak_reminder', 'game_waiting', 'message'] as const)
      await say(s, k);
    await n.deliver(net, [s.user.userId], { kind: 'dm' }, () => ({
      title: 'dm',
      body: '',
      data: { type: 'message' },
    }));
    expect([await rows(s), pushes('teen')]).toEqual([[], []]);
    await n.notifySupport(net, [s.user.userId], { news: false });
    expect(pushes('teen').map((p) => p.title)).toEqual(['Support Team']);
    // Their own switch, on the small side too.
    const off = await as(s, 'PUT', '/v1/me/notification-prefs', {
      categories: { support: { inApp: false, push: false } },
    });
    expect(off.status).toBe(200);
    await n.notifySupport(net, [s.user.userId], { news: false });
    expect(pushes('teen')).toHaveLength(1);
  });
});

describe('the switches of MADP', () => {
  it('off: nobody is told; without sound: only the bell; a new daily limit', async () => {
    const s = await member('madp');
    expect(
      await rules({
        softPerDay: 1,
        kinds: {
          jobs: { on: false, sound: true, perDay: null },
          games: { on: true, sound: false, perDay: null },
          // Cannot be switched off.
          support: { on: false, sound: false, perDay: null },
        },
      }),
    ).toBe(200);
    await say(s, 'job_answer');
    await say(s, 'game_turn');
    await say(s, 'benefit_order');
    await say(s, 'streak_reminder');
    await h.app.get(NotificationsService).notifySupport(net, [s.user.userId], { news: true });
    expect((await rows(s)).map((n) => [n.kind, !!n.quiet])).toEqual([
      ['game_turn', true],
      ['benefit_order', false],
      ['streak_reminder', true],
      ['support_message', false],
    ]);
    const me = (await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body;
    expect(me.surveyNews).toEqual({ on: true, sound: true, perDay: 3, allPerDay: 1 });
    expect(await rules({ softPerDay: 99, kinds: {} })).toBe(400);
    expect(await rules({ softPerDay: 6, kinds: {} })).toBe(200);
  });
});

describe('the Support Team', () => {
  it('is heard by its name, never says what it wrote, and is read with the chat', async () => {
    const s = await member('ask');
    await as(s, 'POST', '/v1/connect/support/t2o', { clientId: randomUUID(), text: 'Hello?' });
    const chat = (await admin<AdminSupportPage>('GET', 'support')).body.items.find(
      (c) => c.externalUserId === 'demo-t2o-ask',
    )!;
    for (const text of ['Private answer', 'And one more'])
      await admin('POST', `support/${encodeURIComponent(chat.chatId)}/messages`, {
        clientId: randomUUID(),
        text,
      });
    await expect.poll(() => pushes('ask').length).toBe(2);
    expect(pushes('ask')[0]).toMatchObject({ title: 'Support Team', body: 'Sent you a message' });
    const mine = await rows(s);
    expect(mine.map((n) => [n.kind, n.headline])).toEqual([
      ['support_message', 'sent you a message'],
    ]);
    expect(JSON.stringify([mine, pushes('ask'), await news('ask')])).not.toContain('Private');
    // Counted once in the dashboard, as an answer and not again as an update.
    expect((await news('ask')).map((i) => i.kind)).toEqual(['support']);
    await as(s, 'GET', '/v1/connect/support/t2o');
    await expect.poll(async () => !!(await rows(s))[0]!.readAt).toBe(true);
  });

  it('a message to everybody is told once to somebody with two panels', async () => {
    const s = await member('two');
    const n = h.app.get(NotificationsService);
    for (let i = 0; i < 2; i++)
      await n.notifySupport(net, [s.user.userId], { news: true, once: 'demo-b1' });
    expect(pushes('two').map((p) => p.body)).toEqual(['Has news for you']);
    // And the dashboard says the same of a real one, also to somebody who never wrote to the team.
    const r = await admin('POST', 'support-broadcasts', {
      clientId: randomUUID(),
      panels: ['t2o'],
      text: 'Demo news',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await expect
      .poll(async () => (await news('two')).find((i) => i.kind === 'support')?.alert?.text)
      .toBe('has news for you');
  });
});
