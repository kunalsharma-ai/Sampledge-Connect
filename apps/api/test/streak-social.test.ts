import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  DEFAULT_ENGAGEMENT_CONFIG,
  addDays,
  uuidv7,
  type AchievementComment,
  type AchievementCompare,
  type AchievementPost,
  type AchievementProfile,
  type AchievementReport,
  type ChallengePeople,
  type EngagementConfig,
  type NotificationPage,
  type Session,
  type SphereHighlights,
  type SpherePage,
  type StreakDuel,
  type StreakLeaderboard,
  type StreakPrefs,
  type StreaksOverview,
} from '@sampledge/contracts';
import { StreakSocialService } from '../src/streaks/social.service.js';
import { StreaksService } from '../src/streaks/streaks.service.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** StreakSphere end to end: who sees whom, the feed, boards, duels, moderation. */
let h: Harness;
let db: Db;
let mongo: MongoClient;
let svc: StreaksService;
let social: StreakSocialService;
let today: string;
/** Two organizations: `boss`, `ravi` and `asha` in one, `zoe` in the other. */
let boss: Session;
let ravi: Session;
let asha: Session;
let zoe: Session;
let raviNet: Session;
let zoeNet: Session;
let admin: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const sphere = (s: Session, q = '') =>
  call<SpherePage>(s, 'GET', `/v1/streaks/sphere${q}`).then((r) => r.body);
const prefs = async (s: Session, body: Partial<StreakPrefs>) => {
  const r = await call<StreakPrefs>(s, 'PUT', '/v1/streaks/prefs', body);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const link = async (s: Session) =>
  (await call<Session>(s, 'POST', '/v1/network/link', { device: device() })).body;
const notes = async (s: Session, kind: string) =>
  (await call<NotificationPage>(s, 'GET', '/v1/notifications')).body.items.filter(
    (n) => n.kind === kind,
  );
const settle = () => new Promise((r) => setTimeout(r, 400));
const track = (s: Session, kind: 'status' | 'content' | 'work' | 'login') =>
  svc.track(s.tenant.tenantId, s.user.userId, { kind, key: uuidv7() });
const setRules = async (change: (c: EngagementConfig) => void) => {
  const config = structuredClone(DEFAULT_ENGAGEMENT_CONFIG);
  change(config);
  const r = await call(admin, 'PUT', '/v1/platform/engagement', { config });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
};
const connect = async () => {
  const r = await call<{ requestId: string }>(zoeNet, 'POST', '/v1/network/requests', {
    clientActionId: uuidv7(),
    toUserId: raviNet.user.userId,
    circle: 'friends',
  });
  await call(raviNet, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    clientActionId: uuidv7(),
    accept: true,
    circle: 'friends',
  });
};
/** A streak kept until yesterday, so today's action makes it `days + 1`. */
async function running(s: Session, days: number) {
  await call(s, 'GET', '/v1/streaks/me');
  const t = { tenantId: s.tenant.tenantId, userId: s.user.userId };
  await db.collection('streaks').updateOne(
    { ...t, kind: 'overall' },
    {
      $set: {
        current: days,
        longest: days,
        lastDay: addDays(today, -1),
        todayDay: null,
        todayCount: 0,
      },
      $inc: { v: 1 },
    },
  );
}

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  svc = h.app.get(StreaksService);
  social = h.app.get(StreakSocialService);
  const a = await registerTenant(h);
  const b = await registerTenant(h, 'Zenith Labs');
  boss = a.session;
  ravi = await inviteAndLogin(h, boss, a.slug, 'Ravi Kumar');
  asha = await inviteAndLogin(h, boss, a.slug, 'Asha Rao');
  zoe = await inviteAndLogin(h, b.session, b.slug, 'Zoe Lane');
  raviNet = await link(ravi);
  zoeNet = await link(zoe);
  admin = (await registerTenant(h, 'Console Staff')).session;
  await grantPlatformRole(h, admin);
  today = (await call<StreaksOverview>(ravi, 'GET', '/v1/streaks/me')).body.today;
  await running(raviNet, 29);
  await track(ravi, 'status');
  await settle();
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

let post: AchievementPost;

describe('StreakSphere', () => {
  it('shows a real 30-day streak to people of another organization', async () => {
    const page = await sphere(zoeNet);
    post = page.items.find((p) => p.title === 'Reached a 30-day streak')!;
    expect(post, JSON.stringify(page.items)).toMatchObject({
      type: 'rank',
      days: 30,
      streakNow: 30,
      // Strangers see a player, until its owner shows the real name (docs/rankings.md → Names).
      person: { me: false, outside: true, handle: null, avatarUrl: null },
      category: { label: 'Streak Legend' },
      can: { react: true, comment: true, remove: false, report: true },
    });
    expect(post.person.name).toMatch(/^\w+ \w+ \d{4}$/);
    expect(JSON.stringify(page.items)).not.toContain('Ravi Kumar');
    const shown = await call(raviNet, 'PUT', '/v1/rankings/prefs', { realName: true });
    expect(shown.status, JSON.stringify(shown.body)).toBe(200);
    post = (await sphere(zoeNet)).items.find((p) => p.title === 'Reached a 30-day streak')!;
    expect(post.person).toMatchObject({ name: 'Ravi Kumar', me: false, outside: false });
    // From a work account the same person belongs to the other side.
    const work = (await sphere(zoe)).items.find((p) => p.id === post.id)!;
    expect(work.person).toMatchObject({ outside: true, userId: raviNet.user.userId });
    // A colleague gets the id they already know.
    const near = (await sphere(asha)).items.find((p) => p.id === post.id)!;
    expect(near.person).toMatchObject({ outside: false, userId: ravi.user.userId });
  });

  it('is never written by a client, and the same achievement appears once', async () => {
    await track(ravi, 'content');
    await settle();
    const mine = (await sphere(raviNet)).items.filter((p) => p.title === 'Reached a 30-day streak');
    expect(mine).toHaveLength(1);
    expect((await call(zoeNet, 'POST', '/v1/streaks/sphere', { title: 'Fake' })).status).toBe(404);
  });

  it('counts one reaction per person, changed and taken back', async () => {
    const put = (r: string, s = zoeNet) =>
      call<AchievementPost>(s, 'PUT', `/v1/streaks/sphere/posts/${post.id}/reaction`, {
        reaction: r,
      });
    await put('fire');
    const two = (await put('legendary')).body;
    expect(two).toMatchObject({ reactionCount: 1, myReaction: 'legendary' });
    await Promise.all([put('fire', asha), put('fire', asha)]);
    const all = (await call<AchievementPost>(boss, 'GET', `/v1/streaks/sphere/posts/${post.id}`))
      .body;
    expect(all.reactionCount).toBe(2);
    const gone = await call<AchievementPost>(
      asha,
      'DELETE',
      `/v1/streaks/sphere/posts/${post.id}/reaction`,
    );
    expect(gone.body.reactionCount).toBe(1);
    expect((await put('fire', raviNet)).status).toBe(403);
    expect((await notes(raviNet, 'reward_reaction')).length).toBe(1);
    const trending = await sphere(asha, '?filter=trending');
    expect(trending.items[0]?.id).toBe(post.id);
  });

  it('takes a comment once, and lets the owner remove it', async () => {
    const body = { clientId: uuidv7(), text: 'Congratulations! 🎉' };
    const path = `/v1/streaks/sphere/posts/${post.id}/comments`;
    const a = await call<AchievementComment>(zoeNet, 'POST', path, body);
    const b = await call<AchievementComment>(zoeNet, 'POST', path, body);
    expect(b.body.id).toBe(a.body.id);
    expect((await notes(raviNet, 'reward_comment')).length).toBe(1);
    expect((await call(asha, 'DELETE', `/v1/streaks/sphere/comments/${a.body.id}`)).status).toBe(
      404,
    );
    const list = await call<AchievementComment[]>(raviNet, 'GET', path);
    expect(list.body).toMatchObject([{ text: body.text, canDelete: true }]);
  });
});

describe('who sees what', () => {
  const see = async (s: Session, id = raviNet.user.userId) =>
    (await call<AchievementProfile>(s, 'GET', `/v1/streaks/sphere/people/${id}`)).body;
  const inFeed = async (s: Session) => (await sphere(s)).items.some((p) => p.id === post.id);

  it('changing one setting never changes another', async () => {
    const p = await prefs(ravi, { boardAlerts: false });
    expect(p).toMatchObject({ visibility: 'everyone', leaderboard: 'everyone' });
    const o = (await call<StreaksOverview>(ravi, 'GET', '/v1/streaks/me')).body;
    expect(o.visibilityChosen).toBe(false);
    expect(o.prefs.boardAlerts).toBe(false);
  });

  it('gives a public profile with verified numbers', async () => {
    const p = await see(zoeNet);
    expect(p).toMatchObject({
      visible: true,
      stats: { current: 30, longest: 30 },
      can: { react: true, duel: true, compare: true, track: true },
    });
    expect(p.heat).toHaveLength(182);
    expect(p.categories.map((c) => c.id)).not.toContain('wellness');
  });

  it('network only: colleagues and connections, nobody else', async () => {
    await prefs(ravi, { visibility: 'connections' });
    expect((await see(zoeNet)).visible).toBe(false);
    expect((await see(zoeNet)).stats).toBeNull();
    expect(await inFeed(zoeNet)).toBe(false);
    expect((await call(zoeNet, 'GET', `/v1/streaks/sphere/posts/${post.id}`)).status).toBe(404);
    expect(
      (
        await call(zoeNet, 'PUT', `/v1/streaks/sphere/posts/${post.id}/reaction`, {
          reaction: 'fire',
        })
      ).status,
    ).toBe(404);
    expect((await see(asha, ravi.user.userId)).visible).toBe(true);
  });

  it('connections only: a colleague is not enough', async () => {
    await prefs(ravi, { visibility: 'accepted' });
    expect((await see(asha, ravi.user.userId)).visible).toBe(false);
    await connect();
    expect((await see(zoeNet)).visible).toBe(true);
    expect(await inFeed(zoeNet)).toBe(true);
  });

  it('private: nobody, on no board', async () => {
    await prefs(ravi, { visibility: 'only_me' });
    expect((await see(zoeNet)).visible).toBe(false);
    const board = await call<StreakLeaderboard>(
      zoeNet,
      'GET',
      '/v1/streaks/leaderboard?circle=connections',
    );
    expect(board.body.rows.some((x) => x.name === 'Ravi Kumar')).toBe(false);
    expect((await see(raviNet)).visible).toBe(true);
    await prefs(ravi, { visibility: 'everyone' });
  });

  it('an organization can keep its people’s achievements inside', async () => {
    const settings = { off: [], board: true, challenges: [], outside: false };
    expect((await call(asha, 'PUT', '/v1/streaks/company', settings)).status).toBe(403);
    expect((await call(boss, 'PUT', '/v1/streaks/company', settings)).status).toBe(200);
    expect((await see(zoeNet)).visible).toBe(false);
    expect((await see(asha, ravi.user.userId)).visible).toBe(true);
    await call(boss, 'PUT', '/v1/streaks/company', { ...settings, outside: true });
  });

  it('a work account that never opened Connect is seen by colleagues only', async () => {
    await track(asha, 'status');
    expect((await see(zoe, asha.user.userId)).visible).toBeFalsy();
    expect((await see(boss, asha.user.userId)).visible).toBe(true);
    const board = await call<StreakLeaderboard>(
      zoeNet,
      'GET',
      '/v1/streaks/leaderboard?circle=everyone',
    );
    expect(board.body.rows.map((r) => r.name)).toContain('Ravi Kumar');
    expect(board.body.rows.map((r) => r.name)).not.toContain('Asha Rao');
  });

  it('a block hides everything both ways', async () => {
    await call(raviNet, 'PUT', `/v1/network/blocks/${zoeNet.user.userId}`);
    expect(
      (await call(zoeNet, 'GET', `/v1/streaks/sphere/people/${raviNet.user.userId}`)).status,
    ).toBe(404);
    expect(await inFeed(zoeNet)).toBe(false);
    await call(raviNet, 'DELETE', `/v1/network/blocks/${zoeNet.user.userId}`);
    await connect();
  });
});

describe('boards, comparing and discovery', () => {
  it('ranks a category by verified days and finds people by name', async () => {
    const b = await call<StreakLeaderboard>(
      zoeNet,
      'GET',
      '/v1/streaks/leaderboard?circle=everyone&category=creative&period=month&q=ravi',
    );
    expect(b.body.category?.label).toBe('Creative Trailblazer');
    expect(b.body.rows).toMatchObject([{ name: 'Ravi Kumar', score: 1, rank: 1, longest: 30 }]);
    const off = await call(zoeNet, 'GET', '/v1/streaks/leaderboard?category=wellness');
    expect(off.status).toBe(404);
  });

  it('compares with the same rules for both', async () => {
    const c = await call<AchievementCompare>(
      zoeNet,
      'GET',
      `/v1/streaks/sphere/people/${raviNet.user.userId}/compare`,
    );
    expect(c.body.them.stats.longest).toBe(30);
    expect(c.body.me.person.me).toBe(true);
    expect(c.body.periods.map((p) => p.period)).toEqual(['day', 'week', 'month', 'year']);
  });

  it('has highlights with the highest streak on top', async () => {
    const r = await call<SphereHighlights>(zoeNet, 'GET', '/v1/streaks/sphere/highlights');
    expect(r.body.highlights[0]).toMatchObject({ id: 'streak', value: 30 });
    expect(r.body.latest?.person.name).toBe('Ravi Kumar');
    expect(r.body.champions.some((c) => c.category.id === 'creative')).toBe(true);
    expect((await call(zoeNet, 'GET', '/v1/streaks/sphere/similar')).status).toBe(200);
  });

  it('shows who takes part in a community challenge', async () => {
    const mine = (await call<StreaksOverview>(ravi, 'GET', '/v1/streaks/me')).body.challenges;
    const on = mine.find((c) => c.progress > 0)!;
    const r = await call<ChallengePeople>(
      zoeNet,
      'GET',
      `/v1/streaks/sphere/challenges/${on.id}/people`,
    );
    expect(r.status).toBe(200);
    const row = r.body.people.find((p) => p.person.name === 'Ravi Kumar');
    expect(row, JSON.stringify(r.body)).toMatchObject({ progress: on.progress, pct: on.pct });
  });
});

describe('challenges between two people', () => {
  it('needs an answer, counts both the same way and settles once', async () => {
    const make = () =>
      call<StreakDuel>(zoeNet, 'POST', '/v1/streaks/sphere/duels', {
        userId: raviNet.user.userId,
        streak: 'overall',
        days: 7,
      });
    const d = (await make()).body;
    expect(d.status).toBe('pending');
    expect((await make()).status).toBe(409);
    expect((await notes(raviNet, 'streak_duel')).length).toBe(1);
    const act = (s: Session, a: string) =>
      call<StreakDuel>(s, 'POST', `/v1/streaks/sphere/duels/${d.id}/${a}`);
    expect((await act(zoeNet, 'accept')).status).toBe(403);
    expect((await act(asha, 'accept')).status).toBe(404);
    // Answered from the work login of the same person.
    const on = (await act(ravi, 'accept')).body;
    expect(on).toMatchObject({ status: 'active', start: addDays(today, 1) });
    // A week later: Ravi kept every day, Zoe two.
    const start = addDays(today, -8);
    await db
      .collection('achievement_duels')
      .updateOne(
        {},
        { $set: { start, end: addDays(start, 6), dueAt: new Date(Date.now() - 1000) } },
      );
    const days = (s: Session, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        tenantId: s.tenant.tenantId,
        userId: s.user.userId,
        day: addDays(start, i),
        xp: 5,
        counts: { status: 1 },
      }));
    await db
      .collection('activity_days')
      .insertMany([...days(raviNet, 7), ...days(zoeNet, 2)] as never[]);
    await social.sweep(new Date());
    await social.sweep(new Date());
    const [mine] = (await call<StreakDuel[]>(zoeNet, 'GET', '/v1/streaks/sphere/duels')).body;
    expect(mine).toMatchObject({ status: 'done', result: 'lost' });
    const o = (await call<StreaksOverview>(ravi, 'GET', '/v1/streaks/me')).body;
    expect(o.badges.filter((b) => b.id === 'duel-first')).toHaveLength(1);
  });

  it('respects who may challenge', async () => {
    await prefs(ravi, { interactions: 'nobody' });
    const r = await call(zoeNet, 'POST', '/v1/streaks/sphere/duels', {
      userId: raviNet.user.userId,
      streak: 'overall',
      days: 7,
    });
    expect(r.status).toBe(403);
    await prefs(ravi, { interactions: 'everyone' });
  });
});

describe('news and the Console', () => {
  it('tells a connection about a major milestone, once', async () => {
    await running(zoeNet, 49);
    await track(zoe, 'status');
    await settle();
    const got = await notes(raviNet, 'streak_friend');
    expect(got.length).toBeGreaterThan(0);
    expect(got[0]!.actorName).toBe('Zoe Lane');
    expect(new Set(got.map((n) => n.messageId)).size).toBe(got.length);
  });

  it('a reported comment can be hidden, only from the Console', async () => {
    const [c] = (
      await call<AchievementComment[]>(asha, 'GET', `/v1/streaks/sphere/posts/${post.id}/comments`)
    ).body;
    await call(asha, 'POST', `/v1/streaks/sphere/comments/${c!.id}/report`, { reason: 'spam' });
    expect((await call(boss, 'GET', '/v1/platform/engagement/reports')).status).toBe(403);
    const list = await call<AchievementReport[]>(admin, 'GET', '/v1/platform/engagement/reports');
    expect(list.body).toMatchObject([
      { id: c!.id, target: 'comment', reports: [{ reason: 'spam' }] },
    ]);
    const left = await call<AchievementReport[]>(
      admin,
      'POST',
      `/v1/platform/engagement/reports/${c!.id}`,
      { target: 'comment', action: 'hide' },
    );
    expect(left.body).toMatchObject([{ id: c!.id, hidden: true }]);
    const p = await call<AchievementPost>(asha, 'GET', `/v1/streaks/sphere/posts/${post.id}`);
    expect(p.body.commentCount).toBe(0);
    // A wrong decision can be taken back.
    const back = await call<AchievementReport[]>(
      admin,
      'POST',
      `/v1/platform/engagement/reports/${c!.id}`,
      { target: 'comment', action: 'restore' },
    );
    expect(back.body).toHaveLength(0);
    const again = await call<AchievementPost>(asha, 'GET', `/v1/streaks/sphere/posts/${post.id}`);
    expect(again.body.commentCount).toBe(1);
  });

  it('the Console can switch each part off, and everything for everyone', async () => {
    await setRules((c) => {
      c.social.duels = false;
      c.social.comments = false;
    });
    const p = await call<AchievementPost>(zoeNet, 'GET', `/v1/streaks/sphere/posts/${post.id}`);
    expect(p.body.can).toMatchObject({ react: true, comment: false });
    await setRules((c) => (c.social.visible = false));
    expect((await call(zoeNet, 'GET', '/v1/streaks/sphere')).status).toBe(403);
    const them = await call<AchievementProfile>(
      zoeNet,
      'GET',
      `/v1/streaks/sphere/people/${raviNet.user.userId}`,
    );
    expect(them.body.visible).toBe(false);
    await setRules(() => undefined);
  });
});
