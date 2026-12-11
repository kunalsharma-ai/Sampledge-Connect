import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { RateLimitService } from '../redis/redis.module.js';
import { GuestLinksService } from './guest-links.service.js';

/** The organizer's and attendees' side of a meeting's guest link. */
@Controller('v1/meetings')
@UseGuards(AuthGuard)
export class MeetingGuestLinkController {
  constructor(private readonly links: GuestLinksService) {}

  @Get(':id/guest-link')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.links.get(ctx, id);
  }

  @Patch(':id/guest-link')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.links.update(ctx, id, body);
  }
}

/**
 * The public side of a meeting's guest link (`/join/m/<token>`): no account, the link is the
 * credential (a wrong or switched-off link is a 404). Rate-limited per IP.
 */
@Controller('v1/guest-link')
export class GuestLinkPublicController {
  constructor(
    private readonly links: GuestLinksService,
    private readonly rateLimit: RateLimitService,
  ) {}

  private async limit(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    await this.rateLimit.consume('guest_link', req.ip ?? 'unknown');
  }

  @Get(':token')
  async view(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limit(req, res);
    return this.links.view(token);
  }

  /** Emails a one-time code to the address the guest typed. */
  @Post(':token/code')
  @HttpCode(200)
  async code(
    @Param('token') token: string,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limit(req, res);
    return this.links.sendCode(token, body, req.ip ?? 'unknown');
  }

  /** Becomes a guest of the meeting; answers with the guest's own join link. */
  @Post(':token/join')
  @HttpCode(200)
  async join(
    @Param('token') token: string,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.limit(req, res);
    return this.links.join(token, body, req.ip ?? 'unknown');
  }
}
