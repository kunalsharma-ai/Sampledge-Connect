import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { ContactsService } from './contacts.service.js';

/** Contacts (docs/contacts.md), in workspaces and in SampConnect Network. */
@Controller('v1/contacts')
@UseGuards(AuthGuard)
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.contacts.list(ctx);
  }

  @Get('search')
  search(@Ctx() ctx: TenantContext, @Query() query: unknown) {
    return this.contacts.search(ctx, query);
  }

  @Post('match')
  match(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.contacts.match(ctx, body);
  }

  @Get('removed')
  removed(@Ctx() ctx: TenantContext) {
    return this.contacts.removed(ctx);
  }

  @Post('remove')
  remove(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.contacts.remove(ctx, body);
  }

  @Post('restore')
  restore(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.contacts.restore(ctx, body);
  }

  @Put('favourites/:userId')
  favourite(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.contacts.setFavourite(ctx, userId, body);
  }
}
