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
import { CompanySocialService } from './company-social.service.js';
import { HubChannelsService } from './hub-channels.service.js';
import { HubCommentsService } from './hub-comments.service.js';
import { HubPostsService } from './hub-posts.service.js';
import { HubReportsService } from './hub-reports.service.js';

type Q = Record<string, unknown>;

/**
 * Teams & Channels, the community hub (docs/community-hub.md). Work accounts only: the network
 * gate refuses these routes for personal accounts.
 */
@Controller('v1/hub')
@UseGuards(AuthGuard)
export class HubController {
  constructor(
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly comments: HubCommentsService,
    private readonly reports: HubReportsService,
    private readonly company: CompanySocialService,
  ) {}

  @Get()
  async home(@Ctx() ctx: TenantContext) {
    return this.channels.home(ctx, await this.company.forMenu(ctx));
  }
  @Get('side')
  side(@Ctx() ctx: TenantContext) {
    return this.channels.side(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.channels.setSettings(ctx, body);
  }

  @Post('channels')
  createChannel(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.channels.create(ctx, body);
  }
  @Get('channels/:id')
  channel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.channels.page(ctx, id);
  }
  @Patch('channels/:id')
  updateChannel(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.channels.update(ctx, id, body);
  }
  @Get('channels/:id/people')
  people(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.channels.listPeople(ctx, id, q);
  }
  @Put('channels/:id/follow')
  follow(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.channels.follow(ctx, id, body);
  }
  @Put('channels/:id/member')
  async member(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return { channel: await this.channels.member(ctx, id, body) };
  }
  @Post('channels/:id/opened')
  @HttpCode(204)
  opened(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.channels.opened(ctx, id);
  }
  @Post('channels/:id/recommend')
  @HttpCode(200)
  recommend(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.channels.recommend(ctx, id, body);
  }

  @Post('uploads')
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.upload(ctx, body);
  }

  @Get('feed')
  feed(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.posts.feed(ctx, q);
  }
  @Post('posts')
  createPost(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.create(ctx, body);
  }
  @Post('posts/seen')
  @HttpCode(204)
  seen(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.seen(ctx, body);
  }
  @Get('posts/:id/readers')
  readers(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.posts.readersOf(ctx, id, q);
  }
  @Post('posts/:id/remind')
  @HttpCode(200)
  remind(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.remind(ctx, id);
  }
  @Get('posts/:id')
  post(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.get(ctx, id);
  }
  @Patch('posts/:id')
  updatePost(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.update(ctx, id, body);
  }
  @Delete('posts/:id')
  @HttpCode(204)
  removePost(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.remove(ctx, id);
  }
  @Put('posts/:id/me')
  postMe(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.setMe(ctx, id, body);
  }

  @Get('posts/:id/comments')
  listComments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Q) {
    return this.comments.list(ctx, id, q);
  }
  @Post('posts/:id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.comments.create(ctx, id, body);
  }
  @Patch('comments/:id')
  updateComment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.comments.update(ctx, id, body);
  }
  @Delete('comments/:id')
  @HttpCode(204)
  removeComment(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.comments.remove(ctx, id);
  }
  @Put('comments/:id/me')
  commentMe(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.comments.setMe(ctx, id, body);
  }

  @Post('reports')
  @HttpCode(204)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reports.report(ctx, body);
  }
  @Get('reports')
  queue(@Ctx() ctx: TenantContext, @Query('cursor') cursor: unknown) {
    return this.reports.queue(ctx, cursor);
  }
  @Post('reports/:id')
  @HttpCode(204)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reports.decide(ctx, id, body);
  }
}
