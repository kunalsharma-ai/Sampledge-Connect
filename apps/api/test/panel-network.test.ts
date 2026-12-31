import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  type SendMessageAck,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type AdminGrievance,
  type AdminGrievancePage,
  type Grievance,
  type DiscoverPage,
  type Message,
  type MyConnect,
  type MyEntitlements,
  type PanelLaunchTicket,
  type PanelNews,
  type PanelPushState,
  type PanelCountryChecks,
  type PanelNetworkCounts,
  type PanelPersonInput,
  type ConnectPeoplePage,
  type MyNetworkProfile,
  type MySpaceSummary,
  type PeopleShelves,
  type ProvisionResult,
  type RichProfile,
  type Session,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { api, connect, device, startHarness, type Harness } from './harness.js';
import { PanelNetworkService } from '../src/panel-network/panel-network.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { PushProviders } from '../src/push/push-provider.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { countryOfIp } from '../src/panel-network/ip-country.js';
import { PanelStore } from '../src/panel-network/panel-store.js';

/**
 * Connect for the members of MADP's panels (docs/panel-network.md): one account per person, opened
 * from a panel without signing up, messages only between connected people, 1 MB files, no calls, and
 * nothing for teens until MADP switches them on, and then a small side without other people.
 */
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
let h: Harness;
const keys: Record<string, string> = {};

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });

const person = (id: string, over: Partial<PanelPersonInput> = {}): PanelPersonInput => ({
  personId: `demo-${id}`,
  displayName: `Demo ${id}`,
  audience: 'adult',
  accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const provision = async (...people: unknown[]) => {
  const r = await admin<ProvisionResult>('POST', 'people', { people });
  expect(r.status).toBe(200);
  return r.body.outcomes;
};
const launch = (panel: string, externalUserId: string, over: object = { terms: AGREED }) =>
  api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: keys[panel],
    body: { externalUserId, ...over },
  });
const open = async (panel: string, externalUserId: string, over?: object): Promise<Session> => {
  const t = await launch(panel, externalUserId, over);
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return s.body;
};
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const ask = (from: Session, to: Session, message = '') =>
  as<ConnectionRequest>(from, 'POST', '/v1/network/requests', {
    toUserId: to.user.userId,
    circle: 'friends',
    message,
    clientActionId: randomUUID(),
  });
const reasonOf = (r: { body: unknown }) =>
  (r.body as { error?: { details?: { reason?: string } } }).error?.details?.reason;
const dm = (from: Session, to: Session) =>
  as<Conversation>(from, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [to.user.userId],
  });
const say = (from: Session, conversationId: string, text: string) =>
  as(from, 'POST', `/v1/conversations/${conversationId}/messages`, {
    clientMessageId: uuidv7(),
    conversationId,
    content: { text },
  });

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  expect((await admin('PATCH', 'settings', { enabled: true })).status).toBe(200);
  for (const [id, listing] of [
    ['t2o', 'notice'],
    ['mfr', 'notice'],
    ['mho', 'join'],
  ] as const) {
    const p = await admin('PUT', `panels/${id}`, {
      name: id.toUpperCase(),
      origins: [`https://${id}.example.invalid`],
      enabled: true,
      listing,
    });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    keys[id] = (await admin<{ key: string }>('POST', `panels/${id}/key`)).body.key;
  }
}, 60_000);
afterAll(() => h?.close());

describe('keys and routes', () => {
  it('lets only MADP administer, and only a panel open its own members', async () => {
    const wrong = await api(h, 'GET', '/v1/panel-network/admin/settings', { token: keys.t2o });
    expect(wrong.status).toBe(401);
    expect((await api(h, 'GET', '/v1/panel-network/admin/settings')).status).toBe(401);
    await provision(person('own', { accounts: [{ panel: 'mfr', externalUserId: 'demo-own' }] }));
    expect((await launch('t2o', 'demo-own')).status).toBe(404);
    expect((await launch('mfr', 'demo-own')).status).toBe(200);
    const madp = await api(h, 'POST', '/v1/panel-network/launch', {
      token: MADP,
      body: { externalUserId: 'demo-own' },
    });
    expect(madp.status).toBe(401);
  });
  it('gives members nothing but their own routes, whatever else SampConnect has', async () => {
    await provision(person('own', { accounts: [{ panel: 'mfr', externalUserId: 'demo-own' }] }));
    const s = await open('mfr', 'demo-own');
    for (const p of [
      '/v1/network/status-lists',
      '/v1/network/communities',
      '/v1/posts',
      '/v1/contacts',
      '/v1/network/invites',
      '/v1/platform/partners',
      '/v1/calls/config',
    ])
      expect((await as(s, 'GET', p)).status, p).toBe(404);
  });
  it('may be shown inside the panels', async () => {
    const r = await api<{ origins: string[] }>(h, 'GET', '/v1/public/embed-origins');
    expect(r.body.origins).toContain('https://mho.example.invalid');
  });
});

describe('one person, one account', () => {
  it('gives the same account when repeated, on every panel, even at the same moment', async () => {
    const p = person('same', {
      accounts: [
        { panel: 't2o', externalUserId: 'demo-same-a' },
        { panel: 'mho', externalUserId: 'demo-same-b' },
      ],
    });
    const both = await Promise.all([provision(p), provision(p), provision(p)]);
    for (const [o] of both) expect(o).toMatchObject({ error: null, state: 'listed' });
    expect((await provision(p))[0]!.result).toBe('unchanged');
    const [a, b] = [await open('t2o', 'demo-same-a'), await open('mho', 'demo-same-b')];
    expect(a.user.userId).toBe(b.user.userId);
    const net = await h.app.get(NetworkTenant).scoped();
    expect(await net.network_profiles.countDocuments({ displayName: 'Demo same' })).toBe(1);
    expect(await net.users.countDocuments({ displayName: 'Demo same' })).toBe(1);
  });
  it('counts without writing in a dry run, and reports a bad row without stopping the rest', async () => {
    const dry = await admin<ProvisionResult>('POST', 'people', {
      people: [person('dry')],
      dryRun: true,
    });
    expect(dry.body.outcomes[0]).toMatchObject({ result: 'created', state: 'listed' });
    expect((await launch('t2o', 'demo-t2o-dry')).status).toBe(404);
    const out = await provision({ personId: 'demo-bad' }, person('good'), {
      ...person('unknown'),
      accounts: [{ panel: 'nope', externalUserId: 'x' }],
    });
    expect(out.map((o) => o.result)).toEqual(['failed', 'created', 'failed']);
  });
  it('carries the account over when MADP merges two people', async () => {
    await provision(
      person('m1', { accounts: [{ panel: 't2o', externalUserId: 'demo-m1' }] }),
      person('m2', { accounts: [{ panel: 'mfr', externalUserId: 'demo-m2' }] }),
    );
    const first = await open('t2o', 'demo-m1');
    const second = await open('mfr', 'demo-m2');
    const accounts = [
      { panel: 't2o', externalUserId: 'demo-m1' },
      { panel: 'mfr', externalUserId: 'demo-m2' },
    ];
    // Into one that exists: the other account closes and its open screens end.
    const [o] = await provision(person('m1', { accounts, mergedFrom: ['demo-m2'] }));
    expect(o!.movedFrom).toEqual(['demo-m2']);
    expect((await open('mfr', 'demo-m2')).user.userId).toBe(first.user.userId);
    expect((await as(second, 'GET', '/v1/network/me')).status).toBe(401);
    // Into a new person: the account goes along.
    await provision(person('m3', { accounts, mergedFrom: ['demo-m1'] }));
    expect((await open('t2o', 'demo-m1')).user.userId).toBe(first.user.userId);
  });
});

describe('somebody at the door before MADP made the account', () => {
  type Knocks = { knocks: { panel: string; externalUserId: string; state: string }[] };
  const reason = async (id: string) => {
    const r = await launch('t2o', id);
    expect(r.status).toBe(404);
    return (r.body as unknown as { error: { details: { reason: string } } }).error.details.reason;
  };
  const waiting = async () => (await admin<Knocks>('GET', 'knocks')).body.knocks;

  it('is told to MADP once, and comes in as soon as the account is there', async () => {
    expect(await reason('demo-t2o-early')).toBe('not_ready');
    expect(await reason('demo-t2o-early')).toBe('not_ready');
    expect((await waiting()).filter((k) => k.externalUserId === 'demo-t2o-early')).toMatchObject([
      { panel: 't2o', state: 'missing' },
    ]);
    await provision(person('early'));
    expect((await launch('t2o', 'demo-t2o-early')).status).toBe(200);
    expect((await waiting()).some((k) => k.externalUserId === 'demo-t2o-early')).toBe(false);
  });
  it('hears why when MADP makes no account', async () => {
    await reason('demo-t2o-young');
    const said = await admin('POST', 'knocks/answers', {
      answers: [{ panel: 't2o', externalUserId: 'demo-t2o-young', reason: 'held' }],
    });
    expect(said.body).toEqual({ answered: 1 });
    expect(await reason('demo-t2o-young')).toBe('held');
    expect((await waiting()).some((k) => k.externalUserId === 'demo-t2o-young')).toBe(false);
  });
  it('is asked about only with MADP’s key', async () => {
    expect(
      (await api(h, 'GET', '/v1/panel-network/admin/knocks', { token: keys.t2o })).status,
    ).toBe(401);
  });
});

describe('who can be found', () => {
  let me: Session;
  const found = async (q: string) => {
    const r = await as<DiscoverPage>(me, 'GET', `/v1/network/discover?q=${q}`);
    expect(r.status).toBe(200);
    return r.body.items.length;
  };
  beforeAll(async () => {
    await provision(person('viewer'));
    me = await open('t2o', 'demo-t2o-viewer');
  });
  it('lists by notice where allowed, by joining elsewhere, and never gives the panel away', async () => {
    await provision(
      person('noticed', { displayName: 'Noticed Demo' }),
      person('early', { displayName: 'Early Demo', noticeAt: new Date().toISOString() }),
      person('health', {
        displayName: 'Healthy Demo',
        accounts: [{ panel: 'mho', externalUserId: 'demo-health' }],
      }),
    );
    expect(await found('Noticed')).toBe(1);
    expect(await found('Early')).toBe(0);
    expect(await found('Healthy')).toBe(0);
    const s = await open('mho', 'demo-health');
    expect((await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body.state).toBe('waiting');
    expect((await as(s, 'GET', '/v1/network/discover?q=Demo')).status).toBe(403);
    expect((await as<MyConnect>(s, 'POST', '/v1/panel-network/me/join')).body.state).toBe('listed');
    const card = await as(me, 'GET', '/v1/network/discover?q=Healthy');
    expect((card.body as unknown as DiscoverPage).items).toHaveLength(1);
    const own = await as(s, 'GET', '/v1/me');
    for (const text of [card, own].map((x) => JSON.stringify(x.body).toLowerCase()))
      expect(text).not.toMatch(/mho|demo-health/);
    expect(JSON.stringify(card.body)).not.toContain('panel');
    // And out again.
    expect((await as<MyConnect>(s, 'POST', '/v1/panel-network/me/leave')).body.state).toBe('left');
    expect(await found('Healthy')).toBe(0);
  });
  it('takes an opt-out and a suspension in MADP at once', async () => {
    await provision(person('goes', { displayName: 'Goes Demo' }));
    expect(await found('Goes')).toBe(1);
    await provision(
      person('goes', { displayName: 'Goes Demo', optedOutAt: new Date().toISOString() }),
    );
    expect(await found('Goes')).toBe(0);
    await provision(person('rude', { displayName: 'Rude Demo' }));
    const rude = await open('t2o', 'demo-t2o-rude');
    await admin('POST', 'people/demo-rude/suspend', { reason: 'Reported by members' });
    expect(await found('Rude')).toBe(0);
    expect((await as(rude, 'GET', '/v1/network/me')).status).toBe(401);
    expect((await launch('t2o', 'demo-t2o-rude')).status).toBe(403);
    await admin('POST', 'people/demo-rude/restore');
    expect(await found('Rude')).toBe(1);
  });
});

describe('messages', () => {
  let a: Session, b: Session, c: Session;
  beforeAll(async () => {
    await provision(
      person('anna'),
      person('ben', { accounts: [{ panel: 'mfr', externalUserId: 'demo-ben' }] }),
      person('cara'),
    );
    a = await open('t2o', 'demo-t2o-anna');
    b = await open('mfr', 'demo-ben');
    c = await open('t2o', 'demo-t2o-cara');
  });
  it('need an accepted connection: not a follow, not a request that is waiting', async () => {
    expect((await dm(a, b)).status).toBe(403);
    // Following each other opens no chat.
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const)
      expect(
        (await as(from, 'PUT', `/v1/network/follows/user/${to.user.userId}`)).status,
      ).toBeLessThan(300);
    expect((await dm(b, a)).status).toBe(403);
    expect((await dm(a, b)).status).toBe(403);
    const r = await ask(a, b, 'please read this note');
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    // A note would be a message before the yes.
    expect(r.body.message ?? '').toBe('');
    expect((await dm(a, b)).status).toBe(403);
    expect((await dm(b, a)).status).toBe(403);
    const yes = await as<Connection>(
      b,
      'POST',
      `/v1/network/requests/${r.body.requestId}/respond`,
      {
        accept: true,
        clientActionId: randomUUID(),
        circle: 'friends',
      },
    );
    expect(yes.status, JSON.stringify(yes.body)).toBe(200);
    const chat = await dm(a, b);
    expect(chat.status, JSON.stringify(chat.body)).toBeLessThan(300);
    expect((await say(a, chat.body.conversationId, 'hello')).status).toBeLessThan(300);
    expect((await say(b, chat.body.conversationId, 'hi 👋')).status).toBeLessThan(300);

    // Also over the live connection, and not for a third person.
    const sock = await connect(h, a.accessToken);
    const sent = await sock.emitWithAck('message:send', {
      conversationId: chat.body.conversationId,
      clientMessageId: uuidv7(),
      content: { text: 'live' },
    } as never);
    expect(sent.ok, JSON.stringify(sent)).toBe(true);
    expect((await say(c, chat.body.conversationId, 'x')).status).toBeGreaterThanOrEqual(400);

    // Removing the connection closes the chat for both, on both ways in.
    await as(a, 'DELETE', `/v1/network/connections/${b.user.userId}`);
    expect((await say(b, chat.body.conversationId, 'still there?')).status).toBe(403);
    const late = await sock.emitWithAck('message:send', {
      conversationId: chat.body.conversationId,
      clientMessageId: uuidv7(),
      content: { text: 'late' },
    } as never);
    expect(late.ok).toBe(false);
    sock.close();
  });
  it('put connections on the radar of My Space, without colleagues or a panel', async () => {
    await provision(
      person('sky'),
      person('star', { accounts: [{ panel: 'mfr', externalUserId: 'demo-star' }] }),
    );
    const [x, y] = [await open('t2o', 'demo-t2o-sky'), await open('mfr', 'demo-star')];
    const asked = await ask(x, y);
    const path = `/v1/network/requests/${asked.body.requestId}/respond`;
    const yes = { accept: true, clientActionId: randomUUID(), circle: 'friends' };
    expect((await as(y, 'POST', path, yes)).status).toBeLessThan(300);
    const s = await as<MySpaceSummary>(x, 'GET', '/v1/network/myspace');
    expect(s.status).toBe(200);
    const { radar } = s.body;
    // Both came from panels, and more members did: only the connection is around, nothing says from where.
    expect(radar.people).toHaveLength(1);
    expect(radar.people[0]).toMatchObject({
      person: { userId: y.user.userId },
      ring: 1,
      rels: ['friend'],
      active: { what: 'connect' },
    });
    expect(radar.totals).toMatchObject({ all: 1, active: 1, friend: 1, colleague: 0 });
    expect(JSON.stringify(radar)).not.toMatch(/t2o|mfr|mho|panel/i);
  });
  it('carry no file, picture or GIF, whichever way it is tried', async () => {
    const r = await ask(a, c);
    await as(c, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
      accept: true,
      clientActionId: randomUUID(),
      circle: 'friends',
    });
    const conversationId = (await dm(a, c)).body.conversationId;
    const file = { conversationId, fileName: 'a.txt', mimeType: 'text/plain', sizeBytes: 10 };
    expect((await as(a, 'POST', '/v1/uploads', file)).status).toBe(404);
    const send = (extra: object) =>
      as<{ error?: { details?: { reason?: string } } }>(
        a,
        'POST',
        `/v1/conversations/${conversationId}/messages`,
        { clientMessageId: uuidv7(), conversationId, content: { text: 'look' }, ...extra },
      );
    const extras: object[] = [
      { attachmentIds: ['0123456789abcdef01234567'] },
      { gif: { source: 'library', gifId: '0123456789abcdef01234567' } },
    ];
    for (const x of extras) expect((await send(x)).status, JSON.stringify(x)).toBeGreaterThan(399);
    expect((await send(extras[0]!)).body.error?.details?.reason).toBe('no_files');
    const sock = await connect(h, a.accessToken);
    const live = await sock.emitWithAck('message:send', {
      conversationId,
      clientMessageId: uuidv7(),
      content: { text: 'look' },
      attachmentIds: ['0123456789abcdef01234567'],
    } as never);
    expect(live.ok).toBe(false);
    sock.close();
    expect((await send({ content: { text: 'Hello 😊 https://example.com' } })).status).toBeLessThan(
      300,
    );
    // Every other upload stays under 1 MB, profile pictures included.
    const avatar = await fetch(`${h.url}/v1/me/avatar`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${a.accessToken}`, 'content-type': 'image/png' },
      body: Buffer.alloc(1024 * 1024 + 1),
    }).then(
      (x) => x.status,
      () => 413,
    );
    expect(avatar).toBe(413);
  });
  it('can be stickers, greeting cards, polls and games, only between connections', async () => {
    const conversationId = (await dm(a, c)).body.conversationId;
    const send = (extra: object) =>
      as<{ message?: { metadata?: Record<string, unknown> } }>(
        a,
        'POST',
        `/v1/conversations/${conversationId}/messages`,
        { clientMessageId: uuidv7(), conversationId, content: { text: 'For you' }, ...extra },
      );
    const sticker = await send({ sticker: { id: 'hello' } });
    expect(sticker.status, JSON.stringify(sticker.body)).toBeLessThan(300);
    const card = { occasionId: 'birthday', styleId: 'radiant', title: 'Happy birthday', to: null };
    const greeting = await send({ greeting: card });
    expect(greeting.status, JSON.stringify(greeting.body)).toBeLessThan(300);

    const ask = { question: 'Tea or coffee?', options: ['Tea', 'Coffee'] };
    const poll = await as<Message>(a, 'POST', `/v1/conversations/${conversationId}/polls`, {
      ...ask,
      clientMessageId: uuidv7(),
    });
    expect(poll.status, JSON.stringify(poll.body)).toBeLessThan(300);
    const vote = await as<Message>(c, 'PUT', `/v1/messages/${poll.body.messageId}/poll/vote`, {
      optionIds: [poll.body.poll!.options[0]!.optionId],
    });
    expect(vote.body.poll?.totalVoters, JSON.stringify(vote.body)).toBe(1);

    const game = await as<Message>(a, 'POST', `/v1/conversations/${conversationId}/games`, {
      clientMessageId: uuidv7(),
      kind: 'tictactoe',
    });
    expect(game.status, JSON.stringify(game.body)).toBeLessThan(300);

    // Not in a chat of other people.
    for (const what of ['polls', 'games'])
      expect(
        (
          await as(b, 'POST', `/v1/conversations/${conversationId}/${what}`, {
            ...ask,
            kind: 'tictactoe',
            clientMessageId: uuidv7(),
          })
        ).status,
      ).toBeGreaterThan(399);
  });
  it('look as each member likes; a look for both is never a picture', async () => {
    const conversationId = (await dm(a, c)).body.conversationId;
    const chat = `/v1/me/chat-theme/chats/${conversationId}`;
    expect((await as(a, 'PUT', chat, { themeId: 'solid-sky' })).status).toBeLessThan(500);
    const img = await fetch(`${h.url}/v1/me/chat-theme-images`, {
      method: 'POST',
      headers: { authorization: `Bearer ${a.accessToken}`, 'content-type': 'image/png' },
      body: new Uint8Array(PNG),
    });
    const { imageId } = (await img.json()) as { imageId: string };
    expect(img.status, imageId).toBeLessThan(300);
    const background = { kind: 'image', imageId };
    const mine = await as(a, 'PUT', '/v1/me/chat-themes/demotheme1', {
      name: 'My photo',
      background,
      bubbles: {},
    });
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    expect((await as(a, 'PUT', chat, { themeId: 'my:demotheme1' })).status).toBe(200);
    // Themes of one's own also for the chat with the Support Team.
    const team = '/v1/me/chat-theme/chats/support-t2o';
    expect((await as(a, 'PUT', team, { themeId: 'my:demotheme1' })).status).toBe(200);
    expect((await as(a, 'GET', '/v1/me/zone-themes')).status).toBe(200);

    const both = (theme: object | null) =>
      as<{ error?: { details?: { reason?: string } } }>(
        a,
        'PUT',
        `/v1/conversations/${conversationId}/theme`,
        { theme },
      );
    const refused = await both({ name: 'My photo', background, bubbles: {} });
    expect(refused.status).toBe(403);
    expect(refused.body.error?.details?.reason).toBe('no_files');
    const ok = await both({
      name: 'Blue',
      background: { kind: 'solid', color: '#DCEBFF' },
      bubbles: {},
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const theirs = await as<Conversation>(c, 'GET', `/v1/conversations/${conversationId}`);
    expect(theirs.body.sharedTheme?.name).toBe('Blue');
    expect((await as(a, 'PUT', `/v1/conversations/${conversationId}/background`, {})).status).toBe(
      404,
    );
  });
  it('have every look and their own reminders, and no plan', async () => {
    const look = { palette: 'royal', mode: 'dark', appIcon: 'gold', font: 'lora' };
    const put = await as(a, 'PUT', '/v1/me/appearance', look);
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const conversationId = (await dm(a, c)).body.conversationId;
    const said = await as<SendMessageAck>(
      a,
      'POST',
      `/v1/conversations/${conversationId}/messages`,
      {
        clientMessageId: uuidv7(),
        conversationId,
        content: { text: 'Call me tomorrow' },
        attachmentIds: [],
      },
    );
    const note = await as(a, 'POST', '/v1/reminders', {
      clientReminderId: uuidv7(),
      messageId: said.body.message.messageId,
      remindAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(note.status, JSON.stringify(note.body)).toBeLessThan(300);
  });
  it('can be downloaded by the two people in the chat, and by nobody else', async () => {
    const conversationId = (await dm(a, c)).body.conversationId;
    expect((await say(a, conversationId, 'Kept for both')).status).toBeLessThan(300);
    const said = await say(a, conversationId, 'Gone for Cara');
    const messageId = (said.body as unknown as { message: Message }).message.messageId;
    const gone = await as(c, 'POST', '/v1/messages/delete', {
      messageIds: [messageId],
      scope: 'me',
    });
    expect(gone.status, JSON.stringify(gone.body)).toBeLessThan(300);
    const path = `/v1/conversations/${conversationId}/export`;
    const text = async (s: Session) => {
      const r = await fetch(h.url + path, {
        method: 'POST',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ format: 'txt' }),
      });
      return { status: r.status, body: await r.text() };
    };
    for (const s of [a, c])
      expect((await as(s, 'GET', path)).body).toMatchObject({ allowed: true, policy: 'members' });
    const [anna, cara, ben] = await Promise.all([text(a), text(c), text(b)]);
    expect([anna.status, cara.status]).toEqual([200, 200]);
    expect(anna.body).toContain('Demo anna: Kept for both');
    expect(anna.body).toContain('Gone for Cara');
    expect(cara.body).toContain('Demo anna: Kept for both');
    expect(cara.body).not.toContain('Gone for Cara');
    expect(ben.status).toBe(404);
    expect((await as(b, 'GET', path)).status).toBe(404);
    const tenantId = await h.app.get(NetworkTenant).id();
    const log = await h.app
      .get(TenantDb)
      .for(tenantId)
      .audit_logs.find({ action: 'conversation.export', 'target.id': conversationId } as never)
      .toArray();
    expect(log.map((l) => l.actorId).sort()).toEqual([a.user.userId, c.user.userId].sort());
  });
  it('have no calls anywhere', async () => {
    const conversationId = (await dm(a, c)).body.conversationId;
    expect((await as(a, 'POST', `/v1/conversations/${conversationId}/calls`, {})).status).toBe(404);
    expect((await as(a, 'GET', '/v1/calls/config')).status).toBe(404);
    const e = (await as<MyEntitlements>(a, 'GET', '/v1/me/entitlements')).body;
    expect(e.features['calls.voice']).toMatchObject({ access: 'off', hidden: true });
    expect(e.features['calls.video']).toMatchObject({ access: 'off', hidden: true });
  });
  it('stop when MADP switches them off', async () => {
    const conversationId = (await dm(a, c)).body.conversationId;
    await admin('PATCH', 'settings', { messaging: false });
    expect((await say(a, conversationId, 'x')).status).toBe(403);
    await admin('PATCH', 'settings', { messaging: true, sectionsOff: ['network'] });
    expect((await as(a, 'GET', '/v1/network/discover?q=Demo')).status).toBe(403);
    await admin('PATCH', 'settings', { sectionsOff: [] });
    expect((await say(a, conversationId, 'x')).status).toBeLessThan(300);
  });
});

describe('the terms of the network', () => {
  it('close everything but the terms and the Support Team until they are accepted', async () => {
    await provision(person('nora'), person('otto'));
    const s = await open('t2o', 'demo-t2o-nora', {});
    const me = (await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body;
    expect(me.terms).toEqual({ accepted: false, version: SAM_TERMS_VERSION, at: null });
    for (const p of ['/v1/network/suggestions', '/v1/conversations', '/v1/network/me'])
      expect([p, reasonOf(await as(s, 'GET', p))]).toEqual([p, 'terms']);
    expect(reasonOf(await as(s, 'POST', '/v1/panel-network/me/join'))).toBe('terms');
    await expect(connect(h, s.accessToken)).rejects.toThrow();
    expect((await as(s, 'GET', '/v1/connect/support')).status).toBe(200);

    const yes = (body: object) => as<MyConnect>(s, 'POST', '/v1/panel-network/me/terms', body);
    expect((await yes({ version: SAM_TERMS_VERSION })).status).toBe(400);
    expect((await yes({ version: SAM_TERMS_VERSION, accepted: false })).status).toBe(400);
    expect((await yes({ version: '2020-01-01', accepted: true })).status).toBe(409);
    const ok = await yes({ version: SAM_TERMS_VERSION, accepted: true });
    expect(ok.body.terms).toMatchObject({ accepted: true, at: expect.any(String) });
    expect((await as(s, 'GET', '/v1/network/suggestions')).status).toBe(200);
  });
  it('are taken over from the panel’s sign-up, but only the version that counts', async () => {
    const old = { version: '2020-01-01', acceptedAt: AGREED.acceptedAt };
    const s = await open('t2o', 'demo-t2o-otto', { terms: old });
    expect((await as(s, 'GET', '/v1/network/suggestions')).status).toBe(403);
    await open('t2o', 'demo-t2o-otto', { terms: AGREED });
    const me = (await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body;
    expect(me.terms).toEqual({
      accepted: true,
      version: SAM_TERMS_VERSION,
      at: AGREED.acceptedAt,
    });
    expect((await as(s, 'GET', '/v1/network/suggestions')).status).toBe(200);
  });
  it('are the only step: agreeing is joining, on every panel', async () => {
    const mho = (id: string) => ({
      accounts: [{ panel: 'mho', externalUserId: `demo-mho-${id}` }],
    });
    const now = { noticeAt: null };
    await provision(
      person('fresh', now),
      person('asked', { ...now, ...mho('asked') }),
      person('older', now),
      person('gone', now),
    );
    const me = async (s: Session) => (await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body;
    const yes = (s: Session, join?: boolean) =>
      as<MyConnect>(s, 'POST', '/v1/panel-network/me/terms', {
        version: SAM_TERMS_VERSION,
        accepted: true,
        ...(join === undefined ? {} : { join }),
      });
    for (const [panel, id] of [
      ['t2o', 'demo-t2o-fresh'],
      ['mho', 'demo-mho-asked'],
    ] as const) {
      const s = await open(panel, id, {});
      expect((await me(s)).state).toBe('waiting');
      expect((await yes(s, true)).body).toMatchObject({
        state: 'listed',
        terms: { accepted: true },
      });
      expect((await as(s, 'GET', '/v1/connect/people')).status).toBe(200);
    }
    // A page from before this change did not say that it joins.
    expect((await yes(await open('t2o', 'demo-t2o-older', {}))).body.state).toBe('waiting');
    // Who left is not taken back by agreeing to a newer text.
    const gone = await open('t2o', 'demo-t2o-gone', {});
    await as(gone, 'POST', '/v1/panel-network/me/leave');
    expect((await yes(gone, true)).body.state).toBe('left');
  });
  it('agreed at sign-up: opening joins where members are listed, a health panel still asks', async () => {
    const state = async (s: Session) =>
      (await as<MyConnect>(s, 'GET', '/v1/panel-network/me')).body.state;
    await provision(
      person('sign', { noticeAt: null }),
      person('seen', { noticeAt: null }),
      person('no', { noticeAt: null, optedOutAt: new Date().toISOString() }),
      person('care', {
        noticeAt: null,
        accounts: [{ panel: 'mho', externalUserId: 'demo-mho-care' }],
      }),
    );
    expect(await state(await open('t2o', 'demo-t2o-sign'))).toBe('listed');
    expect(await state(await open('mho', 'demo-mho-care'))).toBe('waiting');
    expect(await state(await open('t2o', 'demo-t2o-no'))).toBe('left');
    // Came in before and did not join: opening it again decides nothing.
    await open('t2o', 'demo-t2o-seen', {});
    expect(await state(await open('t2o', 'demo-t2o-seen'))).toBe('waiting');
  });
  it('ignore a section that is gone, from an older panel or MADP', async () => {
    const t = await launch('t2o', 'demo-t2o-otto', { section: 'vibe' });
    expect(t.status).toBe(200);
    expect(t.body.url).not.toContain('s=');
    const r = await admin<{ sectionsOff: string[] }>('PATCH', 'settings', {
      sectionsOff: ['live', 'vibe'],
    });
    expect(r.status).toBe(200);
    expect(r.body.sectionsOff).toEqual([]);
  });
});

describe('deactivating and deleting', () => {
  let gus: Session, ida: Session, chat: string;
  beforeAll(async () => {
    await provision(person('gus'), person('ida'));
    gus = await open('t2o', 'demo-t2o-gus');
    ida = await open('t2o', 'demo-t2o-ida');
    const r = await ask(gus, ida);
    await as(ida, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
      accept: true,
      clientActionId: randomUUID(),
      circle: 'friends',
    });
    chat = (await dm(gus, ida)).body.conversationId;
    await say(gus, chat, 'Nice to meet you');
  });
  const found = async (q: string) =>
    JSON.stringify((await as(ida, 'GET', `/v1/connect/people?q=${q}`)).body);

  it('deactivate hides, stops messages, and can be taken back', async () => {
    expect(await found('gus')).toContain('Demo gus');
    expect((await as(gus, 'POST', '/v1/panel-network/me/leave')).status).toBe(200);
    expect(await found('gus')).not.toContain('Demo gus');
    expect((await say(ida, chat, 'hello?')).status).toBe(403);
    expect((await as(gus, 'POST', '/v1/panel-network/me/join')).status).toBe(200);
    expect((await say(ida, chat, 'hello again')).status).toBeLessThan(300);
  });
  it('delete needs the word, removes the account and leaves messages to who got them', async () => {
    const del = (body: object) =>
      as<{ deleted: boolean }>(gus, 'POST', '/v1/panel-network/me/delete', body);
    expect((await del({})).status).toBe(400);
    expect((await del({ confirm: 'yes' })).status).toBe(400);
    const r = await del({ confirm: 'DELETE' });
    expect(r.body, JSON.stringify(r.body)).toEqual({ deleted: true });
    expect((await as(gus, 'GET', '/v1/panel-network/me')).status).toBe(401);
    expect(await found('gus')).not.toContain('Demo gus');
    expect((await as<Connection[]>(ida, 'GET', '/v1/network/connections')).body).toHaveLength(0);
    expect((await say(ida, chat, 'x')).status).toBeGreaterThanOrEqual(400);
    const kept = await as<{ content: { text: string } }[]>(
      ida,
      'GET',
      `/v1/conversations/${chat}/messages`,
    );
    expect(kept.body.map((m) => m.content.text)).toContain('Nice to meet you');
    const users = JSON.stringify((await as(ida, 'GET', '/v1/users')).body);
    expect(users).not.toContain('Demo gus');
  });
  it('is not undone by MADP, only by the person', async () => {
    const again = await provision(person('gus'));
    expect(again[0]).toMatchObject({ result: 'unchanged', state: 'off' });
    const no = await launch('t2o', 'demo-t2o-gus');
    expect([no.status, reasonOf(no)]).toEqual([403, 'deleted']);
    const start = await launch('t2o', 'demo-t2o-gus', { startAgain: true });
    expect([start.status, reasonOf(start)]).toEqual([404, 'not_ready']);
    expect((await provision(person('gus')))[0]).toMatchObject({ result: 'created' });
    const fresh = await open('t2o', 'demo-t2o-gus', {});
    expect(fresh.user.userId).not.toBe(gus.user.userId);
    const me = (await as<MyConnect>(fresh, 'GET', '/v1/panel-network/me')).body;
    expect(me.terms.accepted).toBe(false);
  });
});

describe('complaints', () => {
  it('get a ticket and due times, and are answered in MADP', async () => {
    await provision(person('uma'), person('vic'));
    // Open before the terms are accepted: complaining needs no agreement.
    const uma = await open('t2o', 'demo-t2o-uma', {});
    const vic = await open('t2o', 'demo-t2o-vic');
    const body = { clientId: randomUUID(), kind: 'privacy', text: 'Please take my photo away.' };
    const send = () => as<Grievance>(uma, 'POST', '/v1/connect/grievances', body);
    expect((await as(uma, 'POST', '/v1/connect/grievances', { ...body, text: 'x' })).status).toBe(
      400,
    );
    const [one, two] = await Promise.all([send(), send()]);
    expect(one.body.ticket).toMatch(/^SC-\d{4}-\d{6}$/);
    expect(two.body.ticket).toBe(one.body.ticket);
    const t = one.body;
    expect(Date.parse(t.ackDueAt) - Date.parse(t.createdAt)).toBe(DAY);
    expect(Date.parse(t.dueAt) - Date.parse(t.createdAt)).toBe(7 * DAY);
    const mine = async (s: Session) =>
      (await as<{ items: Grievance[] }>(s, 'GET', '/v1/connect/grievances')).body.items;
    expect(await mine(vic)).toEqual([]);

    const desk = (await admin<AdminGrievancePage>('GET', 'grievances')).body;
    expect(desk.items[0]).toMatchObject({
      ticket: t.ticket,
      displayName: 'Demo uma',
      panel: 't2o',
    });
    expect((await admin<AdminGrievancePage>('GET', 'grievances?panels=mfr')).body.total).toBe(0);
    const answer = (over: object) =>
      admin<AdminGrievance>('POST', `grievances/${t.ticket}/answers`, {
        clientId: randomUUID(),
        text: 'We are looking at it.',
        ...over,
      });
    expect((await answer({})).body).toMatchObject({ state: 'acknowledged' });
    const news = await api<PanelNews>(h, 'POST', '/v1/panel-network/news', {
      token: keys.t2o,
      body: { externalUserId: 'demo-t2o-uma' },
    });
    expect(news.body.items).toEqual([
      {
        kind: 'support',
        count: 1,
        at: expect.any(String),
        // The team has no photo, and the link is the panel's own. Never what it wrote.
        alert: expect.objectContaining({
          name: 'Support Team',
          photo: null,
          open: null,
          text: 'sent you a message',
        }),
        alerts: [expect.anything()],
      },
    ]);
    expect((await as<MyConnect>(uma, 'GET', '/v1/panel-network/me')).body.complaintNews).toBe(1);
    const done = await answer({ text: 'It is gone.', resolve: true });
    expect(done.body).toMatchObject({ state: 'resolved', overdue: false });
    const seen = await mine(uma);
    expect(seen[0]!.replies.map((r) => r.text)).toEqual(['We are looking at it.', 'It is gone.']);
    // Who answered stays inside MADP.
    expect(JSON.stringify(seen)).not.toContain('madp:');
    expect((await as<MyConnect>(uma, 'GET', '/v1/panel-network/me')).body.complaintNews).toBe(0);
    expect((await as(uma, 'GET', '/v1/panel-network/admin/grievances')).status).toBe(401);
  });
  it('belong to the panel the member came in through last', async () => {
    await provision(
      person('wes', {
        accounts: [
          { panel: 'mfr', externalUserId: 'demo-mfr-wes' },
          { panel: 't2o', externalUserId: 'demo-t2o-wes' },
        ],
      }),
    );
    const from = async (panel: string, clientId = randomUUID()) => {
      const s = await open(panel, `demo-${panel}-wes`);
      const body = { clientId, kind: 'other', text: `Written on ${panel}, please look.` };
      const { ticket } = (await as<Grievance>(s, 'POST', '/v1/connect/grievances', body)).body;
      return (await admin<AdminGrievance>('GET', `grievances/${ticket}`)).body;
    };
    const again = randomUUID();
    const first = await from('t2o', again);
    expect(first.panel).toBe('t2o');
    expect((await from('mfr')).panel).toBe('mfr');
    // The same press again, seen on the other panel, stays one complaint.
    expect((await from('mfr', again)).ticket).toBe(first.ticket);
  });
});

describe('teens', () => {
  const teen = (id: string, over: Partial<PanelPersonInput> = {}) =>
    person(id, {
      audience: 'teen',
      displayName: 'Teen Demo',
      guardianConsentAt: new Date().toISOString(),
      ...over,
    });
  const inside = async (id: string) => {
    const net = await h.app.get(NetworkTenant).scoped();
    const p = await h.app.get(PanelStore).people.findOne({ _id: id });
    return { person: p, user: p && (await net.users.findOne({ _id: p.userId })) };
  };
  it('get no account while MADP has them off, also with a yes of a parent', async () => {
    const [r] = await provision(teen('t1'));
    expect(r).toMatchObject({ result: 'unchanged', state: null, error: null });
    expect((await inside('demo-t1')).person).toBeNull();
    expect((await launch('t2o', 'demo-t2o-t1')).status).toBeGreaterThanOrEqual(403);
  });
  it('with an account from before are shut out at once, seen by nobody, and nothing is deleted', async () => {
    await provision(person('old'), person('grown'));
    const [t, g] = [await open('t2o', 'demo-t2o-old'), await open('t2o', 'demo-t2o-grown')];
    expect((await ask(t, g)).status).toBeLessThan(300);
    // As the old build left them: a teen with a yes, the teen side open.
    const store = h.app.get(PanelStore);
    await store.people.updateOne(
      { _id: 'demo-old' },
      { $set: { audience: 'teen', state: 'teen' as never } },
    );
    await provision(teen('old'));
    const before = await inside('demo-old');
    expect(before.person).toMatchObject({ state: 'off', userId: t.user.userId });
    expect(before.user).toBeTruthy();
    for (const p of ['/v1/panel-network/me', '/v1/games/solo', '/v1/connect/support', '/v1/users'])
      expect((await as(t, 'GET', p)).status, p).toBeGreaterThanOrEqual(401);
    await expect(connect(h, t.accessToken)).rejects.toBeTruthy();
    expect((await launch('t2o', 'demo-t2o-old')).status).toBe(403);
    // MADP hears nothing of it, and an adult can't find, ask or write to a teen.
    const door = await admin<{ knocks: { externalUserId: string }[] }>('GET', 'knocks');
    expect(door.body.knocks.map((k) => k.externalUserId)).not.toContain('demo-t2o-old');
    const d = await as<DiscoverPage>(g, 'GET', '/v1/network/discover?q=Teen');
    expect(d.body.items).toEqual([]);
    expect((await as(g, 'GET', `/v1/network/people/${t.user.userId}`)).status).toBe(404);
    expect((await dm(g, t)).status).toBe(403);
    // 18 now: the same account under the rules for adults, and the terms are asked again.
    await provision(person('old', { noticeAt: null }));
    const back = await inside('demo-old');
    expect(back.person).toMatchObject({ state: 'waiting', terms: null, userId: t.user.userId });
  });
  it('switched on in MADP wait for a parent, get games and the support team only, and are gone again when it is off', async () => {
    const on = (over: Partial<PanelPersonInput> = {}) =>
      teen('t2', { teenAccess: true, photo: { panel: 't2o', path: '/storage/x.png' }, ...over });
    const [r] = await provision(on({ guardianConsentAt: null }), person('adult'));
    expect(r).toMatchObject({ result: 'created', state: 'guardian' });
    expect((await launch('t2o', 'demo-t2o-t2')).status).toBe(403);
    const door = await admin<{ knocks: object[] }>('GET', 'knocks');
    expect(door.body.knocks).toContainEqual(
      expect.objectContaining({ externalUserId: 'demo-t2o-t2', state: 'guardian' }),
    );
    await provision(on());
    // The terms are the parent's to accept, on the panel's page: never the teen's.
    const none = await open('t2o', 'demo-t2o-t2', {});
    const agree = await as<MyConnect>(none, 'POST', '/v1/panel-network/me/terms', {
      version: SAM_TERMS_VERSION,
      accepted: true,
    });
    expect([agree.status, reasonOf(agree)]).toEqual([403, 'guardian']);
    expect((await as(none, 'GET', '/v1/games/solo')).status).toBe(403);
    const t = await open('t2o', 'demo-t2o-t2');
    const g = await open('t2o', 'demo-t2o-adult');
    const mine = (await as<MyConnect>(t, 'GET', '/v1/panel-network/me')).body;
    expect(mine).toMatchObject({ state: 'teen', messaging: false, sections: ['games'] });
    expect((await inside('demo-t2')).person).toMatchObject({ photo: null, place: null });
    for (const p of ['/v1/games/solo', '/v1/connect/support'])
      expect((await as(t, 'GET', p)).status, p).toBe(200);
    for (const p of [
      '/v1/network/discover?q=Demo',
      '/v1/network/statuses',
      '/v1/conversations',
      '/v1/games/leaderboard',
      `/v1/users/${g.user.userId}`,
      '/v1/presence',
    ])
      expect((await as(t, 'GET', p)).status, p).toBe(403);
    expect((await as(t, 'POST', '/v1/panel-network/me/join')).status).toBe(403);
    await expect(connect(h, t.accessToken)).rejects.toBeTruthy();
    expect((await as(g, 'GET', `/v1/network/people/${t.user.userId}`)).status).toBe(404);
    expect((await ask(g, t)).status).toBe(404);
    expect((await dm(g, t)).status).toBe(403);
    const counts = await admin<PanelNetworkCounts>('GET', 'counts');
    expect(counts.body.byState.teen).toBe(1);
    // Off again: closed at once, kept, and in no count.
    await provision(teen('t2'));
    expect((await as(t, 'GET', '/v1/games/solo')).status).toBeGreaterThanOrEqual(401);
    expect((await launch('t2o', 'demo-t2o-t2')).status).toBe(403);
    expect((await inside('demo-t2')).person).toMatchObject({ state: 'off' });
    expect((await admin<PanelNetworkCounts>('GET', 'counts')).body.byState.teen).toBe(0);
    await provision(on());
    expect((await inside('demo-t2')).person).toMatchObject({
      state: 'teen',
      userId: t.user.userId,
    });
  });
});

describe('where somebody comes in from', () => {
  it('is kept as two letters, told to MADP when it is not the country of the profile, and closes nothing', async () => {
    await provision(
      person('trip', { place: { country: 'IN', city: null } }),
      person('home', { place: { country: 'IN', city: null } }),
      person('blank'),
    );
    const from = async (id: string, ip: string) => {
      const s = await open('t2o', `demo-t2o-${id}`);
      const svc = h.app.get(PanelNetworkService);
      await svc.cameFrom(s.user.userId, ip);
      return s;
    };
    const trip = await from('trip', '8.8.8.8');
    await from('home', '::ffff:49.36.0.1');
    await from('blank', '49.36.0.1');
    const r = await admin<PanelCountryChecks>('GET', 'country-checks');
    expect(r.status).toBe(200);
    const mine = r.body.items.filter((x) => /demo-(trip|home|blank)$/.test(x.personId));
    expect(mine.map((x) => [x.personId, x.profile, x.seen]).sort()).toEqual([
      ['demo-blank', null, 'IN'],
      ['demo-trip', 'IN', 'US'],
    ]);
    expect((await as<MyConnect>(trip, 'GET', '/v1/panel-network/me')).body.state).toBe('listed');
    const kept = await h.app.get(PanelStore).people.findOne({ _id: 'demo-trip' });
    expect(JSON.stringify(kept)).not.toContain('8.8.8.8');
    // A local address says nothing.
    expect(await countryOfIp('10.0.0.5')).toBeNull();
    expect(await countryOfIp('not an address')).toBeNull();
  });
});

describe('profiles', () => {
  it('carry no way to reach somebody outside Connect', async () => {
    await provision(person('card'), person('viewer'));
    const [card, viewer] = [
      await open('t2o', 'demo-t2o-card'),
      await open('t2o', 'demo-t2o-viewer'),
    ];
    for (const body of [
      { phone: '+919876543210' },
      { websites: [{ url: 'https://example.com', label: null }] },
      { socials: [{ network: 'instagram', value: 'demo' }] },
    ])
      expect((await as(card, 'PATCH', '/v1/me/profile/full', body)).status).toBe(403);
    expect(
      (await as(card, 'PATCH', '/v1/me/profile/full', { headline: 'Demo cook', phone: null }))
        .status,
    ).toBe(200);
    // Even when it is in the database (an old account that was carried over).
    const tenantId = await h.app.get(NetworkTenant).id();
    await h.app
      .get(TenantDb)
      .for(tenantId)
      .network_profiles.updateOne(
        { userId: card.user.userId },
        { $set: { phone: '+919876543210', email: 'demo@example.invalid' } },
      );
    for (const s of [viewer, card]) {
      const p = await as<RichProfile>(s, 'GET', `/v1/profiles/${card.user.userId}`);
      expect(p.status).toBe(200);
      expect(p.body.headline).toBe('Demo cook');
      expect(p.body).toMatchObject({ phone: null, email: null, socials: [] });
      expect(JSON.stringify(p.body)).not.toMatch(/9876543210|example\.invalid|t2o|madp/i);
    }
    // The people a chat list needs: yourself and who you know, without addresses.
    const list = await as<{ userId: string; email: string }[]>(viewer, 'GET', '/v1/users');
    expect(list.body.map((u) => u.userId)).toEqual([viewer.user.userId]);
  });
});

describe('MADP', () => {
  it('sees the numbers and leaves a trace', async () => {
    const n = (await admin<PanelNetworkCounts>('GET', 'counts')).body;
    expect(n.people).toBeGreaterThan(5);
    expect(n.matched).toBeGreaterThan(0);
    expect(n.byState.teen).toBe(1);
    const tenantId = await h.app.get(NetworkTenant).id();
    const log = await h.app
      .get(TenantDb)
      .for(tenantId)
      .audit_logs.countDocuments({ action: 'panel_network.settings' });
    expect(log).toBeGreaterThan(3);
  });
  it('closes everything with one switch', async () => {
    const s = await open('t2o', 'demo-t2o-viewer');
    await admin('PATCH', 'settings', { enabled: false });
    expect((await as(s, 'GET', '/v1/network/me')).status).toBe(403);
    expect((await launch('t2o', 'demo-t2o-viewer')).status).toBe(403);
    await admin('PATCH', 'settings', { enabled: true });
    expect((await as(s, 'GET', '/v1/network/me')).status).toBe(200);
  });
});

describe('a normal SampConnect', () => {
  it('has none of this', async () => {
    const plain = await startHarness();
    try {
      const r = await api(plain, 'GET', '/v1/panel-network/admin/settings', { token: MADP });
      expect(r.status).toBe(404);
      const l = await api(plain, 'POST', '/v1/panel-network/launch', { token: MADP, body: {} });
      expect(l.status).toBe(404);
    } finally {
      await plain.close();
    }
  }, 60_000);
});

describe('the profile of the panel', () => {
  // The panel's own site: two photos, a redirect, and something that is not a picture.
  const png = (n: number) =>
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(40, n)]);
  const files: Record<string, Buffer> = {
    '/storage/1/images/one.png': png(1),
    '/storage/1/images/two.png': png(2),
    '/storage/1/images/page.png': Buffer.from('<!doctype html><title>no</title>'),
    '/storage/1/images/big.png': Buffer.concat([png(1), Buffer.alloc(1024 * 1024)]),
  };
  const site = createServer((req, res) => {
    if (req.url === '/storage/1/images/moved.png')
      return res.writeHead(302, { location: '/storage/1/images/one.png' }).end();
    const f = files[req.url ?? ''];
    res.writeHead(f ? 200 : 404).end(f);
  });
  const photo = (name: string) => ({ panel: 'photos', path: `/storage/1/images/${name}.png` });
  const noticeAt = new Date(Date.now() - 20 * DAY).toISOString();
  const who = (id: string, over: Partial<PanelPersonInput> = {}) =>
    person(id, {
      accounts: [{ panel: 'photos', externalUserId: `demo-${id}` }],
      noticeAt,
      ...over,
    });
  const copy = () => h.app.get(PanelNetworkService).copyPhotos();
  const mine = async (s: Session) =>
    (await as<RichProfile>(s, 'GET', `/v1/profiles/${s.user.userId}`)).body;
  const place = { country: 'IN', city: 'Pune' };

  beforeAll(async () => {
    await new Promise<void>((r) => site.listen(0, r));
    const { port } = site.address() as AddressInfo;
    const p = await admin('PUT', 'panels/photos', {
      name: 'Photos',
      origins: [`http://localhost:${port}`],
      enabled: true,
      listing: 'notice',
    });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    keys.photos = (await admin<{ key: string }>('POST', 'panels/photos/key')).body.key;
  });
  afterAll(() => void site.close());

  it('fills name, photo and city, and shows them to others', async () => {
    await provision(
      who('pf1', { displayName: 'Asha Devi', place, photo: photo('one') }),
      who('pf2', { displayName: 'Ben Okoro' }),
    );
    expect(await copy()).toBe(1);
    const [a, b] = [await open('photos', 'demo-pf1'), await open('photos', 'demo-pf2')];
    const seen = (await as<RichProfile>(b, 'GET', `/v1/profiles/${a.user.userId}`)).body;
    expect(seen.displayName).toBe('Asha Devi');
    expect(seen.sections.place).toMatchObject(place);
    expect(seen.avatarUrl).toMatch(/^\/v1\/avatars\//);
    expect(JSON.stringify(seen)).not.toMatch(/storage|localhost/);
    const file = await fetch(`${h.url}${seen.avatarUrl}`);
    expect(Buffer.from(await file.arrayBuffer()).equals(files['/storage/1/images/one.png']!)).toBe(
      true,
    );
  });

  it('follows the panel until the person changes it here', async () => {
    const s = await open('photos', 'demo-pf1');
    const first = (await mine(s)).avatarUrl;
    const next = { displayName: 'Asha Rao', place: { country: 'IN', city: 'Delhi' } };
    const [o] = await provision(who('pf1', { ...next, photo: photo('two') }));
    expect(o!.result).toBe('updated');
    expect(await copy()).toBe(1);
    const now = await mine(s);
    expect(now).toMatchObject({ displayName: 'Asha Rao', sections: { place: next.place } });
    expect(now.avatarUrl).not.toBe(first);
    expect((await provision(who('pf1', { ...next, photo: photo('two') })))[0]!.result).toBe(
      'unchanged',
    );

    // Now their own name and place, and no photo at all.
    expect((await as(s, 'PATCH', '/v1/network/me', { displayName: 'Ash' })).status).toBe(200);
    const own = { country: 'FR', region: null, city: 'Lyon' };
    const r = await as(s, 'PATCH', '/v1/me/profile/full', { place: own });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await as(s, 'DELETE', '/v1/me/avatar')).status).toBe(200);
    await provision(who('pf1', { displayName: 'Asha V', place, photo: photo('one') }));
    expect(await copy()).toBe(0);
    expect(await mine(s)).toMatchObject({
      displayName: 'Ash',
      avatarUrl: null,
      sections: { place: own },
    });
  });

  it('takes the photo away when the panel has none any more', async () => {
    await provision(who('pf3', { photo: photo('one'), place }));
    await copy();
    const s = await open('photos', 'demo-pf3');
    expect((await mine(s)).avatarUrl).toBeTruthy();
    await provision(who('pf3'));
    await copy();
    expect(await mine(s)).toMatchObject({ avatarUrl: null, sections: { place: null } });
  });

  it('copies only real pictures from that address, and gives up after five tries', async () => {
    for (const name of ['page', 'big', 'moved', 'missing'])
      await provision(who(`pf-${name}`, { photo: photo(name) }));
    for (let i = 0; i < 6; i++) expect(await copy()).toBe(0);
    const s = await open('photos', 'demo-pf-moved');
    expect((await mine(s)).avatarUrl ?? null).toBeNull();
    for (const path of ['https://evil.invalid/a.png', '/storage/../etc/a.png', '/api/v1/me'])
      expect(
        (await provision(who('pf-bad', { photo: { panel: 'photos', path } })))[0]!.result,
      ).toBe('failed');
  });

  it('waits until the person is listed', async () => {
    await provision(who('pf4', { photo: photo('one'), noticeAt: null }));
    expect(await copy()).toBe(0);
    const later = await open('photos', 'demo-pf4');
    expect((await as(later, 'POST', '/v1/panel-network/me/join')).status).toBe(200);
    expect(await copy()).toBe(1);
  });
});

describe('the bell of the dashboard', () => {
  const news = async (id: string, panel = 't2o') => {
    const r = await api<PanelNews>(h, 'POST', '/v1/panel-network/news', {
      token: keys[panel],
      body: { externalUserId: id },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return Object.fromEntries(r.body.items.map((i) => [i.kind, i.count]));
  };
  it('says how much waits and who it is from, and never what they wrote', async () => {
    await provision(person('nw1', { displayName: 'Nadia Bell' }), person('nw2'));
    const [a, b] = [await open('t2o', 'demo-t2o-nw1'), await open('t2o', 'demo-t2o-nw2')];
    expect(await news('demo-t2o-nw2')).toEqual({});
    const r = (await ask(a, b)).body;
    expect(await news('demo-t2o-nw2')).toEqual({ requests: 1 });
    expect(await news('demo-t2o-nw1')).toEqual({});
    await as(b, 'POST', `/v1/network/requests/${r.requestId}/respond`, {
      accept: true,
      circle: 'friends',
      clientActionId: randomUUID(),
    });
    expect(await news('demo-t2o-nw2')).toEqual({});
    await expect.poll(() => news('demo-t2o-nw1')).toEqual({ connected: 1 });
    const c = (await dm(a, b)).body.conversationId;
    for (const x of ['one', 'two']) expect((await say(a, c, `secret ${x}`)).status).toBe(200);
    expect(await news('demo-t2o-nw2')).toEqual({ messages: 2 });
    expect(await news('demo-t2o-nw1')).toEqual({ connected: 1 });
    const raw = await api(h, 'POST', '/v1/panel-network/news', {
      token: keys.t2o,
      body: { externalUserId: 'demo-t2o-nw2' },
    });
    expect(JSON.stringify(raw.body)).not.toMatch(/secret|userId/);
    const alert = (raw.body as PanelNews).items[0]!.alert!;
    expect(alert).toMatchObject({ name: 'Nadia Bell' });
    expect(alert.open).toMatch(/^\/app\?/);
    expect(alert.open).toContain(c);
    expect(alert.sound).toMatch(/\/sounds\/[\w-]+\.mp3$/);
    const read = await as(b, 'POST', '/v1/messages/receipts', {
      conversationId: c,
      kind: 'read',
      upToSequence: 2,
    });
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(await news('demo-t2o-nw2')).toEqual({});
  });
  it('answers a panel only for its own members, and nobody without its key', async () => {
    expect(await news('demo-t2o-nw2', 'mfr')).toEqual({});
    for (const token of [undefined, MADP]) {
      const r = await api(h, 'POST', '/v1/panel-network/news', {
        ...(token ? { token } : {}),
        body: { externalUserId: 'demo-t2o-nw2' },
      });
      expect(r.status).toBe(401);
    }
  });
});

describe('notifications while the dashboard is closed', () => {
  const sent: {
    endpoint: string;
    payload: { title: string; body: string; url: string; at: string };
  }[] = [];
  const sub = (n: string) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
    keys: { p256dh: 'demo-p256dh-key-0123456789', auth: 'demo-auth-0123' },
  });
  const push = async (id: string, body: object, panel = 't2o') => {
    const r = await api<PanelPushState>(h, 'POST', '/v1/panel-network/push', {
      token: keys[panel],
      body: { externalUserId: id, ...body },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  };
  const to = (n: string) => sent.filter((x) => x.endpoint.endsWith(`/${n}`)).map((x) => x.payload);
  beforeAll(() => {
    h.app.get(PushProviders).webSender = async (s, payload) => {
      sent.push({ endpoint: s.endpoint, payload: JSON.parse(String(payload)) });
    };
  });
  it('reach a browser that was turned on, once, without what was written, until it stops', async () => {
    await provision(person('pu1', { displayName: 'Petra Bell' }), person('pu2'), person('pu3'));
    const [a, b] = [await open('t2o', 'demo-t2o-pu1'), await open('t2o', 'demo-t2o-pu2')];
    const me = 'demo-t2o-pu2';
    expect((await push(me, { action: 'key' })).key).toMatch(/^[\w-]{80,}$/);
    // Never turned on: opening the dashboard doesn't do it.
    expect((await push(me, { action: 'keep', subscription: sub('b1') })).on).toBe(false);
    expect(
      (await push(me, { action: 'start', subscription: sub('b1'), browser: 'Chrome' })).on,
    ).toBe(true);
    expect((await push(me, { action: 'start', subscription: sub('b1') })).on).toBe(true);
    expect((await push(me, { action: 'keep', subscription: sub('b1') })).on).toBe(true);
    const { requestId } = (await ask(a, b)).body;
    await as(b, 'POST', `/v1/network/requests/${requestId}/respond`, {
      accept: true,
      circle: 'friends',
      clientActionId: randomUUID(),
    });
    const c = (await dm(a, b)).body.conversationId;
    expect((await say(a, c, 'private words')).status).toBe(200);
    await expect.poll(() => to('b1').filter((x) => x.url.includes(c)).length).toBe(1);
    const got = to('b1').find((x) => x.url.includes(c))!;
    expect(got.title).toContain('Petra Bell');
    expect(got.url).toMatch(/^\/app\?/);
    expect(Date.parse(got.at)).toBeGreaterThan(Date.now() - 60_000);
    // Somebody else signs in to the dashboard in the same browser: it isn't theirs.
    expect((await push('demo-t2o-pu3', { action: 'keep', subscription: sub('b1') })).on).toBe(
      false,
    );
    // Signed out: nothing more arrives.
    await push(me, { action: 'stop', endpoint: sub('b1').endpoint });
    const n = sent.length;
    expect((await say(a, c, 'more')).status).toBe(200);
    await new Promise((r) => setTimeout(r, 700));
    expect(sent.length).toBe(n);
    expect((await push(me, { action: 'keep', subscription: sub('b1') })).on).toBe(false);
  });
  it('takes only the address of a browser, and only with the panel’s key', async () => {
    const bad = { ...sub('x'), endpoint: 'https://internal.example.invalid/x' };
    const ask = (token: string | undefined, subscription: object) =>
      api(h, 'POST', '/v1/panel-network/push', {
        ...(token ? { token } : {}),
        body: { action: 'start', externalUserId: 'demo-t2o-pu2', subscription },
      });
    expect((await ask(keys.t2o, bad)).status).toBe(400);
    expect((await ask(undefined, sub('x'))).status).toBe(401);
    expect(
      (await push('demo-t2o-pu2', { action: 'start', subscription: sub('x') }, 'mfr')).on,
    ).toBe(false);
  });
});

describe('people you may know', () => {
  const list = async (s: Session) => {
    const r = await as<SuggestedPerson[]>(s, 'GET', '/v1/network/suggestions');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  };
  it('suggests by city, country and who one knows, and forgets who was put away', async () => {
    const at = (city: string, country = 'PT') => ({ place: { city, country } });
    await provision(
      person('sg1', at('Porto')),
      person('sg2', at('Porto')),
      person('sg3', at('Braga')),
      person('sg4', { accounts: [{ panel: 'mho', externalUserId: 'demo-sg4' }], ...at('Porto') }),
      person('sg5', {
        audience: 'teen',
        guardianConsentAt: new Date().toISOString(),
        ...at('Porto'),
      }),
    );
    const [me, two] = [await open('t2o', 'demo-t2o-sg1'), await open('t2o', 'demo-t2o-sg2')];
    // Living in the same city is said only when both switched Nearby on.
    expect((await list(me)).map((s) => s.reason)).not.toContain('Also in Porto');
    for (const x of [me, two])
      expect((await as(x, 'PATCH', '/v1/network/me', { privacy: { nearby: true } })).status).toBe(
        200,
      );
    const seen = await list(me);
    const names = seen.map((s) => s.person.displayName);
    expect(seen[0]).toMatchObject({ person: { displayName: 'Demo sg2' }, reason: 'Also in Porto' });
    expect(seen.find((s) => s.person.displayName === 'Demo sg3')?.reason).toBe('Also in Portugal');
    expect(names.length).toBeGreaterThan(3);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    // Not herself, not who has not joined, not a teen.
    for (const no of ['sg1', 'sg4', 'sg5']) expect(names, no).not.toContain(`Demo ${no}`);
    expect(JSON.stringify(seen)).not.toMatch(/t2o|mfr|mho|@example/);
    expect((await list(me)).map((s) => s.person.userId)).toEqual(seen.map((s) => s.person.userId));

    const put = await as(me, 'DELETE', `/v1/network/suggestions/${two.user.userId}`);
    expect(put.status).toBeLessThan(300);
    expect((await list(me)).map((s) => s.person.displayName)).not.toContain('Demo sg2');
  });
});

describe('Discover: sections, quick filters and how it looks', () => {
  const people = async (s: Session, q: string) => {
    const r = await as<ConnectPeoplePage>(s, 'GET', `/v1/connect/people?${q}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body.items.map((i) => i.person.displayName).sort();
  };
  const shelves = async (s: Session) => {
    const r = await as<PeopleShelves>(s, 'GET', '/v1/network/shelves');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  };
  const names = (l: PeopleShelves['new'] | null) => (l ?? []).map((i) => i.person.displayName);
  const mine = (s: Session, body: object) => as(s, 'PATCH', '/v1/network/me', body);
  const profile = async (s: Session, body: object) => {
    const r = await as(s, 'PATCH', '/v1/me/profile/full', body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  };
  const all: Record<string, Session> = {};
  beforeAll(async () => {
    const ids = ['da', 'db', 'dc', 'dd'];
    await provision(
      ...ids.map((i) => person(i, { place: { city: 'Coimbra', country: 'PT' } } as never)),
    );
    for (const i of ids) all[i] = await open('t2o', `demo-t2o-${i}`);
    await profile(all.da!, { interests: ['Travel', 'My asthma'] });
    await profile(all.db!, { interests: ['travel'], industry: 'Agriculture' });
    await profile(all.dc!, { interests: ['My asthma'] });
    await profile(all.dd!, {
      education: [
        {
          id: randomUUID(),
          school: 'Demo Polytechnic',
          degree: '',
          field: '',
          startYear: 2010,
          endYear: 2014,
          grade: '',
          activities: '',
          description: '',
        },
      ],
    });
  });

  it('puts everybody in one section, and never brings people together by what they typed', async () => {
    const s = await shelves(all.da!);
    const alike = names(s.interests);
    expect(alike).toContain('Demo db');
    // An own word about somebody's health is no interest to match people by.
    expect(alike).not.toContain('Demo dc');
    const everybody = [s.new, s.interests, s.professionals, s.popular, s.nearby].flatMap((l) =>
      names(l),
    );
    expect(everybody.filter((n, i) => everybody.indexOf(n) !== i)).toEqual([]);
    expect(everybody).not.toContain('Demo da');
    expect(JSON.stringify(s)).not.toMatch(/t2o|mfr|mho|@example/);
  });

  it('shows a city only when both switched Nearby on', async () => {
    expect((await shelves(all.da!)).nearby).toBeNull();
    expect(await people(all.da!, 'groups=nearby')).toEqual([]);
    await mine(all.da!, { privacy: { nearby: true } });
    expect(names((await shelves(all.da!)).nearby)).toEqual([]);
    await mine(all.db!, { privacy: { nearby: true } });
    expect(names((await shelves(all.da!)).nearby)).toEqual(['Demo db']);
    expect(await people(all.da!, 'groups=nearby')).toEqual(['Demo db']);
    await mine(all.db!, { privacy: { nearby: false } });
    expect(await people(all.da!, 'groups=nearby')).toEqual([]);
  });

  it('filters by work, school and who both know, several at once', async () => {
    expect(await people(all.da!, 'groups=professionals&industry=Agriculture')).toEqual(['Demo db']);
    expect(await people(all.da!, 'groups=education&school=polytechnic')).toEqual(['Demo dd']);
    expect(await people(all.da!, 'groups=education,professionals&school=polytechnic')).toEqual([]);
    expect((await as(all.da!, 'GET', '/v1/connect/people?groups=health')).status).toBe(400);
    for (const to of [all.da!, all.dd!]) {
      const r = await ask(all.db!, to);
      await as(to, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
        accept: true,
        circle: 'friends',
        clientActionId: randomUUID(),
      });
    }
    expect(await people(all.da!, 'groups=mutual')).toEqual(['Demo dd']);
    // Who she knows already is in no section.
    const s = await shelves(all.da!);
    expect(JSON.stringify(s)).not.toContain('Demo db');
  });

  it('leaves out who stays out of a section, and who was put away', async () => {
    const seen = async () => {
      const s = await shelves(all.dc!);
      return names(s.professionals);
    };
    expect(await seen()).toContain('Demo db');
    await mine(all.db!, { privacy: { hiddenFrom: ['professionals'] } });
    expect(await seen()).not.toContain('Demo db');
    expect(await people(all.dc!, 'groups=professionals&q=Demo+db')).toEqual([]);
    await mine(all.db!, { privacy: { hiddenFrom: [] } });
    expect(await seen()).toContain('Demo db');
    await as(all.dc!, 'DELETE', `/v1/network/suggestions/${all.db!.user.userId}`);
    expect(JSON.stringify(await shelves(all.dc!))).not.toContain('Demo db');
  });

  it('remembers how somebody likes to look at people', async () => {
    const look = async () =>
      (await as<MyNetworkProfile>(all.dd!, 'GET', '/v1/network/me')).body.look;
    expect(await look()).toEqual({ view: 'spotlight', topics: [] });
    await mine(all.dd!, { look: { view: 'orbit' } });
    await mine(all.dd!, { look: { topics: ['Travel'] } });
    expect(await look()).toEqual({ view: 'orbit', topics: ['Travel'] });
    // What an app from before the nine looks still sends.
    await mine(all.dd!, { look: { view: 'cards' } });
    expect((await look()).view).toBe('split');
    expect((await mine(all.dd!, { look: { view: 'wall' } })).status).toBe(400);
  });
});
