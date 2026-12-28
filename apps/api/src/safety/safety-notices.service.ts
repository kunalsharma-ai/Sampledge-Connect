import { Injectable, Logger } from '@nestjs/common';
import {
  CONSOLE_TENANT_SLUG,
  NETWORK_TENANT_SLUG,
  SAFETY_CATEGORY_INFO,
  SAFETY_SEVERITY_LABELS,
  SAFETY_SURFACE_LABELS,
  platformCan,
  type SafetyAppealStatus,
  type SafetyCategory,
  type SafetySettings,
  type SafetySeverity,
  type SafetySurface,
} from '@sampledge/contracts';
import { TenantDb } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import type { MailBrand } from '../mail/layout.js';
import { MailerService, type OutgoingMail } from '../mail/mailer.service.js';
import {
  safetyAlertMail,
  safetyAppealMail,
  safetyBannedMail,
  safetyRestoredMail,
  safetySuspendedMail,
  safetyWarningMail,
} from '../mail/safety-mail.js';
import type { Identity } from '../network/linked-identity.js';
import { SafetyGate } from './gate.js';
import type { SafetyAccountDoc, SafetyLockDoc } from './store.js';

const DAY = 86_400_000;
const EMAIL_LINK_DAYS = 30;
type AlertKind = Parameters<typeof safetyAlertMail>[0]['kind'];

/**
 * The emails of Trust & Safety (docs/safety.md → Emails). Sending never holds up or undoes a
 * safety decision: everything here runs on its own, is retried and lands in the delivery log.
 */
@Injectable()
export class SafetyNotices {
  private readonly log = new Logger(SafetyNotices.name);
  constructor(
    private readonly db: TenantDb,
    private readonly mailer: MailerService,
    private readonly account: AccountMailService,
    private readonly gate: SafetyGate,
  ) {}

  async supportEmail(s: SafetySettings): Promise<string | null> {
    return s.notices.supportEmail ?? (await this.account.options()).supportEmail ?? null;
  }

  private run(what: string, fn: () => Promise<unknown>) {
    void fn().catch((e: unknown) => this.log.warn(`${what}: ${(e as Error).message}`));
  }

  private async brand(s: SafetySettings): Promise<MailBrand> {
    return { ...(await this.account.brand(null)), supportEmail: await this.supportEmail(s) };
  }

  private async to(who: Identity) {
    const u = await this.db
      .for(who.tenantId)
      .users.findOne(
        { _id: who.userId },
        { projection: { displayName: 1, email: 1, deletedAt: 1 } },
      );
    return u?.email && !u.deletedAt ? { name: u.displayName, email: u.email } : null;
  }

  private send(
    who: Identity,
    category: 'warning' | 'suspended' | 'banned' | 'restored' | 'appeal',
    mail: OutgoingMail,
  ) {
    return this.mailer.deliver(who.tenantId, mail, {
      category: `account_safety_${category}`,
      userId: who.userId,
      retry: true,
      validUntil: new Date(Date.now() + 3 * DAY),
    });
  }

  /** Opens the appeal page of this account; the token sits after # so servers never log it. */
  private async portal(who: Identity) {
    const token = await this.gate.mintToken(who.tenantId, who.userId, EMAIL_LINK_DAYS);
    return `${this.account.webBase}/appeal#t=${token}`;
  }

  warned(
    who: Identity,
    s: SafetySettings,
    v: {
      number: number;
      title: string;
      category: SafetyCategory;
      surface: SafetySurface;
      left: number;
      nextHours: number | null;
      manual?: boolean;
    },
  ) {
    if (!s.notices.warningEmail) return;
    this.run('Warning email', async () => {
      const to = await this.to(who);
      if (!to) return;
      await this.send(
        who,
        'warning',
        safetyWarningMail({
          to,
          brand: await this.brand(s),
          number: v.number,
          heading: v.title,
          category: SAFETY_CATEGORY_INFO[v.category].label,
          place: SAFETY_SURFACE_LABELS[v.surface],
          at: new Date(),
          left: v.left,
          nextHours: v.nextHours,
          manual: v.manual,
          link: `${this.account.webBase}/app`,
        }),
      );
    });
  }

  suspended(who: Identity, s: SafetySettings, lock: SafetyLockDoc, o: { extended?: boolean } = {}) {
    this.run('Suspension email', async () => {
      const to = await this.to(who);
      if (!to) return;
      await this.send(
        who,
        'suspended',
        safetySuspendedMail({
          to,
          brand: await this.brand(s),
          category: SAFETY_CATEGORY_INFO[lock.category].label,
          at: lock.at,
          until: lock.until,
          hours: lock.until
            ? Math.round((lock.until.getTime() - lock.at.getTime()) / 3_600_000)
            : null,
          needsApproval: lock.restore === 'console',
          caseNo: lock.caseNo,
          extended: o.extended,
          review: lock.kind === 'review',
          link: await this.portal(who),
        }),
      );
    });
  }

  banned(who: Identity, s: SafetySettings, category: SafetyCategory, caseNo: string | null) {
    this.run('Permanent restriction email', async () => {
      const to = await this.to(who);
      if (!to) return;
      await this.send(
        who,
        'banned',
        safetyBannedMail({
          to,
          brand: await this.brand(s),
          category: SAFETY_CATEGORY_INFO[category].label,
          at: new Date(),
          caseNo,
          link: await this.portal(who),
        }),
      );
    });
  }

  restored(who: Identity, s: SafetySettings, caseNo: string | null) {
    this.run('Restored email', async () => {
      const [to, t] = await Promise.all([
        this.to(who),
        this.db.tenants.findOne({ _id: who.tenantId }),
      ]);
      if (!to || !t) return;
      await this.send(
        who,
        'restored',
        safetyRestoredMail({
          to,
          brand: await this.brand(s),
          at: new Date(),
          caseNo,
          loginUrl: this.account.loginUrl(t),
        }),
      );
    });
  }

  appeal(
    who: Identity,
    s: SafetySettings,
    a: { appealNo: string; status: SafetyAppealStatus; note: string },
  ) {
    this.run('Appeal email', async () => {
      const to = await this.to(who);
      if (!to) return;
      await this.send(
        who,
        'appeal',
        safetyAppealMail({ to, brand: await this.brand(s), ...a, link: await this.portal(who) }),
      );
    });
  }

  /** Everyone who may give an account back, plus the extra addresses from the settings. */
  async consoleRecipients(s: SafetySettings): Promise<{ name: string; email: string }[]> {
    const out = new Map<string, { name: string; email: string }>();
    if (s.notices.notifyOperators) {
      const admins = (await this.db.platformAdmins.find({}).toArray()).filter((a) =>
        platformCan(a.role, 'safety.ban'),
      );
      for (const a of admins) {
        const u = await this.db
          .for(a.tenantId)
          .users.findOne(
            { _id: a.userId, status: 'active' },
            { projection: { displayName: 1, email: 1 } },
          );
        if (u) out.set(u.email.toLowerCase(), { name: u.displayName, email: u.email });
      }
    }
    for (const email of s.notices.recipients)
      if (!out.has(email)) out.set(email, { name: 'Trust & Safety team', email });
    return [...out.values()];
  }

  /** One alert to the Console about a person. */
  alert(
    kind: AlertKind,
    s: SafetySettings,
    acct: SafetyAccountDoc,
    v: {
      category: SafetyCategory;
      severity: SafetySeverity;
      surface?: SafetySurface | null;
      caseNo: string | null;
      appealNo?: string | null;
    },
  ) {
    this.run('Console alert', async () => {
      const [recipients, t, u, brand] = await Promise.all([
        this.consoleRecipients(s),
        this.db.tenants.findOne({ _id: acct.tenantId }, { projection: { name: 1, slug: 1 } }),
        this.db
          .for(acct.tenantId)
          .users.findOne({ _id: acct.userId }, { projection: { displayName: 1, email: 1 } }),
        this.brand(s),
      ]);
      const own = !!t && t.slug !== NETWORK_TENANT_SLUG && t.slug !== CONSOLE_TENANT_SLUG;
      const tab =
        kind === 'appeal' || kind === 'answer'
          ? 'safety-appeals'
          : kind === 'critical'
            ? 'safety-cases'
            : 'safety-suspended';
      await Promise.all(
        recipients.map((to) =>
          this.mailer.deliver(
            null,
            safetyAlertMail({
              to,
              brand,
              kind,
              person: {
                name: u?.displayName ?? acct.name,
                email: u?.email ?? acct.email,
                userId: acct.userId,
                organization: own ? t.name : 'Personal account',
                accountType: own ? 'Work account' : 'Personal account',
              },
              category: SAFETY_CATEGORY_INFO[v.category].label,
              severity: SAFETY_SEVERITY_LABELS[v.severity],
              place: v.surface ? SAFETY_SURFACE_LABELS[v.surface] : null,
              strikes: acct.points,
              suspensions: acct.suspendedAt?.length ?? 0,
              at: new Date(),
              until: acct.lock?.until ?? null,
              caseNo: v.caseNo,
              appealNo: v.appealNo,
              link: `${this.account.webBase}/console?tab=${tab}`,
            }),
            {
              category: 'safety_alert',
              retry: true,
              validUntil: new Date(Date.now() + 3 * DAY),
            },
          ),
        ),
      );
    });
  }
}
