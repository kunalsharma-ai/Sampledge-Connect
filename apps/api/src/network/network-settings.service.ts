import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  NetworkSettingsSchema,
  PauseRequestsSchema,
  networkPartsFor,
  offeredAudiences,
  orgRoleOf,
  readNetworkSettings,
  safeTimeZone,
  zonedParts,
  zonedTime,
  type NetworkAlert,
  type NetworkAlertKind,
  type NetworkCategory,
  type NetworkConfig,
  type NetworkConsole,
  type NetworkPart,
  type NetworkSettings,
  type RequestAllowance,
  MAX_WITHDRAWALS,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from './network-tenant.js';

const TTL_MS = 5_000;
const DAY_MS = 86_400_000;
interface Saved {
  _id: string;
  settings: NetworkSettings;
  updatedAt: Date;
  updatedBy: string;
}
type Who = Pick<NetworkProfileDoc, 'userId' | 'homeTenantId' | 'homeUserId'>;

/** The week a moment falls in: its first day, and when the next one starts. */
export function requestWeek(
  s: Pick<NetworkSettings['weekly'], 'resetDay' | 'timeZone'>,
  now = new Date(),
): { key: string; resetsAt: Date } {
  const tz = safeTimeZone(s.timeZone);
  const p = zonedParts(now, tz);
  const today = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const back = (today.getUTCDay() - s.resetDay + 7) % 7;
  const first = new Date(today.getTime() - back * DAY_MS);
  const next = new Date(first.getTime() + 7 * DAY_MS);
  return {
    key: first.toISOString().slice(0, 10),
    resetsAt: zonedTime(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, tz),
  };
}

/**
 * Console → Network (docs/network.md → Console settings): the settings, what each person gets from
 * them, and the weekly count of connection requests. Everything is decided here on the server; the
 * apps only show what this answers.
 */
@Injectable()
export class NetworkSettingsService {
  private cache: { at: number; v: NetworkSettings } | null = null;
  private readonly categories = new Map<string, { at: number; v: NetworkCategory }>();

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get store() {
    return this.db.raw.collection<Saved>('platform_settings');
  }

  async current(): Promise<NetworkSettings> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.v;
    const d = await this.store.findOne({ _id: 'network' });
    const v = readNetworkSettings(d?.settings);
    this.cache = { at: Date.now(), v };
    return v;
  }

  // ─── what one person gets ──────────────────────────────────────────────────

  /** Never sent to anybody: only picks the limits and parts. */
  private async category(p: Omit<Who, 'userId'>): Promise<NetworkCategory> {
    if (!p.homeTenantId || !p.homeUserId) return 'personal';
    const key = `${p.homeTenantId}:${p.homeUserId}`;
    const hit = this.categories.get(key);
    if (hit && Date.now() - hit.at < 30_000) return hit.v;
    const m = await this.db
      .for(p.homeTenantId)
      .memberships.findOne({ userId: p.homeUserId }, { projection: { role: 1, adminAccess: 1 } });
    const role = m ? orgRoleOf(m) : 'member';
    const v: NetworkCategory =
      m?.role === 'owner'
        ? 'primary_super_admin'
        : role === 'super_admin' || role === 'admin'
          ? role
          : 'member';
    if (this.categories.size > 5000) this.categories.clear();
    this.categories.set(key, { at: Date.now(), v });
    return v;
  }

  async partsOf(p: Omit<Who, 'userId'>) {
    const s = await this.current();
    return networkPartsFor(s, { category: await this.category(p), tenantId: p.homeTenantId });
  }

  /** For the menu: what it is called and whether they have it. */
  async section(p: Omit<Who, 'userId'> | null) {
    const s = await this.current();
    return {
      enabled: p ? (await this.partsOf(p)).enabled : s.enabled,
      name: s.name,
      benefits: await this.benefitsOpen(),
    };
  }

  private benefits: { at: number; v: boolean } | null = null;
  /** Rewards & Benefits was switched on in MADP. Asked at most every half minute: it is for the menu only. */
  private async benefitsOpen(): Promise<boolean> {
    if (this.benefits && Date.now() - this.benefits.at < 30_000) return this.benefits.v;
    const d = await (await this.network.scoped()).rb_settings.findOne({});
    this.benefits = { at: Date.now(), v: !!d?.startedAt && d.settings?.enabled === true };
    return this.benefits.v;
  }

  private async profile(userId: string): Promise<NetworkProfileDoc> {
    const p = await (await this.network.scoped()).network_profiles.findOne({ userId });
    if (!p) throw notFound('Person');
    return p;
  }

  /** Refuses when the Console switched this part (or the whole section) off for them. */
  async assertPart(userId: string, part?: NetworkPart): Promise<void> {
    const mine = await this.partsOf(await this.profile(userId));
    if (!mine.enabled) throw forbidden('This section is switched off');
    if (part && !mine.parts[part]) throw forbidden('This is switched off');
  }

  async config(userId: string): Promise<NetworkConfig> {
    const [s, p] = await Promise.all([this.current(), this.profile(userId)]);
    const mine = await this.partsOf(p);
    return {
      enabled: mine.enabled,
      name: s.name,
      parts: mine.parts,
      benefits: await this.benefitsOpen(),
      message: { min: s.message.min, max: s.message.max },
      audiences: s.audiences,
      allowance: await this.allowance(userId, mine.weekly, s),
      withdrawals:
        s.antiSpam.on && s.antiSpam.askAgainDays
          ? { max: MAX_WITHDRAWALS, days: s.antiSpam.askAgainDays }
          : null,
    };
  }

  /** People pick from what the Console offers; what they already had stays theirs. */
  async assertAudiences(before: Record<string, unknown>, wanted: Record<string, unknown>) {
    const s = await this.current();
    for (const [k, v] of Object.entries(wanted))
      if (
        typeof v === 'string' &&
        v !== before[k] &&
        ['members', 'followers', 'connections', 'selected', 'hidden'].includes(v) &&
        !(s.audiences as string[]).includes(v)
      )
        throw new AppError('VALIDATION_FAILED', 'That choice is not available');
  }

  // ─── weekly requests ───────────────────────────────────────────────────────

  private async allowance(
    userId: string,
    limit: number | null,
    s: NetworkSettings,
  ): Promise<RequestAllowance> {
    const w = requestWeek(s.weekly);
    const net = await this.network.scoped();
    const row = await net.network_request_weeks.findOne({ userId, week: w.key });
    const used = row?.sent ?? 0;
    return {
      limit,
      used,
      left: limit === null ? null : Math.max(0, limit - used),
      resetsAt: w.resetsAt.toISOString(),
    };
  }

  /**
   * Counts one request, or refuses when the week is used up. One atomic step, so two devices
   * sending at once can't both take the last one. Returns how to give it back.
   */
  async take(p: Who): Promise<() => Promise<void>> {
    const s = await this.current();
    const { weekly: limit } = await this.partsOf(p);
    const w = requestWeek(s.weekly);
    const net = await this.network.scoped();
    const mine = { userId: p.userId, week: w.key };
    const full = async () => {
      const r = await net.network_request_weeks.findOneAndUpdate(
        mine,
        { $inc: { refused: 1 } as never },
        { returnDocument: 'after' },
      );
      if ((r?.refused ?? 0) >= 5) await this.flag(p.userId, 'limit_hits');
      return new AppError(
        'FORBIDDEN',
        `You’ve used your ${limit} connection request${limit === 1 ? '' : 's'} for this week`,
        { reason: 'weekly_limit', resetsAt: w.resetsAt.toISOString(), limit },
      );
    };
    if (limit === 0) throw await full();
    try {
      await net.network_request_weeks.updateOne(
        { ...mine, ...(limit === null ? {} : { sent: { $lt: limit } }) } as never,
        { $inc: { sent: 1 } as never, $set: { at: new Date() } as never },
        { upsert: true },
      );
    } catch (e) {
      // The row is there and full (or another device made it a moment ago).
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const again = await net.network_request_weeks.updateOne(
        { ...mine, ...(limit === null ? {} : { sent: { $lt: limit } }) } as never,
        { $inc: { sent: 1 } as never, $set: { at: new Date() } as never },
      );
      if (!again.matchedCount) throw await full();
    }
    return async () => {
      await net.network_request_weeks.updateOne({ ...mine, sent: { $gt: 0 } } as never, {
        $inc: { sent: -1 } as never,
      });
    };
  }

  // ─── suspicious activity ───────────────────────────────────────────────────

  async flag(userId: string, kind: NetworkAlertKind): Promise<void> {
    const net = await this.network.scoped();
    const now = new Date();
    await net.network_alerts
      .updateOne(
        { userId, kind, day: now.toISOString().slice(0, 10) },
        {
          $inc: { count: 1 } as never,
          $set: { lastAt: now },
          $setOnInsert: { firstAt: now } as never,
        },
        { upsert: true },
      )
      .catch(() => undefined);
  }

  // ─── the Console ───────────────────────────────────────────────────────────

  async view(ctx: TenantContext): Promise<NetworkConsole> {
    await this.admins.assert(ctx, 'network.manage');
    this.cache = null;
    const settings = await this.current();
    const w = requestWeek(settings.weekly);
    const net = await this.network.scoped();
    const [rows, names] = await Promise.all([
      net.network_request_weeks
        .aggregate<{ requests: number; people: number; atLimit: number }>([
          { $match: { week: w.key } },
          {
            $group: {
              _id: null,
              requests: { $sum: '$sent' },
              people: { $sum: { $cond: [{ $gt: ['$sent', 0] }, 1, 0] } },
              atLimit: { $sum: { $cond: [{ $gt: [{ $ifNull: ['$refused', 0] }, 0] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      this.db.tenants
        .find(
          { _id: { $in: settings.workspaces.map((x) => x.tenantId) } },
          { projection: { name: 1 } },
        )
        .toArray(),
    ]);
    const r = rows[0];
    return {
      settings,
      week: {
        requests: r?.requests ?? 0,
        people: r?.people ?? 0,
        atLimit: r?.atLimit ?? 0,
        resetsAt: w.resetsAt.toISOString(),
      },
      workspaceNames: Object.fromEntries(names.map((t) => [t._id, t.name])),
    };
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<NetworkConsole> {
    await this.admins.assert(ctx, 'network.manage');
    const settings = parse(NetworkSettingsSchema, body);
    if (safeTimeZone(settings.weekly.timeZone) !== settings.weekly.timeZone)
      throw new AppError('VALIDATION_FAILED', 'That time zone does not exist');
    settings.audiences = offeredAudiences(settings.audiences);
    const before = await this.current();
    await this.store.updateOne(
      { _id: 'network' },
      { $set: { settings, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.network_changed',
      metadata: { before, after: settings },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'network' });
    // Every open app picks it up without a reload.
    this.realtime.toTenant(await this.network.id(), 'network:changed', { scope: 'config' });
    return this.view(ctx);
  }

  async alerts(ctx: TenantContext): Promise<NetworkAlert[]> {
    await this.admins.assert(ctx, 'network.manage');
    const net = await this.network.scoped();
    const rows = await net.network_alerts
      .find(
        { lastAt: { $gt: new Date(Date.now() - 30 * DAY_MS) } },
        { sort: { lastAt: -1 }, limit: 200 },
      )
      .toArray();
    const people = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.userId) } })
      .toArray();
    const by = new Map(people.map((p) => [p.userId, p]));
    const now = new Date();
    return rows.flatMap((r) => {
      const p = by.get(r.userId);
      if (!p) return [];
      return [
        {
          id: r._id,
          person: {
            userId: p.userId,
            handle: p.handle,
            displayName: p.displayName,
            avatarColor: p.avatarColor,
          },
          kind: r.kind,
          count: r.count,
          firstAt: r.firstAt.toISOString(),
          lastAt: r.lastAt.toISOString(),
          pausedUntil:
            p.requestsPausedUntil && p.requestsPausedUntil > now
              ? p.requestsPausedUntil.toISOString()
              : null,
        },
      ];
    });
  }

  /** Stops (or allows again) somebody's connection requests for some days. */
  async pause(ctx: TenantContext, userId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'network.manage');
    const { days } = parse(PauseRequestsSchema, body);
    const p = await this.profile(userId);
    const until = days ? new Date(Date.now() + days * DAY_MS) : null;
    await (
      await this.network.scoped()
    ).network_profiles.updateOne({ userId }, { $set: { requestsPausedUntil: until } });
    await this.audit.record({
      ctx,
      action: 'platform.network_paused',
      metadata: { handle: p.handle, days },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'network' });
    return this.alerts(ctx);
  }
}
