import { randomUUID } from 'node:crypto';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  BusinessReport,
  BusinessReportsHome,
  FeedbackList,
  LoyaltyHome,
  LoyaltyMember,
  LoyaltyMemberList,
  MyPointsCard,
  Notification,
  Order,
  PointsCard,
  Product,
  PublicFeedback,
  PublicLoyalty,
  Quote,
  Session,
  ShopHome,
} from '@sampledge/contracts';
import { LoyaltyPoints } from '../src/business/loyalty/loyalty-points.service.js';
import { LoyaltyService } from '../src/business/loyalty/loyalty.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  device,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Loyalty & Feedback (docs/loyalty.md): points can't be made up, a card opens only for its owner. */
let h: Harness;
let owner: Session;
let mia: Session;
let outsider: Session;
let asha: Session;
let tenantId: string;
let home: LoyaltyHome;
let shop: ShopHome;
let mug: Product;
const L = '/v1/business/loyalty';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const pub = <T = unknown>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, body === undefined ? {} : { body });
const db = () => h.app.get(TenantDb).for(tenantId);
const sweep = (now?: Date) => h.app.get(LoyaltyService).sweep(now);
const mails: { to: string[]; raw: string }[] = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    stream.on('end', () => {
      mails.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
      cb();
    });
  },
});
const plain = (raw: string) =>
  raw.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, x: string) => String.fromCharCode(parseInt(x, 16))); // prettier-ignore
/** The newest link of this kind that went to an address. */
const mailed = async (to: string, kind: string, from = 0) => {
  for (let i = 0; i < 80; i++) {
    for (const m of mails.slice(from).reverse()) {
      const hit =
        m.to.includes(to) && new RegExp(`/${kind}/([\\w-]+\\.[\\w-]{32})`).exec(plain(m.raw));
      if (hit) return hit[1]!;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
};
const save = async (more: object) => {
  const r = await as<LoyaltyHome>(owner, 'PUT', `${L}/settings`, { ...home.settings, ...more });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  home = r.body;
};
const ravi = { name: 'Ravi Kumar', email: 'ravi@shopper.test', phone: '' };
const buy = async (customer: object, qty: number, more: object = {}, s?: Session) => {
  const base = { key: randomUUID(), customer, pay: 'on_delivery', receive: 'pickup', lines: [{ productId: mug.id, variantId: null, qty }], ...more }; // prettier-ignore
  const slug = shop.settings.slug;
  const q = await pub<Quote>('POST', `/v1/shop/${slug}/quote`, base);
  const body = { ...base, expectedTotal: q.body.total };
  const r = s
    ? await as<{ token: string }>(s, 'POST', `/v1/network/shop/${slug}/orders`, body)
    : await pub<{ token: string }>('POST', `/v1/shop/${slug}/orders`, body);
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return { id: r.body.token.split('.')[0]!, total: q.body.total };
};
const finish = async (o: { id: string; total: number }) => {
  const path = `/v1/business/orders/${o.id}`;
  await as(owner, 'PATCH', path, { status: 'confirmed' });
  const paid = await as(owner, 'POST', `${path}/payments`, { key: randomUUID(), kind: 'payment', amount: o.total, how: 'Cash' }); // prettier-ignore
  expect(paid.status, JSON.stringify(paid.body)).toBeLessThan(300);
  const r = await as<Order>(owner, 'PATCH', path, { status: 'completed' });
  expect(r.body.status, JSON.stringify(r.body)).toBe('completed');
  return r.body;
};
const memberOf = async (q: string) =>
  (await as<LoyaltyMemberList>(owner, 'GET', `${L}/members?q=${encodeURIComponent(q)}`)).body
    .members[0]!;
const detail = async (id: string) =>
  (await as<LoyaltyMember>(owner, 'GET', `${L}/members/${id}`)).body;
const tokenOf = (link: string) => link.split('/').at(-1)!;

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Counter');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Olaf Outside');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const port = (smtp.server.address() as AddressInfo).port;
  await as(owner, 'PUT', '/v1/admin/integrations/smtp', {
    enabled: true,
    values: { host: '127.0.0.1', port, security: 'none', from: 'Northwind <shop@northwind.test>' },
  });
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Asha Rao',
      email: 'asha@people.test',
      password: 'a long enough password',
      device: device(),
    },
  });
  asha = r.body;
  shop = (await as<ShopHome>(owner, 'GET', '/v1/business/shop')).body;
  shop = (
    await as<ShopHome>(owner, 'PUT', '/v1/business/shop/settings', {
      ...shop.settings,
      open: true,
      receive: ['pickup'],
      pay: ['on_delivery'],
    })
  ).body;
  mug = (
    await as<Product>(owner, 'POST', '/v1/business/shop/products', {
      name: 'Mug',
      price: 50_000,
      state: 'live',
    })
  ).body;
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp.close();
});

describe('the programme', () => {
  it('starts switched off, and only managers change it', async () => {
    expect((await as(outsider, 'GET', `${L}/home`)).status).toBe(403);
    home = (await as<LoyaltyHome>(owner, 'GET', `${L}/home`)).body;
    expect(home).toMatchObject({ settings: { on: false }, members: 0, canManage: true });
    const slug = home.pointsUrl.split('/').at(-1)!;
    expect((await pub('GET', `/v1/points/${slug}`)).status).toBe(404);
    expect((await as(mia, 'PUT', `${L}/settings`, home.settings)).status).toBe(403);
    expect((await as(mia, 'PUT', `${L}/feedback-settings`, home.feedback)).status).toBe(403);
    // A level that doesn't start at 0 leaves new members nowhere.
    const bad = await as(owner, 'PUT', `${L}/settings`, {
      ...home.settings,
      levels: [{ id: 'gold', name: 'Gold', from: 10 }],
    });
    expect(bad.status).toBe(400);

    const before = await finish(await buy({ ...ravi, email: 'early@shopper.test' }, 1));
    await new Promise((r) => setTimeout(r, 20));
    await save({
      on: true,
      spendPerPoint: 10_000,
      welcome: 5,
      referral: 20,
      friend: 10,
      levels: [
        { id: 'base', name: 'Member', from: 0, times: 1 },
        { id: 'gold', name: 'Gold', from: 20, times: 2, tag: 'gold' },
      ],
      rewards: [
        { id: 'ten', name: 'Ten percent', points: 10, kind: 'percent', value: 10 },
        { id: 'bag', name: 'A bag', points: 5, kind: 'gift' },
        { id: 'old', name: 'Old one', points: 1, kind: 'gift', active: false },
      ],
    });
    expect(before.status).toBe('completed');
    const page = (await pub<PublicLoyalty>('GET', `/v1/points/${slug}`)).body;
    expect(page.rewards.map((r) => r.id)).toEqual(['bag', 'ten']);
    expect(JSON.stringify(page)).not.toContain('"tag"');
  });

  it('gives points for money received, once, and takes them back with a refund', async () => {
    const o = await buy(ravi, 2);
    await sweep();
    expect(await memberOf('ravi@')).toBeUndefined(); // ordered, but not bought yet
    await finish(o);
    await sweep();
    await sweep();
    let m = await memberOf('ravi@');
    expect(m).toMatchObject({ points: 15, earned: 15, level: 'Member' }); // 5 + 1000 / 100
    expect(await mailed('ravi@shopper.test', 'points/card')).toBeTruthy();

    const r = await as(owner, 'POST', `/v1/business/orders/${o.id}/payments`, { key: randomUUID(), kind: 'refund', amount: 50_000, how: 'Cash' }); // prettier-ignore
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    await sweep();
    m = await memberOf(m.code);
    expect(m.points).toBe(10);
  });

  it('moves up a level, with the tag on the contact and its factor on what comes after', async () => {
    const m = await memberOf('ravi@');
    const key = randomUUID();
    const gift = { points: 10, reason: 'Sorry for the wait', key };
    expect((await as(outsider, 'POST', `${L}/members/${m.id}/points`, gift)).status).toBe(403);
    await as(mia, 'POST', `${L}/members/${m.id}/points`, gift);
    const twice = await as<LoyaltyMember>(mia, 'POST', `${L}/members/${m.id}/points`, gift);
    expect(twice.body).toMatchObject({ points: 20, level: 'Gold' });
    expect(twice.body.entries[0]).toMatchObject({ byName: 'Mia Counter' });
    expect((await db().crm_contacts.findOne({ _id: m.contactId }))!.tags).toContain('gold');
    await finish(await buy(ravi, 1));
    await sweep();
    expect((await detail(m.id)).points).toBe(30); // 5 x 2
    const over = { points: -31, reason: 'Too much', key: randomUUID() };
    expect((await as(mia, 'POST', `${L}/members/${m.id}/points`, over)).status).toBe(409);
  });

  it('turns points into a code or a gift, never more than there are', async () => {
    const m = await memberOf('ravi@');
    const card = tokenOf((await detail(m.id)).link);
    const take = (rewardId: string, key = randomUUID()) =>
      pub<PointsCard>('POST', `/v1/points/card/${card}/rewards`, { rewardId, key });
    const key = randomUUID();
    const [a, b] = await Promise.all([take('ten', key), take('ten', key)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const now = (await pub<PointsCard>('GET', `/v1/points/card/${card}`)).body;
    expect(now).toMatchObject({ points: 20, earned: 30, level: 'Gold', name: 'Ravi' });
    expect(now.claims).toHaveLength(1);
    expect(JSON.stringify(now)).not.toContain('Sorry for the wait');
    expect(JSON.stringify(now)).not.toContain('ravi@');
    const { code } = now.claims[0]!;
    const q = await pub<Quote>('POST', `/v1/shop/${shop.settings.slug}/quote`, { lines: [{ productId: mug.id, variantId: null, qty: 1 }], receive: 'pickup', coupon: code }); // prettier-ignore
    expect(q.body.discount, JSON.stringify(q.body)).toBe(5000);
    const coupons = (await as<ShopHome>(owner, 'GET', '/v1/business/shop')).body.coupons;
    expect(coupons.map((c) => c.code)).not.toContain(code);

    expect((await take('old')).status).toBe(404);
    // Six at once with points for four.
    const many = await Promise.all(Array.from({ length: 6 }, () => take('bag')));
    expect(many.filter((r) => r.status === 200)).toHaveLength(4);
    expect((await detail(m.id)).points).toBe(0);
    home = (await as<LoyaltyHome>(mia, 'GET', `${L}/home`)).body;
    expect(home.toHandOver).toHaveLength(4);
    const [one, two] = home.toHandOver;
    await as(mia, 'POST', `${L}/rewards/${one!.id}/given`);
    expect((await as(mia, 'POST', `${L}/rewards/${one!.id}/cancel`)).status).toBe(409);
    await as(mia, 'POST', `${L}/rewards/${two!.id}/cancel`);
    expect((await detail(m.id)).points).toBe(5);
  });

  it('thanks both when a friend buys for the first time, not twice and not for oneself', async () => {
    const m = await memberOf('ravi@');
    const before = m.points;
    const lena = { name: 'Lena', email: 'lena@shopper.test', phone: '' };
    await finish(await buy(lena, 1, { ref: m.code.toLowerCase() }));
    await finish(await buy(lena, 1, { ref: m.code }));
    await finish(await buy(ravi, 1, { ref: m.code }));
    await sweep();
    const d = await detail(m.id);
    expect(d.brought).toBe(1);
    expect(d.points).toBe(before + 20 + 10);
    const l = await memberOf('lena@');
    const kinds = (await detail(l.id)).entries.map((e) => e.kind).sort();
    expect(kinds.filter((k) => k !== 'order')).toEqual(['friend', 'welcome']);
  });

  it('never says who is a customer, and mails a card only to its own address', async () => {
    const slug = home.pointsUrl.split('/').at(-1)!;
    const n = mails.length;
    const find = (email: string) => pub('POST', `/v1/points/${slug}/find`, { name: 'X', email });
    const [known, unknown] = [await find('ravi@shopper.test'), await find('nobody@shopper.test')];
    expect(known.body).toEqual(unknown.body);
    expect(await mailed('ravi@shopper.test', 'points/card', n)).toBeTruthy();
    expect(await mailed('nobody@shopper.test', 'points/card', n)).toBeTruthy();
    const m = await memberOf('ravi@');
    expect((await pub('GET', `/v1/points/card/${m.id}.${'a'.repeat(32)}`)).status).toBe(404);
  });

  it('puts the card in the SampConnect account of who joins signed in', async () => {
    const slug = home.pointsUrl.split('/').at(-1)!;
    const r = await as<{ link: string }>(asha, 'POST', `/v1/network/points/${slug}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.link).toContain('/points/card/');
    const { cards } = (await as<{ cards: MyPointsCard[] }>(asha, 'GET', '/v1/network/points')).body;
    expect(cards).toMatchObject([{ businessName: 'Northwind', points: 5 }]);
  });

  it('does not open the card of a contact that only has the same email', async () => {
    const other = await api<Session>(h, 'POST', '/v1/network/public/signup', {
      body: { displayName: 'Lena L', email: 'lena@shopper.test', password: 'a long enough password', device: device() }, // prettier-ignore
    });
    const slug = home.pointsUrl.split('/').at(-1)!;
    const n = mails.length;
    const r = await as<{ link: null }>(other.body, 'POST', `/v1/network/points/${slug}`);
    expect(r.body).toEqual({ link: null });
    expect(await mailed('lena@shopper.test', 'points/card', n)).toBeTruthy();
  });

  it('ends points nobody used, and keeps both histories when contacts are merged', async () => {
    const lena = await memberOf('lena@');
    const r = await memberOf('ravi@');
    await h.app.get(LoyaltyPoints).merge(tenantId, r.contactId, lena.contactId);
    const both = await detail(r.id);
    // Welcomed twice counts once.
    expect(both.points).toBe(r.points + lena.points - 5);
    expect((await as(owner, 'GET', `${L}/members/${lena.id}`)).status).toBe(404);
    await save({ endAfterMonths: 6 });
    await sweep(new Date(Date.now() + 100 * 86_400_000));
    expect((await detail(r.id)).points).toBe(both.points);
    await db().loyalty_members.updateOne({ _id: r.id }, { $set: { lastAt: new Date(Date.now() - 200 * 86_400_000) } }); // prettier-ignore
    await sweep();
    await sweep();
    expect(await detail(r.id)).toMatchObject({ points: 0, earned: both.earned });
    // The tests before this looked ahead in time.
    await db().loyalty_programs.updateOne({}, { $set: { seenAt: new Date() } });
  });
});

describe('feedback', () => {
  const kim = { name: 'Kim', email: 'kim@shopper.test', phone: '' };
  let token: string;

  it('asks once after an order, by email, and lets the answer be corrected', async () => {
    const r = await as<LoyaltyHome>(owner, 'PUT', `${L}/feedback-settings`, {
      ...home.feedback,
      afterOrder: true,
      waitHours: 1,
      restDays: 30,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const n = mails.length;
    await finish(await buy(kim, 1));
    await finish(await buy(kim, 1));
    await sweep();
    expect(await db().business_feedback.countDocuments({ state: 'waiting' })).toBe(2);
    const later = new Date(Date.now() + 2 * 3_600_000);
    await h.app.get(LoyaltyService).sweep(later);
    token = (await mailed('kim@shopper.test', 'feedback/about', n))!;
    expect(token).toBeTruthy();
    const all = await db().business_feedback.find({}).toArray();
    expect(all.map((f) => f.state).sort()).toEqual(['sent', 'skipped']);
    expect((await pub('GET', `/v1/feedback-pages/about/${token.slice(0, -1)}x`)).status).toBe(404);

    const say = (body: object) =>
      pub<PublicFeedback>('POST', `/v1/feedback-pages/about/${token}`, body);
    expect((await say({ score: 9 })).status).toBe(400);
    expect((await say({ score: 1, comment: 'Broken' })).body).toMatchObject({ score: 1 });
    expect((await say({ score: 2, comment: 'Broken mug' })).body.comment).toBe('Broken mug');
  });

  it('shows a low score to the team until somebody looks after it', async () => {
    const list = async (f: string) =>
      (await as<FeedbackList>(mia, 'GET', `${L}/feedback?filter=${f}`)).body;
    const open = await list('open');
    expect(open.answers).toMatchObject([{ name: 'Kim', score: 2, comment: 'Broken mug' }]);
    const bell = await as<{ notifications: Notification[] }>(mia, 'GET', '/v1/notifications');
    expect(JSON.stringify(bell.body)).toContain('was not happy: 1 of 5');
    const id = open.answers[0]!.id;
    expect((await as(outsider, 'POST', `${L}/feedback/${id}/done`, { done: true })).status).toBe(403); // prettier-ignore
    await as(mia, 'POST', `${L}/feedback/${id}/done`, { done: true, note: 'Sent a new one' });
    expect((await list('open')).answers).toHaveLength(0);
    expect((await list('low')).answers[0]!.done).toMatchObject({ byName: 'Mia Counter' });
    // Looked after: it can't be changed underneath the team any more.
    const late = await pub('POST', `/v1/feedback-pages/about/${token}`, { score: 5 });
    expect(late.status).toBe(409);
  });

  it('has an open page only when switched on, and counts what it brings', async () => {
    const slug = home.feedbackUrl.split('/').at(-1)!;
    expect((await pub('GET', `/v1/feedback-pages/${slug}`)).status).toBe(404);
    home = (await as<LoyaltyHome>(owner, 'GET', `${L}/home`)).body;
    await as(owner, 'PUT', `${L}/feedback-settings`, {
      ...home.feedback,
      page: true,
      question: 'nps',
    });
    const give = (score: number) =>
      pub('POST', `/v1/feedback-pages/${slug}`, { score, name: 'Kim', email: 'kim@shopper.test' });
    for (const s of [10, 9, 7, 3]) expect((await give(s)).status).toBe(200);
    home = (await as<LoyaltyHome>(owner, 'GET', `${L}/home`)).body;
    expect(home.scores).toEqual({ csat: 0, csatCount: 1, nps: 25, npsCount: 4 });
    // What somebody typed is not matched to a contact.
    const row = await db().business_feedback.findOne({ about: 'page' });
    expect(row!.contactId).toBeNull();
  });

  it('shows in the reports, and among what waits', async () => {
    const r = await as<BusinessReport>(owner, 'GET', '/v1/business/reports?parts=loyalty&period=7');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const of = (k: string) => r.body.sections[0]!.metrics.find((m) => m.key === k)!.value;
    expect(of('feedback_answers')).toBe(5);
    expect(of('feedback_nps')).toBe(25);
    expect(of('friends_brought')).toBe(1);
    expect(of('rewards_taken')).toBe(4); // one of five was cancelled
    expect(r.body.sections[0]!.tables.map((x) => x.key)).toContain('rewards');
    const w = await as<BusinessReportsHome>(owner, 'GET', '/v1/business/reports/home');
    expect(w.body.waiting).toContainEqual(expect.objectContaining({ key: 'feedback_low', count: 1 })); // prettier-ignore
  });

  it('asks nobody who said no to messages', async () => {
    await db().crm_contacts.updateOne({ emails: 'kim@shopper.test' }, { $set: { 'consent.email': 'opted_out' } }); // prettier-ignore
    await db().business_feedback.updateMany({}, { $set: { sentAt: null } });
    await finish(await buy(kim, 1));
    await sweep();
    await sweep(new Date(Date.now() + 2 * 3_600_000));
    const last = await db().business_feedback.findOne({ about: 'order', why: 'wants no messages' });
    expect(last).toMatchObject({ state: 'skipped' });
  });
});
