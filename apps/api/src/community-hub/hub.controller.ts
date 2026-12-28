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
import type { CommunitySide } from '@sampledge/contracts';
import type { Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CompanySocialService } from './company-social.service.js';
import { HubCampaignsService } from './hub-campaigns.service.js';
import { HubChannelsService } from './hub-channels.service.js';
import { HubCommentsService } from './hub-comments.service.js';
import { HubInsightsService } from './hub-insights.service.js';
import { HubLibraryService } from './hub-library.service.js';
import { HubPostsService } from './hub-posts.service.js';
import { HubRecognitionService } from './hub-recognition.service.js';
import { HubReportsService } from './hub-reports.service.js';
import { HubSearchService } from './hub-search.service.js';

type Q = Record<string, unknown>;

/**
 * Community Hub, the community hub (docs/community-hub.md). Work accounts only: the network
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
    private readonly insights: HubInsightsService,
    private readonly finder: HubSearchService,
    private readonly recognition: HubRecognitionService,
    private readonly campaigns: HubCampaignsService,
    private readonly library: HubLibraryService,
  ) {}

  @Get()
  async home(@Ctx() ctx: TenantContext) {
    return this.channels.home(ctx, await this.company.forMenu(ctx));
  }
  @Get('side')
  async side(@Ctx() ctx: TenantContext): Promise<CommunitySide> {
    const { off } = await this.company.forMenu(ctx);
    const [side, campaigns] = await Promise.all([
      this.channels.side(ctx),
      off.includes('campaigns') ? [] : this.campaigns.running(ctx),
    ]);
    return { ...side, campaigns };
  }
  @Get('search')
  search(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.finder.search(ctx, q);
  }
  @Get('insights')
  readInsights(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.insights.read(ctx, q);
  }
  @Get('insights/file')
  async insightsFile(@Ctx() ctx: TenantContext, @Query() q: Q, @Res() res: Response) {
    const f = await this.insights.file(ctx, q);
    res
      .status(200)
      .type(f.name.split('.').at(-1)!)
      .attachment(f.name)
      .set('Cache-Control', 'no-store')
      .send(f.body);
  }
  @Get('board')
  board(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.recognition.board(ctx, q);
  }
  @Put('board/me')
  @HttpCode(204)
  boardMe(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.recognition.setMe(ctx, body);
  }
  @Get('highlights')
  highlights(@Ctx() ctx: TenantContext) {
    return this.recognition.highlights(ctx);
  }
  @Post('badges')
  @HttpCode(204)
  giveBadge(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.recognition.give(ctx, body);
  }
  @Delete('badges/:userId/:badgeId')
  @HttpCode(204)
  takeBadge(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Param('badgeId') badgeId: string,
  ) {
    return this.recognition.takeBack(ctx, userId, badgeId);
  }

  @Get('campaigns')
  listCampaigns(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.campaigns.list(ctx, q);
  }
  @Post('campaigns')
  createCampaign(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.campaigns.create(ctx, body);
  }
  @Get('campaigns/:id')
  campaign(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.campaigns.get(ctx, id);
  }
  @Get('campaigns/:id/results')
  campaignResults(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.campaigns.results(ctx, id);
  }
  @Patch('campaigns/:id')
  updateCampaign(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.campaigns.update(ctx, id, body);
  }
  @Delete('campaigns/:id')
  @HttpCode(204)
  removeCampaign(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.campaigns.remove(ctx, id);
  }
  @Put('ideas/:id')
  answerIdea(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.answerIdea(ctx, id, body);
  }

  @Get('library')
  listLibrary(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.library.list(ctx, q);
  }
  @Get('library/recordings')
  libraryRecordings(@Ctx() ctx: TenantContext, @Query('channelId') channelId: unknown) {
    return this.library.recordingsOf(ctx, channelId);
  }
  @Post('library')
  addToLibrary(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.library.create(ctx, body);
  }
  @Patch('library/:id')
  updateLibrary(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.library.update(ctx, id, body);
  }
  @Delete('library/:id')
  @HttpCode(204)
  removeFromLibrary(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.library.remove(ctx, id);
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
  @Get('urgent')
  urgent(@Ctx() ctx: TenantContext) {
    return this.posts.urgent(ctx);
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

  @Post('moderation/posts/:id')
  @HttpCode(200)
  moderatePost(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.moderate(ctx, id, body);
  }
  @Post('moderation/comments/:id')
  @HttpCode(200)
  moderateComment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.comments.moderate(ctx, id, body);
  }
  @Get('moderation/people')
  limits(@Ctx() ctx: TenantContext) {
    return this.reports.limits(ctx);
  }
  @Put('moderation/people/:id')
  @HttpCode(204)
  limit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.reports.limit(ctx, id, body);
  }
  @Get('moderation/history')
  history(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.reports.history(ctx, q);
  }
}
