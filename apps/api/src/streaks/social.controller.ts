import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { StreakSocialService } from './social.service.js';

/** StreakSphere (docs/streaks.md): everyone's public achievements, in both accounts. */
@Controller('v1/streaks/sphere')
@UseGuards(AuthGuard)
export class SphereController {
  constructor(private readonly svc: StreakSocialService) {}

  @Get()
  feed(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.svc.feed(ctx, q);
  }
  @Get('highlights')
  highlights(@Ctx() ctx: TenantContext) {
    return this.svc.highlights(ctx);
  }
  @Get('similar')
  similar(@Ctx() ctx: TenantContext) {
    return this.svc.similar(ctx);
  }

  @Get('posts/:id')
  post(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.post(ctx, id);
  }
  /** Take your own achievement off StreakSphere. */
  @Delete('posts/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.remove(ctx, id);
  }
  @Get('posts/:id/reactions')
  reactions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.reactions(ctx, id);
  }
  @Put('posts/:id/reaction')
  react(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.react(ctx, id, body);
  }
  @Delete('posts/:id/reaction')
  unreact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.unreact(ctx, id);
  }
  @Get('posts/:id/comments')
  comments(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.comments(ctx, id);
  }
  @Post('posts/:id/comments')
  comment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.comment(ctx, id, body);
  }
  @Delete('comments/:id')
  removeComment(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.removeComment(ctx, id);
  }
  @Post('posts/:id/report')
  @HttpCode(200)
  reportPost(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.report(ctx, 'post', id, body);
  }
  @Post('comments/:id/report')
  @HttpCode(200)
  reportComment(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.svc.report(ctx, 'comment', id, body);
  }

  /** Someone's achievement profile, as far as they let this viewer see it. */
  @Get('people/:id')
  person(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.profile(ctx, id);
  }
  @Get('people/:id/compare')
  compare(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.compare(ctx, id);
  }
  @Put('people/:id/track')
  track(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.track(ctx, id, true);
  }
  @Delete('people/:id/track')
  untrack(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.track(ctx, id, false);
  }

  @Get('challenges/:id/people')
  challenge(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.svc.challengePeople(ctx, id);
  }
  /** Streak challenges between two people. */
  @Get('duels')
  duels(@Ctx() ctx: TenantContext) {
    return this.svc.duels(ctx);
  }
  @Post('duels')
  createDuel(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.createDuel(ctx, body);
  }
  @Post('duels/:id/:answer')
  @HttpCode(200)
  answer(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('answer') answer: string) {
    return this.svc.answerDuel(ctx, id, answer);
  }
}
