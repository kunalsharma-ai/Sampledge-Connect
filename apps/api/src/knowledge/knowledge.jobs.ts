import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { REDIS } from '../redis/redis.module.js';
import { KnowledgeService } from './knowledge.service.js';

/**
 * Erases Knowledge Hub items that stayed in Recently deleted longer than the workspace allows
 * (30 days by default). Hourly, one replica at a time, a batch per run: light on the server.
 */
@Injectable()
export class KnowledgeJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('KnowledgeHub');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly kh: KnowledgeService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const ok = await this.redis.set('kh:jobs:lock', '1', 'EX', 50 * 60, 'NX').catch(() => null);
    if (!ok) return;
    try {
      const n = await this.kh.purgeExpired();
      if (n) this.log.log(`Erased ${n} Knowledge Hub items past Recently deleted`);
    } catch (e) {
      this.log.warn(`knowledge jobs: ${(e as Error).message}`);
    } finally {
      await this.redis.del('kh:jobs:lock').catch(() => undefined);
    }
  }
}
