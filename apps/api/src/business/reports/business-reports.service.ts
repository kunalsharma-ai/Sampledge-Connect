import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  REPORT_METRIC_KEYS,
  REPORT_PARTS,
  ReportQuerySchema,
  BusinessSavedReportSchema,
  addDays,
  addMonths,
  fromWallClock,
  reportChangeText,
  reportValue,
  wallClock,
  type BusinessReport,
  type BusinessReportsHome,
  type BusinessSavedReport,
  type ReportMetricKey,
  type ReportQuery,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { BusinessReportDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { AccountMailService } from '../../mail/account-mail.service.js';
import { renderMail } from '../../mail/layout.js';
import { MailerService } from '../../mail/mailer.service.js';
import { runJob } from '../../health/jobs.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CrmService } from '../crm.service.js';
import { CustomersService } from '../customers.service.js';
import { REPORT_FILES, reportFile, type ReportFile } from './report-files.js';
import { ReportNumbers } from './report-numbers.service.js';

const SWEEP_MS = 60_000;
/** The numbers of the overview, in this order. */
const OVERVIEW: ReportMetricKey[] = [
  'contacts_added',
  'deals_value',
  'orders_value',
  'bookings_made',
  'messages_sent',
  'chats_new',
  'chats_first_reply',
  'chats_solved',
  'members_new',
  'feedback_csat',
];

/** The next time a report is sent, after `now`, at the business's own clock. */
export function nextSend(
  send: NonNullable<BusinessReportDoc['send']>,
  timeZone: string,
  now: Date,
): Date {
  const today = wallClock(now, timeZone).date;
  for (let i = 0; i <= 62; i++) {
    const day = addDays(today, i);
    const d = new Date(`${day}T00:00:00Z`);
    if (send.every === 'week' && d.getUTCDay() !== send.weekday) continue;
    if (send.every === 'month' && d.getUTCDate() !== send.monthDay) continue;
    const at = fromWallClock(day, send.time, timeZone);
    if (at > now) return at;
  }
  return fromWallClock(addMonths(today, 1), send.time, timeZone);
}

/** Business → Analytics & Reports (docs/business-reports.md). */
@Injectable()
export class BusinessReportsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('BusinessReports');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly numbers: ReportNumbers,
    private readonly access: BusinessAccessService,
    private readonly crm: CrmService,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailerService,
    private readonly accountMail: AccountMailService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const sweep = async () => {
      const ok = await this.redis.set('lock:breports:sweep', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.sendDue();
    };
    this.timer = setInterval(() => void runJob('business.reports', sweep), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private viewer(ctx: TenantContext) {
    return { userId: ctx.userId, manager: this.crm.isManager(ctx) };
  }
  private async changed(tenantId: string) {
    const people = await this.access.holders(tenantId, 'analytics');
    this.realtime.toUsers(tenantId, people, 'business:changed', { area: 'reports' });
  }

  // ─── looking ────────────────────────────────────────────────────────────

  async home(ctx: TenantContext): Promise<BusinessReportsHome> {
    const t = this.db.for(ctx.tenantId);
    const manager = this.crm.isManager(ctx);
    const [timeZone, parts, waiting, overview, campaigns, saved, ids, limits] = await Promise.all([
      this.numbers.timeZone(ctx.tenantId),
      this.numbers.parts(ctx.tenantId),
      this.numbers.waiting(ctx.tenantId),
      this.numbers.build(
        ctx.tenantId,
        'Overview',
        { ...parse(ReportQuerySchema, {}), metrics: OVERVIEW },
        this.viewer(ctx),
      ),
      t.marketing_campaigns
        .find(
          { isTemplate: false },
          { projection: { name: 1 }, sort: { updatedAt: -1 }, limit: 200 },
        )
        .toArray(),
      t.business_reports.find({}, { sort: { name: 1 }, limit: 1000 }).toArray(),
      manager ? this.access.holders(ctx.tenantId, 'analytics') : [ctx.userId],
      this.access.supportLimits(ctx.tenantId),
    ]);
    const names = await this.names(ctx.tenantId, [...ids, ...saved.map((r) => r.createdBy)]);
    return {
      timeZone,
      parts,
      waiting,
      // The overview is numbers only; the reports have the tables.
      overview: { ...overview, sections: overview.sections.map((s) => ({ ...s, tables: [] })) },
      campaigns: campaigns.map((c) => ({ id: c._id, name: c.name })),
      saved: saved.map((r) => this.view(r, names)),
      people: ids.flatMap((id) => (names.has(id) ? [{ userId: id, name: names.get(id)! }] : [])),
      canManage: manager,
      maxReports: limits.maxReports,
    };
  }

  private async names(tenantId: string, ids: string[]) {
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: [...new Set(ids)] }, status: 'active' },
        { projection: { displayName: 1 } },
      )
      .toArray();
    return new Map(users.map((u) => [u._id, u.displayName]));
  }
  private view(r: BusinessReportDoc, names: Map<string, string>): BusinessSavedReport {
    return {
      ...queryOf(r),
      id: r._id,
      name: r.name,
      send: r.send,
      createdByName: names.get(r.createdBy) ?? 'Somebody',
      nextAt: r.nextAt?.toISOString() ?? null,
      lastSentAt: r.lastSentAt?.toISOString() ?? null,
      problem: r.problem,
    };
  }

  /** `?period=30&parts=orders,support&metrics=…`: from the address, or a saved report by its id. */
  private async asked(ctx: TenantContext, q: Record<string, string>) {
    if (q.id) {
      const r = await this.db.for(ctx.tenantId).business_reports.findOne({ _id: q.id });
      if (!r) throw notFound('Report');
      return { name: r.name, query: queryOf(r) };
    }
    const list = (v: string | undefined) => (v ? v.split(',').filter(Boolean) : []);
    const text = (v: string | undefined) => v || null;
    const query = parse(ReportQuerySchema, {
      ...(q.period ? { period: q.period } : {}),
      ...(q.compare ? { compare: q.compare } : {}),
      from: text(q.from),
      to: text(q.to),
      parts: list(q.parts),
      metrics: list(q.metrics),
      campaignId: text(q.campaignId),
      channel: text(q.channel),
    });
    return { name: (q.name ?? '').trim().slice(0, 80) || 'Business report', query };
  }

  async report(ctx: TenantContext, q: Record<string, string>): Promise<BusinessReport> {
    const { name, query } = await this.asked(ctx, q);
    return this.numbers.build(ctx.tenantId, name, query, this.viewer(ctx));
  }

  async file(ctx: TenantContext, format: string, q: Record<string, string>) {
    if (!(format in REPORT_FILES)) throw notFound('File');
    const r = await this.report(ctx, q);
    const face = await this.customers.face(ctx.tenantId);
    const out = await reportFile(r, face.name, format as ReportFile);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'reports.exported',
      target: { type: 'business_report', id: q.id ?? ctx.tenantId },
      metadata: { name: r.name, format, from: r.from, to: r.to },
    });
    return out;
  }

  // ─── saved reports ──────────────────────────────────────────────────────

  async save(ctx: TenantContext, id: string | null, body: unknown): Promise<BusinessReportsHome> {
    this.assertManager(ctx);
    const input = parse(BusinessSavedReportSchema, body);
    const t = this.db.for(ctx.tenantId);
    const have = id ? await t.business_reports.findOne({ _id: id }) : null;
    if (id && !have) throw notFound('Report');
    if (!id) {
      const [{ maxReports }, n] = await Promise.all([
        this.access.supportLimits(ctx.tenantId),
        t.business_reports.countDocuments({}),
      ]);
      if (maxReports !== null && n >= maxReports)
        throw new AppError(
          'CONFLICT',
          `Your workspace can save ${maxReports} reports. Delete one, or ask SampConnect for more.`,
          { reason: 'limit', limit: 'maxReports', max: maxReports },
        );
    }
    if (input.send) {
      const may = new Set(await this.access.holders(ctx.tenantId, 'analytics'));
      if (input.send.to.some((u) => !may.has(u)))
        throw new AppError(
          'VALIDATION_FAILED',
          'Only people who have Analytics & Reports can get a report.',
        );
    }
    const now = new Date();
    const tz = await this.numbers.timeZone(ctx.tenantId);
    const set = {
      ...input,
      nextAt: input.send ? nextSend(input.send, tz, now) : null,
      problem: null,
      updatedAt: now,
    };
    let savedId = id;
    if (have) await t.business_reports.updateOne({ _id: have._id }, { $set: set });
    else
      savedId = (
        await t.business_reports.insertOne({
          ...set,
          lastSentAt: null,
          createdBy: ctx.userId,
          createdAt: now,
        })
      )._id;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'reports.saved',
      target: { type: 'business_report', id: savedId! },
      metadata: { name: input.name, sentTo: input.send?.to.length ?? 0 },
    });
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  async remove(ctx: TenantContext, id: string): Promise<BusinessReportsHome> {
    this.assertManager(ctx);
    const t = this.db.for(ctx.tenantId);
    const r = await t.business_reports.findOne({ _id: id });
    if (!r) throw notFound('Report');
    await t.business_reports.deleteMany({ _id: id });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'reports.deleted',
      target: { type: 'business_report', id },
      metadata: { name: r.name },
    });
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  private assertManager(ctx: TenantContext) {
    if (!this.crm.isManager(ctx))
      throw forbidden('Only a Business manager can save and send reports.');
  }

  /** "Send it now", to the people of the report. */
  async sendNow(ctx: TenantContext, id: string): Promise<BusinessReportsHome> {
    this.assertManager(ctx);
    const r = await this.db.for(ctx.tenantId).business_reports.findOne({ _id: id });
    if (!r) throw notFound('Report');
    if (!r.send) throw new AppError('VALIDATION_FAILED', 'Choose first who gets this report.');
    await this.send(r);
    await this.changed(ctx.tenantId);
    return this.home(ctx);
  }

  // ─── by itself ──────────────────────────────────────────────────────────

  /** Each report is taken before it is sent: a restart in between skips one, never sends two. */
  async sendDue(now = new Date()): Promise<number> {
    let n = 0;
    for (; n < 200; n++) {
      const due = await this.db.unscoped.business_reports.findOne(
        { nextAt: { $lte: now } },
        { sort: { nextAt: 1 } },
      );
      if (!due?.send) break;
      const tz = await this.numbers.timeZone(due.tenantId);
      const took = await this.db.unscoped.business_reports.updateOne(
        { _id: due._id, tenantId: due.tenantId, nextAt: due.nextAt },
        { $set: { nextAt: nextSend(due.send, tz, now) } },
      );
      if (!took.modifiedCount) continue;
      if (!(await this.access.allows(due.tenantId, 'analytics'))) continue;
      await this.send(due);
      await this.changed(due.tenantId);
    }
    return n;
  }

  /**
   * The key numbers by email and a notification; the whole report opens in SampConnect, so its
   * numbers and names stay behind the sign-in. Each person gets what they may see.
   */
  private async send(r: BusinessReportDoc) {
    const t = this.db.for(r.tenantId);
    let problem: string | null = null;
    let sent = 0;
    try {
      const may = new Set(await this.access.holders(r.tenantId, 'analytics'));
      const people = await t.users
        .find(
          { _id: { $in: r.send!.to.filter((u) => may.has(u)) }, status: 'active' },
          { projection: { displayName: 1, email: 1 } },
        )
        .toArray();
      if (!people.length) problem = 'Nobody on the list has Analytics & Reports any more';
      else {
        const report = await this.numbers.build(r.tenantId, r.name, queryOf(r), {
          userId: '',
          manager: false,
        });
        const facts = report.sections
          .flatMap((s) => s.metrics)
          .filter((m) => m.value !== null)
          .slice(0, 16)
          .map((m): [string, string] => {
            const change = reportChangeText(m);
            const value = reportValue(m.value, m.unit, report.currency);
            return [m.label, change ? `${value} (${change})` : value];
          });
        await this.notifications.notifyBusiness(r.tenantId, {
          userIds: people.map((p) => p._id),
          actorId: r.createdBy,
          client: { name: r.name, does: 'is ready' },
          target: `reports:${r._id}`,
          title: `${r.name} is ready`,
          preview: facts
            .slice(0, 3)
            .map(([k, v]) => `${k}: ${v}`)
            .join(' · '),
        });
        if (!(await this.mailer.enabled(r.tenantId)))
          problem = 'Email is not set up, so only the notification went out';
        else {
          const [tenant, face] = await Promise.all([
            this.db.tenants.findOne({ _id: r.tenantId }),
            this.customers.face(r.tenantId),
          ]);
          const brand = { ...(await this.accountMail.brand(tenant)), organizationName: face.name };
          for (const p of people) {
            const d = await this.mailer.deliver(
              r.tenantId,
              renderMail(
                { name: p.displayName, email: p.email },
                `${r.name}: ${face.name}`,
                brand,
                {
                  art: 'confirm-email',
                  eyebrow: 'Business report',
                  preview: `${report.from} to ${report.to}`,
                  title: r.name,
                  paragraphs: [
                    `The numbers from ${report.from} to ${report.to}, compared with ${report.compareFrom} to ${report.compareTo}.`,
                  ],
                  facts,
                  button: {
                    label: 'Open the whole report',
                    url: `${(this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '')}/app?space=work&biz=reports:${r._id}&k=business_alert`,
                  },
                  note: 'The report opens after you sign in. There you can also download it as Excel or PDF.',
                  why: `You get this email because a manager of ${face.name} chose you for this report. They can stop it under Business, Analytics & Reports.`,
                },
              ),
              { retry: true, validUntil: new Date(Date.now() + 86_400_000) },
            );
            if (d.status === 'failed') problem = d.failureReason ?? 'An email was refused';
            else sent++;
          }
        }
      }
    } catch (e) {
      problem = (e as Error).message;
      this.log.warn(`report ${r._id} not sent: ${problem}`);
    }
    await t.business_reports.updateOne(
      { _id: r._id },
      { $set: { problem, ...(sent ? { lastSentAt: new Date() } : {}) } },
    );
  }
}

const queryOf = (r: ReportQuery): ReportQuery => ({
  period: r.period,
  from: r.from,
  to: r.to,
  compare: r.compare,
  // A number that is not counted any more is left out rather than breaking the report.
  parts: r.parts.filter((p) => REPORT_PARTS.includes(p)),
  metrics: r.metrics.filter((m) => REPORT_METRIC_KEYS.includes(m)),
  campaignId: r.campaignId,
  channel: r.channel,
});
