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
  Res,
  UseGuards,
} from '@nestjs/common';
import { LIVE_COVER_MAX_BYTES, LIVE_THUMB_MAX_BYTES } from '@sampledge/contracts';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LiveChatService } from './live-chat.service.js';
import { LiveConsoleService } from './live-console.service.js';
import { LiveService } from './live.service.js';

const picture = (res: Response, p: { data: Buffer; type: string }) =>
  res
    .set({
      'content-type': p.type,
      'cache-control': 'private, max-age=30',
      'x-content-type-options': 'nosniff',
    })
    .send(p.data);

/** VibeLive on the Connect side (docs/vibelive.md). */
@Controller('v1/network/live')
@UseGuards(AuthGuard)
export class LiveController {
  constructor(
    private readonly live: LiveService,
    private readonly chat: LiveChatService,
  ) {}

  @Get('setup')
  setup(@Ctx() ctx: TenantContext) {
    return this.live.setup(ctx);
  }
  @Get('mine')
  mine(@Ctx() ctx: TenantContext, @Query('before') before?: string) {
    return this.live.mine(ctx, before);
  }
  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.live.list(ctx, q);
  }
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.live.create(ctx, body);
  }
  @Get(':id')
  one(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.view(ctx, id);
  }
  @Patch(':id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.live.update(ctx, id, body);
  }
  @Delete(':id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.remove(ctx, id);
  }
  @Post(':id/start')
  @HttpCode(200)
  start(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.start(ctx, id);
  }
  @Post(':id/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.join(ctx, id);
  }
  @Post(':id/end')
  @HttpCode(200)
  async end(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return { summary: await this.live.end(ctx, id) };
  }
  @Get(':id/summary')
  summary(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.summary(ctx, id);
  }

  @Get(':id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    return this.chat.page(ctx, id, before);
  }
  @Post(':id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.chat.add(ctx, id, body);
  }
  @Delete(':id/comments/:commentId')
  @HttpCode(204)
  removeComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ) {
    return this.chat.remove(ctx, id, commentId);
  }

  @Get(':id/viewers')
  viewers(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.live.viewers(ctx, id);
  }
  @Post(':id/viewers/:userId')
  @HttpCode(200)
  viewer(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.live.viewerAction(ctx, id, userId, body);
  }

  @Put(':id/thumb')
  @HttpCode(204)
  async setThumb(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    await this.live.setThumb(ctx, id, await readRawBody(req, LIVE_THUMB_MAX_BYTES));
  }
  @Get(':id/thumb')
  async thumb(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    picture(res, await this.live.picture(ctx, id, 'thumb'));
  }
  @Put(':id/cover')
  async setCover(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.live.setCover(ctx, id, await readRawBody(req, LIVE_COVER_MAX_BYTES));
  }
  @Get(':id/cover')
  async cover(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    picture(res, await this.live.picture(ctx, id, 'cover'));
  }
}

/** Console → VibeLive. Every change is in the audit log. */
@Controller('v1/platform/live')
@UseGuards(AuthGuard)
export class LiveConsoleController {
  constructor(private readonly console: LiveConsoleService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.console.view(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.console.setSettings(ctx, body, req.ip ?? null);
  }
  @Post(':id/stop')
  @HttpCode(200)
  stop(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.console.stop(ctx, id, body, req.ip ?? null);
  }
  @Put('broadcasters/:userId')
  suspend(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.console.suspend(ctx, userId, body, req.ip ?? null);
  }
}
