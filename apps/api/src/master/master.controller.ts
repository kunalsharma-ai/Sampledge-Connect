import { Controller, Get, Header, Inject, Param, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { notFound, parse } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { LISTS, manifest } from './manifest.js';
import { MasterGuard, type MasterRequest } from './master.guard.js';
import { MasterService } from './master.service.js';

const ListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  after: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

/**
 * The connection to the Master Samp Console (docs/master-console.md). Off unless
 * MASTER_CONSOLE_KEYS is set, and read-only: no route here changes anything.
 */
@Controller('v1/master/v1')
@UseGuards(MasterGuard)
export class MasterController {
  constructor(
    private readonly master: MasterService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  @Get('manifest')
  @Header('Cache-Control', 'no-store')
  manifest() {
    return manifest(this.cfg.NODE_ENV);
  }

  @Get('health')
  @Header('Cache-Control', 'no-store')
  health() {
    return this.master.health();
  }

  @Get('stats')
  @Header('Cache-Control', 'no-store')
  stats() {
    return this.master.stats();
  }

  @Get(':list')
  @Header('Cache-Control', 'no-store')
  list(@Param('list') name: string, @Query() query: unknown, @Req() req: MasterRequest) {
    const list = LISTS.find((l) => l.resource === name);
    if (!list) throw notFound('List');
    return this.master.list(list.resource, req.master!, parse(ListQuery, query));
  }
}
