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
import { STUDIO_DESIGN_KINDS, type StudioDesignKind } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TextStudioService } from './text-studio.service.js';

/** Text & Status Studio drafts, own templates and saved colours (docs/text-studio.md). */
@Controller('v1/studio')
@UseGuards(AuthGuard)
export class TextStudioController {
  constructor(private readonly studio: TextStudioService) {}

  @Get('designs')
  list(@Ctx() ctx: TenantContext, @Query('kind') kind?: string) {
    const k = STUDIO_DESIGN_KINDS.includes(kind as StudioDesignKind)
      ? (kind as StudioDesignKind)
      : undefined;
    return this.studio.list(ctx, k);
  }

  @Post('designs')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.create(ctx, body);
  }

  @Put('designs/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.studio.update(ctx, id, body);
  }

  @Post('designs/:id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.duplicate(ctx, id);
  }

  @Delete('designs/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.studio.remove(ctx, id);
  }

  @Get('prefs')
  prefs(@Ctx() ctx: TenantContext) {
    return this.studio.prefs(ctx);
  }

  @Put('prefs')
  savePrefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.studio.savePrefs(ctx, body);
  }
}
