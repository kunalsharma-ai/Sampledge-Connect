import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  HUB_DATA_SECTIONS,
  addDays,
  startOfDayIn,
  todayIn,
  uuidv7,
  type Conversation,
  type HubAccess,
  type HubContentPage,
  type HubGroupReport,
  type HubSectionData,
  type InsightGoal,
  type ReportPreview,
  type ReportRun,
  type SavedReport,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { InsightsHubService } from '../src/insights/hub.service.js';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Analytics & Insights hub (docs/insights.md) with several real accounts. */
const TZ = 'Asia/Kolkata';
const P = `period=last_7_days&tz=${encodeURIComponent(TZ)}`;
const today = todayIn(TZ);
/** An instant on a local day, at an hour. */
const at = (day: string, hour: number, min = 0) =>
  new Date(startOfDayIn(day, TZ).getTime() + (hour * 60 + min) * 60_000);

let h: Harness;
let mongo: MongoClient;
let db: Db;
let owner: Session; // work account, linked to the network
let ownerNet: Session;
let ravi: Session; // work only, never joined the network
let mia: Session;
let miaNet: Session;
let stranger: Session; // another workspace
let dm: Conversation;
let group: Conversation;

const get = <T>(s: Session, path: string) =>
  api<T>(h, 'GET', `/v1/network/insights/hub/${path}`, { token: s.accessToken });
const section = async (s: Session, id: string, q = `${P}&fresh=1`) => {
  const r = await get<HubSectionData>(s, `sections/${id}?${q}`);
  if (r.status !== 200) throw new Error(`${id} ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
const send = async (s: Session, c: string, text: string, when: Date, extra: object = {}) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text, mentions: [] }, ...extra },
  });
  if (r.status !== 200) throw new Error(`send ${r.status} ${JSON.stringify(r.body)}`);
  const id = r.body.message.messageId;
  await db
    .collection<{ _id: string }>('messages')
    .updateOne({ _id: id }, { $set: { createdAt: when } });
  return id;
};
const link = async (s: Session) =>
  (
    await api<Session>(h, 'POST', '/v1/network/link', {
      token: s.accessToken,
      body: { device: device() },
    })
  ).body;

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const t = await registerTenant(h, 'Hub Labs');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Hub');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Hub');
  ownerNet = await link(owner);
  miaNet = await link(mia);
  stranger = (await registerTenant(h, 'Other Org')).session;
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: {
        kind: 'group',
        name: 'Bid team',
        memberIds: [ravi.user.userId, mia.user.userId],
      },
    })
  ).body;
  // They have known each other for a while.
  await db
    .collection('conversation_members')
    .updateMany(
      { conversationId: { $in: [dm.conversationId, group.conversationId] } },
      { $set: { joinedAt: at(addDays(today, -60), 9) } },
    );

  // A one-to-one chat three days ago: Ravi asks, the owner answers after 10 and 20 minutes.
  const d3 = addDays(today, -3);
  await send(ravi, dm.conversationId, 'Is the tracker ready?', at(d3, 10, 0));
  await send(owner, dm.conversationId, 'Yes: https://example.com/tracker', at(d3, 10, 10));
  const q = await send(ravi, dm.conversationId, 'And the quota sheet?', at(d3, 11, 0));
  const answer = await send(owner, dm.conversationId, 'Sending it now', at(d3, 11, 20), {
    replyToMessageId: q,
  });
  await send(owner, dm.conversationId, 'Done', at(d3, 11, 25));
  await api(h, 'PUT', `/v1/messages/${answer}/reactions`, {
    token: ravi.accessToken,
    body: { emoji: '👍' },
  });
  // The previous week: two messages. The group: one today by Mia, one by the owner.
  await send(owner, dm.conversationId, 'Kick-off notes', at(addDays(today, -9), 15));
  await send(owner, dm.conversationId, 'Agenda', at(addDays(today, -9), 16));
  await send(mia, group.conversationId, 'Morning all', new Date(Date.now() - 2000));
  await send(owner, group.conversationId, 'Morning', new Date(Date.now() - 1000));
}, 60_000);

afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('Insights hub', () => {
  it('counts messaging without reading it, with the period before', async () => {
    const d = await section(owner, 'communication');
    expect(d.metrics.messagesSent).toMatchObject({ value: 4, previous: 2 });
    expect(d.metrics.messagesSent!.series).toHaveLength(7);
    expect(d.metrics.messagesSent!.series!.reduce((a, b) => a + b, 0)).toBe(4);
    expect(d.metrics.messagesReceived!.value).toBe(3);
    expect(d.metrics.linksShared!.value).toBe(1);
    expect(d.metrics.messageReplies!.value).toBe(1);
    expect(d.metrics.conversationsActive!.value).toBe(2);
    expect(d.metrics.meaningfulConversations).toMatchObject({ value: 1, previous: 0 });
    // 10 and 20 minutes: 15 on average.
    expect(d.metrics.responseTime!.value).toBe(900);
    expect(
      d.heatmaps.sending!.grid[new Date(`${addDays(today, -3)}T00:00Z`).getUTCDay()]![11],
    ).toBe(2);
    // No words, links or names anywhere in the answer.
    const text = JSON.stringify(d);
    for (const leak of ['tracker', 'example.com', 'Ravi', 'Kick-off'])
      expect(text).not.toContain(leak);
  });

  it('keeps finished days as numbers, and stays right after the messages are gone', async () => {
    const rows = await db
      .collection('insight_days')
      .find({ userId: owner.user.userId, day: { $ne: 'span' } })
      .toArray();
    expect(rows.map((r) => r.day).sort()).toEqual([addDays(today, -9), addDays(today, -3)]);
    expect(JSON.stringify(rows)).not.toContain('tracker');
    const gone = await db
      .collection('messages')
      .find({ conversationId: dm.conversationId })
      .toArray();
    await db.collection('messages').deleteMany({ conversationId: dm.conversationId });
    expect((await section(owner, 'communication')).metrics.messagesSent!.value).toBe(4);
    await db.collection('messages').insertMany(gone);
  });

  it('counts calls and meetings from their records', async () => {
    const base = await db.collection('conversations').findOne({ _id: dm.conversationId as never });
    const person = (
      userId: string,
      joinedAt: Date | null,
      leftAt: Date | null,
      state = 'left',
    ) => ({
      userId,
      state,
      joinedAt,
      leftAt,
      ringUntil: null,
    });
    const y = addDays(today, -1);
    const call = (extra: object) => ({
      _id: uuidv7(),
      tenantId: base!.tenantId,
      conversationId: dm.conversationId,
      media: 'audio',
      status: 'ended',
      startedBy: owner.user.userId,
      room: uuidv7(),
      messageId: null,
      ...extra,
    });
    const [me, r] = [owner.user.userId, ravi.user.userId];
    const video = call({
      media: 'video',
      startedAt: at(y, 10),
      endedAt: at(y, 10, 30),
      lastActivityAt: at(y, 10, 30),
      participants: [person(me, at(y, 10), at(y, 10, 30)), person(r, at(y, 10, 1), at(y, 10, 30))],
    });
    await db.collection('calls').insertMany([
      video,
      call({
        startedAt: at(y, 11),
        endedAt: at(y, 11, 1),
        lastActivityAt: at(y, 11, 1),
        unanswered: 'offline',
        participants: [person(me, at(y, 11), at(y, 11, 1)), person(r, null, null, 'missed')],
      }),
      call({
        startedBy: r,
        startedAt: at(y, 12),
        endedAt: at(y, 12, 1),
        lastActivityAt: at(y, 12, 1),
        participants: [person(r, at(y, 12), at(y, 12, 1)), person(me, null, null, 'missed')],
      }),
    ] as never[]);
    await db.collection('call_events').insertOne({
      _id: uuidv7(),
      tenantId: base!.tenantId,
      callId: video._id,
      at: at(y, 10, 5),
      type: 'screen.started',
      userId: me,
      name: null,
      data: {},
    } as never);
    const meeting = (startsAt: Date, endsAt: Date) => ({
      _id: uuidv7(),
      tenantId: base!.tenantId,
      conversationId: dm.conversationId,
      title: 'Weekly check',
      agenda: '',
      startsAt,
      endsAt,
      timeZone: TZ,
      organizerId: me,
      attendees: [
        { userId: r, response: 'accepted', optional: false },
        { userId: mia.user.userId, response: 'pending', optional: false },
      ],
      media: 'video',
      remindMinutes: [],
      remindersSent: [],
      status: 'scheduled',
      messageId: null,
      createdAt: at(y, 8),
      updatedAt: at(y, 8),
    });
    await db.collection('meetings').insertOne(meeting(at(y, 10), at(y, 10, 30)) as never);

    const d = await section(owner, 'calls');
    const v = (k: keyof typeof d.metrics) => d.metrics[k]!.value;
    expect([v('callsVideo'), v('callsVoice'), v('callsMissed'), v('callsFailed')]).toEqual([
      1, 2, 1, 1,
    ]);
    expect(v('callSuccessRate')).toBe(50);
    expect(v('callsScreen')).toBe(1);
    expect(v('meetingsAttended')).toBe(1);
    expect(v('meetingSeconds')).toBe(1800);
    // Two of the three invited came.
    expect(v('meetingAttendance')).toBe(66.7);
    // Mia did not come.
    expect((await section(mia, 'calls')).metrics.meetingsMissed!.value).toBe(1);
  });

  it('answers every section in a linked and in an unlinked work account, and in the personal one', async () => {
    for (const s of [owner, ownerNet, ravi])
      for (const id of HUB_DATA_SECTIONS) {
        const d = await section(s, id, P);
        expect(d.section).toBe(id);
        // Every number is a real one or unknown.
        for (const m of Object.values(d.metrics)) {
          expect(m.value === null || Number.isFinite(m.value)).toBe(true);
          if (m.series) expect(m.series).toHaveLength(7);
        }
      }
    const mine = await section(owner, 'overview');
    expect((await section(ownerNet, 'overview')).metrics.messagesSent).toEqual(
      mine.metrics.messagesSent,
    );
    const alone = await section(ravi, 'overview');
    expect(alone.social).toBe('not_linked');
    // Absent, not zero.
    expect(alone.metrics.followers).toBeUndefined();
    expect(alone.metrics.messagesSent!.value).toBe(2);
    expect((await get(owner, 'sections/goals')).status).toBe(404);
  });

  it('measures social results: reach, story completion and what a post led to', async () => {
    const T = { token: miaNet.accessToken };
    const st = await api<{ statusId: string }>(h, 'POST', '/v1/network/statuses', {
      token: ownerNet.accessToken,
      body: { clientStatusId: uuidv7(), kind: 'text', text: 'Hello hub', audience: 'followers' },
    });
    const me = ownerNet.user.userId;
    const sid = st.body.statusId;
    const net = await db.collection('network_profiles').findOne({ userId: me });
    const ev = (
      kind: string,
      subjectType: string,
      subjectId: string,
      when: Date,
      actor: string,
    ) => ({
      _id: uuidv7(),
      tenantId: net!.tenantId,
      ownerId: me,
      kind,
      subjectType,
      subjectId,
      actorId: actor,
      value: 1,
      meta: null,
      at: when,
      key: uuidv7(),
      source: 'live',
    });
    const y = addDays(today, -1);
    const m = miaNet.user.userId;
    await db.collection('insight_subjects').insertOne({
      _id: uuidv7(),
      tenantId: net!.tenantId,
      subjectType: 'post',
      subjectId: 'post-1',
      ownerId: me,
      format: 'photo',
      text: 'Field work in Pune',
      createdAt: at(y, 9),
      deletedAt: null,
    } as never);
    await db.collection('insight_events').insertMany([
      ev('post.published', 'post', 'post-1', at(y, 9), me),
      ev('post.impression', 'post', 'post-1', at(y, 9, 30), m),
      ev('post.reaction', 'post', 'post-1', at(y, 9, 31), m),
      ev('profile.visit', 'profile', me, at(y, 9, 40), m), // 10 minutes after the post
      ev('profile.visit', 'profile', me, at(y, 14), m), // too late to be from it
      ev('follower.gained', 'profile', me, at(y, 14, 1), m), // within a day of it
      ev('status.view', 'status', sid, new Date(), m),
      ev('status.view', 'status', sid, new Date(), 'someone-else'),
      ev('status.complete', 'status', sid, new Date(), m),
    ] as never[]);

    const posts = await section(ownerNet, 'social');
    expect(posts.metrics).toMatchObject({
      postImpressions: { value: 1 },
      postReach: { value: 1 },
      // One interaction, shown three times: the post once and the story twice.
      engagementRate: { value: 33.3 },
      visitsFromPosts: { value: 1 },
    });
    const stories = await section(owner, 'stories');
    expect(stories.metrics.storyCompletion!.value).toBe(50);
    expect(stories.metrics.storiesLive!.value).toBe(1);
    expect(stories.stories![0]).toMatchObject({ subjectId: sid, completionRate: 50 });
    const list = await get<HubContentPage>(owner, `content?${P}&sort=follows&type=post`);
    expect(list.body.items[0]).toMatchObject({ subjectId: 'post-1', follows: 1, format: 'photo' });
    expect((await get(owner, `content/post/post-1?${P}`)).body).toMatchObject({
      follows: 1,
      profileVisits: 1,
    });
    // Only its owner can open it.
    expect((await get(miaNet, `content/post/post-1?${P}`)).status).toBe(404);
    // Someone who watched to the end is reported by their app.
    const r = await api<{ accepted: number }>(h, 'POST', '/v1/network/insights/events', {
      ...T,
      body: {
        events: [
          {
            clientEventId: uuidv7(),
            kind: 'status.complete',
            subjectType: 'status',
            subjectId: sid,
          },
        ],
      },
    });
    expect(r.status).toBe(202);
    // Small groups of followers never show.
    const aud = await section(owner, 'audience');
    for (const k of ['industries', 'languages', 'regions', 'professions'])
      expect(aud.breakdowns[k]!.items).toEqual([]);
  });

  it('finds patterns only with enough data, and says what is missing', async () => {
    const d = await section(owner, 'insights');
    expect(d.gaps!.find((g) => g.id === 'publish-time')).toMatchObject({ have: 1, target: 5 });
    for (const f of d.findings!) expect(f.evidence.length).toBeGreaterThan(0);
  });

  it('opens a group report for its admins only, and notes it in the audit log', async () => {
    const path = `groups/${group.conversationId}?${P}`;
    const r = await get<HubGroupReport>(owner, path);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ members: 3, messages: 2, posters: 2 });
    expect(r.body.spread.map((x) => x.count)).toEqual([1, 2, 0, 0]);
    expect(JSON.stringify(r.body)).not.toContain('Mia');
    expect((await get(ravi, path)).status).toBe(403);
    expect((await get(stranger, path)).status).toBe(404);
    const log = await db
      .collection('audit_logs')
      .find({ action: 'analytics.group_report_viewed' })
      .toArray();
    expect(log).toHaveLength(1);
  });

  it('tracks goals from real activity: create, edit, pause, resume, reach, delete', async () => {
    const post = (path: string, body?: unknown, method = 'POST', s = owner) =>
      api<InsightGoal>(h, method as 'POST', `/v1/network/insights/hub/${path}?tz=${TZ}`, {
        token: s.accessToken,
        ...(body ? { body } : {}),
      });
    const input = {
      metric: 'messagesSent',
      target: 8,
      startDay: addDays(today, -6),
      endDay: addDays(today, 3),
    };
    const g = await post('goals', input);
    expect(g.status).toBe(201);
    expect(g.body).toMatchObject({ current: 4, percent: 50, remaining: 4, status: 'active' });
    expect(g.body.expected).toBe(6);
    // Not every figure can be a goal.
    expect((await post('goals', { ...input, metric: 'readRate' })).status).toBe(400);
    expect((await post(`goals/${g.body.goalId}/pause`)).body.status).toBe('paused');
    expect((await post(`goals/${g.body.goalId}/resume`)).body).toMatchObject({
      status: 'active',
      endDay: input.endDay,
    });
    // The personal account shows the same goal; other people don't have it.
    const same = await get<{ items: InsightGoal[] }>(ownerNet, `goals?tz=${TZ}`);
    expect(same.body.items.map((x) => x.goalId)).toEqual([g.body.goalId]);
    expect((await get<{ items: unknown[] }>(mia, `goals?tz=${TZ}`)).body.items).toEqual([]);
    expect((await post(`goals/${g.body.goalId}`, input, 'PATCH', mia)).status).toBe(404);
    const done = await post(`goals/${g.body.goalId}`, { ...input, target: 4 }, 'PATCH');
    expect(done.body).toMatchObject({ status: 'achieved', percent: 100 });
    expect(done.body.achievedAt).toBeTruthy();
    const active = await post('goals', { ...input, metric: 'activeDays', target: 7 });
    // Three days ago, yesterday (call and post) and today.
    expect(active.body.current).toBe(3);
    await post(`goals/${g.body.goalId}`, undefined, 'DELETE');
    expect((await get<{ items: unknown[] }>(owner, `goals?tz=${TZ}`)).body.items).toHaveLength(1);
  });

  it('keeps Work and Connect apart: sections, figures, goals and reports', async () => {
    const side = (s: Session, id: string, v: string) => section(s, id, `${P}&fresh=1&side=${v}`);
    // The owner's chats are all at work: none of them count on the Connect side.
    const work = await side(owner, 'communication', 'work');
    const social = await side(owner, 'communication', 'social');
    expect(work.side).toBe('work');
    expect(work.metrics.messagesSent!.value).toBeGreaterThan(0);
    expect(social.metrics.messagesSent!.value).toBe(0);
    // Work has no social figure, streak or point; Connect has no task or meeting.
    const w = await side(owner, 'overview', 'work');
    const c = await side(owner, 'overview', 'social');
    for (const id of ['followers', 'postsPublished', 'streakCurrent', 'pointsTotal'] as const) {
      expect(w.metrics[id], id).toBeUndefined();
      expect(c.metrics[id], id).toBeDefined();
    }
    for (const id of ['tasksCompleted', 'approvalsDecided', 'meetingsAttended'] as const) {
      expect(w.metrics[id], id).toBeDefined();
      expect(c.metrics[id], id).toBeUndefined();
    }
    expect((await side(owner, 'calls', 'social')).meetings).toBeUndefined();
    const status = async (s: Session, id: string, v: string) =>
      (await get(s, `sections/${id}?${P}&side=${v}`)).status;
    expect(await status(owner, 'audience', 'work')).toBe(404);
    expect(await status(owner, 'productivity', 'social')).toBe(404);
    // The phone asks with the personal account; it is the same person, so the same numbers.
    const phone = await side(ownerNet, 'communication', 'work');
    expect(phone.metrics.messagesSent).toEqual(work.metrics.messagesSent);
    // Without a personal profile, Connect says so and invents nothing.
    const none = await side(ravi, 'overview', 'social');
    expect(none.social).toBe('not_linked');
    expect(none.metrics.followers).toBeUndefined();
    expect(none.metrics.messagesSent).toBeUndefined();

    // Goals and reports stay on the side they were made on.
    const make = (path: string, body: unknown) =>
      api<InsightGoal & SavedReport>(h, 'POST', `/v1/network/insights/hub/${path}`, {
        token: mia.accessToken,
        body,
      });
    const goal = { metric: 'messagesSent', target: 5, startDay: today, endDay: today };
    const a = await make(`goals?tz=${TZ}`, { ...goal, side: 'work' });
    const b = await make(`goals?tz=${TZ}`, { ...goal, side: 'social' });
    expect(a.body).toMatchObject({ side: 'work', current: 1 });
    expect(b.body).toMatchObject({ side: 'social', current: 0 });
    const goals = async (v: string) =>
      (await get<{ items: InsightGoal[] }>(mia, `goals?tz=${TZ}&side=${v}`)).body.items;
    expect((await goals('work')).map((g) => g.goalId)).toEqual([a.body.goalId]);
    expect((await goals('social')).map((g) => g.goalId)).toEqual([b.body.goalId]);
    expect(
      (await make(`goals?tz=${TZ}`, { ...goal, metric: 'tasksCompleted', side: 'social' })).status,
    ).toBe(400);
    const config = { period: 'last_7_days', tz: TZ, sections: ['communication'] };
    const saved = await make('reports', { name: 'My week', config: { ...config, side: 'work' } });
    expect(saved.status).toBe(201);
    const reports = async (v: string) =>
      (await get<{ items: SavedReport[] }>(mia, `reports?side=${v}`)).body.items.length;
    expect(await reports('work')).toBe(1);
    expect(await reports('social')).toBe(0);
    const mixed = { ...config, side: 'work', sections: ['communication', 'audience'] };
    expect((await make('reports', { name: 'Mixed', config: mixed })).status).toBe(400);
    for (const g of [a, b])
      await api(h, 'DELETE', `/v1/network/insights/hub/goals/${g.body.goalId}`, {
        token: mia.accessToken,
      });
  });

  it('saves report set-ups and makes PDF, Excel and CSV files', async () => {
    const config = {
      ...Object.fromEntries(new URLSearchParams(P)),
      sections: ['communication', 'calls', 'content', 'streaks'],
    };
    const call = <T>(s: Session, path: string, body: unknown) =>
      api<T>(h, 'POST', `/v1/network/insights/hub/${path}`, { token: s.accessToken, body });
    const saved = await call<SavedReport>(owner, 'reports', { name: 'Weekly', config });
    expect(saved.status).toBe(201);
    expect(
      (await get<{ items: SavedReport[] }>(ownerNet, 'reports')).body.items.map((r) => r.name),
    ).toEqual(['Weekly']);
    const seen = await call<ReportPreview>(owner, 'preview', {
      ...config,
      metrics: ['messagesSent'],
      compare: false,
    });
    expect(seen.body.sections[0]!.metrics).toEqual({
      messagesSent: expect.objectContaining({ value: 4, previous: null }),
    });
    for (const [format, magic] of [
      ['pdf', '%PDF'],
      ['xlsx', 'PK'],
      ['csv', 'About'],
    ]) {
      const run = await call<ReportRun>(owner, 'runs', { config, format, title: 'My week' });
      expect(run.status).toBe(202);
      let state = run.body;
      for (let i = 0; i < 60 && state.status === 'working'; i++) {
        await new Promise((r) => setTimeout(r, 100));
        state = (await get<ReportRun>(owner, `runs/${run.body.runId}`)).body;
      }
      expect(state).toMatchObject({ status: 'ready', error: null });
      expect(state.fileName).toMatch(new RegExp(`^my-week-.*\\.${format}$`));
      const res = await fetch(`${h.url}/v1/network/insights/hub/runs/${state.runId}/file`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      });
      const body = Buffer.from(await res.arrayBuffer());
      expect(body.subarray(0, 20).toString()).toContain(magic);
      if (format === 'csv') expect(body.toString()).toContain('Messages sent,4,2,100');
      // Nobody else can fetch it.
      expect((await get(mia, `runs/${state.runId}`)).status).toBe(404);
    }
  });

  it('follows the workspace’s rules: who exports, group reports and how long figures are kept', async () => {
    const put = (s: Session, body: object) =>
      api<HubAccess>(h, 'PUT', '/v1/network/insights/hub/policy', { token: s.accessToken, body });
    expect((await put(ravi, {})).status).toBe(403);
    const set = await put(owner, { exports: 'admins', groupReports: false, retentionMonths: 6 });
    expect(set.body).toMatchObject({ canExport: true, canEditPolicy: true });
    expect((await get<HubAccess>(ravi, 'access')).body).toMatchObject({
      canExport: false,
      canEditPolicy: false,
      canSeeWorkspace: false,
    });
    const run = {
      config: { period: 'last_7_days', tz: TZ, sections: ['communication'] },
      format: 'csv',
    };
    const go = (s: Session) =>
      api(h, 'POST', '/v1/network/insights/hub/runs', { token: s.accessToken, body: run });
    expect((await go(ravi)).status).toBe(403);
    expect((await go(owner)).status).toBe(202);
    // From Mia's personal account the file has her personal figures only.
    const own = await api<ReportPreview>(h, 'POST', '/v1/network/insights/hub/preview', {
      token: miaNet.accessToken,
      body: run.config,
    });
    expect(own.body.sections[0]!.metrics.messagesSent!.value).toBe(0);
    expect((await get(owner, `groups/${group.conversationId}?${P}`)).status).toBe(403);

    const old = addDays(today, -300);
    await db.collection('insight_days').insertOne({
      _id: uuidv7(),
      tenantId: (await db.collection('conversations').findOne({ _id: dm.conversationId as never }))!
        .tenantId,
      userId: ravi.user.userId,
      tz: TZ,
      day: old,
      n: { s: 5 },
      at: new Date(),
    } as never);
    const removed = await h.app.get(InsightsHubService).sweep();
    expect(removed).toBe(1);
    const actions = await db.collection('audit_logs').distinct('action');
    expect(actions).toEqual(
      expect.arrayContaining(['analytics.rules_changed', 'analytics.report_exported']),
    );
  });
});
