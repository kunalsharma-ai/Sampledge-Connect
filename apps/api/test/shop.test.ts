import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  Conversation,
  CrmContact,
  Message,
  MyOrder,
  Notification,
  Order,
  OrderList,
  OrderNumbers,
  Product,
  PublicOrder,
  PublicShop,
  Quote,
  Session,
  ShopHome,
} from '@sampledge/contracts';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { AutomationEngine } from '../src/business/marketing/automation.engine.js';
import { BusinessChatBus } from '../src/business/reach/business-chat.bus.js';
import { OrdersService } from '../src/business/shop/orders.service.js';
import { GATEWAY_BASE } from '../src/business/shop/shop-gateways.js';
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

/**
 * Catalogue, shop page, orders and payments (docs/shop.md): prices worked out by the server, stock
 * that can't be sold twice, orders of guests and of people signed in, payments only the payment
 * service can confirm, and unpaid orders that end. Real API and database; the payment service is a
 * small server that answers like Razorpay.
 */
let h: Harness;
let owner: Session;
let mia: Session; // Business seat, not a manager
let outsider: Session;
let asha: Session; // a person on SampConnect
let tenantId: string;
let home: ShopHome;
let mug: Product;
let shirt: Product;
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const pub = <T = unknown>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, body === undefined ? {} : { body });
const SHOP = '/v1/business/shop';
const ORDERS = '/v1/business/orders';
const db = () => h.app.get(TenantDb).for(tenantId);
const orders = () => h.app.get(OrdersService);
const eventually = async (check: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 60; i++) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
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

interface Page {
  id: string;
  status: string;
  amount: number;
  amount_paid: number;
  currency: string;
  payments: { payment_id: string; status: string; method: string }[];
}
const pages = new Map<string, Page>();
const read = async (req: IncomingMessage) => {
  let s = '';
  for await (const c of req) s += String(c);
  return s ? (JSON.parse(s) as Record<string, unknown>) : {};
};
const razorpay = createServer((req, res) => {
  void (async () => {
    const say = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Basic ${Buffer.from('rzp_test_1:shh').toString('base64')}`)
      return say(401, { error: { description: 'Authentication failed' } });
    const [, id, act] = /payment_links\/?([^/?]*)\/?(\w*)/.exec(req.url!)!;
    const body = await read(req);
    if (req.method === 'POST' && !id) {
      const p: Page = {
        id: `plink_${pages.size + 1}`,
        status: 'created',
        amount: Number(body.amount),
        amount_paid: 0,
        currency: String(body.currency),
        payments: [],
      };
      pages.set(p.id, p);
      return say(200, { ...p, short_url: `https://rzp.test/${p.id}` });
    }
    const p = pages.get(id!);
    if (!p) return say(id ? 404 : 200, { items: [] });
    if (act === 'cancel') {
      if (p.status !== 'created') return say(400, { error: { description: 'Not open' } });
      p.status = 'cancelled';
    }
    say(200, p);
  })();
});
const payPage = (id: string) => {
  const p = pages.get(id)!;
  p.status = 'paid';
  p.amount_paid = p.amount;
  p.payments = [{ payment_id: `pay_${id}`, status: 'captured', method: 'upi' }];
};

const customer = {
  name: 'Ravi Kumar',
  email: 'ravi@shopper.test',
  phone: '+91 98765 43210',
  address: '12 MG Road, Pune',
};
const cart = (p: Product, qty = 1, variantId: string | null = null) => ({
  lines: [{ productId: p.id, variantId, qty }],
});
async function buy(body: object, s?: Session) {
  const base = { key: randomUUID(), customer, pay: 'on_delivery', receive: 'delivery', ...body };
  const q = await pub<Quote>('POST', `/v1/shop/${home.settings.slug}/quote`, base);
  expect(q.status, JSON.stringify(q.body)).toBe(200);
  const full = { ...base, expectedTotal: q.body.total };
  const slug = home.settings.slug;
  const r = s
    ? await as<{ token: string }>(s, 'POST', `/v1/network/shop/${slug}/orders`, full)
    : await pub<{ token: string }>('POST', `/v1/shop/${slug}/orders`, full);
  return { ...r, sent: full };
}
const mine = <T = PublicOrder>(token: string, act = '', body?: unknown) =>
  pub<T>(act ? 'POST' : 'GET', `/v1/shop-orders/${token}${act ? `/${act}` : ''}`, body);
const idOf = (token: string) => token.split('.')[0]!;
const order = async (id: string) => (await as<Order>(owner, 'GET', `${ORDERS}/${id}`)).body;
const product = async (id: string) =>
  (await as<ShopHome>(owner, 'GET', SHOP)).body.products.find((p) => p.id === id)!;

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => razorpay.listen(0, '127.0.0.1', r));
  GATEWAY_BASE.razorpay = `http://127.0.0.1:${(razorpay.address() as AddressInfo).port}`;
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Shop');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Olaf Outside');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const port = (smtp.server.address() as AddressInfo).port;
  const saved = await as(owner, 'PUT', '/v1/admin/integrations/smtp', {
    enabled: true,
    values: { host: '127.0.0.1', port, security: 'none', from: 'Northwind <shop@northwind.test>' },
  });
  expect(saved.status).toBe(200);
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Asha Rao',
      email: 'asha@people.test',
      password: 'a long enough password',
      device: device(),
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  asha = r.body;
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp.close();
  razorpay.close();
});

describe('the catalogue', () => {
  it('is for people with the module; only managers change the shop', async () => {
    expect((await as(outsider, 'GET', SHOP)).status).toBe(403);
    expect((await as(outsider, 'GET', ORDERS)).status).toBe(403);
    home = (await as<ShopHome>(owner, 'GET', SHOP)).body;
    expect(home).toMatchObject({ ready: false, settings: { open: false }, products: [] });
    expect((await pub('GET', `/v1/shop/${home.settings.slug}`)).status).toBe(404);
    expect((await as(mia, 'PUT', `${SHOP}/settings`, home.settings)).status).toBe(403);

    const online = await as(owner, 'PUT', `${SHOP}/settings`, {
      ...home.settings,
      pay: ['online'],
    });
    expect(online.status).toBe(400);
    const saved = await as<ShopHome>(owner, 'PUT', `${SHOP}/settings`, {
      ...home.settings,
      open: true,
      title: 'Northwind Shop',
      receive: ['delivery', 'pickup'],
      deliveryFee: 5000,
      freeDeliveryFrom: 200_000,
      taxName: 'GST',
      taxRate: 18,
      pay: ['on_delivery', 'transfer'],
      transferText: 'UPI: northwind@bank',
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    home = saved.body;
  });

  it('holds products with choices, collections, and what may be seen', async () => {
    const c = await as<ShopHome>(mia, 'PUT', `${SHOP}/collections`, {
      collections: [{ name: 'Kitchen' }, { name: 'Empty' }],
    });
    const kitchen = c.body.collections[0]!.id;
    const bad = await as(mia, 'POST', `${SHOP}/products`, { name: 'x', price: 100, wasPrice: 90 });
    expect(bad.status).toBe(400);
    const m = await as<Product>(mia, 'POST', `${SHOP}/products`, {
      name: 'Mug',
      sku: 'MUG-1',
      price: 40_000,
      wasPrice: 50_000,
      stock: 3,
      collectionIds: [kitchen, 'nope'],
      state: 'live',
    });
    expect(m.status, JSON.stringify(m.body)).toBe(201);
    mug = m.body;
    expect(mug.collectionIds).toEqual([kitchen]);
    shirt = (
      await as<Product>(mia, 'POST', `${SHOP}/products`, {
        name: 'Shirt',
        price: 80_000,
        taxRate: 5,
        variants: [
          { name: 'M', stock: 40 },
          { name: 'L', price: 90_000 },
        ],
        state: 'live',
      })
    ).body;
    await as(mia, 'POST', `${SHOP}/products`, { name: 'Secret', price: 1, state: 'draft' });

    const s = await pub<PublicShop>('GET', `/v1/shop/${home.settings.slug}`);
    expect(s.body.products.map((p) => p.name).sort()).toEqual(['Mug', 'Shirt']);
    expect(s.body.collections.map((x) => x.name)).toEqual(['Kitchen']);
    const seen = (n: string) => s.body.products.find((p) => p.name === n)!;
    expect(seen('Mug')).toMatchObject({ left: 3, isNew: true, available: true });
    // How much there is stays with the business.
    expect(seen('Shirt').variants.map((v) => v.left)).toEqual([null, null]);
    expect(JSON.stringify(s.body)).not.toContain('MUG-1');
  });

  it('keeps what was sold while a form was open, and stops at the limit from the Console', async () => {
    await as(mia, 'PATCH', `${SHOP}/products/${mug.id}`, { stock: { count: 2 } });
    const form = { ...mug, pictures: [], name: 'Mug, blue' };
    const same = await as<Product>(mia, 'PUT', `${SHOP}/products/${mug.id}`, {
      ...form,
      seen: { '': 3 },
    });
    expect(same.body).toMatchObject({ name: 'Mug, blue', stock: 2 });
    const set = await as<Product>(mia, 'PUT', `${SHOP}/products/${mug.id}`, {
      ...form,
      stock: 5,
      seen: { '': 2 },
    });
    expect(set.body.stock).toBe(5);

    const tenants = h.app.get(TenantDb).tenants;
    await tenants.updateOne({ _id: tenantId }, { $set: { 'businessSupport.maxProducts': 3 } });
    const more = await as(mia, 'POST', `${SHOP}/products`, { name: 'Four', price: 1 });
    expect(more.status).toBe(409);
    await tenants.updateOne({ _id: tenantId }, { $unset: { 'businessSupport.maxProducts': '' } });
  });
});

describe('ordering', () => {
  let token: string;

  it('works out every price itself and tells a price that changed', async () => {
    const q = await pub<Quote>('POST', `/v1/shop/${home.settings.slug}/quote`, {
      lines: [
        { productId: mug.id, qty: 1 },
        { productId: mug.id, qty: 1 },
        { productId: shirt.id, variantId: shirt.variants[1]!.id, qty: 1 },
      ],
    });
    expect(q.body).toMatchObject({
      subtotal: 170_000,
      delivery: 5000,
      total: 175_000,
      problems: [],
    });
    expect(q.body.lines).toHaveLength(2);
    // Tax inside the prices: 18% of the mugs and delivery, 5% of the shirt.
    expect(q.body.taxes).toEqual([
      { rate: 5, amount: 4286 },
      { rate: 18, amount: 12_966 },
    ]);
    const none = await pub<Quote>('POST', `/v1/shop/${home.settings.slug}/quote`, cart(shirt));
    expect(none.body.problems[0]!.text).toContain('Choose one');
    const cheap = await pub('POST', `/v1/shop/${home.settings.slug}/orders`, {
      ...cart(mug),
      key: randomUUID(),
      customer,
      pay: 'on_delivery',
      expectedTotal: 1,
    });
    expect(cheap.status).toBe(409);
    expect((await product(mug.id)).stock).toBe(5);
  });

  it('takes a guest’s order once, tells the team and the customer, and makes a lead', async () => {
    const r = await buy(cart(mug, 2));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    token = r.body.token;
    const again = await pub<{ token: string }>(
      'POST',
      `/v1/shop/${home.settings.slug}/orders`,
      r.sent,
    );
    expect(again.body.token).toBe(token);
    expect((await product(mug.id)).stock).toBe(3);

    const o = await mine(token);
    expect(o.body).toMatchObject({ number: 1, status: 'new', payment: 'unpaid', canCancel: true });
    expect(JSON.stringify(o.body)).not.toContain('teamNote');
    expect((await mine(`${idOf(token)}.${'x'.repeat(32)}`)).status).toBe(404);

    expect(await eventually(() => mails.some((m) => m.to.includes(customer.email)))).toBe(true);
    const alerts = (
      await as<{ items: Notification[] }>(mia, 'GET', '/v1/notifications')
    ).body.items.filter((n) => n.shopOrderId === idOf(token));
    expect(alerts).toHaveLength(1);
    const full = await order(idOf(token));
    const c = await db().crm_contacts.findOne({ _id: full.contactId! });
    expect(c).toMatchObject({ source: 'shop', lifecycle: 'lead', consent: {} });
  });

  it('never sells the last ones twice', async () => {
    const tries = await Promise.all([1, 2, 3, 4].map(() => buy(cart(mug, 2))));
    expect(tries.map((t) => t.status).sort()).toEqual([201, 409, 409, 409]);
    expect((await product(mug.id)).stock).toBe(1);
    // The same customer is one contact.
    expect(await db().crm_contacts.countDocuments({ emails: customer.email })).toBe(1);
    const won = tries.find((t) => t.status === 201)!;
    const gone = await mine(won.body.token, 'cancel');
    expect(gone.body.status).toBe('cancelled');
    expect((await product(mug.id)).stock).toBe(3);
    expect((await mine(won.body.token, 'cancel')).status).toBe(409);
    expect((await product(mug.id)).stock).toBe(3);
  });

  it('moves on step by step, with payments, an invoice and a return', async () => {
    const path = `${ORDERS}/${idOf(token)}`;
    const step = (body: object) => as<Order>(mia, 'PATCH', path, body);
    expect((await step({ status: 'ready' })).status).toBe(409); // it is delivered, not picked up
    const ok = await step({ status: 'confirmed', teamNote: 'Fragile' });
    expect(ok.body).toMatchObject({ status: 'confirmed', invoiceNumber: 1, teamNote: 'Fragile' });
    expect((await mine(token, 'cancel')).status).toBe(409);
    await step({ status: 'on_the_way', tracking: 'BD-778' });

    const key = randomUUID();
    const cash = { key, kind: 'payment', amount: 85_000, how: 'Cash' };
    expect((await as(mia, 'POST', `${path}/payments`, { ...cash, amount: 90_000 })).status).toBe(
      409,
    );
    const paid = await as<Order>(mia, 'POST', `${path}/payments`, cash);
    expect(paid.body, JSON.stringify(paid.body)).toMatchObject({ payment: 'paid', due: 0 });
    const twice = await as<Order>(mia, 'POST', `${path}/payments`, cash);
    expect(twice.body.paid).toBe(85_000);
    const c = await db().crm_contacts.findOne({ _id: paid.body.contactId! });
    expect(c!.lifecycle).toBe('customer');

    await step({ status: 'completed' });
    expect((await product(mug.id)).sold).toBe(2);
    expect((await step({ status: 'cancelled' })).status).toBe(409);
    const asked = await mine(token, 'return', { reason: 'One is broken' });
    expect(asked.body.return).toMatchObject({ state: 'asked' });
    await as(mia, 'POST', `${path}/return`, { state: 'accepted' });
    const back = await as<Order>(mia, 'POST', `${path}/return`, {
      state: 'received',
      restock: true,
    });
    expect(back.body.return!.state).toBe('received');
    expect((await product(mug.id)).stock).toBe(5);
    expect(
      (await as(mia, 'POST', `${path}/return`, { state: 'received', restock: true })).status,
    ).toBe(409);

    const refund = { key: randomUUID(), kind: 'refund', amount: 40_000, how: 'Cash' };
    expect((await as(mia, 'POST', `${path}/payments`, refund)).status).toBe(403);
    const r = await as<Order>(owner, 'POST', `${path}/payments`, refund);
    expect(r.body.payment).toBe('part_refunded');
    const over = { ...refund, key: randomUUID(), amount: 50_000 };
    expect((await as(owner, 'POST', `${path}/payments`, over)).status).toBe(409);
    const seen = (await mine(token)).body;
    expect(seen.history.some((x) => x.text.includes('Fragile'))).toBe(false);
  });

  it('takes a coupon off as often as it may be used', async () => {
    const made = await as(owner, 'POST', `${SHOP}/coupons`, {
      code: 'hello10',
      kind: 'percent',
      value: 10,
      maxUses: 1,
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const large = cart(shirt, 1, shirt.variants[1]!.id);
    const two = await Promise.all([1, 2].map(() => buy({ ...large, coupon: 'HELLO10' })));
    expect(two.map((t) => t.status).sort()).toEqual([201, 409]);
    const won = two.find((t) => t.status === 201)!;
    expect((await mine(won.body.token)).body).toMatchObject({ discount: 9000, total: 86_000 });
    await mine(won.body.token, 'cancel');
    expect((await buy({ ...large, coupon: 'HELLO10' })).status).toBe(201);
  });

  it('is in the person’s own chat and list when they order signed in', async () => {
    const sent = mails.length;
    const r = await buy(
      { ...cart(mug), customer: { ...customer, name: 'Asha', email: 'asha@else.test', phone: '' } },
      asha,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const list = await as<{ orders: MyOrder[] }>(asha, 'GET', '/v1/network/shop/orders');
    expect(list.body.orders).toEqual([expect.objectContaining({ status: 'new', number: 5 })]);
    const told = await eventually(async () => {
      await h.app.get(BusinessChatBus).idle();
      const cs = await as<Conversation[]>(asha, 'GET', '/v1/conversations');
      const c = cs.body.find((x) => x.business?.businessId === tenantId);
      if (!c) return false;
      const m = await as<Message[]>(asha, 'GET', `/v1/conversations/${c.conversationId}/messages`);
      return m.body.some((x) => x.content.text?.includes('We have your order 5'));
    });
    expect(told).toBe(true);
    expect(mails.slice(sent).some((m) => m.to.includes('asha@else.test'))).toBe(false);
  });

  it('can be written down by the team, found, counted and exported', async () => {
    const r = await as<Order>(mia, 'POST', ORDERS, {
      ...cart(shirt, 1, shirt.variants[0]!.id),
      key: randomUUID(),
      receive: 'pickup',
      customer: { name: '=Walk in' },
      pay: 'on_delivery',
      discount: 1000,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ source: 'team', total: 79_000, delivery: 0 });
    const found = await as<OrderList>(mia, 'GET', `${ORDERS}?filter=all&q=walk`);
    expect(found.body.orders.map((o) => o.id)).toEqual([r.body.id]);
    const n = await as<OrderNumbers>(mia, 'GET', `${ORDERS}/numbers?days=30`);
    expect(n.body).toMatchObject({ received: 45_000, cancelled: 2 });
    expect((await as(mia, 'GET', `${ORDERS}/export`)).status).toBe(403);
    const res = await fetch(`${h.url}${ORDERS}/export`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    const text = await res.text();
    expect(text).toContain("'=Walk in"); // never a formula in Excel
  });
});

describe('Automation', () => {
  it('starts a workflow when an order is paid', async () => {
    const A = '/v1/business/automation/workflows';
    const made = await as<{ id: string }>(owner, 'POST', A, {
      name: 'Thank buyers',
      trigger: { type: 'order_paid' },
      start: 'a',
      steps: [
        { id: 'a', next: null, type: 'update_contact', lifecycle: null, addTags: ['buyer'], removeTags: [] }, // prettier-ignore
      ],
    });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const on = await as(owner, 'POST', `${A}/${made.body.id}/activate`);
    expect(on.status, JSON.stringify(on.body)).toBeLessThan(300);
    const r = await buy({
      ...cart(shirt, 1, shirt.variants[1]!.id),
      customer: { ...customer, name: 'Bela', email: 'bela@shopper.test', phone: '' },
    });
    const o = await order(idOf(r.body.token));
    const pay = { key: randomUUID(), kind: 'payment', amount: o.due, how: 'UPI' };
    expect((await as(mia, 'POST', `${ORDERS}/${o.id}/payments`, pay)).status).toBeLessThan(300);
    const tagged = await eventually(async () => {
      await h.app.get(AutomationBus).idle();
      await h.app.get(AutomationEngine).runDue();
      return !!(await db().crm_contacts.findOne({ emails: 'bela@shopper.test', tags: 'buyer' }));
    });
    expect(tagged).toBe(true);
  });
});

describe('paying online', () => {
  let token: string;
  const pageOf = async (t: string) => (await db().shop_orders.findOne({ _id: idOf(t) }))!.payLink;

  it('needs the business’s own account, and believes only the payment service', async () => {
    const save = await as(owner, 'PUT', '/v1/admin/integrations/shop.razorpay', {
      enabled: true,
      values: { keyId: 'rzp_test_1', keySecret: 'shh', webhookSecret: 'hook' },
    });
    expect(save.status, JSON.stringify(save.body)).toBe(200);
    const t = await as<{ ok: boolean }>(
      owner,
      'POST',
      '/v1/admin/integrations/shop.razorpay/test',
      {},
    );
    expect(t.body.ok, JSON.stringify(t.body)).toBe(true);
    home = (
      await as<ShopHome>(owner, 'PUT', `${SHOP}/settings`, {
        ...home.settings,
        pay: ['online', 'on_delivery'],
      })
    ).body;
    expect(home.gateways).toEqual(['razorpay']);

    const r = await buy({ ...cart(mug), pay: 'online' });
    token = r.body.token;
    const page = await mine<{ url: string }>(token, 'pay');
    expect(page.body.url, JSON.stringify(page.body)).toContain('https://rzp.test/');
    expect((await mine<{ url: string }>(token, 'pay')).body.url).toBe(page.body.url);
    // Coming back is not proof.
    expect((await mine(token, 'check')).body.payment).toBe('unpaid');
  });

  it('counts a payment once, whoever tells it', async () => {
    const link = (await pageOf(token))!;
    payPage(link.id);
    const raw = JSON.stringify({ payload: { payment_link: { entity: { id: link.id } } } });
    const hook = (secret: string) =>
      fetch(`${h.url}/v1/shop-payments/razorpay/${home.id}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-razorpay-signature': createHmac('sha256', secret).update(raw).digest('hex'),
        },
        body: raw,
      });
    expect((await hook('wrong')).status).toBe(403);
    const all = await Promise.all([hook('hook'), hook('hook'), mine(token, 'check')]);
    expect(all.map((x) => x.status)).toEqual([200, 200, 200]);
    const o = await order(idOf(token));
    expect(o).toMatchObject({ payment: 'paid', due: 0 });
    expect(o.payments).toEqual([
      expect.objectContaining({ how: 'Razorpay (upi)', reference: `pay_${link.id}`, byName: null }),
    ]);
    expect((await mine(token, 'pay')).status).toBe(409);
    expect((await mine(token, 'cancel')).status).toBe(409);
  });

  it('ends an order nobody paid, but not one that was paid at the last moment', async () => {
    const [lost, saved] = [
      (await buy({ ...cart(mug), pay: 'online' })).body.token,
      (await buy({ ...cart(mug), pay: 'online' })).body.token,
    ];
    await mine(lost, 'pay');
    await mine(saved, 'pay');
    const stock = (await product(mug.id)).stock!;
    payPage((await pageOf(saved))!.id);
    const lostPage = (await pageOf(lost))!.id;
    await orders().sweep(new Date(Date.now() + 49 * 3_600_000));
    expect((await mine(saved)).body).toMatchObject({ status: 'new', payment: 'paid' });
    expect((await mine(lost)).body).toMatchObject({ status: 'cancelled', payment: 'unpaid' });
    expect(pages.get(lostPage)!.status).toBe('cancelled');
    expect((await product(mug.id)).stock).toBe(stock + 1);
  });

  it('stops when SampConnect switches it off for the workspace', async () => {
    const tenants = h.app.get(TenantDb).tenants;
    const set = (v: boolean) =>
      tenants.updateOne({ _id: tenantId }, { $set: { 'businessSupport.onlinePayments': v } });
    await set(false);
    const s = await pub<PublicShop>('GET', `/v1/shop/${home.settings.slug}`);
    expect(s.body.pay).toEqual(['on_delivery']);
    await set(true);
  });
});
