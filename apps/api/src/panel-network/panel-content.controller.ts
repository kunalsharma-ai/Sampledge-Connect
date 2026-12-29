import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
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
import type { Request, Response } from 'express';
import { PANEL_MAX_FILE_BYTES } from '@sampledge/contracts';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { PanelContentService } from './panel-content.service.js';
import { MadpKeyGuard, actor } from './panel-network.controller.js';

/** What members see and choose (docs/panel-network.md → Official content). */
@Controller('v1/connect')
@UseGuards(AuthGuard)
export class ConnectContentController {
  constructor(private readonly svc: PanelContentService) {}

  @Get('publish')
  publish(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.feed(ctx, 'publish', q);
  }
  @Put('posts/:id/reaction')
  react(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.react(ctx, id, body ?? {});
  }
  @Delete('posts/:id/reaction')
  unreact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.react(ctx, id, null);
  }
  @Put('posts/:id/vote')
  vote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.vote(ctx, id, body);
  }
  @Put('posts/:id/save')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.save(ctx, id, true);
  }
  @Delete('posts/:id/save')
  unsave(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.save(ctx, id, false);
  }

  @Get('communities')
  communities(@Ctx() ctx: TenantContext) {
    return this.svc.listCommunities(ctx);
  }
  @Get('communities/:id/posts')
  communityPosts(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.svc.feed(ctx, 'community', q, id);
  }
  @Post('communities/:id/join')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.setJoined(ctx, id, true);
  }
  @Post('communities/:id/leave')
  @HttpCode(200)
  leave(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.setJoined(ctx, id, false);
  }

  @Get('vibe')
  vibe(@Ctx() ctx: TenantContext) {
    return this.svc.vibe(ctx);
  }
  @Get('vibe/questions')
  questions(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.feed(ctx, 'vibe', q);
  }
  @Put('vibe/mood')
  mood(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setMood(ctx, body);
  }
  @Delete('vibe/mood')
  clearMood(@Ctx() ctx: TenantContext) {
    return this.svc.clearMood(ctx);
  }
  @Put('vibe/people/:id/cheer')
  cheer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.cheer(ctx, id, body);
  }
}

/** Official pictures and videos, loaded by <img> and <video>, which send no session. */
@Controller('v1/connect/media')
export class ConnectMediaController {
  constructor(private readonly svc: PanelContentService) {}
  @Get(':key')
  async media(@Param('key') key: string, @Res() res: Response) {
    const m = await this.svc.openMedia(key);
    res
      .set('Content-Type', m.mimeType)
      .set('X-Content-Type-Options', 'nosniff')
      .set('Content-Security-Policy', "default-src 'none'; sandbox")
      .set('Cache-Control', 'private, max-age=31536000, immutable')
      .end(m.bytes);
  }
}

/** Publishing, from MADP only. */
@Controller('v1/panel-network/admin')
@UseGuards(MadpKeyGuard)
export class PanelContentAdminController {
  constructor(private readonly svc: PanelContentService) {}

  @Get('posts')
  posts(@Query('place') place?: string, @Query('before') before?: string) {
    return this.svc.adminPosts({ place, before });
  }
  @Post('posts')
  create(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.createPost(body, actor(by));
  }
  @Patch('posts/:id')
  update(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.updatePost(id, body, actor(by));
  }
  /** The bytes themselves. They pass the security check like every upload (docs/security.md). */
  @Post('media')
  async media(@Req() req: Request, @Headers('x-madp-actor') by?: string) {
    return this.svc.addMedia(await readRawBody(req, PANEL_MAX_FILE_BYTES), actor(by));
  }
  @Get('communities')
  communities() {
    return this.svc.adminCommunities();
  }
  @Post('communities')
  createCommunity(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.createCommunity(body, actor(by));
  }
  @Put('communities/:id')
  updateCommunity(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.updateCommunity(id, body, actor(by));
  }
}
