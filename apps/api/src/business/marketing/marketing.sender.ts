import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  CHANNEL_GUIDES,
  MESSAGE_VARIABLES,
  TestSendSchema,
  emptyBroadcastStats,
  fillVariables,
  isEmail,
  maskAddress,
  normalizePhone,
  variablesIn,
  localMoment,
  type BroadcastChannel,
  type BroadcastStats,
  type SendStatus,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { AppError, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type {
  BroadcastDoc,
  CrmContactDoc,
  MarketingSendDoc,
  MarketingTemplateDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { REDIS } from '../../redis/redis.module.js';
import { AuditService } from '../../audit/audit.service.js';
import { MailerService } from '../../mail/mailer.service.js';
import { MailError } from '../../mail/smtp.js';
import { IntegrationSettingsService } from '../../integration-settings/integration-settings.service.js';
import { sendSms } from '../../integration-settings/sms.js';
import { BrandingService } from '../../branding/branding.service.js';
import { deep, mailColor } from '../../mail/layout.js';
import { campaignHtml, type CampaignLook } from './campaign-mail.js';
import { MarketingService } from './marketing.service.js';
import { AutomationBus } from './automation.bus.js';
import {
  WA_OPTED_OUT_CODES,
  WA_TEMPLATE_STATUS,
  WHATSAPP_PROVIDER,
  WhatsAppError,
  sendWaTemplate,
  testWhatsApp,
  whatsappProviderDef,
} from './whatsapp.js';
import { runJob } from '../../health/jobs.js';

const TICK_MS = 2_000;
const LEASE_MS = 60_000;
const BROADCAST_LEASE_MS = 5 * 60_000;
const MAX_ACTIVE = 4;
const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [30_000, 2 * 60_000, 10 * 60_000];
const BATCH = 1000;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;
const STOP_RE =
  /^\s*(stop|stop all|unsubscribe|opt ?out|cancel|end|quit|band karo|रोकें)\s*[.!]?\s*$/i;
const STATUS_RANK: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 };

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

class SendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly optedOut = false,
  ) {
    super(message);
  }
}

type Link = { kind: 'c' | 'u' | 'o'; tenantId: string; sendId: string; i: number };

/**
 * Business → Broadcasts sending (docs/broadcasts.md). MongoDB is the queue: one row per
 * recipient per run, claimed with one atomic update and a lease. A row that was being sent when
 * a server stopped is marked failed rather than sent again, so nobody gets a message twice.
 * Speed per channel per workspace is capped through Redis (Settings → speed).
 */
@Injectable()
export class MarketingSender implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Broadcasts');
  private timer: NodeJS.Timeout | null = null;
  private active = 0;
  private readonly secret: Buffer;
  private readonly statsDue = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly db: TenantDb,
    private readonly svc: MarketingService,
    private readonly settings: IntegrationSettingsService,
    private readonly mailer: MailerService,
    private readonly audit: AuditService,
    private readonly bus: AutomationBus,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('broadcast-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    this.settings.register(whatsappProviderDef, {
      test: async (values) => testWhatsApp(this.svc.fetch, values),
    });
    if (this.cfg.NODE_ENV === 'test') return; // tests drive the queue with runDue()
    this.timer = setInterval(() => void runJob('marketing.tick', () => this.tick()), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    for (const t of this.statsDue.values()) clearTimeout(t);
  }

  // ─── links ──────────────────────────────────────────────────────────────

  private sign(payload: string) {
    return createHmac('sha256', this.secret).update(payload).digest('base64url').slice(0, 22);
  }

  token(l: Link) {
    const p = Buffer.from(`${l.kind}.${l.tenantId}.${l.sendId}.${l.i}`).toString('base64url');
    return `${p}.${this.sign(p)}`;
  }

  readToken(token: string, kind: Link['kind']): Link | null {
    const [p, sig] = token.split('.');
    if (!p || !sig) return null;
    const want = Buffer.from(this.sign(p));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    const [k, tenantId, sendId, i] = Buffer.from(p, 'base64url').toString().split('.');
    if (k !== kind || !tenantId || !sendId) return null;
    return { kind, tenantId, sendId, i: Number(i) || 0 };
  }

  private url(l: Link) {
    const base = (this.cfg.PUBLIC_API_URL ?? '').replace(/\/+$/, '');
    return `${base}/v1/m/${l.kind}/${this.token(l)}`;
  }

  // ─── the queue ──────────────────────────────────────────────────────────

  async tick(): Promise<void> {
    await this.failStale();
    for (let i = 0; i < 2; i++) {
      const b = await this.claimBroadcast();
      if (!b) break;
      await this.materialize(b).catch((e) => this.log.error(`broadcast ${b._id}: ${String(e)}`));
    }
    while (this.active < MAX_ACTIVE) {
      const row = await this.claimSend();
      if (!row) return;
      this.active++;
      void this.deliver(row)
        .catch((e) => this.log.error(`send ${row._id}: ${String(e)}`))
        .finally(() => {
          this.active--;
        });
    }
  }

  /** Tests: start due broadcasts and send every due message, one at a time. */
  async runDue(max = 500): Promise<number> {
    await this.failStale();
    for (;;) {
      const b = await this.claimBroadcast();
      if (!b) break;
      await this.materialize(b);
    }
    let n = 0;
    for (; n < max; n++) {
      const row = await this.claimSend();
      if (!row) break;
      await this.deliver(row);
    }
    return n;
  }

  private async failStale() {
    const now = new Date();
    const stale = await this.db.marketingDue.sends
      .find(
        { status: 'sending', leaseUntil: { $lt: now } },
        { projection: { tenantId: 1, broadcastId: 1 }, limit: 500 },
      )
      .toArray();
    if (!stale.length) return;
    await this.db.marketingDue.sends.updateMany(
      { _id: { $in: stale.map((s) => s._id) }, status: 'sending' },
      {
        $set: {
          status: 'failed',
          error: 'The server stopped while sending; not sent again so nobody gets it twice',
          leaseUntil: null,
          updatedAt: now,
        },
      },
    );
    for (const s of new Map(stale.map((x) => [x.broadcastId, x])).values())
      await this.stats(s.tenantId, s.broadcastId);
  }

  private async claimBroadcast(): Promise<BroadcastDoc | null> {
    const now = new Date();
    const lease = new Date(now.getTime() + BROADCAST_LEASE_MS);
    const fresh = await this.db.marketingDue.broadcasts.findOneAndUpdate(
      { status: 'scheduled', nextRunAt: { $lte: now } },
      {
        $set: { status: 'sending', materialized: false, leaseUntil: lease, updatedAt: now },
        $inc: { run: 1 },
      },
      { sort: { nextRunAt: 1 }, returnDocument: 'after' },
    );
    if (fresh) return fresh;
    return this.db.marketingDue.broadcasts.findOneAndUpdate(
      { status: 'sending', materialized: false, leaseUntil: { $lt: now } },
      { $set: { leaseUntil: lease, updatedAt: now } },
      { returnDocument: 'after' },
    );
  }

  /** Writes one row per recipient for this run (skipped ones too, with the reason). */
  private async materialize(b: BroadcastDoc) {
    const t = this.db.for(b.tenantId);
    const now = new Date();
    const blockers = await this.svc.blockers(b.tenantId, {
      ...b,
      schedule: { ...b.schedule, at: null },
    });
    if (blockers.length) {
      await t.broadcasts.updateOne(
        { _id: b._id },
        {
          $set: { status: 'paused', problem: blockers[0]!, leaseUntil: null, updatedAt: now },
          $inc: { run: -1 },
        },
      );
      await this.svc.changed(b.tenantId, { area: 'broadcasts', id: b._id });
      return;
    }
    const snapshot: BroadcastDoc['snapshot'] = {};
    for (const c of b.content) {
      const tpl = await t.marketing_templates.findOne({ _id: c.templateId });
      if (tpl) snapshot[c.channel] = tpl;
    }
    await t.broadcasts.updateOne(
      { _id: b._id },
      { $set: { snapshot, problem: null, ...(b.startedAt ? {} : { startedAt: now }) } },
    );
    const plan = await this.svc.plan(b.tenantId, b);
    const profile = await t.business_profiles.findOne({}, { projection: { timezone: 1 } });
    const s = b.schedule;
    const dueFor = (c: CrmContactDoc) => {
      if (s.kind !== 'local') return now;
      const at = localMoment(s.localDate!, s.localTime!, c.timezone || profile?.timezone || 'UTC');
      return at < now ? now : at;
    };
    for (let i = 0; i < plan.length; i += BATCH) {
      const docs = plan.slice(i, i + BATCH).map((p) => ({
        broadcastId: b._id,
        run: b.run,
        contactId: p.contact._id,
        contactName: p.contact.name,
        channel: (p.channel ?? b.content[0]!.channel) as BroadcastChannel,
        to: p.to ?? '',
        status: (p.skip ? 'skipped' : 'queued') as SendStatus,
        skipReason: p.skip,
        error: null,
        attempts: 0,
        dueAt: dueFor(p.contact),
        leaseUntil: null,
        providerMessageId: null,
        links: [],
        clicks: 0,
        sentAt: null,
        deliveredAt: null,
        readAt: null,
        clickedAt: null,
        repliedAt: null,
        unsubscribedAt: null,
        createdAt: now,
        updatedAt: now,
      }));
      try {
        await t.marketing_sends.insertMany(docs, { ordered: false });
      } catch (e) {
        // A restarted run: rows already written stay as they are (unique per contact per run).
        if ((e as { code?: number }).code !== 11000) throw e;
      }
    }
    await t.broadcasts.updateOne(
      { _id: b._id },
      { $set: { materialized: true, leaseUntil: null, updatedAt: new Date() } },
    );
    await this.audit.record({
      tenantId: b.tenantId,
      actorId: null,
      action: 'broadcasts.run_started',
      target: { type: 'broadcast', id: b._id },
      metadata: {
        run: b.run,
        recipients: plan.filter((p) => !p.skip).length,
        skipped: plan.filter((p) => p.skip).length,
      },
    });
    await this.stats(b.tenantId, b._id, true);
  }

  private async claimSend(): Promise<MarketingSendDoc | null> {
    const now = new Date();
    return this.db.marketingDue.sends.findOneAndUpdate(
      { status: 'queued', dueAt: { $lte: now } },
      {
        $set: { status: 'sending', leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now },
        $inc: { attempts: 1 },
      },
      { sort: { dueAt: 1 }, returnDocument: 'after' },
    );
  }

  /** Redis counter per workspace, channel and second. */
  private async underRate(tenantId: string, ch: BroadcastChannel, limit: number) {
    const key = `mkt:rate:${tenantId}:${ch}:${Math.floor(Date.now() / 1000)}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 3);
    return n <= limit;
  }

  private async deliver(row: MarketingSendDoc) {
    const t = this.db.for(row.tenantId);
    const now = () => new Date();
    const set = async (s: Partial<MarketingSendDoc>) => {
      await t.marketing_sends.updateOne(
        { _id: row._id, status: 'sending' },
        { $set: { ...s, leaseUntil: null, updatedAt: now() } },
      );
    };
    // A broadcast row, or a workflow message (docs/automation.md) that reads its template now.
    let b: Pick<BroadcastDoc, 'fallback' | 'utmCampaign' | 'snapshot'> & { medium: string };
    if (row.broadcastId) {
      const bc = await t.broadcasts.findOne({ _id: row.broadcastId });
      if (!bc || bc.status === 'cancelled')
        return set({ status: 'cancelled', attempts: row.attempts - 1 });
      if (bc.status === 'paused') return set({ status: 'paused', attempts: row.attempts - 1 });
      b = { ...bc, medium: 'broadcast' };
    } else {
      const w = row.workflowId
        ? await t.marketing_workflows.findOne({ _id: row.workflowId })
        : null;
      if (!w) return set({ status: 'cancelled', attempts: row.attempts - 1 });
      const tpl = row.templateId
        ? await t.marketing_templates.findOne({ _id: row.templateId })
        : null;
      const usable =
        tpl &&
        tpl.channel === row.channel &&
        (tpl.channel !== 'whatsapp' || tpl.whatsapp?.status === 'approved');
      b = {
        fallback: w.fallback,
        utmCampaign: w.utmCampaign,
        snapshot: usable ? { [row.channel]: tpl } : {},
        medium: 'automation',
      };
    }
    const settings = await this.svc.settings(row.tenantId);
    if (!(await this.underRate(row.tenantId, row.channel, settings.rate[row.channel])))
      return set({
        status: 'queued',
        attempts: row.attempts - 1,
        dueAt: new Date(Date.now() + 1000),
      });
    const contact = await t.crm_contacts.findOne({ _id: row.contactId });
    const suppressed = await t.marketing_suppressions.countDocuments({
      channel: row.channel,
      address: row.to,
    });
    // Consent and the opt-out list are checked again right before sending.
    if (!contact) await set({ status: 'skipped', skipReason: 'no_address' });
    else if (suppressed) await set({ status: 'skipped', skipReason: 'suppressed' });
    else if (contact.consent?.[row.channel] !== 'opted_in')
      await set({ status: 'skipped', skipReason: 'no_consent' });
    else {
      const tpl = b.snapshot[row.channel];
      try {
        if (!tpl)
          throw new SendError(
            row.broadcastId
              ? 'The template was deleted'
              : 'The template was deleted or is not approved',
            false,
          );
        const values = await this.values(row.tenantId, contact);
        const r = await this.sendOne(row, b, tpl, values);
        await set({
          status: 'sent',
          sentAt: now(),
          providerMessageId: r.id,
          links: r.links,
          error: null,
        });
      } catch (e) {
        const err = e instanceof SendError ? e : new SendError((e as Error).message, false);
        if (err.optedOut) {
          await this.svc.suppress(
            row.tenantId,
            row.channel,
            row.to,
            'unsubscribed',
            null,
            'Told by WhatsApp',
          );
          await set({ status: 'skipped', skipReason: 'suppressed', error: err.message });
        } else if (err.retryable && row.attempts < MAX_ATTEMPTS)
          await set({
            status: 'queued',
            error: err.message,
            dueAt: new Date(Date.now() + BACKOFF_MS[row.attempts - 1]!),
          });
        else await set({ status: 'failed', error: err.message.slice(0, 300) });
      }
    }
    await this.stats(row.tenantId, row.broadcastId);
  }

  private async values(tenantId: string, c: CrmContactDoc): Promise<Record<string, string>> {
    const t = this.db.for(tenantId);
    const [company, profile, tenant] = await Promise.all([
      c.companyId
        ? t.crm_contacts.findOne({ _id: c.companyId }, { projection: { name: 1 } })
        : null,
      t.business_profiles.findOne({}, { projection: { name: 1 } }),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } }),
    ]);
    const out: Record<string, string> = {
      first_name: c.name.split(/\s+/)[0] ?? '',
      name: c.name,
      company: company?.name ?? '',
      city: c.city ?? '',
      business_name: profile?.name || tenant?.name || '',
    };
    for (const [k, v] of Object.entries(c.customFields ?? {})) out[`custom.${k}`] = v;
    return out;
  }

  private withUtm(
    url: string,
    b: Pick<BroadcastDoc, 'utmCampaign'> & { medium?: string },
    ch: BroadcastChannel,
  ) {
    if (!b.utmCampaign) return url;
    try {
      const u = new URL(url);
      if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', `sampconnect_${ch}`);
      if (!u.searchParams.has('utm_medium'))
        u.searchParams.set('utm_medium', b.medium ?? 'broadcast');
      if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', b.utmCampaign);
      return u.toString();
    } catch {
      return url;
    }
  }

  /** One message. `row` null = a test send (no tracking, marked as a test). */
  private async sendOne(
    row: Pick<MarketingSendDoc, '_id' | 'tenantId' | 'channel' | 'to' | 'contactName'> | null,
    b: Pick<BroadcastDoc, 'fallback' | 'utmCampaign'> & { medium?: string },
    tpl: MarketingTemplateDoc,
    values: Record<string, string>,
    test?: { tenantId: string; to: string },
  ): Promise<{ id: string | null; links: string[] }> {
    const tenantId = row?.tenantId ?? test!.tenantId;
    const to = row?.to ?? test!.to;
    const ch = tpl.channel;
    const fill = (s: string) => fillVariables(s, values, b.fallback);
    const links: string[] = [];
    const track = (url: string) => {
      const full = this.withUtm(url, b, ch);
      if (!row) return full;
      links.push(full);
      return this.url({ kind: 'c', tenantId, sendId: row._id, i: links.length - 1 });
    };
    const unsubscribe = row ? this.url({ kind: 'u', tenantId, sendId: row._id, i: 0 }) : null;

    if (ch === 'whatsapp') {
      const r = await this.settings.get(tenantId, WHATSAPP_PROVIDER);
      if (!r?.enabled || r.source !== 'tenant')
        throw new SendError('WhatsApp is not connected', false);
      const order = tpl.whatsapp?.order.length ? tpl.whatsapp.order : variablesIn(tpl.body);
      // Meta refuses empty values, new lines and long runs of spaces in variables.
      const params = order.map((k) =>
        (values[k]?.trim() || b.fallback || '-').replace(/\s+/g, ' ').slice(0, 200),
      );
      try {
        const id = await sendWaTemplate(this.svc.fetch, r.values, to, {
          metaName: tpl.whatsapp!.metaName,
          language: tpl.language,
          params,
        });
        return { id, links };
      } catch (e) {
        const w = e as WhatsAppError;
        throw new SendError(w.message, w.retryable, WA_OPTED_OUT_CODES.has(w.code ?? -1));
      }
    }

    if (ch === 'sms') {
      const r = await this.settings.get(tenantId, 'sms');
      if (!r?.enabled || r.source !== 'tenant') throw new SendError('SMS is not connected', false);
      let text = fill(tpl.body).replace(URL_RE, (u) => track(u));
      text += unsubscribe ? `\nOpt out: ${unsubscribe}` : '\n(Test message)';
      try {
        await sendSms(r.values, to, text);
        return { id: null, links };
      } catch (e) {
        const m = (e as Error).message;
        if (e instanceof MailError) throw new SendError(m, e.transient);
        throw new SendError(m, /HTTP (429|5\d\d)|timeout|fetch failed/i.test(m));
      }
    }

    // Email: the workspace's own mail server only.
    const smtp = await this.settings.get(tenantId, 'smtp');
    if (!smtp?.enabled || smtp.source !== 'tenant')
      throw new SendError('Your own mail server is not set up', false);
    const settings = await this.svc.settings(tenantId);
    const body = fill(tpl.body);
    const textLinks = body.replace(URL_RE, (u) => track(u));
    const html = this.emailHtml(
      await this.look(tenantId, values.business_name ?? ''),
      tpl,
      body,
      values,
      track,
      unsubscribe,
      settings.postalAddress,
      row && settings.trackOpens ? this.url({ kind: 'o', tenantId, sendId: row._id, i: 0 }) : null,
    );
    const text = [
      textLinks,
      ...tpl.buttons.filter((x) => x.kind === 'url').map((x) => `${x.label}: ${track(x.value)}`),
      '',
      tpl.footer ? fill(tpl.footer) : '',
      settings.postalAddress,
      unsubscribe
        ? `Unsubscribe: ${unsubscribe}`
        : 'Test message: real sends have an unsubscribe link here.',
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');
    try {
      await this.mailer.send(
        tenantId,
        {
          to: { name: row?.contactName ?? '', email: to },
          subject: `${row ? '' : '[Test] '}${fill(tpl.subject)}`,
          text,
          html,
          headers: unsubscribe
            ? {
                'List-Unsubscribe': `<${unsubscribe}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              }
            : undefined,
        },
        { log: false },
      );
      return { id: null, links };
    } catch (e) {
      const m = (e as Error).message;
      // 4xx SMTP replies and connection trouble are temporary; 5xx means "no".
      throw new SendError(m, /^4\d\d|ECONN|ETIMEDOUT|timeout|EAI_AGAIN/i.test(m));
    }
  }

  private readonly looks = new Map<string, { at: number; look: Omit<CampaignLook, 'name'> }>();
  /** The organization's logo and colour, kept for a minute while a broadcast goes out. */
  private async look(tenantId: string, name: string): Promise<CampaignLook> {
    let hit = this.looks.get(tenantId);
    if (!hit || Date.now() - hit.at > 60_000) {
      const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { branding: 1 } });
      const path = BrandingService.logoPath(t);
      const api = this.cfg.PUBLIC_API_URL?.replace(/\/+$/, '');
      hit = {
        at: Date.now(),
        look: {
          logoUrl: path && api ? `${api}${path}` : null,
          color: mailColor(BrandingService.resolve(t).primary),
        },
      };
      if (this.looks.size > 500) this.looks.clear();
      this.looks.set(tenantId, hit);
    }
    return { name, ...hit.look };
  }

  private emailHtml(
    look: CampaignLook,
    tpl: MarketingTemplateDoc,
    body: string,
    values: Record<string, string>,
    track: (u: string) => string,
    unsubscribe: string | null,
    postal: string,
    pixel: string | null,
  ) {
    return campaignHtml({
      look,
      bodyHtml: escapeHtml(body)
        .replace(URL_RE, (u) => {
          const raw = u.replace(/&amp;/g, '&');
          return `<a href="${escapeHtml(track(raw))}" style="color:${deep(look.color)}">${u}</a>`;
        })
        .replace(/\n/g, '<br>'),
      imageUrl: tpl.imageUrl || null,
      buttons: tpl.buttons
        .filter((x) => x.kind === 'url' || x.kind === 'phone')
        .map((x) => ({
          label: x.label,
          url: x.kind === 'url' ? track(x.value) : `tel:${x.value}`,
        })),
      footer: [tpl.footer ? fillVariables(tpl.footer, values) : '', look.name, postal].filter(
        Boolean,
      ),
      unsubscribe,
      pixel,
    });
  }

  // ─── test sends ─────────────────────────────────────────────────────────

  /** A template to up to 5 of your own addresses, with sample values, marked as a test. */
  async testSend(ctx: TenantContext, templateId: string, body: unknown) {
    const input = parse(TestSendSchema, body);
    const tpl = await this.svc.templateDoc(ctx.tenantId, templateId);
    if (tpl.channel !== input.channel)
      throw new AppError('VALIDATION_FAILED', 'Pick the template’s own channel');
    if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
      throw new AppError('VALIDATION_FAILED', 'WhatsApp can only send templates Meta approved');
    const key = `mkt:test:${ctx.tenantId}:${ctx.userId}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 3600);
    if (n > 20) throw new AppError('RATE_LIMITED', 'Up to 20 test sends an hour');
    const t = this.db.for(ctx.tenantId);
    const addresses: string[] = [];
    for (const raw of input.to) {
      if (tpl.channel === 'email') {
        const e = raw.toLowerCase();
        if (!isEmail(e)) throw new AppError('VALIDATION_FAILED', `${raw} is not an email address`);
        // Tests go to your team only.
        const member = await t.users.findOne(
          { email: e, status: 'active' },
          { projection: { _id: 1 } },
        );
        if (!member)
          throw new AppError('VALIDATION_FAILED', `${raw} is not someone in your workspace`);
        addresses.push(e);
      } else {
        const p = normalizePhone(raw);
        if (!p)
          throw new AppError(
            'VALIDATION_FAILED',
            `${raw} is not a phone number in +country format`,
          );
        addresses.push(p);
      }
    }
    const values: Record<string, string> = Object.fromEntries(
      MESSAGE_VARIABLES.map((v) => [v.key, v.example]),
    );
    const profile = await t.business_profiles.findOne({}, { projection: { name: 1 } });
    if (profile?.name) values.business_name = profile.name;
    const results: { to: string; ok: boolean; error: string | null }[] = [];
    for (const to of addresses) {
      try {
        await this.sendOne(null, { fallback: 'there', utmCampaign: '' }, tpl, values, {
          tenantId: ctx.tenantId,
          to,
        });
        results.push({ to: maskAddress(to), ok: true, error: null });
      } catch (e) {
        results.push({ to: maskAddress(to), ok: false, error: (e as Error).message });
      }
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'broadcasts.test_sent',
      target: { type: 'template', id: tpl._id },
      metadata: {
        channel: tpl.channel,
        to: results.map((r) => r.to),
        ok: results.filter((r) => r.ok).length,
      },
    });
    return { results };
  }

  // ─── stats ──────────────────────────────────────────────────────────────

  /** Recounts a broadcast (at most every 1.5 s while it sends) and finishes the run when done. */
  async stats(tenantId: string, broadcastId: string | null, now = false) {
    if (!broadcastId) return; // workflow messages are counted when the workflow is shown
    const key = `${tenantId}:${broadcastId}`;
    if (!now && this.cfg.NODE_ENV !== 'test') {
      if (this.statsDue.has(key)) return;
      this.statsDue.set(
        key,
        setTimeout(() => {
          this.statsDue.delete(key);
          void this.recount(tenantId, broadcastId).catch((e) => this.log.warn(String(e)));
        }, 1500).unref(),
      );
      return;
    }
    await this.recount(tenantId, broadcastId);
  }

  private async recount(tenantId: string, broadcastId: string) {
    const t = this.db.for(tenantId);
    const rows = await t.marketing_sends
      .aggregate<{
        _id: { s: SendStatus; c: BroadcastChannel; r: string | null };
        n: number;
        clicked: number;
        replied: number;
        unsub: number;
      }>([
        { $match: { broadcastId } },
        {
          $group: {
            _id: { s: '$status', c: '$channel', r: '$skipReason' },
            n: { $sum: 1 },
            clicked: { $sum: { $cond: [{ $ne: ['$clickedAt', null] }, 1, 0] } },
            replied: { $sum: { $cond: [{ $ne: ['$repliedAt', null] }, 1, 0] } },
            unsub: { $sum: { $cond: [{ $ne: ['$unsubscribedAt', null] }, 1, 0] } },
          },
        },
      ])
      .toArray();
    const st: BroadcastStats = emptyBroadcastStats();
    for (const r of rows) {
      const { s, c } = r._id;
      st.recipients += r.n;
      st.clicked += r.clicked;
      st.replied += r.replied;
      st.unsubscribed += r.unsub;
      const ch = (st.byChannel[c] ??= { sent: 0, failed: 0, skipped: 0 });
      if (s === 'queued' || s === 'sending' || s === 'paused') st.queued += r.n;
      if (s === 'sent' || s === 'delivered' || s === 'read') {
        st.sent += r.n;
        ch.sent += r.n;
      }
      if (s === 'delivered' || s === 'read') st.delivered += r.n;
      if (s === 'read') st.read += r.n;
      if (s === 'failed') {
        st.failed += r.n;
        ch.failed += r.n;
      }
      if (s === 'skipped') {
        st.skipped += r.n;
        ch.skipped += r.n;
        const why = (r._id.r ?? 'no_address') as keyof BroadcastStats['skippedBy'];
        st.skippedBy[why] = (st.skippedBy[why] ?? 0) + r.n;
      }
    }
    const b = await t.broadcasts.findOne({ _id: broadcastId });
    if (!b) return;
    const set: Partial<BroadcastDoc> = { stats: st, updatedAt: new Date() };
    if (b.status === 'sending' && b.materialized) {
      const left = await t.marketing_sends.countDocuments({
        broadcastId,
        run: b.run,
        status: { $in: ['queued', 'sending', 'paused'] },
      });
      if (!left) {
        const s = b.schedule;
        if (s.kind === 'repeat' && b.run < (s.times ?? 1) && b.nextRunAt) {
          const next = new Date(b.nextRunAt);
          if (s.every === 'day') next.setUTCDate(next.getUTCDate() + 1);
          else if (s.every === 'week') next.setUTCDate(next.getUTCDate() + 7);
          else next.setUTCMonth(next.getUTCMonth() + 1);
          Object.assign(set, { status: 'scheduled', nextRunAt: next, materialized: false });
        } else
          Object.assign(set, { status: 'completed', nextRunAt: null, completedAt: new Date() });
      }
    }
    await t.broadcasts.updateOne({ _id: broadcastId }, { $set: set });
    await this.svc.changed(tenantId, { area: 'broadcasts', id: broadcastId });
  }

  // ─── public: tracked links, unsubscribe, opens ──────────────────────────

  private async sendFor(l: Link | null) {
    if (!l) return null;
    return this.db.for(l.tenantId).marketing_sends.findOne({ _id: l.sendId });
  }

  async click(token: string): Promise<string | null> {
    const l = this.readToken(token, 'c');
    const row = await this.sendFor(l);
    const url = row?.links[l!.i];
    if (!row || !url) return null;
    const now = new Date();
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne(
        { _id: row._id },
        { $inc: { clicks: 1 }, $set: { clickedAt: row.clickedAt ?? now, updatedAt: now } },
      );
    if (!row.clickedAt) {
      await this.stats(row.tenantId, row.broadcastId);
      this.bus.emit({
        tenantId: row.tenantId,
        type: 'link_clicked',
        contactId: row.contactId,
        broadcastId: row.broadcastId,
        channel: row.channel,
      });
    }
    return url;
  }

  async open(token: string) {
    const row = await this.sendFor(this.readToken(token, 'o'));
    if (!row || row.readAt) return;
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne(
        { _id: row._id, status: { $in: ['sent', 'delivered'] } },
        { $set: { status: 'read', readAt: new Date(), updatedAt: new Date() } },
      );
    await this.stats(row.tenantId, row.broadcastId);
  }

  /** What the unsubscribe page shows. */
  async unsubscribeInfo(token: string) {
    const row = await this.sendFor(this.readToken(token, 'u'));
    if (!row) return null;
    const t = this.db.for(row.tenantId);
    const [profile, tenant] = await Promise.all([
      t.business_profiles.findOne({}, { projection: { name: 1 } }),
      this.db.tenants.findOne({ _id: row.tenantId }, { projection: { name: 1 } }),
    ]);
    return {
      business: profile?.name || tenant?.name || 'this business',
      channel: CHANNEL_GUIDES[row.channel].label,
      address: maskAddress(row.to),
      done: !!row.unsubscribedAt,
    };
  }

  async unsubscribe(token: string) {
    const row = await this.sendFor(this.readToken(token, 'u'));
    if (!row) return false;
    await this.svc.suppress(row.tenantId, row.channel, row.to, 'unsubscribed', null);
    const now = new Date();
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne(
        { _id: row._id },
        { $set: { unsubscribedAt: row.unsubscribedAt ?? now, updatedAt: now } },
      );
    await this.stats(row.tenantId, row.broadcastId);
    await this.svc.changed(row.tenantId, { area: 'marketing' });
    return true;
  }

  // ─── WhatsApp webhook ───────────────────────────────────────────────────

  private async waFor(key: string) {
    const s = await this.db.marketingDue.settings.findOne({ webhookKey: key });
    if (!s) return null;
    const r = await this.settings.get(s.tenantId, WHATSAPP_PROVIDER);
    if (!r?.enabled || r.source !== 'tenant') return null;
    return { tenantId: s.tenantId, values: r.values };
  }

  /** Meta's GET check when the webhook is saved. */
  async verifyWebhook(key: string, q: Record<string, string>): Promise<string | null> {
    const wa = await this.waFor(key);
    const want = String(wa?.values.verifyToken ?? '');
    const got = q['hub.verify_token'] ?? '';
    if (!wa || q['hub.mode'] !== 'subscribe' || !want || want.length !== got.length) return null;
    return timingSafeEqual(Buffer.from(want), Buffer.from(got)) ? (q['hub.challenge'] ?? '') : null;
  }

  /** Delivery receipts, replies (STOP opts out) and template reviews. false = not from Meta. */
  async webhook(
    key: string,
    raw: Buffer | undefined,
    signature: string | undefined,
  ): Promise<boolean> {
    const wa = await this.waFor(key);
    if (!wa || !raw || !signature?.startsWith('sha256=')) return false;
    const want = Buffer.from(
      `sha256=${createHmac('sha256', String(wa.values.appSecret ?? ''))
        .update(raw)
        .digest('hex')}`,
    );
    const got = Buffer.from(signature);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    const body = JSON.parse(raw.toString('utf8')) as WaWebhook;
    const t = this.db.for(wa.tenantId);
    const touched = new Set<string | null>();
    for (const entry of body.entry ?? [])
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        if (change.field === 'message_template_status_update' && v.message_template_name) {
          const status = WA_TEMPLATE_STATUS[String(v.event ?? '').toUpperCase()];
          if (status)
            await t.marketing_templates.updateOne(
              { 'whatsapp.metaName': v.message_template_name },
              {
                $set: {
                  'whatsapp.status': status,
                  'whatsapp.reason': v.reason && v.reason !== 'NONE' ? v.reason : null,
                  'whatsapp.checkedAt': new Date(),
                },
              },
            );
          await this.svc.changed(wa.tenantId, { area: 'templates' });
          continue;
        }
        if (change.field !== 'messages') continue;
        for (const st of v.statuses ?? []) {
          const row = await t.marketing_sends.findOne({ providerMessageId: st.id });
          if (!row) continue;
          const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
          if (st.status === 'failed') {
            const err = st.errors?.[0];
            await t.marketing_sends.updateOne(
              { _id: row._id },
              {
                $set: {
                  status: 'failed',
                  error:
                    `Meta: ${err?.error_data?.details ?? err?.title ?? err?.message ?? 'not delivered'}`.slice(
                      0,
                      300,
                    ),
                  updatedAt: new Date(),
                },
              },
            );
            if (err?.code && WA_OPTED_OUT_CODES.has(err.code))
              await this.svc.suppress(
                wa.tenantId,
                'whatsapp',
                row.to,
                'unsubscribed',
                null,
                'Told by WhatsApp',
              );
          } else if ((STATUS_RANK[st.status] ?? -1) > (STATUS_RANK[row.status] ?? 99)) {
            await t.marketing_sends.updateOne(
              { _id: row._id },
              {
                $set: {
                  status: st.status as SendStatus,
                  ...(st.status === 'delivered' || st.status === 'read'
                    ? { deliveredAt: row.deliveredAt ?? at }
                    : {}),
                  ...(st.status === 'read' ? { readAt: at } : {}),
                  updatedAt: new Date(),
                },
              },
            );
          }
          touched.add(row.broadcastId);
        }
        for (const m of v.messages ?? []) {
          const from = normalizePhone(`+${m.from}`);
          if (!from) continue;
          const text =
            m.text?.body ??
            m.button?.text ??
            m.interactive?.button_reply?.title ??
            `[${m.type ?? 'message'}]`;
          const stop = STOP_RE.test(text);
          const last = await t.marketing_sends
            .find(
              {
                channel: 'whatsapp',
                to: from,
                sentAt: { $gte: new Date(Date.now() - 30 * 86_400_000) },
              },
              { sort: { sentAt: -1 }, limit: 1 },
            )
            .next();
          if (last) {
            await t.marketing_sends.updateOne(
              { _id: last._id },
              {
                $set: {
                  repliedAt: last.repliedAt ?? new Date(),
                  ...(stop ? { unsubscribedAt: new Date() } : {}),
                  updatedAt: new Date(),
                },
              },
            );
            touched.add(last.broadcastId);
          }
          if (stop) await this.svc.suppress(wa.tenantId, 'whatsapp', from, 'stop_reply', null);
          const b = last?.broadcastId
            ? await t.broadcasts.findOne({ _id: last.broadcastId }, { projection: { name: 1 } })
            : null;
          const w = last?.workflowId
            ? await t.marketing_workflows.findOne(
                { _id: last.workflowId },
                { projection: { name: 1 } },
              )
            : null;
          const what = b ? ` to “${b.name}”` : w ? ` to workflow “${w.name}”` : '';
          const contacts = await t.crm_contacts
            .find({ phones: from }, { projection: { _id: 1 } })
            .toArray();
          if (contacts.length) {
            await t.crm_contacts.updateMany(
              { _id: { $in: contacts.map((c) => c._id) } },
              { $set: { lastActivityAt: new Date() } },
            );
            if (!stop)
              for (const c of contacts)
                this.bus.emit({
                  tenantId: wa.tenantId,
                  type: 'replied',
                  contactId: c._id,
                  channel: 'whatsapp',
                });
          }
          if (contacts.length)
            await t.crm_activities.insertMany(
              contacts.map((c) => ({
                kind: 'conversation',
                text: `WhatsApp reply${what}: ${text.slice(0, 300)}`,
                contactId: c._id,
                dealId: null,
                dueAt: null,
                done: true,
                doneAt: null,
                assigneeId: null,
                actorId: null,
                at: new Date(),
              })),
            );
        }
      }
    for (const id of touched) await this.stats(wa.tenantId, id);
    return true;
  }
}

interface WaWebhook {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        statuses?: {
          id: string;
          status: string;
          timestamp?: string;
          errors?: {
            code?: number;
            title?: string;
            message?: string;
            error_data?: { details?: string };
          }[];
        }[];
        messages?: {
          from: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: { button_reply?: { title?: string } };
        }[];
        message_template_name?: string;
        event?: string;
        reason?: string;
      };
    }[];
  }[];
}
