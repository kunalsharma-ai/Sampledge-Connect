import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { FeedbackService } from './feedback.service.js';
import { LoyaltyService } from './loyalty.service.js';

const ipOf = (req: Request) => req.ip ?? 'unknown';

/** Business → Loyalty & Feedback (docs/loyalty.md). */
@Controller('v1/business/loyalty')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('loyalty')
export class LoyaltyController {
  constructor(
    private readonly loyalty: LoyaltyService,
    private readonly answers: FeedbackService,
  ) {}

  @Get('home')
  home(@Ctx() ctx: TenantContext) {
    return this.loyalty.home(ctx);
  }
  @Put('settings')
  settings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.loyalty.saveSettings(ctx, body);
  }
  @Put('feedback-settings')
  feedbackSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.loyalty.saveFeedback(ctx, body);
  }
  @Get('members')
  members(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.loyalty.members(ctx, q);
  }
  @Post('members')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.loyalty.joinByTeam(ctx, body);
  }
  @Get('contacts/:id')
  ofContact(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loyalty.ofContact(ctx, id);
  }
  @Get('members/:id')
  member(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loyalty.member(ctx, id);
  }
  @Post('members/:id/points')
  @HttpCode(200)
  give(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.loyalty.give(ctx, id, body);
  }
  @Post('members/:id/rewards')
  @HttpCode(200)
  redeem(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.loyalty.redeem(ctx, id, body);
  }
  @Post('rewards/:id/given')
  @HttpCode(200)
  given(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loyalty.claim(ctx, id, 'given');
  }
  @Post('rewards/:id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.loyalty.claim(ctx, id, 'cancelled');
  }
  @Get('feedback')
  feedback(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.answers.list(ctx, q);
  }
  @Post('feedback/:id/done')
  @HttpCode(200)
  done(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.answers.done(ctx, id, body);
  }
}

/** Pages without an account: the programme, one member's card, one question. */
@Controller('v1/points')
export class PublicPointsController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get('card/:token')
  card(@Param('token') token: string, @Req() req: Request) {
    return this.loyalty.card(token, ipOf(req));
  }
  @Post('card/:token/rewards')
  @HttpCode(200)
  take(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    return this.loyalty.takeOnCard(token, body, ipOf(req));
  }
  @Get(':slug')
  page(@Param('slug') slug: string, @Req() req: Request) {
    return this.loyalty.page(slug, ipOf(req));
  }
  @Post(':slug/find')
  @HttpCode(200)
  find(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.loyalty.find(slug, body, ipOf(req));
  }
}

@Controller('v1/feedback-pages')
export class PublicFeedbackController {
  constructor(private readonly answers: FeedbackService) {}

  @Get('about/:token')
  see(@Param('token') token: string, @Req() req: Request) {
    return this.answers.see(token, ipOf(req));
  }
  @Post('about/:token')
  @HttpCode(200)
  answer(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    return this.answers.answer(token, body, ipOf(req));
  }
  @Get(':slug')
  page(@Param('slug') slug: string, @Req() req: Request) {
    return this.answers.openPage(slug, ipOf(req));
  }
  @Post(':slug')
  @HttpCode(200)
  give(@Param('slug') slug: string, @Body() body: unknown, @Req() req: Request) {
    return this.answers.answerPage(slug, body, ipOf(req));
  }
}

/** A person with a SampConnect account: their cards at every business. */
@Controller('v1/network/points')
@UseGuards(AuthGuard)
export class MyPointsController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.loyalty.mine(ctx);
  }
  @Post(':slug')
  @HttpCode(200)
  join(@Ctx() ctx: TenantContext, @Param('slug') slug: string, @Req() req: Request) {
    return this.loyalty.joinSignedIn(ctx, slug, ipOf(req));
  }
}
