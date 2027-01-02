import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import argon2 from 'argon2';
import { Redis } from 'ioredis';
import {
  ForgotPasswordRequestSchema,
  CONSOLE_TENANT_SLUG,
  NETWORK_TENANT_SLUG,
  ResetPasswordRequestSchema,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantDoc, UserDoc } from '../database/documents.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { passwordMail } from '../mail/account-mail.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { MailerService } from '../mail/mailer.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { passwordLoginAllowed } from './sso-settings.js';
import { assertPasswordAllowed } from './password-policy.js';
import { SessionService } from './session.service.js';
import { ARGON2_OPTIONS, type RequestMeta } from './auth.service.js';
import { AppSwitches } from '../system/app-switches.service.js';

/** Reset links work for 30 minutes and only once. */
const TTL_SECONDS = 30 * 60;
const key = (tokenHash: string) => `pwreset:${tokenHash}`;
const voidKey = (tenantId: string) => `pwreset-void:${tenantId}`;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

interface Pending {
  tenantId: string;
  userId: string;
  /** passwordChangedAt when the link was sent: a newer password makes the link stale. */
  stamp: number;
  /** When it was sent: a lockdown since then makes the link stale. */
  at?: number;
}

const parsePending = (raw: string | null) => (raw ? (JSON.parse(raw) as Pending) : null);

/**
 * Self-service "Forgot password": a one-time link by email. Tokens live in Redis (hashed, with a
 * TTL), so nothing new is stored in Mongo. The answer never says whether an account exists.
 */
@Injectable()
export class PasswordResetService {
  private readonly log = new Logger(PasswordResetService.name);
  constructor(
    private readonly db: TenantDb,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly mailer: MailerService,
    private readonly settings: IntegrationSettingsService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly mails: AccountMailService,
    private readonly invitations: InvitationsService,
    private readonly switches: AppSwitches,
    @Optional() private readonly realtime?: RealtimePublisher,
  ) {}

  async forgot(input: unknown, meta: RequestMeta): Promise<{ accepted: true }> {
    const req = parse(ForgotPasswordRequestSchema, input);
    // Said to everybody the same way, so it tells nobody whether an account exists.
    if (this.switches.isOff('application') && req.tenantSlug !== CONSOLE_TENANT_SLUG)
      throw this.switches.refusal('application');
    await this.rateLimit.consume('password_reset_ip', meta.ip ?? 'unknown');
    await this.rateLimit.consume('password_reset_account', `${req.tenantSlug}:${req.email}`);
    const tenant = await this.db.tenants.findOne({ slug: req.tenantSlug, status: 'active' });
    const t = tenant ? this.db.for(tenant._id) : null;
    const user = t ? await t.users.findOne({ email: req.email, status: 'active' }) : null;
    const membership = user && t ? await t.memberships.findOne({ userId: user._id }) : null;
    if (!tenant || !user || !membership) return { accepted: true };
    // Workspaces that only allow single sign-on have no passwords to reset.
    if (!(await passwordLoginAllowed(this.settings, tenant._id, membership.role)))
      return { accepted: true };

    // Never activated: they need their invitation, which also confirms the address.
    if (user.pendingInvite) {
      void this.invitations
        .resend(tenant._id, user._id, null, meta.ip ?? null)
        .catch((e: Error) => this.log.warn(`Invitation for a forgotten password: ${e.message}`));
      return { accepted: true };
    }
    await this.sendLink(tenant, user);
    await this.audit.record({
      tenantId: tenant._id,
      actorId: user._id,
      action: 'auth.password_reset_requested',
      target: { type: 'user', id: user._id },
      ...meta,
    });
    return { accepted: true };
  }

  /** Every reset link already sent for this organization stops working (lockdown). */
  async voidLinks(tenantId: string) {
    await this.redis.set(voidKey(tenantId), String(Date.now()), 'EX', TTL_SECONDS);
  }

  /** Emails a one-time reset link. Answers whether the mail server accepted it. */
  async sendLink(tenant: TenantDoc, user: UserDoc): Promise<boolean> {
    const token = randomBytes(32).toString('base64url');
    const pending: Pending = {
      tenantId: tenant._id,
      userId: user._id,
      stamp: user.passwordChangedAt?.getTime() ?? 0,
      at: Date.now(),
    };
    await this.redis.set(key(sha256(token)), JSON.stringify(pending), 'EX', TTL_SECONDS);
    const workspace = tenant.slug === NETWORK_TENANT_SLUG ? '' : `&w=${tenant.slug}`;
    const d = await this.mailer.deliver(
      tenant._id,
      passwordMail({
        to: { name: user.displayName, email: user.email },
        brand: await this.mails.brand(tenant),
        first: !!user.passwordUnset,
        link: `${this.mails.webBase}/reset-password#token=${token}${workspace}`,
        minutes: TTL_SECONDS / 60,
      }),
      {
        category: user.passwordUnset ? 'password_setup' : 'password_reset',
        userId: user._id,
        retry: true,
        validUntil: new Date(Date.now() + TTL_SECONDS * 1000),
      },
    );
    return d.status === 'sent';
  }

  /** Sets the new password and signs every device out. Returns the workspace to sign in to. */
  async reset(input: unknown, meta: RequestMeta): Promise<{ tenantSlug: string; email: string }> {
    const req = parse(ResetPasswordRequestSchema, input);
    await this.rateLimit.consume('password_reset_ip', meta.ip ?? 'unknown');
    const k = key(sha256(req.token));
    const early = parsePending(await this.redis.get(k));
    if (early) await this.switches.assertSpace(early.tenantId);
    // Before the link is used up, so a refused password can be corrected.
    if (early) await assertPasswordAllowed(this.db, req.newPassword);
    const raw = await this.redis.getdel(k);
    const expired = new AppError(
      'NOT_FOUND',
      'This reset link has expired or was already used. Ask for a new one.',
    );
    if (!raw) throw expired;
    const p = JSON.parse(raw) as Pending;
    if (Number((await this.redis.get(voidKey(p.tenantId))) ?? 0) >= (p.at ?? 0)) throw expired;
    const t = this.db.for(p.tenantId);
    const [tenant, user] = await Promise.all([
      this.db.tenants.findOne({ _id: p.tenantId, status: 'active' }),
      t.users.findOne({ _id: p.userId, status: 'active' }),
    ]);
    if (!tenant || !user || (user.passwordChangedAt?.getTime() ?? 0) !== p.stamp) throw expired;
    await t.users.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash: await argon2.hash(req.newPassword, ARGON2_OPTIONS),
          mustChangePassword: false,
          passwordUnset: false,
          emailVerifiedAt: new Date(),
          passwordChangedAt: new Date(),
        },
      },
    );
    const devices = await t.devices
      .find({ userId: user._id, revokedAt: null }, { projection: { _id: 1 } })
      .toArray();
    await this.sessions.revokeAllForUser(p.tenantId, user._id, 'password_reset_email');
    for (const d of devices) this.realtime?.disconnectSession(p.tenantId, user._id, d._id);
    await this.audit.record({
      tenantId: p.tenantId,
      actorId: user._id,
      action: 'auth.password_reset_by_email',
      target: { type: 'user', id: user._id },
      metadata: { signedOutDevices: devices.length },
      ...meta,
    });
    return { tenantSlug: tenant.slug, email: user.email };
  }
}
