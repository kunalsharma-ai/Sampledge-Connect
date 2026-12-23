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
import { VaultService } from './vault.service.js';

/** Vault (docs/vault.md). Every route works on the caller's own Vault only. */
@Controller('v1/vault')
@UseGuards(AuthGuard)
export class VaultController {
  constructor(private readonly vault: VaultService) {}

  @Get()
  overview(@Ctx() ctx: TenantContext) {
    return this.vault.overview(ctx);
  }

  @Get('files')
  files(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.vault.files(ctx, q);
  }

  @Get('duplicates')
  duplicates(@Ctx() ctx: TenantContext) {
    return this.vault.duplicates(ctx);
  }

  /** The bytes go through PUT /v1/uploads/:id/content, in one go or in pieces. */
  @Post('uploads')
  upload(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.uploadTicket(ctx, body);
  }

  @Post('uploads/:id/complete')
  @HttpCode(200)
  complete(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.vault.completeUpload(ctx, id);
  }

  @Post('files/move')
  @HttpCode(200)
  move(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.move(ctx, body);
  }

  @Post('files/copy')
  @HttpCode(200)
  copy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.copy(ctx, body);
  }

  @Post('files/favourite')
  @HttpCode(200)
  favourite(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.favourite(ctx, body);
  }

  @Post('files/trash')
  @HttpCode(200)
  trash(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.trash(ctx, body);
  }

  @Post('files/restore')
  @HttpCode(200)
  restore(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.restore(ctx, body);
  }

  /** For good, from Trash only (`dryRun` counts). Without ids: empties Trash. */
  @Post('files/delete')
  @HttpCode(200)
  remove(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.remove(ctx, body);
  }

  @Get('files/:id')
  details(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.vault.details(ctx, id);
  }

  @Patch('files/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.vault.update(ctx, id, body);
  }

  @Post('files/:id/opened')
  @HttpCode(200)
  opened(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.vault.opened(ctx, id);
  }

  @Post('files/:id/share')
  @HttpCode(200)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.vault.share(ctx, id, body);
  }

  @Post('folders')
  createFolder(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.createFolder(ctx, body);
  }

  @Patch('folders/:id')
  updateFolder(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.vault.updateFolder(ctx, id, body);
  }

  @Post('folders/:id/copy')
  copyFolder(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.vault.copyFolder(ctx, id, body);
  }

  /** To Trash (nothing is erased). */
  @Delete('folders/:id')
  trashFolder(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.vault.trashFolder(ctx, id);
  }

  @Post('folders/:id/restore')
  @HttpCode(200)
  restoreFolder(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.vault.restoreFolder(ctx, id);
  }

  @Put('backup')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.vault.setPrefs(ctx, body);
  }

  /** ZIP links for everything; the backup counts once they were downloaded. */
  @Post('backup')
  @HttpCode(200)
  backup(@Ctx() ctx: TenantContext) {
    return this.vault.backup(ctx);
  }
}
