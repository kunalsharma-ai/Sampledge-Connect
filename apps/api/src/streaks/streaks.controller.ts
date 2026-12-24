import { randomUUID } from 'node:crypto';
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
import { StatusService } from '../network/status.service.js';
import { RewardsService } from './rewards.service.js';
import { StreaksService } from './streaks.service.js';
import { EngagementService } from './engagement.service.js';
import { StreakIdSchema } from '@sampledge/contracts';
import { parse } from '../common/errors.js';

/** Streaks, XP and rewards (docs/streaks.md). Works in work and personal accounts alike. */
@Controller('v1/streaks')
@UseGuards(AuthGuard)
export class StreaksController {
  constructor(
    private readonly streaks: StreaksService,
    private readonly status: StatusService,
    private readonly rewards: RewardsService,
    private readonly engagement: EngagementService,
  ) {}

  /** Daily check-in: the app was opened (counts the check-in streak once a local day). */
  @Post('checkin')
  @HttpCode(200)
  checkin(@Ctx() ctx: TenantContext) {
    return this.streaks.checkin(ctx);
  }

  /** Current/longest, check-in, games, weekly, monthly and completion streaks, milestones, runs. */
  @Get('details')
  details(@Ctx() ctx: TenantContext) {
    return this.rewards.details(ctx);
  }

  /** One calendar day: what counted and, per streak, why it is done, frozen or missed. */
  @Get('days/:day')
  day(@Ctx() ctx: TenantContext, @Param('day') day: string) {
    return this.rewards.day(ctx, day);
  }

  /** A badge: how and when it was earned. */
  @Get('badges/:id')
  badge(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.rewards.badge(ctx, id);
  }

  /** Share a streak, badge or level as a 24-hour status (an achievement card). */
  @Post('share')
  async share(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const card = await this.streaks.shareCard(ctx, body);
    return this.status.create(
      { ...ctx, ...card.owner },
      {
        clientStatusId: randomUUID(),
        kind: 'text',
        text: card.text,
        background: 'sunset',
        font: 'sans',
        audience: card.audience,
      },
    );
  }

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.streaks.overview(ctx);
  }

  /** What happened to my streaks: breaks, freezes, recoveries, milestones, ranks. */
  @Get('history')
  history(@Ctx() ctx: TenantContext) {
    return this.streaks.history(ctx);
  }

  /** The workspace owner's own rules (only what the Console allows). */
  @Get('company')
  company(@Ctx() ctx: TenantContext) {
    return this.engagement.companyView(ctx);
  }
  @Put('company')
  setCompany(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.engagement.setCompany(ctx, body);
  }

  /** Moments to show on any screen: a streak that ended, a new rank, today's flame. */
  @Get('moments')
  moments(@Ctx() ctx: TenantContext) {
    return this.streaks.moments(ctx);
  }

  @Get('activity')
  activity(@Ctx() ctx: TenantContext, @Query('days') days?: string) {
    return this.streaks.activity(ctx, Math.max(7, Math.min(400, Number(days) || 371)));
  }

  @Get('friends')
  friends(@Ctx() ctx: TenantContext) {
    return this.streaks.friendsOf(ctx);
  }

  /** Rewards locker: frames, flair and celebration effects (cosmetic only). */
  @Get('locker')
  locker(@Ctx() ctx: TenantContext) {
    return this.streaks.locker(ctx);
  }
  @Put('locker')
  equip(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.streaks.equip(ctx, body);
  }

  /** A community's weekly challenge and community streak (members only). */
  @Get('communities/:communityId')
  community(@Ctx() ctx: TenantContext, @Param('communityId') communityId: string) {
    return this.streaks.community(ctx, communityId);
  }

  /** conversationId → friend streak days, for chat lists. */
  @Get('flames')
  flames(@Ctx() ctx: TenantContext) {
    return this.streaks.friendFlames(ctx);
  }

  @Get('leaderboard')
  leaderboard(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.streaks.leaderboard(ctx, q);
  }

  @Get('users/:userId')
  user(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.streaks.publicFor(ctx, userId);
  }

  @Put('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.streaks.setPrefs(ctx, body);
  }

  @Post(':kind/restore')
  @HttpCode(200)
  async restore(@Ctx() ctx: TenantContext, @Param('kind') kind: string) {
    const cfg = await this.engagement.config();
    if (cfg.recovery.method !== 'points') return this.streaks.restore(ctx, kind);
    const id = parse(StreakIdSchema, kind);
    await this.rewards.recover(ctx, id);
    return this.streaks.viewFor(ctx, id);
  }

  @Post('break')
  @HttpCode(200)
  startBreak(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.streaks.startBreak(ctx, body);
  }

  @Delete('break')
  endBreak(@Ctx() ctx: TenantContext) {
    return this.streaks.endBreak(ctx);
  }

  @Post('celebrations/seen')
  @HttpCode(200)
  seen(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.streaks.seenCelebrations(ctx, body);
  }
}

/** Rewards wallet (docs/streaks.md → Rewards wallet): balances, history, redemption. */
@Controller('v1/rewards')
@UseGuards(AuthGuard)
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Get('summary')
  summary(@Ctx() ctx: TenantContext) {
    return this.rewards.summary(ctx);
  }

  @Get('transactions')
  transactions(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.rewards.transactions(ctx, q);
  }

  @Get('transactions/:id')
  transaction(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.rewards.transaction(ctx, id);
  }

  @Post('redeem')
  @HttpCode(200)
  redeem(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.rewards.redeem(ctx, body);
  }
}
