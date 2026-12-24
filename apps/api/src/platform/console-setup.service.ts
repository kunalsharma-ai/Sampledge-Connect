import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import argon2 from 'argon2';
import {
  CONSOLE_SETUP_OPEN_MINUTES,
  CONSOLE_TENANT_SLUG,
  ConsoleSetupCodeRequestSchema,
  ConsoleSetupRequestSchema,
  ONE_TIME_CODE_MAX_ATTEMPTS,
  ONE_TIME_CODE_MINUTES,
  ONE_TIME_CODE_RESEND_SECONDS,
  type ConsoleSetupStatus,
  type OneTimeCodeSent,
  type TenantRole,
} from '@sampledge/contracts';
import { ARGON2_OPTIONS } from '../auth/auth.service.js';
import {
  newOneTimeCode,
  oneTimeCodeHash,
  oneTimeCodeMail,
  sameOneTimeHash,
} from '../auth/one-time-code.js';
import { MailerService } from '../mail/mailer.service.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { upsertConsoleAccount } from './console-tenant.js';
import { PlatformAudit } from './platform-audit.service.js';

/** One document: the current one-time setup code (hashed) while no Console Admin exists. */
interface ConsoleSetupDoc {
  _id: 'first-admin';
  codeHash: string | null;
  expiresAt: Date;
  createdAt: Date;
  usedAt: Date | null;
  usedBy?: string;
  /** The 6-digit one-time code sent from the setup page (email or log), for `email` only. */
  verify?: {
    email: string;
    codeHash: string;
    expiresAt: Date;
    sentAt: Date;
    attempts: number;
  } | null;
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
 * First console admin from the browser (docs/console-admin.md → The first console admin).
 *
 * While no Console Admin exists, /console/setup takes a name, an email and a strong password,
 * creates the Console Admin area account and then closes for good: once any Console Admin exists
 * the page and the API refuse. During the first CONSOLE_SETUP_OPEN_MINUTES after the API starts
 * no code is needed (the person installing the server is right there; a restart reopens the
 * window). After that, the one-time setup code the API prints in its own log is needed, so a
 * forgotten server can't be taken over later by whoever finds the page. Two-step verification is
 * optional: the person turns it on later in My account → Security (Kunal, 2026-12-21).
 *
 * Every setup also needs a 6-digit one-time code (Kunal, 2026-12-21): "Send code" emails it to
 * the address typed (proving it) when this server can send email, else prints it in the API
 * log. It works once, for ONE_TIME_CODE_MINUTES, with ONE_TIME_CODE_MAX_ATTEMPTS tries.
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
    private readonly mailer: MailerService,
  ) {}

  private get setup() {
    return this.db.raw.collection<ConsoleSetupDoc>('console_setup');
  }

  /** True once any Console Admin (console `owner`) exists: setup is closed for good. */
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
      `\n\n  SampConnect Console has no Console Admin yet.\n` +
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

  private async emailReady(): Promise<boolean> {
    return this.mailer.enabled(null).catch(() => false);
  }

  async status(): Promise<ConsoleSetupStatus> {
    if (await this.hasSuperAdmin())
      return { needed: false, codeRequired: true, openUntil: null, emailReady: false };
    const emailReady = await this.emailReady();
    const open = this.openUntil();
    if (open)
      return { needed: true, codeRequired: false, openUntil: open.toISOString(), emailReady };
    // The code ran out (or was never made, e.g. after a database restore): print a new one.
    const doc = await this.setup.findOne({ _id: DOC_ID });
    if (!doc?.codeHash || doc.expiresAt.getTime() <= Date.now()) await this.issueCode();
    return { needed: true, codeRequired: true, openUntil: null, emailReady };
  }

  private closedError() {
    return new AppError(
      'CONFLICT',
      'The console is already set up. Sign in at /console, or ask a Console Admin to add you.',
      { reason: 'setup_closed' },
    );
  }

  /** After the no-code window, the long setup code from the API log must match (not used up). */
  private assertSetupCode(doc: ConsoleSetupDoc | null, setupCode: string | undefined): void {
    if (this.openUntil()) return;
    if (
      !doc?.codeHash ||
      doc.usedAt ||
      doc.expiresAt.getTime() <= Date.now() ||
      !setupCode ||
      !sameHash(doc.codeHash, hash(setupCode))
    )
      throw new AppError(
        'FORBIDDEN',
        'That setup code isn’t right or has run out. Check the API log for the latest code.',
        { reason: 'setup_code_invalid' },
      );
  }

  private async assertEmailFree(email: string): Promise<void> {
    const consoleTenant = await this.db.tenants.findOne(
      { slug: CONSOLE_TENANT_SLUG },
      { projection: { _id: 1 } },
    );
    if (
      consoleTenant &&
      (await this.db.raw.collection('users').countDocuments({ tenantId: consoleTenant._id, email }))
    )
      throw new AppError(
        'CONFLICT',
        'A console account with this email already exists. Use the server command in the guide to reset it.',
        { reason: 'email_taken' },
      );
  }

  /**
   * Step 1: sends a 6-digit one-time code for `email`. A new code replaces the last one. It goes
   * by email when this server can send email, and to the API log otherwise (or if sending fails).
   */
  async sendCode(body: unknown, ip: string | null): Promise<OneTimeCodeSent> {
    await this.rateLimit.consume('console_setup_code_ip', ip ?? 'unknown');
    const input = parse(ConsoleSetupCodeRequestSchema, body);
    if (await this.hasSuperAdmin()) throw this.closedError();
    let doc = await this.setup.findOne({ _id: DOC_ID });
    this.assertSetupCode(doc, input.setupCode);
    await this.assertEmailFree(input.email);
    if (!doc) {
      // The setup document is made at start-up; make it now if that failed (database was late).
      await this.issueCode();
      doc = await this.setup.findOne({ _id: DOC_ID });
    }
    const now = Date.now();
    const wait = doc?.verify
      ? doc.verify.sentAt.getTime() + ONE_TIME_CODE_RESEND_SECONDS * 1000
      : 0;
    if (wait > now)
      throw new AppError(
        'RATE_LIMITED',
        `Wait ${Math.ceil((wait - now) / 1000)} seconds before asking for a new code.`,
        { reason: 'code_resend_wait' },
        wait - now,
      );

    const code = newOneTimeCode();
    const expiresAt = new Date(now + ONE_TIME_CODE_MINUTES * 60_000);
    await this.setup.updateOne(
      { _id: DOC_ID, usedAt: null },
      {
        $set: {
          verify: {
            email: input.email,
            codeHash: oneTimeCodeHash(`console-setup:${input.email}`, code),
            expiresAt,
            sentAt: new Date(now),
            attempts: 0,
          },
        },
      },
    );
    let sentTo: OneTimeCodeSent['sentTo'] = 'log';
    if (await this.emailReady()) {
      try {
        await this.mailer.send(
          null,
          oneTimeCodeMail({
            to: { name: input.name, email: input.email },
            code,
            purpose: 'setup',
            minutes: ONE_TIME_CODE_MINUTES,
          }),
          { category: 'email_verification' },
        );
        sentTo = 'email';
      } catch (e) {
        this.log.warn(`Console setup code email failed, printing it here: ${String(e)}`);
      }
    }
    if (sentTo === 'log')
      this.log.warn(
        `\n\n  SampConnect Console setup: one-time code for ${input.email}\n\n` +
          `      ${code}\n\n` +
          `  Enter it on the setup page within ${ONE_TIME_CODE_MINUTES} minutes. It works once.\n` +
          `  (Email isn't set up on this server yet, so the code is printed here.)\n`,
      );
    await this.audit.record({
      ctx: null,
      action: 'platform.admin_setup_code_sent',
      target: { type: 'platform_admin', id: input.email, label: input.email },
      metadata: { sentTo },
      ip,
    });
    return {
      sentTo,
      email: input.email,
      expiresAt: expiresAt.toISOString(),
      resendAfter: new Date(now + ONE_TIME_CODE_RESEND_SECONDS * 1000).toISOString(),
    };
  }

  /**
   * Checks the one-time code for `email`. A wrong code counts a try; the last allowed wrong try
   * throws the code away. Returns the matching hash, which the claim below must still find.
   */
  private async checkEmailCode(
    doc: ConsoleSetupDoc | null,
    email: string,
    code: string,
    ip: string | null,
  ): Promise<string> {
    const v = doc?.verify;
    const fail = (message: string, reason: string) =>
      new AppError('FORBIDDEN', message, { reason });
    if (!v || v.email !== email || v.attempts >= ONE_TIME_CODE_MAX_ATTEMPTS)
      throw fail('Send a code first, then enter it here.', 'setup_email_code_missing');
    if (v.expiresAt.getTime() <= Date.now())
      throw fail('That code has run out. Send a new code.', 'setup_email_code_expired');
    const h = oneTimeCodeHash(`console-setup:${email}`, code);
    if (sameOneTimeHash(v.codeHash, h)) return h;
    const attempts = v.attempts + 1;
    await this.setup.updateOne(
      { _id: DOC_ID, 'verify.codeHash': v.codeHash },
      attempts >= ONE_TIME_CODE_MAX_ATTEMPTS
        ? { $set: { verify: null } }
        : { $inc: { 'verify.attempts': 1 } },
    );
    await this.audit.record({
      ctx: null,
      action: 'platform.admin_setup_code_failed',
      target: { type: 'platform_admin', id: email, label: email },
      metadata: { attempts },
      ip,
    });
    const left = ONE_TIME_CODE_MAX_ATTEMPTS - attempts;
    throw left > 0
      ? fail(
          `That code isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left.`,
          'setup_email_code_invalid',
        )
      : fail('Too many wrong codes. Send a new code.', 'setup_email_code_expired');
  }

  async createFirstAdmin(
    body: unknown,
    ip: string | null,
  ): Promise<{ email: string; name: string }> {
    await this.rateLimit.consume('console_setup_ip', ip ?? 'unknown');
    const input = parse(ConsoleSetupRequestSchema, body);
    const closed = () => this.closedError();
    if (await this.hasSuperAdmin()) throw closed();

    const noCode = !!this.openUntil();
    const doc = await this.setup.findOne({ _id: DOC_ID });
    this.assertSetupCode(doc, input.setupCode);
    const emailCodeHash = await this.checkEmailCode(doc, input.email, input.emailCode, ip);
    await this.assertEmailFree(input.email);

    // Claim setup atomically: two people submitting at once can't both become Console Admin, and
    // the one-time code can't be used twice. The one-time code's hash must still match, and,
    // after the no-code window, the setup code's too.
    const claimed = await this.setup.findOneAndUpdate(
      {
        _id: DOC_ID,
        usedAt: null,
        'verify.codeHash': emailCodeHash,
        ...(noCode ? {} : { codeHash: doc!.codeHash }),
      },
      { $set: { usedAt: new Date(), usedBy: input.email, codeHash: null, verify: null } },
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
      metadata: {
        role: 'owner',
        via: 'console_setup_page',
        withCode: !noCode,
        oneTimeCode: true,
      },
      ip,
    });
    this.log.log(`First Console Admin created on the console setup page: ${input.email}`);
    return { email: input.email, name: input.name };
  }
}
