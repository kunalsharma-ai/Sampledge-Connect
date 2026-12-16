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
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SocialSphereService } from './social-sphere.service.js';

/**
 * SocialSphere: the social side of a profile (docs/identity.md → SocialSphere).
 * Reads sit under /v1/profiles (GET passes the Network gate), owner writes under /v1/me.
 */
@Controller('v1')
@UseGuards(AuthGuard)
export class SocialSphereController {
  constructor(private readonly social: SocialSphereService) {}

  @Get('profiles/:id/social')
  summary(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query('preview') preview?: string) {
    return this.social.summary(ctx, id, preview === '1');
  }

  @Get('profiles/:id/social/activity')
  activity(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: Record<string, string>) {
    const { preview, ...rest } = q;
    return this.social.activity(ctx, id, rest, preview === '1');
  }

  @Patch('me/social')
  update(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.update(ctx, body);
  }

  @Post('me/social/highlights')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.createHighlight(ctx, body);
  }

  @Put('me/social/highlights/order')
  order(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.social.orderHighlights(ctx, body);
  }

  @Patch('me/social/highlights/:id')
  edit(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.social.updateHighlight(ctx, id, body);
  }

  @Delete('me/social/highlights/:id')
  @HttpCode(200)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.social.deleteHighlight(ctx, id);
  }
}
