import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import {
  CONSOLE_TENANT_SLUG,
  EmailOptionsSchema,
  NETWORK_TENANT_SLUG,
  type EmailOptions,
} from '@sampledge/contracts';
import { BrandingService } from '../branding/branding.service.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { TenantDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { accountReactivatedMail, accountSuspendedMail } from './account-mail.js';
import { LOGO_CID, SAMPCONNECT_BRAND, mailColor, type MailBrand } from './layout.js';
import { MailerService } from './mailer.service.js';

interface EmailOptionsDoc {
  _id: 'platform';
  inviteDays?: number;
  supportEmail?: string | null;
  /** Switched in the Master Console (docs/master-console.md); on unless it says false. */
  inviteNewClients?: boolean;
}

const RETRY_DAYS = 3;

/** Branding, links and options shared by account emails, and the suspend / reactivate emails. */
@Injectable()
export class AccountMailService {
  private readonly log = new Logger(AccountMailService.name);
  private readonly optionsCol: Collection<EmailOptionsDoc>;

  constructor(
    private readonly db: TenantDb,
    private readonly mailer: MailerService,
    private readonly branding: BrandingService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.optionsCol = mongo.collection<EmailOptionsDoc>('email_settings');
  }

  get webBase(): string {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  /** Other people's computers and mail apps can't open localhost addresses. */
  get localLinks(): boolean {
    return /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(this.webBase);
  }

  loginUrl(t: Pick<TenantDoc, 'slug'>): string {
    return `${this.webBase}/${t.slug === CONSOLE_TENANT_SLUG ? 'console' : 'login'}`;
  }

  async options(): Promise<EmailOptions> {
    const d = await this.optionsCol.findOne({ _id: 'platform' });
    return EmailOptionsSchema.parse({ inviteDays: d?.inviteDays, supportEmail: d?.supportEmail });
  }

  async saveOptions(o: EmailOptions): Promise<void> {
    await this.optionsCol.updateOne({ _id: 'platform' }, { $set: o }, { upsert: true });
  }

  /** Whether a new client's first Super Admin gets the invitation by email. */
  async invitesNewClients(): Promise<boolean> {
    const d = await this.optionsCol.findOne({ _id: 'platform' });
    return d?.inviteNewClients !== false;
  }

  async inviteNewClients(on: boolean): Promise<void> {
    await this.optionsCol.updateOne(
      { _id: 'platform' },
      { $set: { inviteNewClients: on } },
      { upsert: true },
    );
  }

  /** `t` null, the console and personal accounts carry SampConnect's own look. */
  async brand(t: TenantDoc | null): Promise<MailBrand> {
    const own = !!t && t.slug !== CONSOLE_TENANT_SLUG && t.slug !== NETWORK_TENANT_SLUG;
    const { supportEmail } = await this.options();
    if (!own) return { ...SAMPCONNECT_BRAND, supportEmail };
    const b = BrandingService.resolve(t);
    // Other people's mail apps can't load a logo from a localhost address.
    const logo = this.localLinks ? null : this.branding.logoUrl(t);
    return {
      appName: b.appName ?? 'SampConnect',
      organizationName: t.name,
      logoUrl: logo ?? (b.appName || b.hidePoweredBy ? null : LOGO_CID),
      color: mailColor(b.primary),
      supportEmail: b.supportEmail ?? (b.supportUrl ? null : supportEmail),
      supportUrl: b.supportUrl ?? null,
      poweredBy: !b.hidePoweredBy,
    };
  }

  /** Tells one person that their account was paused or switched back on. Never throws. */
  async accessChanged(
    tenantId: string,
    userId: string,
    change: 'suspended' | 'reactivated',
    whole = false,
  ): Promise<void> {
    try {
      const [t, u] = await Promise.all([
        this.db.tenants.findOne({ _id: tenantId }),
        this.db.for(tenantId).users.findOne({ _id: userId }),
      ]);
      if (!t || !u || u.deletedAt) return;
      const to = { name: u.displayName, email: u.email };
      const brand = await this.brand(t);
      const category = change === 'suspended' ? 'account_suspended' : 'account_reactivated';
      await this.mailer.deliver(
        tenantId,
        change === 'suspended'
          ? accountSuspendedMail({ to, brand, whole })
          : accountReactivatedMail({ to, brand, whole, loginUrl: this.loginUrl(t) }),
        {
          category,
          userId,
          retry: true,
          validUntil: new Date(Date.now() + RETRY_DAYS * 86_400_000),
        },
      );
    } catch (e) {
      this.log.warn(`${change} email for ${userId}: ${(e as Error).message}`);
    }
  }

  /** The whole organization was paused or switched on: its Super Admins are told. */
  async organizationChanged(tenantId: string, change: 'suspended' | 'reactivated') {
    const admins = await this.db
      .for(tenantId)
      .memberships.find({ $or: [{ role: 'owner' }, { 'adminAccess.level': 'full' }] } as never)
      .toArray();
    for (const m of admins) {
      const u = await this.db
        .for(tenantId)
        .users.findOne({ _id: m.userId }, { projection: { status: 1, pendingInvite: 1 } });
      if (u?.status === 'active' && !u.pendingInvite)
        await this.accessChanged(tenantId, m.userId, change, true);
    }
  }
}
