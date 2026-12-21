import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import argon2 from 'argon2';
import {
  CONSOLE_SETUP_OPEN_MINUTES,
  CONSOLE_TENANT_SLUG,
  ConsoleSetupRequestSchema,
  type ConsoleSetupStatus,
  type TenantRole,
} from '@sampledge/contracts';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { upsertConsoleAccount } from './console-tenant.js';
import { PlatformAudit } from './platform-audit.service.js';

/** One document: the current one-time setup code (hashed) while no Super admin exists. */
interface ConsoleSetupDoc {
  _id: 'first-admin';
  codeHash: string | null;
  expiresAt: Date;
  createdAt: Date;
  usedAt: Date | null;
  usedBy?: string;
}

const DOC_ID = 'first-admin' as const;
const CODE_TTL_MS = 24 * 60 * 60 * 1000;
/** No 0/O/1/I/L: easy to read from a log and type. 16 characters ≈ 80 bits. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 16;

const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const sameHash = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * First console admin from the browser (docs/super-admin.md → The first console admin).
 *
 * While no Super admin exists, /console/setup takes a name, an email and a strong password,
 * creates the Super admin console account and then closes for good: once any Super admin exists
 * the page and the API refuse. During the first CONSOLE_SETUP_OPEN_MINUTES after the API starts
 * no code is needed (the person installing the server is right there; a restart reopens the
 * window). After that, the one-time setup code the API prints in its own log is needed, so a
 * forgotten server can't be taken over later by whoever finds the page. Two-step verification is
 * optional: the person turns it on later in My account → Security (Kunal, 2026-12-21).
 */
@Injectable()
export class ConsoleSetupService implements OnApplicationBootstrap {
  private readonly log = new Logger('ConsoleSetup');
  /** When this API process started: the no-code window counts from here (tests move it). */
  startedAt = Date.now();
  constructor(
    private readonly db: TenantDb,
    private readonly rateLimit: RateLimitService,
    private readonly audit: PlatformAudit,
  ) {}

  private get setup() {
    return this.db.raw.collection<ConsoleSetupDoc>('console_setup');
  }

  /** True once any Super admin (console `owner`) exists: setup is closed for good. */
  private async hasSuperAdmin(): Promise<boolean> {
    return (await this.db.raw.collection('platform_admins').countDocuments({ role: 'owner' })) > 0;
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      if (await this.hasSuperAdmin()) {
        await this.setup.deleteOne({ _id: DOC_ID });
        return;
      }
      await this.issueCode();
    } catch (err) {
      this.log.error(`Could not prepare console setup: ${(err as Error).message}`);
    }
  }

  /** A new code replaces any earlier one; only its hash is stored. */
  private async issueCode(): Promise<void> {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    const now = new Date();
    await this.setup.updateOne(
      { _id: DOC_ID },
      {
        $set: {
          codeHash: hash(code),
          expiresAt: new Date(now.getTime() + CODE_TTL_MS),
          createdAt: now,
          usedAt: null,
        },
      },
      { upsert: true },
    );
    const shown = code.match(/.{4}/g)!.join('-');
    this.log.warn(
      `\n\n  SampConnect Console has no Super admin yet.\n` +
        `  Open <your SampConnect address>/console/setup and enter this one-time setup code:\n\n` +
        `      ${shown}\n\n` +
        `  No code is needed during the first ${CONSOLE_SETUP_OPEN_MINUTES} minutes after the API starts.\n` +
        `  After that the code works once and for 24 hours. Restart the API for a new one.\n`,
    );
  }

  /** End of the no-code window, or null once it has closed. */
  openUntil(now = Date.now()): Date | null {
    const end = this.startedAt + CONSOLE_SETUP_OPEN_MINUTES * 60_000;
    return now < end ? new Date(end) : null;
  }

  async status(): Promise<ConsoleSetupStatus> {
    if (await this.hasSuperAdmin()) return { needed: false, codeRequired: true, openUntil: null };
    const open = this.openUntil();
    if (open) return { needed: true, codeRequired: false, openUntil: open.toISOString() };
    // The code ran out (or was never made, e.g. after a database restore): print a new one.
    const doc = await this.setup.findOne({ _id: DOC_ID });
    if (!doc?.codeHash || doc.expiresAt.getTime() <= Date.now()) await this.issueCode();
    return { needed: true, codeRequired: true, openUntil: null };
  }

  async createFirstAdmin(
    body: unknown,
    ip: string | null,
  ): Promise<{ email: string; name: string }> {
    await this.rateLimit.consume('console_setup_ip', ip ?? 'unknown');
    const input = parse(ConsoleSetupRequestSchema, body);
    const closed = () =>
      new AppError(
        'CONFLICT',
        'The console is already set up. Sign in at /console, or ask a Super admin to add you.',
        { reason: 'setup_closed' },
      );
    if (await this.hasSuperAdmin()) throw closed();

    const noCode = !!this.openUntil();
    const doc = await this.setup.findOne({ _id: DOC_ID });
    if (
      !noCode &&
      (!doc?.codeHash ||
        doc.usedAt ||
        doc.expiresAt.getTime() <= Date.now() ||
        !input.setupCode ||
        !sameHash(doc.codeHash, hash(input.setupCode)))
    )
      throw new AppError(
        'FORBIDDEN',
        'That setup code isn’t right or has run out. Check the API log for the latest code.',
        { reason: 'setup_code_invalid' },
      );

    const consoleTenant = await this.db.tenants.findOne(
      { slug: CONSOLE_TENANT_SLUG },
      { projection: { _id: 1 } },
    );
    if (
      consoleTenant &&
      (await this.db.raw
        .collection('users')
        .countDocuments({ tenantId: consoleTenant._id, email: input.email }))
    )
      throw new AppError(
        'CONFLICT',
        'A console account with this email already exists. Use the server command in the guide to reset it.',
        { reason: 'email_taken' },
      );

    // The setup document is made at start-up; make it now if that failed (database was late).
    if (noCode && !doc) await this.issueCode();
    // Claim setup atomically: two people submitting at once can't both become Super admin.
    // With a code, the code's hash must still match; in the no-code window, the first to
    // claim the (unused) setup document wins.
    const claimed = await this.setup.findOneAndUpdate(
      noCode
        ? { _id: DOC_ID, usedAt: null }
        : { _id: DOC_ID, codeHash: doc!.codeHash, usedAt: null },
      { $set: { usedAt: new Date(), usedBy: input.email, codeHash: null } },
    );
    if (!claimed) throw closed();
    if (await this.hasSuperAdmin()) throw closed();

    const r = await upsertConsoleAccount(this.db.raw, {
      name: input.name,
      email: input.email,
      role: 'owner',
      passwordHash: await argon2.hash(input.password, ARGON2_OPTIONS),
      mustChangePassword: false,
      addedBy: null,
      bootstrap: true,
    });
    const ctx = {
      tenantId: r.tenantId,
      userId: r.userId,
      sessionId: '',
      deviceId: '',
      role: 'member' as TenantRole,
      workspaceId: '',
    } satisfies TenantContext;
    await this.audit.record({
      ctx,
      action: 'platform.admin_setup',
      target: { type: 'platform_admin', id: r.adminId, label: input.email },
      metadata: { role: 'owner', via: 'console_setup_page', withCode: !noCode },
      ip,
    });
    this.log.log(`First Super admin created on the console setup page: ${input.email}`);
    return { email: input.email, name: input.name };
  }
}
