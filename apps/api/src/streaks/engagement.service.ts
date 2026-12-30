import { Injectable } from '@nestjs/common';
import {
  CompanyEngagementSchema,
  DEFAULT_COMPANY_ENGAGEMENT,
  DEFAULT_ENGAGEMENT_CONFIG,
  fillEngagementConfig,
  fillText,
  protectedDays,
  tenantCan,
  uuidv7,
  type CompanyEngagement,
  type CompanyEngagementView,
  type EngagementConfig,
  type EngagementText,
  type ProtectedWindow,
  DEFAULT_MAINTENANCE,
  achievementList,
  maintenancePhase,
  lockCompanyEngagement,
} from '@sampledge/contracts';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { PlatformSettingDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;
/** The sweep beats every 5 minutes; a longer silence than this was an outage. */
const OUTAGE_MS = 20 * 60_000;
type Version = NonNullable<PlatformSettingDoc['engagement']>[number];

/**
 * The streak and reward rules (Console → Streaks & rewards) and protected time
 * (docs/streaks.md → Fair by design). One small document, cached for 10 seconds, so counting
 * an activity never waits for it.
 */
@Injectable()
export class EngagementService {
  private cache: { at: number; config: EngagementConfig; windows: ProtectedWindow[] } | null = null;
  private loading: Promise<EngagementConfig> | null = null;
  private readonly excused = new Map<string, string[]>();
  private readonly companies = new Map<string, { at: number; v: CompanyEngagement }>();

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  async doc(): Promise<PlatformSettingDoc | null> {
    return this.db.platformSettings.findOne({ _id: 'engagement' });
  }

  /** The rules in force. */
  async config(): Promise<EngagementConfig> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.config;
    this.loading ??= (async () => {
      const s = await this.doc();
      const last = s?.engagement?.at(-1);
      const windows = s?.protectedWindows ?? [];
      this.excused.clear();
      const config = last ? fillEngagementConfig(last.config) : DEFAULT_ENGAGEMENT_CONFIG;
      this.cache = { at: Date.now(), config, windows };
      return config;
    })().finally(() => (this.loading = null));
    return this.loading;
  }

  /** The rules as last read (call `config()` first in the same request). */
  current(): EngagementConfig {
    return this.cache?.config ?? DEFAULT_ENGAGEMENT_CONFIG;
  }

  /** Game achievements as they are set now; `all` also those that are switched off. */
  achievements(all = false) {
    const c = this.current();
    return achievementList(c.achievements, c.players, all);
  }
  achievement(id: string) {
    return this.achievements(true).find((a) => a.id === id) ?? null;
  }

  forget() {
    this.cache = null;
    this.excused.clear();
  }

  /** Days in this time zone that never count as missed. */
  excusedDays(tz: string): string[] {
    const hit = this.excused.get(tz);
    if (hit) return hit;
    const days = protectedDays(this.cache?.windows ?? [], tz, this.current().protection);
    if (this.excused.size > 600) this.excused.clear();
    this.excused.set(tz, days);
    return days;
  }

  /** A notification's words, or null when the Console switched that one off. */
  say(id: EngagementText, vars: Record<string, string | number>) {
    const t = this.current().texts[id];
    if (!t.enabled) return null;
    return { title: fillText(t.title, vars), body: fillText(t.body, vars) };
  }

  /** Save a new version of the rules. Switching everything off protects the time it is off. */
  async save(config: EngagementConfig, by: string, note: string | null): Promise<Version> {
    const now = new Date();
    const s = await this.doc();
    const wasOn = (s?.engagement?.at(-1) ? fillEngagementConfig(s.engagement.at(-1)!.config) : null)
      ?.enabled;
    const v: Version = { id: uuidv7(), config, createdAt: now, createdBy: by, note };
    const windows = [...(s?.protectedWindows ?? [])];
    if (config.enabled && s?.offSince)
      windows.push({
        id: uuidv7(),
        from: s.offSince.toISOString(),
        to: now.toISOString(),
        reason: 'Streaks were switched off for everyone',
        auto: false,
      });
    await this.db.platformSettings.updateOne(
      { _id: 'engagement' },
      {
        $push: { engagement: { $each: [v], $slice: -20 } },
        $set: {
          protectedWindows: windows.slice(-60),
          offSince: config.enabled ? null : (s?.offSince ?? (wasOn === false ? null : now)),
          updatedAt: now,
          updatedBy: by,
        },
      } as never,
      { upsert: true },
    );
    this.forget();
    return v;
  }

  async setWindows(change: (w: ProtectedWindow[]) => ProtectedWindow[], by: string) {
    const s = await this.doc();
    await this.db.platformSettings.updateOne(
      { _id: 'engagement' },
      {
        $set: {
          protectedWindows: change(s?.protectedWindows ?? []).slice(-60),
          updatedAt: new Date(),
          updatedBy: by,
        },
      },
      { upsert: true },
    );
    this.forget();
  }

  /** Maintenance mode is on: no streak may be judged, and no beat is written. */
  async closed(now = new Date()): Promise<boolean> {
    const m = (await this.db.platformSettings.findOne({ _id: 'maintenance' }))?.maintenance;
    return !!m?.on && maintenancePhase({ ...DEFAULT_MAINTENANCE, ...m }, now.getTime()) === 'on';
  }

  /**
   * "Still running", from the streak sweep and at start-up. A long silence means SampConnect
   * was down: that time is protected before any streak is settled. During maintenance mode
   * (docs/maintenance.md) nobody can do anything, so it is kept silent too (see `closed`).
   */
  async beat(now = new Date()): Promise<ProtectedWindow | null> {
    if (await this.closed(now)) return null;
    const before = await this.db.platformSettings.findOneAndUpdate(
      { _id: 'engagement', $or: [{ beatAt: { $lt: now } }, { beatAt: null }] },
      { $set: { beatAt: now }, $setOnInsert: { updatedAt: now, updatedBy: null } },
      { returnDocument: 'before' },
    );
    if (!before) {
      // The first run ever (or another replica was a moment ahead).
      await this.db.platformSettings
        .updateOne(
          { _id: 'engagement' },
          { $setOnInsert: { beatAt: now, updatedAt: now, updatedBy: null } },
          { upsert: true },
        )
        .catch(() => undefined);
      return null;
    }
    if (!before.beatAt || now.getTime() - before.beatAt.getTime() < OUTAGE_MS) return null;
    const w: ProtectedWindow = {
      id: uuidv7(),
      from: before.beatAt.toISOString(),
      to: now.toISOString(),
      reason: 'SampConnect wasn’t available',
      auto: true,
    };
    await this.db.platformSettings.updateOne({ _id: 'engagement' }, {
      $push: { protectedWindows: { $each: [w], $slice: -60 } },
    } as never);
    this.forget();
    return w;
  }

  // ─── a company's own settings ──────────────────────────────────────────────

  async companyOf(tenantId: string): Promise<CompanyEngagement> {
    const hit = this.companies.get(tenantId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.v;
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { engagement: 1 } });
    const saved = { ...DEFAULT_COMPANY_ENGAGEMENT, ...s?.engagement };
    const may = (await this.config()).company;
    const v: CompanyEngagement = {
      off: may.activities ? saved.off : [],
      board: may.board ? saved.board : true,
      challenges: may.challenges ? lockCompanyEngagement(saved).challenges : [],
      outside: saved.outside,
    };
    if (this.companies.size > 2000) this.companies.clear();
    this.companies.set(tenantId, { at: Date.now(), v });
    return v;
  }

  private assertOwner(ctx: TenantContext) {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can change streaks for the company');
  }

  async companyView(ctx: TenantContext): Promise<CompanyEngagementView> {
    this.assertOwner(ctx);
    this.companies.delete(ctx.tenantId);
    return {
      settings: await this.companyOf(ctx.tenantId),
      may: (await this.config()).company,
    };
  }

  /** The owner's choices, only for what the Console allows. */
  async setCompany(ctx: TenantContext, body: unknown): Promise<CompanyEngagementView> {
    this.assertOwner(ctx);
    const next = lockCompanyEngagement(parse(CompanyEngagementSchema, body));
    const may = (await this.config()).company;
    if (new Set(next.challenges.map((c) => c.id)).size !== next.challenges.length)
      throw new AppError('VALIDATION_FAILED', 'Two challenges have the same id');
    const cur = await this.companyOf(ctx.tenantId);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (
      (!may.activities && !same(next.off, cur.off)) ||
      (!may.challenges && !same(next.challenges, cur.challenges)) ||
      (!may.board && next.board !== cur.board)
    )
      throw forbidden('SampConnect doesn’t let this workspace change that');
    await this.db
      .for(ctx.tenantId)
      .tenant_settings.updateOne(
        {},
        { $set: { engagement: next, updatedAt: new Date() } } as never,
        { upsert: true },
      );
    this.companies.delete(ctx.tenantId);
    this.realtime.toTenant(ctx.tenantId, 'streaks:changed', { scope: 'me' });
    return this.companyView(ctx);
  }
}
