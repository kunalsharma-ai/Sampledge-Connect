import { Body, Controller, HttpCode, Logger, Post, UseGuards } from '@nestjs/common';
import { ClientErrorReportSchema } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { Metrics } from './metrics.js';

const LOG_EVERY_MS = 1000;

/**
 * Errors the apps hit on screen (docs/monitoring.md → Errors in the apps): counted for the
 * metrics endpoint and logged as one short line, at most one a second. Signed-in people only,
 * so it can't be used to fill the logs from outside.
 */
@Controller('v1/client-errors')
@UseGuards(AuthGuard)
export class ClientErrorsController {
  private readonly log = new Logger('ClientErrors');
  private lastLogAt = 0;

  constructor(private readonly metrics: Metrics) {}

  @Post()
  @HttpCode(204)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const r = parse(ClientErrorReportSchema, body);
    this.metrics.clientError(r.app, r.kind);
    const now = Date.now();
    if (now - this.lastLogAt < LOG_EVERY_MS) return;
    this.lastLogAt = now;
    this.log.warn(
      `${r.app} ${r.kind} error in ${r.where || '?'} (tenant ${ctx.tenantId}${r.version ? `, ${r.version}` : ''}): ${r.message}`,
    );
  }
}
