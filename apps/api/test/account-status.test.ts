import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SECURITY_ANNOUNCEMENT_TITLE,
  uuidv7,
  type AccountStatusCard,
  type Conversation,
  type Notification as NotificationItem,
  type SafetyAccountDetail,
  type SafetyActionRequest,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * "Suspended by SampConnect" (docs/safety.md): what other people see and hear when an account is
 * restricted, always together with the real restriction behind it.
 */
let h: Harness;
let slug: string;
let owner: Session;
let ravi: Session;
let lena: Session;
let omar: Session;
let admin: Session;
let reviewer: Session;
let stranger: Session;
let dm: Conversation;

type Failure = { error: { code: string; message: string; details?: { reason?: string } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const say = (s: Session, text: string) =>
  as<Failure>(s, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text },
  });
const login = (name: string) =>
  api<Session & Failure>(h, 'POST', '/v1/auth/login', {
    body: {
      tenantSlug: slug,
      email: `${name.toLowerCase().replace(' ', '.')}@${slug}.test`,
      password: 'temporary password 123',
      device: device(),
    },
  });
const path = () => `/v1/platform/safety/accounts/${owner.tenant.tenantId}/${ravi.user.userId}`;
const act = (body: Partial<SafetyActionRequest>, by = admin) =>
  as<SafetyAccountDetail & Failure>(by, 'POST', `${path()}/action`, {
    note: 'Looked at it with the team',
    ...body,
  });
const seen = async (s: Session, ids = '') =>
  (await as<{ items: AccountStatusCard[] }>(s, 'GET', `/v1/safety/statuses?ids=${ids}`)).body.items;
const bell = async (s: Session) =>
  (
    await as<{ items: NotificationItem[] }>(s, 'GET', '/v1/notifications?limit=50')
  ).body.items.filter((n) => n.kind === 'account_status');
async function until<T>(get: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
  let v = await get();
  for (let i = 0; i < 60 && !ok(v); i++) {
    await new Promise((r) => setTimeout(r, 50));
    v = await get();
  }
  expect(ok(v), JSON.stringify(v)).toBe(true);
  return v;
}

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Status');
  slug = acme.slug;
  owner = acme.session;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, slug, 'Lena Fischer');
  omar = await inviteAndLogin(h, owner, slug, 'Omar Haddad');
  stranger = (await registerTenant(h, 'Other Company')).session;
  const hq = await registerTenant(h, 'SampConnect HQ');
  admin = hq.session;
  reviewer = await inviteAndLogin(h, admin, hq.slug, 'Mod Erator');
  await grantPlatformRole(h, admin, 'owner');
  await grantPlatformRole(h, reviewer, 'moderator');
  dm = (
    await as<Conversation>(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [lena.user.userId],
    })
  ).body;
  expect((await say(ravi, 'Hello Lena')).status).toBe(200);
}, 90_000);
afterAll(() => h?.close());

describe('an account restricted by SampConnect', () => {
  it('a limit on messages shows as "restricted" and really stops messages', async () => {
    expect(await seen(lena)).toEqual([]);
    expect((await act({ action: 'restrict_messaging', hours: 5, notify: false })).status).toBe(200);
    expect(await seen(lena)).toMatchObject([
      { ids: [ravi.user.userId], status: 'restricted', reason: null, until: expect.any(String) },
    ]);
    expect((await say(ravi, 'Can I write?')).status).toBe(403);
    // Nobody was told, so nobody hears that it is over either.
    expect((await act({ action: 'lift' })).status).toBe(200);
    expect(await seen(lena)).toEqual([]);
    expect(await bell(lena)).toEqual([]);
    expect((await say(ravi, 'Thanks')).status).toBe(200);
  });

  it('a review locks without an end, and only those who wrote together are told', async () => {
    const socket = await connect(h, lena.accessToken);
    const live = new Promise<{ kind: string }>((r) => socket.once('safety:changed', r));
    const r = await act({ action: 'review' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.lock).toMatchObject({ kind: 'review', until: null, needsApproval: true });
    expect(r.body.shown).toMatchObject({ status: 'review' });
    expect(await live).toMatchObject({ kind: 'statuses' });
    socket.close();
    expect((await login('Ravi Kumar')).status).toBe(403);
    expect((await as(ravi, 'GET', '/v1/me')).status).toBe(401);

    const [n] = await until(
      () => bell(lena),
      (x) => x.length === 1,
    );
    expect(n!.preview).toMatch(/security review/);
    // Neither why, nor the note.
    expect(JSON.stringify(n)).not.toMatch(/team|harass|violation/i);
    // A colleague who never wrote with Ravi sees the badge, but gets no notification.
    expect(await seen(omar)).toMatchObject([{ status: 'review' }]);
    expect(await bell(omar)).toEqual([]);
    // Another company learns nothing, even when it asks for the id.
    expect(await seen(stranger, ravi.user.userId)).toEqual([]);
  });

  it('becomes a suspension until further notice, and the reason stays hidden until approved', async () => {
    const r = await act({ action: 'suspend', noEnd: true });
    expect(r.body.lock).toMatchObject({ kind: 'manual', until: null });
    expect(await seen(lena)).toMatchObject([{ status: 'suspended', until: null, reason: null }]);
    expect(
      (
        await until(
          () => bell(lena),
          (x) => /restricted/.test(x[0]?.preview ?? ''),
        )
      ).length,
    ).toBe(1);

    const why = { action: 'disclose', category: 'harassment' } as const;
    expect((await act(why, reviewer)).status).toBe(403);
    expect((await act(why)).status).toBe(200);
    expect(await seen(lena)).toMatchObject([{ reason: 'harassment' }]);
    await act({ action: 'disclose', category: null });
    expect(await seen(lena)).toMatchObject([{ reason: null }]);
  });

  it('refuses calls and new groups with the person, but keeps the chat', async () => {
    const call = await as<Failure>(lena, 'POST', '/v1/calls', {
      conversationId: dm.conversationId,
      kind: 'audio',
    });
    expect(call.status).toBeGreaterThanOrEqual(400);
    const group = await as<Failure>(lena, 'POST', '/v1/conversations', {
      kind: 'group',
      title: 'Lunch',
      memberIds: [ravi.user.userId, omar.user.userId],
    });
    expect(group.status).toBe(403);
    expect(group.body.error.details?.reason).toBe('account_restricted');
    // The person finds it later; nothing is lost.
    expect((await say(lena, 'Talk when you are back')).status).toBe(200);
  });

  it('is announced more widely only by a Console Admin, in words they chose', async () => {
    const text = 'The account of Ravi Kumar has been temporarily restricted by SampConnect.';
    const announce = (by: Session, audience: string) =>
      as<Failure>(by, 'POST', `${path()}/announcement`, { text, audience });
    expect((await announce(reviewer, 'workspace')).status).toBe(403);
    expect((await announce(owner, 'workspace')).status).toBe(403);
    const ok = await announce(admin, 'workspace');
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const shown = async (s: Session) =>
      JSON.stringify((await as(s, 'GET', '/v1/system/notices')).body);
    expect(await shown(omar)).toContain(SECURITY_ANNOUNCEMENT_TITLE);
    expect(await shown(stranger)).not.toContain(SECURITY_ANNOUNCEMENT_TITLE);
    const d = await as<SafetyAccountDetail>(admin, 'GET', path());
    expect(d.body.history.some((x) => x.action === 'safety.announced')).toBe(true);
  });

  it('an appeal changes nothing by itself', async () => {
    const token = (await login('Ravi Kumar')).body.error.details as { appealToken?: string };
    expect(token.appealToken).toBeTruthy();
    const r = await fetch(`${h.url}/v1/safety/portal/messages`, {
      method: 'POST',
      headers: { authorization: `Appeal ${token.appealToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'This was a misunderstanding, please have a look.' }),
    });
    expect(r.status, await r.text()).toBeLessThan(300);
    expect((await login('Ravi Kumar')).status).toBe(403);
    expect(await seen(lena)).toMatchObject([{ status: 'suspended' }]);
  });

  it('permanently disabled: closed for messages, nothing deleted', async () => {
    expect((await act({ action: 'ban' })).status).toBe(200);
    expect(await seen(lena)).toMatchObject([{ status: 'disabled' }]);
    const r = await say(lena, 'Are you there?');
    expect(r.status).toBe(403);
    expect(r.body.error.details?.reason).toBe('account_disabled');
    const old = await as(lena, 'GET', `/v1/conversations/${dm.conversationId}/messages`);
    expect(JSON.stringify(old.body)).toContain('Hello Lena');
  });

  it('given back: everything works, and exactly those who were told hear it', async () => {
    expect((await act({ action: 'reactivate' })).body.shown).toMatchObject({ status: 'lifted' });
    expect(await seen(lena)).toMatchObject([{ status: 'lifted', reason: null }]);
    expect(await seen(omar)).toEqual([]);
    await until(
      () => bell(lena),
      (x) => /restored/.test(x[0]?.preview ?? ''),
    );
    // An announcement that said otherwise is gone.
    await until(
      async () => JSON.stringify((await as(omar, 'GET', '/v1/system/notices')).body),
      (x) => !x.includes(SECURITY_ANNOUNCEMENT_TITLE),
    );
    expect(await bell(omar)).toEqual([]);
    ravi = (await login('Ravi Kumar')).body;
    expect((await say(ravi, 'I am back')).status).toBe(200);
    expect((await say(lena, 'Welcome back')).status).toBe(200);
  });

  it('a Console Admin closes any account for a month and opens it again on the first day', async () => {
    const mia = await inviteAndLogin(h, owner, slug, 'Mia Torres');
    const at = `/v1/platform/safety/accounts/${owner.tenant.tenantId}/${mia.user.userId}`;
    const act = (by: Session, body: SafetyActionRequest) =>
      as<SafetyAccountDetail & Failure>(by, 'POST', `${at}/action`, body);
    // Found by name although nothing was ever reported about this person.
    const found = await as<{ items: { person: { userId: string } }[] }>(
      admin,
      'GET',
      '/v1/platform/safety/accounts?status=all&q=Mia%20Torres',
    );
    expect(found.body.items.map((x) => x.person.userId)).toContain(mia.user.userId);

    const month = {
      action: 'suspend',
      note: 'Asked for by the workspace',
      hours: 720,
      category: 'spam',
    } as const;
    expect((await act(owner, month)).status).toBe(403); // a workspace owner is no Console Admin
    const off = await act(admin, month);
    expect(off.body.lock!.category).toBe('spam');
    expect(Date.parse(off.body.lock!.until!) - Date.now()).toBeGreaterThan(29 * 86_400_000);
    expect((await as(mia, 'GET', '/v1/me')).status).toBe(401);
    expect((await login('Mia Torres')).status).toBe(403);

    const back = { action: 'lift', note: 'Sorted out with the workspace' } as const;
    expect((await act(owner, back)).status).toBe(403);
    expect((await act(reviewer, back)).status).toBe(403);
    expect((await act(admin, { ...back, note: '' })).status).toBe(400);
    expect((await act(admin, back)).body.lock).toBeNull();
    expect((await login('Mia Torres')).status).toBe(200);
    const d = await as<SafetyAccountDetail>(admin, 'GET', at);
    expect(d.body.history.map((x) => x.action)).toEqual(
      expect.arrayContaining(['safety.suspend', 'safety.lift']),
    );
  });
});
