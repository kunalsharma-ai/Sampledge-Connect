import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { LeadSource } from '@sampledge/contracts';
import { BrandingService } from '../branding/branding.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { renderMail } from '../mail/layout.js';
import { MailerService } from '../mail/mailer.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { withLock } from '../redis/lock.js';
import { REDIS } from '../redis/redis.module.js';
import { BusinessAccessService } from './business-access.service.js';
import { AutomationBus } from './marketing/automation.bus.js';
import { BusinessReachService } from './reach/business-reach.service.js';

const DAY = 86_400_000;

/**
 * The people who order and book (docs/shop.md, docs/bookings.md): their CRM contact, what the CRM
 * remembers about it, and telling them about their own order or booking.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly reach: BusinessReachService,
    private readonly bus: AutomationBus,
    private readonly mailer: MailerService,
    private readonly accountMail: AccountMailService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The business as customers see it, on its pages and invoices. */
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

  /**
   * The CRM contact of a customer. A signed-in person is known for sure; a typed email or phone is
   * only a guess and is shown as one. Somebody new becomes a lead; nobody is added twice.
   */
  async contactFor(
    tenantId: string,
    personId: string | null,
    c: { name: string; email: string; phone: string },
    by: string | null,
    source: LeadSource,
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
        source,
        sourceDetail: null,
        lifecycle: 'lead',
        ownerId: null,
        tags: [],
        customFields: {},
        // Ordering or booking is not a yes to offers.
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
      this.bus.emit({ tenantId, type: 'contact_added', contactId: doc._id, source });
      return { id: doc._id, guess: false };
    });
  }

  private async tellCrm(tenantId: string, area: 'contacts' | 'activities', id: string) {
    const people = await this.access.holders(tenantId, 'crm');
    this.realtime.toUsers(tenantId, people, 'business:changed', { area, id });
  }

  /** A line in the history of the contact. */
  async note(tenantId: string, contactId: string | null, text: string) {
    if (!contactId) return;
    const now = new Date();
    const t = this.db.for(tenantId);
    await t.crm_activities.insertOne({
      kind: 'conversation',
      text,
      contactId,
      dealId: null,
      dueAt: null,
      done: true,
      doneAt: null,
      assigneeId: null,
      actorId: null,
      at: now,
    });
    await t.crm_contacts.updateOne({ _id: contactId }, { $set: { lastActivityAt: now } });
    await this.tellCrm(tenantId, 'activities', contactId);
  }

  /** They paid, or got what they came for: a customer from now on. */
  async nowCustomer(tenantId: string, contactId: string | null) {
    if (!contactId) return;
    const r = await this.db
      .for(tenantId)
      .crm_contacts.updateOne(
        { _id: contactId, lifecycle: { $ne: 'customer' } },
        { $set: { lifecycle: 'customer', updatedAt: new Date() } },
      );
    if (!r.modifiedCount) return;
    await this.tellCrm(tenantId, 'contacts', contactId);
    this.bus.emit({ tenantId, type: 'lifecycle_changed', contactId, lifecycle: 'customer' });
  }

  /**
   * About their own order or booking: in their chat with the business on SampConnect when they were
   * signed in, else by email. Answers why it did not work, or null.
   */
  async tell(
    tenantId: string,
    who: { personId: string | null; customer: { name: string; email: string } },
    m: {
      /** Said once. */
      key: string;
      title: string;
      text: string;
      link: string;
      button: string;
      eyebrow: string;
      /** "You get this email because … at Northwind with this address." */
      about: string;
    },
  ): Promise<string | null> {
    let why = 'no email address';
    if (who.personId)
      try {
        await this.reach.reply(tenantId, who.personId, m.key, `${m.title}\n\n${m.text}`, {
          links: [{ label: m.button, url: m.link }],
          options: [],
        });
        return null;
      } catch (e) {
        why = (e as Error).message;
      }
    if (!who.customer.email) return why;
    try {
      if (!(await this.mailer.enabled(tenantId))) return 'email is not set up';
      const [tenant, face] = await Promise.all([
        this.db.tenants.findOne({ _id: tenantId }),
        this.face(tenantId),
      ]);
      const brand = { ...(await this.accountMail.brand(tenant)), organizationName: face.name };
      const d = await this.mailer.deliver(
        tenantId,
        renderMail(
          { name: who.customer.name, email: who.customer.email },
          `${m.title} (${face.name})`,
          brand,
          {
            art: 'confirm-email',
            eyebrow: m.eyebrow,
            preview: m.text.slice(0, 140),
            title: m.title,
            paragraphs: [`Hello ${who.customer.name},`, ...m.text.split('\n\n')],
            button: { label: m.button, url: m.link },
            note: 'Anybody with this link can see it. Please keep it to yourself.',
            why: `You get this email because ${m.about} at ${face.name} with this address.`,
          },
        ),
        { retry: true, validUntil: new Date(Date.now() + 2 * DAY) },
      );
      return d.status === 'failed' ? (d.failureReason ?? 'the email was refused') : null;
    } catch (e) {
      return (e as Error).message;
    }
  }
}
