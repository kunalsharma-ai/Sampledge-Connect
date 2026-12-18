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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Zip, ZipPassThrough } from 'fflate';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AttachmentsService, toAttachment } from './attachments.service.js';

@Controller('v1')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  /** Step 1: declare the file; returns an upload ticket. */
  @Post('uploads')
  @UseGuards(AuthGuard)
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.attachments.createUpload(ctx, body);
  }

  /**
   * Step 2: raw bytes (any Content-Type except application/json). With a `Content-Range`
   * header the file comes in pieces and can be paused and resumed (docs/file-sharing.md).
   */
  @Put('uploads/:id/content')
  @UseGuards(AuthGuard)
  put(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    const range = req.headers['content-range'];
    if (typeof range === 'string' && range) return this.attachments.putChunk(ctx, id, req, range);
    return this.attachments.putContent(ctx, id, req);
  }

  /** How much of a resumable upload the server already has. */
  @Get('uploads/:id')
  @UseGuards(AuthGuard)
  progress(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.attachments.progress(ctx, id);
  }

  /** Step 3: mark ready. Idempotent. */
  @Post('uploads/:id/complete')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  complete(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.attachments.complete(ctx, id);
  }

  @Get('attachments/:id')
  @UseGuards(AuthGuard)
  async meta(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return toAttachment(await this.attachments.get(ctx, id));
  }

  /** Share a file into another chat (drag and drop between chats); waits in its composer. */
  @Post('attachments/:id/share')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  share(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.attachments.share(ctx, id, body);
  }

  /** Signed links for many files at once: `{ attachmentIds }` → `{ items }`. */
  @Post('attachments/urls')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  urls(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.attachments.signedUrls(ctx, body);
  }

  /** One link that downloads several files as a ZIP ("Download all"). */
  @Post('attachments/bundle')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  bundle(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.attachments.bundleUrl(ctx, body);
  }

  /**
   * Streams the ZIP for a bundle link. Files are stored, not recompressed (photos and videos
   * are already compressed), so the download starts at once and runs at full speed.
   */
  @Get('file-bundles/:tenantId')
  async bundleDownload(
    @Param('tenantId') tenantId: string,
    @Query('ids') ids: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Query('name') name: string | undefined,
    @Res() res: Response,
  ) {
    const files = await this.attachments.openBundle(tenantId, ids, exp, sig);
    const zipName = `${(name ?? 'SampConnect files').replace(/[^\w .-]+/g, '').slice(0, 60) || 'files'}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    const zip = new Zip((err, chunk, final) => {
      if (err) return res.destroy(err);
      res.write(Buffer.from(chunk));
      if (final) res.end();
    });
    const used = new Map<string, number>();
    for (const f of files) {
      // Two files with the same name get "name (2).ext" instead of overwriting each other.
      const n = (used.get(f.fileName) ?? 0) + 1;
      used.set(f.fileName, n);
      const dot = f.fileName.lastIndexOf('.');
      const entryName =
        n === 1
          ? f.fileName
          : dot > 0
            ? `${f.fileName.slice(0, dot)} (${n})${f.fileName.slice(dot)}`
            : `${f.fileName} (${n})`;
      const entry = new ZipPassThrough(entryName);
      zip.add(entry);
      await new Promise<void>((resolve, reject) => {
        const stream = f.open();
        stream.on('data', (c: Buffer) => {
          entry.push(new Uint8Array(c));
          // Slow connection: wait for it instead of holding the whole file in memory.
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
    zip.end();
  }

  @Get('attachments/:id/url')
  @UseGuards(AuthGuard)
  url(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.attachments.signedUrl(ctx, id);
  }

  /**
   * Signed download. Images, PDFs, plain text, audio and video render inline; everything else
   * downloads. `download=1` forces a download (backups). Supports single byte ranges so audio
   * and video can seek (Safari requires it).
   */
  @Get('files/:tenantId/:id')
  async download(
    @Param('tenantId') tenantId: string,
    @Param('id') id: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Query('download') download: string | undefined,
    @Query('v') session: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const f = await this.attachments.openSigned(tenantId, id, exp, sig, {
      id: session,
      download: download === '1',
    });
    const size = f.size;
    let range: { start: number; end: number } | undefined;
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
        return;
      }
      range = { start, end };
    }
    const inline = f.inline && download !== '1';
    res.setHeader('Content-Type', f.inline ? f.mimeType : 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    if (range) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
      res.setHeader('Content-Length', String(range.end - range.start + 1));
    } else {
      res.setHeader('Content-Length', String(size));
    }
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    // A file never changes, and its link stops working at `exp`: cache it until then, so
    // replaying a status or a video doesn't download it again.
    const ttl = Math.max(0, Math.min(3600, Math.floor(Number(exp) - Date.now() / 1000)));
    res.setHeader('Cache-Control', f.temporary ? 'no-store' : `private, max-age=${ttl}, immutable`);
    const stream = f.open(range);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}
