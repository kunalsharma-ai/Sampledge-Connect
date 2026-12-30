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
import { CP_PIECE_BYTES } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { readRawBody } from '../common/raw-body.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CpMediaDoc } from '../database/documents.js';
import { MadpKeyGuard, actor } from '../panel-network/panel-network.controller.js';
import { CommunityPostsService } from './community-posts.service.js';

/** A picture or a video, whole or in parts: phones ask for a video in parts. */
function send(
  req: Request,
  res: Response,
  d: CpMediaDoc,
  open: CommunityPostsService['stream'],
  cache: string,
) {
  res
    .set('Content-Type', d.mimeType)
    .set('Accept-Ranges', 'bytes')
    .set('Content-Disposition', 'inline')
    .set('X-Content-Type-Options', 'nosniff')
    .set('Cross-Origin-Resource-Policy', 'cross-origin')
    .set('Content-Security-Policy', "default-src 'none'; sandbox")
    .set('Cache-Control', cache);
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  let range: { start: number; end: number } | undefined;
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, d.size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), d.size - 1) : d.size - 1;
    if (start > end || start >= d.size) {
      res.status(416).set('Content-Range', `bytes */${d.size}`).end();
      return;
    }
    range = { start, end };
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${d.size}`);
  }
  res.set('Content-Length', String(range ? range.end - range.start + 1 : d.size));
  const stream = open(d, range);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

/** Pictures and videos by a signed link (docs/community-posts.md → Files). */
@Controller('v1/community-posts/media')
export class CommunityPostMediaController {
  constructor(private readonly svc: CommunityPostsService) {}

  @Get(':id')
  async file(
    @Param('id') id: string,
    @Query() q: Record<string, unknown>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const d = await this.svc.openLink(id, q);
    send(req, res, d, (x, r) => this.svc.stream(x, r), 'private, max-age=3600');
  }
}

/** Community Posts for members. There is no route to post or to add a file, on purpose. */
@Controller('v1/community-posts')
@UseGuards(AuthGuard)
export class CommunityPostsController {
  constructor(private readonly svc: CommunityPostsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.svc.list(ctx, q);
  }
  @Get('setup')
  setup(@Ctx() ctx: TenantContext) {
    return this.svc.setup(ctx);
  }
  @Put('communities/:id/follow')
  follow(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.follow(ctx, id, body);
  }
  @Post('seen')
  @HttpCode(204)
  seen(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.seen(ctx, body);
  }
  @Delete('comments/:id')
  @HttpCode(204)
  dropComment(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.dropComment(ctx, id);
  }
  @Get(':id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.get(ctx, id);
  }
  @Put(':id/reaction')
  react(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.react(ctx, id, body);
  }
  @Patch(':id/mine')
  keep(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.keep(ctx, id, body);
  }
  @Get(':id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('before') before?: string) {
    return this.svc.comments(ctx, id, before);
  }
  @Post(':id/comments')
  @HttpCode(200)
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.comment(ctx, id, body);
  }
  @Post(':id/share')
  @HttpCode(200)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.share(ctx, id, body);
  }
}

/** MADP's side: the communities, the posts, their files, the comments and the switches. */
@Controller('v1/panel-network/admin/community-posts')
@UseGuards(MadpKeyGuard)
export class CommunityPostsAdminController {
  constructor(private readonly svc: CommunityPostsService) {}

  @Get()
  list(@Query() q: unknown) {
    return this.svc.adminList(q);
  }
  @Post()
  @HttpCode(200)
  create(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.save(null, body, actor(by));
  }
  @Get('settings')
  settings() {
    return this.svc.settings();
  }
  @Patch('settings')
  saveSettings(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveSettings(body, actor(by));
  }
  @Get('communities')
  communities() {
    return this.svc.adminCommunities();
  }
  @Post('communities')
  @HttpCode(200)
  addCommunity(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.saveCommunity(null, body, actor(by));
  }
  @Put('communities/order')
  order(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.orderCommunities(body, actor(by));
  }
  @Put('communities/:id')
  editCommunity(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('x-madp-actor') by?: string,
  ) {
    return this.svc.saveCommunity(id, body, actor(by));
  }
  @Delete('communities/:id')
  dropCommunity(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.dropCommunity(id, actor(by));
  }
  @Post('reach')
  @HttpCode(200)
  reach(@Body() body: unknown) {
    return this.svc.reach(body);
  }
  @Post('delete')
  @HttpCode(200)
  remove(@Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.remove(body, actor(by));
  }

  @Post('media')
  @HttpCode(200)
  startMedia(@Body() body: unknown) {
    return this.svc.startMedia(body);
  }
  /** Parts say nothing on their own; the whole file is looked at when it is finished. */
  @Put('media/:id/pieces/:n')
  @HttpCode(204)
  async piece(@Param('id') id: string, @Param('n') n: string, @Req() req: Request) {
    await this.svc.putPiece(id, n, await readRawBody(req, CP_PIECE_BYTES, { scan: false }));
  }
  @Post('media/:id/finish')
  @HttpCode(200)
  finish(@Param('id') id: string) {
    return this.svc.finishMedia(id);
  }
  @Get('media/:id')
  async media(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const d = await this.svc.adminMedia(id);
    send(req, res, d, (x, r) => this.svc.stream(x, r), 'private, no-store');
  }

  @Delete('comments/:id')
  @HttpCode(204)
  dropComment(@Param('id') id: string, @Headers('x-madp-actor') by?: string) {
    return this.svc.adminDropComment(id, actor(by));
  }
  @Get(':id')
  get(@Param('id') id: string) {
    return this.svc.adminGet(id);
  }
  @Put(':id')
  edit(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.save(id, body, actor(by));
  }
  @Patch(':id')
  change(@Param('id') id: string, @Body() body: unknown, @Headers('x-madp-actor') by?: string) {
    return this.svc.change(id, body, actor(by));
  }
  @Get(':id/comments')
  comments(@Param('id') id: string, @Query('before') before?: string) {
    return this.svc.adminComments(id, before);
  }
}
