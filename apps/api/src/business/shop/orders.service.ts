import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  AskReturnSchema,
  OPEN_ORDER_STATUSES,
  ORDER_FILTERS,
  ORDER_STATUS_LABELS,
  OrderPaymentSchema,
  OrderReturnSchema,
  OrderUpdateSchema,
  PAY_GATEWAYS,
  PAY_METHOD_LABELS,
  PlaceOrderSchema,
  RETURN_STATE_LABELS,
  TeamOrderSchema,
  nextOrderStatuses,
  paymentState,
  shopMoney,
  type MyOrder,
  type Order,
  type OrderBase,
  type OrderFilter,
  type OrderList,
  type OrderNumbers,
  type OrderRow,
  type OrderStatus,
  type PayGateway,
  type PlaceOrderInput,
  type PublicOrder,
  type Quote,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { csv } from '../../common/csv.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { ShopDoc, ShopOrderDoc } from '../../database/documents.js';
import { TenantDb, newId } from '../../database/tenant-db.js';
import { AccountMailService } from '../../mail/account-mail.service.js';
import { renderMail } from '../../mail/layout.js';
import { MailerService } from '../../mail/mailer.service.js';
import { runJob } from '../../health/jobs.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { withLock } from '../../redis/lock.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { networkContactId } from '@sampledge/contracts';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { gatewayPageId, gatewaySigned } from './shop-gateways.js';
import { ShopService } from './shop.service.js';

const PAGE = 40;
const SWEEP_MS = 60_000;
/** How long a payment page stays open (Stripe allows at most 24 hours). */
const PAY_PAGE_MS = 23 * 3_600_000;
const DAY = 86_400_000;
const dupKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
const itemsText = (o: Pick<ShopOrderDoc, 'lines'>) => {
  const [a, ...more] = o.lines;
  if (!a) return '';
  return `${a.qty} × ${a.name}${a.variant ? ` (${a.variant})` : ''}${more.length ? ` and ${more.length} more` : ''}`;
};

type Placed = Omit<PlaceOrderInput, 'expectedTotal'> & {
  quote: Quote;
  source: 'shop' | 'team';
  personId: string | null;
  contactId: string | null;
  createdBy: string | null;
};

/**
 * Business → Orders (docs/shop.md): placing, following and finishing orders, what was paid and
 * given back, returns and invoices. Stock is taken when an order is placed and comes back once
 * when it is cancelled. Payments made online are always asked from the payment service.
 */
@Injectable()
export class OrdersService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Orders');
  private readonly secret: Buffer;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly shops: ShopService,
    private readonly access: BusinessAccessService,
    private readonly reach: BusinessReachService,
    private readonly bus: AutomationBus,
    private readonly mailer: MailerService,
    private readonly accountMail: AccountMailService,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('shop-order-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const sweep = async () => {
      const ok = await this.redis.set('lock:shop:sweep', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.sweep();
    };
    this.timer = setInterval(() => void runJob('shop.sweep', sweep), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── the customer's link ────────────────────────────────────────────────

  private sign(id: string) {
    return createHmac('sha256', this.secret).update(id).digest('base64url').slice(0, 32);
  }
  link(o: Pick<ShopOrderDoc, '_id'>) {
    return `${this.shops.web}/shop/order/${o._id}.${this.sign(o._id)}`;
  }
  private async byToken(token: string, ip: string): Promise<ShopOrderDoc> {
    await this.limits.consume('shop_order_do', ip);
    const m = /^([A-Za-z0-9-]{1,64})\.([\w-]{32})$/.exec(token);
    if (!m || !timingSafeEqual(Buffer.from(m[2]!), Buffer.from(this.sign(m[1]!))))
      throw notFound('Order');
    const o = await this.db.unscoped.shop_orders.findOne({ _id: m[1]! });
    if (!o || !(await this.access.allows(o.tenantId, 'orders'))) throw notFound('Order');
    return o;
  }

  // ─── placing ────────────────────────────────────────────────────────────

  /** From the shop page. `ctx` when the customer is signed in to SampConnect. */
  async place(slug: string, body: unknown, ip: string, ctx?: TenantContext) {
    const input = parse(PlaceOrderSchema, body);
    const s = await this.shops.bySlug(slug);
    if (!(await this.shops.takesOrders(s)))
      throw new AppError('CONFLICT', 'This shop does not take orders at the moment.');
    const { settings: c } = s;
    if (!c.receive.includes(input.receive) || !c.pay.includes(input.pay))
      throw new AppError('CONFLICT', 'The shop changed. Load the page again.');
    if (input.pay === 'online' && !(await this.shops.paysWith(s.tenantId)))
      throw new AppError('CONFLICT', 'Paying online is not possible now. Choose another way.');
    const personId = ctx ? await this.reach.personOf(ctx) : null;
    const { expectedTotal, ...rest } = input;
    const o = await this.once(s, input.key, async () => {
      await this.limits.consume('shop_order', ip);
      const quote = await this.shops.quote(s, input);
      this.assertSellable(quote);
      if (quote.couponProblem) throw new AppError('CONFLICT', quote.couponProblem);
      if (quote.total !== expectedTotal)
        throw new AppError(
          'CONFLICT',
          `The price changed: it is ${shopMoney(quote.total, quote.currency)} now. Check it and order again.`,
          { reason: 'price', total: quote.total },
        );
      return this.create(s, {
        ...rest,
        quote,
        source: 'shop',
        personId,
        contactId: null,
        createdBy: null,
      });
    });
    return { token: `${o._id}.${this.sign(o._id)}`, link: this.link(o) };
  }

  /** Written down by the team. */
  async placeForTeam(ctx: TenantContext, body: unknown): Promise<Order> {
    const input = parse(TeamOrderSchema, body);
    const s = await this.shops.shop(ctx.tenantId);
    if (!s) throw new AppError('CONFLICT', 'Set up the catalogue first.');
    if (input.pay === 'online' && !(await this.shops.paysWith(ctx.tenantId)))
      throw new AppError('CONFLICT', 'Connect Razorpay or Stripe first to be paid online.');
    if (
      input.contactId &&
      (!(await this.access.me(ctx)).modules.includes('crm') ||
        !(await this.db.for(ctx.tenantId).crm_contacts.countDocuments({ _id: input.contactId })))
    )
      throw notFound('Contact');
    const o = await this.once(s, input.key, async () => {
      const quote = await this.shops.quote(s, input, { discount: input.discount });
      this.assertSellable(quote);
      if (quote.couponProblem) throw new AppError('CONFLICT', quote.couponProblem);
      return this.create(s, {
        ...input,
        quote,
        source: 'team',
        personId: null,
        createdBy: ctx.userId,
      });
    });
    return this.toOrder(o);
  }

  private assertSellable(q: Quote) {
    const p = q.problems[0];
    if (!p) return;
    const name = q.lines.find(
      (l) => l.productId === p.productId && l.variantId === p.variantId,
    )?.name;
    throw new AppError('CONFLICT', name ? `${name}: ${p.text}` : p.text, {
      reason: 'cart',
      problems: q.problems,
    });
  }

  private once(s: ShopDoc, key: string, make: () => Promise<ShopOrderDoc>) {
    return withLock(
      this.redis,
      `lock:shop:order:${s.tenantId}:${key}`,
      async () => (await this.db.for(s.tenantId).shop_orders.findOne({ key })) ?? (await make()),
      { ttlMs: 30_000, waitMs: 15_000 },
    );
  }

  /** Takes the stock of every line, or of none. */
  private async take(tenantId: string, lines: Quote['lines']) {
    const taken: Quote['lines'] = [];
    for (const l of lines) {
      if (await this.move(tenantId, l, -l.qty)) taken.push(l);
      else {
        await this.giveBack(tenantId, taken);
        throw new AppError('CONFLICT', `${l.name} was just sold out. Look at your cart again.`, {
          reason: 'cart',
        });
      }
    }
  }
  private async giveBack(tenantId: string, lines: Quote['lines']) {
    for (const l of lines) await this.move(tenantId, l, l.qty);
  }
  /** False when there is not enough. Things that are not counted always work. */
  private async move(tenantId: string, l: Quote['lines'][number], by: number): Promise<boolean> {
    const t = this.db.for(tenantId);
    const enough = by < 0 ? { $gte: -by } : { $type: 'number' };
    const r = l.variantId
      ? await t.shop_products.updateOne(
          {
            _id: l.productId,
            variants: { $elemMatch: { id: l.variantId, stock: enough } },
          } as never,
          { $inc: { 'variants.$.stock': by, rev: 1 } } as never,
        )
      : await t.shop_products.updateOne({ _id: l.productId, stock: enough } as never, {
          $inc: { stock: by, rev: 1 },
        });
    if (r.modifiedCount) return true;
    return !!(await t.shop_products.countDocuments(
      (l.variantId
        ? { _id: l.productId, variants: { $elemMatch: { id: l.variantId, stock: null } } }
        : { _id: l.productId, stock: null }) as never,
    ));
  }

  private async create(s: ShopDoc, p: Placed): Promise<ShopOrderDoc> {
    const { tenantId } = s;
    const t = this.db.for(tenantId);
    const { quote: q } = p;
    await this.take(tenantId, q.lines);
    let coupon = false;
    try {
      if (q.coupon) {
        const r = await t.shop_coupons.updateOne(
          {
            code: q.coupon,
            active: true,
            $or: [{ maxUses: null }, { $expr: { $lt: ['$used', '$maxUses'] } }],
          } as never,
          { $inc: { used: 1 } },
        );
        if (!r.modifiedCount) throw new AppError('CONFLICT', 'This code was used up');
        coupon = true;
      }
      const now = new Date();
      const customer = {
        name: p.customer.name,
        email: p.customer.email ?? '',
        phone: p.customer.phone ?? '',
        address: p.receive === 'pickup' ? '' : (p.customer.address ?? ''),
      };
      const contact = p.contactId
        ? { id: p.contactId, guess: false }
        : await this.contactFor(tenantId, p.personId, customer, p.createdBy);
      const { orderSeq } = (await t.shops.findOneAndUpdate(
        { _id: s._id },
        { $inc: { orderSeq: 1 } },
        { returnDocument: 'after' },
      ))!;
      const hours = s.settings.cancelUnpaidAfter;
      const by = p.createdBy;
      const o = await t.shop_orders.insertOne({
        number: orderSeq,
        key: p.key,
        currency: q.currency,
        status: 'new',
        paid: 0,
        refunded: 0,
        pay: p.pay,
        receive: p.receive ?? 'delivery',
        lines: q.lines,
        coupon: q.coupon,
        subtotal: q.subtotal,
        discount: q.discount,
        delivery: q.delivery,
        taxes: q.taxes,
        tax: q.tax,
        taxIncluded: q.taxIncluded,
        total: q.total,
        customer,
        note: p.note ?? '',
        tracking: '',
        teamNote: '',
        source: p.source,
        personId: p.personId,
        contactId: contact?.id ?? null,
        contactGuess: contact?.guess ?? false,
        payments: [],
        history: [
          { at: now, text: p.source === 'team' ? 'Order written down' : 'Order placed', by, public: true }, // prettier-ignore
        ],
        return: null,
        payLink: null,
        payCheckAt: null,
        cancelAt:
          p.pay === 'online' && hours && q.total > 0
            ? new Date(now.getTime() + hours * 3_600_000)
            : null,
        completedAt: null,
        invoiceNumber: null,
        invoicedAt: null,
        createdBy: by,
        createdAt: now,
        updatedAt: now,
      });
      void this.afterPlaced(s, o).catch((e) => this.log.warn(`order placed: ${String(e)}`));
      return o;
    } catch (e) {
      await this.giveBack(tenantId, q.lines);
      if (coupon) await t.shop_coupons.updateOne({ code: q.coupon! }, { $inc: { used: -1 } });
      if (dupKey(e)) throw new AppError('CONFLICT', 'Try again');
      throw e;
    }
  }

  private async afterPlaced(s: ShopDoc, o: ShopOrderDoc) {
    await this.changed(o);
    void this.shops.changed(o.tenantId);
    if (o.personId) await this.reach.wrote(o.tenantId, o.personId);
    await this.crmNote(o, `${this.nameOf(o)} was placed: ${itemsText(o)}`);
    this.emit(o, 'order_placed');
    if (o.source === 'shop') {
      const team = await this.access.holders(o.tenantId, 'orders');
      await this.notifications.notifyBusiness(o.tenantId, {
        userIds: team,
        actorId: o.personId ?? 'customer',
        client: { name: o.customer.name, does: 'placed an order' },
        orderId: o._id,
        title: `New order from ${o.customer.name}`,
        preview: `${this.nameOf(o)}: ${itemsText(o)}`,
      });
    }
    const how =
      o.pay === 'transfer'
        ? `\n\n${s.settings.transferText}`
        : o.pay === 'online'
          ? '\n\nPay on the page of your order.'
          : '';
    await this.tell(
      o,
      'placed',
      `We have your order ${o.number}`,
      `${itemsText(o)}. Total ${shopMoney(o.total, o.currency)}, payment: ${PAY_METHOD_LABELS[o.pay]}. We tell you when it moves on.${how}`,
    );
  }

  // ─── who ordered ────────────────────────────────────────────────────────

  /**
   * The CRM contact of a customer. A signed-in person is known for sure; a typed email or phone is
   * only a guess and is shown as one. Somebody new becomes a lead; nobody is added twice.
   */
  private async contactFor(
    tenantId: string,
    personId: string | null,
    c: { name: string; email: string; phone: string },
    by: string | null,
  ): Promise<{ id: string; guess: boolean } | null> {
    if (!(await this.access.allows(tenantId, 'crm'))) return null;
    const t = this.db.for(tenantId);
    const account = personId
      ? await t.external_accounts.findOne({ provider: 'sampconnect', externalUserId: personId })
      : null;
    if (account) {
      const known = await t.crm_contacts.findOne({ inboxClientId: account.clientId });
      if (known) return { id: known._id, guess: false };
    }
    return withLock(this.redis, `lock:shop:contact:${tenantId}:${c.email || c.phone}`, async () => {
      const same = [
        ...(c.email ? [{ emails: c.email }] : []),
        ...(c.phone ? [{ phones: c.phone }] : []),
      ];
      const twin = same.length ? await t.crm_contacts.findOne({ $or: same }) : null;
      if (twin) return { id: twin._id, guess: true };
      const now = new Date();
      const doc = await t.crm_contacts.insertOne({
        kind: 'person',
        name: c.name,
        nameLower: c.name.toLowerCase(),
        title: null,
        companyId: null,
        emails: c.email ? [c.email] : [],
        phones: c.phone ? [c.phone] : [],
        website: null,
        city: null,
        country: null,
        timezone: null,
        source: 'shop',
        sourceDetail: null,
        lifecycle: 'lead',
        ownerId: null,
        tags: [],
        customFields: {},
        // Ordering is not a yes to offers.
        consent: {},
        consentAt: null,
        notes: null,
        inboxClientId: account?.clientId ?? null,
        lastActivityAt: now,
        nextFollowUpAt: null,
        createdBy: by ?? '',
        createdAt: now,
        updatedAt: now,
      });
      await this.tellCrm(tenantId, 'contacts', doc._id);
      this.bus.emit({ tenantId, type: 'contact_added', contactId: doc._id, source: 'shop' });
      return { id: doc._id, guess: false };
    });
  }

  private async tellCrm(tenantId: string, area: 'contacts' | 'activities', id: string) {
    const people = await this.access.holders(tenantId, 'crm');
    this.realtime.toUsers(tenantId, people, 'business:changed', { area, id });
  }
  private async crmNote(o: ShopOrderDoc, text: string) {
    if (!o.contactId) return;
    const now = new Date();
    const t = this.db.for(o.tenantId);
    await t.crm_activities.insertOne({
      kind: 'conversation',
      text,
      contactId: o.contactId,
      dealId: null,
      dueAt: null,
      done: true,
      doneAt: null,
      assigneeId: null,
      actorId: null,
      at: now,
    });
    await t.crm_contacts.updateOne({ _id: o.contactId }, { $set: { lastActivityAt: now } });
    await this.tellCrm(o.tenantId, 'activities', o.contactId);
  }
  /** They paid or got what they ordered: a customer from now on. */
  private async nowCustomer(o: ShopOrderDoc) {
    if (!o.contactId) return;
    const r = await this.db
      .for(o.tenantId)
      .crm_contacts.updateOne(
        { _id: o.contactId, lifecycle: { $ne: 'customer' } },
        { $set: { lifecycle: 'customer', updatedAt: new Date() } },
      );
    if (!r.modifiedCount) return;
    await this.tellCrm(o.tenantId, 'contacts', o.contactId);
    this.bus.emit({
      tenantId: o.tenantId,
      type: 'lifecycle_changed',
      contactId: o.contactId,
      lifecycle: 'customer',
    });
  }

  private nameOf(o: Pick<ShopOrderDoc, 'number' | 'total' | 'currency'>) {
    return `Order ${o.number} (${shopMoney(o.total, o.currency)})`;
  }
  private emit(o: ShopOrderDoc, type: 'order_placed' | 'order_status' | 'order_paid') {
    const contactId = o.contactId ?? (o.personId ? networkContactId(o.personId) : null);
    if (!contactId) return;
    this.bus.emit({
      tenantId: o.tenantId,
      type,
      contactId,
      orderStatus: o.status,
      order: this.nameOf(o),
    });
  }

  private async changed(o: Pick<ShopOrderDoc, 'tenantId' | '_id'>) {
    const people = await this.access.holders(o.tenantId, 'orders');
    this.realtime.toUsers(o.tenantId, people, 'business:changed', { area: 'orders', id: o._id });
  }

  // ─── telling the customer ───────────────────────────────────────────────

  /**
   * About their own order: in their chat with the business on SampConnect when they ordered signed
   * in, else by email. When neither works the order says so, for the team to tell them.
   */
  private async tell(o: ShopOrderDoc, key: string, title: string, text: string) {
    let why = 'no email address';
    if (o.personId)
      try {
        await this.reach.reply(
          o.tenantId,
          o.personId,
          `order:${o._id}:${key}`,
          `${title}\n\n${text}`,
          { links: [{ label: 'See the order', url: this.link(o) }], options: [] },
        );
        return;
      } catch (e) {
        why = (e as Error).message;
      }
    if (o.customer.email)
      try {
        if (await this.mailer.enabled(o.tenantId)) {
          const [tenant, face] = await Promise.all([
            this.db.tenants.findOne({ _id: o.tenantId }),
            this.shops.face(o.tenantId),
          ]);
          const brand = { ...(await this.accountMail.brand(tenant)), organizationName: face.name };
          const d = await this.mailer.deliver(
            o.tenantId,
            renderMail(
              { name: o.customer.name, email: o.customer.email },
              `${title} (${face.name})`,
              brand,
              {
                art: 'confirm-email',
                eyebrow: 'Your order',
                preview: text.slice(0, 140),
                title,
                paragraphs: [`Hello ${o.customer.name},`, ...text.split('\n\n')],
                button: { label: 'See the order', url: this.link(o) },
                note: 'Anybody with this link can see the order. Please keep it to yourself.',
                why: `You get this email because an order was placed at ${face.name} with this address.`,
              },
            ),
            { retry: true, validUntil: new Date(Date.now() + 2 * DAY) },
          );
          if (d.status !== 'failed') return;
          why = d.failureReason ?? 'the email was refused';
        } else why = 'email is not set up';
      } catch (e) {
        why = (e as Error).message;
      }
    await this.note(o, `Could not tell the customer “${title}”: ${why}. Send them the link of the order.`); // prettier-ignore
  }

  /** A line in the history that only the team sees. */
  private async note(o: ShopOrderDoc, text: string, by: string | null = null) {
    await this.db.for(o.tenantId).shop_orders.updateOne({ _id: o._id }, {
      $push: { history: { at: new Date(), text: text.slice(0, 400), by, public: false } },
      $set: { updatedAt: new Date() },
    } as never);
    await this.changed(o);
  }

  // ─── the team's side ────────────────────────────────────────────────────

  private filter(f: OrderFilter) {
    const open = { status: { $in: [...OPEN_ORDER_STATUSES] } };
    switch (f) {
      case 'open':
        return open;
      case 'unpaid':
        return { status: { $ne: 'cancelled' }, $expr: { $lt: ['$paid', '$total'] } };
      case 'returns':
        return { 'return.state': { $in: ['asked', 'accepted'] } };
      case 'all':
        return {};
      default:
        return { status: f };
    }
  }

  async list(ctx: TenantContext, q: Record<string, string | undefined>): Promise<OrderList> {
    const t = this.db.for(ctx.tenantId);
    const f = ORDER_FILTERS.find((x) => x === q.filter) ?? 'open';
    const and: object[] = [this.filter(f)];
    const text = (q.q ?? '').trim().slice(0, 80);
    if (text) {
      const re = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const n = /^#?(\d{1,9})$/.exec(text);
      and.push({
        $or: [
          ...(n ? [{ number: Number(n[1]) }] : []),
          ...['customer.name', 'customer.email', 'customer.phone', 'lines.name', 'lines.sku'].map(
            (k) => ({ [k]: re }),
          ),
        ],
      });
    }
    if (q.contactId) and.push({ contactId: String(q.contactId) });
    const before = Number(q.before);
    if (Number.isInteger(before) && before > 0) and.push({ number: { $lt: before } });
    const [rows, ...counts] = await Promise.all([
      t.shop_orders
        .find({ $and: and } as never, { sort: { number: -1 }, limit: PAGE + 1 })
        .toArray(),
      ...ORDER_FILTERS.map((x) => t.shop_orders.countDocuments(this.filter(x) as never)),
    ]);
    const page = rows.slice(0, PAGE);
    return {
      orders: page.map(rowOf),
      next: rows.length > PAGE ? String(page.at(-1)!.number) : null,
      counts: Object.fromEntries(
        ORDER_FILTERS.map((x, i) => [x, counts[i]]),
      ) as OrderList['counts'],
    };
  }

  private async doc(ctx: TenantContext, id: string) {
    const o = await this.db.for(ctx.tenantId).shop_orders.findOne({ _id: id });
    if (!o) throw notFound('Order');
    return o;
  }
  async get(ctx: TenantContext, id: string) {
    return this.toOrder(await this.doc(ctx, id));
  }

  /** The order as it is now, for the answer of every change. */
  private async fresh(o: Pick<ShopOrderDoc, 'tenantId' | '_id'>) {
    return (await this.db.for(o.tenantId).shop_orders.findOne({ _id: o._id }))!;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Order> {
    const p = parse(OrderUpdateSchema, body);
    const o = await this.doc(ctx, id);
    const set = {
      ...(p.tracking !== undefined ? { tracking: p.tracking } : {}),
      ...(p.teamNote !== undefined ? { teamNote: p.teamNote } : {}),
    };
    if (Object.keys(set).length)
      await this.db
        .for(ctx.tenantId)
        .shop_orders.updateOne({ _id: id }, { $set: { ...set, updatedAt: new Date() } });
    if (p.status && p.status !== o.status)
      await this.setStatus({ ...o, ...set }, p.status, p.message ?? '', ctx.userId);
    else await this.changed(o);
    return this.toOrder(await this.fresh(o));
  }

  /** `by` null: the customer or SampConnect. Only one of two people pressing at once gets through. */
  private async setStatus(
    o: ShopOrderDoc,
    to: OrderStatus,
    message: string,
    by: string | null,
    line = '',
  ) {
    if (!nextOrderStatuses(o.status, o.receive).includes(to))
      throw new AppError(
        'CONFLICT',
        `This order is ${ORDER_STATUS_LABELS[o.status].toLowerCase()} already.`,
      );
    if (to === 'cancelled') await this.closePayPage(o);
    const now = new Date();
    const text = `${line || ORDER_STATUS_LABELS[to]}${message ? `: ${message}` : ''}`;
    const t = this.db.for(o.tenantId);
    const next = await t.shop_orders.findOneAndUpdate(
      { _id: o._id, status: o.status },
      {
        $set: {
          status: to,
          updatedAt: now,
          cancelAt: null,
          ...(to === 'completed' ? { completedAt: now } : {}),
        },
        $push: { history: { at: now, text, by, public: true } },
      } as never,
      { returnDocument: 'after' },
    );
    if (!next) throw new AppError('CONFLICT', 'This order was just changed. Look at it again.');
    if (to === 'cancelled') {
      await this.giveBack(o.tenantId, o.lines);
      if (o.coupon)
        await t.shop_coupons.updateOne(
          { code: o.coupon, used: { $gt: 0 } },
          { $inc: { used: -1 } },
        );
      void this.shops.changed(o.tenantId);
    } else await this.invoice(next);
    if (to === 'completed') {
      for (const l of o.lines)
        await t.shop_products.updateOne({ _id: l.productId }, { $inc: { sold: l.qty } });
      await this.nowCustomer(next);
    }
    if (by)
      await this.audit.record({
        tenantId: o.tenantId,
        actorId: by,
        action: 'shop.order_status',
        target: { type: 'shop_order', id: o._id },
        metadata: { number: o.number, from: o.status, to },
      });
    await this.changed(o);
    await this.crmNote(next, `${this.nameOf(o)}: ${ORDER_STATUS_LABELS[to].toLowerCase()}`);
    this.emit(next, 'order_status');
    const track = to === 'on_the_way' && next.tracking ? ` Tracking: ${next.tracking}` : '';
    const refund =
      to === 'cancelled' && next.paid > next.refunded
        ? ` You paid ${shopMoney(next.paid - next.refunded, o.currency)}; the shop will be in touch about it.`
        : '';
    await this.tell(
      next,
      `status:${to}:${now.getTime()}`,
      `Order ${o.number}: ${ORDER_STATUS_LABELS[to].toLowerCase()}`,
      `${message || itemsText(o)}.`.replace(/([.!?])\.$/, '$1') + track + refund,
    );
  }

  /** Numbers follow each other without gaps: one is only taken by an order that has none. */
  private async invoice(o: ShopOrderDoc) {
    if (o.invoiceNumber) return;
    await withLock(this.redis, `lock:shop:invoice:${o.tenantId}`, async () => {
      const t = this.db.for(o.tenantId);
      const now = await t.shop_orders.findOne({ _id: o._id });
      if (!now || now.invoiceNumber) return;
      const [last] = await t.shop_orders
        .find({ invoiceNumber: { $type: 'number' } } as never, {
          sort: { invoiceNumber: -1 },
          limit: 1,
          projection: { invoiceNumber: 1 },
        })
        .toArray();
      const s = await this.shops.shop(o.tenantId);
      const n = Math.max(last?.invoiceNumber ?? 0, s?.invoiceSeq ?? 0) + 1;
      await t.shop_orders.updateOne(
        { _id: o._id },
        { $set: { invoiceNumber: n, invoicedAt: new Date() } },
      );
      await t.shops.updateOne({}, { $set: { invoiceSeq: n } });
    });
  }

  // ─── money ──────────────────────────────────────────────────────────────

  /** What somebody of the team saw arrive or gave back. Nothing is moved by writing it down. */
  async addPayment(ctx: TenantContext, id: string, body: unknown): Promise<Order> {
    const p = parse(OrderPaymentSchema, body);
    const o = await this.doc(ctx, id);
    const refund = p.kind === 'refund';
    if (refund && !this.shops.isManager(ctx))
      throw forbidden('Only a Business manager can record a refund.');
    await this.book(
      o,
      { id: p.key, kind: p.kind, amount: p.amount, how: p.how, reference: p.reference },
      ctx.userId,
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `shop.${p.kind}_recorded`,
      target: { type: 'shop_order', id },
      metadata: { number: o.number, amount: p.amount, currency: o.currency, how: p.how },
    });
    return this.toOrder(await this.fresh(o));
  }

  /** Each payment counts once (`id`), and never more is given back than was paid. */
  private async book(
    o: ShopOrderDoc,
    p: { id: string; kind: 'payment' | 'refund'; amount: number; how: string; reference: string },
    by: string | null,
  ): Promise<boolean> {
    const refund = p.kind === 'refund';
    const t = this.db.for(o.tenantId);
    const money = shopMoney(p.amount, o.currency);
    const now = new Date();
    const next = await t.shop_orders.findOneAndUpdate(
      {
        _id: o._id,
        'payments.id': { $ne: p.id },
        ...(refund
          ? { $expr: { $lte: [{ $add: ['$refunded', p.amount] }, '$paid'] } }
          : by
            ? { $expr: { $lte: [{ $add: ['$paid', p.amount] }, '$total'] } }
            : {}),
      } as never,
      {
        $inc: { [refund ? 'refunded' : 'paid']: p.amount },
        $set: { updatedAt: now, ...(refund ? {} : { cancelAt: null }) },
        $push: {
          payments: { ...p, at: now, by },
          history: {
            at: now,
            text: refund ? `${money} given back (${p.how})` : `${money} received (${p.how})`,
            by,
            public: true,
          },
        },
      } as never,
      { returnDocument: 'after' },
    );
    if (!next) {
      const cur = await this.fresh(o);
      if (cur.payments.some((x) => x.id === p.id)) return false;
      throw new AppError(
        'CONFLICT',
        refund
          ? `Only ${shopMoney(cur.paid - cur.refunded, o.currency)} can be given back.`
          : `Only ${shopMoney(cur.total - cur.paid, o.currency)} is still to pay.`,
      );
    }
    if (!refund) {
      if (next.status !== 'cancelled') await this.invoice(next);
      if (next.paid - p.amount < next.total && next.paid >= next.total) {
        // Paid another way: the open payment page must not take it again.
        if (by) await this.closePayPage(next);
        await this.nowCustomer(next);
        this.emit(next, 'order_paid');
      }
      await this.crmNote(next, `${money} received for order ${o.number}`);
    } else await this.crmNote(next, `${money} given back for order ${o.number}`);
    await this.changed(o);
    if (!by || refund)
      await this.tell(
        next,
        `money:${p.id}`,
        refund ? `${money} was given back` : `We received ${money}`,
        refund ? `For order ${o.number}, by ${p.how}.` : `For order ${o.number}. Thank you.`,
      );
    return true;
  }

  /** The page of the business's payment service for what is still to pay. */
  async payOnline(token: string, ip: string): Promise<{ url: string }> {
    const seen = await this.byToken(token, ip);
    return withLock(
      this.redis,
      `lock:shop:pay:${seen._id}`,
      async () => {
        const o = await this.checkPayPage(await this.fresh(seen));
        const due = o.total - o.paid;
        if (o.status === 'cancelled' || due <= 0)
          throw new AppError('CONFLICT', due <= 0 ? 'This order is paid.' : 'This order was cancelled.'); // prettier-ignore
        const g = await this.shops.paysWith(o.tenantId);
        const on = g ? await this.shops.gateway(o.tenantId, g) : null;
        if (!g || !on)
          throw new AppError('CONFLICT', 'Paying online is not possible now. Ask the shop.');
        const l = o.payLink;
        if (
          l &&
          l.gateway === g &&
          l.amount === due &&
          l.expiresAt.getTime() > Date.now() + 600_000
        )
          return { url: l.url };
        if (l && (await this.shops.gateway(o.tenantId, l.gateway))) {
          // Two open pages could both be paid.
          await this.closePayPage(o);
          if ((await this.fresh(o)).payLink)
            throw new AppError(
              'CONFLICT',
              'A payment is still being checked. Try again in a few minutes.',
            );
        }
        const face = await this.shops.face(o.tenantId);
        const expiresAt = new Date(Date.now() + PAY_PAGE_MS);
        const made = await on.client.create({
          orderId: o._id,
          attempt: Date.now().toString(36),
          title: `Order ${o.number}, ${face.name}`.slice(0, 200),
          amount: due,
          currency: o.currency,
          customer: o.customer,
          returnUrl: `${this.link(o)}?paid=1`,
          expiresAt,
        });
        await this.db.for(o.tenantId).shop_orders.updateOne(
          { _id: o._id },
          {
            $set: {
              payLink: { gateway: g, ...made, amount: due, expiresAt },
              payCheckAt: new Date(Date.now() + 2 * 60_000),
            },
          },
        );
        return { url: made.url };
      },
      { ttlMs: 60_000, waitMs: 20_000 },
    );
  }

  /** The customer came back from the payment page: is it paid? */
  async check(token: string, ip: string): Promise<PublicOrder> {
    const o = await this.byToken(token, ip);
    return this.toPublic(await this.checkPayPage(o));
  }

  /** Asks the payment service about the open page and writes down what was paid, once. */
  private async checkPayPage(o: ShopOrderDoc): Promise<ShopOrderDoc> {
    const l = o.payLink;
    const on = l ? await this.shops.gateway(o.tenantId, l.gateway) : null;
    if (!l || !on) return o;
    const r = await on.client.look(l.id);
    if (r.reference) {
      if (r.currency.toUpperCase() !== o.currency)
        await this.note(o, `${r.how} says something was paid in ${r.currency}. Look there: ${r.reference}`); // prettier-ignore
      else
        await this.book(
          o,
          {
            // One page is paid once, whatever the service calls the payment.
            id: l.id,
            kind: 'payment',
            amount: r.amount,
            how: r.how,
            reference: r.reference,
          },
          null,
        );
      const now = await this.fresh(o);
      if (now.status === 'cancelled' || now.paid > now.total)
        await this.needsRefund(now, r.reference);
    }
    if (r.over)
      await this.db
        .for(o.tenantId)
        .shop_orders.updateOne(
          { _id: o._id, 'payLink.id': l.id },
          { $set: { payLink: null, payCheckAt: null } },
        );
    return this.fresh(o);
  }

  private async needsRefund(o: ShopOrderDoc, reference: string) {
    const text =
      o.status === 'cancelled' ? 'was paid after it was cancelled' : 'was paid more than once';
    await this.note(o, `This order ${text}. Give the money back in your payment service (${reference}).`); // prettier-ignore
    await this.notifications.notifyBusiness(o.tenantId, {
      userIds: await this.access.holders(o.tenantId, 'orders'),
      actorId: o.personId ?? 'customer',
      client: { name: `Order ${o.number}`, does: text },
      orderId: o._id,
      title: `Order ${o.number} ${text}`,
      preview: 'Give the money back in your payment service',
    });
  }

  /** Nobody can pay on the open page any more. What was paid before that still counts. */
  private async closePayPage(o: ShopOrderDoc) {
    const l = o.payLink;
    const on = l ? await this.shops.gateway(o.tenantId, l.gateway) : null;
    if (!l) return;
    if (on) {
      // Refused when it was paid or is over already; asking tells which.
      await on.client.close(l.id).catch(() => undefined);
      await this.checkPayPage(o).catch((e) => this.log.warn(`payment page: ${String(e)}`));
    }
  }

  /** The payment service says something happened on one of its pages. */
  async webhook(
    gateway: string,
    shopId: string,
    raw: Buffer | undefined,
    headers: Record<string, unknown>,
  ) {
    const g = PAY_GATEWAYS.find((x) => x === gateway);
    const s = g ? await this.db.unscoped.shops.findOne({ _id: String(shopId).slice(0, 64) }) : null;
    const on = g && s ? await this.shops.gateway(s.tenantId, g) : null;
    if (!g || !s || !on?.webhookSecret || !raw || !gatewaySigned(g, on.webhookSecret, raw, headers))
      throw forbidden('Bad signature');
    const id = gatewayPageId(g, raw);
    const o = id
      ? await this.db
          .for(s.tenantId)
          .shop_orders.findOne({ 'payLink.id': id, 'payLink.gateway': g } as never)
      : null;
    if (o) await this.checkPayPage(o);
    return { ok: true as const };
  }

  // ─── the customer's side ────────────────────────────────────────────────

  async see(token: string, ip: string): Promise<PublicOrder> {
    return this.toPublic(await this.byToken(token, ip));
  }

  async cancelByCustomer(token: string, ip: string): Promise<PublicOrder> {
    const seen = await this.byToken(token, ip);
    if (seen.status === 'new') await this.closePayPage(seen);
    const o = await this.fresh(seen);
    if (o.paid > 0)
      throw new AppError('CONFLICT', 'This order is paid already. Please write to the shop.');
    if (o.status !== 'new')
      throw new AppError('CONFLICT', 'The shop is working on it already. Please write to them.');
    await this.setStatus(o, 'cancelled', '', null, 'Cancelled by the customer');
    await this.notifications.notifyBusiness(o.tenantId, {
      userIds: await this.access.holders(o.tenantId, 'orders'),
      actorId: o.personId ?? 'customer',
      client: { name: o.customer.name, does: 'cancelled an order' },
      orderId: o._id,
      title: `${o.customer.name} cancelled order ${o.number}`,
      preview: itemsText(o),
    });
    return this.toPublic(await this.fresh(o));
  }

  private canReturn(o: ShopOrderDoc, days: number) {
    return (
      o.status === 'completed' &&
      !o.return &&
      days > 0 &&
      Date.now() - (o.completedAt ?? o.updatedAt).getTime() < days * DAY
    );
  }

  async askReturn(token: string, body: unknown, ip: string): Promise<PublicOrder> {
    const { reason } = parse(AskReturnSchema, body);
    const o = await this.byToken(token, ip);
    const s = await this.shops.shop(o.tenantId);
    if (!s || !this.canReturn(o, s.settings.returnDays))
      throw new AppError('CONFLICT', 'A return is not possible for this order. Write to the shop.');
    const now = new Date();
    const r = await this.db.for(o.tenantId).shop_orders.updateOne({ _id: o._id, return: null }, {
      $set: { return: { state: 'asked', reason, at: now }, updatedAt: now },
      $push: { history: { at: now, text: `Return asked: ${reason}`, by: null, public: true } },
    } as never);
    if (r.modifiedCount) {
      await this.changed(o);
      await this.notifications.notifyBusiness(o.tenantId, {
        userIds: await this.access.holders(o.tenantId, 'orders'),
        actorId: o.personId ?? 'customer',
        client: { name: o.customer.name, does: 'wants to return an order' },
        orderId: o._id,
        title: `Return asked for order ${o.number}`,
        preview: reason,
      });
    }
    return this.toPublic(await this.fresh(o));
  }

  async answerReturn(ctx: TenantContext, id: string, body: unknown): Promise<Order> {
    const p = parse(OrderReturnSchema, body);
    const o = await this.doc(ctx, id);
    const from = p.state === 'received' ? ['accepted'] : ['asked'];
    const now = new Date();
    const text = `${RETURN_STATE_LABELS[p.state]}${p.message ? `: ${p.message}` : ''}`;
    const next = await this.db.for(ctx.tenantId).shop_orders.findOneAndUpdate(
      { _id: id, 'return.state': { $in: from } } as never,
      {
        $set: { 'return.state': p.state, updatedAt: now },
        $push: { history: { at: now, text, by: ctx.userId, public: true } },
      } as never,
      { returnDocument: 'after' },
    );
    if (!next) throw new AppError('CONFLICT', 'This return was answered already.');
    if (p.state === 'received' && p.restock) {
      await this.giveBack(ctx.tenantId, o.lines);
      void this.shops.changed(ctx.tenantId);
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'shop.order_return',
      target: { type: 'shop_order', id },
      metadata: { number: o.number, state: p.state, restock: p.restock },
    });
    await this.changed(o);
    await this.tell(
      next,
      `return:${p.state}`,
      `Order ${o.number}: ${RETURN_STATE_LABELS[p.state].toLowerCase()}`,
      p.message || itemsText(o),
    );
    return this.toOrder(await this.fresh(o));
  }

  /** Orders the signed-in person placed, in every shop. */
  async mine(ctx: TenantContext): Promise<{ orders: MyOrder[] }> {
    const personId = await this.reach.personOf(ctx);
    const rows = await this.db.unscoped.shop_orders
      .find({ personId }, { sort: { createdAt: -1 }, limit: 100 })
      .toArray();
    const names = new Map<string, string>();
    for (const id of new Set(rows.map((o) => o.tenantId)))
      if (await this.access.allows(id, 'orders')) names.set(id, (await this.shops.face(id)).name);
    return {
      orders: rows.flatMap((o) =>
        names.has(o.tenantId)
          ? [
              {
                number: o.number,
                currency: o.currency,
                status: o.status,
                payment: paymentState(o.total, o.paid, o.refunded),
                total: o.total,
                createdAt: o.createdAt.toISOString(),
                shopName: names.get(o.tenantId)!,
                summary: itemsText(o),
                link: this.link(o),
              },
            ]
          : [],
      ),
    };
  }

  // ─── numbers and export ─────────────────────────────────────────────────

  async numbers(ctx: TenantContext, days: number): Promise<OrderNumbers> {
    const n = [7, 30, 90, 365].includes(days) ? days : 30;
    const t = this.db.for(ctx.tenantId);
    const currency = (await this.shops.shop(ctx.tenantId))?.settings.currency ?? 'INR';
    const since = new Date(Date.now() - n * DAY);
    const [[sum], [money], [due], top] = await Promise.all([
      t.shop_orders
        .aggregate<{ orders: number; value: number; cancelled: number }>([
          { $match: { currency, createdAt: { $gte: since } } },
          {
            $group: {
              _id: null,
              orders: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, 1] } },
              value: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, '$total'] } },
              cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      t.shop_orders
        .aggregate<{ n: number }>([
          { $match: { currency, 'payments.at': { $gte: since } } },
          { $unwind: '$payments' },
          { $match: { 'payments.at': { $gte: since } } },
          {
            $group: {
              _id: null,
              n: {
                $sum: {
                  $cond: [
                    { $eq: ['$payments.kind', 'refund'] },
                    { $multiply: ['$payments.amount', -1] },
                    '$payments.amount',
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
      t.shop_orders
        .aggregate<{ n: number }>([
          {
            $match: {
              currency,
              status: { $ne: 'cancelled' },
              $expr: { $lt: ['$paid', '$total'] },
            },
          },
          { $group: { _id: null, n: { $sum: { $subtract: ['$total', '$paid'] } } } },
        ])
        .toArray(),
      t.shop_orders
        .aggregate<{ _id: string; qty: number; value: number }>([
          { $match: { currency, createdAt: { $gte: since }, status: { $ne: 'cancelled' } } },
          { $unwind: '$lines' },
          {
            $group: {
              _id: '$lines.name',
              qty: { $sum: '$lines.qty' },
              value: { $sum: { $multiply: ['$lines.qty', '$lines.unit'] } },
            },
          },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 5 },
        ])
        .toArray(),
    ]);
    const orders = sum?.orders ?? 0;
    return {
      currency,
      days: n,
      orders,
      received: money?.n ?? 0,
      average: orders ? Math.round(sum!.value / orders) : 0,
      cancelled: sum?.cancelled ?? 0,
      toCollect: due?.n ?? 0,
      top: top.map((x) => ({ name: x._id, qty: x.qty, value: x.value })),
    };
  }

  async export(ctx: TenantContext): Promise<string> {
    if (!this.shops.isManager(ctx)) throw forbidden('Only a Business manager can export orders.');
    const rows = await this.db
      .for(ctx.tenantId)
      .shop_orders.find({}, { sort: { number: -1 }, limit: 20_000 })
      .toArray();
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'shop.orders_exported',
      target: { type: 'shop', id: ctx.tenantId },
      metadata: { orders: rows.length },
    });
    const major = (n: number, cur: string) => n / 10 ** digits(cur);
    return csv(
      ['Order', 'Invoice', 'Date', 'Status', 'Customer', 'Email', 'Phone', 'Address', 'Items', 'Currency', 'Goods', 'Discount', 'Delivery', 'Tax', 'Total', 'Paid', 'Given back'], // prettier-ignore
      rows.map((o) => [
        o.number,
        o.invoiceNumber ?? '',
        o.createdAt.toISOString(),
        ORDER_STATUS_LABELS[o.status],
        o.customer.name,
        o.customer.email,
        o.customer.phone,
        o.customer.address,
        o.lines.map((l) => `${l.qty} x ${l.name}${l.variant ? ` (${l.variant})` : ''}`).join('; '),
        o.currency,
        ...[o.subtotal, o.discount, o.delivery, o.tax, o.total, o.paid, o.refunded].map((n) =>
          major(n, o.currency),
        ),
      ]),
    );
  }

  // ─── by itself ──────────────────────────────────────────────────────────

  /** Open payment pages are asked again, less and less often; unpaid orders end in time. */
  async sweep(now = new Date()) {
    const pages = await this.db.unscoped.shop_orders
      .find({ payCheckAt: { $lte: now } }, { limit: 50, sort: { payCheckAt: 1 } })
      .toArray();
    for (const o of pages) {
      const l = o.payLink;
      const age = l ? now.getTime() - (l.expiresAt.getTime() - PAY_PAGE_MS) : 0;
      // Two days after it closed nothing more comes (a bank can take that long).
      const next = l && now.getTime() < l.expiresAt.getTime() + 2 * DAY ? new Date(now.getTime() + Math.min(Math.max(age, 2 * 60_000), 3 * 3_600_000)) : null; // prettier-ignore
      await this.db
        .for(o.tenantId)
        .shop_orders.updateOne({ _id: o._id }, { $set: { payCheckAt: next } });
      await this.checkPayPage(o).catch((e) => this.log.warn(`payment page: ${String(e)}`));
    }
    const late = await this.db.unscoped.shop_orders
      .find({ cancelAt: { $lte: now } }, { limit: 50 })
      .toArray();
    for (const o of late) {
      const t = this.db.for(o.tenantId);
      await t.shop_orders.updateOne(
        { _id: o._id },
        { $set: { cancelAt: new Date(now.getTime() + 3_600_000) } },
      );
      try {
        if (o.payLink) await this.closePayPage(o);
        const cur = await this.fresh(o);
        // The team took it on, or money came: it stays.
        if (cur.status !== 'new' || cur.paid > 0)
          await t.shop_orders.updateOne({ _id: o._id }, { $set: { cancelAt: null } });
        // The service did not answer about the page: ask again in an hour.
        else if (!cur.payLink)
          await this.setStatus(cur, 'cancelled', '', null, 'Cancelled: it was not paid in time');
      } catch (e) {
        this.log.warn(`unpaid order: ${String(e)}`);
      }
    }
  }

  // ─── shapes ─────────────────────────────────────────────────────────────

  private base(o: ShopOrderDoc): OrderBase {
    return {
      id: o._id,
      number: o.number,
      currency: o.currency,
      status: o.status,
      payment: paymentState(o.total, o.paid, o.refunded),
      paid: o.paid,
      refunded: o.refunded,
      due: o.status === 'cancelled' ? 0 : Math.max(0, o.total - o.paid),
      pay: o.pay,
      receive: o.receive,
      lines: o.lines,
      coupon: o.coupon,
      subtotal: o.subtotal,
      discount: o.discount,
      delivery: o.delivery,
      taxes: o.taxes,
      tax: o.tax,
      taxIncluded: o.taxIncluded,
      total: o.total,
      customer: o.customer,
      note: o.note,
      tracking: o.tracking,
      return: o.return ? { ...o.return, at: o.return.at.toISOString() } : null,
      invoiceNumber: o.invoiceNumber,
      invoicedAt: o.invoicedAt?.toISOString() ?? null,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    };
  }

  private async toOrder(o: ShopOrderDoc): Promise<Order> {
    const t = this.db.for(o.tenantId);
    const ids = [...o.history, ...o.payments].flatMap((x) => (x.by ? [x.by] : []));
    const [users, contact] = await Promise.all([
      t.users
        .find({ _id: { $in: [...new Set(ids)] } }, { projection: { displayName: 1 } })
        .toArray(),
      o.contactId ? t.crm_contacts.findOne({ _id: o.contactId }) : null,
    ]);
    const name = (id: string | null) =>
      id ? (users.find((u) => u._id === id)?.displayName ?? 'Somebody') : null;
    return {
      ...this.base(o),
      source: o.source,
      link: this.link(o),
      signedIn: !!o.personId,
      contactId: contact?._id ?? null,
      contactName: contact?.name ?? null,
      contactGuess: o.contactGuess,
      teamNote: o.teamNote,
      payments: o.payments.map((p) => ({
        id: p.id,
        kind: p.kind,
        amount: p.amount,
        how: p.how,
        reference: p.reference,
        at: p.at.toISOString(),
        byName: name(p.by),
      })),
      history: o.history.map((h) => ({
        at: h.at.toISOString(),
        text: h.text,
        byName: name(h.by),
      })),
      next: nextOrderStatuses(o.status, o.receive),
    };
  }

  private async toPublic(o: ShopOrderDoc): Promise<PublicOrder> {
    const [s, face, gateway] = await Promise.all([
      this.shops.shop(o.tenantId),
      this.shops.face(o.tenantId),
      this.shops.paysWith(o.tenantId),
    ]);
    const c = s!.settings;
    return {
      ...this.base(o),
      shop: {
        slug: s!.slug,
        ...face,
        title: c.title,
        color: c.color,
        taxName: c.taxName,
        taxNumber: c.taxNumber,
        transferText: o.pay === 'transfer' && o.status !== 'cancelled' ? c.transferText : '',
        open: c.open,
      },
      history: o.history
        .filter((h) => h.public)
        .map((h) => ({ at: h.at.toISOString(), text: h.text, byName: null })),
      canCancel: o.status === 'new' && o.paid === 0,
      canReturn: this.canReturn(o, c.returnDays),
      canPayOnline: !!gateway && o.status !== 'cancelled' && o.total > o.paid && o.pay === 'online',
    };
  }
}

const digits = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

const rowOf = (o: ShopOrderDoc): OrderRow => ({
  id: o._id,
  number: o.number,
  currency: o.currency,
  status: o.status,
  payment: paymentState(o.total, o.paid, o.refunded),
  total: o.total,
  receive: o.receive,
  return: o.return ? { ...o.return, at: o.return.at.toISOString() } : null,
  createdAt: o.createdAt.toISOString(),
  updatedAt: o.updatedAt.toISOString(),
  customerName: o.customer.name,
  items: o.lines.reduce((n, l) => n + l.qty, 0),
  summary: itemsText(o),
});
