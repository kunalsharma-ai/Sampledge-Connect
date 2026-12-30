import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDays,
  weekOf,
  type CoinRulesView,
  type CoinSim,
  type RewardTxnPage,
  type Session,
} from '@sampledge/contracts';
import { StreaksService } from '../src/streaks/streaks.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Limits for a day, a week and a month, and the rules as MADP sets them (docs/sampcoin.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let owner: Session;
let slug = '';
const admin = <T>(method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/benefits/rules${path}`, { token: MADP, body });
const read = async () => (await admin<CoinRulesView>('GET')).body;

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
});
afterAll(async () => {
  await h.close();
});

describe('SampCoin rules', () => {
  it('needs MADP’s key, and shows the starting table', async () => {
    expect(
      (await api(h, 'GET', '/v1/panel-network/admin/benefits/rules', { token: 'wrong' })).status,
    ).toBe(401);
    const v = await read();
    expect(v.rules).toEqual(v.builtIn);
    expect(v.rules.game.base.impossible).toBe(80);
    expect(v.games.length).toBeGreaterThan(50);
    expect(v.history).toEqual([]);
  });

  it('tries rules out without saving them', async () => {
    const v = await read();
    const rules = { ...v.rules, activitiesDay: 50 };
    const r = await admin<{ now: CoinSim; next: CoinSim }>('POST', '/simulate', {
      rules,
      members: 1000,
    });
    expect(r.status).toBe(200);
    expect(r.body.next.total).toBeLessThanOrEqual(r.body.now.total);
    expect((await read()).rules).toEqual(v.rules);
  });

  it('refuses rules that contradict each other and a save without a reason', async () => {
    const { rules } = await read();
    const put = (x: object) => admin('PUT', '', x);
    expect((await put({ rules })).status).toBe(400);
    expect((await put({ rules: { ...rules, allWeek: 20 }, note: 'demo' })).status).toBe(400);
    const base = { ...rules.game.base, hard: 0 };
    expect(
      (await put({ rules: { ...rules, game: { ...rules.game, base } }, note: 'demo' })).status,
    ).toBe(400);
    expect((await read()).history).toEqual([]);
  });

  it('saves with the reason, once in the history, and pays by it', async () => {
    const { rules } = await read();
    const next = { ...rules, gamesDay: 60, gamesWeek: 100, allWeek: 130, allMonth: 150 };
    const saved = await admin<CoinRulesView>('PUT', '', { rules: next, note: 'Demo limits' });
    expect(saved.status).toBe(200);
    expect(saved.body.rules).toEqual(next);
    expect(saved.body.history).toHaveLength(1);
    expect(saved.body.history[0]!.note).toBe('Demo limits');

    const s = await inviteAndLogin(h, owner, slug, 'Zoya Rao');
    const streaks = h.app.get(StreaksService);
    const o = await streaks.ownerOf(owner.tenant.tenantId, s.user.userId);
    let n = 0;
    const pay = (day: string, amount: number, game = false) =>
      streaks.giveXp(
        o,
        amount,
        day,
        { key: `demo:${++n}`, category: 'game', title: `Demo ${n}`, detail: '', ref: null },
        true,
        game ? { day: next.gamesDay, week: next.gamesWeek } : null,
      );
    const mon = weekOf('2027-03-10');
    const [tue, wed, monday2] = [addDays(mon, 1), addDays(mon, 2), addDays(mon, 7)];
    expect(await pay(mon, 50, true)).toBe(50);
    expect(await pay(mon, 50, true)).toBe(10); // the day: 60
    expect(await pay(tue, 50, true)).toBe(40); // games in the week: 100
    // Dated a day earlier, from another time zone: the limits don’t open again.
    expect(await pay(mon, 50, true)).toBe(0);
    expect(await pay(wed, 50)).toBe(30); // everything in the week: 130
    expect(await pay(monday2, 50)).toBe(20); // the month: 150
    expect(await pay('2027-04-01', 50)).toBe(50);

    const page = (
      await api<RewardTxnPage>(h, 'GET', '/v1/rewards/transactions?type=expired', {
        token: s.accessToken,
      })
    ).body;
    const why = page.items.map((x) => x.reason ?? '').join('\n');
    for (const part of [
      'today’s limit of 60',
      'week’s limit of 100',
      'week’s limit of 130',
      'month’s limit of 150',
    ])
      expect(why).toContain(part);
  });
});
