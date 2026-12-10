import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import argon2 from 'argon2';
import { Redis } from 'ioredis';
import {
  ForgotPasswordRequestSchema,
  NETWORK_TENANT_SLUG,
  ResetPasswordRequestSchema,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { MailerService } from '../mail/mailer.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { passwordLoginAllowed } from './sso-settings.js';
import { SessionService } from './session.service.js';
import { ARGON2_OPTIONS, type RequestMeta } from './auth.service.js';

/** Reset links work for 30 minutes and only once. */
const TTL_SECONDS = 30 * 60;
const key = (tokenHash: string) => `pwreset:${tokenHash}`;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

interface Pending {
  tenantId: string;
  userId: string;
  /** passwordChangedAt when the link was sent: a newer password makes the link stale. */
  stamp: number;
}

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
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Optional() private readonly realtime?: RealtimePublisher,
  ) {}

  async forgot(input: unknown, meta: RequestMeta): Promise<{ accepted: true }> {
    const req = parse(ForgotPasswordRequestSchema, input);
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

    const token = randomBytes(32).toString('base64url');
    const pending: Pending = {
      tenantId: tenant._id,
      userId: user._id,
      stamp: user.passwordChangedAt?.getTime() ?? 0,
    };
    await this.redis.set(key(sha256(token)), JSON.stringify(pending), 'EX', TTL_SECONDS);
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const workspace = tenant.slug === NETWORK_TENANT_SLUG ? '' : `&w=${tenant.slug}`;
    const link = `${base}/reset-password#token=${token}${workspace}`;
    const where = tenant.slug === NETWORK_TENANT_SLUG ? 'SampConnect' : tenant.name;
    try {
      await this.mailer.send(tenant._id, {
        to: { name: user.displayName, email: user.email },
        subject: 'Reset your SampConnect password',
        text:
          `Hi ${user.displayName},\n\nSomeone (hopefully you) asked to reset your password for ${where}.\n` +
          `Open this link within 30 minutes to choose a new one:\n\n${link}\n\n` +
          `If you didn't ask, ignore this email. Your password stays the same.\n`,
        html: resetEmailHtml(user.displayName, where, link),
      });
    } catch (e) {
      // Same answer either way (no account enumeration); admins see SMTP problems in the logs.
      this.log.warn(`Password reset email for tenant ${tenant._id} failed: ${String(e)}`);
    }
    await this.audit.record({
      tenantId: tenant._id,
      actorId: user._id,
      action: 'auth.password_reset_requested',
      target: { type: 'user', id: user._id },
      ...meta,
    });
    return { accepted: true };
  }

  /**
   * A new client's owner (created by SampConnect in the console): a one-time "set your
   * password" link, valid for `days`, emailed when email is set up. The link is also returned
   * so the console can copy it when email isn't configured.
   */
  async welcome(
    tenantId: string,
    userId: string,
    opts: { invitedBy: string; send: boolean; days?: number },
  ): Promise<{ link: string; expiresAt: Date; emailed: boolean }> {
    const tenant = await this.db.tenants.findOne({ _id: tenantId });
    const user = await this.db.for(tenantId).users.findOne({ _id: userId });
    if (!tenant || !user) throw new AppError('NOT_FOUND', 'Owner not found');
    const ttl = (opts.days ?? 7) * 86_400;
    const token = randomBytes(32).toString('base64url');
    const pending: Pending = {
      tenantId,
      userId,
      stamp: user.passwordChangedAt?.getTime() ?? 0,
    };
    await this.redis.set(key(sha256(token)), JSON.stringify(pending), 'EX', ttl);
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    const link = `${base}/reset-password#token=${token}&w=${tenant.slug}&welcome=1`;
    let emailed = false;
    if (opts.send) {
      try {
        await this.mailer.send(tenant._id, {
          to: { name: user.displayName, email: user.email },
          subject: `Your SampConnect workspace for ${tenant.name} is ready`,
          text:
            `Hi ${user.displayName},\n\n${opts.invitedBy} at SampConnect has set up ${tenant.name} ` +
            `for you. You are the workspace owner.\n\nChoose your password to get started ` +
            `(this link works for ${opts.days ?? 7} days):\n\n${link}\n\n` +
            `Workspace: ${tenant.slug}\nEmail: ${user.email}\n`,
          html: resetEmailHtml(user.displayName, tenant.name, link),
        });
        emailed = true;
      } catch (e) {
        this.log.warn(`Welcome email for tenant ${tenant._id} failed: ${String(e)}`);
      }
    }
    return { link, expiresAt: new Date(Date.now() + ttl * 1000), emailed };
  }

  /** Sets the new password and signs every device out. Returns the workspace to sign in to. */
  async reset(input: unknown, meta: RequestMeta): Promise<{ tenantSlug: string; email: string }> {
    const req = parse(ResetPasswordRequestSchema, input);
    await this.rateLimit.consume('password_reset_ip', meta.ip ?? 'unknown');
    const k = key(sha256(req.token));
    const raw = await this.redis.getdel(k);
    const expired = new AppError(
      'NOT_FOUND',
      'This reset link has expired or was already used. Ask for a new one.',
    );
    if (!raw) throw expired;
    const p = JSON.parse(raw) as Pending;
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

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

function resetEmailHtml(name: string, where: string, link: string) {
  return `<!doctype html><html><body style="margin:0;background:#F6F8FC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,.08)">
<tr><td style="height:6px;background:linear-gradient(90deg,#3B82F6,#7C3AED,#F59E0B)"></td></tr>
<tr><td style="padding:28px 28px 8px"><div style="font-size:18px;font-weight:700">Samp<span style="color:#64748B">Connect</span></div></td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.55">
<p>Hi ${esc(name)},</p>
<p>Someone (hopefully you) asked to reset your password for <b>${esc(where)}</b>. The link works for 30 minutes, once.</p>
<p style="text-align:center;margin:28px 0"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:linear-gradient(135deg,#3B82F6,#7C3AED);color:#fff;font-weight:600;text-decoration:none">Choose a new password</a></p>
<p style="color:#64748B;font-size:13px">If you didn't ask, ignore this email. Your password stays the same.</p>
</td></tr><tr><td style="padding:16px 28px 28px;color:#94A3B8;font-size:12px">SampConnect</td></tr></table>
</td></tr></table></body></html>`;
}
