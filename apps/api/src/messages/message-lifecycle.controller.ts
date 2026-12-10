import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { MessageLifecycleService } from './message-lifecycle.service.js';

/** Recently Deleted (docs/messaging.md). Only ever the caller's own deletes. */
@Controller('v1/recently-deleted')
@UseGuards(AuthGuard)
export class RecentlyDeletedController {
  constructor(private readonly lifecycle: MessageLifecycleService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.lifecycle.list(ctx);
  }

  /** Restore, and the Undo button after a delete. */
  @Post('restore')
  @HttpCode(200)
  restore(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.lifecycle.restore(ctx, body);
  }

  @Post('purge')
  @HttpCode(200)
  purge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.lifecycle.purge(ctx, body);
  }
}
