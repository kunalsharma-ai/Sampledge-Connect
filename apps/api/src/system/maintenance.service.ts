import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  API_PREFIX,
  DEFAULT_MAINTENANCE,
  ERROR_CODES,
  MAINTENANCE,
  maintenancePhase,
  type MaintenanceNotice,
  type MaintenanceSettings,
} from '@sampledge/contracts';
import { TokenService } from '../auth/token.service.js';
import { AppError, toApiError } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';

/** Other API servers notice a change within this time. */
const FRESH_MS = 2000;
const MINUTE = 60_000;

/**
 * What keeps working for everyone during maintenance (docs/maintenance.md): health checks,
 * signing in and staying signed in, what the apps need to open, and calls from other systems
 * that would lose something (payments, call recordings, incoming customer messages).
 */
const OPEN: { path: RegExp; methods?: string[] }[] = [
  { path: /^\/health\b/ },
  { path: /^\/v1\/(auth|system|console|platform|client-errors)(\/|$)/ },
  { path: /^\/v1\/oidc\b|^\/oidc\b/ },
  // Read-only, and signed by the Master Console (docs/master-console.md).
  { path: /^\/v1\/master\/v1\//, methods: ['GET'] },
  { path: /^\/v1\/(branding|public\/embed-origins)(\/|$)/, methods: ['GET'] },
  { path: /^\/v1\/me(\/(appearance|language|entitlements))?$/, methods: ['GET'] },
  { path: /^\/v1\/devices(\/|$)/ },
  { path: /^\/v1\/(billing\/stripe\/webhook|calls\/livekit\/webhook)$/ },
  { path: /^\/v1\/connectors\/webhooks\// },
  // Links, unsubscribing and incoming messages of broadcasts already sent.
  { path: /^\/v1\/m\// },
];

export function openDuringMaintenance(method: string, url: string): boolean {
  let path = url.split('?')[0]!;
  if (path.startsWith(`${API_PREFIX}/`)) path = path.slice(API_PREFIX.length);
  return OPEN.some((o) => o.path.test(path) && (!o.methods || o.methods.includes(method)));
}

/**
 * Maintenance mode: refuses work on every API server while it is on. Console admins and the
 * workspaces chosen for testing keep working. Nothing here decides what someone may do: a
 * request that passes still meets every normal check.
 */
@Injectable()
export class MaintenanceService implements OnModuleInit {
  private readonly log = new Logger('Maintenance');
  private state: MaintenanceSettings = DEFAULT_MAINTENANCE;
  private readAt = 0;
  private reading: Promise<void> | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly tokens: TokenService,
    private readonly admins: PlatformAdmins,
  ) {}

  async onModuleInit() {
    await this.refresh();
  }

  async settings(): Promise<MaintenanceSettings> {
    const doc = await this.db.platformSettings.findOne({ _id: 'maintenance' });
    return { ...DEFAULT_MAINTENANCE, ...doc?.maintenance };
  }

  /** Reads it again; the last known state stands while the database is away. */
  refresh(): Promise<void> {
    this.reading ??= this.settings()
      .then((s) => {
        this.state = s;
      })
      .catch((e) => this.log.warn(`Maintenance settings not read: ${(e as Error).message}`))
      .finally(() => {
        this.readAt = Date.now();
        this.reading = null;
      });
    return this.reading;
  }

  /** Just saved here: a read that began before the change doesn't count. */
  async changed(): Promise<void> {
    await this.reading;
    await this.refresh();
  }

  /** What everyone may know; null when nothing is on or planned. */
  async notice(): Promise<MaintenanceNotice | null> {
    if (Date.now() - this.readAt > FRESH_MS) await this.refresh();
    return this.known();
  }

  private known(): MaintenanceNotice | null {
    const { on, startsAt, endsAt, autoEnd, message } = this.state;
    const n = { startsAt, endsAt, autoEnd, message };
    return on && maintenancePhase(n) !== 'off' ? n : null;
  }

  private isOn(): boolean {
    // Every request comes by here: never wait for the database, look again behind it.
    if (Date.now() - this.readAt > FRESH_MS) void this.refresh();
    return maintenancePhase(this.known()) === 'on';
  }

  async exempt(tenantId: string): Promise<boolean> {
    return (
      this.state.allowTenants.includes(tenantId) || tenantId === (await this.admins.consoleId())
    );
  }

  /** For the live connection, which passes no request middleware. */
  async assertOpen(tenantId: string): Promise<void> {
    if (this.isOn() && !(await this.exempt(tenantId))) throw this.refusal();
  }

  private refusal() {
    const m = this.state;
    // Apps from before maintenance mode give up after a number of tries: far apart, so that
    // what people wrote outlasts it. Newer apps wait without counting (MAINTENANCE).
    const left = m.endsAt ? Date.parse(m.endsAt) - Date.now() : Infinity;
    return new AppError(
      'UNAVAILABLE',
      m.message || 'SampConnect is being updated. Please try again a little later.',
      { reason: MAINTENANCE, endsAt: m.endsAt },
      Math.min(Math.max(left, MINUTE), 10 * MINUTE),
    );
  }

  /** Before the health figures are counted, so planned work never looks like a failure. */
  readonly middleware = (req: Request, res: Response, next: NextFunction) => {
    if (!this.isOn() || req.method === 'OPTIONS' || openDuringMaintenance(req.method, req.url))
      return next();
    void this.fromExempt(req).then((ok) => {
      if (ok) return next();
      const error = toApiError(this.refusal());
      res.setHeader('Retry-After', Math.ceil(error.retryAfterMs! / 1000));
      res.status(ERROR_CODES.UNAVAILABLE.status).json({ error });
    });
  };

  /** Only which workspace the signed token is for; the session itself is checked afterwards. */
  private async fromExempt(req: Request): Promise<boolean> {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return false;
    try {
      return await this.exempt((await this.tokens.verifyAccess(h.slice(7))).tid);
    } catch {
      return false;
    }
  }
}
