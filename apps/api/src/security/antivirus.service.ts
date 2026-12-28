import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import type { AntivirusState } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { clamAsk, clamScan, type ClamResult } from './clamd.js';
import { SecuritySettings } from './security-settings.service.js';
import { securityStore } from './store.js';

const EVERY_MS = 60_000;

/**
 * The virus scanner's state (docs/security.md → ClamAV). Until it has answered once, files get
 * the built-in checks and the Console says so in red. From its first answer on it is required:
 * when it is down, files wait. Only a Console Admin can take that back.
 */
@Injectable()
export class Antivirus implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Antivirus');
  private timer: NodeJS.Timeout | null = null;
  private last: { online: boolean; version: string | null; at: Date } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly settings: SecuritySettings,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get col() {
    return securityStore(this.db).state;
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const look = () => void runJob('security.antivirus', () => this.check());
    look();
    this.timer = setInterval(look, EVERY_MS);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async required(): Promise<boolean> {
    return !!(await this.col.findOne({ _id: 'antivirus' }))?.required;
  }

  /** Asks the scanner for its version, and makes it required when it answers. */
  async check(): Promise<AntivirusState> {
    const { host, port } = (await this.settings.platform()).antivirus;
    const version = host ? await clamAsk(host, port, 'VERSION') : null;
    const online = !!version && /^ClamAV/.test(version);
    if (this.last && this.last.online !== online)
      this.log[online ? 'log' : 'error'](
        online ? 'ClamAV answers again' : 'ClamAV does not answer',
      );
    this.last = { online, version: online ? version : null, at: new Date() };
    if (online)
      await this.col.updateOne(
        { _id: 'antivirus' },
        { $setOnInsert: { required: true, since: new Date() } },
        { upsert: true },
      );
    return this.state();
  }

  async state(): Promise<AntivirusState> {
    const { host, port } = (await this.settings.platform()).antivirus;
    const required = await this.required();
    const v = this.last;
    // "ClamAV 1.5.5/28210/Sun Dec 13 06:26:32 2026"
    const [version, , date] = v?.version?.split('/') ?? [];
    const signaturesAt =
      date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : null;
    return {
      required,
      online: !!v?.online,
      host,
      port,
      version: version ?? null,
      signaturesAt,
      checkedAt: v?.at.toISOString() ?? null,
      message: v?.online
        ? 'Every file is scanned for viruses.'
        : required
          ? 'ClamAV does not answer. Files wait and are not delivered until it is back.'
          : 'ClamAV is not running yet. Files get the built-in checks only, without a virus scan.',
    };
  }

  /** Switched off on purpose by a Console Admin (or on again). */
  async require(on: boolean): Promise<void> {
    await this.col.updateOne(
      { _id: 'antivirus' },
      { $set: { required: on, since: new Date() } },
      { upsert: true },
    );
  }

  /** The scanner and its signature version, for "was this scanned with what we have now?". */
  engine(): string | null {
    return this.last?.version ?? null;
  }

  async scan(body: Readable, seconds: number): Promise<ClamResult> {
    const { host, port } = (await this.settings.platform()).antivirus;
    return clamScan(host, port, body, seconds * 1000);
  }
}
