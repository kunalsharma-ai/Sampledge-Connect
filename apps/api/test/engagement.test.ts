import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  DEFAULT_ENGAGEMENT_CONFIG,
  addDays,
  uuidv7,
  type Conversation,
  type EngagementAdminView,
  type EngagementConfig,
  type EngagementPersonReport,
  type EngagementPersonRow,
  type NotificationPage,
  type RewardsSummary,
  type RewardTxnPage,
  type Session,
  type StreakHistory,
  type StreakLeaderboard,
  type StreaksOverview,
  type StreakState,
} from '@sampledge/contracts';
import type { CallDoc } from '../src/database/documents.js';
import { EngagementService } from '../src/streaks/engagement.service.js';
import { StreaksService } from '../src/streaks/streaks.service.js';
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

/** The streak engine end to end: real breaks, freezes, recovery, ranks, challenges, Console. */
let h: Harness;
let owner: Session;
let ravi: Session;
let asha: Session;
let admin: Session;
let dm: Conversation;
let db: Db;
let svc: StreaksService;
let rules: EngagementService;
let today: string;
let slug: string;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const me = async (s: Session) => (await call<StreaksOverview>(s, 'GET', '/v1/streaks/me')).body;
const history = async (s: Session) =>
  (await call<StreakHistory>(s, 'GET', '/v1/streaks/history')).body;
const send = (s: Session, text: string, conv = dm) =>
  call(s, 'POST', `/v1/conversations/${conv.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text },
  });
const wait = () => new Promise((r) => setTimeout(r, 500));
const notes = async (s: Session, kind: string) =>
  (await call<NotificationPage>(s, 'GET', '/v1/notifications')).body.items.filter(
    (n) => n.kind === kind,
  );
/** Put a streak where a test needs it (days ago = the last day it was kept). */
async function seed(
  s: Session,
  kind: string,
  current: number,
  daysAgo: number,
  more: Partial<StreakState> = {},
) {
  await db.collection('streaks').updateOne(
    { userId: s.user.userId, kind },
    {
      $set: {
        current,
        longest: current,
        lastDay: addDays(today, -daysAgo),
        freezes: 0,
        lost: null,
        restoreUsedDay: null,
        frozenDays: [],
        recoveredDays: [],
        todayDay: null,
        todayCount: 0,
        ...more,
      },
      $inc: { v: 1 },
    },
  );
  await db
    .collection('reward_profiles')
    .updateOne({ userId: s.user.userId }, { $set: { settleAt: new Date(Date.now() - 1000) } });
}
const setRules = async (change: (c: EngagementConfig) => void) => {
  const config = structuredClone(DEFAULT_ENGAGEMENT_CONFIG);
  change(config);
  const r = await call<EngagementAdminView>(admin, 'PUT', '/v1/platform/engagement', { config });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const track = (s: Session, kind: 'status' | 'content' | 'work', key = uuidv7()) =>
  svc.track(s.tenant.tenantId, s.user.userId, { kind, key });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  asha = await inviteAndLogin(h, owner, t.slug, 'Asha Rao');
  admin = (await registerTenant(h, 'Console Staff')).session;
  await grantPlatformRole(h, admin);
  dm = (
    await call<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [ravi.user.userId],
    })
  ).body;
  db = (await MongoClient.connect(h.mongoUrl)).db(h.dbName);
  svc = h.app.get(StreaksService);
  rules = h.app.get(EngagementService);
  for (const s of [owner, ravi, asha]) today = (await me(s)).today;
});
afterAll(() => h.close());

describe('upgrading', () => {
  it('builds the streak from earlier days, and an old one that ended starts out as ended', async () => {
    const [old, live] = [
      await inviteAndLogin(h, owner, slug, 'Old Timer'),
      await inviteAndLogin(h, owner, slug, 'Live Wire'),
    ];
    const days = (s: Session, from: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        _id: uuidv7() as never,
        tenantId: s.tenant.tenantId,
        userId: s.user.userId,
        day: addDays(today, -from - i),
        xp: 0,
        counts: { status: 1 },
      }));
    await db.collection('activity_days').insertMany([...days(old, 40, 10), ...days(live, 1, 8)]);
    const [a, b] = [await me(old), await me(live)];
    expect(a.overall).toMatchObject({ current: 0, longest: 10, status: 'lost' });
    expect(a.rank?.days).toBe(7);
    expect(a.celebrations.some((c) => c.kind === 'broken')).toBe(false);
    expect(b.overall).toMatchObject({ current: 8, status: 'at_risk' });
    const [pa, pb] = await Promise.all(
      [old, live].map((s) => db.collection('reward_profiles').findOne({ userId: s.user.userId })),
    );
    expect(pa!.settleAt ?? null).toBeNull();
    expect(pb!.settleAt).toBeInstanceOf(Date);
    // Every rank on the way is in the history, not only the first.
    expect((await history(live)).events.filter((e) => e.type === 'rank')).toHaveLength(2);
  });
});

describe('qualifying activity', () => {
  it('only real, different messages count, and finishing one activity keeps the streak', async () => {
    await send(owner, 'ok');
    await send(owner, 'Here is the plan for today');
    await send(owner, 'here is  the plan for today'); // the same again
    await wait();
    let o = await me(owner);
    expect(o.streaks.find((s) => s.kind === 'chat')).toMatchObject({ todayCount: 1, current: 0 });
    expect(o.overall).toMatchObject({ current: 0, status: 'none' });
    await send(owner, 'And a second useful message');
    await send(owner, 'With a third one to finish');
    await wait();
    o = await me(owner);
    expect(o.streaks.find((s) => s.kind === 'chat')).toMatchObject({ current: 1, status: 'done' });
    expect(o.overall).toMatchObject({ current: 1, status: 'done' });
    expect(o.overall.lastAt).toBeTruthy();
    expect(o.flame).toBe(1);
    expect(o.celebrations.filter((c) => c.kind === 'daily')).toHaveLength(1);
    // More activity on the same day never adds another day.
    await track(owner, 'status');
    await track(owner, 'content');
    expect((await me(owner)).overall.current).toBe(1);
  });

  it('checking in alone does not keep the SampConnect streak', async () => {
    await call(asha, 'POST', '/v1/streaks/checkin');
    await wait();
    const o = await me(asha);
    expect(o.streaks.find((s) => s.kind === 'login')!.current).toBe(1);
    expect(o.overall.current).toBe(0);
  });

  it('the same action from two devices at once counts once', async () => {
    const key = uuidv7();
    const r = await Promise.all([1, 2, 3, 4].map(() => track(asha, 'work', key)));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect((await me(asha)).streaks.find((s) => s.kind === 'work')).toMatchObject({
      current: 1,
      todayCount: 1,
    });
  });

  it('calls count after a minute together, scheduled meetings after five', async () => {
    const base = Date.now();
    const at = (sec: number) => new Date(base + sec * 1000);
    const ended = (secs: number): CallDoc =>
      ({
        _id: uuidv7(),
        conversationId: 'none',
        media: 'voice',
        startedAt: at(-secs),
        endedAt: at(0),
        participants: [owner, ravi].map((s) => ({
          userId: s.user.userId,
          joinedAt: at(-secs),
          leftAt: at(0),
        })),
      }) as unknown as CallDoc;
    await svc.onCallEnded(owner.tenant.tenantId, ended(20));
    expect((await me(ravi)).streaks.find((s) => s.kind === 'calls')!.todayCount).toBe(0);
    await svc.onCallEnded(owner.tenant.tenantId, ended(90));
    await svc.onCallEnded(owner.tenant.tenantId, ended(90)); // the same two people again
    expect((await me(ravi)).streaks.find((s) => s.kind === 'calls')).toMatchObject({
      todayCount: 1,
      current: 1,
    });
  });

  it('every device hears about it live', async () => {
    const [a, b] = await Promise.all([
      connect(h, owner.accessToken),
      connect(h, owner.accessToken),
    ]);
    const heard = Promise.all([nextEvent(a, 'streaks:changed'), nextEvent(b, 'streaks:changed')]);
    await track(owner, 'content');
    expect((await heard).map((e) => e.scope)).toEqual(['me', 'me']);
    a.close();
    b.close();
  });
});

describe('losing, protecting and recovering a streak', () => {
  it('a missed day really ends the streak: history, one notice, badges stay', async () => {
    await seed(owner, 'overall', 8, 2);
    await seed(owner, 'chat', 4, 2);
    expect((await svc.sweep()).sent).toBe(1); // one notice for both
    const o = await me(owner);
    expect(o.overall).toMatchObject({ current: 0, longest: 8, status: 'lost' });
    expect(o.overall.lost).toMatchObject({ length: 8, day: addDays(today, -1) });
    expect(o.overall.restore?.available).toBe(true);
    const c = o.celebrations.filter((x) => x.kind === 'broken');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ value: 8, streak: 'overall' });
    const broken = (await history(owner)).events.filter((e) => e.type === 'broken');
    expect(broken.map((e) => [e.streak, e.length]).sort()).toEqual([
      ['chat', 4],
      ['overall', 8],
    ]);
    expect(await notes(owner, 'streak_broken')).toHaveLength(1);
    expect((await svc.sweep()).sent).toBe(0);
    expect(await notes(owner, 'streak_broken')).toHaveLength(1);
  });

  it('a lost streak comes back only after enough activity today, once per period', async () => {
    await db.collection('activity_days').deleteOne({ userId: owner.user.userId, day: today });
    expect((await call(owner, 'POST', '/v1/streaks/overall/restore')).status).toBe(409);
    await track(owner, 'status');
    await track(owner, 'content');
    await track(owner, 'work');
    const back = await call(owner, 'POST', '/v1/streaks/overall/restore');
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    const o = await me(owner);
    expect(o.overall.current).toBe(9);
    expect(o.badges.map((b) => b.id)).toEqual(expect.arrayContaining(['restored', 'rank-7']));
    const hist = await history(owner);
    expect(hist.recoveries[0]).toMatchObject({ streak: 'overall', status: 'done', length: 8 });
    // The break is still in the history: nothing is rewritten.
    expect(hist.events.some((e) => e.type === 'broken' && e.streak === 'overall')).toBe(true);
    expect((await call(owner, 'POST', '/v1/streaks/overall/restore')).status).toBe(409);
  });

  it('a freeze covers one missed day and says so', async () => {
    await seed(ravi, 'overall', 5, 2, { freezes: 1 });
    await svc.sweep();
    const o = await me(ravi);
    expect(o.overall).toMatchObject({ current: 5, status: 'frozen' });
    expect(await notes(ravi, 'streak_frozen')).toHaveLength(1);
    await track(ravi, 'work');
    expect((await me(ravi)).overall).toMatchObject({ current: 6, freezes: 0, status: 'done' });
  });

  it('changing time zone never costs a streak', async () => {
    await seed(ravi, 'overall', 6, 2);
    await db
      .collection('reward_profiles')
      .updateOne(
        { userId: ravi.user.userId },
        { $set: { tzDays: [addDays(today, -1)], settleAt: new Date(0) } },
      );
    await svc.sweep();
    expect((await me(ravi)).overall).toMatchObject({ current: 6, status: 'at_risk' });
    await db
      .collection('reward_profiles')
      .updateOne({ userId: ravi.user.userId }, { $set: { tzDays: [] } });
  });

  it('an outage or a protected day in the Console never counts as missed', async () => {
    await seed(ravi, 'overall', 6, 2);
    const y = addDays(today, -1);
    const v = await call<EngagementAdminView>(admin, 'POST', '/v1/platform/engagement/protected', {
      from: `${y}T00:00:00.000Z`,
      to: `${y}T23:59:00.000Z`,
      reason: 'Planned maintenance',
    });
    expect(v.status).toBe(200);
    await svc.sweep();
    expect((await me(ravi)).overall).toMatchObject({ current: 6, status: 'at_risk' });
    await call(admin, 'DELETE', `/v1/platform/engagement/protected/${v.body.protected[0]!.id}`);
    await seed(ravi, 'overall', 6, 2);
    await svc.sweep();
    expect((await me(ravi)).overall.current).toBe(0);
    // A long silence of the server itself is found and protected.
    await rules.beat(new Date());
    expect(await rules.beat(new Date(Date.now() + 5 * 60_000))).toBeNull();
    // Maintenance mode keeps it silent, so the whole time counts as an outage afterwards.
    const settings = db.collection<{ _id: string }>('platform_settings');
    await settings.updateOne(
      { _id: 'maintenance' },
      { $set: { maintenance: { on: true }, updatedAt: new Date(), updatedBy: null } },
      { upsert: true },
    );
    expect(await rules.closed()).toBe(true);
    expect(await rules.beat(new Date(Date.now() + 2 * 3_600_000))).toBeNull();
    await settings.deleteOne({ _id: 'maintenance' });
    expect(await rules.closed()).toBe(false);
    const w = await rules.beat(new Date(Date.now() + 3 * 3_600_000));
    expect(w).toMatchObject({ auto: true });
    await db
      .collection('platform_settings')
      .updateOne({ _id: 'engagement' as never }, { $set: { protectedWindows: [] } });
    rules.forget();
  });
});

describe('ranks, challenges and boards', () => {
  it('ranks are celebrated once and kept for good', async () => {
    await seed(asha, 'overall', 13, 1);
    await track(asha, 'content');
    const o = await me(asha);
    expect(o.rank).toMatchObject({ days: 14, title: 'Consistency Keeper' });
    expect(o.celebrations.filter((c) => c.kind === 'rank').map((c) => c.value)).toEqual([14]);
    expect(o.badges.map((b) => b.id)).toEqual(
      expect.arrayContaining(['rank-3', 'rank-7', 'rank-14']),
    );
    expect((await notes(asha, 'reward_unlocked')).length).toBeGreaterThan(0);
    await seed(asha, 'overall', 14, 5, { longest: 14 });
    await svc.sweep();
    const after = await me(asha);
    expect(after.overall.current).toBe(0);
    expect(after.rank?.days).toBe(14);
  });

  it('a company challenge counts real activity and gives a badge, never points', async () => {
    const view = await call(owner, 'PUT', '/v1/streaks/company', {
      off: [],
      board: true,
      challenges: [
        {
          id: 'ship-it',
          title: 'Ship it',
          description: 'Finish two pieces of work this week.',
          emoji: '🚢',
          color: '#0ea5e9',
          level: 'beginner',
          metric: 'work',
          goal: 3,
          repeat: 'week',
          from: null,
          to: null,
          points: 25,
          badge: true,
          status: 'published',
        },
      ],
    });
    expect(view.status, JSON.stringify(view.body)).toBe(200);
    expect((await call(ravi, 'PUT', '/v1/streaks/company', {})).status).toBe(403);
    const mine = async () =>
      (await me(asha)).challenges.find((c) => c.title === 'Ship it' && c.company)!;
    expect(await mine()).toMatchObject({ progress: 1, goal: 3, pct: 33, status: 'active' });
    await track(asha, 'work');
    await Promise.all([track(asha, 'work'), track(asha, 'work')]);
    expect(await mine()).toMatchObject({ progress: 3, status: 'completed' });
    const paid = (
      await call<RewardTxnPage>(asha, 'GET', '/v1/rewards/transactions?limit=50')
    ).body.items.filter((t) => t.title.includes('Ship it'));
    expect(paid).toHaveLength(0);
    expect((await me(asha)).badges.some((b) => b.title === 'Ship it')).toBe(true);
  });

  it('boards: all time, a group, and only for its members', async () => {
    const board = (s: Session, q: string) =>
      call<StreakLeaderboard>(s, 'GET', `/v1/streaks/leaderboard?${q}`);
    const badges = (await board(owner, 'board=badges&circle=workspace')).body;
    expect(badges.period).toBe('all');
    expect(badges.rows.map((r) => r.rank)).toEqual(badges.rows.map((_, i) => i + 1));
    const xp = (await board(owner, 'board=xp&period=all&circle=workspace')).body;
    expect(xp.rows.length).toBeGreaterThanOrEqual(3);
    expect(xp.rows.find((r) => r.userId === asha.user.userId)?.title?.title).toBe(
      'Consistency Keeper',
    );
    const g = `board=xp&period=week&circle=group&group=${dm.conversationId}`;
    expect((await board(owner, g)).body.rows).toHaveLength(2);
    expect((await board(asha, g)).status).toBe(404);
  });
});

describe('Console', () => {
  it('is only for platform admins with the right', async () => {
    for (const [m, p] of [
      ['GET', ''],
      ['PUT', ''],
      ['GET', '/people'],
      ['POST', '/protected'],
      ['POST', `/people/${owner.tenant.tenantId}/${owner.user.userId}/correct`],
    ] as const)
      expect(
        (await call(owner, m, `/v1/platform/engagement${p}`, m === 'GET' ? undefined : {})).status,
      ).toBe(403);
    expect((await call(admin, 'GET', '/v1/platform/engagement')).status).toBe(200);
  });

  it('rules change what counts at once; bad rules are refused', async () => {
    const bad = structuredClone(DEFAULT_ENGAGEMENT_CONFIG);
    bad.ranks[0]!.days = bad.ranks[1]!.days;
    expect((await call(admin, 'PUT', '/v1/platform/engagement', { config: bad })).status).toBe(400);
    await setRules((c) => {
      c.activities.status.enabled = false;
      c.activities.content.points = 77;
    });
    expect(await track(ravi, 'status')).toBe(false);
    const before = (await me(ravi)).xp.today;
    await track(ravi, 'content');
    expect((await me(ravi)).xp.today - before).toBeGreaterThanOrEqual(77);
    expect((await me(ravi)).streaks.some((s) => s.kind === 'status')).toBe(false);
    // Everything off: nothing counts and nothing ends.
    await setRules((c) => void (c.enabled = false));
    await seed(ravi, 'overall', 9, 4);
    await svc.sweep();
    expect(await track(ravi, 'content')).toBe(false);
    expect(
      (await db.collection('streaks').findOne({ userId: ravi.user.userId, kind: 'overall' }))!
        .current,
    ).toBe(9);
    await setRules(() => undefined);
  });

  it('recovery with points takes them once and gives them back when it fails', async () => {
    await setRules((c) => {
      c.recovery.method = 'points';
      c.recovery.cost = 40;
    });
    const wallet = async () =>
      (await call<RewardsSummary>(ravi, 'GET', '/v1/rewards/summary')).body.available;
    await db
      .collection('reward_profiles')
      .updateOne({ userId: ravi.user.userId }, { $inc: { xp: 500 } });
    await seed(ravi, 'overall', 6, 2);
    await svc.sweep();
    const had = await wallet();
    const both = await Promise.all([
      call(ravi, 'POST', '/v1/streaks/overall/restore'),
      call(ravi, 'POST', '/v1/streaks/overall/restore'),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await me(ravi)).overall).toMatchObject({ current: 6, lost: null });
    // The first recovery ever also gives the Comeback badge (its points come on top).
    const spent = (await db.collection('reward_profiles').findOne({ userId: ravi.user.userId }))!
      .spent;
    expect(spent).toBe(40);
    expect(await wallet()).toBeGreaterThanOrEqual(had - 40);
  });

  it('recovery with a token, and by approval in the Console', async () => {
    await setRules((c) => void (c.recovery.method = 'token'));
    await seed(ravi, 'overall', 6, 2);
    await svc.sweep();
    expect((await call(ravi, 'POST', '/v1/streaks/overall/restore')).status).toBe(409);
    await db
      .collection('reward_profiles')
      .updateOne({ userId: ravi.user.userId }, { $set: { tokens: 1 } });
    expect((await call(ravi, 'POST', '/v1/streaks/overall/restore')).status).toBe(200);
    expect(await me(ravi)).toMatchObject({ tokens: 0, overall: { current: 6 } });

    await setRules((c) => void (c.recovery.method = 'approval'));
    await seed(asha, 'overall', 11, 2);
    await svc.sweep();
    const ask = await call<{ restore: { pending?: boolean } }>(
      asha,
      'POST',
      '/v1/streaks/overall/restore',
    );
    expect(ask.body.restore.pending).toBe(true);
    expect((await call(asha, 'POST', '/v1/streaks/overall/restore')).status).toBe(409);
    const v = (await call<EngagementAdminView>(admin, 'GET', '/v1/platform/engagement')).body;
    expect(v.requests).toHaveLength(1);
    expect(v.requests[0]).toMatchObject({ length: 11, person: { name: 'Asha Rao' } });
    const done = await call<EngagementAdminView>(
      admin,
      'POST',
      `/v1/platform/engagement/recoveries/${v.requests[0]!.id}`,
      { approve: true, note: 'Travelled for work' },
    );
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body.requests).toHaveLength(0);
    expect((await me(asha)).overall.current).toBe(11);
    await setRules(() => undefined);
  });

  it('corrections and pauses are recorded, and paused people earn nothing', async () => {
    const base = `/v1/platform/engagement/people/${ravi.tenant.tenantId}/${ravi.user.userId}`;
    const found = (
      await call<EngagementPersonRow[]>(admin, 'GET', '/v1/platform/engagement/people?q=ravi')
    ).body;
    expect(found.map((p) => p.userId)).toContain(ravi.user.userId);
    expect((await call(admin, 'POST', `${base}/correct`, { reason: 'nothing here' })).status).toBe(
      400,
    );
    const fixed = await call<EngagementPersonReport>(admin, 'POST', `${base}/correct`, {
      streak: { id: 'overall', current: 20 },
      points: -10,
      reason: 'A call was not counted',
    });
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(200);
    expect(fixed.body.streak).toBe(20);
    expect(fixed.body.history.events.find((e) => e.type === 'corrected')?.length).toBe(20);
    const xp = (await me(ravi)).xp.total;
    await call(admin, 'POST', `${base}/suspend`, { suspended: true, reason: 'Automated activity' });
    await track(ravi, 'work');
    expect((await me(ravi)).xp.total).toBe(xp);
    const board = (
      await call<StreakLeaderboard>(
        owner,
        'GET',
        '/v1/streaks/leaderboard?board=xp&period=all&circle=workspace',
      )
    ).body;
    expect(board.rows.some((r) => r.userId === ravi.user.userId)).toBe(false);
    await call(admin, 'POST', `${base}/suspend`, { suspended: false, reason: 'Checked, all fine' });
    const audit = await db
      .collection('platform_audit')
      .distinct('action', { action: /engagement/ });
    expect(audit).toEqual(
      expect.arrayContaining([
        'platform.engagement_changed',
        'platform.engagement_corrected',
        'platform.engagement_protected',
        'platform.engagement_recovery',
        'platform.engagement_suspended',
      ]),
    );
  });

  it('points run out only when the Console says so, oldest first, never the level', async () => {
    await db
      .collection('reward_profiles')
      .updateOne({ userId: asha.user.userId }, { $inc: { xp: 300 } }); // earned long ago
    const before = (await call<RewardsSummary>(asha, 'GET', '/v1/rewards/summary')).body;
    expect(before.lapsed).toBe(0);
    await setRules((c) => void (c.points.expireAfterDays = 90));
    const after = (await call<RewardsSummary>(asha, 'GET', '/v1/rewards/summary')).body;
    expect(after.lapsed).toBe(300);
    expect(after.available).toBe(before.available - 300);
    expect(after.lifetime).toBe(before.lifetime);
    expect((await call<RewardsSummary>(asha, 'GET', '/v1/rewards/summary')).body.lapsed).toBe(300);
    await setRules(() => undefined);
  });
});
