import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type Job,
  type PanelLaunchTicket,
  type PanelNetworkSettings,
  type SecurityNotice,
  type Session,
  type TextGuardReport,
} from '@sampledge/contracts';
import { SecurityGate } from '../src/security/security-gate.service.js';
import { api, connect, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Links, numbers and codes between members (docs/safety.md), on every way something can be written. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let key = '';
let a: Session;
let b: Session;
let chat = '';
let opened = 0;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const noticeOf = (r: { body: unknown }) =>
  (r.body as { error?: { details?: { security?: SecurityNotice } } }).error?.details?.security;
const open = async (id: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: new Date().toISOString() },
    },
  });
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
};
const say = (s: Session, text: string) =>
  as(s, 'POST', `/v1/conversations/${chat}/messages`, {
    clientMessageId: uuidv7(),
    conversationId: chat,
    content: { text },
  });
const refused = async (r: Promise<{ status: number; body: unknown }>, what: string) => {
  const x = await r;
  expect(x.status, `${what}: ${JSON.stringify(x.body)}`).toBe(422);
  expect(noticeOf(x), what).toMatchObject({ rule: 'members', ackToken: null });
};
const fine = async (r: Promise<{ status: number; body: unknown }>, what: string) => {
  const x = await r;
  expect(x.status, `${what}: ${JSON.stringify(x.body)}`).toBeLessThan(300);
};

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  h.app.get(SecurityGate).opener = () => {
    opened++;
    return Promise.reject(new Error('no network in tests'));
  };
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  await admin('POST', 'people', {
    people: ['ana', 'bo'].map((id) => ({
      personId: `demo-${id}`,
      displayName: `Demo ${id}`,
      audience: 'adult',
      accounts: [{ panel: 't2o', externalUserId: `demo-${id}` }],
      noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
    })),
  });
  a = await open('ana');
  b = await open('bo');
  const q = await as<ConnectionRequest>(a, 'POST', '/v1/network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  await as<Connection>(b, 'POST', `/v1/network/requests/${q.body.requestId}/respond`, {
    accept: true,
    clientActionId: randomUUID(),
    circle: 'friends',
  });
  const c = await as<Conversation>(a, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [b.user.userId],
  });
  expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
  chat = c.body.conversationId;
}, 60_000);
afterAll(() => h?.close());

describe('unknown links between members', () => {
  it('stops them in a chat, says why, and never opens the website', async () => {
    for (const t of [
      'dekho https://some-new-shop.com/offer',
      'https://bit.ly/abc',
      'free-gift dot com',
      '<script>alert(1)</script>',
    ])
      await refused(say(a, t), t);
    expect(opened).toBe(0);
    await fine(say(a, 'Kal 10:30 baje milte hain 😊'), 'words');
    await fine(say(a, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'trusted website');
  });

  it('lets people share numbers, addresses, codes and their social posts', async () => {
    for (const t of [
      'mera number 9812345678',
      'rahul@gmail.com ya rahul@okaxis',
      'code 482913 hai',
      'https://www.instagram.com/asha.demo/',
      'https://www.facebook.com/share/p/1AbCdEf/',
      'https://www.linkedin.com/in/asha-demo/',
    ])
      await fine(say(a, t), t);
  });

  it('stops them on the live connection and in an edit', async () => {
    const sock = await connect(h, a.accessToken);
    const r = (await sock.emitWithAck('message:send', {
      conversationId: chat,
      clientMessageId: uuidv7(),
      content: { text: 'evil.com' },
    } as never)) as { ok: boolean; error?: { code: string } };
    sock.close();
    expect(r).toMatchObject({ ok: false, error: { code: 'SECURITY_BLOCKED' } });
    const m = await as<{ message: { messageId: string } }>(
      a,
      'POST',
      `/v1/conversations/${chat}/messages`,
      { clientMessageId: uuidv7(), conversationId: chat, content: { text: 'hello' } },
    );
    await refused(
      as(a, 'PATCH', `/v1/messages/${m.body.message.messageId}`, {
        content: { text: 'hello evil.com' },
      }),
      'edit',
    );
  });

  it('stops them in a status, a profile, a game name and a calendar event with guests', async () => {
    await refused(
      as(a, 'POST', '/v1/network/statuses', {
        clientStatusId: uuidv7(),
        kind: 'text',
        text: 'Join evil.com',
      }),
      'status',
    );
    await refused(as(a, 'PATCH', '/v1/network/me', { headline: 'See evil.com' }), 'headline');
    await refused(as(a, 'PATCH', '/v1/me/profile/full', { bio: 'www.evil.com' }), 'bio');
    await refused(as(a, 'PATCH', '/v1/me/profile/full', { displayName: 'Evil.com' }), 'name');
    await refused(
      as(a, 'PATCH', '/v1/me/basics', { values: { hobbies: 'evil.com' } }),
      'basic information',
    );
    await refused(as(a, 'PUT', '/v1/games/me/name', { name: 'evil.com' }), 'game name');
    const event = {
      title: 'Zoom call https://zoom.example.com/j/1',
      type: 'meeting',
      allDay: false,
      date: '2027-01-05',
      time: '10:00',
      timeZone: 'Asia/Kolkata',
    };
    const eventId = uuidv7();
    await fine(as(a, 'POST', '/v1/calendy/events', { ...event, eventId }), 'own event');
    await refused(
      as(a, 'POST', '/v1/calendy/events', {
        ...event,
        eventId: uuidv7(),
        guestIds: [b.user.userId],
      }),
      'event with a guest',
    );
    await refused(
      as(a, 'PATCH', `/v1/calendy/events/${eventId}`, { guestIds: [b.user.userId] }),
      'a guest added later',
    );
  });

  it('stops them in jobs, comments and applications, and nothing else', async () => {
    const job = {
      title: 'Demo field interviewer',
      company: 'Demo Research',
      type: 'full_time',
      mode: 'onsite',
      country: 'IN',
      state: 'Delhi',
      city: 'Delhi',
      experience: 'any',
      openings: 1,
      skills: ['Interviews'],
      salary: null,
      description: 'Demo job. Visit people at home and ask them our questions.',
      deadline: new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10),
    };
    const bad = `${job.description} Apply on evil.com.`;
    await refused(as(a, 'POST', '/v1/jobs', { ...job, description: bad }), 'description');
    await refused(as(a, 'POST', '/v1/jobs', { ...job, company: 'evil.com' }), 'company');
    const j = await as<Job>(a, 'POST', '/v1/jobs', job);
    expect(j.status, JSON.stringify(j.body)).toBeLessThan(300);
    const at = `/v1/jobs/${j.body.jobId}`;
    await refused(as(b, 'POST', `${at}/comments`, { text: 'See evil.com' }), 'comment');
    await fine(as(b, 'POST', `${at}/comments`, { text: 'Call me 9812345678' }), 'comment');
    await refused(as(b, 'POST', `${at}/apply`, { note: 'My work: evil.com/me' }), 'application');
    const applied = await as<{ applicationId: string }>(b, 'POST', `${at}/apply`, {
      note: 'Please call me on 9812345678 or rahul@example.com',
    });
    expect(applied.status, JSON.stringify(applied.body)).toBeLessThan(300);
    const to = `/v1/jobs/applications/${applied.body.applicationId}/messages`;
    await refused(as(a, 'POST', to, { text: 'Fill in evil.com/form' }), 'message');
    await fine(as(a, 'POST', to, { text: 'Our number is 011 2345 6789' }), 'phone');
  });

  it('leaves the support team’s chat alone', async () => {
    const r = await as(a, 'POST', '/v1/connect/support/t2o', {
      text: 'This site https://evil.com asked me for 482913, my number is 9812345678',
      clientId: uuidv7(),
    });
    expect(noticeOf(r)?.rule).toBeUndefined();
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  });

  it('leaves a company’s own workspace alone', async () => {
    const reg = await registerTenant(h, 'Demo Works');
    const r = await as(reg.session, 'PATCH', '/v1/me/profile', { bio: 'example.org, 9812345678' });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  });

  it('is run by MADP: numbers without the words, trusted websites and the switch', async () => {
    const r = await admin<TextGuardReport>('GET', 'text-guard');
    expect(r.body.byKind.link).toBeGreaterThan(3);
    expect(r.body.people[0]).toMatchObject({ personId: 'demo-ana', name: 'Demo ana' });
    expect(JSON.stringify(r.body)).not.toMatch(/9812345678|evil/);

    const set = (textGuard: unknown) =>
      admin<PanelNetworkSettings>('PATCH', 'settings', { textGuard });
    expect((await set({ enabled: true, trusted: ['not a site'] })).status).toBe(400);
    const s = await set({ enabled: true, trusted: ['https://www.Some-New-Shop.com/x'] });
    expect(s.body.textGuard.trusted).toEqual(['some-new-shop.com']);
    await fine(say(a, 'https://some-new-shop.com/offer'), 'now trusted');
    await refused(say(a, 'https://youtube.com'), 'not trusted any more');
    await set({ enabled: false, trusted: [] });
    await fine(say(a, 'dekho evil.com'), 'switched off');
  });
});
