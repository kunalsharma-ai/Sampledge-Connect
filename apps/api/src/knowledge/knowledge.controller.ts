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
import { KH_KINDS, type KhKind, type KhListView } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { KnowledgeService } from './knowledge.service.js';

const VIEWS: KhListView[] = ['all', 'pinned', 'favorites', 'archived', 'trash', 'recent'];
const kindOf = (k?: string) => (KH_KINDS.includes(k as KhKind) ? (k as KhKind) : undefined);

/** Knowledge Hub (docs/knowledge-hub.md). Every route works on the caller's own items only. */
@Controller('v1/knowledge')
@UseGuards(AuthGuard)
export class KnowledgeController {
  constructor(private readonly kh: KnowledgeService) {}

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.kh.overview(ctx);
  }

  @Get('tree')
  tree(@Ctx() ctx: TenantContext) {
    return this.kh.tree(ctx);
  }

  @Get('items')
  list(@Ctx() ctx: TenantContext, @Query('view') view?: string, @Query('kind') kind?: string) {
    const v = VIEWS.includes(view as KhListView) ? (view as KhListView) : 'all';
    return this.kh.list(ctx, v, kindOf(kind));
  }

  @Get('search')
  search(@Ctx() ctx: TenantContext, @Query('q') q = '', @Query('kind') kind?: string) {
    return this.kh.search(ctx, String(q), kindOf(kind));
  }

  @Get('items/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.get(ctx, id);
  }

  @Put('items/:id')
  save(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.save(ctx, id, body);
  }

  @Post('items/:id/move')
  move(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.move(ctx, id, body);
  }

  @Post('items/:id/duplicate')
  duplicate(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.duplicate(ctx, id, body);
  }

  @Put('items/:id/mark')
  mark(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.mark(ctx, id, body);
  }

  @Put('items/:id/archive')
  archive(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: { archived?: unknown },
  ) {
    return this.kh.archive(ctx, id, body?.archived !== false);
  }

  @Delete('items/:id')
  @HttpCode(204)
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.remove(ctx, id);
  }

  @Post('items/:id/restore')
  restore(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.restore(ctx, id);
  }

  @Delete('items/:id/permanent')
  @HttpCode(204)
  erase(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.erase(ctx, id);
  }

  @Delete('trash')
  emptyTrash(@Ctx() ctx: TenantContext) {
    return this.kh.emptyTrash(ctx);
  }

  @Get('items/:id/versions')
  versions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.versions(ctx, id);
  }

  @Get('items/:id/versions/:versionId')
  version(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('versionId') v: string) {
    return this.kh.version(ctx, id, v);
  }

  @Post('items/:id/versions/:versionId/restore')
  restoreVersion(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('versionId') v: string,
  ) {
    return this.kh.restoreVersion(ctx, id, v);
  }

  @Get('items/:id/files')
  files(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.kh.fileUrls(ctx, id);
  }

  @Post('items/:id/files/upload')
  upload(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.uploadTicket(ctx, id, body);
  }

  @Post('items/:id/files')
  addFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.kh.addFile(ctx, id, body);
  }

  @Delete('items/:id/files/:fileId')
  @HttpCode(204)
  removeFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.kh.removeFile(ctx, id, fileId);
  }

  @Get('policy')
  async policy(@Ctx() ctx: TenantContext) {
    return this.kh.policy(ctx.tenantId);
  }

  @Put('policy')
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.kh.setPolicy(ctx, body);
  }
}
