import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type MySafety,
  type Notification,
  type SafetyBlockDetails,
  type SafetyBlockedPerson,
  type SafetyCaseDetail,
  type SafetyCasePage,
  type SafetyNotice,
  type SafetyNoticeResult,
  type SafetyPrivacy,
  type SafetyReport,
  type SafetySettingsView,
  type SafetyViolationPage,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** "Your Safety Matters" and My Safety & Privacy (docs/safety.md). The "bad" words are invented. */
let h: Harness;
let slug: string;
let owner: Session;
let ravi: Session;
let lena: Session;
let omar: Session;
let mia: Session;
let admin: Session;
let dm: Conversation;
let group: Conversation;

type Failure = { error: { code: string; message: string; details?: SafetyBlockDetails } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const say = (s: Session, c: Conversation, text: string) =>
  as<Failure>(s, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text },
  });
const chat = async (s: Session, memberId: string) =>
  (await as<Conversation>(s, 'POST', '/v1/conversations', { kind: 'dm', memberIds: [memberId] }))
    .body;
const settled = () => new Promise((r) => setTimeout(r, 400));
const notices = async (s: Session, fresh = true) => {
  await settled();
  return (
    await as<{ items: SafetyNotice[] }>(s, 'GET', `/v1/safety/notices${fresh ? '?new=1' : ''}`)
  ).body.items;
};
const act = (s: Session, id: string, body: unknown) =>
  as<SafetyNoticeResult>(s, 'POST', `/v1/safety/notices/${id}`, body);
const bell = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter(
    (n) => n.kind === 'safety_notice',
  );
const cases = async (q: string) =>
  (await as<SafetyCasePage>(admin, 'GET', `/v1/platform/safety/cases?${q}`)).body.items;

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Acme Protect');
  slug = acme.slug;
  owner = acme.session;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, slug, 'Lena Fischer');
  omar = await inviteAndLogin(h, owner, slug, 'Omar Said');
  mia = await inviteAndLogin(h, owner, slug, 'Mia Chen');
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin, 'owner');
  dm = await chat(ravi, lena.user.userId);
  group = (
    await as<Conversation>(lena, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Launch team',
      memberIds: [ravi, omar, mia].map((s) => s.user.userId),
    })
  ).body;
  for (const [term, severity, category] of [
    ['zorgblat', 3, 'harassment'],
    ['threatblat', 4, 'violence_threats'],
  ] as const) {
    const r = await as(admin, 'POST', '/v1/platform/safety/terms', {
      term,
      language: 'en',
      category,
      severity,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }
  // The ladder has its own test; here one person writes many blocked messages.
  const { settings } = (await as<SafetySettingsView>(admin, 'GET', '/v1/platform/safety/settings'))
    .body;
  settings.enforcement.warnings = 10;
  const saved = await as(admin, 'PUT', '/v1/platform/safety/settings', settings);
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
}, 90_000);
afterAll(() => h?.close());

describe('the person it was meant for', () => {
  let first: SafetyNotice;

  it('is told at once, without the words, and never receives them', async () => {
    const socket = await connect(h, lena.accessToken);
    const live = nextEvent(socket, 'safety:changed');
    expect((await say(ravi, dm, 'you zorgblat')).status).toBe(422);
    expect(await live).toEqual({ kind: 'notice' });
    socket.disconnect();

    [first] = (await notices(lena)) as [SafetyNotice];
    expect(first).toMatchObject({
      sender: { userId: ravi.user.userId, name: 'Ravi Kumar' },
      group: null,
      category: 'harassment',
      hidden: 'text',
      count: 1,
      repeated: false,
      look: 'shield',
      title: 'Your Safety Matters!',
      state: 'new',
    });
    expect(first.reference).toMatch(/^SI-/);
    const b = await bell(lena);
    expect(b).toHaveLength(1);
    const messages = await as(lena, 'GET', `/v1/conversations/${dm.conversationId}/messages`);
    for (const x of [first, b, messages.body]) expect(JSON.stringify(x)).not.toMatch(/zorgblat/i);
    // The sender gets no notice, and nobody else can open it.
    expect(await notices(ravi)).toEqual([]);
    expect((await act(omar, first.id, { action: 'dismiss' })).status).toBe(404);
  });

  it('gets one notice for several attempts, and moderators hear about the targeting', async () => {
    expect((await say(ravi, dm, 'zorgblat number two')).status).toBe(422);
    expect(await cases('source=targeting')).toEqual([]);
    expect((await say(ravi, dm, 'z o r g b l a t again')).status).toBe(422);
    const all = await notices(lena);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: first.id, count: 3, repeated: true });
    expect(await bell(lena)).toHaveLength(1);
    const [c] = await cases('source=targeting');
    expect(c).toMatchObject({ priority: 'high', subject: { userId: ravi.user.userId } });
  });

  it('dismisses it: nothing else changes', async () => {
    const r = await act(lena, first.id, { action: 'dismiss' });
    expect(r.body).toMatchObject({ caseNo: null, notice: { state: 'seen', blocked: false } });
    expect(await notices(lena)).toEqual([]);
    expect(await notices(lena, false)).toHaveLength(1);
    expect((await bell(lena))[0]!.readAt).toBeTruthy();
    expect((await say(ravi, dm, 'Sorry about that')).status).toBeLessThan(300);
  });

  it('reports it: one case, the reporter is never named to the sender', async () => {
    const r = await act(lena, first.id, { action: 'report', details: 'He keeps doing this' });
    expect(r.body.caseNo).toMatch(/^SC-/);
    expect(r.body.notice.reported).toBe(true);
    // Pressed twice: the same case, not a second report.
    const twice = await act(lena, first.id, { action: 'report' });
    expect(twice.body.caseNo).toBe(r.body.caseNo);
    const [c] = await cases(`source=report&q=${r.body.caseNo}`);
    const d = await as<SafetyCaseDetail>(admin, 'GET', `/v1/platform/safety/cases/${c!.caseId}`);
    expect(d.body).toMatchObject({
      reports: 1,
      evidenceKept: true,
      reporter: { userId: lena.user.userId },
      subject: { userId: ravi.user.userId },
    });
    const mine = await as<MySafety>(lena, 'GET', '/v1/safety/mine');
    expect(mine.body.reports).toMatchObject([
      { caseNo: r.body.caseNo, about: { name: 'Ravi Kumar' }, state: 'received' },
    ]);
    const standing = await as(ravi, 'GET', '/v1/safety/me');
    expect(JSON.stringify(standing.body)).not.toMatch(/Lena|reported/);
    expect((await as<MySafety>(ravi, 'GET', '/v1/safety/mine')).body.reports).toEqual([]);
  });

  it('blocks and reports at once; the blocked person cannot write, call, edit or start again', async () => {
    const sent = await as<{ message: { messageId: string } }>(
      ravi,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      { clientMessageId: uuidv7(), content: { text: 'Can we talk?' } },
    );
    const omarsDm = await chat(ravi, omar.user.userId);
    expect((await say(ravi, omarsDm, 'threatblat')).status).toBe(422);
    const [n] = await notices(omar);
    expect(n).toMatchObject({ look: 'alert', category: 'violence_threats' });
    const r = await act(omar, n!.id, { action: 'block_report', reason: 'violence' });
    expect(r.body).toMatchObject({ notice: { blocked: true, reported: true } });
    expect(r.body.caseNo).toMatch(/^SC-/);
    expect((await say(ravi, omarsDm, 'Hello again')).status).toBe(403);

    expect((await as(lena, 'PUT', `/v1/safety/blocks/${ravi.user.userId}`)).status).toBe(204);
    expect((await say(ravi, dm, 'Hello?')).status).toBe(403);
    const edit = await as(ravi, 'PATCH', `/v1/messages/${sent.body.message.messageId}`, {
      content: { text: 'You can’t stop me' },
    });
    expect(edit.status).toBe(403);
    const again = await as(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [lena.user.userId],
    });
    expect(again.status).toBe(403);
    // The person who blocked is told why they can't write either.
    expect((await say(lena, dm, 'Hi')).body.error.message).toMatch(/You blocked this person/);
    const groupTry = await as<Failure>(ravi, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Another way in',
      memberIds: [lena.user.userId, mia.user.userId],
    });
    expect(groupTry.status).toBe(403);
    expect(groupTry.body.error.message).not.toMatch(/block/i);
    // A personal block is not a suspension: everyone else still hears from them.
    const miasDm = await chat(ravi, mia.user.userId);
    expect((await say(ravi, miasDm, 'Morning!')).status).toBeLessThan(300);
  });

  it('hears nothing from a blocked person in shared groups', async () => {
    const mention = await as(ravi, 'POST', `/v1/conversations/${group.conversationId}/messages`, {
      clientMessageId: uuidv7(),
      content: { text: '@Lena @Mia look', mentions: [lena.user.userId, mia.user.userId] },
    });
    expect(mention.status).toBeLessThan(300);
    await settled();
    const mentions = async (s: Session) =>
      (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter(
        (n) => n.kind === 'mention',
      );
    expect(await mentions(lena)).toHaveLength(0);
    expect(await mentions(mia)).toHaveLength(1);
  });

  it('unblocks from My Safety & Privacy', async () => {
    const list = await as<{ items: SafetyBlockedPerson[] }>(lena, 'GET', '/v1/safety/blocks');
    expect(list.body.items).toMatchObject([{ userId: ravi.user.userId, name: 'Ravi Kumar' }]);
    expect((await as(lena, 'DELETE', `/v1/safety/blocks/${ravi.user.userId}`)).status).toBe(204);
    expect((await say(ravi, dm, 'Thank you')).status).toBeLessThan(300);
  });
});

describe('groups', () => {
  it('tells every member once; each decides alone and may tell the group admin', async () => {
    expect((await say(ravi, group, 'zorgblat everyone')).status).toBe(422);
    // Omar blocked Ravi before, so there is nothing left to protect him from.
    expect(await notices(omar)).toEqual([]);
    const [l] = await notices(lena);
    const [m] = await notices(mia);
    expect(l).toMatchObject({ group: { name: 'Launch team' }, canTellAdmins: true });
    expect(l!.reference).toBe(m!.reference);

    const r1 = await act(mia, m!.id, { action: 'report', tellAdmins: true });
    expect((await notices(lena))[0]).toMatchObject({ state: 'new', reported: false });
    const r2 = await act(lena, l!.id, { action: 'report' });
    expect(r2.body.caseNo).toBe(r1.body.caseNo);
    const [c] = await cases(`q=${r1.body.caseNo}`);
    expect(c!.reports).toBe(2);
    // Lena made the group. She hears that a member asked, not who.
    await settled();
    const told = (await bell(lena)).find((n) => /asked the group/.test(n.preview))!;
    expect(told.actorId).toBe(ravi.user.userId);
    expect(JSON.stringify(told)).not.toMatch(/Mia/);
  });

  it('takes the notices back when a reviewer decides that it was fine', async () => {
    const bad = await say(ravi, group, 'zorgblat is our product name');
    expect(bad.status).toBe(422);
    const found = await as<SafetyViolationPage>(
      admin,
      'GET',
      '/v1/platform/safety/violations?kind=strike',
    );
    const mine = found.body.items.filter((v) => v.surface === 'chat_group');
    for (const v of mine) {
      const done = await as(
        admin,
        'POST',
        `/v1/platform/safety/accounts/${v.person.tenantId}/${v.person.userId}/action`,
        { action: 'dismiss_violation', violationId: v.id, note: 'A product name' },
      );
      expect(done.status, JSON.stringify(done.body)).toBeLessThan(300);
    }
    expect((await notices(mia, false)).filter((n) => n.group)).toEqual([]);
    expect(await bell(mia)).toEqual([]);
  });
});

describe('My Safety & Privacy', () => {
  it('only lets people someone knows write, send files and add them to groups', async () => {
    const set = await as<SafetyPrivacy>(mia, 'PUT', '/v1/safety/privacy', {
      messagesFrom: 'known',
      groupsFrom: 'known',
      noticePush: false,
    });
    expect(set.body).toMatchObject({ messagesFrom: 'known', filesFrom: 'everyone' });
    const no = await as<Failure>(omar, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [mia.user.userId],
    });
    expect(no.body.error.message).toMatch(/people they know/);
    const added = await as<Failure>(omar, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Lunch',
      memberIds: [mia.user.userId],
    });
    expect(added.body.error.message).toMatch(/Mia Chen can only be added/);
    // The organization's owner always reaches people, and so does whoever Mia wrote to.
    expect((await say(owner, await chat(owner, mia.user.userId), 'Welcome')).status).toBeLessThan(
      300,
    );
    const mias = await chat(mia, omar.user.userId);
    expect((await say(mia, mias, 'Hi Omar')).status).toBeLessThan(300);
    expect((await say(omar, mias, 'Hi Mia')).status).toBeLessThan(300);
  });

  it('refuses strangers’ files, not their words', async () => {
    await as(lena, 'PUT', '/v1/safety/privacy', { filesFrom: 'known' });
    const c = await chat(omar, lena.user.userId);
    const t = await as<{ uploadId: string; uploadUrl: string }>(omar, 'POST', '/v1/uploads', {
      conversationId: c.conversationId,
      fileName: 'a.txt',
      mimeType: 'text/plain',
      sizeBytes: 2,
    });
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${omar.accessToken}`,
        'content-type': 'application/octet-stream',
      },
      body: 'hi',
    });
    const a = await as<{ attachmentId: string }>(
      omar,
      'POST',
      `/v1/uploads/${t.body.uploadId}/complete`,
    );
    const r = await as<Failure>(omar, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
      clientMessageId: uuidv7(),
      content: { text: '' },
      attachmentIds: [a.body.attachmentId],
    });
    expect(r.status).toBe(403);
    expect((await say(omar, c, 'Can I send you a file?')).status).toBeLessThan(300);
  });
});

it('counts all of it in the Console, by workspace and with filters', async () => {
  const get = async (q = '') =>
    (await as<SafetyReport>(admin, 'GET', `/v1/platform/safety/report?${q}`)).body;
  const r = await get();
  expect(r.totals).toMatchObject({ protectedPeople: 2, reportedPeople: 1, personalBlocks: 1 });
  expect(r.byWorkspace).toMatchObject([{ name: 'Acme Protect' }]);
  expect((await get('severity=4')).totals.violations).toBe(1);
  expect((await get(`workspace=${owner.tenant.tenantId}`)).totals.violations).toBe(
    r.totals.violations,
  );
  expect((await get('workspace=nowhere')).totals.violations).toBe(0);
  expect((await get('status=banned')).totals.violations).toBe(0);
  expect((await get('status=warned')).totals.violations).toBeGreaterThan(0);
});
