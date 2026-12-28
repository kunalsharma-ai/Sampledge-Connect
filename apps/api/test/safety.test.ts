import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Conversation,
  type SafetyAccountDetail,
  type SafetyAppealRow,
  type SafetyBlockDetails,
  type SafetyOverview,
  type SafetyStanding,
  type SafetyTermPage,
  type Session,
  uuidv7,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Platform safety (docs/safety.md). Fixtures are deliberately mild (everyday swear words and
 * obviously fake threats); real harmful material is never used as test data.
 */
let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let owner: Session;
let ravi: Session;
let lena: Session;
let consoleAdmin: Session;
let dm: Conversation;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const send = (s: Session, text: string) =>
  as<{ error: { code: string; details?: SafetyBlockDetails } }>(
    s,
    'POST',
    `/v1/conversations/${dm.conversationId}/messages`,
    {
      clientMessageId: uuidv7(),
      content: { text },
    },
  );
const raviEmail = () => `ravi.kumar@${acme.slug}.test`;
const login = () =>
  api<{ error: { code: string; details?: { reason: string } } }>(h, 'POST', '/v1/auth/login', {
    body: {
      tenantSlug: acme.slug,
      email: raviEmail(),
      password: 'temporary password 123',
      device: device(),
    },
  });

beforeAll(async () => {
  h = await startHarness();
  acme = await registerTenant(h, 'Acme Safety');
  owner = acme.session;
  ravi = await inviteAndLogin(h, owner, acme.slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, acme.slug, 'Lena Fischer');
  dm = (
    await as<Conversation>(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [lena.user.userId],
    })
  ).body;
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
}, 90_000);

afterAll(async () => {
  await h?.close();
});

describe('platform safety', () => {
  it('seeds the multilingual dictionary and reports a native engine', async () => {
    const o = await as<SafetyOverview>(consoleAdmin, 'GET', '/v1/platform/safety/overview');
    expect(o.status).toBe(200);
    expect(o.body.engine).toMatchObject({ native: true, aiUsed: false, externalServices: false });
    expect(o.body.dictionary.terms).toBeGreaterThan(3000);
    expect(o.body.dictionary.languages).toBeGreaterThan(30);
    const page = await as<SafetyTermPage>(
      consoleAdmin,
      'GET',
      '/v1/platform/safety/terms?language=hi',
    );
    expect(page.body.total).toBeGreaterThan(0);
  });

  it('lets ordinary messages through and blocks a disguised swear word on the server', async () => {
    expect((await send(ravi, 'Can we move the review to 4 pm?')).status).toBe(200);
    const blocked = await send(ravi, 'this is sh1t');
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('CONTENT_BLOCKED');
    expect(blocked.body.error.details?.safety.category).toBe('profanity');
    const standing = await as<SafetyStanding>(ravi, 'GET', '/v1/safety/me');
    expect(standing.body.violations.length).toBe(1);
    // Mild and only once: blocked, but it doesn't count.
    expect(blocked.body.error.details?.safety.kind).toBe('mild');
    expect(standing.body.points).toBe(0);
  });

  it('does not punish someone asking for help', async () => {
    const r = await send(lena, 'I want to die, I need help');
    expect(r.status).toBe(200);
    const standing = await as<SafetyStanding>(lena, 'GET', '/v1/safety/me');
    expect(standing.body.points).toBe(0);
  });

  it('opens a case for a report', async () => {
    const r = await as<{ caseNo: string }>(lena, 'POST', '/v1/safety/reports', {
      targetType: 'profile',
      targetId: ravi.user.userId,
      reason: 'harassment',
      details: 'Rude in our chat',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.caseNo).toMatch(/^SC-/);
  });

  it('only a console admin can ban; the ban signs the person out and blocks sign-in', async () => {
    const path = `/v1/platform/safety/accounts/${owner.tenant.tenantId}/${ravi.user.userId}/action`;
    // The workspace owner is not a console admin.
    expect((await as(owner, 'POST', path, { action: 'ban', note: 'Not allowed' })).status).toBe(
      403,
    );
    // A ban needs a review note.
    expect((await as(consoleAdmin, 'POST', path, { action: 'ban' })).status).toBe(400);
    const ban = await as<SafetyAccountDetail>(consoleAdmin, 'POST', path, {
      action: 'ban',
      note: 'Reviewed repeated abuse reports',
    });
    expect(ban.status).toBe(200);
    expect(ban.body.person.status).toBe('banned');

    expect((await as(ravi, 'GET', '/v1/safety/me')).status).toBe(401);
    const l = await login();
    expect(l.status).toBe(403);
    expect(l.body.error.details?.reason, JSON.stringify(l.body)).toBe('account_banned');

    // The workspace owner reactivating the member does not lift a platform ban.
    await as(owner, 'PATCH', `/v1/users/${ravi.user.userId}`, { status: 'active' });
    expect((await login()).status).toBe(403);
  });

  it('a banned person appeals signed out, and only the console can reactivate', async () => {
    const detail = await as<SafetyAccountDetail>(
      consoleAdmin,
      'GET',
      `/v1/platform/safety/accounts/${owner.tenant.tenantId}/${ravi.user.userId}`,
    );
    const caseNo = detail.body.history.find((x) => x.action === 'safety.ban')?.caseNo;
    expect(caseNo, JSON.stringify(detail.body.history)).toBeTruthy();
    const appeal = await api(h, 'POST', '/v1/safety/appeals/public', {
      body: {
        email: raviEmail(),
        caseNo,
        message: 'Please review my account again, it was a misunderstanding.',
      },
    });
    expect(appeal.status).toBe(202);
    // Same answer for a wrong email (no account probing).
    const wrong = await api(h, 'POST', '/v1/safety/appeals/public', {
      body: { email: 'someone@else.test', caseNo, message: 'Please review my account again.' },
    });
    expect(wrong.status).toBe(202);

    const list = await as<SafetyAppealRow[]>(
      consoleAdmin,
      'GET',
      '/v1/platform/safety/appeals?status=open',
    );
    const mine = list.body.find((a) => a.person?.userId === ravi.user.userId);
    expect(mine).toBeTruthy();
    expect(list.body.filter((a) => a.person?.userId === ravi.user.userId)).toHaveLength(1);
    expect(
      (
        await as(owner, 'POST', `/v1/platform/safety/appeals/${mine!.appealId}/decision`, {
          decision: 'accept',
          note: 'ok',
        })
      ).status,
    ).toBe(403);
    const ok = await as(
      consoleAdmin,
      'POST',
      `/v1/platform/safety/appeals/${mine!.appealId}/decision`,
      {
        decision: 'accept',
        note: 'Appeal accepted after review',
      },
    );
    expect(ok.status).toBe(200);
    expect((await login()).status).toBe(200);
  });

  it('console dictionary changes take effect, and the audit trail records them', async () => {
    const add = await as<{ id: string }>(consoleAdmin, 'POST', '/v1/platform/safety/terms', {
      term: 'flibbertigibbet',
      language: 'en',
      category: 'profanity',
      severity: 2,
    });
    expect(add.status, JSON.stringify(add.body)).toBe(201);
    const test = await as<{ decision: string }>(consoleAdmin, 'POST', '/v1/platform/safety/test', {
      text: 'you flibbertigibbet',
    });
    expect(test.body.decision).toBe('block');
    const audit = await as<{ items: { action: string }[] }>(
      consoleAdmin,
      'GET',
      '/v1/platform/safety/audit',
    );
    const actions = audit.body.items.map((i) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['safety.ban']));
    expect(actions).toContain('safety.policy_changed');
  });
});
