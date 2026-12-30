import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  type BenefitAdminOrders,
  type BenefitCodeRow,
  type BenefitCodesAdded,
  type BenefitDesk,
  type BenefitLiability,
  type BenefitOrders,
  type BenefitPlay,
  type BenefitSecret,
  type BenefitSettings,
  type BenefitStats,
  type BenefitTaken,
  type BenefitsHome,
  type Notification,
  type PanelLaunchTicket,
  type ProvisionResult,
  type SaveBenefitGame,
  type SaveBenefitReward,
  type Session,
} from '@sampledge/contracts';
import { BenefitsService } from '../src/benefits/benefits.service.js';
import { TenantDb, type ScopedDb } from '../src/database/tenant-db.js';
import { StreaksService } from '../src/streaks/streaks.service.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Rewards & Benefits: MADP sets it up, members take, scratch and spin (docs/rewards-benefits.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
type Err = { error?: { message: string; details?: { reason?: string } } };
let h: Harness;
let net: ScopedDb;
let key = '';
let asha: Session;
let bela: Session;
let chen: Session;
let app: Session;
let category = '';
let people = 0;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const rb = <T = BenefitDesk>(method: string, path = '', body?: unknown) =>
  admin<T>(method, `benefits${path}`, body);
const as = <T = Err>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const ok = <T>(r: { status: number; body: T }): T => {
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
const settings = async (patch: Partial<BenefitSettings>) =>
  ok(await rb('PATCH', '/settings', patch));
const home = async (s: Session) => ok(await as<BenefitsHome>(s, 'GET', '/v1/benefits'));
const reason = (r: { body: unknown }) => (r.body as Err).error?.details?.reason;
const svc = () => h.app.get(BenefitsService);

async function reward(over: Partial<SaveBenefitReward> = {}): Promise<string> {
  const title = over.title ?? `Voucher ${uuidv7().slice(-8)}`;
  const d = ok(
    await rb('POST', '/rewards', {
      categoryId: category,
      delivery: 'shared',
      code: 'DEMO-SHARED-10',
      points: 100,
      perPerson: 0,
      on: true,
      ...over,
      ...(over.delivery && over.delivery !== 'shared' ? { code: undefined } : {}),
      title,
    }),
  );
  return d.rewards.find((r) => r.title === title)!.rewardId;
}
const codes = async (
  id: string,
  list: (string | { code: string; expiresOn?: string; pin?: string })[],
) =>
  ok(
    await rb<BenefitCodesAdded>('POST', `/rewards/${id}/codes`, {
      codes: list.map((c) => (typeof c === 'string' ? { code: c } : c)),
      batch: 'demo batch',
    }),
  );
async function game(over: Partial<SaveBenefitGame>): Promise<string> {
  const title = `Game ${uuidv7().slice(-8)}`;
  const d = ok(
    await rb('POST', '/games', {
      kind: 'wheel',
      points: 1000,
      perDay: 0,
      on: true,
      ...over,
      title,
    }),
  );
  return d.games.find((g) => g.title === title)!.gameId;
}
const off = async (gameId: string) => ok(await rb('POST', `/games/${gameId}/archive`));
const take = (s: Session, id: string, points = 100, clientId: string = uuidv7()) =>
  as<BenefitTaken & Err>(s, 'POST', `/v1/benefits/rewards/${id}/take`, { clientId, points });
const play = (s: Session, id: string, clientId: string = uuidv7(), over: object = {}) =>
  as<BenefitPlay & Err>(s, 'POST', `/v1/benefits/games/${id}/play`, { clientId, ...over });
const secret = (s: Session, orderId: string) =>
  as<BenefitSecret & Err>(s, 'POST', `/v1/benefits/mine/${orderId}/open`);
const news = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter((n) =>
    n.kind.startsWith('benefit_'),
  );
/** Points as a game gives them: a row in the ledger and the sum on the profile. */
async function give(s: Session, amount: number, at = new Date()) {
  await as(s, 'GET', '/v1/rewards/summary');
  await net.reward_ledger.insertOne({
    ledger: 'engagement',
    userId: s.user.userId,
    key: `demo:${uuidv7()}`,
    type: 'earned',
    category: 'game',
    amount,
    wanted: null,
    status: 'completed',
    title: 'Demo game',
    detail: '',
    reason: null,
    ref: null,
    day: day(0),
    at,
  } as never);
  await net.reward_profiles.updateOne({ userId: s.user.userId }, { $inc: { xp: amount } });
}

async function person(over: object = {}, points = 0): Promise<Session> {
  const id = `p${++people}`;
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
        noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
        place: { country: 'IN', city: 'Pune' },
        ...over,
      },
    ],
  });
  expect(r.body.outcomes[0]!.result, JSON.stringify(r.body)).toBe('created');
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId: `demo-t2o-${id}`, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = ok(
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    }),
  );
  if (points) await give(s, points);
  return s;
}
/** Somebody who agreed to the terms and has points. */
async function ready(points: number, over: object = {}): Promise<Session> {
  const s = await person(over, points);
  await agree(s);
  return s;
}
async function agree(s: Session) {
  const b = await home(s);
  if (b.terms)
    ok(await as(s, 'POST', '/v1/benefits/agree', { version: b.terms.version, adult: true }));
}

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  asha = await person();
  bela = await person();
  chen = await person();
  const t = (await registerTenant(h, 'Demo Studio')).session;
  app = (await as<Session>(t, 'POST', '/v1/network/link', { device: device() })).body;
  net = h.app.get(TenantDb).for(asha.tenant.tenantId);
}, 90_000);
afterAll(() => h?.close());

describe('before it is opened', () => {
  it('is closed for everybody, and only MADP sees the desk', async () => {
    const d = ok(await rb('GET'));
    expect(d.settings).toMatchObject({ enabled: false, redeem: false, chance: false });
    expect(d.startedAt).toBeNull();
    expect(d.categories.length).toBeGreaterThan(3);
    expect(d.rewards).toEqual([]);
    category = d.categories[0]!.categoryId;
    for (const s of [asha, app]) {
      const r = await as(s, 'GET', '/v1/benefits');
      expect(r.status).toBe(403);
      expect(reason(r)).toBe('benefits_off');
    }
    expect((await api(h, 'GET', '/v1/benefits')).status).toBe(401);
    for (const token of [undefined, asha.accessToken, 'x'.repeat(40)])
      expect((await api(h, 'GET', '/v1/panel-network/admin/benefits', { token })).status).toBe(401);
  });

  it('opens scratch cards and wheels only with a note about the law and a country', async () => {
    expect((await rb('PATCH', '/settings', { chance: true })).status).toBe(400);
    expect(
      (await rb('PATCH', '/settings', { chance: true, chanceNote: 'Demo lawyer' })).status,
    ).toBe(400);
  });

  it('opens, and points from before count up to the limit', async () => {
    await give(chen, 8000, new Date(Date.now() - 3 * DAY));
    const d = await settings({
      enabled: true,
      redeem: true,
      minAccountDays: 0,
      maxOrdersDay: 0,
      reviewSameAddress: 0,
      oldPoints: 5000,
    });
    expect(d.startedAt).not.toBeNull();
    const w = (await home(chen)).wallet;
    expect(w).toMatchObject({ available: 8000, usable: 5000, locked: 3000 });
    await give(chen, 250);
    expect((await home(chen)).wallet).toMatchObject({ available: 8250, usable: 5250 });
  });

  it('counts what streaks bring, by where it came from', async () => {
    const s = await person();
    ok(await as(s, 'POST', '/v1/streaks/checkin'));
    expect((await home(s)).wallet.usable).toBe(0); // opening the app pays nothing
    await h.app
      .get(StreaksService)
      .track(s.tenant.tenantId, s.user.userId, { kind: 'status', key: uuidv7() });
    await expect.poll(async () => (await home(s)).wallet.usable).toBeGreaterThan(0);
    const w = (await home(s)).wallet;
    expect(w.sources.reduce((n, x) => n + x.points, 0)).toBe(w.earned);
    expect(w.sources.map((x) => x.id)).not.toContain('games');
    await give(s, 40);
    expect((await home(s)).wallet.sources).toContainEqual({ id: 'games', points: 40 });
  });
});

describe('the catalogue', () => {
  it('is made in MADP: categories, brands and rewards, and refuses what makes no sense', async () => {
    const d = ok(await rb('POST', '/categories', { name: 'Pets', emoji: '🐶' }));
    const pets = d.categories.find((c) => c.name === 'Pets')!;
    ok(await rb('PUT', `/categories/${pets.categoryId}`, { name: 'Pets & animals', on: false }));
    ok(await rb('DELETE', `/categories/${pets.categoryId}`));
    ok(await rb('POST', '/brands', { name: 'Demo Mart' }));
    expect((await rb('POST', '/brands', { name: 'demo mart' })).status).toBe(400);
    const bad = (over: object) =>
      rb('POST', '/rewards', {
        categoryId: category,
        title: 'Bad',
        points: 1,
        delivery: 'link',
        ...over,
      });
    expect((await bad({})).status).toBe(400);
    expect((await bad({ url: 'http://shop.example.invalid' })).status).toBe(400);
    expect((await bad({ url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await bad({ delivery: 'shared' })).status).toBe(400);
    expect((await bad({ delivery: 'manual' })).status).toBe(400);
    expect((await bad({ delivery: 'codes', points: -5 })).status).toBe(400);
  });

  it('shows a logo only when we may', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = (bytes: Buffer) =>
      fetch(`${h.url}/v1/panel-network/admin/benefits/pictures`, {
        method: 'POST',
        headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/octet-stream' },
        body: new Uint8Array(bytes),
      });
    expect((await up(Buffer.from('<svg onload="x()"/>'))).status).toBe(422);
    const r = await up(png);
    expect(r.status).toBe(200);
    const { pictureId } = (await r.json()) as { pictureId: string };
    const shown = await fetch(`${h.url}/v1/benefits/pictures/${pictureId}`);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await shown.arrayBuffer()).equals(png)).toBe(true);
    const d = ok(await rb('POST', '/brands', { name: 'Logo Shop', logoId: pictureId }));
    const brandId = d.brands.find((b) => b.name === 'Logo Shop')!.brandId;
    const id = await reward({ brandId });
    const brand = async () => (await home(asha)).rewards.find((x) => x.rewardId === id)!.brand;
    expect(await brand()).toMatchObject({ name: 'Logo Shop', logoId: null });
    ok(
      await rb('PUT', `/brands/${brandId}`, {
        name: 'Logo Shop',
        logoId: pictureId,
        logoAllowed: true,
      }),
    );
    expect((await brand())!.logoId).toBe(pictureId);
    // The brand is switched off: its rewards are gone from the shop.
    ok(await rb('PUT', `/brands/${brandId}`, { name: 'Logo Shop', on: false }));
    expect((await home(asha)).rewards.some((x) => x.rewardId === id)).toBe(false);
  });

  it('shows people what is open now in their country only', async () => {
    const titles = {
      here: await reward({ countries: ['IN'] }),
      there: await reward({ countries: ['US'] }),
      later: await reward({ from: new Date(Date.now() + DAY).toISOString() }),
      over: await reward({
        from: new Date(Date.now() - 2 * DAY).toISOString(),
        to: new Date(Date.now() - DAY).toISOString(),
      }),
      off: await reward({ on: false }),
      prize: await reward({ prizeOnly: true }),
      gone: await reward({ stock: 0 }),
    };
    const mine = (await home(asha)).rewards;
    const seen = Object.entries(titles)
      .filter(([, id]) => mine.some((r) => r.rewardId === id))
      .map(([k]) => k);
    expect(seen).toEqual(['here', 'gone']);
    expect(mine.find((r) => r.rewardId === titles.gone)).toMatchObject({
      out: true,
      blocked: { why: 'stock' },
    });
    const s = await ready(1000);
    for (const id of [titles.there, titles.later, titles.over, titles.off, titles.prize, 'x'])
      expect((await take(s, id)).status).toBe(404);
    expect(reason(await take(s, titles.gone))).toBe('stock');
    const abroad = await person({ place: { country: 'US', city: 'Austin' } });
    expect((await home(abroad)).rewards.some((r) => r.rewardId === titles.there)).toBe(true);
  });

  it('says how far the next reward is', async () => {
    const s = await person({}, 40);
    const next = (await home(s)).next!;
    expect(next.missing).toBe(next.points - 40);
  });
});

describe('taking a reward', () => {
  it('asks for the terms, then gives one code for one price', async () => {
    const id = await reward({ delivery: 'codes', worth: { amount: 100, currency: 'INR' } });
    expect(
      await codes(id, [
        { code: 'DEMO-0001-AAAA', pin: '1234' },
        'DEMO-0002-BBBB',
        'DEMO-0002-BBBB',
      ]),
    ).toEqual({
      added: 2,
      twice: 1,
      old: 0,
    });
    const s = await person({}, 350);
    expect(reason(await take(s, id))).toBe('terms');
    expect((await as(s, 'POST', '/v1/benefits/agree', { version: 'x', adult: true })).status).toBe(
      409,
    );
    expect((await as(s, 'POST', '/v1/benefits/agree', { version: 'x', adult: false })).status).toBe(
      400,
    );
    await agree(s);
    expect((await home(s)).terms).toBeNull();
    expect(reason(await take(s, id, 90))).toBe('price');
    const c = uuidv7();
    const r = ok(await take(s, id, 100, c));
    expect(r.usable).toBe(250);
    expect(r.order).toMatchObject({ state: 'ready', points: 100, source: 'points' });
    expect(r.order.ref).toMatch(/^RB-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(JSON.stringify(r)).not.toContain('DEMO-000');
    // The same tap again: the same order, nothing taken.
    expect(ok(await take(s, id, 100, c)).order.orderId).toBe(r.order.orderId);
    expect((await home(s)).wallet).toMatchObject({ usable: 250, redeemed: 100 });
    expect(ok(await secret(s, r.order.orderId))).toMatchObject({
      code: 'DEMO-0001-AAAA',
      pin: '1234',
    });
    expect((await secret(asha, r.order.orderId)).status).toBe(404);
    expect((await news(s)).map((n) => n.kind)).toContain('benefit_order');
    // The last one goes, then it is out of stock by itself.
    ok(await take(s, id));
    expect(reason(await take(s, id))).toBe('stock');
    expect((await home(s)).wallet.usable).toBe(150);
    const row = ok(await rb('GET')).rewards.find((x) => x.rewardId === id)!;
    expect(row).toMatchObject({ state: 'out', stockNow: { left: 0, given: 2 } });
    expect(row.codeEnd).toBeNull();
  });

  it('never keeps a code readable, and refuses one that was put up before', async () => {
    const a = await reward({ delivery: 'codes' });
    const b = await reward({ delivery: 'codes' });
    await codes(a, ['DEMO-SECRET-7788']);
    expect(
      await codes(b, ['DEMO-SECRET-7788', { code: 'DEMO-OLD-1', expiresOn: day(-1) }]),
    ).toEqual({
      added: 0,
      twice: 1,
      old: 1,
    });
    expect(JSON.stringify(await net.rb_codes.find({}).toArray())).not.toContain('SECRET');
    const list = ok(await rb<{ items: BenefitCodeRow[] }>('GET', `/rewards/${a}/codes`));
    expect(list.items[0]).toMatchObject({ end: '…7788', state: 'available' });
    expect(
      ok(await rb<{ removed: number }>('DELETE', `/rewards/${a}/codes?batch=demo%20batch`)).removed,
    ).toBe(1);
    expect(ok(await rb('GET')).rewards.find((x) => x.rewardId === a)!.stockNow.left).toBe(0);
  });

  it('gives the code that runs out first', async () => {
    const id = await reward({ delivery: 'codes' });
    await codes(id, ['DEMO-LATE-1', { code: 'DEMO-SOON-1', expiresOn: day(5) }]);
    const s = await ready(200);
    const { order } = ok(await take(s, id));
    expect(order.until).toBe(`${day(5)}T23:59:59.999Z`);
    expect(ok(await secret(s, order.orderId)).code).toBe('DEMO-SOON-1');
  });

  it('never pays twice or gives too much, however many ask at once', async () => {
    const id = await reward({ delivery: 'codes' });
    await codes(
      id,
      Array.from({ length: 5 }, (_, i) => `DEMO-RACE-${i}`),
    );
    // One person, points for two, eight taps with ids of their own.
    const s = await ready(250);
    await Promise.all(Array.from({ length: 8 }, () => take(s, id)));
    const mine = await net.rb_orders.find({ userId: s.user.userId, state: 'ready' }).toArray();
    const w = (await home(s)).wallet;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThanOrEqual(2);
    expect(w.usable).toBe(250 - mine.length * 100);
    // The same tap sent eight times.
    const one = await ready(100);
    const c = uuidv7();
    await Promise.all(Array.from({ length: 8 }, () => take(one, id, 100, c)));
    expect(await net.rb_orders.countDocuments({ userId: one.user.userId })).toBe(1);
    expect((await home(one)).wallet.usable).toBe(0);
    // Six people for what is left.
    const crowd = await Promise.all(Array.from({ length: 6 }, () => ready(100)));
    await Promise.all(crowd.map((p) => take(p, id)));
    const given = await net.rb_orders.find({ rewardId: id, state: 'ready' }).toArray();
    expect(given.length).toBe(5);
    const used = await net.rb_codes.distinct('orderId', { rewardId: id, state: 'given' });
    expect(new Set(used).size).toBe(5);
    // Everybody who got nothing has all their points.
    for (const p of crowd) {
      const got = given.some((d) => d.userId === p.user.userId);
      expect((await home(p)).wallet.usable).toBe(got ? 0 : 100);
    }
  }, 60_000);

  it('never gives more of a counted reward than there are', async () => {
    const id = await reward({ stock: 3 });
    const crowd = await Promise.all(Array.from({ length: 7 }, () => ready(100)));
    const r = await Promise.all(crowd.map((p) => take(p, id)));
    expect(r.filter((x) => x.status === 200 && x.body.order.state === 'ready').length).toBe(3);
    expect((await net.rb_rewards.findOne({ _id: id }))!).toMatchObject({ given: 3, holds: [] });
  }, 60_000);

  it('keeps to the limits: points, per person, per day, a month, a streak and new accounts', async () => {
    const id = await reward({ perPerson: 1 });
    const s = await ready(1000);
    ok(await take(s, id));
    expect(reason(await take(s, id))).toBe('limit');
    expect(reason(await take(await ready(99), id))).toBe('points');
    expect(reason(await take(s, await reward({ minStreak: 30 })))).toBe('streak');
    const any = await reward();
    await settings({ maxOrdersDay: 2 });
    ok(await take(s, any));
    expect(reason(await take(s, any))).toBe('limit');
    await settings({ maxOrdersDay: 0, maxPointsDay: 250 });
    expect(reason(await take(s, any))).toBe('limit');
    await settings({ maxPointsDay: 0, maxPointsMonth: 250 });
    expect(reason(await take(s, any))).toBe('limit');
    await settings({ maxPointsMonth: 0, minBalance: 5000 });
    expect(reason(await take(s, any))).toBe('balance');
    await settings({ minBalance: 0, minAccountDays: 7 });
    expect(reason(await take(s, any))).toBe('account');
    await settings({ minAccountDays: 0, redeem: false });
    expect(reason(await take(s, any))).toBe('off');
    await settings({ redeem: true });
    ok(await take(s, any));
  });

  it('gives free offers of a partner, counts the click and the result once', async () => {
    const id = await reward({
      delivery: 'link',
      points: 0,
      affiliate: true,
      url: 'https://shop.example.invalid/?ref={click}',
    });
    const s = await ready(0);
    const { order } = ok(await take(s, id, 0));
    expect(order.source).toBe('free');
    const { url } = ok(await secret(s, order.orderId));
    const click = url!.split('=')[1]!;
    expect(click).toMatch(/^[a-f0-9]{24}$/);
    expect(url).not.toContain(s.user.userId);
    const { path } = ok(await rb<{ path: string }>('GET', '/partner'));
    const call = path.replace('/api', '').replace('{click}', click);
    expect((await api(h, 'GET', call.replace(/partner\/\w+/, 'partner/wrong'))).status).toBe(404);
    expect((await api(h, 'GET', call)).status).toBe(204);
    expect(
      ok(await rb<{ counted: number }>('POST', '/conversions', { clicks: [click] })).counted,
    ).toBe(0);
    const st = ok(await rb<BenefitStats>('GET', '/stats'));
    expect(st.offers.find((o) => o.rewardId === id)).toMatchObject({
      clicks: 1,
      people: 1,
      conversions: 1,
    });
  });

  it('waits for a yes when the team delivers it, and gives points back on a no', async () => {
    const id = await reward({ delivery: 'manual', stock: 5 });
    const s = await ready(200);
    const a = ok(await take(s, id)).order;
    const b = ok(await take(s, id)).order;
    expect(a.state).toBe('waiting');
    expect((await secret(s, a.orderId)).status).toBe(404);
    expect((await home(s)).wallet).toMatchObject({ usable: 0, pending: 200 });
    const list = ok(await rb<BenefitAdminOrders>('GET', '/orders?state=waiting'));
    const row = list.items.find((x) => x.orderId === a.orderId)!;
    expect(row.checks).toEqual(['manual']);
    expect(row.accounts).toEqual([{ panel: 't2o', externalUserId: `demo-t2o-p${people}` }]);
    const decide = (o: string, body: object) =>
      rb<{ state: string }>('POST', `/orders/${o}/decide`, body);
    expect((await decide(a.orderId, { decision: 'deliver' })).status).toBe(400);
    expect((await decide(b.orderId, { decision: 'refuse' })).status).toBe(400);
    const both = await Promise.all([
      decide(a.orderId, { decision: 'deliver', code: 'DEMO-HAND-1' }),
      decide(a.orderId, { decision: 'refuse', note: 'Not possible' }),
    ]);
    expect(both.filter((r) => r.status === 200)).toHaveLength(1);
    const yes = both[0]!.status === 200;
    if (yes) expect(ok(await secret(s, a.orderId)).code).toBe('DEMO-HAND-1');
    ok(await decide(b.orderId, { decision: 'refuse', note: 'Not possible' }));
    expect((await decide(b.orderId, { decision: 'refuse', note: 'Not possible' })).status).toBe(
      409,
    );
    expect((await home(s)).wallet.usable).toBe(yes ? 100 : 200);
    const failed = ok(await as<BenefitOrders>(s, 'GET', '/v1/benefits/mine?view=failed')).items;
    expect(failed.find((o) => o.orderId === b.orderId)!.note).toBe('Not possible');
    expect((await net.rb_rewards.findOne({ _id: id }))!.given).toBe(yes ? 1 : 0);
  });

  it('looks twice at dear rewards and at many people from one address', async () => {
    const id = await reward({ points: 500 });
    await settings({ reviewFrom: 500 });
    const s = await ready(500);
    const o = ok(await take(s, id, 500)).order;
    expect(o.state).toBe('waiting');
    expect(ok(await rb<BenefitAdminOrders>('GET', `/orders?q=${o.ref}`)).items[0]!.checks).toEqual([
      'cost',
    ]);
    await settings({ reviewFrom: 0, reviewSameAddress: 2 });
    const next = ok(await take(await ready(500), id, 500)).order;
    expect(next.state).toBe('waiting');
    await settings({ reviewSameAddress: 0 });
  });

  it('says used, reminds before the last day and runs out after it', async () => {
    const id = await reward({ validDays: 5 });
    const s = await ready(100);
    const { orderId, until } = ok(await take(s, id)).order;
    const used = (v: boolean) =>
      as<{ state: string }>(s, 'PUT', `/v1/benefits/mine/${orderId}/used`, { used: v });
    expect(ok(await used(true)).state).toBe('used');
    expect(ok(await used(false)).state).toBe('ready');
    await svc().tick();
    await expect.poll(async () => (await news(s))[0]?.preview ?? '').toMatch(/runs out in 5 days/);
    await svc().tick(new Date(Date.parse(until!) + 1000));
    const gone = ok(await as<BenefitOrders>(s, 'GET', '/v1/benefits/mine?view=expired')).items;
    expect(gone.map((o) => o.orderId)).toEqual([orderId]);
    expect((await secret(s, orderId)).status).toBe(404);
  });
});

describe('after a break in the middle', () => {
  it('finishes an order that was only written down, and pays once', async () => {
    const id = await reward({ delivery: 'codes' });
    await codes(id, ['DEMO-BREAK-1', 'DEMO-BREAK-2']);
    const s = await ready(300);
    const { order } = ok(await take(s, id));
    // As if the server had stopped before the last step.
    await net.rb_orders.updateOne(
      { _id: order.orderId },
      { $set: { state: 'pending', at: new Date(Date.now() - 5 * 60_000) } },
    );
    await svc().tick();
    await svc().tick();
    expect((await net.rb_orders.findOne({ _id: order.orderId }))!.state).toBe('ready');
    expect((await home(s)).wallet.usable).toBe(200);
    expect(ok(await secret(s, order.orderId)).code).toBe('DEMO-BREAK-1');
    expect(await net.rb_codes.countDocuments({ rewardId: id, state: 'free' })).toBe(1);
  });

  it('gives points back that were still due', async () => {
    const id = await reward({ delivery: 'manual', stock: 1 });
    const s = await ready(100);
    const { order } = ok(await take(s, id));
    await net.rb_orders.updateOne(
      { _id: order.orderId },
      { $set: { state: 'failed', back: 'due', at: new Date(Date.now() - 5 * 60_000) } },
    );
    await Promise.all([svc().tick(), svc().tick()]);
    await svc().tick();
    expect((await home(s)).wallet.usable).toBe(100);
    expect((await net.rb_rewards.findOne({ _id: id }))!.given).toBe(0);
  });
});

describe('scratch cards and wheels', () => {
  const part = (
    id: string,
    weight: number,
    rewardId: string | null = null,
    most: number | null = null,
  ) => ({
    id,
    label: `Part ${id}`,
    weight,
    rewardId,
    most,
  });
  beforeAll(async () => {
    await settings({
      chance: true,
      chanceNote: 'Demo lawyer, 30 Dec 2026',
      chanceCountries: ['IN'],
    });
  });

  it('open at a points mark without taking any, once per mark', async () => {
    const prize = await reward({ prizeOnly: true });
    const id = await game({ parts: [part('winn', 1, prize), part('none', 0)] });
    const s = await ready(900);
    const g = (await home(s)).games.find((x) => x.gameId === id)!;
    expect(g).toMatchObject({
      turns: 0,
      progress: { done: 900, goal: 1000 },
      blocked: { why: 'points' },
    });
    expect(g.parts).toHaveLength(1);
    expect(g.parts[0]!.percent).toBe(100);
    expect(reason(await play(s, id))).toBe('place');
    expect(reason(await play(s, id, uuidv7(), { notClosedPlace: true }))).toBe('points');
    await give(s, 1200);
    expect((await home(s)).games.find((x) => x.gameId === id)!.turns).toBe(2);
    const c = uuidv7();
    const first = ok(await play(s, id, c));
    expect(first).toMatchObject({ sealed: false, partId: 'winn', won: true });
    expect(ok(await play(s, id, c)).playId).toBe(first.playId);
    expect((await home(s)).wallet.usable).toBe(2100);
    expect(ok(await secret(s, first.orderId!)).code).toBe('DEMO-SHARED-10');
    // Many taps at once: only the one turn that is left.
    await Promise.all(Array.from({ length: 6 }, () => play(s, id)));
    expect(
      await net.rb_plays.countDocuments({ userId: s.user.userId, gameId: id, state: 'open' }),
    ).toBe(2);
    expect(reason(await play(s, id))).toBe('points');
    await off(id);
    expect((await play(s, id)).status).toBe(404);
  });

  it('hide the result of a scratch card until it is scratched, once', async () => {
    const prize = await reward({ prizeOnly: true, title: 'Demo prize' });
    const id = await game({ kind: 'scratch', parts: [part('winn', 5, prize), part('none', 0)] });
    const s = await ready(1000);
    const p = ok(await play(s, id, uuidv7(), { notClosedPlace: true }));
    expect(p).toMatchObject({ sealed: true, partId: null, won: null, label: null, orderId: null });
    const b = await home(s);
    expect(b.cards.map((c) => c.playId)).toEqual([p.playId]);
    expect((await as(asha, 'POST', `/v1/benefits/plays/${p.playId}/scratch`)).status).toBe(404);
    const both = await Promise.all(
      [1, 2].map(() => as<BenefitPlay>(s, 'POST', `/v1/benefits/plays/${p.playId}/scratch`)),
    );
    for (const r of both)
      expect(r.body).toMatchObject({ sealed: false, won: true, partId: 'winn' });
    expect((await home(s)).cards).toEqual([]);
    expect((await news(s)).filter((n) => /You got/.test(n.preview ?? ''))).toHaveLength(1);
    await off(id);
  });

  it('keep an unscratched prize out of My Rewards', async () => {
    const prize = await reward({ prizeOnly: true });
    const id = await game({ kind: 'scratch', parts: [part('winn', 5, prize), part('none', 0)] });
    const s = await ready(1000);
    const p = ok(await play(s, id, uuidv7(), { notClosedPlace: true }));
    expect(ok(await as<BenefitOrders>(s, 'GET', '/v1/benefits/mine')).items).toEqual([]);
    expect((await home(s)).mine.ready).toBe(0);
    ok(await as(s, 'POST', `/v1/benefits/plays/${p.playId}/scratch`));
    expect(ok(await as<BenefitOrders>(s, 'GET', '/v1/benefits/mine')).items).toHaveLength(1);
    await off(id);
  });

  it('never give a prize more often than MADP allows, and then leave it out of the chances', async () => {
    const prize = await reward({ prizeOnly: true });
    const other = await reward({ prizeOnly: true, delivery: 'codes' });
    await codes(other, ['DEMO-WHEEL-1', 'DEMO-WHEEL-2']);
    const id = await game({
      parts: [part('rare', 1000, prize, 2), part('code', 1000, other), part('none', 1)],
    });
    const crowd = await Promise.all(Array.from({ length: 8 }, () => ready(1000)));
    const r = await Promise.all(crowd.map((s) => play(s, id, uuidv7(), { notClosedPlace: true })));
    for (const x of r)
      expect(x.status === 200 || reason(x) === 'stock', JSON.stringify(x.body)).toBe(true);
    const plays = await net.rb_plays.find({ gameId: id, state: 'open' }).toArray();
    expect(plays.filter((p) => p.partId === 'rare').length).toBeLessThanOrEqual(2);
    expect(plays.filter((p) => p.partId === 'code').length).toBeLessThanOrEqual(2);
    const g = ok(await rb('GET')).games.find((x) => x.gameId === id)!;
    for (const p of g.parts) expect(p.won).toBe(plays.filter((x) => x.partId === p.id).length);
    for (const p of plays) expect(p.draw!.roll).toBeLessThan(p.draw!.of);
    await off(id);
  }, 60_000);

  it('take points for a turn when MADP chose that, inside the limit of the day', async () => {
    const prize = await reward({ prizeOnly: true });
    const id = await game({
      turn: 'points',
      points: 200,
      perDay: 2,
      parts: [part('winn', 1, prize), part('none', 1)],
    });
    const s = await ready(700);
    expect((await home(s)).games.find((g) => g.gameId === id)!.turns).toBe(2);
    ok(await play(s, id, uuidv7(), { notClosedPlace: true }));
    ok(await play(s, id));
    expect(reason(await play(s, id))).toBe('limit');
    expect((await home(s)).wallet.usable).toBe(300);
    await off(id);
  });

  it('stay closed in other countries, in closed places and when the switch is off', async () => {
    const prize = await reward({ prizeOnly: true });
    const id = await game({ parts: [part('winn', 1, prize), part('none', 1)] });
    const us = await ready(5000, { place: { country: 'US', city: 'Austin' } });
    expect((await home(us)).games).toEqual([]);
    expect((await play(us, id)).status).toBe(404);
    const tn = await ready(5000, {
      place: { country: 'IN', city: 'Chennai' },
    });
    expect((await home(tn)).games[0]!.blocked!.why).toBe('place');
    expect(reason(await play(tn, id, uuidv7(), { notClosedPlace: true }))).toBe('place');
    await settings({ chance: false });
    const s = await ready(5000);
    expect((await home(s)).games).toEqual([]);
    expect((await play(s, id)).status).toBe(404);
    await settings({ chance: true });
    await off(id);
  });

  it('finish a turn that was cut off, with the prize it had', async () => {
    const prize = await reward({ prizeOnly: true, stock: 10 });
    const id = await game({ parts: [part('winn', 1, prize), part('none', 0)] });
    const s = await ready(1000);
    const p = ok(await play(s, id, uuidv7(), { notClosedPlace: true }));
    await net.rb_plays.updateOne(
      { _id: p.playId },
      { $set: { state: 'drawing', at: new Date(Date.now() - 5 * 60_000) } },
    );
    await svc().tick();
    expect((await net.rb_plays.findOne({ _id: p.playId }))!).toMatchObject({
      state: 'open',
      orderId: p.orderId,
    });
    expect((await net.rb_rewards.findOne({ _id: prize }))!.given).toBe(1);
    await off(id);
  });
});

describe('people', () => {
  it('teens never see it, whoever they are', async () => {
    const kid = await person({
      audience: 'teen',
      teenAccess: true,
      guardianConsentAt: new Date(Date.now() - 20 * DAY).toISOString(),
    });
    for (const [m, p] of [
      ['GET', '/v1/benefits'],
      ['GET', '/v1/benefits/mine'],
      ['GET', '/v1/benefits/plays'],
    ] as const)
      expect((await as(kid, m, p)).status, p).toBeGreaterThanOrEqual(403);
  });

  it('is the same in the full app, for somebody who is no panel member', async () => {
    const id = await reward();
    await agree(app);
    await give(app, 150);
    const { order } = ok(await take(app, id));
    expect(ok(await secret(app, order.orderId)).code).toBe('DEMO-SHARED-10');
    const list = ok(await rb<BenefitAdminOrders>('GET', '/orders?who=others'));
    expect(list.items.map((o) => o.orderId)).toEqual([order.orderId]);
  });

  it('hear about a new reward only when MADP says so, and only once', async () => {
    const id = await reward({ title: 'Fresh demo voucher' });
    const told = async (s: Session) =>
      (await news(s)).filter((n) => (n.preview ?? '').includes('Fresh demo voucher')).length;
    await svc().tellNew();
    expect(await told(bela)).toBe(0);
    ok(await rb('POST', `/rewards/${id}/tell`));
    expect((await rb('POST', `/rewards/${id}/tell`)).status).toBe(409);
    await Promise.all([svc().tellNew(), svc().tellNew()]);
    await expect.poll(() => told(bela)).toBe(1);
  });

  it('can be erased: vouchers and turns go, the codes stay used up', async () => {
    const id = await reward({ delivery: 'codes' });
    await codes(id, ['DEMO-ERASE-1']);
    const s = await ready(100);
    ok(await take(s, id));
    await svc().forget(net, s.user.userId);
    expect(await net.rb_orders.countDocuments({ userId: s.user.userId })).toBe(0);
    expect((await net.rb_codes.findOne({ rewardId: id }))!.state).toBe('removed');
  });
});

describe('numbers for MADP', () => {
  it('count orders, points and turns, with filters', async () => {
    const all = ok(await rb<BenefitStats>('GET', '/stats'));
    expect(all.orders.ready).toBeGreaterThan(5);
    expect(all.points.used).toBeGreaterThan(all.points.back);
    expect(all.points.back).toBeGreaterThan(0);
    expect(all.days).toHaveLength(30);
    expect(all.days.at(-1)!.orders).toBeGreaterThan(5);
    expect(all.games.length).toBeGreaterThan(2);
    const us = ok(await rb<BenefitStats>('GET', '/stats?country=US'));
    expect(Object.values(us.orders).reduce((a, b) => a + b, 0)).toBe(0);
    expect((await rb('GET', `/stats?from=2020-01-01&to=${day(0)}`)).status).toBe(400);
  });

  it('hold the points people have against the rewards there are', async () => {
    const l = ok(await rb<BenefitLiability>('GET', '/liability?fresh=1'));
    let usable = 0;
    for (const p of await net.reward_profiles.find({}).toArray()) {
      const s = await svc()['points'].usable(
        { tenantId: p.tenantId, userId: p.userId },
        (await svc().state()).startedAt!,
        5000,
      );
      usable += s.usable;
    }
    expect(l.usable).toBe(usable);
    expect(l.held).toBeGreaterThan(l.usable);
    expect(l.money.map((m) => m.currency)).toContain('INR');
    expect(l.low.some((x) => x.left === 0)).toBe(true);
  });

  it('write down who changed what', async () => {
    const rows = await net.audit_logs
      .find({ action: { $regex: '^benefits\\.' } } as never)
      .toArray();
    const actions = new Set(rows.map((r) => (r as { action: string }).action));
    for (const a of [
      'benefits.settings_updated',
      'benefits.reward_saved',
      'benefits.codes_added',
      'benefits.order_refuse',
    ])
      expect(actions).toContain(a);
    expect(JSON.stringify(rows)).not.toContain('DEMO-SHARED');
  });
});

describe('offers from MADP', () => {
  const part = (over: object = {}) => ({
    id: uuidv7().slice(-8),
    label: 'Part',
    weight: 1,
    ...over,
  });
  const YES = { notClosedPlace: true };
  beforeAll(async () => {
    await settings({ chance: true, chanceNote: 'Demo lawyer', chanceCountries: ['IN'] });
  });

  it('one person takes an offer once, and pays its price and no more', async () => {
    const id = await reward({
      perPerson: undefined,
      points: 200,
      offer: 'gift_card',
      worth: { amount: 500, currency: 'INR' },
    });
    const s = await ready(500);
    const got = await Promise.all([1, 2, 3].map(() => take(s, id, 200)));
    expect(got.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await home(s)).wallet.usable).toBe(300);
    expect((await take(s, id, 200)).status).toBeGreaterThanOrEqual(400);
    const row = await net.reward_ledger.findOne({ userId: s.user.userId, type: 'redeemed' });
    expect(row!.balance).toEqual({ before: 500, after: 300 });
    const b = await home(s);
    expect(b.mine).toMatchObject({ ready: 1, giftCards: 1, vouchers: 0 });
    expect(b.rewards.find((r) => r.rewardId === id)!.blocked?.why).toBe('limit');
  });

  it('is only for whom MADP chose, and takes only neutral codes of groups', async () => {
    const pro = await ready(1000, { groups: ['g1'] });
    const other = await ready(1000, { groups: ['g2'] });
    const id = await reward({ audience: { groups: ['g1'], others: false, people: [] } });
    const has = async (s: Session, r: string) =>
      (await home(s)).rewards.some((x) => x.rewardId === r);
    expect([await has(pro, id), await has(other, id)]).toEqual([true, false]);
    expect((await take(other, id)).status).toBeGreaterThanOrEqual(400);
    const ext = `demo-t2o-p${people}`;
    const one = await reward({
      audience: { groups: [], others: false, people: [{ panel: 't2o', externalUserId: ext }] },
    });
    expect([await has(pro, one), await has(other, one)]).toEqual([false, true]);
    for (const g of ['patient', 'caregiver'])
      expect(
        (
          await rb('POST', '/rewards', {
            categoryId: category,
            title: 'Bad',
            points: 1,
            delivery: 'shared',
            code: 'DEMO-X-1',
            audience: { groups: [g], others: false, people: [] },
          })
        ).status,
      ).toBe(400);
  });

  it('is a draft, comes soon, and shows what kind it is', async () => {
    const d = await reward({ on: false });
    const at = (n: string) => async () =>
      ok(await rb('GET')).rewards.find((r) => r.rewardId === n)!;
    expect(await at(d)()).toMatchObject({ state: 'draft', publishedAt: null });
    const id = await reward({
      teaser: true,
      offer: 'percent',
      percent: 30,
      maxOff: 200,
      from: new Date(Date.now() + 3 * DAY).toISOString(),
    });
    const s = await ready(1000);
    const seen = (await home(s)).rewards.find((r) => r.rewardId === id)!;
    expect(seen).toMatchObject({ offer: 'percent', percent: 30, blocked: { why: 'soon' } });
    expect(seen.opensAt).not.toBeNull();
    expect((await take(s, id)).status).toBeGreaterThanOrEqual(400);
  });

  it('counts issued, viewed, copied and used at the shop on their own', async () => {
    const id = await reward();
    const s = await ready(1000);
    const o = ok(await take(s, id)).order;
    expect(o.events).toMatchObject({
      viewedAt: null,
      copiedAt: null,
      usedAt: null,
      confirmedAt: null,
    });
    expect(o.events.issuedAt).not.toBeNull();
    ok(await secret(s, o.orderId));
    ok(await as(s, 'POST', `/v1/benefits/mine/${o.orderId}/copied`));
    const step = async () => ok(await rb('GET')).rewards.find((r) => r.rewardId === id)!.stockNow;
    expect(await step()).toMatchObject({ issued: 1, viewed: 1, used: 0, confirmed: 0 });
    expect(
      ok(await rb<{ counted: number }>('POST', '/confirm', { refs: [o.ref, o.ref] })).counted,
    ).toBe(1);
    expect(ok(await rb<{ counted: number }>('POST', '/confirm', { refs: [o.ref] })).counted).toBe(
      0,
    );
    expect(await step()).toMatchObject({ issued: 1, viewed: 1, used: 1, confirmed: 1 });
    // The shop said so: the member can't take it back.
    await as(s, 'PUT', `/v1/benefits/mine/${o.orderId}/used`, { used: false });
    expect(await step()).toMatchObject({ used: 1, confirmed: 1 });
  });

  it('takes one question at a time, and the answer comes back', async () => {
    const s = await ready(1000);
    const o = ok(await take(s, await reward())).order;
    const ask = () =>
      as(s, 'POST', `/v1/benefits/mine/${o.orderId}/help`, { text: 'The code did not work' });
    ok(await ask());
    expect((await ask()).status).toBe(409);
    expect(
      (await as(chen, 'POST', `/v1/benefits/mine/${o.orderId}/help`, { text: 'Not mine at all' }))
        .status,
    ).toBe(404);
    expect(ok(await rb('GET')).helpOpen).toBe(1);
    const q = ok(await rb<BenefitAdminOrders>('GET', '/orders?help=open'));
    expect(q.items.map((x) => x.orderId)).toEqual([o.orderId]);
    ok(await rb('POST', `/orders/${o.orderId}/help`, { answer: 'We sent a new one' }));
    const mine = ok(await as<BenefitOrders>(s, 'GET', '/v1/benefits/mine'));
    expect(mine.items[0]!.help).toMatchObject({ answer: 'We sent a new one' });
    expect(ok(await rb('GET')).helpOpen).toBe(0);
  });

  it('a campaign takes its offers with it; what was given stays', async () => {
    const save = (on: boolean) => ({ title: 'Demo new year', on });
    const d = ok(await rb('POST', '/campaigns', save(true)));
    const c = d.campaigns.find((x) => x.title === 'Demo new year')!;
    const id = await reward({ campaignId: c.campaignId });
    const s = await ready(1000);
    expect((await home(s)).campaigns.map((x) => x.campaignId)).toEqual([c.campaignId]);
    const o = ok(await take(s, id)).order;
    ok(await rb('PUT', `/campaigns/${c.campaignId}`, save(false)));
    const b = await home(s);
    expect(b.campaigns).toEqual([]);
    expect(b.rewards.some((r) => r.rewardId === id)).toBe(false);
    expect(ok(await secret(s, o.orderId)).code).toBe('DEMO-SHARED-10');
    expect((await rb('DELETE', `/campaigns/${c.campaignId}`)).status).toBe(400);
  });

  it('wins points: once in the wallet, never as XP', async () => {
    const id = await game({
      turn: 'free',
      every: 'day',
      parts: [part({ points: 250 }), part({ weight: 0 })],
    });
    const s = await ready(0);
    const xp = async () => (await net.reward_profiles.findOne({ userId: s.user.userId }))?.xp ?? 0;
    const before = await xp();
    const clientId = uuidv7();
    const [a, b] = await Promise.all([play(s, id, clientId, YES), play(s, id, clientId, YES)]);
    const r = [a, b].find((x) => x.status === 200)!.body;
    expect(r).toMatchObject({ won: true, points: 250 });
    expect((await home(s)).wallet).toMatchObject({ available: 250 + before, usable: 250 + before });
    expect(await xp()).toBe(before);
    // One free turn a day.
    expect((await play(s, id, uuidv7(), YES)).status).toBeGreaterThanOrEqual(400);
    const g = (await home(s)).games.find((x) => x.gameId === id)!;
    expect(g).toMatchObject({ turns: 0, blocked: { why: 'limit' } });
    expect(g.nextAt).not.toBeNull();
    await off(id);
  });

  it('keeps points won on a scratch card secret until it is scratched', async () => {
    const id = await game({
      kind: 'scratch',
      turn: 'free',
      every: 'week',
      parts: [part({ points: 90 }), part({ weight: 0 })],
    });
    const s = await ready(0);
    const p = ok(await play(s, id, uuidv7(), YES));
    expect(p).toMatchObject({ won: null, points: 0 });
    expect((await home(s)).wallet.available).toBe(0);
    ok(await as(s, 'POST', `/v1/benefits/plays/${p.playId}/scratch`));
    ok(await as(s, 'POST', `/v1/benefits/plays/${p.playId}/scratch`));
    expect((await home(s)).wallet.available).toBe(90);
    await off(id);
  });

  it('points won do not open more turns of a points-mark wheel', async () => {
    const id = await game({
      turn: 'milestone',
      points: 1000,
      parts: [part({ points: 1000 }), part({ weight: 0 })],
    });
    const s = await ready(1000);
    ok(await play(s, id, uuidv7(), YES));
    expect((await home(s)).wallet.usable).toBe(2000);
    expect((await home(s)).games.find((g) => g.gameId === id)!.turns).toBe(0);
    await off(id);
  });

  it('opens a turn for being active, and extra turns of a campaign once', async () => {
    const id = await game({
      turn: 'activity',
      needs: 1,
      bonus: 1,
      parts: [part({ points: 5 }), part({ weight: 0 })],
    });
    const s = await ready(0);
    const g = async () => (await home(s)).games.find((x) => x.gameId === id)!;
    expect(await g()).toMatchObject({ turns: 1, progress: { done: 0, goal: 1 } });
    ok(await play(s, id, uuidv7(), YES));
    expect(await g()).toMatchObject({ turns: 0, blocked: { why: 'activity' } });
    // What a finished daily activity writes down.
    await net.activity_days.updateOne(
      { userId: s.user.userId, day: day(0) },
      { $set: { 'counts.words': 99, 'counts.games': 99 }, $setOnInsert: { xp: 0 } } as never,
      { upsert: true },
    );
    await expect.poll(async () => (await g()).turns).toBe(1);
    ok(await play(s, id, uuidv7(), YES));
    expect((await g()).turns).toBe(0);
    await off(id);
  });

  it('tells the people it is for when it opens, once', async () => {
    const yes = await ready(0, { groups: ['g7'] });
    const no = await ready(0, { groups: ['g2'] });
    await reward({
      audience: { groups: ['g7'], others: false, people: [] },
      notify: { on: true, title: 'Demo gift', text: 'A new demo voucher is here' },
    });
    for (let i = 0; i < 3; i++) await svc().tick();
    const about = async (s: Session) =>
      (await news(s)).filter((n) => JSON.stringify(n).includes('A new demo voucher'));
    expect(await about(yes)).toHaveLength(1);
    expect(await about(no)).toHaveLength(0);
  });

  it('shows the steps, points won and codes by state', async () => {
    const st = ok(await rb<BenefitStats>('GET', `/stats?from=${day(-1)}&to=${day(0)}`));
    expect(st.steps.issued).toBeGreaterThan(0);
    expect(st.steps.confirmed).toBe(1);
    expect(st.won).toBeGreaterThanOrEqual(1340);
    const id = await reward({ delivery: 'codes' });
    await codes(id, ['DEMO-A1', 'DEMO-A2']);
    ok(await take(await ready(500), id));
    const list = ok(await rb<{ items: BenefitCodeRow[] }>('GET', `/rewards/${id}/codes`));
    const rows = Array.isArray(list) ? (list as BenefitCodeRow[]) : list.items;
    expect(rows.map((c) => c.state).sort()).toEqual(['available', 'issued']);
    expect(rows.find((c) => c.state === 'issued')!.ref).toMatch(/^RB-/);
  });
});
