import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CouponSchema,
  LOW_STOCK,
  NEW_PRODUCT_DAYS,
  PAY_GATEWAYS,
  PRODUCT_PICTURE_BYTES,
  PRODUCT_PICTURE_TYPES,
  ProductPatchSchema,
  ProductSaveSchema,
  QuoteSchema,
  ShopCollectionsSchema,
  ShopSettingsSchema,
  couponDiscount,
  currencyDigits,
  orderTotals,
  shopMoney,
  tenantCan,
  type Coupon,
  type OrderLine,
  type PayGateway,
  type Product,
  type PublicProduct,
  type PublicShop,
  type Quote,
  type ShopHome,
  type UploadTicket,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AttachmentsService } from '../../attachments/attachments.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { BrandingService } from '../../branding/branding.service.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { ShopCouponDoc, ShopDoc, ShopProductDoc } from '../../database/documents.js';
import { TenantDb, newId } from '../../database/tenant-db.js';
import { IntegrationSettingsService } from '../../integration-settings/integration-settings.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { withLock } from '../../redis/lock.js';
import { BusinessAccessService } from '../business-access.service.js';
import { SHOP_PROVIDERS, gatewayClient, type GatewayClient } from './shop-gateways.js';

const pictureScope = (tenantId: string) => `shop:${tenantId}`;
const PictureUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.enum(PRODUCT_PICTURE_TYPES, 'Use a JPEG, PNG or WebP picture'),
  sizeBytes: z.number().int().min(1).max(PRODUCT_PICTURE_BYTES, 'Pictures can be up to 8 MB'),
  width: z.number().int().min(1).max(50_000).optional(),
  height: z.number().int().min(1).max(50_000).optional(),
});
const dupKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/** The stock a line takes from: of the choice, else of the product. */
export const stockOf = (p: Pick<ShopProductDoc, 'stock' | 'variants'>, variantId: string | null) =>
  variantId ? (p.variants.find((v) => v.id === variantId)?.stock ?? null) : p.stock;

/**
 * Business → Catalogue & Shop (docs/shop.md): products and services, collections, coupons, the
 * shop's settings, and what anybody with its link may see. Prices are always worked out here.
 */
@Injectable()
export class ShopService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly attachments: AttachmentsService,
    private readonly settings: IntegrationSettingsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    for (const g of PAY_GATEWAYS)
      this.settings.register(SHOP_PROVIDERS[g], {
        test: async (v) => {
          const c = gatewayClient(g, v);
          return c
            ? { ok: true, message: await c.test() }
            : { ok: false, message: 'Enter the keys first' };
        },
      });
  }

  get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  isManager(ctx: TenantContext) {
    return ctx.role === 'owner' || tenantCan(ctx, 'business.manage');
  }
  private assertManager(ctx: TenantContext) {
    if (!this.isManager(ctx)) throw forbidden('Only a Business manager can change this.');
  }

  async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'catalog');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'shop',
      ...(id ? { id } : {}),
    });
  }
  private async record(ctx: TenantContext, action: string, id: string, name: string) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `shop.${action}`,
      target: { type: 'shop', id },
      metadata: { name },
    });
    await this.changed(ctx.tenantId, id);
  }

  // ─── paying online ──────────────────────────────────────────────────────

  /** The business's own payment service, when it is connected and allowed. */
  async gateway(
    tenantId: string,
    g: PayGateway,
  ): Promise<{ client: GatewayClient; webhookSecret: string | null } | null> {
    const s = await this.settings.get(tenantId, SHOP_PROVIDERS[g].id).catch(() => null);
    if (!s?.enabled || s.source !== 'tenant') return null;
    const client = gatewayClient(g, s.values);
    return client
      ? { client, webhookSecret: s.values.webhookSecret ? String(s.values.webhookSecret) : null }
      : null;
  }
  async gateways(tenantId: string): Promise<PayGateway[]> {
    const on = await Promise.all(PAY_GATEWAYS.map((g) => this.gateway(tenantId, g)));
    return PAY_GATEWAYS.filter((_, i) => on[i]);
  }
  /** What new payments go through: the first connected one, unless SampConnect switched it off. */
  async paysWith(tenantId: string): Promise<PayGateway | null> {
    const { onlinePayments } = await this.access.supportLimits(tenantId);
    return onlinePayments ? ((await this.gateways(tenantId))[0] ?? null) : null;
  }

  // ─── the team's side ────────────────────────────────────────────────────

  async shop(tenantId: string): Promise<ShopDoc | null> {
    return this.db.for(tenantId).shops.findOne({});
  }

  /** The workspace's shop, made with its defaults the first time (closed until it is opened). */
  private async ensure(ctx: TenantContext): Promise<ShopDoc> {
    const found = await this.shop(ctx.tenantId);
    if (found) return found;
    const tenant = await this.db.tenants.findOne(
      { _id: ctx.tenantId },
      { projection: { slug: 1, name: 1 } },
    );
    const base =
      (tenant?.slug ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 30)
        .replace(/^-+|-+$/g, '') || 'shop';
    for (let i = 0; i < 5; i++) {
      const slug = i || base.length < 3 || base === 'order' ? `${base}-${newId().slice(-6)}` : base;
      const { slug: _, ...settings } = ShopSettingsSchema.parse({ slug });
      try {
        return await this.db.for(ctx.tenantId).shops.insertOne({
          slug,
          settings,
          collections: [],
          orderSeq: 0,
          invoiceSeq: 0,
          updatedBy: ctx.userId,
          updatedAt: new Date(0),
        });
      } catch (e) {
        if (!dupKey(e)) throw e;
        const now = await this.shop(ctx.tenantId);
        if (now) return now;
      }
    }
    throw new AppError('CONFLICT', 'Try again');
  }

  async home(ctx: TenantContext): Promise<ShopHome> {
    const s = await this.ensure(ctx);
    const t = this.db.for(ctx.tenantId);
    const [products, coupons, limits, gateways] = await Promise.all([
      t.shop_products.find({}, { sort: { createdAt: -1 } }).toArray(),
      t.shop_coupons.find({}, { sort: { createdAt: -1 }, limit: 500 }).toArray(),
      this.access.supportLimits(ctx.tenantId),
      this.gateways(ctx.tenantId),
    ]);
    const urls = await this.pictures(ctx.tenantId, products);
    return {
      settings: { ...s.settings, slug: s.slug },
      ready: s.updatedAt.getTime() > 0,
      url: `${this.web}/shop/${s.slug}`,
      id: s._id,
      collections: s.collections,
      products: products.map((p) => this.product(p, s, urls)),
      coupons: coupons.map(couponOf),
      maxProducts: limits.maxProducts,
      onlineAllowed: limits.onlinePayments,
      gateways,
      canManage: this.isManager(ctx),
    };
  }

  private async pictures(tenantId: string, products: ShopProductDoc[]) {
    const map = await this.attachments.stableSignedUrls(
      tenantId,
      products.flatMap((p) => p.pictures),
    );
    return new Map([...map].map(([id, x]) => [id, x.url]));
  }

  private product(p: ShopProductDoc, s: ShopDoc, urls: Map<string, string>): Product {
    return {
      id: p._id,
      kind: p.kind,
      name: p.name,
      description: p.description,
      sku: p.sku,
      price: p.price,
      wasPrice: p.wasPrice,
      taxRate: p.taxRate,
      stock: p.stock,
      variants: p.variants,
      pictures: p.pictures.map((id) => ({ id, url: urls.get(id) ?? '' })),
      videoUrl: p.videoUrl,
      collectionIds: p.collectionIds,
      featured: p.featured,
      state: p.state,
      url: `${this.web}/shop/${s.slug}?item=${p._id}`,
      sold: p.sold,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  async saveSettings(ctx: TenantContext, body: unknown): Promise<ShopHome> {
    this.assertManager(ctx);
    const { slug, ...settings } = parse(ShopSettingsSchema, body);
    const s = await this.ensure(ctx);
    const t = this.db.for(ctx.tenantId);
    if (
      settings.currency !== s.settings.currency &&
      currencyDigits(settings.currency) !== currencyDigits(s.settings.currency) &&
      (await t.shop_products.countDocuments({}))
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'The prices you have can’t be read in this currency. Remove the products first.',
      );
    if (settings.pay.includes('online') && !(await this.paysWith(ctx.tenantId)))
      throw new AppError(
        'VALIDATION_FAILED',
        'To take payments online, connect Razorpay or Stripe in Settings → Integrations first.',
      );
    if (settings.pay.includes('transfer') && !settings.transferText)
      throw new AppError(
        'VALIDATION_FAILED',
        'Write where to transfer the money, for example your UPI ID.',
      );
    try {
      await t.shops.updateOne(
        { _id: s._id },
        { $set: { slug, settings, updatedAt: new Date(), updatedBy: ctx.userId } },
      );
    } catch (e) {
      if (dupKey(e))
        throw new AppError('CONFLICT', 'Another shop has this address. Choose another one.');
      throw e;
    }
    await this.record(ctx, 'settings_changed', s._id, slug);
    return this.home(ctx);
  }

  async saveCollections(ctx: TenantContext, body: unknown): Promise<ShopHome> {
    const input = parse(ShopCollectionsSchema, body).collections;
    const s = await this.ensure(ctx);
    const known = new Set(s.collections.map((c) => c.id));
    const collections = input.map((c) => ({
      id: c.id && known.has(c.id) ? c.id : newId(),
      name: c.name,
    }));
    const t = this.db.for(ctx.tenantId);
    await t.shops.updateOne({ _id: s._id }, { $set: { collections } });
    const gone = s.collections.filter((c) => !collections.some((x) => x.id === c.id));
    if (gone.length)
      await t.shop_products.updateMany({ collectionIds: { $in: gone.map((c) => c.id) } }, {
        $pull: { collectionIds: { $in: gone.map((c) => c.id) } },
        $inc: { rev: 1 },
      } as never);
    await this.record(ctx, 'collections_changed', s._id, `${collections.length}`);
    return this.home(ctx);
  }

  async upload(ctx: TenantContext, body: unknown): Promise<UploadTicket> {
    return this.attachments.createScopedUpload(
      ctx,
      pictureScope(ctx.tenantId),
      parse(PictureUploadSchema, body),
    );
  }
  private async assertPictures(tenantId: string, ids: string[]) {
    if (!ids.length) return;
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'The same picture is there twice');
    const ok = await this.db.for(tenantId).attachments.countDocuments({
      _id: { $in: ids },
      conversationId: pictureScope(tenantId),
      status: 'ready',
      deletedAt: null,
    });
    if (ok !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'A picture isn’t ready. Add it again.');
  }

  private checked(body: unknown, s: ShopDoc) {
    const p = parse(ProductSaveSchema, body);
    if (p.wasPrice !== null && p.wasPrice <= p.price)
      throw new AppError('VALIDATION_FAILED', 'The old price must be higher than the price.');
    const names = p.variants.map((v) => v.name.toLowerCase());
    if (new Set(names).size !== names.length)
      throw new AppError('VALIDATION_FAILED', 'Two choices have the same name.');
    const known = new Set(s.collections.map((c) => c.id));
    return { ...p, collectionIds: [...new Set(p.collectionIds)].filter((c) => known.has(c)) };
  }

  async createProduct(ctx: TenantContext, body: unknown): Promise<Product> {
    const s = await this.ensure(ctx);
    const { seen: _, ...p } = this.checked(body, s);
    await this.assertPictures(ctx.tenantId, p.pictures);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const doc = await withLock(this.redis, `lock:shop:new:${ctx.tenantId}`, async () => {
      const { maxProducts } = await this.access.supportLimits(ctx.tenantId);
      if (maxProducts !== null && (await t.shop_products.countDocuments({})) >= maxProducts)
        throw new AppError(
          'CONFLICT',
          `Your workspace can have ${maxProducts} products and services. Ask SampConnect for more.`,
          { reason: 'limit', limit: 'maxProducts', max: maxProducts },
        );
      return t.shop_products.insertOne({
        ...p,
        variants: p.variants.map((v) => ({ ...v, id: newId() })),
        sold: 0,
        rev: 1,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });
    });
    await this.record(ctx, 'product_added', doc._id, doc.name);
    return this.product(doc, s, await this.pictures(ctx.tenantId, [doc]));
  }

  async saveProduct(ctx: TenantContext, id: string, body: unknown): Promise<Product> {
    const s = await this.ensure(ctx);
    const { seen, ...p } = this.checked(body, s);
    const t = this.db.for(ctx.tenantId);
    for (let i = 0; i < 6; i++) {
      const cur = await t.shop_products.findOne({ _id: id });
      if (!cur) throw notFound('Product');
      if (!i)
        await this.assertPictures(
          ctx.tenantId,
          p.pictures.filter((x) => !cur.pictures.includes(x)),
        );
      const count = (key: string, wanted: number | null, now: number | null) =>
        key in seen && seen[key] === wanted ? now : wanted;
      const set = {
        ...p,
        stock: count('', p.stock, cur.stock),
        variants: p.variants.map((v) => {
          const old = cur.variants.find((x) => x.id === v.id);
          return old
            ? { ...v, id: old.id, stock: count(old.id, v.stock, old.stock) }
            : { ...v, id: newId() };
        }),
        updatedAt: new Date(),
      };
      const doc = await t.shop_products.findOneAndUpdate(
        { _id: id, rev: cur.rev },
        { $set: set, $inc: { rev: 1 } },
        { returnDocument: 'after' },
      );
      if (!doc) continue; // sold in between
      await this.record(ctx, 'product_changed', id, doc.name);
      return this.product(doc, s, await this.pictures(ctx.tenantId, [doc]));
    }
    throw new AppError('CONFLICT', 'This product is changing right now. Try again.');
  }

  async patchProduct(ctx: TenantContext, id: string, body: unknown): Promise<Product> {
    const { stock, ...rest } = parse(ProductPatchSchema, body);
    const s = await this.ensure(ctx);
    const t = this.db.for(ctx.tenantId);
    const cur = await t.shop_products.findOne({ _id: id });
    if (!cur) throw notFound('Product');
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) set[k] = v;
    if (rest.price !== undefined && cur.wasPrice !== null && cur.wasPrice <= rest.price)
      set.wasPrice = null;
    if (stock?.variantId && !cur.variants.some((v) => v.id === stock.variantId))
      throw notFound('Choice');
    if (stock) set[stock.variantId ? 'variants.$.stock' : 'stock'] = stock.count;
    const doc = await t.shop_products.findOneAndUpdate(
      { _id: id, ...(stock?.variantId ? { 'variants.id': stock.variantId } : {}) } as never,
      { $set: set, $inc: { rev: 1 } } as never,
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Product');
    await this.record(ctx, 'product_changed', id, doc.name);
    return this.product(doc, s, await this.pictures(ctx.tenantId, [doc]));
  }

  /** Orders keep their own copy of what was bought. */
  async deleteProduct(ctx: TenantContext, id: string) {
    const t = this.db.for(ctx.tenantId);
    const p = await t.shop_products.findOne({ _id: id });
    if (!p) throw notFound('Product');
    await t.shop_products.deleteMany({ _id: id });
    await this.record(ctx, 'product_deleted', id, p.name);
    return { deleted: true as const };
  }

  // ─── coupons ────────────────────────────────────────────────────────────

  async saveCoupon(ctx: TenantContext, id: string | null, body: unknown): Promise<Coupon> {
    this.assertManager(ctx);
    const c = parse(CouponSchema, body);
    const t = this.db.for(ctx.tenantId);
    try {
      const doc = id
        ? await t.shop_coupons.findOneAndUpdate(
            { _id: id },
            { $set: c },
            { returnDocument: 'after' },
          )
        : await t.shop_coupons.insertOne({
            ...c,
            used: 0,
            createdBy: ctx.userId,
            createdAt: new Date(),
          });
      if (!doc) throw notFound('Coupon');
      await this.record(ctx, id ? 'coupon_changed' : 'coupon_added', doc._id, doc.code);
      return couponOf(doc);
    } catch (e) {
      if (dupKey(e)) throw new AppError('CONFLICT', 'You already have a coupon with this code.');
      throw e;
    }
  }
  async deleteCoupon(ctx: TenantContext, id: string) {
    this.assertManager(ctx);
    const t = this.db.for(ctx.tenantId);
    const c = await t.shop_coupons.findOne({ _id: id });
    if (!c) throw notFound('Coupon');
    await t.shop_coupons.deleteMany({ _id: id });
    await this.record(ctx, 'coupon_deleted', id, c.code);
    return { deleted: true as const };
  }

  // ─── everybody with the link ────────────────────────────────────────────

  /** An open shop of a workspace that may have one. */
  async bySlug(slug: string): Promise<ShopDoc> {
    const s = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.shops.findOne({ slug })
      : null;
    if (!s?.settings.open || !(await this.access.allows(s.tenantId, 'catalog')))
      throw notFound('Shop');
    return s;
  }

  /** The business as customers see it, on the shop, on orders and on invoices. */
  async face(tenantId: string) {
    const t = this.db.for(tenantId);
    const [profile, tenant, widgets, inbox] = await Promise.all([
      t.business_profiles.findOne({}),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1, branding: 1 } }),
      t.web_widgets.find({ 'settings.enabled': true }, { sort: { createdAt: 1 }, limit: 1 }).toArray(), // prettier-ignore
      this.access.allows(tenantId, 'webchat'),
    ]);
    return {
      name: profile?.name || tenant?.name || 'Shop',
      logo: BrandingService.logoPath(tenant),
      address: profile?.address ?? null,
      phone: profile?.phone ?? null,
      email: profile?.email ?? null,
      chatUrl: inbox && widgets[0] ? `/w/${widgets[0].key}` : null,
    };
  }

  /** Orders can be placed: the shop takes them and the workspace has Orders. */
  async takesOrders(s: ShopDoc) {
    return s.settings.ordering && (await this.access.allows(s.tenantId, 'orders'));
  }

  async publicShop(slug: string, ip: string): Promise<PublicShop> {
    await this.limits.consume('shop_open', ip);
    const s = await this.bySlug(slug);
    const [products, face, ordering, gateway] = await Promise.all([
      this.db
        .for(s.tenantId)
        .shop_products.find({ state: 'live' }, { sort: { featured: -1, createdAt: -1 } })
        .toArray(),
      this.face(s.tenantId),
      this.takesOrders(s),
      this.paysWith(s.tenantId),
    ]);
    const urls = await this.pictures(s.tenantId, products);
    const used = new Set(products.flatMap((p) => p.collectionIds));
    const { settings: c } = s;
    return {
      slug: s.slug,
      ...face,
      title: c.title,
      intro: c.intro,
      color: c.color,
      currency: c.currency,
      ordering,
      receive: c.receive,
      pay: c.pay.filter((m) => m !== 'online' || gateway),
      deliveryFee: c.deliveryFee,
      freeDeliveryFrom: c.freeDeliveryFrom,
      minimumOrder: c.minimumOrder,
      returnDays: c.returnDays,
      taxName: c.taxName,
      terms: c.terms,
      collections: s.collections.filter((x) => used.has(x.id)),
      products: products.map((p) => publicProduct(p, urls)),
    };
  }

  async quoteFor(slug: string, body: unknown, ip: string): Promise<Quote> {
    await this.limits.consume('shop_open', ip);
    return this.quote(await this.bySlug(slug), body);
  }

  /**
   * What a cart costs now. `team`: the team may also sell what is a draft or hidden, and may take
   * something off by hand.
   */
  async quote(s: ShopDoc, body: unknown, team?: { discount: number }): Promise<Quote> {
    const q = parse(QuoteSchema, body);
    const { settings: c } = s;
    const t = this.db.for(s.tenantId);
    const docs = await t.shop_products
      .find({
        _id: { $in: q.lines.map((l) => l.productId) },
        ...(team ? {} : { state: 'live' as const }),
      })
      .toArray();
    const byId = new Map(docs.map((d) => [d._id, d]));
    // The same thing twice is one line.
    const asked = new Map<string, { productId: string; variantId: string | null; qty: number }>();
    for (const l of q.lines) {
      const k = `${l.productId}:${l.variantId ?? ''}`;
      const have = asked.get(k);
      asked.set(k, { ...l, qty: (have?.qty ?? 0) + l.qty });
    }
    const lines: OrderLine[] = [];
    const problems: Quote['problems'] = [];
    for (const l of asked.values()) {
      const at = { productId: l.productId, variantId: l.variantId };
      const p = byId.get(l.productId);
      const v = l.variantId ? p?.variants.find((x) => x.id === l.variantId) : null;
      if (!p || (l.variantId && !v)) {
        problems.push({ ...at, text: 'This is not sold any more' });
        continue;
      }
      if (p.variants.length && !v) {
        problems.push({ ...at, text: `Choose one: ${p.variants.map((x) => x.name).join(', ')}` });
        continue;
      }
      const left = stockOf(p, l.variantId);
      if (left !== null && left < l.qty)
        problems.push({ ...at, text: left ? `Only ${left} left` : 'Sold out' });
      if (l.qty > 9999) problems.push({ ...at, text: 'That is too many' });
      lines.push({
        ...at,
        name: p.name,
        variant: v?.name ?? null,
        sku: v?.sku || p.sku,
        kind: p.kind,
        unit: v?.price ?? p.price,
        qty: l.qty,
        taxRate: p.taxRate ?? c.taxRate,
      });
    }
    const goods = lines.reduce((n, l) => n + l.unit * l.qty, 0);
    const coupon = q.coupon ? await t.shop_coupons.findOne({ code: q.coupon }) : null;
    const { discount, problem } = q.coupon
      ? couponDiscount(coupon ? couponOf(coupon) : null, goods, c.currency)
      : { discount: 0, problem: null };
    const off = discount + (team?.discount ?? 0);
    // Only services: nothing to bring.
    const goodsToBring = lines.some((l) => l.kind === 'product');
    const delivery =
      q.receive === 'delivery' &&
      goodsToBring &&
      !(c.freeDeliveryFrom !== null && goods - off >= c.freeDeliveryFrom)
        ? c.deliveryFee
        : 0;
    if (!team && goods < c.minimumOrder && lines.length)
      problems.push({
        productId: '',
        variantId: null,
        text: `Orders start at ${shopMoney(c.minimumOrder, c.currency)}`,
      });
    return {
      ...orderTotals(lines, {
        discount: off,
        delivery,
        taxRate: c.taxRate,
        taxIncluded: c.taxIncluded,
      }),
      currency: c.currency,
      lines,
      problems,
      coupon: q.coupon && !problem ? q.coupon : null,
      couponProblem: problem,
    };
  }
}

export const couponOf = (c: ShopCouponDoc): Coupon => ({
  id: c._id,
  code: c.code,
  kind: c.kind,
  value: c.value,
  minimum: c.minimum,
  maxUses: c.maxUses,
  endsAt: c.endsAt,
  active: c.active,
  used: c.used,
});

/** Customers are told when little is left, not how much there is. */
const few = (stock: number | null) => (stock !== null && stock <= LOW_STOCK ? stock : null);
function publicProduct(p: ShopProductDoc, urls: Map<string, string>): PublicProduct {
  const variants = p.variants.map((v) => ({
    id: v.id,
    name: v.name,
    price: v.price ?? p.price,
    available: v.stock === null || v.stock > 0,
    left: few(v.stock),
  }));
  return {
    id: p._id,
    kind: p.kind,
    name: p.name,
    description: p.description,
    price: p.price,
    wasPrice: p.wasPrice,
    variants,
    available: variants.length
      ? variants.some((v) => v.available)
      : p.stock === null || p.stock > 0,
    left: variants.length ? null : few(p.stock),
    pictures: p.pictures.flatMap((id) => urls.get(id) ?? []),
    videoUrl: p.videoUrl,
    collectionIds: p.collectionIds,
    featured: p.featured,
    isNew: Date.now() - p.createdAt.getTime() < NEW_PRODUCT_DAYS * 86_400_000,
  };
}
