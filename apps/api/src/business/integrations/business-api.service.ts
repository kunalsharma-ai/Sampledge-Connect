import { Injectable } from '@nestjs/common';
import {
  API_SCOPES,
  ApiContactPatchSchema,
  ApiContactSchema,
  ApiListSchema,
  type ApiContact,
  type ApiPage,
  type ApiScope,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { BusinessApiKeyDoc, CrmContactDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import {
  bookingView,
  contactView,
  dealView,
  orderView,
  productView,
  ticketView,
} from './api-views.js';
import { hashApiKey } from './integrations.service.js';

type Consent = Record<string, string>;

/** The REST API of one business (docs/business-integrations.md → REST API). */
@Injectable()
export class BusinessApiService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly bus: AutomationBus,
    private readonly limits: RateLimitService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** Who is asking. The same answer for a wrong, an old and a removed key. */
  async key(authorization: string | undefined, ip: string): Promise<BusinessApiKeyDoc> {
    await this.limits.assertNotBlocked('business_api_bad', ip);
    const m = /^Bearer (scb_[\w-]{40})$/.exec(authorization ?? '');
    const k = m ? await this.db.unscoped.business_api_keys.findOne({ hash: hashApiKey(m[1]!) }) : null; // prettier-ignore
    if (!k || (k.endsAt && k.endsAt <= new Date())) {
      await this.limits.penalize('business_api_bad', ip);
      throw new AppError('UNAUTHENTICATED', 'This key does not work');
    }
    await this.limits.consume('business_api', k._id);
    const [tenant, on] = await Promise.all([
      this.db.tenants.findOne({ _id: k.tenantId }, { projection: { status: 1 } }),
      this.access.allows(k.tenantId, 'integrations'),
    ]);
    if (tenant?.status !== 'active' || !on)
      throw new AppError('FORBIDDEN', 'The API is switched off for this workspace');
    if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000)
      await this.db
        .for(k.tenantId)
        .business_api_keys.updateOne({ _id: k._id }, { $set: { lastUsedAt: new Date() } });
    return k;
  }

  private async may(k: BusinessApiKeyDoc, scope: ApiScope) {
    if (!k.scopes.includes(scope))
      throw new AppError('FORBIDDEN', `This key may not: ${API_SCOPES[scope].label.toLowerCase()}`);
    if (!(await this.access.allows(k.tenantId, API_SCOPES[scope].module)))
      throw new AppError('FORBIDDEN', 'This part is switched off for this workspace');
    return this.db.for(k.tenantId);
  }

  async me(k: BusinessApiKeyDoc) {
    return {
      business: (await this.customers.face(k.tenantId)).name,
      key: k.name,
      scopes: k.scopes,
      endsAt: k.endsAt?.toISOString() ?? null,
    };
  }

  /** Oldest change first, so a system that stops and goes on later misses nothing. */
  private query(q: unknown) {
    const p = parse(ApiListSchema, q);
    let after: object = {};
    if (p.cursor) {
      const [at, id] = Buffer.from(p.cursor, 'base64url').toString().split('|');
      const updatedAt = new Date(at ?? '');
      if (!id || Number.isNaN(updatedAt.getTime()))
        throw new AppError('VALIDATION_FAILED', 'This cursor is not right');
      after = { $or: [{ updatedAt: { $gt: updatedAt } }, { updatedAt, _id: { $gt: id } }] };
    }
    const filter = { ...after, ...(p.since ? { updatedAt: { $gte: new Date(p.since) } } : {}) };
    const options = { sort: { updatedAt: 1, _id: 1 }, limit: p.limit + 1 } as const;
    const page = <D extends { _id: string; updatedAt: Date }, T>(
      rows: D[],
      view: (d: D) => T,
    ): ApiPage<T> => {
      const mine = rows.slice(0, p.limit);
      const last = mine.at(-1);
      return {
        data: mine.map(view),
        next:
          rows.length > p.limit && last
            ? Buffer.from(`${last.updatedAt.toISOString()}|${last._id}`).toString('base64url')
            : null,
      };
    };
    return { p, filter, options, page };
  }

  async contacts(k: BusinessApiKeyDoc, q: unknown): Promise<ApiPage<ApiContact>> {
    const t = await this.may(k, 'contacts:read');
    const { p, filter, options, page } = this.query(q);
    const rows = await t.crm_contacts
      .find(
        {
          ...filter,
          ...(p.email ? { emails: p.email } : {}),
          ...(p.phone ? { phones: p.phone } : {}),
          ...(p.status ? { lifecycle: p.status } : {}),
        } as never,
        options,
      )
      .toArray();
    return page(rows, contactView);
  }
  async contact(k: BusinessApiKeyDoc, id: string): Promise<ApiContact> {
    const c = await (await this.may(k, 'contacts:read')).crm_contacts.findOne({ _id: id });
    if (!c) throw notFound('Contact');
    return contactView(c);
  }
  async deals(k: BusinessApiKeyDoc, q: unknown) {
    const t = await this.may(k, 'deals:read');
    const { p, filter, options, page } = this.query(q);
    const [rows, stages] = await Promise.all([
      t.crm_deals
        .find({ ...filter, ...(p.status ? { status: p.status } : {}) } as never, options)
        .toArray(),
      t.crm_stages.find({}).toArray(),
    ]);
    const name = new Map(stages.map((s) => [s._id, s.name]));
    return page(rows, (d) => dealView(d, name.get(d.stageId) ?? null));
  }
  async products(k: BusinessApiKeyDoc, q: unknown) {
    const t = await this.may(k, 'products:read');
    const { p, filter, options, page } = this.query(q);
    const [rows, shop] = await Promise.all([
      t.shop_products
        .find({ ...filter, ...(p.status ? { state: p.status } : {}) } as never, options)
        .toArray(),
      t.shops.findOne({}),
    ]);
    return page(rows, (d) => productView(d, shop?.settings.currency ?? 'INR'));
  }
  async orders(k: BusinessApiKeyDoc, q: unknown) {
    const t = await this.may(k, 'orders:read');
    const { p, filter, options, page } = this.query(q);
    const rows = await t.shop_orders
      .find({ ...filter, ...(p.status ? { status: p.status } : {}) } as never, options)
      .toArray();
    return page(rows, orderView);
  }
  async bookings(k: BusinessApiKeyDoc, q: unknown) {
    const t = await this.may(k, 'bookings:read');
    const { p, filter, options, page } = this.query(q);
    const rows = await t.service_bookings
      .find({ ...filter, ...(p.status ? { status: p.status } : {}) } as never, options)
      .toArray();
    return page(rows, bookingView);
  }

  async tickets(k: BusinessApiKeyDoc, q: unknown) {
    const t = await this.may(k, 'tickets:read');
    const { p, filter, options, page } = this.query(q);
    const rows = await t.support_tickets
      .find({ ...filter, ...(p.status ? { status: p.status } : {}) } as never, options)
      .toArray();
    return page(rows, ticketView);
  }

  // ─── writing ────────────────────────────────────────────────────────────

  /** A stored "no" always stays; only the person or the team can take it back. */
  private consent(have: Consent, sent: Consent): Consent {
    const out = { ...have };
    for (const [channel, v] of Object.entries(sent))
      if (out[channel] !== 'opted_out') out[channel] = v;
    return out;
  }

  private async told(k: BusinessApiKeyDoc, id: string) {
    const people = await this.access.holders(k.tenantId, 'crm');
    this.realtime.toUsers(k.tenantId, people, 'business:changed', { area: 'contacts', id });
  }

  /** Adds a contact, or fills in what is missing on the one with this email or phone. */
  async addContact(k: BusinessApiKeyDoc, body: unknown) {
    const t = await this.may(k, 'contacts:write');
    const v = parse(ApiContactSchema, body);
    const found = await this.customers.contactFor(
      k.tenantId,
      null,
      { name: v.name, email: v.email, phone: v.phone },
      k.createdBy,
      'api',
    );
    if (!found) throw new AppError('FORBIDDEN', 'The CRM is switched off for this workspace');
    const c = (await t.crm_contacts.findOne({ _id: found.id }))!;
    const created = !found.guess;
    const tags = [...new Set([...c.tags, ...v.tags])].slice(0, 20);
    const consent = this.consent(c.consent, v.consent);
    const next = (await t.crm_contacts.findOneAndUpdate(
      { _id: c._id },
      {
        $set: {
          ...(created ? { sourceDetail: k.name } : {}),
          emails: this.plus(c.emails, v.email),
          phones: this.plus(c.phones, v.phone),
          city: c.city || v.city || null,
          country: c.country || v.country || null,
          tags,
          customFields: this.fields({ ...v.fields, ...c.customFields }),
          consent,
          ...(this.same(consent, c.consent) ? {} : { consentAt: new Date() }),
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.after(k, c, next, created ? 'Added' : 'Completed');
    return { created, contact: contactView(next) };
  }

  async changeContact(k: BusinessApiKeyDoc, id: string, body: unknown): Promise<ApiContact> {
    const t = await this.may(k, 'contacts:write');
    const v = parse(ApiContactPatchSchema, body);
    const c = await t.crm_contacts.findOne({ _id: id });
    if (!c) throw notFound('Contact');
    // No second contact with the same address.
    for (const same of [v.email ? { emails: v.email } : null, v.phone ? { phones: v.phone } : null])
      if (same && (await t.crm_contacts.findOne({ ...same, _id: { $ne: id } })))
        throw new AppError('CONFLICT', 'Another contact has this email or phone');
    const consent = this.consent(c.consent, v.consent ?? {});
    const next = (await t.crm_contacts.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...(v.name ? { name: v.name, nameLower: v.name.toLowerCase() } : {}),
          ...(v.email ? { emails: this.plus(c.emails, v.email, true) } : {}),
          ...(v.phone ? { phones: this.plus(c.phones, v.phone, true) } : {}),
          ...(v.city === undefined ? {} : { city: v.city || null }),
          ...(v.country === undefined ? {} : { country: v.country || null }),
          ...(v.tags ? { tags: [...new Set(v.tags)] } : {}),
          ...(v.fields ? { customFields: this.fields({ ...c.customFields, ...v.fields }) } : {}),
          ...(this.same(consent, c.consent) ? {} : { consent, consentAt: new Date() }),
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.after(k, c, next, 'Changed');
    return contactView(next);
  }

  private same(a: Consent, b: Consent) {
    return JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  }
  /** Up to five; `first` puts the new one in front, where it is used. */
  private plus(have: string[], add: string, first = false) {
    if (!add || (have.includes(add) && !first)) return have;
    const rest = have.filter((x) => x !== add);
    return (first ? [add, ...rest] : [...rest, add]).slice(0, 5);
  }
  private fields(all: Record<string, string>) {
    return Object.fromEntries(
      Object.entries(all)
        .filter(([, v]) => v !== '')
        .slice(0, 30),
    );
  }
  private async after(k: BusinessApiKeyDoc, was: CrmContactDoc, now: CrmContactDoc, what: string) {
    const said = Object.entries(now.consent).filter(([c, v]) => was.consent[c] !== v);
    await this.customers.note(
      k.tenantId,
      now._id,
      `${what} by “${k.name}” (API)${said.map(([c, v]) => `, ${c}: ${v === 'opted_in' ? 'yes to offers' : 'no offers'}`).join('')}`,
    );
    for (const tag of now.tags.filter((x) => !was.tags.includes(x)))
      this.bus.emit({ tenantId: k.tenantId, type: 'tag_added', contactId: now._id, tag });
    await this.told(k, now._id);
  }
}
