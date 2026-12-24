import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { runJob } from '../health/jobs.js';
import { PlanExpiryService } from './plan-expiry.service.js';

/** Often enough that a reminder or a lock is announced within minutes of its time. */
const EVERY_MS = 5 * 60_000;

/**
 * Records plan expiry stages and sends their notices (docs/plan-expiry.md). Access itself never waits for this:
 * every request works it out from the dates. Each stage is recorded once (a unique key per organization), so
 * several servers running it never notify twice.
 */
@Injectable()
export class PlanExpiryWorker implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly expiry: PlanExpiryService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () => void runJob('plan-expiry.sweep', () => this.expiry.sweep()),
      EVERY_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
