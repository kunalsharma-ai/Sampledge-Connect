import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  API_SCOPES,
  API_SCOPE_KEYS,
  ApiKeyInputSchema,
  EnquiryFormSchema,
  HOOK_EVENTS,
  HOOK_EVENT_KEYS,
  HookInputSchema,
  LinksPageSchema,
  SendFormSchema,
  checkForm,
  webchatOrigins,
  type BusinessLink,
  type FormAnswerList,
  type HookDelivery,
  type IntegrationsHome,
  type LinksPage,
  type PublicForm,
  type PublicLinks,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { BusinessFormDoc, BusinessPageDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { assertFetchableUrl } from '../../link-previews/safe-fetch.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CrmService } from '../crm.service.js';
import { CustomersService } from '../customers.service.js';
import { dupKey, newCode } from '../loyalty/loyalty-points.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { EventHooks } from './event-hooks.service.js';

const DAY = 86_400_000;
export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex');
const attr = (s: string) => s.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Business → Integrations (docs/business-integrations.md): keys, events, forms, links page. */
@Injectable()
export class BusinessIntegrationsService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly crm: CrmService,
    private readonly customers: CustomersService,
    private readonly hooks: EventHooks,
    private readonly bus: AutomationBus,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  private manage(ctx: TenantContext) {
    if (!this.crm.isManager(ctx)) throw forbidden('Only a Business manager can change this.');
  }
  private async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'integrations');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'integrations',
      ...(id ? { id } : {}),
    });
  }
  private async record(ctx: TenantContext, action: string, id: string, metadata: object = {}) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `integrations.${action}`,
      target: { type: 'business_integration', id },
      metadata: metadata as Record<string, unknown>,
    });
    await this.changed(ctx.tenantId);
  }
  private room(limit: 'maxApiKeys' | 'maxHooks' | 'maxForms', max: number | null, n: number) {
    if (max !== null && n >= max)
      throw new AppError(
        'CONFLICT',
        `Your workspace can have ${max} of these. Ask SampConnect for more.`,
        { reason: 'limit', limit, max },
      );
  }

  async home(ctx: TenantContext): Promise<IntegrationsHome> {
    const t = this.db.for(ctx.tenantId);
    const manager = this.crm.isManager(ctx);
    const page = await this.pageOf(ctx.tenantId);
    const [on, limits, keys, hooks, forms, counts, open, links, ids] = await Promise.all([
      this.access.allowed(ctx.tenantId),
      this.access.supportLimits(ctx.tenantId),
      manager ? t.business_api_keys.find({}, { sort: { createdAt: 1 } }).toArray() : [],
      manager ? t.business_hooks.find({}, { sort: { createdAt: 1 } }).toArray() : [],
      t.business_forms.find({}, { sort: { createdAt: 1 } }).toArray(),
      t.business_form_answers
        .aggregate<{ _id: string; n: number }>([{ $group: { _id: '$formId', n: { $sum: 1 } } }])
        .toArray(),
      t.business_form_answers.countDocuments({ done: null }),
      this.links(ctx.tenantId),
      this.access.holders(ctx.tenantId, 'crm'),
    ]);
    const users = await t.users
      .find(
        { _id: { $in: [...ids, ...keys.map((k) => k.createdBy)] } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const n = new Map(counts.map((c) => [c._id, c.n]));
    return {
      canManage: manager,
      keys: keys.map((k) => ({
        id: k._id,
        name: k.name,
        prefix: k.prefix,
        scopes: k.scopes,
        createdAt: k.createdAt.toISOString(),
        byName: name.get(k.createdBy) ?? 'Somebody',
        lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
        endsAt: k.endsAt?.toISOString() ?? null,
      })),
      hooks: hooks.map((h) => ({
        id: h._id,
        name: h.name,
        url: h.url,
        events: h.events,
        on: h.on,
        stopped: h.stopped,
        secret: this.hooks.secret(ctx.tenantId, h._id),
        lastOkAt: h.lastOkAt?.toISOString() ?? null,
        problem: h.problem,
      })),
      forms: forms.map((f) => {
        const url = `${this.web}/form/${f.key}`;
        return { ...f.settings, id: f._id, url, embed: this.embed(url, f.settings.title, 640), answers: n.get(f._id) ?? 0 }; // prettier-ignore
      }),
      page: this.pageView(page),
      links,
      open,
      webhooks: limits.webhooks,
      apiUrl: `${(this.cfg.PUBLIC_API_URL ?? `${this.web}/api`).replace(/\/+$/, '')}/v1/business-api`,
      scopes: API_SCOPE_KEYS.filter((k) => on.includes(API_SCOPES[k].module)),
      events: HOOK_EVENT_KEYS.filter((k) => on.includes(HOOK_EVENTS[k].module)),
      limits: {
        maxApiKeys: limits.maxApiKeys,
        maxHooks: limits.maxHooks,
        maxForms: limits.maxForms,
      },
      people: ids.flatMap((id) => (name.has(id) ? [{ userId: id, name: name.get(id)! }] : [])),
    };
  }

  private embed(url: string, title: string, height: number) {
    return `<iframe src="${attr(url)}" title="${attr(title)}" style="width:100%;height:${height}px;border:0" loading="lazy"></iframe>`;
  }

  // ─── keys ───────────────────────────────────────────────────────────────

  /** The key is shown this one time; only its hash is kept. */
  async addKey(
    ctx: TenantContext,
    body: unknown,
  ): Promise<{ key: string; home: IntegrationsHome }> {
    this.manage(ctx);
    const input = parse(ApiKeyInputSchema, body);
    const t = this.db.for(ctx.tenantId);
    const { maxApiKeys } = await this.access.supportLimits(ctx.tenantId);
    this.room('maxApiKeys', maxApiKeys, await t.business_api_keys.countDocuments({}));
    const key = `scb_${randomBytes(30).toString('base64url')}`;
    const now = new Date();
    const doc = await t.business_api_keys.insertOne({
      name: input.name,
      prefix: key.slice(0, 10),
      hash: hashApiKey(key),
      scopes: [...new Set(input.scopes)],
      endsAt: input.days ? new Date(now.getTime() + input.days * DAY) : null,
      lastUsedAt: null,
      createdBy: ctx.userId,
      createdAt: now,
    });
    await this.record(ctx, 'key_added', doc._id, { name: input.name, scopes: input.scopes });
    return { key, home: await this.home(ctx) };
  }

  async removeKey(ctx: TenantContext, id: string) {
    this.manage(ctx);
    const t = this.db.for(ctx.tenantId);
    const k = await t.business_api_keys.findOne({ _id: id });
    if (!k) throw notFound('Key');
    await t.business_api_keys.deleteMany({ _id: id });
    await this.record(ctx, 'key_removed', id, { name: k.name });
    return this.home(ctx);
  }

  // ─── events ─────────────────────────────────────────────────────────────

  private checkUrl(url: string) {
    try {
      assertFetchableUrl(url);
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Use a public address, not one inside a network.');
    }
  }

  async saveHook(ctx: TenantContext, id: string | null, body: unknown) {
    this.manage(ctx);
    const input = parse(HookInputSchema, body);
    this.checkUrl(input.url);
    const t = this.db.for(ctx.tenantId);
    const { maxHooks, webhooks } = await this.access.supportLimits(ctx.tenantId);
    if (!webhooks && input.on)
      throw forbidden('SampConnect switched sending events off for your workspace.');
    const now = new Date();
    if (id) {
      const r = await t.business_hooks.updateOne(
        { _id: id },
        {
          $set: { ...input, updatedAt: now, failingSince: null, ...(input.on ? { stopped: false } : {}) }, // prettier-ignore
        },
      );
      if (!r.matchedCount) throw notFound('Address');
    } else {
      this.room('maxHooks', maxHooks, await t.business_hooks.countDocuments({}));
      const doc = await t.business_hooks.insertOne({
        ...input,
        stopped: false,
        lastOkAt: null,
        problem: null,
        failingSince: null,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });
      id = doc._id;
    }
    await this.record(ctx, 'events_changed', id, { name: input.name, host: new URL(input.url).host }); // prettier-ignore
    return this.home(ctx);
  }

  async removeHook(ctx: TenantContext, id: string) {
    this.manage(ctx);
    const t = this.db.for(ctx.tenantId);
    const h = await t.business_hooks.findOne({ _id: id });
    if (!h) throw notFound('Address');
    await t.business_hooks.deleteMany({ _id: id });
    await t.business_hook_deliveries.deleteMany({ hookId: id });
    await this.record(ctx, 'events_removed', id, { name: h.name });
    return this.home(ctx);
  }

  async deliveries(ctx: TenantContext, id: string): Promise<{ deliveries: HookDelivery[] }> {
    this.manage(ctx);
    const rows = await this.db
      .for(ctx.tenantId)
      .business_hook_deliveries.find({ hookId: id }, { sort: { at: -1 }, limit: 50 })
      .toArray();
    return {
      deliveries: rows.map((d) => ({
        id: d._id,
        event: d.event,
        state: d.state,
        tries: d.tries,
        problem: d.problem,
        at: d.at.toISOString(),
        nextAt: d.state === 'waiting' ? (d.nextAt?.toISOString() ?? null) : null,
      })),
    };
  }

  /** A test, or an event that was given up, sent now. */
  async sendNow(ctx: TenantContext, id: string, deliveryId: string | null) {
    this.manage(ctx);
    await this.limits.consume('business_hook_test', ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    if (!(await t.business_hooks.findOne({ _id: id }))) throw notFound('Address');
    const now = new Date();
    const d = deliveryId
      ? await t.business_hook_deliveries.findOneAndUpdate(
          { _id: deliveryId, hookId: id, state: 'failed' },
          { $set: { state: 'waiting', nextAt: now } },
          { returnDocument: 'after' },
        )
      : await t.business_hook_deliveries.insertOne({
          hookId: id,
          event: 'test',
          data: { message: 'This is a test from SampConnect.' },
          state: 'waiting',
          tries: 0,
          problem: null,
          at: now,
          nextAt: now,
        });
    if (!d) throw new AppError('CONFLICT', 'This was sent already.');
    await this.hooks.send(d, now);
    return this.deliveries(ctx, id);
  }

  // ─── forms ──────────────────────────────────────────────────────────────

  async saveForm(ctx: TenantContext, id: string | null, body: unknown) {
    this.manage(ctx);
    const settings = parse(EnquiryFormSchema, body);
    if (
      settings.ownerId &&
      !(await this.access.holders(ctx.tenantId, 'crm')).includes(settings.ownerId)
    )
      throw new AppError('VALIDATION_FAILED', 'This person has no access to the CRM.');
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    if (id) {
      const r = await t.business_forms.updateOne(
        { _id: id },
        { $set: { settings, updatedAt: now } },
      );
      if (!r.matchedCount) throw notFound('Form');
    } else {
      const { maxForms } = await this.access.supportLimits(ctx.tenantId);
      this.room('maxForms', maxForms, await t.business_forms.countDocuments({}));
      const doc = await t.business_forms.insertOne({
        key: randomBytes(12).toString('base64url'),
        settings,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });
      id = doc._id;
    }
    await this.record(ctx, 'form_changed', id, { name: settings.name });
    return this.home(ctx);
  }

  async removeForm(ctx: TenantContext, id: string) {
    this.manage(ctx);
    const t = this.db.for(ctx.tenantId);
    const f = await t.business_forms.findOne({ _id: id });
    if (!f) throw notFound('Form');
    // What people wrote stays: only the page is gone.
    await t.business_forms.deleteMany({ _id: id });
    await this.record(ctx, 'form_removed', id, { name: f.settings.name });
    return this.home(ctx);
  }

  async answers(ctx: TenantContext, q: Record<string, string>): Promise<FormAnswerList> {
    const t = this.db.for(ctx.tenantId);
    const [rows, forms, open] = await Promise.all([
      t.business_form_answers
        .find(
          { ...(q.formId ? { formId: q.formId } : {}), ...(q.open ? { done: null } : {}) },
          { sort: { at: -1 }, limit: 200 },
        )
        .toArray(),
      t.business_forms.find({}).toArray(),
      t.business_form_answers.countDocuments({ done: null }),
    ]);
    const users = await t.users
      .find(
        { _id: { $in: rows.map((r) => r.done?.by).filter((x): x is string => !!x) } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const form = new Map(forms.map((f) => [f._id, f.settings.name]));
    return {
      open,
      answers: rows.map((a) => ({
        id: a._id,
        formId: a.formId,
        formName: form.get(a.formId) ?? 'A deleted form',
        name: a.name,
        email: a.email,
        phone: a.phone,
        answers: a.answers,
        offers: a.offers,
        page: a.page,
        contactId: a.contactId,
        guess: a.guess,
        at: a.at.toISOString(),
        done: a.done
          ? { at: a.done.at.toISOString(), byName: name.get(a.done.by) ?? 'Somebody' }
          : null,
      })),
    };
  }

  async answered(ctx: TenantContext, id: string, done: boolean) {
    const r = await this.db
      .for(ctx.tenantId)
      .business_form_answers.updateOne(
        { _id: id },
        { $set: { done: done ? { at: new Date(), by: ctx.userId } : null } },
      );
    if (!r.matchedCount) throw notFound('Enquiry');
    await this.changed(ctx.tenantId, id);
    return { done };
  }

  private async formOf(key: string): Promise<BusinessFormDoc> {
    const f = /^[\w-]{10,40}$/.test(key)
      ? await this.db.unscoped.business_forms.findOne({ key })
      : null;
    if (!f?.settings.on || !(await this.access.allows(f.tenantId, 'integrations')))
      throw notFound('Form');
    return f;
  }

  async form(key: string, ip: string): Promise<PublicForm> {
    await this.limits.consume('form_open', ip);
    const f = await this.formOf(key);
    const { title, intro, button, thanks, color, email, phone, fields, offers } = f.settings;
    return {
      business: await this.customers.face(f.tenantId),
      title,
      intro,
      button,
      thanks,
      color,
      email,
      phone,
      fields,
      offers,
    };
  }

  async sendForm(key: string, body: unknown, ip: string): Promise<{ sent: true }> {
    await this.limits.consume('form_send', ip);
    const f = await this.formOf(key);
    const v = parse(SendFormSchema, body);
    // A program filled in what people can't see. It is told that all is well.
    if (v.website) return { sent: true };
    const checked = checkForm(f.settings, v);
    if ('problem' in checked) throw new AppError('VALIDATION_FAILED', checked.problem);
    const t = this.db.for(f.tenantId);
    if (await t.business_form_answers.findOne({ formId: f._id, key: v.key })) return { sent: true };
    const offers = !!f.settings.offers && v.offers && !!v.email;
    const contact = await this.customers.contactFor(
      f.tenantId,
      null,
      { name: v.name, email: v.email, phone: v.phone },
      null,
      'website',
    );
    let page = '';
    try {
      const u = new URL(v.page);
      if (/^https?:$/.test(u.protocol)) page = `${u.origin}${u.pathname}`.slice(0, 500);
    } catch {
      // Opened by its link, or a page that says nothing about itself.
    }
    let doc;
    try {
      doc = await t.business_form_answers.insertOne({
        formId: f._id,
        key: v.key,
        name: v.name,
        email: v.email,
        phone: v.phone,
        answers: checked.answers,
        offers,
        page,
        contactId: contact?.id ?? null,
        guess: contact?.guess ?? false,
        done: null,
        at: new Date(),
      });
    } catch (e) {
      if (dupKey(e)) return { sent: true };
      throw e;
    }
    const { name, ownerId, tag } = f.settings;
    if (contact && !contact.guess)
      await t.crm_contacts.updateOne({ _id: contact.id }, {
        $set: {
          sourceDetail: name,
          ...(ownerId ? { ownerId } : {}),
          ...(tag ? { tags: [tag] } : {}),
          // Somebody known already keeps their own choice: anybody can type an email address.
          ...(offers ? { 'consent.email': 'opted_in', consentAt: new Date() } : {}),
          updatedAt: new Date(),
        },
      } as never);
    const text = [`Sent the form “${name}”`, ...checked.answers.map((a) => `${a.label}: ${a.value}`), ...(offers ? [`Ticked: ${f.settings.offers}`] : [])].join('\n'); // prettier-ignore
    await this.customers.note(f.tenantId, contact?.id ?? null, text);
    this.bus.emit({
      tenantId: f.tenantId,
      type: 'form_sent',
      contactId: contact?.id ?? '',
      recordId: doc._id,
      form: name,
    });
    await this.changed(f.tenantId, doc._id);
    const holders = await this.access.holders(f.tenantId, 'integrations');
    const news = {
      actorId: 'customer',
      client: { name: v.name, does: `sent the form “${name}”` },
      title: `${v.name} sent “${name}”`,
      preview: checked.answers[0]?.value ?? (v.email || v.phone),
    };
    const alone = ownerId && !holders.includes(ownerId) ? ownerId : null;
    // Whoever looks after new contacts of this form, else everybody with Integrations.
    if (!alone)
      await this.notifications.notifyBusiness(f.tenantId, {
        ...news,
        userIds: ownerId ? [ownerId] : holders,
        target: `integrations:${doc._id}`,
      });
    else
      await this.notifications.notifyBusiness(f.tenantId, {
        ...news,
        userIds: [alone],
        ...(contact ? { contactId: contact.id } : {}),
      });
    return { sent: true };
  }

  // ─── the page with every link ───────────────────────────────────────────

  private async pageOf(tenantId: string): Promise<BusinessPageDoc> {
    const t = this.db.for(tenantId);
    const have = await t.business_pages.findOne({});
    if (have) return have;
    const { name } = await this.customers.face(tenantId);
    const base =
      name
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30)
        .replace(/-+$/, '') || 'business';
    for (let i = 0; ; i++)
      try {
        return await t.business_pages.insertOne({
          ...LinksPageSchema.parse({
            slug: i || base.length < 3 ? `${base}-${newCode(4).toLowerCase()}` : base,
          }),
          updatedBy: '',
          updatedAt: new Date(0),
        });
      } catch (e) {
        if (!dupKey(e) || i > 5) throw e;
        const now = await t.business_pages.findOne({});
        if (now) return now;
      }
  }
  private pageView(p: BusinessPageDoc): IntegrationsHome['page'] {
    const { on, slug, title, text, color, domains }: LinksPage = p;
    const url = `${this.web}/links/${slug}`;
    return { on, slug, title, text, color, domains, url, embed: this.embed(url, title || 'Links', 520) }; // prettier-ignore
  }

  async savePage(ctx: TenantContext, body: unknown) {
    this.manage(ctx);
    const page = parse(LinksPageSchema, body);
    const p = await this.pageOf(ctx.tenantId);
    try {
      await this.db
        .for(ctx.tenantId)
        .business_pages.updateOne(
          { _id: p._id },
          { $set: { ...page, updatedBy: ctx.userId, updatedAt: new Date() } },
        );
    } catch (e) {
      if (dupKey(e)) throw new AppError('CONFLICT', 'This address is taken. Choose another.');
      throw e;
    }
    await this.record(ctx, 'page_changed', p._id, { on: page.on });
    return this.home(ctx);
  }

  /** The pages of this business that are open now. */
  async links(tenantId: string): Promise<BusinessLink[]> {
    const t = this.db.for(tenantId);
    const [on, face, shop, desk, program, help, forms] = await Promise.all([
      this.access.allowed(tenantId),
      this.customers.face(tenantId),
      t.shops.findOne({}),
      t.booking_desks.findOne({}),
      t.loyalty_programs.findOne({}),
      t.support_desks.findOne({}),
      t.business_forms.find({ 'settings.on': true } as never, { sort: { createdAt: 1 } }).toArray(),
    ]);
    const out: BusinessLink[] = [];
    if (shop?.settings.open && on.includes('catalog'))
      out.push({ kind: 'shop', label: 'Shop', url: `${this.web}/shop/${shop.slug}` });
    if (desk?.settings.open && on.includes('bookings'))
      out.push({
        kind: 'bookings',
        label: 'Book a time',
        url: `${this.web}/bookings/${desk.slug}`,
      });
    if (face.chatUrl) out.push({ kind: 'chat', label: 'Chat with us', url: `${this.web}${face.chatUrl}` }); // prettier-ignore
    if (help?.settings.on && on.includes('support'))
      out.push({ kind: 'help', label: 'Help', url: `${this.web}/support/${help.slug}` });
    if (on.includes('integrations'))
      for (const f of forms)
        out.push({ kind: 'form', label: f.settings.title, url: `${this.web}/form/${f.key}` });
    if (program && on.includes('loyalty')) {
      if (program.settings.on)
        out.push({ kind: 'points', label: `Collect ${program.settings.pointsName}`, url: `${this.web}/points/${program.slug}` }); // prettier-ignore
      if (program.feedback.page)
        out.push({ kind: 'feedback', label: 'How was it?', url: `${this.web}/feedback/${program.slug}` }); // prettier-ignore
    }
    return out;
  }

  private async openPage(slug: string) {
    const p = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.business_pages.findOne({ slug })
      : null;
    if (!p?.on || !(await this.access.allows(p.tenantId, 'integrations'))) throw notFound('Page');
    return p;
  }
  async publicLinks(slug: string, ip: string): Promise<PublicLinks> {
    await this.limits.consume('form_open', ip);
    const p = await this.openPage(slug);
    return {
      business: await this.customers.face(p.tenantId),
      title: p.title,
      text: p.text,
      color: p.color,
      links: await this.links(p.tenantId),
    };
  }

  /** Which websites may show a form or the links page inside theirs. */
  async frame(kind: string, key: string): Promise<{ origins: string[] }> {
    const domains =
      kind === 'form'
        ? (await this.formOf(key)).settings.domains
        : kind === 'links'
          ? (await this.openPage(key)).domains
          : null;
    if (!domains) throw notFound('Page');
    return { origins: webchatOrigins(domains) };
  }
}
