import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import QRCode from 'qrcode';
import type { Redis } from 'ioredis';
import {
  CONSOLE_TENANT_SLUG,
  ONE_TIME_CODE_MAX_ATTEMPTS,
  ONE_TIME_CODE_MINUTES,
  ONE_TIME_CODE_RESEND_SECONDS,
  type EmailCodeStatus,
  type MfaChallenge,
  type MfaStatus,
  type OneTimeCodeSent,
  type RecoveryCodes,
  type TenantRole,
  type TotpSetup,
} from '@sampledge/contracts';
import { MailerService } from '../mail/mailer.service.js';
import {
  maskEmail,
  newOneTimeCode,
  oneTimeCodeHash,
  oneTimeCodeMail,
  sameOneTimeHash,
} from './one-time-code.js';
import { AppError, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { IdentitySession, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { AuditService } from '../audit/audit.service.js';
import { BrandingService } from '../branding/branding.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SessionService } from './session.service.js';
import {
  newRecoveryCodes,
  newTotpSecret,
  normalizeRecoveryCode,
  otpauthUrl,
  verifyTotp,
} from './totp.js';
import { AppSwitches } from '../system/app-switches.service.js';

const CHALLENGE_TTL_S = 300;
const MAX_ATTEMPTS = 5;
const hash = (s: string) => createHash('sha256').update(s).digest('base64url');

export interface PendingLogin {
  tenantId: string;
  userId: string;
  role: TenantRole;
  workspaceId: string;
  device: { deviceId: string; name: string; platform: string };
  /** "Remember me" from the password step; false gives a short session. */
  remember?: boolean;
  /** The first step was a Sampledge account, not a password. */
  idp?: IdentitySession;
  attempts: number;
  /** 'email': the second step is a 6-digit code emailed to the account (console accounts). */
  kind?: 'totp' | 'email';
  codeHash?: string;
  sentAt?: number;
  sends?: number;
}

/** Most codes one email sign-in may send (the first plus resends). */
const MAX_EMAIL_SENDS = 4;
const EMAIL_CODE_TTL_S = ONE_TIME_CODE_MINUTES * 60;

/**
 * TOTP two-step verification. Login with a password stops at a challenge; the session is
 * issued only after a valid authenticator or recovery code. Codes are single use.
 */
@Injectable()
export class MfaService {
  private readonly log = new Logger('MfaService');
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly sessions: SessionService,
    private readonly switches: AppSwitches,
    @Optional() private readonly platformAdmins?: PlatformAdmins,
    @Optional() private readonly mailer?: MailerService,
  ) {}

  enabled(u: UserDoc): boolean {
    return !!u.mfa?.enabledAt && !!u.mfa.totpSecret;
  }

  /** Email sign-in codes are on (console accounts only; the authenticator wins when on too). */
  emailEnabled(u: UserDoc): boolean {
    return !!u.emailCodeSignIn?.enabledAt;
  }

  /**
   * Emails a one-time code. When email can't be sent the code goes to the API log, so the server
   * owner can still get in (the same fallback as the console setup page).
   */
  private async sendCode(
    tenantId: string,
    to: { name: string; email: string },
    code: string,
    purpose: 'sign-in' | 'setup',
  ): Promise<OneTimeCodeSent['sentTo']> {
    try {
      if (this.mailer && (await this.mailer.enabled(tenantId))) {
        await this.mailer.send(
          tenantId,
          oneTimeCodeMail({ to, code, purpose, minutes: ONE_TIME_CODE_MINUTES }),
          { category: 'sign_in_code' },
        );
        return 'email';
      }
    } catch (e) {
      this.log.warn(`One-time code email failed, printing it here: ${String(e)}`);
    }
    this.log.warn(
      `\n\n  SampConnect Console sign-in code for ${to.email}: ${code}\n` +
        `  (Email couldn't be sent, so the code is printed here. It works once, for ${ONE_TIME_CODE_MINUTES} minutes.)\n`,
    );
    return 'log';
  }

  // ---------- login ----------

  async challenge(p: Omit<PendingLogin, 'attempts'>): Promise<MfaChallenge> {
    const id = randomBytes(24).toString('base64url');
    await this.redis.set(
      `mfa:ch:${id}`,
      JSON.stringify({ ...p, attempts: 0 }),
      'EX',
      CHALLENGE_TTL_S,
    );
    return {
      mfaRequired: true,
      challengeId: id,
      methods: ['totp', 'recovery'],
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_S * 1000).toISOString(),
    };
  }

  /** Sign-in step 2 by email: a 6-digit code to the account's own address. */
  async emailChallenge(
    p: Omit<PendingLogin, 'attempts' | 'kind' | 'codeHash' | 'sentAt' | 'sends'>,
    user: UserDoc,
  ): Promise<MfaChallenge> {
    await this.rateLimit.consume('email_code_send', `${p.tenantId}:${p.userId}`);
    const id = randomBytes(24).toString('base64url');
    const code = newOneTimeCode();
    const now = Date.now();
    const pending: PendingLogin = {
      ...p,
      attempts: 0,
      kind: 'email',
      codeHash: oneTimeCodeHash(`sign-in:${id}`, code),
      sentAt: now,
      sends: 1,
    };
    await this.redis.set(`mfa:ch:${id}`, JSON.stringify(pending), 'EX', EMAIL_CODE_TTL_S);
    const sentTo = await this.sendCode(
      p.tenantId,
      { name: user.displayName, email: user.email },
      code,
      'sign-in',
    );
    return {
      mfaRequired: true,
      challengeId: id,
      methods: ['email'],
      expiresAt: new Date(now + EMAIL_CODE_TTL_S * 1000).toISOString(),
      sent: {
        sentTo,
        email: maskEmail(user.email),
        expiresAt: new Date(now + EMAIL_CODE_TTL_S * 1000).toISOString(),
        resendAfter: new Date(now + ONE_TIME_CODE_RESEND_SECONDS * 1000).toISOString(),
      },
    };
  }

  /** "Send a new code" on an email sign-in: replaces the code and restarts its time. */
  async resendEmailCode(challengeId: string, ip: string | null): Promise<MfaChallenge> {
    await this.rateLimit.consume('login_ip', ip ?? 'unknown');
    const key = `mfa:ch:${challengeId}`;
    const raw = await this.redis.get(key);
    const expired = () =>
      new AppError('UNAUTHENTICATED', 'This sign-in expired. Enter your password again.');
    if (!raw) throw expired();
    const p = JSON.parse(raw) as PendingLogin;
    await this.switches.assertSignIn(p.tenantId);
    if (p.kind !== 'email') throw new AppError('CONFLICT', 'This sign-in doesn’t use email codes');
    const user = await this.db.for(p.tenantId).users.findOne({ _id: p.userId });
    if (!user || user.status !== 'active' || !this.emailEnabled(user)) {
      await this.redis.del(key);
      throw expired();
    }
    const now = Date.now();
    const wait = (p.sentAt ?? 0) + ONE_TIME_CODE_RESEND_SECONDS * 1000;
    if (wait > now)
      throw new AppError(
        'RATE_LIMITED',
        `Wait ${Math.ceil((wait - now) / 1000)} seconds before asking for a new code.`,
        { reason: 'code_resend_wait' },
        wait - now,
      );
    if ((p.sends ?? 1) >= MAX_EMAIL_SENDS) {
      await this.redis.del(key);
      throw new AppError('UNAUTHENTICATED', 'Too many codes. Enter your password again.');
    }
    await this.rateLimit.consume('email_code_send', `${p.tenantId}:${p.userId}`);
    const code = newOneTimeCode();
    const next: PendingLogin = {
      ...p,
      attempts: 0,
      codeHash: oneTimeCodeHash(`sign-in:${challengeId}`, code),
      sentAt: now,
      sends: (p.sends ?? 1) + 1,
    };
    await this.redis.set(key, JSON.stringify(next), 'EX', EMAIL_CODE_TTL_S);
    const sentTo = await this.sendCode(
      p.tenantId,
      { name: user.displayName, email: user.email },
      code,
      'sign-in',
    );
    const expiresAt = new Date(now + EMAIL_CODE_TTL_S * 1000).toISOString();
    return {
      mfaRequired: true,
      challengeId,
      methods: ['email'],
      expiresAt,
      sent: {
        sentTo,
        email: maskEmail(user.email),
        expiresAt,
        resendAfter: new Date(now + ONE_TIME_CODE_RESEND_SECONDS * 1000).toISOString(),
      },
    };
  }

  /** Checks the code for a pending login. Returns the login to finish, or throws. */
  async verifyChallenge(challengeId: string, code: string): Promise<PendingLogin> {
    const key = `mfa:ch:${challengeId}`;
    const raw = await this.redis.get(key);
    if (!raw)
      throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Enter your password again.');
    const p = JSON.parse(raw) as PendingLogin;
    await this.switches.assertSignIn(p.tenantId);
    await this.rateLimit.consume('mfa', `${p.tenantId}:${p.userId}`);
    const user = await this.db.for(p.tenantId).users.findOne({ _id: p.userId });
    const email = p.kind === 'email';
    if (
      !user ||
      user.status !== 'active' ||
      !(email ? this.emailEnabled(user) : this.enabled(user))
    ) {
      await this.redis.del(key);
      throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Enter your password again.');
    }
    const digits = code.replace(/[\s-]/g, '');
    const method = email
      ? p.codeHash &&
        /^\d{6}$/.test(digits) &&
        sameOneTimeHash(p.codeHash, oneTimeCodeHash(`sign-in:${challengeId}`, digits))
        ? ('email' as const)
        : null
      : await this.check(p.tenantId, user, code);
    if (!method) {
      p.attempts += 1;
      if (p.attempts >= MAX_ATTEMPTS) await this.redis.del(key);
      else await this.redis.set(key, JSON.stringify(p), 'KEEPTTL');
      await this.audit.record({
        tenantId: p.tenantId,
        actorId: p.userId,
        action: email ? 'auth.email_code_failed' : 'auth.mfa_failed',
        metadata: { attempts: p.attempts },
      });
      throw new AppError(
        'UNAUTHENTICATED',
        p.attempts >= MAX_ATTEMPTS
          ? 'Too many wrong codes. Enter your password again.'
          : email
            ? 'That code didn’t work. Check the newest email from SampConnect and try again.'
            : 'That code didn’t work. Check your authenticator app and try again.',
      );
    }
    // Single use: a second request with the same challenge finds nothing.
    if ((await this.redis.del(key)) === 0)
      throw new AppError('UNAUTHENTICATED', 'This sign-in expired. Enter your password again.');
    if (method === 'recovery')
      await this.audit.record({
        tenantId: p.tenantId,
        actorId: p.userId,
        action: 'auth.mfa_recovery_code_used',
        metadata: { left: (user.mfa?.recoveryCodeHashes.length ?? 1) - 1 },
      });
    return p;
  }

  /** A TOTP code (not replayed) or an unused recovery code. Consumes what it accepts. */
  private async check(
    tenantId: string,
    user: UserDoc,
    code: string,
  ): Promise<'totp' | 'recovery' | null> {
    const t = this.db.for(tenantId);
    const digits = code.replace(/\s/g, '');
    if (/^\d{6}$/.test(digits)) {
      const step = verifyTotp(decryptSecret(user.mfa!.totpSecret!), digits);
      if (step === null) return null;
      const r = await t.users.updateOne(
        { _id: user._id, 'mfa.lastStep': { $lt: step } },
        { $set: { 'mfa.lastStep': step } },
      );
      return r.modifiedCount === 1 ? 'totp' : null;
    }
    const h = hash(normalizeRecoveryCode(code));
    const r = await t.users.updateOne(
      { _id: user._id, 'mfa.recoveryCodeHashes': h },
      { $pull: { 'mfa.recoveryCodeHashes': h } },
    );
    return r.modifiedCount === 1 ? 'recovery' : null;
  }

  // ---------- settings (signed in) ----------

  async status(ctx: TenantContext): Promise<MfaStatus> {
    const u = await this.user(ctx);
    return {
      enabled: this.enabled(u),
      enabledAt: u.mfa?.enabledAt?.toISOString() ?? null,
      recoveryCodesLeft: this.enabled(u) ? (u.mfa?.recoveryCodeHashes.length ?? 0) : 0,
      pending: !!u.mfa?.pendingSecret,
      ...(await this.rule(ctx)),
    };
  }

  /** The workspace's two-step rule as it applies to this session (docs/sign-in.md). */
  private async rule(ctx: TenantContext): Promise<Pick<MfaStatus, 'required' | 'requiredFrom'>> {
    const p = await this.sessions.sessionPolicy(ctx.tenantId);
    if (!p.requireTwoStep || (await this.sessions.twoStepExempt(ctx))) return {};
    return { required: true, requiredFrom: p.twoStepDueAt ?? null };
  }

  /**
   * Before the rule is turned on: whoever turns it on already uses it, so the workspace never
   * depends on an owner who can't get in. SampConnect's own console never forces two-step.
   */
  async assertMayRequire(ctx: TenantContext): Promise<void> {
    const t = await this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { slug: 1 } });
    if (t?.slug === CONSOLE_TENANT_SLUG)
      throw new AppError('FORBIDDEN', 'Two-step verification stays optional for console accounts.');
    if (this.enabled(await this.user(ctx)) || (await this.sessions.twoStepExempt(ctx))) return;
    throw new AppError(
      'CONFLICT',
      'Turn on two-step verification for your own account first (Settings → Security).',
      { reason: 'own_two_step_off' },
    );
  }

  async setup(ctx: TenantContext): Promise<TotpSetup> {
    const u = await this.user(ctx);
    if (this.enabled(u))
      throw new AppError('CONFLICT', 'Two-step verification is already on. Turn it off first.');
    const secret = newTotpSecret();
    await this.db.for(ctx.tenantId).users.updateOne(
      { _id: u._id },
      {
        $set: {
          mfa: {
            totpSecret: null,
            pendingSecret: encryptSecret(secret),
            enabledAt: null,
            recoveryCodeHashes: [],
            lastStep: 0,
          },
        },
      },
    );
    const tenant = await this.db.tenants.findOne({ _id: ctx.tenantId });
    const url = otpauthUrl(
      secret,
      `${BrandingService.displayName(tenant)} (${tenant?.name ?? 'Connect'})`,
      u.email,
    );
    // Dark modules on a white quiet zone: scanners need the contrast in every theme.
    const qrSvg = await QRCode.toString(url, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: { dark: '#0b1220', light: '#ffffff' },
    });
    return { secret, otpauthUrl: url, qrSvg };
  }

  async enable(ctx: TenantContext, code: string): Promise<RecoveryCodes> {
    await this.rateLimit.consume('mfa', `${ctx.tenantId}:${ctx.userId}`);
    const u = await this.user(ctx);
    if (!u.mfa?.pendingSecret) throw new AppError('CONFLICT', 'Start setup first');
    const secret = decryptSecret(u.mfa.pendingSecret);
    const step = verifyTotp(secret, code);
    if (step === null)
      throw new AppError(
        'VALIDATION_FAILED',
        'That code didn’t match. Check the time on your phone and try the newest code.',
      );
    const codes = newRecoveryCodes();
    await this.db.for(ctx.tenantId).users.updateOne(
      { _id: u._id },
      {
        $set: {
          mfa: {
            totpSecret: u.mfa.pendingSecret,
            pendingSecret: null,
            enabledAt: new Date(),
            recoveryCodeHashes: codes.map((c) => hash(normalizeRecoveryCode(c))),
            lastStep: step,
          },
        },
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.mfa_enabled',
      target: { type: 'user', id: ctx.userId },
    });
    this.platformAdmins?.forget(ctx.tenantId, ctx.userId);
    await this.sessions.invalidateMember(ctx.tenantId, ctx.userId);
    return { recoveryCodes: codes };
  }

  async disable(ctx: TenantContext, password: string, code: string): Promise<MfaStatus> {
    await this.rateLimit.consume('mfa', `${ctx.tenantId}:${ctx.userId}`);
    const u = await this.user(ctx);
    if (!this.enabled(u)) return this.status(ctx);
    if ((await this.rule(ctx)).required)
      throw new AppError(
        'CONFLICT',
        'Your workspace requires two-step verification, so it can’t be turned off.',
      );
    const ok = await argon2.verify(u.passwordHash, password);
    if (!ok || !(await this.check(ctx.tenantId, u, code)))
      throw new AppError('VALIDATION_FAILED', 'Your password or code is not correct');
    await this.db.for(ctx.tenantId).users.updateOne({ _id: u._id }, { $set: { mfa: null } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.mfa_disabled',
      target: { type: 'user', id: ctx.userId },
    });
    this.platformAdmins?.forget(ctx.tenantId, ctx.userId);
    await this.sessions.invalidateMember(ctx.tenantId, ctx.userId);
    return this.status(ctx);
  }

  async regenerateRecoveryCodes(ctx: TenantContext, code: string): Promise<RecoveryCodes> {
    await this.rateLimit.consume('mfa', `${ctx.tenantId}:${ctx.userId}`);
    const u = await this.user(ctx);
    if (!this.enabled(u)) throw new AppError('CONFLICT', 'Two-step verification is off');
    if ((await this.check(ctx.tenantId, u, code)) !== 'totp')
      throw new AppError('VALIDATION_FAILED', 'Enter a current code from your authenticator app');
    const codes = newRecoveryCodes();
    await this.db
      .for(ctx.tenantId)
      .users.updateOne(
        { _id: u._id },
        { $set: { 'mfa.recoveryCodeHashes': codes.map((c) => hash(normalizeRecoveryCode(c))) } },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.mfa_recovery_codes_regenerated',
      target: { type: 'user', id: ctx.userId },
    });
    return { recoveryCodes: codes };
  }

  // ---------- email sign-in codes (console accounts, signed in) ----------

  private async assertConsole(ctx: TenantContext): Promise<void> {
    const t = await this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { slug: 1 } });
    if (t?.slug !== CONSOLE_TENANT_SLUG)
      throw new AppError('FORBIDDEN', 'Email sign-in codes are for console accounts');
  }

  async emailCodeStatus(ctx: TenantContext): Promise<EmailCodeStatus> {
    await this.assertConsole(ctx);
    const u = await this.user(ctx);
    return {
      enabled: this.emailEnabled(u),
      emailReady: !!this.mailer && (await this.mailer.enabled(ctx.tenantId).catch(() => false)),
      authenticatorOn: this.enabled(u),
    };
  }

  /**
   * Turning email codes on first proves the inbox gets them: a code goes to your email (never
   * to the log here: if email can't be sent, it can't be turned on).
   */
  async emailCodeStart(ctx: TenantContext): Promise<OneTimeCodeSent> {
    await this.assertConsole(ctx);
    const u = await this.user(ctx);
    if (this.emailEnabled(u)) throw new AppError('CONFLICT', 'Email sign-in codes are already on');
    if (!this.mailer || !(await this.mailer.enabled(ctx.tenantId)))
      throw new AppError(
        'CONFLICT',
        'Email isn’t set up on this server yet. Set it up in Platform configuration → Email (SMTP) first.',
        { reason: 'email_not_ready' },
      );
    const key = `mfa:email-on:${ctx.tenantId}:${ctx.userId}`;
    const prev = await this.redis.get(key);
    const now = Date.now();
    const wait = prev
      ? (JSON.parse(prev) as { sentAt: number }).sentAt + ONE_TIME_CODE_RESEND_SECONDS * 1000
      : 0;
    if (wait > now)
      throw new AppError(
        'RATE_LIMITED',
        `Wait ${Math.ceil((wait - now) / 1000)} seconds before asking for a new code.`,
        { reason: 'code_resend_wait' },
        wait - now,
      );
    await this.rateLimit.consume('email_code_send', `${ctx.tenantId}:${ctx.userId}`);
    const code = newOneTimeCode();
    try {
      await this.mailer.send(
        ctx.tenantId,
        oneTimeCodeMail({
          to: { name: u.displayName, email: u.email },
          code,
          purpose: 'sign-in',
          minutes: ONE_TIME_CODE_MINUTES,
        }),
        { category: 'sign_in_code', userId: ctx.userId },
      );
    } catch (e) {
      throw new AppError('UNAVAILABLE', `The email couldn’t be sent: ${(e as Error).message}`, {
        reason: 'email_failed',
      });
    }
    await this.redis.set(
      key,
      JSON.stringify({
        codeHash: oneTimeCodeHash(`email-on:${ctx.userId}`, code),
        attempts: 0,
        sentAt: now,
      }),
      'EX',
      EMAIL_CODE_TTL_S,
    );
    return {
      sentTo: 'email',
      email: u.email,
      expiresAt: new Date(now + EMAIL_CODE_TTL_S * 1000).toISOString(),
      resendAfter: new Date(now + ONE_TIME_CODE_RESEND_SECONDS * 1000).toISOString(),
    };
  }

  async emailCodeEnable(ctx: TenantContext, code: string): Promise<EmailCodeStatus> {
    await this.assertConsole(ctx);
    await this.rateLimit.consume('mfa', `${ctx.tenantId}:${ctx.userId}`);
    const key = `mfa:email-on:${ctx.tenantId}:${ctx.userId}`;
    const raw = await this.redis.get(key);
    if (!raw) throw new AppError('VALIDATION_FAILED', 'That code has run out. Send a new code.');
    const s = JSON.parse(raw) as { codeHash: string; attempts: number; sentAt: number };
    if (!sameOneTimeHash(s.codeHash, oneTimeCodeHash(`email-on:${ctx.userId}`, code))) {
      s.attempts += 1;
      if (s.attempts >= ONE_TIME_CODE_MAX_ATTEMPTS) await this.redis.del(key);
      else await this.redis.set(key, JSON.stringify(s), 'KEEPTTL');
      throw new AppError(
        'VALIDATION_FAILED',
        s.attempts >= ONE_TIME_CODE_MAX_ATTEMPTS
          ? 'Too many wrong codes. Send a new code.'
          : 'That code isn’t right. Check the newest email from SampConnect.',
      );
    }
    // Single use.
    if ((await this.redis.del(key)) === 0)
      throw new AppError('VALIDATION_FAILED', 'That code has run out. Send a new code.');
    await this.db
      .for(ctx.tenantId)
      .users.updateOne(
        { _id: ctx.userId },
        { $set: { emailCodeSignIn: { enabledAt: new Date() } } },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.email_code_enabled',
      target: { type: 'user', id: ctx.userId },
    });
    return this.emailCodeStatus(ctx);
  }

  async emailCodeDisable(ctx: TenantContext, password: string): Promise<EmailCodeStatus> {
    await this.assertConsole(ctx);
    await this.rateLimit.consume('mfa', `${ctx.tenantId}:${ctx.userId}`);
    const u = await this.user(ctx);
    if (!this.emailEnabled(u)) return this.emailCodeStatus(ctx);
    if (!(await argon2.verify(u.passwordHash, password)))
      throw new AppError('VALIDATION_FAILED', 'Your password is not correct');
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: u._id }, { $set: { emailCodeSignIn: null } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.email_code_disabled',
      target: { type: 'user', id: ctx.userId },
    });
    return this.emailCodeStatus(ctx);
  }

  /** Admin reset for a person who lost their phone and codes. */
  async adminReset(ctx: TenantContext, userId: string) {
    const t = this.db.for(ctx.tenantId);
    const r = await t.users.updateOne({ _id: userId }, { $set: { mfa: null } });
    if (r.matchedCount === 0) throw notFound('User');
    await this.sessions.invalidateMember(ctx.tenantId, userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.mfa_reset_by_admin',
      target: { type: 'user', id: userId },
    });
  }

  private async user(ctx: TenantContext) {
    const u = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    if (!u) throw notFound('User');
    return u;
  }
}
