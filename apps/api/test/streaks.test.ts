import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  addDays,
  uuidv7,
  type CommunityChallenge,
  type Conversation,
  type LockerView,
  type NetworkStatus,
  type NotificationPage,
  type PublicStreaks,
  type RoomView,
  type Session,
  type StreakLeaderboard,
  type StreakPrefs,
  type StreaksOverview,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;
let raviNet: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const send = (s: Session, text: string) =>
  call(s, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    clientMessageId: uuidv7(),
    content: { text },
  });
const me = async (s: Session) => (await call<StreaksOverview>(s, 'GET', '/v1/streaks/me')).body;
const settle = () => new Promise((r) => setTimeout(r, 400));

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  dm = (
    await call<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [ravi.user.userId],
    })
  ).body;
});
afterAll(() => h.close());

describe('streaks', () => {
  it('starts empty with every streak kind, missions and level 1', async () => {
    const o = await me(owner);
    expect(o.streaks.map((s) => s.kind)).toEqual([
      'status',
      'content',
      'games',
      'learning',
      'engagement',
      'community',
      'chat',
      'calls',
      'meetings',
      'work',
      'login',
    ]);
    expect(o.streaks.every((s) => s.current === 0 && s.status === 'none')).toBe(true);
    expect(o.xp).toMatchObject({ total: 0, level: 1 });
    expect(o.missions.length).toBeGreaterThan(0);
    expect(o.prefs.reminders).toBe(true);
    expect(o.streaks[0]!.recent).toHaveLength(14);
  });

  it('a friend streak needs both people to message on the same day, counted once', async () => {
    await send(owner, 'hi');
    await send(owner, 'hello again');
    await settle();
    let f = (await me(owner)).friends;
    expect(f).toHaveLength(0); // only one side so far
    await send(ravi, 'hey!');
    await settle();
    f = (await me(owner)).friends;
    expect(f[0]).toMatchObject({
      conversationId: dm.conversationId,
      otherUserId: ravi.user.userId,
      current: 1,
      status: 'done',
    });
    await send(ravi, 'and again');
    await settle();
    expect((await me(ravi)).friends[0]!.current).toBe(1);
    const flames = (await call<Record<string, { days: number }>>(ravi, 'GET', '/v1/streaks/flames'))
      .body;
    expect(flames[dm.conversationId]?.days).toBe(1);
    expect((await me(owner)).xp.total).toBeGreaterThan(0);
  });

  it('a finished game counts for the games streak, with XP and leaderboard points', async () => {
    let r = (
      await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
        clientId: uuidv7(),
        game: 'tictactoe',
        mode: 'two',
        invite: [ravi.user.userId],
      })
    ).body;
    const act = async (s: Session, body: Record<string, unknown>) =>
      (r = (await call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, body)).body);
    await act(ravi, { action: 'join' });
    const [a, b] = r.toMove[0] === owner.user.userId ? [owner, ravi] : [ravi, owner];
    for (const [s, cell] of [
      [a, 0],
      [b, 3],
      [a, 1],
      [b, 4],
      [a, 2],
    ] as const)
      await act(s, { action: 'move', move: { cell }, version: r.version });
    expect(r.status).toBe('finished');
    await settle();
    const o = await me(a);
    const games = o.streaks.find((s) => s.kind === 'games')!;
    expect(games).toMatchObject({ current: 1, status: 'done', todayCount: 1 });
    expect(o.winRun).toBe(1);
    expect((await me(b)).winRun).toBe(0);
    const board = (
      await call<StreakLeaderboard>(
        a,
        'GET',
        '/v1/streaks/leaderboard?board=games&period=week&circle=workspace',
      )
    ).body;
    expect(board.rows.map((x) => x.userId)).toContain(a.user.userId);
    expect(board.rows.find((x) => x.me)?.score).toBeGreaterThan(0);
    const xp = (
      await call<StreakLeaderboard>(
        a,
        'GET',
        '/v1/streaks/leaderboard?board=xp&period=day&circle=workspace',
      )
    ).body;
    expect(xp.rows.length).toBe(2);
  });

  it('settings persist; privacy hides streaks from others; colleagues see them by default', async () => {
    const seen = (await call<PublicStreaks>(ravi, 'GET', `/v1/streaks/users/${owner.user.userId}`))
      .body;
    expect(seen.visible).toBe(true);
    expect(seen.streaks.find((s) => s.kind === 'games')?.longest).toBe(1);
    expect(seen.withYou).toBe(1);
    const put = await call<StreakPrefs>(owner, 'PUT', '/v1/streaks/prefs', {
      visibility: 'only_me',
      reminderHour: 21,
      off: ['community'],
    });
    expect(put.body).toMatchObject({ visibility: 'only_me', reminderHour: 21, off: ['community'] });
    expect((await me(owner)).prefs.reminderHour).toBe(21);
    const hidden = (
      await call<PublicStreaks>(ravi, 'GET', `/v1/streaks/users/${owner.user.userId}`)
    ).body;
    expect(hidden).toMatchObject({ visible: false, streaks: [], badges: [] });
    expect((await call(owner, 'PUT', '/v1/streaks/prefs', { visibility: 'nobody' })).status).toBe(
      400,
    );
  });

  it('break mode pauses streaks and has a cooldown; restore follows the rules', async () => {
    const on = (await call<StreaksOverview>(ravi, 'POST', '/v1/streaks/break', { days: 3 })).body;
    expect(on.breakMode).toBeTruthy();
    expect(on.streaks.find((s) => s.kind === 'games')!.status).toBe('done');
    const off = (await call<StreaksOverview>(ravi, 'DELETE', '/v1/streaks/break')).body;
    expect(off.breakMode).toBeNull();
    expect((await call(ravi, 'POST', '/v1/streaks/break', { days: 2 })).status).toBe(409);
    expect((await call(ravi, 'POST', '/v1/streaks/break', { days: 30 })).status).toBe(400);
    expect((await call(ravi, 'POST', '/v1/streaks/games/restore')).status).toBe(409);
    expect((await call(ravi, 'POST', '/v1/streaks/nope/restore')).status).toBe(400);
  });

  it('reminders go out once, only for streaks of 3+ days at risk', async () => {
    const svc = h.app.get((await import('../src/streaks/streaks.service.js')).StreaksService);
    // Nothing at risk yet: a due reminder sends nothing.
    const db = (await MongoClient.connect(h.mongoUrl)).db(h.dbName);
    await db
      .collection('reward_profiles')
      .updateOne(
        { userId: owner.user.userId },
        { $set: { nextReminderAt: new Date(Date.now() - 1000) } },
      );
    expect((await svc.sweep()).sent).toBe(0);
    // A 5-day games streak last kept yesterday is at risk today: one reminder, once.
    const today = (await me(owner)).today;
    await db
      .collection('streaks')
      .updateOne(
        { userId: owner.user.userId, kind: 'games' },
        { $set: { current: 5, longest: 5, lastDay: addDays(today, -1) } },
      );
    await db
      .collection('reward_profiles')
      .updateOne(
        { userId: owner.user.userId },
        { $set: { nextReminderAt: new Date(Date.now() - 1000) } },
      );
    expect((await svc.sweep()).sent).toBe(1);
    expect((await svc.sweep()).sent).toBe(0);
    const notes = (await call<NotificationPage>(owner, 'GET', '/v1/notifications')).body.items;
    expect(notes.filter((n) => n.kind === 'streak_reminder')).toHaveLength(1);
    expect((await me(owner)).streaks.find((s) => s.kind === 'games')).toMatchObject({
      status: 'at_risk',
      current: 5,
    });
  });

  it('sharing an achievement posts a status with the real numbers, only what you have', async () => {
    // A work login without a SampConnect profile can't share (statuses live on the Network).
    const none = await call<{ error: { details?: { reason?: string } } }>(
      owner,
      'POST',
      '/v1/streaks/share',
      {
        what: 'level',
      },
    );
    expect(none.status).toBe(409);
    expect(none.body.error.details?.reason).toBe('no_network_profile');

    const net = (raviNet = (
      await api<Session>(h, 'POST', '/v1/network/link', {
        token: ravi.accessToken,
        body: { device: device() },
      })
    ).body);
    await call(net, 'POST', '/v1/network/statuses', {
      clientStatusId: uuidv7(),
      kind: 'text',
      text: 'Shipping streaks today!',
    });
    await settle();
    expect((await me(net)).streaks.find((s) => s.kind === 'status')?.current).toBe(1);

    const missing = await call<{ error: { details?: { reason?: string } } }>(
      net,
      'POST',
      '/v1/streaks/share',
      {
        what: 'badge',
        badgeId: 'streak-status-365',
      },
    );
    expect(missing.status).toBe(409);
    expect(missing.body.error.details?.reason).toBe('nothing_to_share');

    const shared = await call<NetworkStatus>(net, 'POST', '/v1/streaks/share', {
      what: 'streak',
      kind: 'status',
    });
    expect([200, 201]).toContain(shared.status);
    expect(shared.body.text).toContain('1-day status streak');
    expect(shared.body.audience).toBe('connections');
  });

  it('community challenge: members see the week, only real messages count, once a day', async () => {
    const c = await api<{
      communityId: string;
      groups: { conversationId: string; kind: string }[];
    }>(h, 'POST', '/v1/network/communities', {
      token: raviNet.accessToken,
      body: { clientActionId: uuidv7(), name: 'Streak Club', visibility: 'public' },
    });
    expect(c.status).toBe(201);
    const group = c.body.groups.find((g) => g.kind === 'group')!.conversationId;
    const post = (text: string) =>
      call(raviNet, 'POST', `/v1/conversations/${group}/messages`, {
        conversationId: group,
        clientMessageId: uuidv7(),
        content: { text, mentions: [] },
      });
    await post('hi'); // too short: doesn't count
    await post('Here is my research update for the week');
    await post('And another long message the same day'); // same member, same day: once
    await settle();
    const r = await call<CommunityChallenge>(
      raviNet,
      'GET',
      `/v1/streaks/communities/${c.body.communityId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ progress: 1, goal: 10, members: 1, done: false });
    expect(r.body.days).toHaveLength(7);
    // Not a member: hidden.
    expect((await call(owner, 'GET', `/v1/streaks/communities/${c.body.communityId}`)).status).toBe(
      404,
    );
    expect((await me(raviNet)).streaks.find((s) => s.kind === 'community')?.current).toBe(1);
  });

  it('rewards locker: only unlocked items can be worn, and others see frame and flair', async () => {
    const l = (await call<LockerView>(owner, 'GET', '/v1/streaks/locker')).body;
    expect(l.equipped).toEqual({ frame: null, flair: null, effect: 'effect-classic' });
    const locked = await call<{ error: { details?: { reason?: string } } }>(
      owner,
      'PUT',
      '/v1/streaks/locker',
      { frame: 'frame-legend' },
    );
    expect(locked.status).toBe(409);
    expect(locked.body.error.details?.reason).toBe('locked');
    expect((await call(owner, 'PUT', '/v1/streaks/locker', { frame: 'nope' })).status).toBe(400);
    // Level 2 unlocks the Spark ring (seeded XP: 100 = level 2).
    const db = (await MongoClient.connect(h.mongoUrl)).db(h.dbName);
    await db
      .collection('reward_profiles')
      .updateOne({ userId: owner.user.userId }, { $set: { xp: 100, level: 2 } });
    const worn = await call<LockerView>(owner, 'PUT', '/v1/streaks/locker', {
      frame: 'frame-spark',
    });
    expect(worn.body.equipped.frame).toBe('frame-spark');
    expect((await me(owner)).equipped.frame).toBe('frame-spark');
    // A colleague sees it on the profile card once streaks are visible to connections again.
    await call(owner, 'PUT', '/v1/streaks/prefs', { visibility: 'connections' });
    const seen = await call<PublicStreaks>(ravi, 'GET', `/v1/streaks/users/${owner.user.userId}`);
    expect(seen.body.frame).toBe('frame-spark');
    // Taking it off.
    await call(owner, 'PUT', '/v1/streaks/locker', { frame: null });
    expect((await me(owner)).equipped.frame).toBeNull();
  });

  it('celebrations can be dismissed', async () => {
    const r = await call(owner, 'POST', '/v1/streaks/celebrations/seen', {});
    expect(r.status).toBe(200);
    expect((await me(owner)).celebrations).toEqual([]);
  });
});
