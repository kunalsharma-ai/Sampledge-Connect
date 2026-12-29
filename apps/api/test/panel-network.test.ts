import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type DiscoverPage,
  type MyConnect,
  type MyEntitlements,
  type PanelLaunchTicket,
  type PanelNews,
  type PanelNetworkCounts,
  type PanelPersonInput,
  type ProvisionResult,
  type RichProfile,
  type Session,
  type SuggestedPerson,
} from '@sampledge/contracts';
import { api, connect, device, startHarness, type Harness } from './harness.js';
import { PanelNetworkService } from '../src/panel-network/panel-network.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { NetworkTenant } from '../src/network/network-tenant.js';

/**
 * Connect for the members of MADP's panels (docs/panel-network.md): one account per person, opened
 * from a panel without signing up, messages only between connected people, 1 MB files, no calls, and
 * a teen side without other people.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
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
const launch = (panel: string, externalUserId: string) =>
  api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: keys[panel],
    body: { externalUserId },
  });
const open = async (panel: string, externalUserId: string): Promise<Session> => {
  const t = await launch(panel, externalUserId);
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
      '/v1/network/statuses',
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
    expect((await as(b, 'PUT', `/v1/network/follows/user/${a.user.userId}`)).status).toBeLessThan(
      300,
    );
    expect((await as(a, 'PUT', `/v1/network/follows/user/${b.user.userId}`)).status).toBeLessThan(
      300,
    );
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
  it('refuse files over 1 MB before and during the upload', async () => {
    const r = await ask(a, c);
    await as(c, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
      accept: true,
      clientActionId: randomUUID(),
      circle: 'friends',
    });
    const conversationId = (await dm(a, c)).body.conversationId;
    const ticket = (sizeBytes: number, fileName = 'note.txt', mimeType = 'text/plain') =>
      as<{ uploadId: string }>(a, 'POST', '/v1/uploads', {
        conversationId,
        fileName,
        mimeType,
        sizeBytes,
      });
    expect((await ticket(1024 * 1024 + 1)).status).toBe(400);
    expect((await ticket(100, 'run.exe', 'application/octet-stream')).status).toBe(400);
    const ok = await ticket(1024 * 1024);
    expect(ok.status, JSON.stringify(ok.body)).toBeLessThan(300);
    const put = (bytes: number) =>
      fetch(`${h.url}/v1/uploads/${ok.body.uploadId}/content`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${a.accessToken}`, 'content-type': 'text/plain' },
        body: Buffer.alloc(bytes, 97),
      }).then(
        (x) => x.status,
        () => 413,
      );
    expect(await put(1024 * 1024 + 1)).toBe(413);
    expect(await put(1024 * 1024)).toBeLessThan(300);
    // The same limit on every other upload, profile pictures included.
    const avatar = await fetch(`${h.url}/v1/me/avatar`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${a.accessToken}`, 'content-type': 'image/png' },
      body: Buffer.alloc(1024 * 1024 + 1),
    }).then(
      (x) => x.status,
      () => 413,
    );
    expect(avatar).toBe(413);
    // Lower when MADP says so, and off altogether.
    await admin('PATCH', 'settings', { maxFileBytes: 100 * 1024 });
    expect((await ticket(200 * 1024)).status).toBe(400);
    expect((await admin('PATCH', 'settings', { maxFileBytes: 2 * 1024 * 1024 })).status).toBe(400);
    await admin('PATCH', 'settings', { maxFileBytes: 1024 * 1024, attachments: false });
    expect((await ticket(100)).status).toBe(403);
    await admin('PATCH', 'settings', { attachments: true });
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

describe('teens', () => {
  const teen = (id: string, over: Partial<PanelPersonInput> = {}) =>
    person(id, { audience: 'teen', displayName: 'Teen Demo', ...over });
  it('get nothing without a guardian, and only games against the computer with one', async () => {
    await provision(teen('t1'), person('grown'));
    expect((await launch('t2o', 'demo-t2o-t1')).status).toBe(403);
    // MADP hears of it, so a parent's yes counts within seconds
    const door = await admin<{ knocks: object[] }>('GET', 'knocks');
    expect(door.body.knocks).toContainEqual(
      expect.objectContaining({ externalUserId: 'demo-t2o-t1', state: 'guardian' }),
    );
    await provision(teen('t1', { guardianConsentAt: new Date().toISOString() }));
    const t = await open('t2o', 'demo-t2o-t1');
    const g = await open('t2o', 'demo-t2o-grown');
    const mine = (await as<MyConnect>(t, 'GET', '/v1/panel-network/me')).body;
    expect(mine).toMatchObject({ state: 'teen', messaging: false, sections: ['publish', 'games'] });
    expect((await as(t, 'GET', '/v1/games/solo')).status).toBe(200);
    for (const p of [
      '/v1/network/discover?q=Demo',
      '/v1/conversations',
      '/v1/games/leaderboard',
      `/v1/users/${g.user.userId}`,
      '/v1/presence',
    ])
      expect((await as(t, 'GET', p)).status, p).toBe(403);
    expect((await as(t, 'POST', '/v1/panel-network/me/join')).status).toBe(403);
    await expect(connect(h, t.accessToken)).rejects.toBeTruthy();
    // Nor can an adult find, ask or write to a teen.
    const d = await as<DiscoverPage>(g, 'GET', '/v1/network/discover?q=Teen');
    expect(d.body.items).toEqual([]);
    expect((await as(g, 'GET', `/v1/network/people/${t.user.userId}`)).status).toBe(404);
    expect((await ask(g, t)).status).toBe(404);
    expect((await dm(g, t)).status).toBe(403);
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

  it('waits until the person is listed, and keeps a teen to a first name', async () => {
    await provision(
      who('pf4', { photo: photo('one'), noticeAt: null }),
      who('pf5', {
        audience: 'teen',
        guardianConsentAt: new Date().toISOString(),
        photo: photo('one'),
        place,
      }),
    );
    expect(await copy()).toBe(0);
    const teen = await open('photos', 'demo-pf5');
    const net = await h.app.get(NetworkTenant).scoped();
    const row = await net.users.findOne({ _id: teen.user.userId });
    expect(row?.avatarKey ?? null).toBeNull();
    expect((row?.profileSections as { place?: unknown } | undefined)?.place ?? null).toBeNull();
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
  it('says how much waits, and never who or what', async () => {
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
    expect(JSON.stringify(raw.body)).not.toMatch(/secret|Nadia|userId|conversation/);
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
    const seen = await list(me);
    const names = seen.map((s) => s.person.displayName);
    expect(seen[0]).toMatchObject({ person: { displayName: 'Demo sg2' }, reason: 'Also in Porto' });
    expect(seen.find((s) => s.person.displayName === 'Demo sg3')?.reason).toBe('Also in Portugal');
    expect(names.length).toBeGreaterThan(3);
    expect(new Set(names).size).toBe(names.length);
    // Not herself, not who has not joined, not a teen.
    for (const no of ['sg1', 'sg4', 'sg5']) expect(names, no).not.toContain(`Demo ${no}`);
    expect(JSON.stringify(seen)).not.toMatch(/t2o|mfr|mho|@example/);
    expect((await list(me)).map((s) => s.person.userId)).toEqual(seen.map((s) => s.person.userId));

    const put = await as(me, 'DELETE', `/v1/network/suggestions/${two.user.userId}`);
    expect(put.status).toBeLessThan(300);
    expect((await list(me)).map((s) => s.person.displayName)).not.toContain('Demo sg2');
    const teen = await open('t2o', 'demo-t2o-sg5');
    expect((await as(teen, 'GET', '/v1/network/suggestions')).status).toBeGreaterThanOrEqual(400);
  });
});
