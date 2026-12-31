import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_NETWORK_POLICY,
  SAM_TERMS_VERSION,
  loopOf,
  newLoopDraft,
  uuidv7,
  type ConnectPeoplePage,
  type Connection,
  type ConnectionRequest,
  type Conversation,
  type DiscoverPage,
  type Message,
  type PanelAnalytics,
  type PanelLaunchTicket,
  type PanelPersonInput,
  type PanelReportQueue,
  type ProvisionResult,
  type Relationship,
  type RichProfile,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { PeopleDirectoryService } from '../src/network/people-directory.service.js';
import { NetworkTenant } from '../src/network/network-tenant.js';

/**
 * One Network for everybody (docs/panel-network.md → One Network): people from workspaces, personal
 * accounts and members of MADP's panels find each other and connect, and what protects the members
 * holds against everybody.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let key: string;
let wade: Session, wendy: Session, pia: Session; // workspaces, personal account
let mia: Session, max: Session; // members of a panel
let wadeWork: Session, globex: Session;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const person = (id: string, name: string, over: Partial<PanelPersonInput> = {}) => ({
  personId: `demo-${id}`,
  displayName: name,
  audience: 'adult',
  accounts: [{ panel: 'mho', externalUserId: `demo-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const provision = async (...people: unknown[]) => {
  const r = await admin<ProvisionResult>('POST', 'people', { people });
  expect(r.body.outcomes.map((o) => o.error)).toEqual(people.map(() => null));
};
async function open(id: string): Promise<Session> {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' },
    },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  expect(t.body.url).toMatch(/^https:\/\/connect\.example\.invalid\/launch#/);
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
}
const ask = (from: Session, to: Session, message = '') =>
  as<ConnectionRequest>(from, 'POST', '/v1/network/requests', {
    toUserId: to.user.userId,
    circle: 'business',
    message,
    clientActionId: randomUUID(),
  });
const accept = (by: Session, requestId: string) =>
  as<Connection>(by, 'POST', `/v1/network/requests/${requestId}/respond`, {
    accept: true,
    circle: 'business',
    clientActionId: randomUUID(),
  });
const dm = (from: Session, to: Session) =>
  as<Conversation>(from, 'POST', '/v1/conversations', {
    kind: 'dm',
    memberIds: [to.user.userId],
  });
const say = (from: Session, conversationId: string, text: string, attachmentIds: string[] = []) =>
  as(from, 'POST', `/v1/conversations/${conversationId}/messages`, {
    clientMessageId: uuidv7(),
    conversationId,
    content: { text },
    attachmentIds,
  });
const everyone = async (s: Session, qs = '') => {
  const r = await as<ConnectPeoplePage>(s, 'GET', `/v1/connect/people?limit=50&${qs}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.items.map((i) => i.person.displayName);
};
const link = async (s: Session) =>
  (await as<Session>(s, 'POST', '/v1/network/link', { device: device() })).body;

beforeAll(async () => {
  h = await startHarness({
    PANEL_NETWORK: 'true',
    PANEL_NETWORK_KEY: MADP,
    PUBLIC_WEB_URL: 'https://connect.example.invalid',
  });
  await admin('PUT', 'panels/mho', {
    name: 'MHO',
    origins: ['https://mho.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/mho/key')).body.key;
  // Provisioned while the main switch is still off.
  await provision(
    person('mia', 'Mia Member'),
    person('max', 'Max Member'),
    person('tess', 'Tess Teen'),
    person('wait', 'Wanda Waiting', { noticeAt: null }),
  );
  // An account from before teens were shut out.
  await provision(person('tess', 'Tess Teen', { audience: 'teen' }));
  const [one, two] = [await registerTenant(h, 'Globex'), await registerTenant(h, 'Initech')];
  globex = one.session;
  wadeWork = await inviteAndLogin(h, one.session, one.slug, 'Wade Work');
  wade = await link(wadeWork);
  wendy = await link(await inviteAndLogin(h, two.session, two.slug, 'Wendy Work'));
  const p = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Pia Personal',
      email: 'pia@example.invalid',
      password: 'Correct-Horse-9-Battery',
      device: device(),
    },
  });
  expect(p.status, JSON.stringify(p.body)).toBeLessThan(300);
  pia = p.body;
}, 90_000);
afterAll(() => h?.close());

describe('while MADP has Connect switched off', () => {
  it('nobody sees the members, and SampConnect works as always', async () => {
    expect(await everyone(wade)).toEqual(['Pia Personal', 'Wendy Work']);
    const d = await as<DiscoverPage>(wade, 'GET', '/v1/network/discover?q=Member');
    expect(d.body.items).toEqual([]);
    const on = await admin('PATCH', 'settings', { enabled: true });
    expect(on.status).toBe(200);
    expect(await everyone(wade)).toHaveLength(4);
    await admin('PATCH', 'settings', { enabled: false });
    expect(await everyone(wade)).toHaveLength(2);
    await admin('PATCH', 'settings', { enabled: true });
    [mia, max] = [await open('mia'), await open('max')];
  });
});

describe('everyone finds everyone', () => {
  it('in one list from A to Z, without teens or people who wait', async () => {
    expect(await everyone(mia)).toEqual(['Max Member', 'Pia Personal', 'Wade Work', 'Wendy Work']);
    expect(await everyone(wade)).toEqual([
      'Max Member',
      'Mia Member',
      'Pia Personal',
      'Wendy Work',
    ]);
    expect(await everyone(pia)).toHaveLength(4);
  });
  it('by letter, by name, newest first and page by page', async () => {
    expect(await everyone(mia, 'letter=w')).toEqual(['Wade Work', 'Wendy Work']);
    expect(await everyone(mia, 'letter=%23')).toEqual([]);
    expect(await everyone(wade, 'q=mia')).toEqual(['Mia Member']);
    expect((await everyone(wade, 'sort=newest')).slice(0, 1)).not.toEqual([]);
    const seen: string[] = [];
    let cursor = '';
    do {
      const r = (
        await as<ConnectPeoplePage>(
          pia,
          'GET',
          `/v1/connect/people?limit=1${cursor ? `&cursor=${cursor}` : ''}`,
        )
      ).body;
      seen.push(...r.items.map((i) => i.person.displayName));
      cursor = r.next ?? '';
    } while (cursor);
    expect(seen).toEqual(await everyone(pia));
    expect((await as(mia, 'GET', '/v1/connect/people?letter=ab')).status).toBe(400);
  });
  it('is not for a work session, and leaves out who turned it off', async () => {
    expect((await as(wadeWork, 'GET', '/v1/connect/people')).status).toBeGreaterThanOrEqual(400);
    await as(wendy, 'PATCH', '/v1/network/me', { privacy: { discoverableByName: false } });
    expect(await everyone(mia, 'letter=w')).toEqual(['Wade Work']);
    await as(wendy, 'PATCH', '/v1/network/me', { privacy: { discoverableByName: true } });
    // An organization that switched the Network off.
    const policy = async (enabled: boolean) => {
      const r = await as(globex, 'PUT', '/v1/admin/network', {
        ...DEFAULT_NETWORK_POLICY,
        enabled,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      Object.assign(h.app.get(PeopleDirectoryService), { off: null });
    };
    await policy(false);
    expect(await everyone(mia, 'letter=w')).toEqual(['Wendy Work']);
    await policy(true);
    expect(await everyone(mia, 'letter=w')).toEqual(['Wade Work', 'Wendy Work']);
  });
  it('never says that somebody is a member of a panel, or how to reach them elsewhere', async () => {
    const all = await Promise.all([
      as(wade, 'GET', '/v1/connect/people?q=mia'),
      as(wade, 'GET', '/v1/network/discover?q=mia'),
      as(wade, 'GET', `/v1/network/people/${mia.user.userId}`),
      as<RichProfile>(wade, 'GET', `/v1/profiles/${mia.user.userId}`),
    ]);
    for (const r of all) {
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.body)).not.toMatch(/panel|mho|madp|\.invalid/i);
    }
    // And no page for people who are not signed in.
    const handle = (all[2]!.body as unknown as { profile: { handle: string } }).profile.handle;
    const pub = await api(h, 'GET', `/v1/network/public/profiles/${handle}`);
    expect(pub.status).toBe(404);
  });
});

describe('connecting across', () => {
  let chat: string;
  let loopId: string;
  const edit = (s: Session, value: string) =>
    as<Message & { error?: { message: string } }>(s, 'POST', `/v1/messages/${loopId}/loop`, {
      opId: uuidv7(),
      ops: [{ op: 'title', value }],
    });
  it('needs a yes before the first word, in both directions', async () => {
    for (const [from, to] of [
      [wade, mia],
      [max, pia],
    ] as const) {
      expect((await dm(from, to)).status).toBe(403);
      // Following each other opens no chat with a member of a panel.
      for (const [x, y] of [
        [from, to],
        [to, from],
      ] as const)
        expect(
          (await as(x, 'PUT', `/v1/network/follows/user/${y.user.userId}`)).status,
        ).toBeLessThan(300);
      expect((await dm(from, to)).status).toBe(403);
      expect((await dm(to, from)).status).toBe(403);
      const r = await ask(from, to, 'read this before you say yes');
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
      // The other person never reads own words before the yes (ready-lines.test.ts).
      const inbox = await as<{ incoming: ConnectionRequest[] }>(to, 'GET', '/v1/network/requests');
      expect(inbox.body.incoming.map((x) => x.message)).toEqual(['']);
      expect((await dm(from, to)).status).toBe(403);
      expect((await dm(to, from)).status).toBe(403);
      const rel = await as<{ relationship: Relationship }>(
        from,
        'GET',
        `/v1/network/people/${to.user.userId}`,
      );
      expect(rel.body.relationship).toMatchObject({ canMessage: false });
      expect((await accept(to, r.body.requestId)).status).toBe(200);
      const c = await dm(from, to);
      expect(c.status, JSON.stringify(c.body)).toBeLessThan(300);
      expect((await say(from, c.body.conversationId, 'hello')).status).toBeLessThan(300);
      expect((await say(to, c.body.conversationId, 'hi')).status).toBeLessThan(300);
      if (from === wade) chat = c.body.conversationId;
    }
    // What a chat list loads says nothing about the panel either.
    for (const p of ['/v1/users', `/v1/users/${mia.user.userId}`, '/v1/conversations'])
      expect(JSON.stringify((await as(wade, 'GET', p)).body), p).not.toMatch(/panel|mho|madp/i);
  });
  it('is text only, whoever sends: no upload, and no file passed on', async () => {
    expect((await accept(wendy, (await ask(wade, wendy)).body.requestId)).status).toBe(200);
    const other = (await dm(wade, wendy)).body.conversationId;
    for (const conversationId of [chat, other]) {
      const r = await as(wade, 'POST', '/v1/uploads', {
        conversationId,
        fileName: 'note.txt',
        mimeType: 'text/plain',
        sizeBytes: 100,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(403);
    }
    expect((await say(wade, chat, 'file', [randomUUID()])).status).toBeGreaterThanOrEqual(400);
    await as(wade, 'DELETE', `/v1/network/connections/${wendy.user.userId}`);
  });
  it('has no calls with a member, whoever starts', async () => {
    const r = await as(wade, 'POST', `/v1/conversations/${chat}/calls`, { mode: 'audio' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    const net = await h.app.get(NetworkTenant).scoped();
    expect(
      await net.calls.countDocuments({ 'participants.userId': mia.user.userId } as never),
    ).toBe(0);
  });
  it('lets a member work on a Loop component they were sent, but not send one', async () => {
    const send = (s: Session) =>
      as<{ message: Message }>(s, 'POST', `/v1/conversations/${chat}/messages`, {
        clientMessageId: uuidv7(),
        conversationId: chat,
        content: { text: '' },
        loop: { ...newLoopDraft('paragraph'), title: 'Notes' },
      });
    const sent = await send(wade);
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    loopId = sent.body.message.messageId;
    const r = await edit(mia, 'Notes from Mia');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(loopOf(r.body)).toMatchObject({
      title: 'Notes from Mia',
      createdBy: wade.user.userId,
      updatedBy: mia.user.userId,
    });
    expect((await edit(wade, 'Notes from both')).status).toBe(200);
    for (const what of ['history', 'mine'])
      expect((await as(mia, 'GET', `/v1/messages/${loopId}/loop/${what}`)).status, what).toBe(200);
    // Not somebody outside the chat, and members still make none themselves.
    expect((await edit(max, 'Not mine')).status).toBe(404);
    expect((await send(mia)).status).toBe(403);
  });
  it('closes the chat when the connection ends', async () => {
    await as(mia, 'DELETE', `/v1/network/connections/${wade.user.userId}`);
    expect((await say(wade, chat, 'still there?')).status).toBe(403);
    // Nor by way of a Loop component that is still there.
    for (const s of [wade, mia]) expect((await edit(s, 'still there?')).status).toBe(403);
    expect((await accept(mia, (await ask(wade, mia)).body.requestId)).status).toBe(200);
    expect((await say(wade, chat, 'back')).status).toBeLessThan(300);
  });
  it('changes nothing between two people of SampConnect', async () => {
    expect((await dm(wade, wendy)).status).toBe(403);
    expect(
      (await as(wendy, 'PUT', `/v1/network/follows/user/${wade.user.userId}`)).status,
    ).toBeLessThan(300);
    // A follower may be written to there (docs/network.md), and a request may carry a note.
    expect((await dm(wade, wendy)).status).toBeLessThan(300);
    expect((await ask(pia, wade, 'we met at the fair')).body.message).toBe('we met at the fair');
  });
});

describe('what stays apart', () => {
  it('teens and people who wait: nobody finds, asks or writes to them', async () => {
    const net = await h.app.get(NetworkTenant).scoped();
    for (const name of ['Tess Teen', 'Wanda Waiting']) {
      const { userId } = (await net.network_profiles.findOne({ displayName: name }))!;
      const them = { user: { userId } } as Session;
      for (const s of [wade, pia, mia]) {
        expect(await everyone(s, `q=${name.split(' ')[0]}`)).toEqual([]);
        expect((await as(s, 'GET', `/v1/network/people/${userId}`)).status).toBe(404);
        expect((await ask(s, them)).status).toBe(404);
        expect((await dm(s, them)).status).toBe(403);
      }
    }
  });
  it('a new status rings no bell, and posts and broadcasts do not reach members', async () => {
    const st = await as(wade, 'POST', '/v1/network/statuses', {
      clientStatusId: randomUUID(),
      kind: 'text',
      text: 'Only for SampConnect',
      audience: 'connections',
      expiresInHours: 24,
    });
    expect(st.status, JSON.stringify(st.body)).toBeLessThan(300);
    await new Promise((r) => setTimeout(r, 300));
    for (const p of ['/v1/notifications', '/v1/network/myspace'])
      expect(JSON.stringify((await as(mia, 'GET', p)).body), p).not.toContain('Only for Samp');
    const net = await h.app.get(NetworkTenant).scoped();
    expect(
      await net.notifications.countDocuments({ userId: mia.user.userId, kind: 'status' }),
    ).toBe(0);
    expect((await as(wade, 'GET', '/v1/connect/publish')).status).toBe(404);
  });
});

describe('MADP', () => {
  it('sees and decides only what is about its members', async () => {
    const report = (by: Session, about: Session) =>
      as(by, 'POST', '/v1/network/reports', {
        targetType: 'user',
        targetId: about.user.userId,
        reason: 'spam',
        note: '',
        clientActionId: randomUUID(),
      });
    for (const [by, about] of [
      [wendy, pia],
      [mia, wade],
      [wade, mia],
    ] as const)
      expect((await report(by, about)).status).toBeLessThan(300);
    const q = (await admin<PanelReportQueue>('GET', 'reports')).body;
    expect(q.reports.map((r) => r.subject?.userId).sort()).toEqual(
      [mia.user.userId, wade.user.userId].sort(),
    );
    const net = await h.app.get(NetworkTenant).scoped();
    const [aboutPia, aboutWade] = await Promise.all(
      [pia, wade].map((s) => net.network_reports.findOne({ subjectUserId: s.user.userId })),
    );
    const act = (id: string, action: string) =>
      admin('POST', `reports/${id}/action`, { action, note: 'Demo decision' });
    expect((await act(aboutPia!._id, 'dismiss')).status).toBe(404);
    expect((await act(aboutWade!._id, 'suspend_user')).status).toBe(400);
    expect((await as(wade, 'GET', '/v1/network/me')).status).toBe(200);
    const a = (await admin<PanelAnalytics>('GET', 'analytics')).body;
    // Mia and Wade, Max and Pia; not what happens without a member.
    expect(a.totals).toMatchObject({ listed: 2, connections: 2 });
  });
});
