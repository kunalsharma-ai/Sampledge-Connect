import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import type { StorageDefaults, WorkspaceCapacity } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { notFound } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StorageQuotaService } from './storage-quota.service.js';
import { StorageService } from './storage.service.js';

/** Manage storage (docs/storage-quotas.md): everyone, for their own files. */
@Controller('v1/storage/me')
@UseGuards(AuthGuard)
export class MyStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get()
  me(@Ctx() ctx: TenantContext) {
    return this.storage.me(ctx);
  }

  @Get('files')
  files(@Ctx() ctx: TenantContext, @Query() q: Record<string, string | undefined>) {
    return this.storage.files(ctx, q);
  }

  /** Deletes files (or counts them with `dryRun`). */
  @Post('clear')
  @HttpCode(200)
  clear(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.storage.clear(ctx, body);
  }

  /** A ZIP download link for files or a chat export. */
  @Post('export')
  @HttpCode(200)
  export(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.storage.export(ctx, body);
  }
}

/**
 * Streams an export ZIP. Files are stored, not recompressed, so the download starts at once.
 * Inside: chat.txt (for chat exports) and one folder per type, like WhatsApp's media folders.
 */
@Controller('v1/storage-exports')
export class StorageExportController {
  constructor(private readonly storage: StorageService) {}

  @Get(':token')
  async download(@Param('token') token: string, @Res() res: Response) {
    const job = await this.storage.openExport(token);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(job.zipName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    const zip = new Zip((err, chunk, final) => {
      if (err) return res.destroy(err);
      res.write(Buffer.from(chunk));
      if (final) res.end();
    });
    if (job.text) {
      const t = new ZipPassThrough(job.text.fileName);
      zip.add(t);
      t.push(strToU8(job.text.body), true);
    }
    const used = new Map<string, number>();
    const missing: string[] = [];
    for (const f of job.files) {
      // A file whose bytes are gone must not break everyone else's copy: say so in the ZIP.
      if (!(await f.exists())) {
        missing.push(`${f.folder}/${f.fileName}`);
        continue;
      }
      const base = `${f.folder}/${f.fileName.replace(/[\\/]+/g, '_')}`;
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      const dot = base.lastIndexOf('.');
      const name =
        n === 1
          ? base
          : dot > base.lastIndexOf('/') + 1
            ? `${base.slice(0, dot)} (${n})${base.slice(dot)}`
            : `${base} (${n})`;
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      await new Promise<void>((resolve, reject) => {
        const stream = f.open();
        stream.on('data', (c: Buffer) => {
          entry.push(new Uint8Array(c));
          if (res.writableNeedDrain) {
            stream.pause();
            res.once('drain', () => stream.resume());
          }
        });
        stream.on('end', () => {
          entry.push(new Uint8Array(0), true);
          resolve();
        });
        stream.on('error', reject);
      }).catch(() => res.destroy());
      if (res.destroyed) return;
    }
    if (missing.length) {
      const note = new ZipPassThrough('FILES NOT INCLUDED.txt');
      zip.add(note);
      note.push(
        strToU8(`These files could not be read on the server:\n\n${missing.join('\n')}\n`),
        true,
      );
    }
    // Only a ZIP that was sent to the end counts as a backup.
    res.once('finish', () => void job.done().catch(() => undefined));
    zip.end();
  }
}

/** Administration → Storage: the owner (or a super admin with `storage.manage`) shares it out. */
@Controller('v1/admin/storage')
@UseGuards(AuthGuard)
export class AdminStorageController {
  constructor(private readonly storage: StorageService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.storage.admin(ctx);
  }

  @Put('policy')
  policy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.storage.setPolicy(ctx, body);
  }

  @Put('members/:userId')
  member(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.storage.setMember(ctx, userId, body);
  }

  @Post('split-evenly')
  @HttpCode(200)
  split(@Ctx() ctx: TenantContext) {
    return this.storage.splitEvenly(ctx);
  }
}

/** Console: storage capacity per workspace and the defaults. */
@Controller('v1/platform')
@UseGuards(AuthGuard)
export class PlatformStorageController {
  constructor(
    private readonly storage: StorageService,
    private readonly quota: StorageQuotaService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  @Get('orgs/:tenantId/storage')
  async get(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
  ): Promise<WorkspaceCapacity> {
    await this.operators.assert(ctx, 'orgs.view');
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!t) throw notFound('Organization');
    return this.storage.capacity(tenantId);
  }

  @Put('orgs/:tenantId/storage')
  async set(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
  ): Promise<WorkspaceCapacity> {
    await this.operators.assert(ctx, 'orgs.manage');
    const cap = await this.storage.setCapacity(tenantId, body, ctx.userId);
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    await this.platformAudit.record({
      ctx,
      action: 'platform.org_storage_changed',
      tenantId,
      target: { type: 'org', id: tenantId, label: t?.name ?? tenantId },
      metadata: { capacityBytes: cap.capacityBytes, source: cap.source },
      orgAction: 'tenant.storage_changed_by_platform',
    });
    this.realtime.toPlatform('platform:changed', { area: 'storage', tenantId });
    return cap;
  }

  @Get('storage/defaults')
  async defaults(@Ctx() ctx: TenantContext): Promise<StorageDefaults> {
    await this.operators.assert(ctx, 'orgs.view');
    return this.quota.defaults();
  }

  @Put('storage/defaults')
  async setDefaults(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<StorageDefaults> {
    await this.operators.assert(ctx, 'orgs.manage');
    const d = await this.quota.setDefaults(body, ctx.userId);
    await this.quota.invalidate(null);
    await this.platformAudit.record({
      ctx,
      action: 'platform.storage_defaults_changed',
      metadata: { ...d },
    });
    this.realtime.toPlatform('platform:changed', { area: 'storage' });
    return d;
  }
}
