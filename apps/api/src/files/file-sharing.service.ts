import { Body, Controller, Get, HttpCode, Injectable, Post, Put, UseGuards } from '@nestjs/common';
import { Socket } from 'node:net';
import type { Readable } from 'node:stream';
import {
  DEFAULT_FILE_SHARING_POLICY,
  FileScannerSchema,
  FileSharingPolicySchema,
  fileGroupOf,
  tenantCan,
  type FileScanner,
  type FileSharingPolicy,
  type FileSharingState,
  type ScannerTestResult,
} from '@sampledge/contracts';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** Where a file's real type is visible: the first bytes. */
const HEAD_BYTES = 4096;

/** Compiled programs, whatever their name says (Windows, Linux, macOS, Java). */
function looksLikeProgram(head: Buffer): boolean {
  if (head.length >= 2 && head[0] === 0x4d && head[1] === 0x5a) return true; // Windows MZ/PE
  if (head.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) return true; // ELF
  const m = head.length >= 4 ? head.readUInt32BE(0) : 0;
  // Mach-O (32/64-bit, both byte orders). 0xcafebabe is also a Java class / fat binary.
  return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(m);
}

/**
 * Built-in checks every upload goes through (docs/file-sharing.md): a program is refused
 * whatever it is called, and so is a script ("#!") dressed up as a document, picture, video,
 * song or archive. Formats are otherwise not second-guessed (phones often save a PNG as .jpg),
 * and downloads are always served with nosniff and a sandbox, so a file can't run in the app.
 * Returns the reason, or null when the file is fine.
 */
export function basicScan(fileName: string, head: Buffer): string | null {
  if (looksLikeProgram(head)) return 'Programs and scripts can’t be shared';
  const disguised = fileGroupOf(fileName) !== 'other';
  if (disguised && head[0] === 0x23 && head[1] === 0x21)
    return 'Programs and scripts can’t be shared';
  return null;
}

/** Reads the first bytes of a stream, then stops it. */
export async function readHead(stream: Readable, n = HEAD_BYTES): Promise<Buffer> {
  const parts: Buffer[] = [];
  let got = 0;
  try {
    for await (const c of stream) {
      const b = c as Buffer;
      parts.push(b);
      got += b.length;
      if (got >= n) break;
    }
  } finally {
    stream.destroy();
  }
  return Buffer.concat(parts).subarray(0, n);
}

type ClamResult =
  { ok: true; clean: boolean; signature: string | null } | { ok: false; error: string };

/**
 * ClamAV's clamd INSTREAM protocol over TCP: "zINSTREAM\0", then <4-byte length><bytes> pieces,
 * then a zero length. The answer is "stream: OK" or "stream: <signature> FOUND".
 */
export function clamScan(
  host: string,
  port: number,
  body: Readable,
  timeoutMs = 60_000,
): Promise<ClamResult> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let reply = '';
    let settled = false;
    const done = (r: ClamResult) => {
      if (settled) return;
      settled = true;
      body.destroy();
      sock.destroy();
      resolve(r);
    };
    sock.setTimeout(timeoutMs, () => done({ ok: false, error: 'ClamAV did not answer in time' }));
    sock.on('error', (e) => done({ ok: false, error: `Can’t reach ClamAV: ${e.message}` }));
    sock.on('data', (d) => (reply += d.toString('utf8')));
    sock.on('close', () => {
      const r = reply.replace(/\0/g, '').trim();
      if (/:\s*OK$/.test(r)) done({ ok: true, clean: true, signature: null });
      else if (/FOUND$/.test(r))
        done({
          ok: true,
          clean: false,
          signature: r.replace(/^.*?:\s*/, '').replace(/\s*FOUND$/, ''),
        });
      else done({ ok: false, error: r ? `ClamAV: ${r}` : 'ClamAV closed the connection' });
    });
    sock.connect(port, host, () => {
      sock.write('zINSTREAM\0');
      body.on('data', (c: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(c.length);
        if (!sock.write(Buffer.concat([len, c]))) {
          body.pause();
          sock.once('drain', () => body.resume());
        }
      });
      body.on('end', () => sock.write(Buffer.alloc(4)));
      body.on('error', (e) => done({ ok: false, error: `Couldn’t read the file: ${e.message}` }));
    });
  });
}

/** clamd "zPING" → "PONG". */
function clamPing(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let reply = '';
    sock.setTimeout(5000, () => sock.destroy());
    sock.on('error', () => resolve(false));
    sock.on('data', (d) => (reply += d.toString('utf8')));
    sock.on('close', () => resolve(reply.replace(/\0/g, '').trim() === 'PONG'));
    sock.connect(port, host, () => sock.end('zPING\0'));
  });
}

/**
 * File sharing rules for chats (docs/file-sharing.md). They live on the tenant (`fileSharing`)
 * and are changed by people with `storage.manage` (the owner, or a super admin given storage).
 * Changing them emits `tenant:updated` area `files`, so every open app reloads them.
 */
@Injectable()
export class FileSharingService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  async policy(tenantId: string): Promise<FileSharingPolicy> {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { fileSharing: 1 } });
    const r = FileSharingPolicySchema.safeParse(t?.fileSharing ?? {});
    return r.success ? r.data : DEFAULT_FILE_SHARING_POLICY;
  }

  async state(ctx: TenantContext): Promise<FileSharingState> {
    const policy = await this.policy(ctx.tenantId);
    const canManage = tenantCan(ctx, 'storage.manage');
    // People who can't manage the rules don't need the scanner's address.
    return {
      policy: canManage ? policy : { ...policy, scanner: { ...policy.scanner, host: '' } },
      canManage,
    };
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<FileSharingState> {
    if (!tenantCan(ctx, 'storage.manage'))
      throw forbidden('Only the owner or an admin with storage access can change these rules');
    const policy = parse(FileSharingPolicySchema, body);
    if (policy.scanner.mode === 'clamav' && !policy.scanner.host)
      throw new AppError('VALIDATION_FAILED', 'Enter your ClamAV server’s address');
    policy.blockedExtensions = [...new Set(policy.blockedExtensions)];
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { fileSharing: policy } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'files.rules_updated',
      metadata: {
        maxFileMb: policy.maxFileMb,
        allowed: policy.allowed,
        blockedExtensions: policy.blockedExtensions,
        scanner: policy.scanner.mode,
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'files' });
    return this.state(ctx);
  }

  async testScanner(ctx: TenantContext, body: unknown): Promise<ScannerTestResult> {
    if (!tenantCan(ctx, 'storage.manage'))
      throw forbidden('Only the owner or an admin with storage access can test the scanner');
    const s = parse(FileScannerSchema, body ?? {});
    if (s.mode !== 'clamav') return { ok: true, message: 'Built-in checks are always on.' };
    if (!s.host) return { ok: false, message: 'Enter your ClamAV server’s address' };
    return (await clamPing(s.host, s.port))
      ? { ok: true, message: `ClamAV at ${s.host}:${s.port} answered.` }
      : { ok: false, message: `No answer from ClamAV at ${s.host}:${s.port}` };
  }

  /**
   * Checks a finished upload. `open` streams the stored bytes. Returns the reason to refuse it,
   * or null when it may be shared.
   */
  async scan(
    tenantId: string,
    f: { fileName: string; open: () => Readable },
    scanner?: FileScanner,
  ): Promise<string | null> {
    const head = await readHead(f.open()).catch(() => Buffer.alloc(0));
    const basic = basicScan(f.fileName, head);
    if (basic) return basic;
    const s = scanner ?? (await this.policy(tenantId)).scanner;
    if (s.mode !== 'clamav' || !s.host) return null;
    const r = await clamScan(s.host, s.port, f.open());
    if (r.ok)
      return r.clean ? null : `A virus scan found a threat (${r.signature}), so it wasn’t shared`;
    if (s.onUnavailable === 'block')
      return 'The virus scanner isn’t available right now. Try again later.';
    return null;
  }
}

@Controller('v1/file-sharing')
@UseGuards(AuthGuard)
export class FileSharingController {
  constructor(private readonly svc: FileSharingService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.svc.state(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setPolicy(ctx, body);
  }

  @Post('scanner/test')
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.testScanner(ctx, body);
  }
}
