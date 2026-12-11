import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { SetTeamFavouriteRequestSchema, type TeamStatusResponse } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TeamStatusService } from './team-status.service.js';

/** Team status (docs/team-status.md). */
@Controller('v1')
@UseGuards(AuthGuard)
export class TeamStatusController {
  constructor(private readonly team: TeamStatusService) {}

  /** Work: the organization's members. Network: your connections. Presence already filtered. */
  @Get('team-status')
  list(@Ctx() ctx: TenantContext): Promise<TeamStatusResponse> {
    return this.team.list(ctx);
  }

  /** Star or unstar someone (private; drives "Favourites only" online alerts). Idempotent. */
  @Put('me/team-status/favourites')
  async favourite(
    @Ctx() ctx: TenantContext,
    @Body() body: unknown,
  ): Promise<{ favourites: string[] }> {
    const req = parse(SetTeamFavouriteRequestSchema, body);
    return { favourites: await this.team.setFavourite(ctx, req) };
  }
}
