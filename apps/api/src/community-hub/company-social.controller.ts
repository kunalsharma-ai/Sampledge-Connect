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
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SocialLibraryService } from '../social-publishing/social-library.service.js';
import { SocialPublishingService } from '../social-publishing/social-publishing.service.js';
import { CompanySocialService } from './company-social.service.js';

type Q = Record<string, string | undefined>;

/**
 * The company's accounts and posts (docs/company-social.md): the same routes as Publishing, for
 * the workspace's own accounts. Each one first asks what this person may do with them.
 */
@Controller('v1/hub/social')
@UseGuards(AuthGuard)
export class CompanySocialController {
  constructor(
    private readonly company: CompanySocialService,
    private readonly social: SocialPublishingService,
    private readonly library_: SocialLibraryService,
  ) {}

  @Get()
  overview(@Ctx() ctx: TenantContext) {
    return this.company.overview(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.company.setSettings(ctx, body);
  }
  @Get('history')
  history(@Ctx() ctx: TenantContext) {
    return this.company.history(ctx);
  }
  @Get('calendar')
  calendar(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.company.calendar(ctx, q);
  }

  // ---- Accounts
  @Post('connect')
  @HttpCode(200)
  async connect(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.startConnect(ctx, body, await this.company.may(ctx));
  }
  @Post('connect-direct')
  @HttpCode(200)
  async connectDirect(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.connectDirect(ctx, body, await this.company.may(ctx));
  }
  @Patch('accounts/:id')
  async updateAccount(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.updateAccount(ctx, id, body, await this.company.may(ctx));
  }
  @Delete('accounts/:id')
  async disconnect(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.disconnect(ctx, id, await this.company.may(ctx));
  }
  @Get('accounts/:id/options')
  async options(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.accountOptions(ctx, id, await this.company.may(ctx));
  }
  @Post('accounts/:id/sync')
  @HttpCode(200)
  async sync(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.syncAccount(ctx, id, await this.company.may(ctx));
  }

  // ---- Library
  @Get('library')
  async library(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.library_.list(ctx, q, await this.company.may(ctx));
  }
  @Post('library')
  async keep(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.library_.create(ctx, body, await this.company.may(ctx));
  }
  @Patch('library/:id')
  async change(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.library_.update(ctx, id, body, await this.company.may(ctx));
  }
  @Delete('library/:id')
  async drop(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.library_.remove(ctx, id, await this.company.may(ctx));
  }

  // ---- Posts
  @Post('uploads')
  async upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    await this.company.may(ctx);
    return this.social.createUpload(ctx, body);
  }
  @Post('check')
  @HttpCode(200)
  async check(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.check(ctx, body, await this.company.may(ctx));
  }
  @Post('posts')
  compose(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.company.compose(ctx, body);
  }
  @Get('posts')
  async list(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.social.list(ctx, q, await this.company.may(ctx));
  }
  @Get('posts/:id')
  async get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.get(ctx, id, await this.company.may(ctx));
  }
  @Put('posts/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.company.update(ctx, id, body);
  }
  @Delete('posts/:id')
  async remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.remove(ctx, id, await this.company.may(ctx));
  }
  @Post('posts/:id/review')
  @HttpCode(200)
  review(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.company.review(ctx, id, body);
  }
  @Post('posts/:id/schedule')
  @HttpCode(200)
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.company.move(ctx, id, body);
  }
  @Post('posts/:id/cancel')
  @HttpCode(200)
  async cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.cancel(ctx, id, await this.company.may(ctx));
  }
  @Post('posts/:id/retry')
  @HttpCode(200)
  async retry(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    const d = (body as { deliveryId?: unknown } | null)?.deliveryId;
    return this.social.retry(
      ctx,
      id,
      typeof d === 'string' ? d : undefined,
      await this.company.may(ctx),
    );
  }
  @Post('posts/:id/deliveries/:deliveryId/posted')
  @HttpCode(200)
  async posted(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
    @Body() body: unknown,
  ) {
    return this.social.markPosted(ctx, id, deliveryId, body, await this.company.may(ctx));
  }
  @Post('posts/:id/metrics')
  @HttpCode(200)
  async metrics(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.refreshMetrics(ctx, id, await this.company.may(ctx));
  }
  @Get('analytics')
  async analytics(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.social.analytics(ctx, q, await this.company.may(ctx));
  }
}

/** The company's page in the hub, for everyone who works there. */
@Controller('v1/hub/brand')
@UseGuards(AuthGuard)
export class HubBrandController {
  constructor(private readonly company: CompanySocialService) {}

  @Get()
  page(@Ctx() ctx: TenantContext) {
    return this.company.page(ctx);
  }
  @Put()
  update(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.company.updatePage(ctx, body);
  }
}
