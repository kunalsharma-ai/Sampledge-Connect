import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  CompetitiveConfigSchema,
  uuidv7,
  type ChallengeView,
  type CompetitiveConfig,
  type CompetitiveRow,
  type HeadToHead,
  type MatchView,
  type OpponentSuggestion,
  type PlayerRecords,
  type RewardTxnPage,
  type RewardsSummary,
  type RoomView,
  type Session,
} from '@sampledge/contracts';
import { CompetitionService } from '../src/games-hub/competition.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let mongo: MongoClient;
let db: Db;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const act = (s: Session, r: RoomView, body: Record<string, unknown>) =>
  call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, body);
const challenge = (s: Session, to: Session, extra: Record<string, unknown> = {}) =>
  call<ChallengeView>(s, 'POST', '/v1/games/challenges', {
    clientId: uuidv7(),
    opponentId: to.user.userId,
    game: 'tictactoe',
    type: 'ranked',
    stakes: 'hard',
    ...extra,
  });
const summary = async (s: Session) =>
  (await call<RewardsSummary>(s, 'GET', '/v1/rewards/summary')).body;
const setBalance = async (s: Session, xp: number) => {
  await freshDay();
  await summary(s); // makes the reward profile
  await db
    .collection('reward_profiles')
    .updateOne(
      { userId: s.user.userId },
      { $set: { xp, spent: 0, comp: { earned: 0, deducted: 0 } } },
    );
};
const ON = { deductions: true };
/** Earlier matches are out of the way of the limit per pair and day. */
const freshDay = () =>
  db
    .collection('game_matches')
    .updateMany({}, [{ $set: { at: { $subtract: ['$at', 2 * 86_400_000] } } }]);
const setRules = (rules: Partial<CompetitiveConfig>) =>
  call<{ version: number }>(owner, 'PUT', '/v1/games/admin/competition', rules);

/** Accepts the challenge and lets `winner` win tic-tac-toe (or leave, for a forfeit). */
async function play(
  c: ChallengeView,
  from: Session,
  to: Session,
  winner: Session,
  how: 'win' | 'leave' | 'leave-at-once' = 'win',
): Promise<RoomView> {
  let r = (await act(to, { roomId: c.roomId } as RoomView, { action: 'join' })).body;
  expect(r.status).toBe('active');
  if (how !== 'win') {
    // A real match by now: a minute old, with moves made.
    if (how === 'leave')
      await db
        .collection('game_rooms')
        .updateOne({ _id: r.roomId as never }, [
          { $set: { startedAt: new Date(Date.now() - 60_000).toISOString(), moves: 6 } },
        ]);
    const loser = winner === from ? to : from;
    return (await act(loser, r, { action: 'leave' })).body;
  }
  const first = r.toMove[0]!;
  const [a, b] = first === from.user.userId ? [from, to] : [to, from];
  // The first mover wins with 0,1,2; to let the other one win, the first mover wastes moves.
  const seq: [Session, number][] =
    a === winner
      ? [
          [a, 0],
          [b, 3],
          [a, 1],
          [b, 4],
          [a, 2],
        ]
      : [
          [a, 0],
          [b, 3],
          [a, 1],
          [b, 4],
          [a, 8],
          [b, 5],
        ];
  for (const [s, cell] of seq) {
    const res = await act(s, r, { action: 'move', move: { cell }, version: r.version });
    expect(res.status).toBe(200);
    r = res.body;
  }
  expect(r.status).toBe('finished');
  return r;
}
const matchOf = async (s: Session, roomId: string) => {
  for (let i = 0; i < 20; i++) {
    const m = (await call<MatchView | null>(s, 'GET', `/v1/games/rooms/${roomId}/match`)).body;
    if (m && m.lines.every((l) => l.balanceAfter !== null)) return m;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('match was not settled');
};
const lineOf = (m: MatchView, s: Session) => m.lines.find((l) => l.userId === s.user.userId)!;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

describe('win/loss points', () => {
  it('deductions are off by default: the winner earns, the loser keeps every point', async () => {
    await setBalance(ravi, 100);
    await setBalance(mia, 100);
    const rules = (
      await call<{ config: CompetitiveConfig }>(ravi, 'GET', '/v1/games/competition/rules')
    ).body;
    expect(rules.config.deductions).toBe(false);
    const c = (await challenge(ravi, mia)).body;
    expect(c).toMatchObject({ status: 'pending', stakes: 'hard', type: 'ranked' });
    expect(c.preview).toMatchObject({ win: 50, loss: 0, deducts: false });
    // The note is written just after the answer, so wait for it.
    await vi.waitFor(async () => {
      const list = await call<{ items: { kind: string; preview: string }[] }>(
        mia,
        'GET',
        '/v1/notifications?limit=10',
      );
      const invite = list.body.items.find((n) => n.kind === 'game_invite');
      expect(invite?.preview).toMatch(/Ranked · Hard: win 50 points/);
    });

    const r = await play(c, ravi, mia, ravi);
    const m = await matchOf(ravi, r.roomId);
    expect(lineOf(m, ravi)).toMatchObject({ result: 'win', earned: 50, deducted: 0 });
    expect(lineOf(m, mia)).toMatchObject({ result: 'loss', earned: 0, deducted: 0 });
    expect(lineOf(m, mia).why).toMatch(/off/);

    const s = await summary(ravi);
    expect(s.competitive).toEqual({ earned: 50, deducted: 0, net: 50 });
    // Finishing a game still gives its usual XP on top; the level follows XP only.
    const prof = await db.collection('reward_profiles').findOne({ userId: ravi.user.userId });
    expect(s.lifetime).toBe(prof!.xp + 50);
    expect(s.available).toBe(prof!.xp + 50);
    expect((await summary(mia)).available).toBeGreaterThanOrEqual(100);
    const txns = (
      await call<RewardTxnPage>(ravi, 'GET', '/v1/rewards/transactions?type=competitive')
    ).body;
    expect(txns.items).toHaveLength(1);
    expect(txns.items[0]).toMatchObject({ type: 'match_win', amount: 50, status: 'completed' });
  });

  it('an owner can switch no deductions on and pay no more than SampConnect set', async () => {
    const v = await call<{ config: CompetitiveConfig }>(
      owner,
      'PUT',
      '/v1/games/admin/competition',
      {
        deductions: true,
        pairDailyLimit: 50,
        table: {
          easy: { win: 900, loss: 1 },
          medium: { win: 5, loss: 1 },
          hard: { win: 900, loss: 1 },
        },
      },
    );
    expect(v.status).toBe(200);
    expect(v.body.config).toMatchObject({ deductions: false, pairDailyLimit: 3 });
    expect(v.body.config.table.hard.win).toBe(50);
    expect(v.body.config.table.medium.win).toBe(5);
    const { table } = CompetitiveConfigSchema.parse({});
    await setRules({ table });
    // The settling of deductions stays covered for the day they are allowed.
    h.app.get(CompetitionService).deductionsAllowed = true;
  });

  it('only the owner changes the rules; every save is a new version in the audit log', async () => {
    expect(
      (await call(ravi, 'PUT', '/v1/games/admin/competition', { deductions: true })).status,
    ).toBe(403);
    const v = await setRules(ON);
    expect(v.status).toBe(200);
    const hist = (
      await call<{ version: number }[]>(owner, 'GET', '/v1/games/admin/competition/history')
    ).body;
    expect(hist[0]!.version).toBe(v.body.version);
    const audit = await db
      .collection('audit_logs')
      .findOne({ action: 'games.competition_rules_changed' });
    expect(audit?.metadata).toMatchObject({ fields: ['deductions'] });
  });

  it('with deductions on, the loser loses the Hard amount once, and sees it in the result', async () => {
    await setBalance(ravi, 100);
    await setBalance(mia, 100);
    const c = (await challenge(mia, ravi)).body;
    expect(c.preview).toMatchObject({ win: 50, loss: 10, deducts: true });
    const r = await play(c, mia, ravi, mia);
    const m = await matchOf(ravi, r.roomId);
    expect(lineOf(m, ravi)).toMatchObject({ result: 'loss', deducted: 10 });
    expect((await summary(ravi)).competitive.deducted).toBe(10);
    await vi.waitFor(async () => {
      const list = await call<{ items: { kind: string; preview: string; messageId: string }[] }>(
        ravi,
        'GET',
        '/v1/notifications?limit=20',
      );
      const note = list.body.items.find(
        (n) => n.kind === 'game_result' && n.messageId === r.roomId,
      );
      expect(note?.preview).toMatch(/10 points were deducted.*balance is \d+ points/);
    });
    // One ledger row per person and match, whatever retries happen.
    const rows = await db
      .collection('reward_ledger')
      .countDocuments({ key: `match:${m.id}:${ravi.user.userId}` });
    expect(rows).toBe(1);
    expect(await db.collection('game_matches').countDocuments({ roomId: r.roomId })).toBe(1);
  });

  it('never takes the balance below zero (floor policy)', async () => {
    // A deduction far bigger than anyone's balance (finishing XP lands first, so it is not 0).
    await setRules({
      ...ON,
      maxDeduction: 1000,
      games: {
        tictactoe: {
          easy: { win: 1, loss: 1 },
          medium: { win: 1, loss: 1 },
          hard: { win: 5, loss: 900 },
        },
      },
    });
    await setBalance(ravi, 0);
    await setBalance(mia, 4);
    const c = (await challenge(ravi, mia)).body;
    const r = await play(c, ravi, mia, ravi);
    const m = await matchOf(mia, r.roomId);
    expect(lineOf(m, mia).deducted).toBeLessThan(900);
    expect(lineOf(m, mia).deducted).toBeGreaterThanOrEqual(4);
    // Whatever lands around it (finishing XP), the wallet never goes below 0.
    expect(lineOf(m, mia).balanceAfter).toBeGreaterThanOrEqual(0);
    expect((await summary(mia)).available).toBeGreaterThanOrEqual(0);
    await setRules(ON);
  });

  it('friendly matches never deduct; declined and expired challenges never count', async () => {
    await setBalance(ravi, 50);
    await setBalance(owner, 50);
    const f = (await challenge(ravi, owner, { type: 'friendly' })).body;
    const r = await play(f, ravi, owner, ravi);
    const m = await matchOf(owner, r.roomId);
    expect(lineOf(m, owner).deducted).toBe(0);
    expect(lineOf(m, ravi).earned).toBe(20);

    const d = (await challenge(ravi, owner)).body;
    const declined = await act(owner, { roomId: d.roomId } as RoomView, { action: 'decline' });
    expect(declined.body.status).toBe('cancelled');
    const list = (await call<{ past: ChallengeView[] }>(ravi, 'GET', '/v1/games/challenges')).body;
    expect(list.past.find((x) => x.id === d.id)?.status).toBe('declined');
    expect(await db.collection('game_matches').countDocuments({ roomId: d.roomId })).toBe(0);
  });

  it('leaving mid-game is a forfeit: a loss by default, no points when the rule says so', async () => {
    await setBalance(owner, 100);
    await setBalance(mia, 100);
    const c = (await challenge(owner, mia, { stakes: 'medium' })).body;
    const r = await play(c, owner, mia, owner, 'leave');
    const m = await matchOf(owner, r.roomId);
    expect(m.end).toBe('forfeit');
    expect(lineOf(m, mia)).toMatchObject({ result: 'loss', deducted: 5 });
    expect(lineOf(m, mia).why).toMatch(/Left/);

    await setRules({ ...ON, leave: 'no_points' });
    const c2 = (await challenge(owner, mia, { stakes: 'medium' })).body;
    const r2 = await play(c2, owner, mia, owner, 'leave');
    const m2 = await matchOf(owner, r2.roomId);
    expect(m2.scored).toBe(false);
    expect(m2.lines.every((l) => !l.earned && !l.deducted)).toBe(true);
    await setRules(ON);
  });

  it('a friend who gives up at once brings no points to anyone', async () => {
    await setBalance(owner, 100);
    await setBalance(mia, 100);
    const c = (await challenge(owner, mia)).body;
    const r = await play(c, owner, mia, owner, 'leave-at-once');
    const m = await matchOf(owner, r.roomId);
    expect(m.end).toBe('early');
    expect(m.scored).toBe(false);
    expect(m.lines.every((l) => !l.earned && !l.deducted)).toBe(true);
    await vi.waitFor(async () => {
      const rows = await db.collection('game_scores').find({ sourceId: r.roomId }).toArray();
      expect(rows).toHaveLength(2);
      expect(rows.every((x) => x.points === 0 && x.real === false)).toBe(true);
    });
    const paid = await db.collection('reward_ledger').countDocuments({ key: { $regex: r.roomId } });
    expect(paid).toBe(0);
  });

  it('a disputed loss is held until an admin decides; upheld takes it again', async () => {
    await setBalance(ravi, 100);
    await setBalance(mia, 100);
    const c = (await challenge(ravi, mia, { stakes: 'easy' })).body;
    const r = await play(c, ravi, mia, ravi);
    const m = await matchOf(mia, r.roomId);
    expect(lineOf(m, mia).deducted).toBe(2);
    expect(
      (await call(owner, 'POST', `/v1/games/matches/${m.id}/dispute`, { reason: 'not mine' }))
        .status,
    ).toBe(404);
    const before = (await summary(mia)).available;
    const d = await call<MatchView>(mia, 'POST', `/v1/games/matches/${m.id}/dispute`, {
      reason: 'The game froze on my side',
    });
    expect(d.body.state).toBe('under_review');
    expect((await summary(mia)).available).toBe(before + 2);
    expect(
      (await call(mia, 'POST', `/v1/games/matches/${m.id}/dispute`, { reason: 'again please' }))
        .status,
    ).toBe(409);

    const review = (
      await call<{ items: MatchView[]; underReview: number }>(
        owner,
        'GET',
        '/v1/games/admin/matches?state=under_review',
      )
    ).body;
    expect(review.underReview).toBeGreaterThanOrEqual(1);
    expect(
      (
        await call(mia, 'POST', `/v1/games/admin/matches/${m.id}/decision`, {
          decision: 'void',
          note: 'self approve',
        })
      ).status,
    ).toBe(403);
    const up = await call<MatchView>(owner, 'POST', `/v1/games/admin/matches/${m.id}/decision`, {
      decision: 'uphold',
      note: 'Replay shows a normal finish',
    });
    expect(up.body.state).toBe('upheld');
    expect((await summary(mia)).available).toBe(before);
  });

  it('a voided dispute and an admin reversal undo the points, with audit entries', async () => {
    await setBalance(ravi, 100);
    await setBalance(mia, 100);
    const c = (await challenge(ravi, mia, { stakes: 'medium' })).body;
    const r = await play(c, ravi, mia, mia);
    const m = await matchOf(mia, r.roomId);
    expect(lineOf(m, ravi).deducted).toBe(5);
    const [r0, m0] = [(await summary(ravi)).available, (await summary(mia)).available];
    await call(ravi, 'POST', `/v1/games/matches/${m.id}/dispute`, { reason: 'connection dropped' });
    const v = await call<MatchView>(owner, 'POST', `/v1/games/admin/matches/${m.id}/decision`, {
      decision: 'void',
      note: 'Verified technical failure',
    });
    expect(v.body.state).toBe('voided');
    expect((await summary(ravi)).available).toBe(r0 + 5);
    expect((await summary(mia)).available).toBe(m0 - 25);

    const c2 = (await challenge(ravi, mia, { stakes: 'medium' })).body;
    const r2 = await play(c2, ravi, mia, ravi);
    const m2 = await matchOf(mia, r2.roomId);
    expect(lineOf(m2, ravi).earned).toBe(25);
    const [r1, m1] = [(await summary(ravi)).available, (await summary(mia)).available];
    const rev = await call<MatchView>(owner, 'POST', `/v1/games/admin/matches/${m2.id}/reverse`, {
      note: 'Wrong result recorded',
    });
    expect(rev.body.state).toBe('reversed');
    expect((await summary(ravi)).available).toBe(r1 - 25);
    expect((await summary(mia)).available).toBe(m1 + lineOf(m2, mia).deducted);
    // Can't reverse twice.
    expect(
      (
        await call(owner, 'POST', `/v1/games/admin/matches/${m2.id}/reverse`, {
          note: 'again please',
        })
      ).status,
    ).toBe(409);
    for (const action of ['games.result_voided', 'games.result_reversed', 'games.result_disputed'])
      expect(await db.collection('audit_logs').countDocuments({ action })).toBeGreaterThan(0);
  });

  it('stops counting after the daily limit between the same two people', async () => {
    await setRules({ deductions: true, pairDailyLimit: 1 });
    await setBalance(owner, 100);
    await setBalance(ravi, 100);
    const a = (await challenge(owner, ravi)).body;
    const m1 = await matchOf(owner, (await play(a, owner, ravi, owner)).roomId);
    expect(m1.scored).toBe(true);
    const b = (await challenge(owner, ravi)).body;
    const m2 = await matchOf(owner, (await play(b, owner, ravi, owner)).roomId);
    expect(m2.scored).toBe(false);
    expect(m2.reason).toMatch(/just for fun/);
    await setRules(ON);
  });

  it('keeps records, head-to-head, ratings, standings and fair opponent suggestions', async () => {
    const rec = (await call<PlayerRecords>(ravi, 'GET', '/v1/games/records')).body;
    expect(rec.matches).toBeGreaterThan(0);
    expect(rec.wins + rec.losses + rec.draws).toBe(rec.matches);
    expect(rec.ratings.find((x) => x.game === 'tictactoe')?.games).toBeGreaterThan(0);
    expect(rec.headToHead.length).toBeGreaterThan(0);
    const h2h = (await call<HeadToHead>(ravi, 'GET', `/v1/games/head-to-head/${mia.user.userId}`))
      .body;
    expect(h2h.played).toBe(h2h.wins + h2h.losses + h2h.draws);
    const board = (
      await call<CompetitiveRow[]>(ravi, 'GET', '/v1/games/competition/standings?period=week')
    ).body;
    expect(board[0]!.rank).toBe(1);
    for (let i = 1; i < board.length; i++)
      expect(board[i - 1]!.net).toBeGreaterThanOrEqual(board[i]!.net);
    const opp = (
      await call<OpponentSuggestion[]>(ravi, 'GET', '/v1/games/opponents?game=tictactoe')
    ).body;
    expect(opp.map((o) => o.userId)).not.toContain(ravi.user.userId);
    expect(opp.length).toBeGreaterThanOrEqual(2);
    // Someone else's records follow their leaderboard choice.
    await call(mia, 'PUT', '/v1/games/me/prefs', { leaderboards: false });
    expect((await call(ravi, 'GET', `/v1/games/records?userId=${mia.user.userId}`)).status).toBe(
      403,
    );
    await call(mia, 'PUT', '/v1/games/me/prefs', { leaderboards: true });
  });
});
