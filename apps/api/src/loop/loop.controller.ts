import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LoopService } from './loop.service.js';

/**
 * Loop components (docs/loop-components.md). A component is created by sending a message with
 * `loop` (POST /v1/conversations/:id/messages, so it queues offline like any message); these
 * routes change it, show its history and the caller's own vote or answers.
 */
@Controller('v1/messages/:id/loop')
@UseGuards(AuthGuard)
export class LoopController {
  constructor(private readonly loop: LoopService) {}

  /** Apply a batch of changes (all or nothing, idempotent on opId). Returns the message. */
  @Post()
  @HttpCode(200)
  apply(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.loop.apply(ctx, id, body);
  }

  @Get('history')
  history(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    const b = Number(before);
    return this.loop.history(ctx, id, Number.isInteger(b) && b > 0 ? b : undefined);
  }

  @Get('mine')
  mine(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loop.mine(ctx, id);
  }

  @Get('responses')
  responses(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loop.responses(ctx, id);
  }
}
