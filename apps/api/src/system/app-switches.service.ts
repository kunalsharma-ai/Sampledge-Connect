import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import {
  CLOSING_SWITCHES,
  CONSOLE_TENANT_SLUG,
  MAINTENANCE,
  NETWORK_TENANT_SLUG,
  type ClosingSwitch,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import type { TenantDoc } from '../database/documents.js';
import { pauseJobsWhile } from '../health/jobs.js';

/** Each server looks this often, so a change reaches all of them within seconds. */
const LOOK_MS = 2_000;
const RETRY_MS = 60_000;

/** One switch that is off. What is on has no entry, so nothing is off until somebody does it. */
export interface SwitchedOff {
  key: string;
  /** For the people it stops, as typed; '' = the standard text. */
  message: string;
  reason: string;
  by: string;
  at: Date;
}
export interface SwitchesDoc {
  _id: 'switches';
  off: SwitchedOff[];
  updatedAt: Date;
}

const STANDARD: Record<string, string> = {
  application: 'SampConnect is closed right now. Please try again later.',
  'client-access': 'SampConnect is closed for organizations right now. Please try again later.',
  'super-admin-access': 'SampConnect is closed for Super Admins right now. Please try again later.',
  'admin-access': 'SampConnect is closed for Admins right now. Please try again later.',
  login: 'Signing in to SampConnect is switched off right now. Please try again later.',
  registration: 'New accounts can’t be created on SampConnect right now. Please try again later.',
};

/** What decides which of the switches stop a person. */
export interface SwitchPerson {
  tenantId: string;
  role: string;
  adminAccess?: { level: 'full' | 'custom' } | null;
}

/**
 * The Master Console's switches for the whole of SampConnect (docs/master-console.md → Switches).
 * They stand above plans, organizations and people and are never written into them. Kept in the
 * database, so a restart changes nothing; the last known state stands while the database is away.
 * SampConnect's own Console Admins are never stopped by any of them.
 */
@Injectable()
export class AppSwitches implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('AppSwitches');
  private readonly docs: Collection<SwitchesDoc>;
  private off = new Map<string, SwitchedOff>();
  private seen = '[]';
  private timer: NodeJS.Timeout | null = null;
  private reading: Promise<void> | null = null;
  private readonly listeners: (() => void)[] = [];
  private stopPausing: (() => void) | null = null;
  private readonly spaces = new Map<string, string>();

  constructor(@Inject(MONGO_DB) private readonly db: Db) {
    this.docs = db.collection<SwitchesDoc>('master_settings');
  }

  async onModuleInit() {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), LOOK_MS);
    this.timer.unref();
    // Nothing is sent or called while SampConnect is closed; what is due waits, as in a restart.
    this.stopPausing = pauseJobsWhile(() => this.isOff('application'));
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.stopPausing?.();
  }

  // ─── state ────────────────────────────────────────────────────────────────

  /** As the database has it now. */
  async stored(): Promise<SwitchedOff[]> {
    return (await this.docs.findOne({ _id: 'switches' }))?.off ?? [];
  }

  refresh(): Promise<void> {
    this.reading ??= this.stored()
      .then((list) => {
        const now = JSON.stringify(list);
        if (now === this.seen) return;
        this.seen = now;
        this.off = new Map(list.map((s) => [s.key, s]));
        for (const fn of this.listeners) fn();
      })
      .catch((e) => this.log.warn(`Switches not read: ${(e as Error).message}`))
      .finally(() => {
        this.reading = null;
      });
    return this.reading;
  }

  /** Called on every server after something changed. */
  onChange(fn: () => void) {
    this.listeners.push(fn);
  }

  /** The caller makes sure only one change is made at a time. */
  async set(key: string, off: Omit<SwitchedOff, 'key'> | null): Promise<void> {
    const rest = (await this.stored()).filter((s) => s.key !== key);
    await this.docs.updateOne(
      { _id: 'switches' },
      { $set: { off: off ? [...rest, { key, ...off }] : rest, updatedAt: new Date() } },
      { upsert: true },
    );
    // A look that began before the change doesn't count.
    await this.reading;
    await this.refresh();
  }

  isOff(key: string): boolean {
    return this.off.has(key);
  }

  message(key: string): string {
    return this.off.get(key)?.message || STANDARD[key] || 'This is switched off right now.';
  }

  // ─── refusing ─────────────────────────────────────────────────────────────

  /** Whoever keeps an app open finds everything as it was once it is on again. */
  refusal(key: ClosingSwitch): AppError {
    return new AppError(
      'UNAVAILABLE',
      this.message(key),
      { reason: MAINTENANCE, endsAt: null, closed: key },
      RETRY_MS,
    );
  }

  private async space(slug: string): Promise<string | null> {
    const known = this.spaces.get(slug);
    if (known) return known;
    const t = await this.db
      .collection<TenantDoc>('tenants')
      .findOne({ slug }, { projection: { _id: 1 } });
    if (t) this.spaces.set(slug, t._id);
    return t?._id ?? null;
  }
  async isConsole(tenantId: string): Promise<boolean> {
    return tenantId === (await this.space(CONSOLE_TENANT_SLUG));
  }

  /** For everything of one organization, whoever asks. */
  async assertSpace(tenantId: string): Promise<void> {
    if (!this.isOff('application') && !this.isOff('client-access')) return;
    if (await this.isConsole(tenantId)) return;
    if (this.isOff('application')) throw this.refusal('application');
    // Personal accounts belong to no client company.
    if (tenantId !== (await this.space(NETWORK_TENANT_SLUG))) throw this.refusal('client-access');
  }

  /** May this person work in SampConnect at all? Asked with every request and live connection. */
  async assertPerson(p: SwitchPerson): Promise<void> {
    if (!CLOSING_SWITCHES.some((k) => this.isOff(k))) return;
    await this.assertSpace(p.tenantId);
    const level =
      p.role === 'owner' || p.adminAccess?.level === 'full'
        ? 'super-admin-access'
        : p.role === 'admin' || p.adminAccess
          ? 'admin-access'
          : null;
    if (!level || !this.isOff(level)) return;
    if (await this.isConsole(p.tenantId)) return;
    throw this.refusal(level);
  }

  levelsOff(): boolean {
    return this.isOff('super-admin-access') || this.isOff('admin-access');
  }

  /** A new sign-in, whichever way it came. Sessions that exist go on. */
  async assertSignIn(tenantId: string): Promise<void> {
    await this.assertSpace(tenantId);
    if (this.isOff('login') && !(await this.isConsole(tenantId))) throw this.notNow('login');
  }

  /** Somebody makes an account or a workspace by themselves, and is signed in with it. */
  assertRegistration(): void {
    if (this.isOff('application')) throw this.refusal('application');
    for (const key of ['registration', 'login']) if (this.isOff(key)) throw this.notNow(key);
  }

  private notNow(key: string) {
    return new AppError('UNAVAILABLE', this.message(key), { reason: 'switched_off', switch: key });
  }

  /** An app or service SampConnect works with, closed for every organization. */
  integrationOff(id: string): boolean {
    return this.isOff('application') || this.isOff(`integration.${id}`);
  }
  assertIntegration(id: string): void {
    if (this.isOff(`integration.${id}`)) throw this.notNow(`integration.${id}`);
  }
}
