import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_REWARD_CONFIG,
  soloRules,
  uuidv7,
  type GameChatInfo,
  type GamePlayerProfile,
  type GameRewardConfigView,
  type GameRewardTable,
  type PointSourcesReport,
  type RewardsSummary,
  type NotificationPage,
  type RankBoard,
  type SendMessageAck,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let slug: string;
let owner: Session;
let ravi: Session;
let meera: Session;
let consoleAdmin: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });

/** Plays Number guess to the end (a win) or quits it; answers the finished session. */
async function numberGuess(
  s: Session,
  difficulty: 'easy' | 'medium' | 'hard' | 'expert',
  quit = false,
) {
  const g = (
    await call<SoloSession>(s, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      game: 'numberguess',
      difficulty,
    })
  ).body;
  const st = soloRules('numberguess')!.create(g.seed, difficulty) as { secret: number };
  const wrong = st.secret === 1 ? 2 : 1;
  const log = quit ? [{ guess: wrong, t: 300 }] : [{ guess: st.secret, t: 300 }];
  return call<SoloSession>(s, 'POST', `/v1/games/solo/${g.sessionId}/finish`, {
    log,
    elapsedMs: 300,
    ...(quit ? { abandon: true } : {}),
  });
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  slug = t.slug;
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Iyer');
  // A SampConnect console admin (game rewards are platform-wide).
  const c = await registerTenant(h, 'Console Co');
  consoleAdmin = c.session;
  await grantPlatformRole(h, consoleAdmin);
});
afterAll(async () => {
  await h.close();
});

describe('game rewards by difficulty', () => {
  it('pays the difficulty base plus bonuses, shows how, and credits the same points once', async () => {
    const easy = (await numberGuess(ravi, 'easy')).body;
    expect(easy.status).toBe('finished');
    const r = easy.result!.reward!;
    expect(r.difficulty).toBe('easy');
    expect(r.base).toBe(3);
    expect(r.total).toBe(easy.result!.points);
    expect(r.total).toBeGreaterThanOrEqual(3);
    expect(r.total).toBeLessThanOrEqual(5);
    expect(r.lines[0]).toContain('3 SC');

    const hard = (await numberGuess(ravi, 'hard')).body.result!;
    expect(hard.reward!.base).toBe(13);
    expect(hard.points).toBeGreaterThan(easy.result!.points);

    const table = (await call<GameRewardTable>(ravi, 'GET', '/v1/games/rewards/numberguess')).body;
    expect(table.rows.map((x) => [x.difficulty, x.base])).toEqual([
      ['beginner', 3],
      ['easy', 5],
      ['medium', 12],
      ['hard', 25],
      ['expert', 45],
      ['impossible', 80],
    ]);
  });

  it('quitting earns nothing', async () => {
    const q = (await numberGuess(meera, 'hard', true)).body;
    expect(q.status).toBe('abandoned');
    expect(q.result?.points ?? 0).toBe(0);
  });

  it('losing at once pays nothing, counts for nothing, and the report shows where points came from', async () => {
    const before = (await call<RewardsSummary>(meera, 'GET', '/v1/rewards/summary')).body;
    const g = (
      await call<SoloSession>(meera, 'POST', '/v1/games/solo', {
        clientId: uuidv7(),
        game: 'numberguess',
        difficulty: 'impossible',
      })
    ).body;
    const st = soloRules('numberguess')!.create(g.seed, 'impossible') as { secret: number };
    const wrong = st.secret === 1 ? 2 : 1;
    const end = (
      await call<SoloSession>(meera, 'POST', `/v1/games/solo/${g.sessionId}/finish`, {
        log: Array.from({ length: 13 }, (_, i) => ({ guess: wrong, t: i + 1 })),
        elapsedMs: 40,
      })
    ).body;
    expect(end.status).toBe('finished');
    expect(end.result).toMatchObject({ won: false, points: 0 });
    // Only opening the app: still nothing.
    await call(meera, 'POST', '/v1/streaks/checkin');
    await new Promise((r) => setTimeout(r, 300));
    const after = (await call<RewardsSummary>(meera, 'GET', '/v1/rewards/summary')).body;
    expect(after.lifetime).toBe(before.lifetime);
    expect(after.weekly.days).toBe(before.weekly.days);

    const path = '/v1/platform/engagement/sources?days=7';
    expect((await call(owner, 'GET', path)).status).toBe(403);
    const rep = (await call<PointSourcesReport>(consoleAdmin, 'GET', path)).body;
    const of = (id: string) => rep.rows.find((r) => r.id === id)!;
    expect(of('game').points).toBeGreaterThan(0);
    expect(of('login').points).toBe(0);
    expect(of('gameLost').points).toBe(0);
    expect(rep.leaked).toBe(0);
    expect(rep.total).toBe(rep.rows.reduce((n, r) => n + r.points, 0));
  });

  it('the same level again pays half, then nothing', async () => {
    const zoya = await inviteAndLogin(h, owner, slug, 'Zoya Rao');
    const got: number[] = [];
    for (let i = 0; i < 8; i++) got.push((await numberGuess(zoya, 'expert')).body.result!.points);
    expect(got[0]).toBeGreaterThan(got[3]!);
    expect(got[5]).toBeGreaterThan(0);
    expect(got.slice(6)).toEqual([0, 0]);
    // Another level still pays.
    expect((await numberGuess(zoya, 'medium')).body.result!.points).toBeGreaterThan(0);
  });

  it('console: only platform admins change rules; versions start later and never touch earned points', async () => {
    const denied = await call(owner, 'GET', '/v1/platform/game-rewards');
    expect(denied.status).toBe(403);

    const view = (
      await call<GameRewardConfigView>(consoleAdmin, 'GET', '/v1/platform/game-rewards')
    ).body;
    expect(view.current.config.dailyCap).toBe(DEFAULT_GAME_REWARD_CONFIG.dailyCap);

    const config = structuredClone(view.current.config);
    config.games.numberguess = { enabled: true, sharePct: 300 };
    // Bases must not go down with difficulty.
    const bad = structuredClone(config);
    bad.defaults.base = { ...config.defaults.base, easy: 50, medium: 20 };
    expect(
      (await call(consoleAdmin, 'PUT', '/v1/platform/game-rewards', { config: bad })).status,
    ).toBe(400);
    // Can't start in the past.
    expect(
      (
        await call(consoleAdmin, 'PUT', '/v1/platform/game-rewards', {
          config,
          effectiveFrom: new Date(Date.now() - 86_400_000).toISOString(),
        })
      ).status,
    ).toBe(400);

    // A future version is listed as upcoming and doesn't apply yet.
    const later = await call<GameRewardConfigView>(
      consoleAdmin,
      'PUT',
      '/v1/platform/game-rewards',
      {
        config,
        effectiveFrom: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        note: 'Next week',
      },
    );
    expect(later.status).toBe(200);
    expect(later.body.upcoming).toHaveLength(1);
    expect((await numberGuess(meera, 'easy')).body.result!.reward!.base).toBe(3);

    const before = (
      await call<GamePlayerProfile>(ravi, 'GET', `/v1/games/players/${ravi.user.userId}`)
    ).body.recent.map((x) => x.points);
    const now = await call<GameRewardConfigView>(consoleAdmin, 'PUT', '/v1/platform/game-rewards', {
      config,
      note: 'Number guess pays more',
    });
    expect(now.status).toBe(200);
    expect(now.body.current.note).toBe('Number guess pays more');
    // Rules are cached for a few seconds on each server; the test server reads them again.
    const { GameRewardsService } = await import('../src/games-hub/game-rewards.service.js');
    (h.app.get(GameRewardsService) as unknown as { cache: null }).cache = null;
    expect((await numberGuess(meera, 'easy')).body.result!.reward!.base).toBe(8);
    const after = (
      await call<GamePlayerProfile>(ravi, 'GET', `/v1/games/players/${ravi.user.userId}`)
    ).body.recent.map((x) => x.points);
    expect(after).toEqual(before);
    expect(now.body.report.some((x) => x.game === 'numberguess' && x.points > 0)).toBe(true);
  });
});

describe('company leaderboard', () => {
  it('ranks by points with ties broken, filters by game and difficulty, keeps history', async () => {
    const week = (await call<RankBoard>(ravi, 'GET', '/v1/games/ranks?period=week')).body;
    const ids = week.rows.map((r) => r.userId);
    expect(ids).toContain(ravi.user.userId);
    expect(ids).toContain(meera.user.userId);
    const rv = week.rows.find((r) => r.userId === ravi.user.userId)!;
    expect(rv.me).toBe(true);
    expect(rv.wins).toBe(2);
    expect(rv.byDifficulty.hard.wins).toBe(1);
    expect(rv.bestGame).toBe('numberguess');
    expect(rv.winStreak).toBe(2);
    // Sorted best first, ranks 1..n.
    expect(week.rows.map((r) => r.rank)).toEqual(week.rows.map((_, i) => i + 1));
    for (let i = 1; i < week.rows.length; i++)
      expect(week.rows[i - 1]!.points).toBeGreaterThanOrEqual(week.rows[i]!.points);

    const hard = (
      await call<RankBoard>(ravi, 'GET', '/v1/games/ranks?period=month&difficulty=hard')
    ).body;
    // Meera quit her hard game: quitting leaves no score, so only Ravi is on this board.
    expect(hard.rows.map((r) => r.userId)).toEqual([ravi.user.userId]);

    const lastYear = (await call<RankBoard>(ravi, 'GET', '/v1/games/ranks?period=year&ago=1')).body;
    expect(lastYear.rows).toHaveLength(0);
    expect(lastYear.from).toBeTruthy();

    const other = (await call<RankBoard>(ravi, 'GET', '/v1/games/ranks?period=all&game=sudoku'))
      .body;
    expect(other.rows).toHaveLength(0);
    expect((await call(ravi, 'GET', '/v1/games/ranks?game=nope')).status).toBe(404);
    expect((await call(ravi, 'GET', '/v1/games/ranks?period=decade')).status).toBe(400);
  });

  it('gives titles, a gaming profile, and hides people who opt out', async () => {
    const all = (await call<RankBoard>(meera, 'GET', '/v1/games/ranks?period=all')).body;
    const top = all.rows[0]!;
    expect(top.titles.map((t) => t.id)).toContain('company-champion');
    const p = (await call<GamePlayerProfile>(meera, 'GET', `/v1/games/players/${top.userId}`)).body;
    expect(p.ranks.find((r) => r.period === 'all')?.rank).toBe(1);
    expect(p.byGame[0]?.game).toBe('numberguess');
    expect(p.titles.length).toBeGreaterThan(0);

    await call(meera, 'PUT', '/v1/games/me/prefs', { leaderboards: false, invites: 'everyone' });
    const { GameRanksService } = await import('../src/games-hub/game-ranks.service.js');
    h.app.get(GameRanksService).changed(owner.tenant.tenantId);
    const after = (await call<RankBoard>(ravi, 'GET', '/v1/games/ranks?period=all')).body;
    expect(after.rows.map((r) => r.userId)).not.toContain(meera.user.userId);
    const hidden = (
      await call<GamePlayerProfile>(ravi, 'GET', `/v1/games/players/${meera.user.userId}`)
    ).body;
    expect(hidden.hidden).toBe(true);
    expect(hidden.recent).toHaveLength(0);
    // She still sees her own numbers.
    const own = (
      await call<GamePlayerProfile>(meera, 'GET', `/v1/games/players/${meera.user.userId}`)
    ).body;
    expect(own.hidden).toBe(false);
    expect(own.totals?.played).toBeGreaterThan(0);
    await call(meera, 'PUT', '/v1/games/me/prefs', { leaderboards: true, invites: 'everyone' });
  });

  it('tells people what a game earned and when they enter the top 10', async () => {
    let items: NotificationPage['items'] = [];
    for (let i = 0; i < 30; i++) {
      items = (await call<NotificationPage>(ravi, 'GET', '/v1/notifications')).body.items;
      if (items.some((n) => n.kind === 'game_rank')) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(items.filter((n) => n.kind === 'game_points')).toHaveLength(1);
    expect(items.find((n) => n.kind === 'game_points')!.preview).toMatch(/You earned \d+ SC/);
    expect(items.some((n) => n.kind === 'game_rank')).toBe(true);
  });
});

describe('game chat rooms', () => {
  it('one room per game; everyone who opens it joins; messages, mute and reports work', async () => {
    const a = (await call<GameChatInfo>(ravi, 'POST', '/v1/games/chat/numberguess')).body;
    const b = (await call<GameChatInfo>(meera, 'POST', '/v1/games/chat/numberguess')).body;
    expect(b.conversationId).toBe(a.conversationId);
    expect(b.members).toBe(2);
    expect(b.leaders[0]?.points).toBeGreaterThan(0);
    const other = (await call<GameChatInfo>(ravi, 'POST', '/v1/games/chat/sudoku')).body;
    expect(other.conversationId).not.toBe(a.conversationId);

    const sent = await call<SendMessageAck>(
      meera,
      'POST',
      `/v1/conversations/${a.conversationId}/messages`,
      {
        clientMessageId: uuidv7(),
        content: { text: 'gg 🎉 rematch?' },
      },
    );
    expect(sent.status).toBe(200);
    const messageId = sent.body.message.messageId;

    const muted = (
      await call<GameChatInfo>(ravi, 'PUT', '/v1/games/chat/numberguess/mute', {
        userId: meera.user.userId,
        muted: true,
      })
    ).body;
    expect(muted.muted).toEqual([meera.user.userId]);
    expect(
      (
        await call(ravi, 'PUT', '/v1/games/chat/numberguess/mute', {
          userId: ravi.user.userId,
          muted: true,
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await call(meera, 'POST', '/v1/games/chat/numberguess/report', {
          messageId,
          reason: 'spam',
        })
      ).status,
    ).toBe(400);
    const rep = await call(ravi, 'POST', '/v1/games/chat/numberguess/report', {
      messageId,
      reason: 'abuse',
      note: 'Not nice',
    });
    expect(rep.status).toBe(200);
    const activity = (
      await call<{ reports: { id: string; roomId: string; userId: string | null }[] }>(
        owner,
        'GET',
        '/v1/games/admin/activity',
      )
    ).body;
    const report = activity.reports.find((r) => r.roomId.startsWith('chat:'))!;
    expect(report.userId).toBe(meera.user.userId);
    const handled = await call(owner, 'POST', `/v1/games/admin/reports/${report.id}`, {
      action: 'remove-message',
    });
    expect(handled.status).toBe(200);
    const msgs = (
      await call<{ messageId: string; deletedAt: string | null }[]>(
        ravi,
        'GET',
        `/v1/conversations/${a.conversationId}/messages`,
      )
    ).body;
    expect(msgs.find((m) => m.messageId === messageId)?.deletedAt).toBeTruthy();
  });
});
