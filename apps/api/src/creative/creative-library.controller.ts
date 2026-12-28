import type { Request } from 'express';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { CreativeLibraryService } from './creative-library.service.js';

/** Console → Creative library. */
@Controller('v1/platform/creative-library')
@UseGuards(AuthGuard)
export class CreativeLibraryAdminController {
  constructor(private readonly library: CreativeLibraryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Ctx() ctx: TenantContext) {
    return this.library.list(ctx);
  }

  @Get('from-link')
  @Header('Cache-Control', 'no-store')
  fromLink(@Ctx() ctx: TenantContext, @Query('link') link?: string) {
    return this.library.fromLink(ctx, String(link ?? ''));
  }

  @Put(':kind/:id')
  save(
    @Ctx() ctx: TenantContext,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.library.save(ctx, kind, id, body, req.ip ?? null);
  }

  @Delete(':kind/:id')
  remove(
    @Ctx() ctx: TenantContext,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.library.remove(ctx, kind, id, req.ip ?? null);
  }
}
