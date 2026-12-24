import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DEFAULT_HEALTH_ALERT_SETTINGS,
  HEALTH_ALERT_KINDS,
  HealthAlertSettingsSchema,
  healthAlertText,
  healthIsTimed,
  platformCan,
  type HealthAlert,
  type HealthAlertKind,
  type HealthAlertSettings,
  type HealthAlertsView,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { HealthAlertDoc, HealthHourDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { MailerService } from '../mail/mailer.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { healthAlertMail } from './health-alerts.mail.js';
import { PLATFORM, SLOT_MS, percentile, sumFields, tallyOf } from './health-history.service.js';
import { runJob } from './jobs.js';
import { addTally, emptyTally, type HealthTally } from './metrics.js';

const MINUTE = 60_000;
/** Under the limit for this long before a problem is called over. */
const CLEAR_MS = 10 * MINUTE;
/** Back within this time is the same problem again: it reopens without a new email. */
const REOPEN_MS = 60 * MINUTE;

export interface Problem {
  kind: HealthAlertKind;
  subject: string | null;
  value: number;
  limit: number;
}

/** The rules, applied to the last minutes' counts. Interruptions are found by `gaps`. */
export function problemsIn(slots: HealthHourDoc[], s: HealthAlertSettings): Problem[] {
  const out: Problem[] = [];
  const r = s.rules;
  const parts = new Map<string, HealthTally>();
  const platform: HealthHourDoc[] = [];
  for (const doc of slots) {
    if (doc.module === PLATFORM) {
      platform.push(doc);
      continue;
    }
    const t = parts.get(doc.module) ?? emptyTally();
    addTally(t, tallyOf(doc));
    parts.set(doc.module, t);
  }
  for (const [part, t] of parts) {
    if (t.requests < s.minRequests) continue;
    const percent = Math.round((t.errors / t.requests) * 1000) / 10;
    if (r.errors.on && percent >= r.errors.limit)
      out.push({ kind: 'errors', subject: part, value: percent, limit: r.errors.limit });
    const p95 = healthIsTimed(part) ? (percentile(t.bands, 0.95) ?? 0) : 0;
    if (r.slow.on && p95 >= r.slow.limit)
      out.push({ kind: 'slow', subject: part, value: p95, limit: r.slow.limit });
  }
  if (r.jobs.on)
    for (const [job, n] of sumFields(platform, 'failedJobs'))
      if (n >= r.jobs.limit)
        out.push({ kind: 'jobs', subject: job.replace(/:/g, '.'), value: n, limit: r.jobs.limit });
  const away = platform.reduce((n, p) => n + Object.keys(p.cacheDown ?? {}).length, 0);
  if (r.cache.on && away >= r.cache.limit)
    out.push({ kind: 'cache', subject: null, value: away, limit: r.cache.limit });
  const screens = sumFields(platform, 'appErrors').reduce((n, [, x]) => n + x, 0);
  if (r.screens.on && screens >= r.screens.limit)
    out.push({ kind: 'screens', subject: null, value: screens, limit: r.screens.limit });
  return out;
}

/** Stretches without any sign of life, between two minutes that had one (epoch ms). */
export function gaps(
  hours: Pick<HealthHourDoc, 'at' | 'up'>[],
  minutes: number,
): { from: number; to: number; minutes: number }[] {
  const alive = hours
    .flatMap((h) => Object.keys(h.up ?? {}).map((m) => h.at.getTime() + Number(m) * MINUTE))
    .sort((a, b) => a - b);
  const out = [];
  for (let i = 1; i < alive.length; i++) {
    const missing = (alive[i]! - alive[i - 1]!) / MINUTE - 1;
    if (missing >= minutes)
      out.push({ from: alive[i - 1]! + MINUTE, to: alive[i]!, minutes: missing });
  }
  return out;
}

/**
 * Health alerts (docs/monitoring.md → Health alerts). Every minute each API server compares the
 * last minutes' counts with the limits set in the console. The database decides who opens or
 * closes a problem, so several servers never send the same email twice, and it works while the
 * cache is the thing that is broken.
 */
@Injectable()
export class HealthAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('HealthAlerts');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly mailer: MailerService,
    private readonly realtime: RealtimePublisher,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('health.alerts', () => this.check()), MINUTE);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private get alerts() {
    return this.db.raw.collection<HealthAlertDoc>('platform_health_alerts');
  }

  async settings(): Promise<HealthAlertSettings> {
    const saved = (await this.db.platformSettings.findOne({ _id: 'health-alerts' }))?.healthAlerts;
    const d = DEFAULT_HEALTH_ALERT_SETTINGS;
    return { ...d, ...saved, rules: { ...d.rules, ...saved?.rules } };
  }

  /** One pass. Public for tests. */
  async check(now = Date.now()): Promise<void> {
    const s = await this.settings();
    if (!s.on) return;
    const [slots, hours, open] = await Promise.all([
      this.db.raw
        .collection<HealthHourDoc>('platform_health_recent')
        .find({ at: { $gt: new Date(now - s.windowMinutes * MINUTE - SLOT_MS) } })
        .toArray(),
      // The last hours anything was alive in, so a long interruption is seen too.
      s.rules.down.on
        ? this.db.raw
            .collection<HealthHourDoc>('platform_health_hours')
            .find({ module: PLATFORM, at: { $lte: new Date(now) } })
            .sort({ at: -1 })
            .limit(3)
            .toArray()
        : [],
      this.alerts.find({ open: true }).toArray(),
    ]);
    const at = new Date(now);
    const started: HealthAlertDoc[] = [];
    const over: HealthAlertDoc[] = [];
    const current = new Set<string>();

    for (const p of problemsIn(slots, s)) {
      const key = `${p.kind}|${p.subject ?? ''}`;
      current.add(key);
      const known = open.find((a) => a.key === key);
      if (known) {
        await this.alerts.updateOne(
          { _id: known._id, open: true },
          { $set: { value: p.value, limit: p.limit, clearSince: null }, $max: { worst: p.value } },
        );
        continue;
      }
      const again = await this.reopen(key, p, now);
      if (again) continue;
      const doc = this.doc(key, p, at);
      if (await this.insert(doc)) started.push(doc);
    }

    for (const a of open) {
      if (current.has(a.key)) continue;
      if (!s.rules[a.kind].on) {
        // The rule was turned off: nothing to tell anyone about.
        await this.close(a._id, at);
        continue;
      }
      if (!a.clearSince)
        await this.alerts.updateOne(
          { _id: a._id, open: true, clearSince: null },
          { $set: { clearSince: at } },
        );
      else if (now - a.clearSince.getTime() >= CLEAR_MS) {
        const done = await this.close(a._id, a.clearSince);
        if (done) over.push(done);
      }
    }

    for (const g of gaps(hours, s.rules.down.limit)) {
      // Already over when it can be seen. The id makes it one alert however often it is seen.
      if (now - g.to > REOPEN_MS) continue;
      const doc: HealthAlertDoc = {
        ...this.doc('down|', downProblem(g.minutes, s), new Date(g.from)),
        _id: `down-${g.from}`,
        open: false,
        endedAt: new Date(g.to),
      };
      if (await this.insert(doc)) started.push(doc);
    }

    if (started.length || over.length || open.length || current.size)
      this.realtime.toPlatform('platform:changed', { area: 'system' });
    for (const a of started) this.log.warn(healthAlertText(a));
    const tell = s.emailWhenOver ? over : [];
    if (s.email && (started.length || tell.length)) await this.email(s, started, tell);
  }

  private doc(key: string, p: Problem, at: Date): HealthAlertDoc {
    return {
      _id: newId(),
      key,
      kind: p.kind,
      subject: p.subject,
      open: true,
      startedAt: at,
      clearSince: null,
      endedAt: null,
      value: p.value,
      worst: p.value,
      limit: p.limit,
      takenBy: null,
      emailed: null,
    };
  }

  /** False when another server was first. */
  private async insert(doc: HealthAlertDoc): Promise<boolean> {
    try {
      await this.alerts.insertOne(doc);
      return true;
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return false;
      throw e;
    }
  }

  private async reopen(key: string, p: Problem, now: number): Promise<boolean> {
    try {
      const r = await this.alerts.updateOne(
        { key, open: false, endedAt: { $gte: new Date(now - REOPEN_MS) } },
        {
          $set: { open: true, endedAt: null, clearSince: null, value: p.value, limit: p.limit },
          $max: { worst: p.value },
        },
      );
      return r.modifiedCount > 0;
    } catch (e) {
      // Another server opened it in between.
      if ((e as { code?: number }).code === 11000) return true;
      throw e;
    }
  }

  private close(id: string, endedAt: Date) {
    return this.alerts.findOneAndUpdate(
      { _id: id, open: true },
      { $set: { open: false, endedAt } },
      { returnDocument: 'after' },
    );
  }

  // ── who is told ───────────────────────────────────────────────────────────

  /** Console admins who can see System health, with whether they get the emails by default. */
  private async people() {
    const tenantId = await this.admins.consoleId();
    if (!tenantId) return [];
    const roles = await this.db.platformAdmins.find({ tenantId }).toArray();
    const users = await this.db
      .for(tenantId)
      .users.find({ _id: { $in: roles.map((r) => r.userId) }, status: 'active' })
      .project<{ _id: string; displayName: string; email: string }>({ displayName: 1, email: 1 })
      .toArray();
    return users
      .map((u) => ({
        userId: u._id,
        name: u.displayName,
        email: u.email,
        byDefault: platformCan(roles.find((r) => r.userId === u._id)?.role, 'system.manage'),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private get link() {
    return `${(this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '')}/console?tab=system`;
  }

  private async email(s: HealthAlertSettings, started: HealthAlertDoc[], over: HealthAlertDoc[]) {
    if (!(await this.mailer.enabled(null))) return;
    const to = (await this.people()).filter((p) =>
      s.recipients ? s.recipients.includes(p.userId) : p.byDefault,
    );
    const sent = await Promise.allSettled(
      to.map((p) =>
        this.mailer.send(null, healthAlertMail({ to: p, started, over, link: this.link }), {
          category: 'health_alert',
          userId: p.userId,
        }),
      ),
    );
    const emailed = sent.filter((r) => r.status === 'fulfilled').length;
    if (emailed < to.length) this.log.warn(`${to.length - emailed} alert emails were not sent`);
    if (started.length)
      await this.alerts.updateMany(
        { _id: { $in: started.map((a) => a._id) } },
        { $set: { emailed } },
      );
  }

  // ── the console ───────────────────────────────────────────────────────────

  async view(ctx: TenantContext): Promise<HealthAlertsView> {
    await this.admins.assert(ctx, 'overview.view');
    const [settings, emailReady, admins, open, past] = await Promise.all([
      this.settings(),
      this.mailer.enabled(null),
      this.people(),
      this.alerts.find({ open: true }).sort({ startedAt: -1 }).toArray(),
      this.alerts.find({ open: false }).sort({ endedAt: -1 }).limit(20).toArray(),
    ]);
    return { settings, emailReady, admins, open: open.map(out), past: past.map(out) };
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<HealthAlertsView> {
    await this.admins.assert(ctx, 'system.manage');
    const next = parse(HealthAlertSettingsSchema, body);
    if (next.recipients) {
      const known = new Set((await this.people()).map((p) => p.userId));
      // Someone removed from the console since the page was opened simply drops out.
      next.recipients = [...new Set(next.recipients)].filter((id) => known.has(id));
    }
    const before = await this.settings();
    await this.db.platformSettings.updateOne(
      { _id: 'health-alerts' },
      { $set: { healthAlerts: next, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    // Turned off: nothing is watched any more, so nothing can be called a problem now.
    const off = HEALTH_ALERT_KINDS.filter((k) => !next.on || !next.rules[k].on);
    await this.alerts.updateMany(
      { open: true, kind: { $in: off } },
      { $set: { open: false, endedAt: new Date() } },
    );
    await this.audit.record({
      ctx,
      action: 'platform.system_health_alerts_changed',
      metadata: { before, after: next },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'system' });
    return this.view(ctx);
  }

  async take(ctx: TenantContext, id: string, ip: string | null): Promise<HealthAlertsView> {
    await this.admins.assert(ctx, 'system.manage');
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const a = await this.alerts.findOneAndUpdate(
      { _id: id, open: true },
      {
        $set: {
          takenBy: { userId: ctx.userId, name: me?.displayName ?? 'Console admin', at: new Date() },
        },
      },
      { returnDocument: 'after' },
    );
    if (!a) throw new AppError('NOT_FOUND', 'This problem is already over');
    await this.audit.record({
      ctx,
      action: 'platform.system_health_alert_taken',
      target: { type: 'health_alert', id, label: healthAlertText(a) },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'system' });
    return this.view(ctx);
  }

  async test(ctx: TenantContext): Promise<{ sentTo: string }> {
    await this.admins.assert(ctx, 'system.manage');
    const me = (await this.people()).find((p) => p.userId === ctx.userId);
    if (!me) throw new AppError('NOT_FOUND', 'Your console account was not found');
    if (!(await this.mailer.enabled(null)))
      throw new AppError(
        'VALIDATION_FAILED',
        'Email isn’t set up yet. Add it under Platform configuration → Email (SMTP).',
      );
    const limit = (await this.settings()).rules.errors.limit;
    try {
      await this.mailer.send(
        null,
        healthAlertMail({
          to: me,
          started: [{ kind: 'errors', subject: 'calls', worst: 22, limit }],
          over: [],
          link: this.link,
          example: true,
        }),
        { category: 'health_alert', userId: me.userId },
      );
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', `The email wasn’t sent: ${(e as Error).message}`);
    }
    return { sentTo: me.email };
  }
}

const downProblem = (minutes: number, s: HealthAlertSettings): Problem => ({
  kind: 'down',
  subject: null,
  value: minutes,
  limit: s.rules.down.limit,
});

const out = (a: HealthAlertDoc): HealthAlert => ({
  id: a._id,
  kind: a.kind,
  subject: a.subject,
  open: a.open,
  startedAt: a.startedAt.toISOString(),
  endedAt: a.endedAt?.toISOString() ?? null,
  value: a.value,
  worst: a.worst,
  limit: a.limit,
  takenBy: a.takenBy ? { name: a.takenBy.name, at: a.takenBy.at.toISOString() } : null,
  emailed: a.emailed,
});
