import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db, Filter } from 'mongodb';
import {
  CheckEmailSchema,
  EMAIL_CATEGORY_LABELS,
  EmailLogQuerySchema,
  SaveEmailSettingsSchema,
  EmailTemplateQuerySchema,
  SendTemplateTestSchema,
  SendTestEmailSchema,
  platformCan,
  type EmailCheckResult,
  type EmailDelivery,
  type EmailLogPage,
  type EmailOverview,
  type EmailTemplateInfo,
  type EmailTemplatePreview,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { AccountMailService } from './account-mail.service.js';
import { testMail } from './account-mail.js';
import { withPictures } from './mail-art.js';
import { MailerService, type EmailDeliveryDoc } from './mailer.service.js';
import { checkSmtp, explainSmtpError, smtpFrom } from './smtp.js';
import { emailTemplates, sampleMail } from './templates.js';

const PLATFORM = { tenantId: null };
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Console → Platform configuration → Email (SMTP): settings, checks and the delivery log. */
@Injectable()
export class EmailAdminService {
  private readonly deliveries: Collection<EmailDeliveryDoc>;

  constructor(
    private readonly settings: IntegrationSettingsService,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly mailer: MailerService,
    private readonly mails: AccountMailService,
    private readonly db: TenantDb,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.deliveries = mongo.collection<EmailDeliveryDoc>('email_deliveries');
  }

  async overview(ctx: TenantContext): Promise<EmailOverview> {
    const role = await this.admins.assert(ctx, 'integrations.manage');
    const [views, eff, options, sent24h, queued, failed] = await Promise.all([
      this.settings.list(PLATFORM),
      this.settings.get(null, 'smtp'),
      this.mails.options(),
      this.deliveries.countDocuments({
        status: 'sent',
        createdAt: { $gte: new Date(Date.now() - 86_400_000) },
      }),
      this.deliveries.countDocuments({ status: { $in: ['queued', 'pending'] } }),
      this.deliveries.countDocuments({ status: 'failed' }),
    ]);
    const smtp = views.find((v) => v.provider.id === 'smtp')!;
    return {
      smtp,
      connection: await this.connection(smtp, !!eff),
      passwordUnreadable: !!eff?.unreadable?.includes('password'),
      options,
      linkBase: this.mails.webBase,
      localLinks: this.mails.localLinks,
      counts: { sent24h, queued, failed },
      canManage: platformCan(role, 'integrations.manage'),
    };
  }

  /** "Connected" needs proof: a sign-in that worked and an email accepted with these settings. */
  private async connection(
    v: EmailOverview['smtp'],
    configured: boolean,
  ): Promise<EmailOverview['connection']> {
    if (!configured)
      return {
        state: 'not_set_up',
        message: 'No mail server is set up, so no email can be sent.',
        checkedAt: null,
      };
    if (!v.enabled) return { state: 'off', message: 'Email is switched off.', checkedAt: null };
    const since = v.saved ? new Date(v.saved.updatedAt) : new Date(0);
    const [last] = await this.deliveries
      .find({
        source: { $in: ['platform', 'env'] },
        status: 'sent',
        sentAt: { $gte: since },
      })
      .sort({ createdAt: -1 })
      .limit(1)
      .toArray();
    const t = v.lastTest;
    if (t && !t.ok && !(last?.sentAt && last.sentAt > new Date(t.testedAt)))
      return { state: 'failing', message: t.message, checkedAt: t.testedAt };
    if (last)
      return {
        state: 'connected',
        message: 'Emails are being accepted by the mail server.',
        checkedAt: last.sentAt!.toISOString(),
      };
    if (t?.ok)
      return {
        state: 'verified',
        message: 'The sign-in works. Send a test email to be sure that sending works too.',
        checkedAt: t.testedAt,
      };
    return {
      state: 'not_verified',
      message: 'Saved, but not checked yet.',
      checkedAt: null,
    };
  }

  /** Saves, then signs in to the mail server straight away. */
  async save(ctx: TenantContext, body: unknown, ip: string | null): Promise<EmailOverview> {
    await this.admins.assert(ctx, 'integrations.manage');
    const req = parse(SaveEmailSettingsSchema, body);
    await this.settings.save(
      PLATFORM,
      'smtp',
      { enabled: req.enabled, values: req.values },
      ctx.userId,
    );
    if (req.options) await this.mails.saveOptions(req.options);
    if (req.enabled) await this.settings.test(PLATFORM, 'smtp', undefined, ctx.userId);
    await this.audit.record({
      ctx,
      action: 'platform.integration_saved',
      target: { type: 'integration', id: 'smtp', label: 'Email (SMTP)' },
      // Names of the fields only: never their values.
      metadata: { enabled: req.enabled, fields: Object.keys(req.values) },
      ip,
    });
    return this.overview(ctx);
  }

  async check(ctx: TenantContext, body: unknown): Promise<EmailCheckResult> {
    await this.admins.assert(ctx, 'integrations.manage');
    const req = parse(CheckEmailSchema, body);
    if (req.what === 'authentication')
      return this.settings.test(PLATFORM, 'smtp', req.values, ctx.userId);
    const s = smtpFrom(await this.settings.valuesFor(PLATFORM, 'smtp', req.values));
    if (!s) throw new AppError('VALIDATION_FAILED', 'Fill in the host and the sender address.');
    const started = Date.now();
    try {
      const r = await checkSmtp(s, false);
      return { ...r, testedAt: new Date().toISOString(), latencyMs: Date.now() - started };
    } catch (e) {
      return {
        ok: false,
        message: explainSmtpError(e, s).message,
        testedAt: new Date().toISOString(),
        latencyMs: null,
      };
    }
  }

  /** Sends a real email with the saved settings. */
  async sendTest(ctx: TenantContext, body: unknown, ip: string | null): Promise<EmailDelivery> {
    await this.admins.assert(ctx, 'integrations.manage');
    const { to } = parse(SendTestEmailSchema, body);
    const eff = await this.settings.get(null, 'smtp');
    if (!eff?.enabled)
      throw new AppError('VALIDATION_FAILED', 'Save the settings with email switched on first.');
    const me = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    const d = await this.mailer.deliver(
      null,
      testMail({
        to: { name: to === me?.email ? me.displayName : 'there', email: to },
        brand: await this.mails.brand(null),
        host: smtpFrom(eff.values)?.host ?? '',
        by: me?.displayName ?? 'A Console Admin',
      }),
      { category: 'test' },
    );
    await this.audit.record({
      ctx,
      action: 'platform.integration_test_email',
      target: { type: 'integration', id: 'smtp', label: 'Email (SMTP)' },
      metadata: { to, status: d.status },
      ip,
    });
    return (await this.toDtos([d]))[0]!;
  }

  // ---------- templates ----------

  async templates(ctx: TenantContext): Promise<{ items: EmailTemplateInfo[] }> {
    await this.admins.assert(ctx, 'integrations.manage');
    return { items: emailTemplates() };
  }

  private async sample(ctx: TenantContext, id: string, color?: string, email?: string) {
    const me = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    const made = sampleMail(id, {
      to: {
        name: !email || email === me?.email ? (me?.displayName ?? 'there') : 'there',
        email: email ?? me?.email ?? '',
      },
      base: this.mails.webBase,
      supportEmail: (await this.mails.options()).supportEmail,
      color,
    });
    if (!made) throw notFound('Email template');
    return made;
  }

  /** One email filled with sample names, for the console's preview. */
  async template(ctx: TenantContext, id: string, query: unknown): Promise<EmailTemplatePreview> {
    await this.admins.assert(ctx, 'integrations.manage');
    const { color } = parse(EmailTemplateQuerySchema, query);
    const { info, mail } = await this.sample(ctx, id, color);
    return { ...info, subject: mail.subject, text: mail.text, html: withPictures(mail.html) };
  }

  /** Sends the sample with the saved settings, to see it in a real mail app. */
  async sendTemplateTest(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<EmailDelivery> {
    await this.admins.assert(ctx, 'integrations.manage');
    const { to, color } = parse(SendTemplateTestSchema, body);
    const { info, mail } = await this.sample(ctx, id, color, to);
    const eff = await this.settings.get(null, 'smtp');
    if (!eff?.enabled)
      throw new AppError('VALIDATION_FAILED', 'Save the settings with email switched on first.');
    const d = await this.mailer.deliver(
      null,
      { ...mail, subject: `[Test] ${mail.subject}` },
      { category: 'test' },
    );
    await this.audit.record({
      ctx,
      action: 'platform.integration_test_email',
      target: { type: 'integration', id: 'smtp', label: 'Email (SMTP)' },
      metadata: { to, status: d.status, template: info.id },
      ip,
    });
    return (await this.toDtos([d]))[0]!;
  }

  // ---------- log ----------

  async log(ctx: TenantContext, query: unknown): Promise<EmailLogPage> {
    await this.admins.assert(ctx, 'integrations.manage');
    const q = parse(EmailLogQuerySchema, query);
    const and: Filter<EmailDeliveryDoc>[] = [];
    if (q.status !== 'all') and.push({ status: q.status });
    if (q.category) and.push({ category: q.category });
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      and.push({ $or: [{ to: re }, { subject: re }] });
    }
    if (q.before) {
      const [ms, id] = q.before.split('_');
      const at = new Date(Number(ms));
      if (!id || Number.isNaN(at.getTime())) throw new AppError('VALIDATION_FAILED', 'Bad cursor');
      and.push({ $or: [{ createdAt: { $lt: at } }, { createdAt: at, _id: { $lt: id } }] });
    }
    const rows = await this.deliveries
      .aggregate<EmailDeliveryDoc>([
        { $match: and.length ? { $and: and } : {} },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: q.limit + 1 },
        // Only whether the message is still kept; the message itself never leaves the database.
        { $set: { sealed: { $cond: [{ $eq: [{ $type: '$sealed' }, 'string'] }, 'kept', null] } } },
      ])
      .toArray();
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      items: await this.toDtos(page),
      nextCursor: rows.length > q.limit && last ? `${last.createdAt.getTime()}_${last._id}` : null,
    };
  }

  async retry(ctx: TenantContext, id: string, ip: string | null): Promise<EmailDelivery> {
    await this.admins.assert(ctx, 'integrations.manage');
    const d = await this.mailer.retry(id);
    if (!d)
      throw new AppError(
        'CONFLICT',
        'This email can’t be sent again: it already went out, or its link has expired.',
      );
    await this.audit.record({
      ctx,
      action: 'platform.integration_email_retried',
      tenantId: d.tenantId,
      target: { type: 'email', id: d._id, label: EMAIL_CATEGORY_LABELS[d.category] },
      metadata: { to: d.to, status: d.status },
      ip,
    });
    return (await this.toDtos([d]))[0]!;
  }

  async retryAll(ctx: TenantContext, ip: string | null): Promise<{ queued: number }> {
    await this.admins.assert(ctx, 'integrations.manage');
    const queued = await this.mailer.retryAllFailed();
    if (queued)
      await this.audit.record({
        ctx,
        action: 'platform.integration_email_retried',
        target: { type: 'email', id: 'all', label: `${queued} emails` },
        metadata: { queued },
        ip,
      });
    return { queued };
  }

  private async toDtos(rows: EmailDeliveryDoc[]): Promise<EmailDelivery[]> {
    const ids = [...new Set(rows.map((r) => r.tenantId).filter((x): x is string => !!x))];
    const orgs = new Map(
      (
        await this.db.tenants.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()
      ).map((t) => [t._id, t.name]),
    );
    return rows.map((r) => ({
      id: r._id,
      to: r.to,
      from: r.from,
      subject: r.subject,
      category: r.category,
      organization: r.tenantId
        ? { id: r.tenantId, name: orgs.get(r.tenantId) ?? 'Deleted organization' }
        : null,
      userId: r.userId,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      lastAttemptAt: r.lastAttemptAt?.toISOString() ?? null,
      sentAt: r.sentAt?.toISOString() ?? null,
      nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
      retryCount: Math.max(0, r.attempts - 1),
      smtpResponse: r.smtpResponse,
      failureReason: r.failureReason,
      retryable: (r.status === 'failed' || r.status === 'queued') && !!r.sealed,
    }));
  }
}
