import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { MessageLifecycleService } from './message-lifecycle.service.js';
import { TemporaryMessagesService } from './temporary-messages.service.js';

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

/** Temporary messages (docs/temporary-messages.md): opening, closing and keeping one. */
@Controller('v1/messages')
@UseGuards(AuthGuard)
export class TemporaryMessagesController {
  constructor(private readonly temporary: TemporaryMessagesService) {}

  /** Counts a view (recipients) and answers the content with session-bound file links. */
  @Post(':id/view')
  @HttpCode(200)
  view(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.temporary.view(ctx, id);
  }

  /** The viewer was closed: its file links stop working. */
  @Post(':id/view/close')
  @HttpCode(200)
  close(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.temporary.close(ctx, id);
  }

  /** Keep it in the chat (when the sender allowed saving). */
  @Post(':id/keep')
  @HttpCode(200)
  keep(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.temporary.keep(ctx, id);
  }
}
