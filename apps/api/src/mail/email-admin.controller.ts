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
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { EmailAdminService } from './email-admin.service.js';

/** The Console Admin's Email (SMTP) section (docs/email.md). */
@Controller('v1/platform/email')
@UseGuards(AuthGuard)
export class EmailAdminController {
  constructor(private readonly email: EmailAdminService) {}

  @Get()
  overview(@Ctx() ctx: TenantContext) {
    return this.email.overview(ctx);
  }

  @Put()
  save(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.email.save(ctx, body, req.ip ?? null);
  }

  @Post('check')
  @HttpCode(200)
  check(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.email.check(ctx, body);
  }

  @Post('test')
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.email.sendTest(ctx, body, req.ip ?? null);
  }

  @Get('templates')
  templates(@Ctx() ctx: TenantContext) {
    return this.email.templates(ctx);
  }

  @Get('templates/:id')
  template(@Ctx() ctx: TenantContext, @Param('id') id: string, @Query() q: unknown) {
    return this.email.template(ctx, id, q);
  }

  @Post('templates/:id/test')
  @HttpCode(200)
  testTemplate(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.email.sendTemplateTest(ctx, id, body, req.ip ?? null);
  }

  @Get('log')
  log(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.email.log(ctx, q);
  }

  @Post('log/retry-failed')
  @HttpCode(200)
  retryAll(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.email.retryAll(ctx, req.ip ?? null);
  }

  @Post('log/:id/retry')
  @HttpCode(200)
  retry(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.email.retry(ctx, id, req.ip ?? null);
  }
}
