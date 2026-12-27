import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { IconsService } from './icons.service.js';

/** Iconverse Studio: rules, workspace icons, saved collections and uploads (docs/iconverse.md). */
@Controller('v1')
@UseGuards(AuthGuard)
export class IconsController {
  constructor(private readonly icons: IconsService) {}

  @Get('me/icons')
  state(@Ctx() ctx: TenantContext) {
    return this.icons.state(ctx);
  }

  @Put('me/icons/collections/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.icons.saveCollection(ctx, id, body);
  }

  @Delete('me/icons/collections/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.icons.deleteCollection(ctx, id);
  }

  @Post('me/icons/uploads')
  @HttpCode(200)
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.icons.uploadIcon(ctx, body);
  }

  @Delete('me/icons/uploads/:id')
  removeUpload(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.icons.deleteUpload(ctx, id);
  }

  @Put('admin/icons/policy')
  policy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.icons.setPolicy(ctx, body);
  }

  @Put('admin/icons/defaults')
  defaults(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.icons.setDefaults(ctx, body);
  }
}
