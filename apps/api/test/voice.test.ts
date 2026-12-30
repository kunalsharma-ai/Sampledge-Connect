import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  DEFAULT_VOICE_SETTINGS,
  type Session,
  type SupportQueryList,
  type UploadTicket,
  type VoiceAnalytics,
  type VoiceComment,
  type VoiceDeskSubmission,
  type VoiceHome,
  type VoiceIdea,
  type VoiceModerationItem,
  type VoicePage,
  type VoiceSubmission,
  type VoiceSummary,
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

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let other: Session; // owner of another workspace
let staff: Session; // SampConnect admin
let helper: Session; // SampConnect support

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
// A plain count, not a random id: now and then a random id reads as an Aadhaar or card number, and
// the safety check rightly refuses to publish it.
let sent = 0;
const send = (s: Session, body: Record<string, unknown> = {}) =>
  call<VoiceSubmission>(s, 'POST', '/v1/voice/submissions', {
    clientId: uuidv7(),
    categoryId: 'feature',
    title: `Idea ${++sent}`,
    body: 'It would help everyone.',
    route: 'org',
    ...body,
  });
const say = (text: string) => ({ clientId: uuidv7(), text });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  other = (await registerTenant(h, 'Other Company')).session;
  staff = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, staff, 'admin');
  helper = (await registerTenant(h, 'SampConnect Help')).session;
  await grantPlatformRole(h, helper, 'support');
});
afterAll(() => h.close());

describe('sending and following a submission', () => {
  it('gets a reference, reaches the workspace team and nobody else', async () => {
    const sock = await connect(h, owner.accessToken);
    const live = nextEvent(sock, 'support:changed');
    const clientId = uuidv7();
    const r = await send(ravi, {
      clientId,
      categoryId: 'technical',
      title: 'Screen stays white',
      issueType: 'slow',
      sectionId: 'messages',
    });
    expect(r.status).toBe(201);
    expect(r.body.ref).toMatch(/^IS-[A-Z0-9]{6,}$/);
    expect(r.body).toMatchObject({ kind: 'issue', status: 'open', sectionId: 'messages' });
    expect((await live).queryId).toBe(r.body.id);
    sock.disconnect();
    // Sent twice, by retry or by a double tap: still one.
    expect((await send(ravi, { clientId, title: 'Screen stays white' })).body.id).toBe(r.body.id);

    const id = r.body.id;
    for (const s of [mia, other, staff])
      expect((await call(s, 'GET', `/v1/voice/submissions/${id}`)).status).toBe(404);
    expect((await call(mia, 'GET', '/v1/voice-desk/submissions')).status).toBe(403);
    expect((await call(other, 'GET', `/v1/voice-desk/submissions/${id}`)).status).toBe(404);
    expect((await call(staff, 'GET', `/v1/platform/voice/submissions/${id}`)).status).toBe(404);
    const desk = await call<VoicePage<VoiceSummary>>(
      owner,
      'GET',
      `/v1/voice-desk/submissions?q=${r.body.ref}`,
    );
    expect(desk.body.items.map((i) => i.id)).toEqual([id]);
  });

  it('keeps what goes straight to SampConnect out of the workspace’s desk', async () => {
    const { body } = await send(ravi, { route: 'platform', title: 'About my own company' });
    expect((await call(owner, 'GET', `/v1/voice-desk/submissions/${body.id}`)).status).toBe(404);
    const old = await call<SupportQueryList>(owner, 'GET', '/v1/support/admin/queries');
    expect(old.body.items.map((q) => q.queryId)).not.toContain(body.id);
    const seen = await call<VoiceDeskSubmission>(
      helper,
      'GET',
      `/v1/platform/voice/submissions/${body.id}`,
    );
    expect(seen.body).toMatchObject({ requesterName: 'Ravi Kumar' });
    expect(seen.body.organizationName).toBeTruthy();
  });

  it('runs the whole conversation: question back, answer, notes, status, rating', async () => {
    const { body: s } = await send(ravi, { categoryId: 'question', title: 'How do I export?' });
    const desk = `/v1/voice-desk/submissions/${s.id}`;
    const mine = `/v1/voice/submissions/${s.id}`;
    const asked = await call<VoiceDeskSubmission>(owner, 'POST', `${desk}/replies`, {
      ...say('Which report?'),
      needsInfo: true,
    });
    expect(asked.body.status).toBe('needs_info');
    await call(owner, 'POST', `${desk}/notes`, say('Private to us'));
    let seen = (await call<VoiceSubmission>(ravi, 'GET', mine)).body;
    expect(seen.unread).toBe(true);
    expect(JSON.stringify(seen)).not.toContain('Private to us');
    await call(ravi, 'POST', `${mine}/read`, {});
    seen = (await call<VoiceSubmission>(ravi, 'GET', mine)).body;
    expect(seen.unread).toBe(false);
    expect(
      (await call<VoiceSubmission>(ravi, 'POST', `${mine}/replies`, say('Monthly'))).body.status,
    ).toBe('open');
    const answered = await call<VoiceDeskSubmission>(
      owner,
      'POST',
      `${desk}/replies`,
      say('Use Export.'),
    );
    expect(answered.body.status).toBe('answered');
    const replyId = answered.body.replies.at(-1)!.replyId;
    const helpful = await call<VoiceSubmission>(ravi, 'PUT', `${mine}/replies/${replyId}/helpful`, {
      helpful: true,
    });
    expect(helpful.body.replies.at(-1)!.helpful).toBe(true);
    // Rated only once it is done, and never by somebody else.
    expect((await call(ravi, 'PUT', `${mine}/rating`, { stars: 5 })).status).toBe(409);
    await call(owner, 'PATCH', desk, { status: 'resolved', priority: 'high' });
    expect((await call(mia, 'PUT', `${mine}/rating`, { stars: 1 })).status).toBe(404);
    const rated = await call<VoiceSubmission>(ravi, 'PUT', `${mine}/rating`, {
      stars: 4,
      helpful: true,
    });
    expect(rated.body.rating).toMatchObject({ stars: 4, helpful: true });
    expect(rated.body.events.map((e) => e.kind)).toEqual(
      expect.arrayContaining(['submitted', 'reply', 'status', 'rated']),
    );
    expect(rated.body.events.map((e) => e.kind)).not.toContain('priority');
    const notes = await call<{ items: { kind: string; voiceId?: string }[] }>(
      ravi,
      'GET',
      '/v1/notifications',
    );
    expect(notes.body.items.some((n) => n.kind.startsWith('voice_') && n.voiceId === s.id)).toBe(
      true,
    );
  });

  it('gives work to people who can answer and passes on to SampConnect', async () => {
    const { body: s } = await send(ravi);
    const desk = `/v1/voice-desk/submissions/${s.id}`;
    expect((await call(owner, 'PATCH', desk, { assigneeId: mia.user.userId })).status).toBe(400);
    const saved = await call(owner, 'PUT', '/v1/voice-desk/settings', {
      ...DEFAULT_VOICE_SETTINGS,
      agentIds: [mia.user.userId],
    });
    expect(saved.status).toBe(200);
    const given = await call<VoiceDeskSubmission>(owner, 'PATCH', desk, {
      assigneeId: mia.user.userId,
    });
    expect(given.body.assigneeName).toBe('Mia Chen');
    // A chosen member answers, and nothing more.
    expect((await call(mia, 'GET', desk)).status).toBe(200);
    for (const p of ['settings', 'analytics', 'ideas'])
      expect((await call(mia, 'GET', `/v1/voice-desk/${p}`)).status).toBe(403);
    await call(owner, 'POST', `${desk}/notes`, say('Workspace only'));
    const on = await call<VoiceDeskSubmission>(owner, 'PATCH', desk, { route: 'platform' });
    expect(on.body.route).toBe('platform');
    expect((await call(owner, 'PATCH', desk, { status: 'resolved' })).status).toBe(409);
    const theirs = await call<VoiceDeskSubmission>(
      helper,
      'GET',
      `/v1/platform/voice/submissions/${s.id}`,
    );
    expect(theirs.body.notes).toEqual([]);
    expect((await call(helper, 'GET', '/v1/platform/voice/settings')).status).toBe(403);
    expect((await call(owner, 'GET', '/v1/platform/voice/submissions')).status).toBe(403);
  });

  it('joins duplicates and tells both people the same news', async () => {
    const a = (await send(ravi, { categoryId: 'technical', title: 'Crash on open' })).body;
    const b = (await send(mia, { categoryId: 'technical', title: 'It crashes' })).body;
    const merged = await call<VoiceDeskSubmission>(
      owner,
      'POST',
      `/v1/voice-desk/submissions/${b.id}/merge`,
      { intoRef: a.ref },
    );
    expect(merged.body.merged.map((m) => m.ref)).toEqual([b.ref]);
    await call(owner, 'PATCH', `/v1/voice-desk/submissions/${a.id}`, { status: 'resolved' });
    const seen = (await call<VoiceSubmission>(mia, 'GET', `/v1/voice/submissions/${b.id}`)).body;
    expect(seen).toMatchObject({ status: 'resolved', mergedInto: { id: '', ref: a.ref } });
    expect(JSON.stringify(seen)).not.toContain('Crash on open');
  });
});

describe('files', () => {
  const file = (s: Session, f: Record<string, unknown> = {}) =>
    call<UploadTicket>(s, 'POST', '/v1/voice/uploads', {
      fileName: 'error.png',
      mimeType: 'image/png',
      sizeBytes: 1000,
      route: 'org',
      ...f,
    });

  it('refuses programs, and files that belong to somebody else', async () => {
    expect(
      (await file(ravi, { fileName: 'run.exe', mimeType: 'application/x-msdownload' })).status,
    ).toBe(400);
    const t = await file(ravi);
    expect(t.status).toBe(201);
    expect((await send(mia, { attachmentIds: [t.body.attachment.attachmentId] })).status).toBe(400);
  });
});

describe('IdeaSphere', () => {
  const live = async (s: Session, share: string, route = 'org') => {
    const r = await send(s, {
      share,
      route,
      title: `Dark calendar ${++sent}`,
      body: 'Mail me at ravi@example.com',
    });
    const base = route === 'org' ? '/v1/voice-desk' : '/v1/platform/voice';
    const team = route === 'org' ? owner : staff;
    const ideaId = r.body.idea!.ideaId;
    await call(team, 'PATCH', `${base}/ideas/${ideaId}`, { state: 'live' });
    return { ideaId, sub: r.body };
  };

  it('publishes nothing without permission and approval', async () => {
    expect((await send(ravi)).body.idea).toBeNull();
    const issue = await send(ravi, { categoryId: 'technical', share: 'named' });
    expect(issue.body).toMatchObject({ share: 'private', idea: null });
    const waiting = await send(ravi, { share: 'named' });
    expect(waiting.body.idea).toMatchObject({ state: 'review' });
    expect((await call(mia, 'GET', `/v1/voice/ideas/${waiting.body.idea!.ideaId}`)).status).toBe(
      404,
    );
  });

  it('hides who wrote an anonymous one and any contact details', async () => {
    const { ideaId, sub } = await live(ravi, 'anonymous');
    const r = await call<VoiceIdea>(mia, 'GET', `/v1/voice/ideas/${ideaId}`);
    const text = JSON.stringify(r.body);
    expect(r.body.authorName).toBeNull();
    for (const secret of ['ravi@example.com', 'Ravi', ravi.user.userId, sub.id, sub.ref])
      expect(text).not.toContain(secret);
    // Another workspace never sees this one's ideas.
    expect((await call(other, 'GET', `/v1/voice/ideas/${ideaId}`)).status).toBe(404);
    // Taking permission back removes the copy.
    await call(ravi, 'PATCH', `/v1/voice/submissions/${sub.id}`, { share: 'private' });
    expect((await call(mia, 'GET', `/v1/voice/ideas/${ideaId}`)).status).toBe(404);
  });

  it('counts one vote per person, follows, reacts, comments and reports', async () => {
    const { ideaId } = await live(ravi, 'named', 'platform');
    const path = `/v1/voice/ideas/${ideaId}`;
    await Promise.all([1, 2, 3].map(() => call(other, 'PUT', `${path}/me`, { vote: true })));
    const mine = await call<VoiceIdea>(mia, 'PUT', `${path}/me`, {
      vote: true,
      follow: true,
      reaction: '❤️',
    });
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({
      votes: 2,
      authorName: 'Ravi Kumar',
      me: { vote: true, follow: true },
    });
    expect((await call<VoiceIdea>(mia, 'PUT', `${path}/me`, { vote: false })).body.votes).toBe(1);
    const c = await call<VoiceComment>(
      other,
      'POST',
      `${path}/comments`,
      say('Yes please, call +91 98765 43210'),
    );
    expect(c.body.text).not.toContain('98765');
    expect((await call<VoiceIdea>(mia, 'GET', path)).body.comments).toBe(1);
    // Only its writer or the team removes a comment.
    await call(mia, 'DELETE', `${path}/comments/${c.body.commentId}`);
    expect((await call<VoiceIdea>(mia, 'GET', path)).body.comments).toBe(1);
    await call(mia, 'POST', `${path}/report`, { reason: 'spam', commentId: c.body.commentId });
    const reported = await call<VoicePage<VoiceModerationItem>>(
      staff,
      'GET',
      '/v1/platform/voice/ideas?view=reported',
    );
    expect(reported.body.items[0]!.reports).toHaveLength(1);
    expect(
      (await call(owner, 'PATCH', `/v1/voice-desk/ideas/${ideaId}`, { state: 'hidden' })).status,
    ).toBe(404);
    await call(staff, 'PATCH', `/v1/platform/voice/ideas/${ideaId}`, { stage: 'planned' });
    const planned = await call<VoicePage<VoiceIdea>>(mia, 'GET', '/v1/voice/ideas?view=planned');
    expect(planned.body.items.map((i) => i.ideaId)).toContain(ideaId);
    await call(staff, 'PATCH', `/v1/platform/voice/ideas/${ideaId}`, { state: 'hidden' });
    expect((await call(mia, 'GET', path)).status).toBe(404);
  });
});

describe('numbers and settings', () => {
  it('counts real records only', async () => {
    const a = (await call<VoiceAnalytics>(owner, 'GET', '/v1/voice-desk/analytics?days=30')).body;
    const list = (
      await call<VoicePage<VoiceSummary>>(owner, 'GET', '/v1/voice-desk/submissions?status=all')
    ).body;
    expect(a.total).toBe(list.items.length);
    expect(a.byKind.reduce((n, k) => n + k.count, 0)).toBe(a.total);
    expect(a.ratings).toMatchObject({ count: 1, average: 4 });
    const none = (await call<VoiceAnalytics>(other, 'GET', '/v1/voice-desk/analytics')).body;
    expect(none).toMatchObject({ total: 0, avgFirstResponseMs: null, ratings: { average: null } });
  });

  it('follows who may submit, own categories, and IdeaSphere switched off', async () => {
    await call(other, 'PUT', '/v1/voice-desk/settings', {
      ...DEFAULT_VOICE_SETTINGS,
      ideas: false,
      customCategories: [{ id: 'c-canteen', label: 'Canteen', kind: 'feedback' }],
    });
    const home = (await call<VoiceHome>(other, 'GET', '/v1/voice/me')).body;
    expect(home.ideas).toBe(false);
    expect(home.rules.org!.categories.map((c) => c.id)).toContain('c-canteen');
    expect(home.rules.org!.responseTime).toBeNull();
    expect((await call(other, 'GET', '/v1/voice/ideas')).status).toBe(403);
    await call(owner, 'PUT', '/v1/voice-desk/settings', {
      ...DEFAULT_VOICE_SETTINGS,
      whoCanSubmit: 'admins',
    });
    expect((await send(ravi)).status).toBe(403);
    expect(
      (await call(ravi, 'PUT', '/v1/voice-desk/settings', DEFAULT_VOICE_SETTINGS)).status,
    ).toBe(403);
  });
});
