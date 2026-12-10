import { Body, Controller, Get, Header, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ContentPolicyService } from './content-policy.service.js';

/** Super admin console → Content: the Content Studio rules (docs/posts.md → Admin controls). */
@Controller('v1/platform/content-policy')
@UseGuards(AuthGuard)
export class ContentPolicyController {
  constructor(private readonly policy: ContentPolicyService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext) {
    return this.policy.view(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.policy.set(ctx, body, req.ip ?? null);
  }
}
