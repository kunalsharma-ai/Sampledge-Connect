import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { PostsService } from './posts.service.js';

/**
 * Posts and the Content Studio (docs/posts.md). Under /v1/network so network sessions may
 * call it; work sessions act as their linked network profile.
 */
@Controller('v1/network/posts')
@UseGuards(AuthGuard)
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  // Reads
  @Get('feed')
  @Header('Cache-Control', 'no-store')
  feed(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.posts.feed(ctx, q, 'following');
  }

  @Get('discover')
  @Header('Cache-Control', 'no-store')
  discover(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.posts.feed(ctx, q, 'discover');
  }

  @Get('tags/:tag')
  @Header('Cache-Control', 'no-store')
  tag(@Ctx() ctx: TenantContext, @Param('tag') tag: string, @Query() q: unknown) {
    return this.posts.tag(ctx, tag, q);
  }

  @Get('trending')
  trending(@Ctx() ctx: TenantContext) {
    return this.posts.trending(ctx);
  }

  @Get('by/:userId')
  @Header('Cache-Control', 'no-store')
  byPerson(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Query() q: unknown) {
    return this.posts.byPerson(ctx, userId, q);
  }

  @Get('content')
  @Header('Cache-Control', 'no-store')
  content(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.posts.content(ctx, q);
  }

  @Get('calendar')
  @Header('Cache-Control', 'no-store')
  calendar(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.posts.calendar(ctx, q);
  }

  @Get('policy')
  @Header('Cache-Control', 'no-store')
  policy(@Ctx() ctx: TenantContext) {
    return this.posts.rules(ctx);
  }

  @Get('me')
  whoami(@Ctx() ctx: TenantContext) {
    return this.posts.whoami(ctx);
  }

  @Get('people')
  people(@Ctx() ctx: TenantContext) {
    return this.posts.pickable(ctx);
  }

  /** Fresh links for post files after theirs ran out (a feed left open). */
  @Post('media-links')
  mediaLinks(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.mediaLinks(ctx, body);
  }

  /** Your followers or the people you follow, for the Feed's side panel (works from Work too). */
  @Get('my-people')
  myPeople(@Ctx() ctx: TenantContext, @Query('kind') kind: string, @Query('q') q = '') {
    return this.posts.myPeople(ctx, kind, String(q));
  }

  // Hashtags
  @Get('hashtags/mine')
  myHashtags(@Ctx() ctx: TenantContext) {
    return this.posts.myTopHashtags(ctx);
  }

  @Get('hashtag-sets')
  hashtagSets(@Ctx() ctx: TenantContext) {
    return this.posts.hashtagSets(ctx);
  }

  @Post('hashtag-sets')
  createHashtagSet(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.saveHashtagSet(ctx, null, body);
  }

  @Put('hashtag-sets/:id')
  updateHashtagSet(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.saveHashtagSet(ctx, id, body);
  }

  @Delete('hashtag-sets/:id')
  @HttpCode(204)
  deleteHashtagSet(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.deleteHashtagSet(ctx, id);
  }

  // Uploads (photos, videos, audio, documents, covers)
  @Post('uploads')
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.createUpload(ctx, body);
  }

  @Put('uploads/:id/content')
  put(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.posts.putUpload(ctx, id, req);
  }

  @Post('uploads/:id/complete')
  @HttpCode(200)
  complete(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.completeUpload(ctx, id);
  }

  // Posts
  @Post()
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.create(ctx, body);
  }

  @Post('bulk')
  @HttpCode(200)
  bulk(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.posts.bulk(ctx, body);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.get(ctx, id);
  }

  @Patch(':id')
  edit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.edit(ctx, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.remove(ctx, id);
  }

  @Post(':id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.duplicate(ctx, id);
  }

  @Put(':id/reaction')
  react(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.react(ctx, id, body);
  }

  @Delete(':id/reaction')
  @HttpCode(204)
  unreact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.unreact(ctx, id);
  }

  @Get(':id/reactions')
  reactions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.reactions(ctx, id);
  }

  @Put(':id/repost')
  repost(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.repost(ctx, id);
  }

  @Delete(':id/repost')
  @HttpCode(204)
  unrepost(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.unrepost(ctx, id);
  }

  @Get(':id/reposts')
  reposters(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.reposters(ctx, id);
  }

  @Put(':id/save')
  @HttpCode(204)
  save(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.save(ctx, id, true);
  }

  @Delete(':id/save')
  @HttpCode(204)
  unsave(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.save(ctx, id, false);
  }

  @Put(':id/vote')
  vote(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.vote(ctx, id, body);
  }

  @Delete(':id/vote')
  @HttpCode(204)
  unvote(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.posts.unvote(ctx, id);
  }

  @Post(':id/share')
  @HttpCode(204)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: { to?: string }) {
    return this.posts.shared(ctx, id, String(body?.to ?? 'link'));
  }

  @Get(':id/media/:attachmentId/download')
  @Header('Cache-Control', 'no-store')
  download(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.posts.download(ctx, id, attachmentId);
  }

  @Put(':id/pinned-comment')
  @HttpCode(204)
  pinComment(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: { commentId?: string | null },
  ) {
    const c = body?.commentId;
    return this.posts.pinComment(ctx, id, typeof c === 'string' && c ? c.slice(0, 64) : null);
  }

  // Comments
  @Get(':id/comments')
  @Header('Cache-Control', 'no-store')
  comments(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Query() q: { parentId?: string; before?: string; limit?: string },
  ) {
    return this.posts.comments(ctx, id, {
      parentId: typeof q.parentId === 'string' ? q.parentId.slice(0, 64) : undefined,
      before: typeof q.before === 'string' ? q.before.slice(0, 64) : undefined,
      limit: typeof q.limit === 'string' ? q.limit : undefined,
    });
  }

  @Post(':id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.posts.comment(ctx, id, body);
  }

  @Patch('comments/:commentId')
  editComment(
    @Ctx() ctx: TenantContext,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    return this.posts.editComment(ctx, commentId, body);
  }

  @Delete('comments/:commentId')
  @HttpCode(204)
  deleteComment(@Ctx() ctx: TenantContext, @Param('commentId') commentId: string) {
    return this.posts.deleteComment(ctx, commentId);
  }

  @Put('comments/:commentId/like')
  @HttpCode(204)
  likeComment(@Ctx() ctx: TenantContext, @Param('commentId') commentId: string) {
    return this.posts.likeComment(ctx, commentId, true);
  }

  @Delete('comments/:commentId/like')
  @HttpCode(204)
  unlikeComment(@Ctx() ctx: TenantContext, @Param('commentId') commentId: string) {
    return this.posts.likeComment(ctx, commentId, false);
  }
}
