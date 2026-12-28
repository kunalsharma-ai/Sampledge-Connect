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
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LearningConsoleService } from './learning-console.service.js';
import { LearningService } from './learning.service.js';

/** Learning Hub (docs/learning-hub.md → API). The facts themselves are files, not requests. */
@Controller('v1/learning')
@UseGuards(AuthGuard)
export class LearningController {
  constructor(
    private readonly learning: LearningService,
    private readonly desk: LearningConsoleService,
  ) {}

  @Get('policy')
  policy() {
    return this.desk.policy();
  }
  @Get('articles')
  articles() {
    return this.desk.articles();
  }
  @Get('trending')
  trending() {
    return this.learning.trending();
  }
  @Post('seen')
  @HttpCode(200)
  seen(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.countSeen(ctx, body);
  }
  @Post('reports')
  @HttpCode(200)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.desk.report(ctx, body);
  }

  @Get('me')
  me(@Ctx() ctx: TenantContext, @Query('day') day: unknown) {
    return this.learning.me(ctx, day);
  }
  @Post('me/saved')
  @HttpCode(200)
  save(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.save(ctx, body);
  }
  @Delete('me/saved/:key')
  unsave(@Ctx() ctx: TenantContext, @Param('key') key: string) {
    return this.learning.unsave(ctx, key);
  }
  @Post('me/recent')
  @HttpCode(200)
  recent(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.recent(ctx, body);
  }
  @Delete('me/recent')
  clearRecent(@Ctx() ctx: TenantContext) {
    return this.learning.clearRecent(ctx);
  }
  @Patch('me/prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.prefs(ctx, body);
  }
  @Post('me/lessons')
  @HttpCode(200)
  lesson(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.lesson(ctx, body);
  }

  @Get('certificates/:path')
  certificate(@Ctx() ctx: TenantContext, @Param('path') path: string) {
    return this.learning.certificate(ctx, path);
  }
  @Get('board')
  board(@Ctx() ctx: TenantContext, @Query('circle') circle: unknown, @Query('day') day: unknown) {
    return this.learning.board(ctx, circle, day);
  }
  @Post('rounds')
  start(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.learning.start(ctx, body);
  }
  @Post('rounds/:id/answers')
  @HttpCode(200)
  answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.learning.answer(ctx, id, body);
  }
}

/** Console → Learning Hub; every route needs `content.manage`, checked in the service. */
@Controller('v1/platform/learning')
@UseGuards(AuthGuard)
export class LearningAdminController {
  constructor(private readonly desk: LearningConsoleService) {}

  @Put('policy')
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.desk.setPolicy(ctx, body, req.ip ?? null);
  }
  @Get('usage')
  usage(@Ctx() ctx: TenantContext) {
    return this.desk.usage(ctx);
  }
  @Get('policy')
  policy(@Ctx() ctx: TenantContext) {
    return this.desk.consolePolicy(ctx);
  }
  @Get('articles')
  articles(@Ctx() ctx: TenantContext) {
    return this.desk.allArticles(ctx);
  }
  @Post('articles')
  add(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.desk.addArticle(ctx, body, req.ip ?? null);
  }
  @Put('articles/:id')
  edit(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query('version') version: unknown,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.desk.editArticle(ctx, id, version, body, req.ip ?? null);
  }
  @Post('articles/:id/state')
  @HttpCode(200)
  move(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.desk.moveArticle(ctx, id, body, req.ip ?? null);
  }
  @Delete('articles/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.desk.removeArticle(ctx, id, req.ip ?? null);
  }
  @Get('reports')
  reports(@Ctx() ctx: TenantContext) {
    return this.desk.reports(ctx);
  }
  @Patch('reports/:id')
  answer(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.desk.answerReport(ctx, id, body, req.ip ?? null);
  }
}
