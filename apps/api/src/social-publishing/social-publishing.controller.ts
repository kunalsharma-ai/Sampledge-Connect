import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { SocialCalendarQuerySchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SocialLibraryService } from './social-library.service.js';
import { SocialPublishingService } from './social-publishing.service.js';

type Q = Record<string, string | undefined>;

/**
 * Social publishing (docs/social-publishing.md): connect your own social accounts and publish
 * one post to many of them. Works in both accounts (work and personal).
 */
@Controller('v1/social-publishing')
@UseGuards(AuthGuard)
export class SocialPublishingController {
  constructor(
    private readonly social: SocialPublishingService,
    private readonly library_: SocialLibraryService,
  ) {}

  @Get()
  overview(@Ctx() ctx: TenantContext) {
    return this.social.overview(ctx);
  }

  // ---- Accounts
  @Post('connect')
  @HttpCode(200)
  connect(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.startConnect(ctx, body);
  }

  @Post('connect-direct')
  @HttpCode(200)
  connectDirect(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.connectDirect(ctx, body);
  }

  @Patch('accounts/:id')
  updateAccount(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.updateAccount(ctx, id, body);
  }

  @Delete('accounts/:id')
  disconnect(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.disconnect(ctx, id);
  }

  @Get('accounts/:id/options')
  options(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.accountOptions(ctx, id);
  }

  // ---- Media (then PUT /v1/uploads/:id/content and POST /v1/uploads/:id/complete)
  @Post('uploads')
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.createUpload(ctx, body);
  }

  @Post('accounts/:id/sync')
  @HttpCode(200)
  sync(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.syncAccount(ctx, id);
  }

  @Get('calendar')
  async calendar(@Ctx() ctx: TenantContext, @Query() q: Q) {
    const { from, to } = parse(SocialCalendarQuerySchema, q);
    return { items: await this.social.calendar(ctx, new Date(from), new Date(to)) };
  }

  // ---- Library
  @Get('library')
  library(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.library_.list(ctx, q);
  }
  @Post('library')
  keep(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.library_.create(ctx, body);
  }
  @Patch('library/:id')
  change(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.library_.update(ctx, id, body);
  }
  @Delete('library/:id')
  drop(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.library_.remove(ctx, id);
  }

  // ---- Somebody looks at it first
  @Get('reviewers')
  reviewers(@Ctx() ctx: TenantContext, @Query('q') q?: string) {
    return this.library_.reviewers(ctx, String(q ?? ''));
  }

  @Get('reviews')
  reviews(@Ctx() ctx: TenantContext) {
    return this.social.toReview(ctx);
  }

  @Post('posts/:id/review')
  @HttpCode(200)
  async review(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    await this.social.review(ctx, id, body);
    return { ok: true as const };
  }

  // ---- Posts
  @Post('check')
  @HttpCode(200)
  check(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.check(ctx, body);
  }

  @Post('posts')
  compose(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.compose(ctx, body);
  }

  @Get('posts')
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.social.list(ctx, q);
  }

  @Get('posts/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.get(ctx, id);
  }

  @Put('posts/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.update(ctx, id, body);
  }

  @Delete('posts/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.remove(ctx, id);
  }

  @Post('posts/:id/schedule')
  @HttpCode(200)
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.move(ctx, id, body);
  }

  @Post('posts/:id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.cancel(ctx, id);
  }

  @Post('posts/:id/retry')
  @HttpCode(200)
  retry(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: { deliveryId?: string }) {
    return this.social.retry(ctx, id, body?.deliveryId);
  }

  @Post('posts/:id/deliveries/:deliveryId/posted')
  @HttpCode(200)
  posted(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
    @Body() body: unknown,
  ) {
    return this.social.markPosted(ctx, id, deliveryId, body);
  }

  @Post('posts/:id/metrics')
  @HttpCode(200)
  metrics(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.refreshMetrics(ctx, id);
  }

  @Get('analytics')
  analytics(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.social.analytics(ctx, q);
  }
}

/** Where the platforms send people back after signing in (no SampConnect token on this hop). */
@Controller('v1/social-publishing/oauth')
export class SocialPublishingCallbackController {
  constructor(private readonly social: SocialPublishingService) {}

  @Get('callback')
  async callback(@Query() q: Record<string, string>, @Res() res: Response) {
    res.redirect(302, await this.social.callback(q));
  }
}
