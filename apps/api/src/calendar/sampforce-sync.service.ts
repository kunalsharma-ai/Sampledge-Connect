import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CreateCalendarApiKeySchema,
  DEFAULT_WORKING_HOURS,
  SAMPFORCE_MAX_BUSY,
  SAMPFORCE_PROVIDER,
  SAMPFORCE_PROVIDER_ID,
  SAMPFORCE_WEBHOOK_RETRY_SECONDS,
  SampforceBlockPutSchema,
  SampforceAvailabilityQuerySchema,
  SampforceBusyQuerySchema,
  SampforceEventPutSchema,
  UpdateMySampforceSyncSchema,
  calendarCategories,
  type CalendarAdminOverview,
  type CalendarApiKey,
  type CalendarApiKeyIssued,
  type CalendarAddressCheck,
  type CalendarPrefs,
  type CalendarSyncSummary,
  type MySampforceSync,
  type SampforceSyncNowResult,
  type IntegrationValues,
  type SampforceAvailability,
  type SampforceBusyItem,
  type SampforceWebhookEvent,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { assertOrgOpen } from '../common/org-open.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CalendarBlockDoc,
  CalendarKeyDoc,
  CalendarWebhookDoc,
  MeetingCalDoc,
  MeetingDoc,
  UserDoc,
} from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { GuestsService } from '../meetings/guests.service.js';
import { MeetingsService } from '../meetings/meetings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { signPayload } from '../integrations/signing.js';
import { CalendarBus, type MeetingChange } from './calendar-bus.js';
import { holidayInstants } from './availability.js';
import { IntegrationAccessService } from '../integration-hub/integration-access.service.js';
import { loadWorkingHours } from '../meetings/working-hours.js';
import { AppSwitches } from '../system/app-switches.service.js';

/** Who called the SampForce API: the organization, and the person for a personal key. */
export interface CalendarCaller {
  tenantId: string;
  keyId: string;
  /** Personal key (My integrations): every call is limited to this person's calendar. */
  userId: string | null;
}

/** A webhook failure in words an admin can act on. */
export function explainWebhookFailure(r: {
  status: number | null;
  code?: string | null;
  text?: string;
  timeout?: boolean;
  url?: string;
}): string {
  let host = '';
  try {
    host = r.url ? new URL(r.url).host : '';
  } catch {
    /* shown without host */
  }
  if (r.timeout)
    return `SampForce didn’t answer within 8 seconds${host ? ` (${host})` : ''}. Check that SampForce is running and reachable from the SampConnect server.`;
  switch (r.code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `SampConnect can’t find ${host || 'that address'}. Copy the webhook address again from SampForce, exactly as shown.`;
    case 'ECONNREFUSED':
      return `${host || 'SampForce'} refused the connection. SampForce may be down, or the address points to the wrong port.`;
    case 'ECONNRESET':
    case 'UND_ERR_SOCKET':
      return `${host || 'SampForce'} closed the connection. Check the address uses https:// and that a firewall isn’t blocking SampConnect.`;
    case 'CERT_HAS_EXPIRED':
    case 'DEPTH_ZERO_SELF_SIGNED_CERT':
    case 'SELF_SIGNED_CERT_IN_CHAIN':
    case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
    case 'ERR_TLS_CERT_ALTNAME_INVALID':
      return `SampForce’s HTTPS certificate isn’t trusted (${r.code}). SampForce needs a valid certificate for ${host || 'its address'}.`;
  }
  if (r.status === 401 || r.status === 403)
    return 'SampForce refused the signature. The signing secret saved here must be exactly the one SampForce shows: copy it again.';
  if (r.status === 404)
    return 'SampForce answered “not found”. The webhook address is incomplete or old: copy it again from SampForce.';
  if (r.status === 400) return `SampForce rejected the message${r.text ? `: ${r.text}` : ''}.`;
  if (r.status !== null && r.status >= 500)
    return `SampForce had an internal error (${r.status}). Try again in a minute; if it keeps failing, ask the SampForce team.`;
  if (r.status !== null) return `SampForce answered ${r.status}${r.text ? `: ${r.text}` : ''}.`;
  return `Could not reach SampForce${r.code ? ` (${r.code})` : ''}.`;
}

const WORKER_MS = 5_000;
const SEND_TIMEOUT_MS = 8_000;
const MAX_ATTEMPTS = SAMPFORCE_WEBHOOK_RETRY_SECONDS.length;
const KEY_RE = /^sck_([0-9a-f]{24})_([A-Za-z0-9_-]{43})$/;

export interface SampforceConfig {
  enabled: boolean;
  webhookUrl: string;
  secret: string;
  calendarOwner: string | null;
  invitations: 'sampforce' | 'sampconnect';
  syncScope: 'clients' | 'all';
  shareBusyTitles: boolean;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Category for a SampForce meeting type ("Demo", "Follow up"...). */
function categoryFor(type: string | null | undefined): string {
  const t = (type ?? '').toLowerCase();
  if (!t) return 'sales';
  if (t.includes('demo')) return 'demo';
  if (t.includes('discover') || t.includes('intro')) return 'discovery';
  if (t.includes('follow')) return 'follow_up';
  if (t.includes('vendor')) return 'vendor';
  if (t.includes('interview')) return 'interview';
  if (t.includes('internal') || t.includes('team')) return 'internal';
  if (t.includes('business')) return 'business';
  return 'sales';
}

const validZone = (tz: string | null | undefined) => {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/**
 * Two-way calendar sync with SampForce (SampForce contract version 2).
 *
 * In: SampForce calls /v1/calendar/* with a Bearer API key issued here (one or more per
 * organization, stored hashed). PUT/DELETE events and blocks are applied as the organizer
 * would make them, and are never sent back (no loops).
 *
 * Out: changes people make in SampConnect go to SampForce's webhook address through an
 * outbox (`calendar_webhooks`): signed with X-Sampforce-Signature, a unique delivery id, a
 * growing revision per event, retried 8 times over about 13 hours, then "Retry" by hand.
 * Every call both ways is written to `calendar_sync_log` (kept 90 days).
 */
@Injectable()
export class SampforceSyncService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SampforceSync');
  private timer: NodeJS.Timeout | null = null;
  private delivering = false;
  private again = false;
  /** Deliveries in flight (tests await them with flush()). */
  private readonly pending = new Set<Promise<unknown>>();

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly settings: IntegrationSettingsService,
    private readonly meetings: MeetingsService,
    private readonly guests: GuestsService,
    private readonly bus: CalendarBus,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly access: IntegrationAccessService,
    private readonly switches: AppSwitches,
  ) {}

  onModuleInit() {
    this.settings.register(SAMPFORCE_PROVIDER, {
      // A signed `ping` to the webhook address, exactly as real deliveries are sent.
      test: async (v) => {
        const url = String(v.webhookUrl ?? '');
        const secret = String(v.signingSecret ?? '');
        if (!url || !secret)
          return { ok: false, message: 'Fill in the webhook address and secret' };
        const body = JSON.stringify({
          id: `scd_${newId()}`,
          event: 'ping',
          createdAt: new Date().toISOString(),
          data: {},
        });
        const r = await this.post(url, secret, body);
        return r.ok
          ? {
              ok: true,
              message: `SampForce answered a signed test message (${r.status}). Both directions work once SampForce has your key.`,
            }
          : { ok: false, message: r.error ?? `SampForce answered ${r.status}` };
      },
    });
    // Tracked, so flush() (tests, Sync now) also waits for changes still being queued.
    this.bus.onMeeting((c) => this.track(this.onMeeting(c)));
    this.bus.onBusy((tenantId) => this.track(this.busyChanged(tenantId)));
    this.bus.onBlock((tenantId, kind, block) => this.track(this.onBlock(tenantId, kind, block)));
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.deliverDue(), WORKER_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Waits for deliveries started in the background (tests). */
  async flush() {
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  private track<T>(p: Promise<T>) {
    this.pending.add(p);
    void p.finally(() => this.pending.delete(p));
    return p;
  }

  // ---------- configuration ----------

  async config(tenantId: string): Promise<SampforceConfig | null> {
    const r = await this.settings.get(tenantId, SAMPFORCE_PROVIDER_ID);
    if (!r) return null;
    const v: IntegrationValues = r.values;
    // SampForce is off by default: nothing moves until SampConnect's console turns it on.
    // Asked only when the connection is set up, so workspaces without SampForce do no extra read.
    const saved = r.enabled && !!v.webhookUrl && !!v.signingSecret;
    const granted = saved && (await this.access.workspaceAllowed(tenantId, SAMPFORCE_PROVIDER_ID));
    return {
      enabled: granted,
      webhookUrl: String(v.webhookUrl ?? ''),
      secret: String(v.signingSecret ?? ''),
      calendarOwner: v.calendarOwner ? String(v.calendarOwner).toLowerCase() : null,
      invitations: v.invitations === 'sampconnect' ? 'sampconnect' : 'sampforce',
      // Unset = every meeting (Kunal, 2026-12-16: all SampConnect meetings show in SampForce).
      syncScope: v.syncScope === 'clients' ? 'clients' : 'all',
      shareBusyTitles: v.shareBusyTitles === true,
    };
  }

  /** Whose calendar is the company calendar: the configured person, else the owner. */
  async owner(tenantId: string, cfg?: SampforceConfig | null): Promise<UserDoc> {
    const t = this.db.for(tenantId);
    const c = cfg === undefined ? await this.config(tenantId) : cfg;
    if (c?.calendarOwner) {
      const u = await t.users.findOne({ email: c.calendarOwner, status: 'active' });
      if (u) return u;
    }
    const m = await t.memberships.findOne({ role: 'owner' }, { sort: { _id: 1 } });
    const u = m ? await t.users.findOne({ _id: m.userId, status: 'active' }) : null;
    if (u) return u;
    const any = await t.users.findOne({ status: 'active' }, { sort: { _id: 1 } });
    if (!any) throw new AppError('UNAVAILABLE', 'This organization has no active people');
    return any;
  }

  private async hoursOf(tenantId: string, userId: string) {
    const { hours, settings: s } = (await loadWorkingHours(this.db.for(tenantId), [userId])).get(
      userId,
    )!;
    return {
      hours,
      prefs: (s?.calendar as CalendarPrefs | undefined) ?? null,
    };
  }

  private webBase() {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  }

  /** The address SampForce calls: PUBLIC_API_URL, else the web address + /api. */
  apiBase() {
    const explicit = this.cfg.PUBLIC_API_URL?.replace(/\/+$/, '');
    if (explicit) return /\/api$/.test(explicit) ? explicit : `${explicit}/api`;
    return `${this.webBase()}/api`;
  }

  /** What would stop SampForce from reaching that address, in plain words (null: looks right). */
  addressProblem(): string | null {
    if (!this.cfg.PUBLIC_WEB_URL && !this.cfg.PUBLIC_API_URL)
      return 'Your SampConnect address isn’t set on the server (PUBLIC_WEB_URL in environment/api.env), so the address below is a placeholder. Set it to the address people open, for example https://connect.yourcompany.com, and restart the API.';
    let u: URL;
    try {
      u = new URL(this.apiBase());
    } catch {
      return 'The SampConnect address on the server isn’t a valid web address. Fix PUBLIC_WEB_URL in environment/api.env.';
    }
    if (['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(u.hostname))
      return `The address points to ${u.hostname}, which SampForce can’t reach. Set PUBLIC_WEB_URL in environment/api.env to your public SampConnect address.`;
    if (u.protocol !== 'https:' && this.cfg.NODE_ENV === 'production')
      return 'The address uses http://. SampForce should call SampConnect over https:// so keys aren’t sent in the clear: put HTTPS in front of the gateway and set PUBLIC_WEB_URL to the https:// address.';
    return null;
  }

  /**
   * Calls our own public address with the key, exactly as SampForce will, so the admin knows at
   * once whether the address works from outside (gateway, DNS, HTTPS).
   */
  async checkAddress(key: string): Promise<CalendarAddressCheck> {
    const checkedAt = new Date().toISOString();
    if (this.cfg.NODE_ENV === 'test' && !this.cfg.PUBLIC_WEB_URL && !this.cfg.PUBLIC_API_URL)
      return { ok: false, message: 'Address check skipped (no public address set).', checkedAt };
    const url = `${this.apiBase()}/v1/calendar/health`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5_000);
    try {
      const res = await fetch(url, {
        headers: { authorization: `Bearer ${key}` },
        signal: ctl.signal,
      });
      if (res.ok)
        return {
          ok: true,
          message: `SampConnect answered at ${this.apiBase()} with this key, the same way SampForce will call it.`,
          checkedAt,
        };
      if (res.status === 404)
        return {
          ok: false,
          message: `${url} answered “not found”. The gateway must send /api/ to the SampConnect API (see docs/deploy). SampForce would fail the same way.`,
          checkedAt,
        };
      return {
        ok: false,
        message: `SampConnect answered ${res.status} at ${url}. If you use a proxy in front of the gateway, make sure it passes the Authorization header.`,
        checkedAt,
      };
    } catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      return {
        ok: false,
        message:
          err.name === 'AbortError'
            ? `No answer from ${this.apiBase()} within 5 seconds. Check the address and that the server can reach its own public address.`
            : `SampConnect couldn’t reach ${this.apiBase()} (${err.cause?.code ?? err.message}). If the server can’t call its own public address this check fails even when SampForce can connect: press “Check again” after SampForce saves the key.`,
        checkedAt,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** The room link: the client's personal join link, else the in-app meeting link. */
  joinUrl(tenantId: string, m: MeetingDoc): string {
    const g = m.guests?.[0];
    if (g) return this.guests.joinUrl(tenantId, m, g);
    return `${this.webBase()}/app?meeting=${m._id}`;
  }

  // ---------- API keys ----------

  private keyDto(k: CalendarKeyDoc, names?: Map<string, string>): CalendarApiKey {
    return {
      keyId: k._id,
      name: k.name,
      prefix: k.prefix,
      createdAt: k.createdAt.toISOString(),
      createdBy: k.createdBy,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      revokedAt: k.revokedAt?.toISOString() ?? null,
      personal: k.userId ? { userId: k.userId, name: names?.get(k.userId) ?? '' } : null,
    };
  }

  /**
   * A key SampForce calls with. `personalFor`: a person's own key (My integrations), which only
   * ever reaches that person's calendar and stops working when their access is removed.
   */
  async issueKey(
    ctx: TenantContext,
    input: unknown,
    opts: { personalFor?: string; check?: boolean } = {},
  ): Promise<CalendarApiKeyIssued> {
    const { name } = parse(CreateCalendarApiKeySchema, input ?? {});
    const id = newId();
    const key = `sck_${id}_${randomBytes(32).toString('base64url')}`;
    const doc = await this.db.for(ctx.tenantId).calendar_keys.insertOne({
      _id: id,
      userId: opts.personalFor ?? null,
      name,
      prefix: key.slice(0, 14),
      hash: sha(key),
      createdBy: ctx.userId,
      createdAt: new Date(),
      lastUsedAt: null,
      revokedAt: null,
    });
    await this.writeLog(
      ctx.tenantId,
      'in',
      'API key created',
      true,
      null,
      `Key ${doc.prefix}… (${name})${opts.personalFor ? ' · personal' : ''}`,
    );
    return {
      ...this.keyDto(doc),
      key,
      apiBaseUrl: this.apiBase(),
      check: opts.check === false ? null : await this.checkAddress(key),
    };
  }

  async listKeys(tenantId: string, filter: { userId?: string } = {}): Promise<CalendarApiKey[]> {
    const t = this.db.for(tenantId);
    const docs = await t.calendar_keys
      .find(filter.userId ? { userId: filter.userId } : {}, { sort: { createdAt: -1 }, limit: 200 })
      .toArray();
    const ids = [...new Set(docs.map((d) => d.userId).filter((x): x is string => !!x))];
    const users = ids.length
      ? await t.users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } }).toArray()
      : [];
    const names = new Map(users.map((u) => [u._id, u.displayName]));
    return docs.map((k) => this.keyDto(k, names));
  }

  async revokeKey(ctx: TenantContext, keyId: string, opts: { ownBy?: string } = {}) {
    const r = await this.db
      .for(ctx.tenantId)
      .calendar_keys.updateOne(
        { _id: keyId, revokedAt: null, ...(opts.ownBy ? { userId: opts.ownBy } : {}) },
        { $set: { revokedAt: new Date() } },
      );
    if (!r.matchedCount) throw notFound('API key');
    await this.writeLog(ctx.tenantId, 'in', 'API key revoked', true, null, `Key ${keyId}`);
    return { revoked: true };
  }

  /** Access removed or member deactivated: their personal keys stop at once. */
  async revokePersonalKeys(tenantId: string, userIds: string[]): Promise<number> {
    if (!userIds.length) return 0;
    const r = await this.db
      .for(tenantId)
      .calendar_keys.updateMany(
        { userId: { $in: userIds }, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    if (r.modifiedCount)
      await this.writeLog(
        tenantId,
        'in',
        'Personal keys revoked',
        true,
        null,
        `${r.modifiedCount} personal key${r.modifiedCount === 1 ? '' : 's'} (access removed)`,
      );
    return r.modifiedCount;
  }

  /** SampForce is off by default: refuses until SampConnect's console turned it on here. */
  async assertWorkspaceGranted(tenantId: string) {
    if (!(await this.access.workspaceAllowed(tenantId, SAMPFORCE_PROVIDER_ID)))
      throw new AppError(
        'FORBIDDEN',
        'SampForce isn’t turned on for this workspace. Ask SampConnect to include it.',
        { reason: 'limit', limit: 'grantedIntegrations' },
      );
  }

  /** Is this person allowed this SampForce feature? Throws a plain-language 403 when not. */
  private async assertPersonAllowed(
    tenantId: string,
    person: Pick<UserDoc, '_id' | 'displayName'>,
    feature: 'meetings' | 'availability',
  ) {
    if (await this.access.canUse(tenantId, person._id, SAMPFORCE_PROVIDER_ID, feature)) return;
    throw new AppError(
      'FORBIDDEN',
      feature === 'meetings'
        ? `${person.displayName} isn’t set up to use SampForce in SampConnect. A SampConnect admin can give access in Integrations → SampForce → People.`
        : `${person.displayName} doesn’t share free and busy times with SampForce. A SampConnect admin can turn it on in Integrations → SampForce.`,
      { reason: 'integration_access', feature },
    );
  }

  /** `Authorization: Bearer sck_<id>_<secret>` → the organization. */
  async authenticate(header: string | undefined): Promise<CalendarCaller> {
    const m = /^Bearer\s+(\S+)$/i.exec(header ?? '');
    const parts = m ? KEY_RE.exec(m[1]!) : null;
    if (!m || !parts) throw new AppError('UNAUTHENTICATED', 'Missing or malformed API key');
    const key = m[1]!;
    const doc = await this.rawDb
      .collection<CalendarKeyDoc>('calendar_keys')
      .findOne({ _id: parts[1]! });
    const want = Buffer.from(doc?.hash ?? '0'.repeat(64), 'hex');
    const got = Buffer.from(sha(key), 'hex');
    if (!doc || !timingSafeEqual(want, got))
      throw new AppError('UNAUTHENTICATED', 'Unknown API key');
    if (doc.revokedAt) throw new AppError('FORBIDDEN', 'This API key was revoked');
    await assertOrgOpen(this.rawDb, doc.tenantId);
    this.switches.assertIntegration(SAMPFORCE_PROVIDER_ID);
    if (!(await this.access.workspaceAllowed(doc.tenantId, SAMPFORCE_PROVIDER_ID)))
      throw new AppError(
        'FORBIDDEN',
        'SampForce isn’t turned on for this SampConnect workspace. Ask SampConnect to include it.',
      );
    if (doc.userId && !(await this.access.canUse(doc.tenantId, doc.userId, SAMPFORCE_PROVIDER_ID)))
      throw new AppError(
        'FORBIDDEN',
        'This personal key is paused: your SampConnect admin hasn’t given you SampForce.',
      );
    await this.rateLimit.consume('calendar_api', doc._id);
    if (!doc.lastUsedAt || Date.now() - doc.lastUsedAt.getTime() > 60_000)
      void this.rawDb
        .collection<CalendarKeyDoc>('calendar_keys')
        .updateOne({ _id: doc._id }, { $set: { lastUsedAt: new Date() } })
        .catch(() => undefined);
    return { tenantId: doc.tenantId, keyId: doc._id, userId: doc.userId ?? null };
  }

  /** The person a personal key belongs to (null for a workspace key). */
  private async keyPerson(c: CalendarCaller): Promise<UserDoc | null> {
    if (!c.userId) return null;
    const u = await this.db.for(c.tenantId).users.findOne({ _id: c.userId, status: 'active' });
    if (!u) throw new AppError('FORBIDDEN', 'The person this key belongs to is no longer active');
    return u;
  }

  // ---------- SampForce calls us ----------

  async health(caller: CalendarCaller | string) {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const cfg = await this.config(tenantId);
    const owner = (await this.keyPerson(c)) ?? (await this.owner(tenantId, cfg));
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    const { hours } = await this.hoursOf(tenantId, owner._id);
    await this.writeLog(tenantId, 'in', 'GET health', true, 200, 'Connection check');
    return {
      calendar: {
        id: owner.email,
        name: `${tenant?.name ?? 'SampConnect'} · ${owner.displayName}`,
        timeZone: hours.timeZone,
      },
    };
  }

  /** Every busy time in the range: meetings, blocks, holidays. */
  /**
   * Free times for one calendar (section 5 E): the same rules as the person's booking link,
   * so SampForce's calendar views offer exactly what SampConnect offers. Busy times carry no
   * details at all.
   */
  async availability(
    caller: CalendarCaller | string,
    query: unknown,
  ): Promise<SampforceAvailability> {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const q = parse(SampforceAvailabilityQuerySchema, query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to <= from || to.getTime() - from.getTime() > 62 * 86_400_000)
      throw new AppError('VALIDATION_FAILED', 'to must be after from (at most 62 days)');
    const cfg = await this.config(tenantId);
    const t = this.db.for(tenantId);
    const wanted = (q.calendar ?? '').trim().toLowerCase();
    const person =
      (await this.keyPerson(c)) ??
      (!wanted || wanted === 'company'
        ? await this.owner(tenantId, cfg)
        : await t.users.findOne({ email: wanted, status: 'active' }));
    if (!person) throw notFound('Calendar');
    await this.assertPersonAllowed(tenantId, person, 'availability');
    const { hours: personHours, settings } = (await loadWorkingHours(t, [person._id])).get(
      person._id,
    )!;
    const prefs = (settings?.calendar as CalendarPrefs | undefined) ?? null;
    const duration = q.duration ?? prefs?.defaultDurationMinutes ?? 30;
    const { slots, busy } = await this.meetings.freeSlots(tenantId, [person._id], {
      durationMinutes: duration,
      from,
      to,
      stepMinutes: q.step ?? (duration <= 15 ? 15 : 30),
      limit: 3000,
      mode: 'all',
    });
    // Busy times merged and clipped to the range: no titles, ids or people.
    const merged: { s: number; e: number }[] = [];
    for (const b of [...(busy.get(person._id) ?? [])].sort((x, y) => x.s - y.s)) {
      const s = Math.max(b.s, from.getTime());
      const e = Math.min(b.e, to.getTime());
      if (e <= s) continue;
      const last = merged[merged.length - 1];
      if (last && s <= last.e) last.e = Math.max(last.e, e);
      else merged.push({ s, e });
    }
    const profile = await t.booking_profiles.findOne({ userId: person._id, enabled: true });
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    await this.writeLog(
      tenantId,
      'in',
      'GET availability',
      true,
      200,
      `${slots.length} free times`,
    );
    return {
      calendar: person.email,
      timeZone: personHours.timeZone,
      durationMinutes: duration,
      slots: slots.map((x) => ({ start: x.startsAt, end: x.endsAt })),
      busy: merged.map((b) => ({
        start: new Date(b.s).toISOString(),
        end: new Date(b.e).toISOString(),
      })),
      bookingUrl: profile ? `${base}/book/${profile.handle}` : null,
    };
  }

  async busy(
    caller: CalendarCaller | string,
    query: unknown,
  ): Promise<{ busy: SampforceBusyItem[] }> {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const q = parse(SampforceBusyQuerySchema, query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to <= from || to.getTime() - from.getTime() > 400 * 86_400_000)
      throw new AppError('VALIDATION_FAILED', 'to must be after from (at most 400 days)');
    const cfg = await this.config(tenantId);
    const t = this.db.for(tenantId);
    const wanted = (q.calendar ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const own = await this.keyPerson(c);
    const company = !own && (wanted.length === 0 || wanted.every((w) => w === 'company'));
    const asked: UserDoc[] = own
      ? [own]
      : company
        ? [await this.owner(tenantId, cfg)]
        : await t.users.find({ email: { $in: wanted }, status: 'active' }).toArray();
    // Only people who may share free and busy times with SampForce.
    const allowed = await Promise.all(
      asked.map((p) => this.access.canUse(tenantId, p._id, SAMPFORCE_PROVIDER_ID, 'availability')),
    );
    const people = asked.filter((_, i) => allowed[i]);
    if (asked.length === 1 && !people.length)
      await this.assertPersonAllowed(tenantId, asked[0]!, 'availability');
    const ids = people.map((p) => p._id);
    const emailOf = new Map(people.map((p) => [p._id, p.email]));
    const [meetings, blocks] = await Promise.all([
      t.meetings
        .find(
          {
            status: 'scheduled',
            'attendees.userId': { $in: ids },
            startsAt: { $lt: to },
            endsAt: { $gt: from },
          },
          { sort: { startsAt: 1 }, limit: SAMPFORCE_MAX_BUSY },
        )
        .toArray(),
      t.calendar_blocks
        .find(
          {
            $or: [{ userId: { $in: ids } }, { userId: null }],
            startsAt: { $lt: to },
            endsAt: { $gt: from },
          },
          { sort: { startsAt: 1 }, limit: SAMPFORCE_MAX_BUSY },
        )
        .toArray(),
    ]);
    const out: SampforceBusyItem[] = [];
    const person = (id: string | null) => (company ? {} : { person: id ? emailOf.get(id) : '' });
    for (const m of meetings)
      for (const a of m.attendees)
        if (emailOf.has(a.userId) && a.response !== 'declined')
          out.push({
            id: m._id,
            start: m.startsAt.toISOString(),
            end: m.endsAt.toISOString(),
            ...(cfg?.shareBusyTitles || m.cal?.sampforce?.id ? { title: m.title } : {}),
            ...(m.cal?.sampforce?.id ? { sampforceId: m.cal.sampforce.id } : {}),
            ...person(a.userId),
          });
    for (const b of blocks)
      out.push({
        id: b._id,
        start: b.startsAt.toISOString(),
        end: b.endsAt.toISOString(),
        ...(b.allDay ? { allDay: true } : {}),
        ...(cfg?.shareBusyTitles || b.sampforceBlockId ? { title: b.title } : {}),
        ...(b.sampforceBlockId ? { sampforceBlockId: b.sampforceBlockId } : {}),
        ...(company ? {} : { person: b.userId ? (emailOf.get(b.userId) ?? '') : '' }),
      });
    for (const p of people) {
      const a = await this.hoursOf(tenantId, p._id);
      for (const h of holidayInstants(a, from.getTime(), to.getTime()))
        out.push({
          id: `holiday:${p._id}:${h.date}`,
          start: h.startsAt.toISOString(),
          end: h.endsAt.toISOString(),
          allDay: true,
          ...(cfg?.shareBusyTitles ? { title: h.label } : {}),
          ...person(p._id),
        });
    }
    out.sort((x, y) => x.start.localeCompare(y.start));
    return { busy: out.slice(0, SAMPFORCE_MAX_BUSY) };
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    for (let i = 0; i < 40; i++) {
      if ((await this.redis.set(key, '1', 'PX', 15_000, 'NX')) === 'OK') {
        try {
          return await fn();
        } finally {
          await this.redis.del(key).catch(() => undefined);
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new AppError('CONFLICT', 'The same event is being changed right now. Retry.');
  }

  /** PUT /v1/calendar/events/{sampforceId}: create, or update when it exists (safe to repeat). */
  async putEvent(caller: CalendarCaller | string, sampforceId: string, input: unknown) {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const sfId = String(sampforceId ?? '').slice(0, 120);
    try {
      const own = await this.keyPerson(c);
      const r = await this.withLock(`lock:sf:event:${tenantId}:${sfId}`, () =>
        this.applyEvent(tenantId, sfId, input, own),
      );
      await this.writeLog(tenantId, 'in', 'PUT event', true, 200, r.message, r.id, sfId);
      return { id: r.id, joinUrl: r.joinUrl };
    } catch (e) {
      await this.writeLog(
        tenantId,
        'in',
        'PUT event',
        false,
        statusOf(e),
        messageOf(e),
        null,
        sfId,
      );
      throw e;
    }
  }

  private async applyEvent(
    tenantId: string,
    sfId: string,
    input: unknown,
    own: UserDoc | null = null,
  ) {
    const parsed = parse(SampforceEventPutSchema, input);
    // A personal key always books into its own person's calendar.
    const req = own ? { ...parsed, calendar: own.email } : parsed;
    const start = new Date(req.start);
    const end = new Date(req.end);
    if (end <= start || end.getTime() - start.getTime() > 12 * 3_600_000)
      throw new AppError('VALIDATION_FAILED', 'end must be after start (at most 12 hours)');
    const cfg = await this.config(tenantId);
    const t = this.db.for(tenantId);
    const col = t.meetings;

    let existing: MeetingDoc | null = null;
    if (req.eventId) existing = await col.findOne({ _id: req.eventId });
    if (!existing) existing = await col.findOne({ 'cal.sampforce.id': sfId });
    if (existing && own && existing.organizerId !== own._id)
      throw new AppError('FORBIDDEN', 'A personal key can only change its own person’s meetings');

    // A PUT with status "cancelled" (or "declined") cancels, the same as DELETE.
    if (req.status === 'cancelled' || req.status === 'declined') {
      if (!existing) throw notFound('Event');
      if (existing.status !== 'cancelled')
        await this.meetings.cancelExternal(tenantId, existing, cfg?.invitations === 'sampconnect');
      return {
        id: existing._id,
        joinUrl: this.joinUrl(tenantId, existing),
        message: `Cancelled “${existing.title}” (status ${req.status})`,
      };
    }

    // Attendees: people with a SampConnect login join as attendees, the rest are guests.
    const emails = [...new Set((req.attendees ?? []).map((a) => a.email.trim().toLowerCase()))];
    const users = emails.length
      ? await t.users.find({ email: { $in: emails }, status: 'active' }).toArray()
      : [];
    const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
    const calendarPerson = req.calendar
      ? (byEmail.get(req.calendar.toLowerCase()) ??
        (await t.users.findOne({ email: req.calendar.toLowerCase(), status: 'active' })))
      : null;
    const organizerAttendee = (req.attendees ?? []).find(
      (a) => a.role === 'organizer' && byEmail.has(a.email.trim().toLowerCase()),
    );
    const organizer =
      calendarPerson ??
      (organizerAttendee ? byEmail.get(organizerAttendee.email.trim().toLowerCase())! : null) ??
      (await this.owner(tenantId, cfg));
    await this.assertPersonAllowed(tenantId, organizer, 'meetings');
    const team = users.map((u) => u._id).filter((id) => id !== organizer._id);
    const clients = (req.attendees ?? [])
      .filter((a) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim()))
      .filter((a) => !byEmail.has(a.email.trim().toLowerCase()))
      .map((a) => ({
        email: a.email.trim().toLowerCase(),
        name: (a.name ?? '').trim().slice(0, 80),
      }))
      .filter((a, i, all) => all.findIndex((x) => x.email === a.email) === i)
      .slice(0, 100);
    const first = clients[0];
    const client: MeetingCalDoc['client'] = first
      ? {
          name: first.name || first.email.split('@')[0]!,
          email: first.email,
          phone: '',
          company: req.company?.name ?? '',
        }
      : req.company?.name
        ? { name: '', email: '', phone: '', company: req.company.name }
        : null;
    const sampforce = {
      id: sfId,
      url: req.link ?? req.url ?? null,
      mtgRef: req.mtgRef ?? null,
      revision: req.revision ?? null,
    };
    const state = req.status === 'tentative' ? ('tentative' as const) : ('confirmed' as const);
    const description = (req.description ?? req.agenda ?? '').slice(0, 4000);
    const emailGuests = cfg?.invitations === 'sampconnect';

    if (existing) {
      const known = existing.cal?.sampforce?.revision;
      if (
        req.revision !== null &&
        req.revision !== undefined &&
        known !== null &&
        known !== undefined &&
        req.revision <= known
      ) {
        // An older (or the same) change arriving late: keep what we have, but remember the id.
        if (existing.cal?.sampforce?.id !== sfId)
          await col.updateOne({ _id: existing._id }, { $set: { 'cal.sampforce.id': sfId } });
        return {
          id: existing._id,
          joinUrl: this.joinUrl(tenantId, existing),
          message: `Revision ${req.revision} ignored (have ${known})`,
        };
      }
      const tz = validZone(req.timeZone) ? req.timeZone! : existing.timeZone;
      const doc = await this.meetings.applyExternal(
        tenantId,
        existing,
        {
          title: req.title,
          agenda: description,
          startsAt: start,
          endsAt: end,
          timeZone: tz,
          state,
          addAttendeeIds: [
            ...team,
            ...(organizer._id !== existing.organizerId ? [organizer._id] : []),
          ],
          addGuests: clients,
          sampforce,
          ...(req.location !== undefined && req.location !== null
            ? { location: req.location }
            : {}),
          ...(client && !existing.cal?.client ? { client } : {}),
        },
        emailGuests,
      );
      return {
        id: doc._id,
        joinUrl: this.joinUrl(tenantId, doc),
        message: `Updated “${doc.title}”`,
      };
    }

    const ctx = await this.meetings.systemContext(tenantId, organizer._id);
    const { hours, prefs } = await this.hoursOf(tenantId, organizer._id);
    const categories = calendarCategories(prefs);
    const wantedCategory = categoryFor(req.type);
    const meeting = await this.meetings.create(
      ctx,
      {
        title: req.title.slice(0, 120),
        agenda: description,
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        timeZone: validZone(req.timeZone) ? req.timeZone! : hours.timeZone,
        media: req.media ?? 'video',
        attendeeIds: team,
        guests: clients,
        remindMinutes: prefs?.reminders.length ? prefs.reminders : [60, 15],
        calendar: {
          category: categories.some((c) => c.id === wantedCategory) ? wantedCategory : 'sales',
          client,
          location: req.location ?? '',
          state,
        },
      },
      {
        source: 'sampforce',
        sampforce,
        state,
        allowSolo: true,
        allowPast: true,
        emailGuests,
        changedBy: 'sampforce',
      },
    );
    const doc = await col.findOneAndUpdate(
      { _id: meeting.meetingId },
      { $set: { 'cal.sync': { state: 'synced', at: new Date(), error: null } } },
      { returnDocument: 'after' },
    );
    this.meetings.rebroadcast(tenantId, doc!);
    return {
      id: doc!._id,
      joinUrl: this.joinUrl(tenantId, doc!),
      message: `Created “${doc!.title}”`,
    };
  }

  /** DELETE /v1/calendar/events/{sampforceId}?eventId= : cancelled or declined in SampForce. */
  async deleteEvent(caller: CalendarCaller | string, sampforceId: string, eventId?: string) {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const sfId = String(sampforceId ?? '').slice(0, 120);
    const col = this.db.for(tenantId).meetings;
    let m: MeetingDoc | null = null;
    if (eventId && /^[0-9a-f]{24}$/.test(eventId)) m = await col.findOne({ _id: eventId });
    if (!m) m = await col.findOne({ 'cal.sampforce.id': sfId });
    if (!m) {
      await this.writeLog(
        tenantId,
        'in',
        'DELETE event',
        true,
        404,
        'Not found (nothing to do)',
        null,
        sfId,
      );
      throw notFound('Event');
    }
    if (c.userId && m.organizerId !== c.userId)
      throw new AppError('FORBIDDEN', 'A personal key can only cancel its own person’s meetings');
    const cfg = await this.config(tenantId);
    await this.meetings.cancelExternal(tenantId, m, cfg?.invitations === 'sampconnect');
    await this.writeLog(
      tenantId,
      'in',
      'DELETE event',
      true,
      204,
      `Cancelled “${m.title}”`,
      m._id,
      sfId,
    );
  }

  /** PUT /v1/calendar/blocks/{sampforceBlockId}: busy time blocked in SampForce. */
  async putBlock(caller: CalendarCaller | string, blockId: string, input: unknown) {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const sfBlock = String(blockId ?? '').slice(0, 120);
    try {
      const own = await this.keyPerson(c);
      const parsed = parse(SampforceBlockPutSchema, input);
      const req = own ? { ...parsed, person: own.email } : parsed;
      const start = new Date(req.start);
      const end = new Date(req.end);
      if (end <= start || end.getTime() - start.getTime() > 62 * 86_400_000)
        throw new AppError('VALIDATION_FAILED', 'end must be after start (at most 62 days)');
      const t = this.db.for(tenantId);
      let userId: string | null = null;
      let note = '';
      if (req.person) {
        const u = await t.users.findOne({
          email: req.person.trim().toLowerCase(),
          status: 'active',
        });
        if (u) userId = u._id;
        else note = ` (${req.person} has no SampConnect login, so it blocks the company)`;
      }
      const before = await t.calendar_blocks.findOne({ sampforceBlockId: sfBlock });
      const now = new Date();
      const doc = await t.calendar_blocks.findOneAndUpdate(
        { sampforceBlockId: sfBlock },
        {
          $set: {
            userId,
            startsAt: start,
            endsAt: end,
            allDay: !!req.allDay,
            title: (req.title ?? 'Blocked in SampForce').slice(0, 300) || 'Blocked in SampForce',
            source: 'sampforce',
            updatedAt: now,
          },
          $setOnInsert: {
            _id: newId(),
            sampforceBlockId: sfBlock,
            createdBy: null,
            createdAt: now,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      this.announceBlocks(tenantId, [before?.userId ?? null, userId]);
      await this.writeLog(
        tenantId,
        'in',
        'PUT block',
        true,
        200,
        `Busy ${start.toISOString()} – ${end.toISOString()}${note}`,
        null,
        sfBlock,
      );
      return { id: doc!._id };
    } catch (e) {
      await this.writeLog(
        tenantId,
        'in',
        'PUT block',
        false,
        statusOf(e),
        messageOf(e),
        null,
        sfBlock,
      );
      throw e;
    }
  }

  async deleteBlock(caller: CalendarCaller | string, blockId: string) {
    const c = typeof caller === 'string' ? { tenantId: caller, keyId: '', userId: null } : caller;
    const tenantId = c.tenantId;
    const sfBlock = String(blockId ?? '').slice(0, 120);
    const t = this.db.for(tenantId);
    const b = await t.calendar_blocks.findOne({
      sampforceBlockId: sfBlock,
      ...(c.userId ? { userId: c.userId } : {}),
    });
    if (!b) {
      await this.writeLog(
        tenantId,
        'in',
        'DELETE block',
        true,
        404,
        'Not found (nothing to do)',
        null,
        sfBlock,
      );
      throw notFound('Block');
    }
    await t.calendar_blocks.deleteMany({ _id: b._id });
    this.announceBlocks(tenantId, [b.userId]);
    await this.writeLog(tenantId, 'in', 'DELETE block', true, 204, 'Block removed', null, sfBlock);
  }

  private announceBlocks(tenantId: string, userIds: (string | null)[]) {
    if (userIds.includes(null))
      this.realtime.toTenant(tenantId, 'calendar:changed', { area: 'blocks' });
    else
      for (const id of new Set(userIds))
        if (id) this.realtime.toUser(tenantId, id, 'calendar:changed', { area: 'blocks' });
  }

  // ---------- we tell SampForce (webhooks) ----------

  private relevant(m: MeetingDoc, cfg: SampforceConfig) {
    // Recurring meetings go one meeting at a time (each has its own id, so no duplicates).
    if (m.cal?.sampforce?.id) return true;
    if (cfg.syncScope === 'all') return true;
    return (m.guests?.length ?? 0) > 0 || !!m.cal?.client?.email || !!m.cal?.client?.company;
  }

  private async attendeesOf(tenantId: string, m: MeetingDoc) {
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: m.attendees.map((a) => a.userId) } },
        { projection: { email: 1, displayName: 1 } },
      )
      .toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    return [
      ...m.attendees
        .filter((a) => byId.has(a.userId))
        .map((a) => ({
          name: byId.get(a.userId)!.displayName,
          email: byId.get(a.userId)!.email,
          role: a.userId === m.organizerId ? 'organizer' : 'team',
        })),
      ...(m.guests ?? []).map((g) => ({ name: g.name, email: g.email, role: 'client' })),
    ];
  }

  private eventStatus(m: MeetingDoc) {
    if (m.status === 'cancelled') return 'cancelled';
    return m.cal?.state === 'tentative' ? 'tentative' : 'confirmed';
  }

  private async onMeeting(c: MeetingChange) {
    if (c.changedBy === 'sampforce') return; // SampForce made it: never send it back.
    const cfg = await this.config(c.tenantId);
    if (!cfg?.enabled) return;
    const m = c.meeting;
    await this.busyChanged(c.tenantId, m.startsAt, m.endsAt);
    if (!this.relevant(m, cfg)) return;
    // Only meetings of people who may use SampForce (Integrations hub) and kept their sync on.
    if (!(await this.mayPush(c.tenantId, m.organizerId))) return;
    const sent =
      !!m.cal?.sampforce?.id ||
      (m.cal?.sync?.state ?? 'off') !== 'off' ||
      (await this.wasSent(c.tenantId, { meetingId: m._id }));
    const base = {
      eventId: m._id,
      ...(m.cal?.sampforce?.id ? { sampforceId: m.cal.sampforce.id } : {}),
      revision: m.cal?.revision ?? 1,
      changedBy: 'sampconnect',
    };
    if (c.kind === 'cancelled') {
      if (!sent) return;
      await this.enqueue(c.tenantId, 'calendar.event.deleted', { ...base, status: 'cancelled' }, m);
      return;
    }
    const domain = (m.guests?.[0]?.email ?? m.cal?.client?.email ?? '').split('@')[1] ?? null;
    const full = {
      ...base,
      title: m.title,
      start: m.startsAt.toISOString(),
      end: m.endsAt.toISOString(),
      timeZone: m.timeZone,
      status: this.eventStatus(m),
      joinUrl: this.joinUrl(c.tenantId, m),
      attendees: await this.attendeesOf(c.tenantId, m),
      description: m.agenda,
      ...(m.cal?.client?.company || domain
        ? { company: { name: m.cal?.client?.company || null, domain } }
        : {}),
      ...(m.cal?.location ? { location: m.cal.location } : {}),
      category: m.cal?.category ?? 'general',
      media: m.media,
    };
    await this.enqueue(
      c.tenantId,
      sent ? 'calendar.event.updated' : 'calendar.event.created',
      full,
      m,
    );
  }

  /**
   * Meetings and busy blocks of this person may go to SampForce: their admin gave them SampForce
   * "Meeting sync" in the Integrations hub (docs/integration-hub.md) and they kept their own sync on.
   */
  private async mayPush(tenantId: string, userId: string | null) {
    if (userId && !(await this.access.canUse(tenantId, userId, SAMPFORCE_PROVIDER_ID, 'meetings')))
      return false;
    return this.personOn(tenantId, userId);
  }

  /** The person sends their meetings to SampForce (on unless they turned it off). */
  private async personOn(tenantId: string, userId: string | null) {
    if (!userId) return true;
    const s = await this.db
      .for(tenantId)
      .user_settings.findOne({ userId }, { projection: { sampforceSync: 1 } });
    return s?.sampforceSync !== false;
  }

  /** SampForce was already told about this meeting or block (so the next change is an update). */
  private async wasSent(tenantId: string, ref: { meetingId?: string; blockId?: string }) {
    const hit = await this.db.for(tenantId).calendar_webhooks.findOne(
      {
        ...(ref.meetingId ? { meetingId: ref.meetingId } : { blockId: ref.blockId }),
        event: { $in: ['calendar.event.created', 'calendar.event.updated'] },
        status: { $ne: 'failed' },
      },
      { projection: { _id: 1 } },
    );
    if (hit) return true;
    // Created but failed for good: SampForce may still have it if a later retry worked.
    const delivered = await this.db.for(tenantId).calendar_webhooks.findOne(
      {
        ...(ref.meetingId ? { meetingId: ref.meetingId } : { blockId: ref.blockId }),
        status: 'delivered',
      },
      { projection: { _id: 1 } },
    );
    return !!delivered;
  }

  /**
   * A busy block made in SampConnect (a person's own, or the company's) goes to SampForce as
   * an event with `type: "block"`, so it shows in the SampForce calendar too. SampForce's own
   * blocks and busy times read from outside calendars are never sent.
   */
  private async onBlock(tenantId: string, kind: 'saved' | 'deleted', b: CalendarBlockDoc) {
    if (b.source !== 'manual') return;
    const cfg = await this.config(tenantId);
    if (!cfg?.enabled || cfg.syncScope !== 'all') return;
    const ownerId = b.userId ?? null;
    if (!(await this.mayPush(tenantId, ownerId ?? b.createdBy))) return;
    const sent = await this.wasSent(tenantId, { blockId: b._id });
    const base = { eventId: b._id, type: 'block', changedBy: 'sampconnect' };
    if (kind === 'deleted') {
      if (sent)
        await this.enqueue(
          tenantId,
          'calendar.event.deleted',
          { ...base, status: 'cancelled' },
          null,
          b,
        );
      return;
    }
    const owner = ownerId
      ? await this.db
          .for(tenantId)
          .users.findOne({ _id: ownerId }, { projection: { email: 1, displayName: 1 } })
      : null;
    await this.enqueue(
      tenantId,
      sent ? 'calendar.event.updated' : 'calendar.event.created',
      {
        ...base,
        revision: Math.floor(b.updatedAt.getTime() / 1000),
        title: cfg.shareBusyTitles ? b.title || 'Busy' : 'Busy',
        start: b.startsAt.toISOString(),
        end: b.endsAt.toISOString(),
        allDay: b.allDay,
        status: 'confirmed',
        category: 'busy',
        /** null = the whole company is busy. */
        calendar: owner?.email ?? null,
        attendees: owner
          ? [{ name: owner.displayName, email: owner.email, role: 'organizer' }]
          : [],
      },
      null,
      b,
    );
  }

  // ---------- one person's sync (Calendar → SampForce) ----------

  /** What the person sees in their Calendar: on/off, last sync, waiting, failed. */
  async mine(ctx: TenantContext): Promise<MySampforceSync> {
    const cfg = await this.config(ctx.tenantId);
    const enabled = await this.personOn(ctx.tenantId, ctx.userId);
    // Hidden unless this person was given SampForce meeting sync (console → workspace → person).
    const granted = await this.access.canUse(
      ctx.tenantId,
      ctx.userId,
      SAMPFORCE_PROVIDER_ID,
      'meetings',
    );
    const empty: MySampforceSync = {
      available: false,
      enabled,
      scope: cfg?.syncScope ?? 'all',
      synced: 0,
      pending: 0,
      failed: 0,
      lastSuccessAt: null,
      lastError: null,
    };
    if (!cfg?.enabled || !granted) return empty;
    const t = this.db.for(ctx.tenantId);
    const mineQ = { userId: ctx.userId, event: { $ne: 'calendar.busy.changed' } };
    const [synced, pending, failed, last, lastFail] = await Promise.all([
      t.calendar_webhooks.countDocuments({ ...mineQ, status: 'delivered' }),
      t.calendar_webhooks.countDocuments({ ...mineQ, status: 'pending' }),
      t.calendar_webhooks.countDocuments({ ...mineQ, status: 'failed' }),
      t.calendar_webhooks.findOne(
        { ...mineQ, status: 'delivered' },
        { sort: { deliveredAt: -1 }, projection: { deliveredAt: 1 } },
      ),
      t.calendar_webhooks.findOne({ ...mineQ, status: 'failed' }, { sort: { createdAt: -1 } }),
    ]);
    let lastError: MySampforceSync['lastError'] = null;
    if (lastFail) {
      const m = lastFail.meetingId
        ? await t.meetings.findOne({ _id: lastFail.meetingId }, { projection: { title: 1 } })
        : null;
      lastError = {
        at: lastFail.createdAt.toISOString(),
        message: lastFail.lastError ?? 'SampForce did not accept it',
        meetingId: lastFail.meetingId,
        title: m?.title ?? (lastFail.blockId ? 'Busy block' : null),
      };
    }
    return {
      ...empty,
      available: true,
      synced,
      pending,
      failed,
      lastSuccessAt: last?.deliveredAt?.toISOString() ?? null,
      lastError,
    };
  }

  /** Turns sending this person's meetings to SampForce on or off (their own choice). */
  async setMine(ctx: TenantContext, input: unknown): Promise<MySampforceSync> {
    const { enabled } = parse(UpdateMySampforceSyncSchema, input);
    if (!(await this.access.canUse(ctx.tenantId, ctx.userId, SAMPFORCE_PROVIDER_ID, 'meetings')))
      throw new AppError('FORBIDDEN', 'Your admin hasn’t given you SampForce meeting sync');
    const t = this.db.for(ctx.tenantId);
    const existing = await t.user_settings.findOne({ userId: ctx.userId });
    await t.user_settings.updateOne(
      { userId: ctx.userId },
      {
        $set: { sampforceSync: enabled, updatedAt: new Date() },
        ...(existing ? {} : { $setOnInsert: { workingHours: DEFAULT_WORKING_HOURS } }),
      },
      { upsert: true },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calendar:changed', { area: 'sync' });
    if (enabled) await this.syncNow(ctx);
    return this.mine(ctx);
  }

  /**
   * Sync now: retries the person's failed deliveries and sends every meeting they organize and
   * every block of theirs from yesterday to 90 days ahead as it is now. SampForce updates by
   * `eventId`, so sending again never makes a duplicate.
   */
  async syncNow(ctx: TenantContext): Promise<SampforceSyncNowResult> {
    const cfg = await this.config(ctx.tenantId);
    if (!cfg?.enabled)
      throw new AppError(
        'VALIDATION_FAILED',
        'SampForce isn’t connected yet. Ask an admin to connect it in Integrations.',
      );
    if (!(await this.access.canUse(ctx.tenantId, ctx.userId, SAMPFORCE_PROVIDER_ID, 'meetings')))
      throw new AppError('FORBIDDEN', 'Your admin hasn’t given you SampForce meeting sync');
    if (!(await this.personOn(ctx.tenantId, ctx.userId)))
      throw new AppError('VALIDATION_FAILED', 'Turn on “Send my meetings to SampForce” first');
    await this.rateLimit.consume('calendar_sync_now', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const retried = await t.calendar_webhooks.updateMany(
      { userId: ctx.userId, status: 'failed' },
      { $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null } },
    );
    // Drop older waiting copies: only the newest state of each meeting needs to go.
    const from = new Date(Date.now() - 86_400_000);
    const to = new Date(Date.now() + 90 * 86_400_000);
    const meetings = await t.meetings
      .find({ organizerId: ctx.userId, startsAt: { $lt: to }, endsAt: { $gt: from } })
      .limit(1000)
      .toArray();
    let queued = 0;
    for (const m of meetings) {
      const kind = m.status === 'cancelled' ? 'cancelled' : 'updated';
      if (kind === 'cancelled' && !(await this.wasSent(ctx.tenantId, { meetingId: m._id })))
        continue;
      const n = await t.calendar_webhooks.countDocuments({ meetingId: m._id });
      await this.onMeeting({ tenantId: ctx.tenantId, kind, meeting: m, changedBy: 'sampconnect' });
      if ((await t.calendar_webhooks.countDocuments({ meetingId: m._id })) > n) queued++;
    }
    if (cfg.syncScope === 'all') {
      const blocks = await t.calendar_blocks
        .find({
          userId: ctx.userId,
          source: 'manual',
          startsAt: { $lt: to },
          endsAt: { $gt: from },
        })
        .limit(500)
        .toArray();
      for (const b of blocks) {
        await this.onBlock(ctx.tenantId, 'saved', b);
        queued++;
      }
    }
    this.kick();
    await this.flushSoon();
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calendar:changed', { area: 'sync' });
    return { queued, retried: retried.modifiedCount, status: await this.mine(ctx) };
  }

  /** Gives the first deliveries a moment, so "Sync now" can show the result right away. */
  private async flushSoon() {
    await Promise.race([this.flush(), new Promise((r) => setTimeout(r, 4_000))]);
  }

  /**
   * Tells SampForce to re-read busy times. Collapsed: while one such delivery is still
   * waiting for its first try, no second one is queued.
   */
  async busyChanged(tenantId: string, from?: Date, to?: Date) {
    const cfg = await this.config(tenantId);
    if (!cfg?.enabled) return;
    const waiting = await this.db.for(tenantId).calendar_webhooks.findOne({
      event: 'calendar.busy.changed',
      status: 'pending',
      attempts: 0,
    });
    if (waiting) return;
    await this.enqueue(
      tenantId,
      'calendar.busy.changed',
      {
        changedBy: 'sampconnect',
        ...(from && to ? { from: from.toISOString(), to: to.toISOString() } : {}),
      },
      null,
    );
  }

  private async enqueue(
    tenantId: string,
    event: SampforceWebhookEvent,
    data: Record<string, unknown>,
    m: MeetingDoc | null,
    block?: CalendarBlockDoc,
  ) {
    const id = `scd_${newId()}`;
    const body = JSON.stringify({ id, event, createdAt: new Date().toISOString(), data });
    await this.db.for(tenantId).calendar_webhooks.insertOne({
      _id: id,
      event,
      body,
      status: 'pending',
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
      lastStatus: null,
      meetingId: m?._id ?? null,
      blockId: block?._id ?? null,
      userId: m?.organizerId ?? block?.userId ?? block?.createdBy ?? null,
      createdAt: new Date(),
      deliveredAt: null,
    });
    if (m) await this.setSync(tenantId, m._id, { state: 'pending', at: null, error: null });
    this.kick();
  }

  private kick() {
    if (this.delivering) {
      this.again = true;
      return;
    }
    void this.track(this.deliverDue());
  }

  private async setSync(tenantId: string, meetingId: string, sync: MeetingCalDoc['sync']) {
    const doc = await this.db
      .for(tenantId)
      .meetings.findOneAndUpdate(
        { _id: meetingId, cal: { $exists: true } },
        { $set: { 'cal.sync': sync } },
        { returnDocument: 'after' },
      );
    if (doc) this.meetings.rebroadcast(tenantId, doc);
  }

  /** Sends every delivery that is due (one worker at a time across replicas). */
  async deliverDue(): Promise<number> {
    // Changes are still noted while the switch is off, and go out once it is on again.
    if (this.delivering || this.switches.integrationOff(SAMPFORCE_PROVIDER_ID)) return 0;
    this.delivering = true;
    let sent = 0;
    try {
      do {
        this.again = false;
        const lock = await this.redis.set('lock:calendar:webhooks', '1', 'PX', 60_000, 'NX');
        if (lock !== 'OK') return sent;
        try {
          const col = this.rawDb.collection<CalendarWebhookDoc>('calendar_webhooks');
          const due = await col
            .find({ status: 'pending', nextAttemptAt: { $lte: new Date() } })
            .sort({ createdAt: 1 })
            .limit(50)
            .toArray();
          for (const d of due) {
            await this.deliver(d);
            sent++;
          }
        } finally {
          await this.redis.del('lock:calendar:webhooks').catch(() => undefined);
        }
      } while (this.again);
    } finally {
      this.delivering = false;
    }
    return sent;
  }

  private async post(url: string, secret: string, body: string) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), SEND_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'SampConnect-Calendar/1.0',
          'X-Sampforce-Signature': signPayload(secret, body),
        },
        body,
        signal: ctl.signal,
        redirect: 'error',
      });
      const text = await res.text().catch(() => '');
      return {
        ok: res.ok,
        status: res.status,
        error: res.ok
          ? null
          : explainWebhookFailure({ status: res.status, text: text.slice(0, 200), url }),
      };
    } catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      return {
        ok: false,
        status: null,
        error:
          err.name === 'AbortError'
            ? explainWebhookFailure({ status: null, timeout: true, url })
            : err.message?.includes('redirect')
              ? 'SampForce redirected the request. Use the final https:// webhook address SampForce shows.'
              : explainWebhookFailure({ status: null, code: err.cause?.code ?? null, url }),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async deliver(d: CalendarWebhookDoc) {
    const col = this.rawDb.collection<CalendarWebhookDoc>('calendar_webhooks');
    const cfg = await this.config(d.tenantId);
    const attempts = d.attempts + 1;
    const r = cfg?.enabled
      ? await this.post(cfg.webhookUrl, cfg.secret, d.body)
      : { ok: false, status: null, error: 'SampForce calendar sync is switched off' };
    const now = new Date();
    if (r.ok) {
      await col.updateOne(
        { _id: d._id },
        {
          $set: {
            status: 'delivered',
            attempts,
            deliveredAt: now,
            nextAttemptAt: null,
            lastStatus: r.status,
            lastError: null,
          },
        },
      );
      if (d.meetingId)
        await this.setSync(d.tenantId, d.meetingId, { state: 'synced', at: now, error: null });
      await this.writeLog(
        d.tenantId,
        'out',
        d.event,
        true,
        r.status,
        `Delivered (try ${attempts})`,
        d.meetingId,
        null,
        d._id,
      );
      if (d.meetingId) this.realtime.toTenant(d.tenantId, 'calendar:changed', { area: 'sync' });
      return;
    }
    // 400: SampForce can't read it, so retrying won't help.
    const final = attempts >= MAX_ATTEMPTS || r.status === 400 || !cfg?.enabled;
    await col.updateOne(
      { _id: d._id },
      {
        $set: {
          status: final ? 'failed' : 'pending',
          attempts,
          nextAttemptAt: final
            ? null
            : new Date(now.getTime() + SAMPFORCE_WEBHOOK_RETRY_SECONDS[attempts]! * 1000),
          lastStatus: r.status,
          lastError: r.error,
        },
      },
    );
    await this.writeLog(
      d.tenantId,
      'out',
      d.event,
      false,
      r.status,
      `${r.error ?? 'Failed'}${final ? ' · gave up, use Retry' : ` · retry ${attempts + 1} of ${MAX_ATTEMPTS} later`}`,
      d.meetingId,
      null,
      d._id,
    );
    if (!d.meetingId) return;
    const needsAdmin = r.status === 401 || r.status === 403 || r.status === 404 || r.status === 503;
    await this.setSync(d.tenantId, d.meetingId, {
      state: final ? (needsAdmin ? 'action_required' : 'failed') : 'pending',
      at: null,
      error: r.error,
    });
    if (final) {
      const m = await this.db.for(d.tenantId).meetings.findOne({ _id: d.meetingId });
      if (m)
        void this.notifications
          .pushToUsers(d.tenantId, [m.organizerId], 'SampForce sync failed', m.title, {
            type: 'meeting',
            event: 'updated',
            meetingId: m._id,
            conversationId: m.conversationId,
            startsAt: m.startsAt.toISOString(),
          })
          .catch(() => undefined);
      this.realtime.toTenant(d.tenantId, 'calendar:changed', { area: 'sync' });
    }
  }

  /** Retries failed deliveries (all, or one meeting's), from the start of the schedule. */
  async retry(tenantId: string, meetingId?: string): Promise<{ queued: number }> {
    const col = this.db.for(tenantId).calendar_webhooks;
    const filter = { status: 'failed' as const, ...(meetingId ? { meetingId } : {}) };
    const r = await col.updateMany(filter, {
      $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
    let queued = r.modifiedCount;
    if (meetingId) {
      const m = await this.db.for(tenantId).meetings.findOne({ _id: meetingId });
      if (
        m &&
        !queued &&
        ['failed', 'action_required', 'pending'].includes(m.cal?.sync?.state ?? '')
      ) {
        // Nothing waiting (or it was never queued): send the meeting as it is now.
        await this.onMeeting({
          tenantId,
          kind: m.status === 'cancelled' ? 'cancelled' : 'updated',
          meeting: m,
          changedBy: 'sampconnect',
        });
        queued = 1;
      } else if (m && queued)
        await this.setSync(tenantId, m._id, { state: 'pending', at: null, error: null });
    } else {
      const rows = await col
        .find({ status: 'pending', attempts: 0, meetingId: { $ne: null } })
        .toArray();
      for (const id of new Set(rows.map((x) => x.meetingId!)))
        await this.setSync(tenantId, id, { state: 'pending', at: null, error: null });
    }
    this.kick();
    return { queued };
  }

  /** A signed ping through the outbox (the admin's "Send ping"). */
  async ping(tenantId: string) {
    const cfg = await this.config(tenantId);
    if (!cfg?.enabled)
      throw new AppError(
        'VALIDATION_FAILED',
        'Turn on SampForce calendar with its webhook address and secret first',
      );
    await this.enqueue(tenantId, 'ping', {}, null);
    await this.flush();
    const last = await this.db
      .for(tenantId)
      .calendar_webhooks.findOne({ event: 'ping' }, { sort: { createdAt: -1 } });
    return {
      ok: last?.status === 'delivered',
      message:
        last?.status === 'delivered'
          ? 'SampForce accepted the ping'
          : (last?.lastError ?? 'Ping queued'),
    };
  }

  // ---------- status, log ----------

  async summary(tenantId: string): Promise<CalendarSyncSummary> {
    const cfg = await this.config(tenantId);
    const t = this.db.for(tenantId);
    const [lastOut, lastIn, pending, failed] = await Promise.all([
      t.calendar_webhooks.findOne({ status: 'delivered' }, { sort: { deliveredAt: -1 } }),
      t.calendar_sync_log.findOne({ direction: 'in', ok: true }, { sort: { at: -1 } }),
      t.calendar_webhooks.countDocuments({ status: 'pending' }),
      t.calendar_webhooks.countDocuments({ status: 'failed' }),
    ]);
    const times = [lastOut?.deliveredAt, lastIn?.at].filter((d): d is Date => !!d);
    return {
      connected: !!cfg?.enabled || !!(await t.calendar_keys.findOne({ revokedAt: null })),
      lastSuccessAt: times.length
        ? new Date(Math.max(...times.map((d) => d.getTime()))).toISOString()
        : null,
      pending,
      failed,
    };
  }

  async overview(tenantId: string): Promise<CalendarAdminOverview> {
    const t = this.db.for(tenantId);
    const [keys, sync, deliveries, log, cfg] = await Promise.all([
      this.listKeys(tenantId),
      this.summary(tenantId),
      t.calendar_webhooks.find({}, { sort: { createdAt: -1 }, limit: 50 }).toArray(),
      t.calendar_sync_log.find({}, { sort: { at: -1 }, limit: 100 }).toArray(),
      this.config(tenantId),
    ]);
    const calledIn = await t.calendar_sync_log.findOne({
      direction: 'in',
      ok: true,
      action: { $regex: '^(GET|PUT|DELETE) ' },
    });
    return {
      apiBaseUrl: this.apiBase(),
      addressProblem: this.addressProblem(),
      sampforceCalledIn: !!calledIn,
      webhookSaved: !!cfg?.webhookUrl && !!cfg?.secret,
      connected: !!cfg?.enabled,
      keys,
      sync,
      deliveries: deliveries.map((d) => ({
        id: d._id,
        event: d.event,
        status: d.status,
        attempts: d.attempts,
        nextAttemptAt: d.nextAttemptAt?.toISOString() ?? null,
        lastError: d.lastError,
        lastStatus: d.lastStatus,
        meetingId: d.meetingId,
        createdAt: d.createdAt.toISOString(),
        deliveredAt: d.deliveredAt?.toISOString() ?? null,
      })),
      log: log.map((l) => ({
        id: l._id,
        at: l.at.toISOString(),
        direction: l.direction,
        action: l.action,
        ok: l.ok,
        status: l.status,
        message: l.message,
        meetingId: l.meetingId,
        sampforceId: l.sampforceId,
        deliveryId: l.deliveryId,
      })),
    };
  }

  private async writeLog(
    tenantId: string,
    direction: 'in' | 'out',
    action: string,
    ok: boolean,
    status: number | null,
    message: string,
    meetingId: string | null = null,
    sampforceId: string | null = null,
    deliveryId: string | null = null,
  ) {
    await this.db
      .for(tenantId)
      .calendar_sync_log.insertOne({
        at: new Date(),
        direction,
        action,
        ok,
        status,
        message: message.slice(0, 500),
        meetingId,
        sampforceId,
        deliveryId,
      })
      .catch((e) => this.log.warn(`sync log write failed: ${String(e)}`));
  }
}

function statusOf(e: unknown): number | null {
  const code = (e as { code?: string }).code;
  const map: Record<string, number> = {
    VALIDATION_FAILED: 400,
    NOT_FOUND: 404,
    CONFLICT: 409,
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    UNAVAILABLE: 503,
  };
  return code && map[code] ? map[code] : 500;
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
