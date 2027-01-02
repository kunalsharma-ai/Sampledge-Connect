import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppSwitches } from '../system/app-switches.service.js';
import { workspaceSignupPolicy } from '../platform/signup-policy.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import argon2 from 'argon2';
import { MongoServerError } from 'mongodb';
import {
  CONSOLE_TENANT_SLUG,
  type SignupOptions,
  dndActive,
  type UserStatus,
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  MfaVerifyRequestSchema,
  PASSWORD_CHANGE_REQUIRED,
  ResetMemberPasswordSchema,
  tenantCan,
  RegisterTenantRequestSchema,
  LOGIN_MESSAGES,
  NETWORK_TENANT_SLUG,
  type LoginFailureDetails,
  type LoginFailureReason,
  type LoginWorkspaceChoice,
  type LoginResponse,
  type PartnerProduct,
  type Session,
  type UserSummary,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { IdentitySession, MembershipDoc, UserDoc, TenantDoc } from '../database/documents.js';
import { AuditService } from '../audit/audit.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { MfaService } from './mfa.service.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { passwordLoginAllowed } from './sso-settings.js';
import { assertPasswordAllowed } from './password-policy.js';
import { activeHold, SessionService, SUSPENDED_MESSAGE } from './session.service.js';

/** OWASP-recommended argon2id parameters (m=19 MiB, t=2, p=1). */
export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

/**
 * A person as others see them. Pass `self` for the person's own sessions and profile.
 * Others never see "appear offline" (it reads as automatic), and when the person hides their
 * presence from the viewer (`showAvailability: false`) neither the manual availability nor the
 * quiet hours are given out (docs/presence.md).
 */
export function toUserSummary(
  u: UserDoc,
  role: UserSummary['role'],
  viewer: { self?: boolean; showAvailability?: boolean } = {},
): UserSummary {
  const status = u.userStatus ? statusOf(u) : null;
  const hideAvailability = !viewer.self && viewer.showAvailability === false;
  const shownStatus =
    status && !viewer.self && (hideAvailability || status.availability === 'offline')
      ? { ...status, availability: 'auto' as const }
      : status;
  return {
    userId: u._id,
    displayName: u.displayName,
    email: u.email,
    role,
    title: u.title,
    status: u.status,
    avatarUrl: u.avatarKey
      ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
      : (u.linkedAvatarUrl ?? null),
    department: u.department ?? null,
    phone: u.phone ?? null,
    country: u.country ?? null,
    bio: u.bio ?? null,
    timeZone: u.timeZone ?? null,
    ...(shownStatus ? { userStatus: shownStatus } : {}),
    ...(u.dndSchedule && !hideAvailability ? { dndSchedule: u.dndSchedule } : {}),
    ...(u.mood ? { mood: u.mood } : {}),
    ...(activeHold(u.hold)
      ? {
          hold: {
            ...u.hold!,
            at: u.hold!.at.toISOString(),
            until: u.hold!.until?.toISOString() ?? null,
          },
        }
      : {}),
    ...(u.removedAt ? { removedAt: u.removedAt.toISOString() } : {}),
  };
}

/** The stored status in contract shape, or null when cleared or expired. */
export function statusOf(u: Pick<UserDoc, 'userStatus'>, at = new Date()): UserStatus | null {
  const s = u.userStatus;
  if (!s || (s.expiresAt && s.expiresAt.getTime() <= at.getTime())) return null;
  return { ...s, expiresAt: s.expiresAt?.toISOString() ?? null };
}

/** Do-not-disturb right now: no push notifications or call rings by push. */
export function isDnd(u: Pick<UserDoc, 'userStatus' | 'dndSchedule'>, at = new Date()): boolean {
  return dndActive(statusOf(u, at), u.dndSchedule ?? null, at);
}

/** Loose email check: anything else typed is treated as a Connect ID. */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Spaces one email is checked in per sign-in (each costs a password hash check). */
const MAX_CANDIDATES = 6;

/** A failed sign-in with a reason every client turns into the same words (contracts/login.ts). */
export function loginFailure(reason: LoginFailureReason, workspaces?: LoginWorkspaceChoice[]) {
  const code =
    reason === 'choose_workspace'
      ? 'CONFLICT'
      : reason === 'account_deactivated' ||
          reason === 'account_suspended' ||
          reason === 'account_locked' ||
          reason === 'organization_suspended' ||
          reason === 'sso_required' ||
          reason === 'verification_required'
        ? 'FORBIDDEN'
        : 'UNAUTHENTICATED';
  const details: LoginFailureDetails = { reason, ...(workspaces ? { workspaces } : {}) };
  return new AppError(code, LOGIN_MESSAGES[reason], details);
}

/** For accounts whose owner still has to choose a password: a random one nobody knows. */
export const unusablePasswordHash = () =>
  argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS);

/** An account signed in on a device it was never used on (docs/sign-in.md → New device alert). */
export interface NewDeviceSignIn {
  tenant: TenantDoc;
  user: UserDoc;
  sessionId: string;
  deviceName: string;
  ip: string | null;
  at: Date;
}

@Injectable()
export class AuthService {
  private newDeviceListener: ((e: NewDeviceSignIn) => void) | null = null;
  /** Called after such a sign-in has finished. The alerts service listens. */
  onNewDevice(fn: (e: NewDeviceSignIn) => void) {
    this.newDeviceListener = fn;
  }

  /** Used to equalize timing when the account does not exist. */
  private dummyHash: Promise<string> = argon2.hash(
    'timing-equalizer-not-a-password',
    ARGON2_OPTIONS,
  );

  constructor(
    private readonly db: TenantDb,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly mfa: MfaService,
    private readonly settings: IntegrationSettingsService,
    private readonly switches: AppSwitches,
    @Optional() private readonly realtime?: RealtimePublisher,
    @Optional() @Inject(APP_CONFIG) private readonly cfg?: AppConfig,
  ) {}

  /** Public: whether /register may create a workspace (docs/console-admin.md → New clients). */
  async signupOptions(): Promise<SignupOptions> {
    return {
      workspaceSignup:
        !this.switches.isOff('registration') &&
        (await workspaceSignupPolicy(this.db, this.cfg)).open,
    };
  }

  async registerTenant(input: unknown, meta: RequestMeta): Promise<Session> {
    const req = parse(RegisterTenantRequestSchema, input);
    this.switches.assertRegistration();
    if (!(await workspaceSignupPolicy(this.db, this.cfg)).open)
      throw new AppError(
        'FORBIDDEN',
        'New workspaces are set up by the SampConnect team. Contact SampConnect to get started, or create a free personal account.',
      );
    await this.rateLimit.consume('register_ip', meta.ip ?? 'unknown');
    const p = await this.provisionTenant({
      slug: req.tenantSlug,
      name: req.organizationName,
      ownerEmail: req.ownerEmail,
      ownerName: req.ownerName,
      password: req.password,
      ownerPhone: req.ownerPhone ?? null,
      ownerCountry: req.ownerCountry ?? null,
      legalVersion: req.legalVersion,
    });
    try {
      const issued = await this.sessions.create({
        tenantId: p.tenant._id,
        userId: p.user._id,
        role: 'owner',
        device: req.device,
        method: 'password',
      });
      await this.audit.record({
        tenantId: p.tenant._id,
        actorId: p.user._id,
        action: 'tenant.created',
        target: { type: 'tenant', id: p.tenant._id },
        ...meta,
      });
      return {
        ...issued,
        user: toUserSummary(p.user, 'owner', { self: true }),
        tenant: { tenantId: p.tenant._id, slug: p.tenant.slug, name: p.tenant.name },
        workspaceId: p.workspaceId,
      };
    } catch (e) {
      await p.undo();
      throw e;
    }
  }

  /**
   * Creates an organization with its owner, default workspace and #general. Used by sign-up
   * and by Console Admins (docs/console-admin.md). `undo` removes it again.
   */
  async provisionTenant(input: {
    slug: string;
    name: string;
    ownerEmail: string;
    ownerName: string;
    password: string;
    ownerPhone?: string | null;
    ownerCountry?: string | null;
    legalVersion?: number;
  }): Promise<{
    tenant: TenantDoc;
    user: UserDoc;
    workspaceId: string;
    undo: () => Promise<void>;
  }> {
    const tenantId = newId();
    const now = new Date();
    const tenant: TenantDoc = {
      _id: tenantId,
      slug: input.slug,
      name: input.name,
      status: 'active',
      plan: 'trial',
      branding: null,
      dataPlacement: 'shared',
      createdAt: now,
    };
    try {
      await this.db.tenants.insertOne(tenant);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        throw new AppError('CONFLICT', 'That workspace URL is already taken');
      }
      throw e;
    }

    const t = this.db.for(tenantId);
    // No multi-document transaction on standalone deployments: compensate instead.
    const undo = async () => {
      await Promise.allSettled([
        t.users.deleteMany({}),
        t.workspaces.deleteMany({}),
        t.memberships.deleteMany({}),
        t.conversations.deleteMany({}),
        t.conversation_members.deleteMany({}),
        t.devices.deleteMany({}),
        this.db.tenants.deleteOne({ _id: tenantId }),
      ]);
    };
    try {
      const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
      const user = await t.users.insertOne({
        email: input.ownerEmail,
        passwordHash,
        displayName: input.ownerName,
        title: null,
        status: 'active',
        createdAt: now,
        phone: input.ownerPhone ?? null,
        country: input.ownerCountry ?? null,
        ...(input.legalVersion ? { legal: { version: input.legalVersion, at: now } } : {}),
      });
      const ws = await t.workspaces.insertOne({
        name: input.name,
        slug: 'main',
        isDefault: true,
        createdAt: now,
      });
      await t.memberships.insertOne({
        userId: user._id,
        workspaceId: ws._id,
        role: 'owner',
        createdAt: now,
      });
      const general = await t.conversations.insertOne({
        workspaceId: ws._id,
        kind: 'channel_public',
        name: 'general',
        topic: 'Company-wide announcements and conversation',
        createdBy: user._id,
        createdAt: now,
        archivedAt: null,
        lastChangeSequence: 0,
        lastMessageAt: null,
      });
      await t.conversation_members.insertOne({
        conversationId: general._id,
        userId: user._id,
        role: 'owner',
        joinedAt: now,
      });
      return { tenant, user, workspaceId: ws._id, undo };
    } catch (e) {
      await undo();
      throw e;
    }
  }

  async login(input: unknown, meta: RequestMeta): Promise<LoginResponse> {
    const req = parse(LoginRequestSchema, input);
    await this.rateLimit.consume('login_ip', meta.ip ?? 'unknown');
    // Failed attempts per identifier, whatever workspace was typed; a success clears them.
    const limitKey = req.email;
    await this.rateLimit.assertNotBlocked('login_account', limitKey);

    // Console accounts sign in only at /console, and only console accounts sign in there.
    const consoleId =
      (await this.db.tenants.findOne({ slug: CONSOLE_TENANT_SLUG }, { projection: { _id: 1 } }))
        ?._id ?? null;
    if (!req.console && this.switches.isOff('application'))
      throw this.switches.refusal('application');
    const found = await this.findAccount(
      req.console
        ? CONSOLE_TENANT_SLUG
        : req.tenantSlug === CONSOLE_TENANT_SLUG
          ? undefined
          : req.tenantSlug,
      req.email,
      req.password,
      req.console ? { only: consoleId ?? '-' } : { exclude: consoleId },
    );
    if (!found.ok) {
      if (found.penalize) await this.rateLimit.penalize('login_account', limitKey);
      for (const f of found.audit)
        await this.audit.record({
          tenantId: f.tenantId,
          actorId: f.userId,
          action: 'auth.login_failed',
          metadata: { reason: found.reason },
          ...meta,
        });
      throw loginFailure(found.reason, found.workspaces);
    }
    await this.rateLimit.clear('login_account', limitKey);
    const { tenant, user, membership } = found;
    await this.switches.assertSignIn(tenant._id);
    const t = this.db.for(tenant._id);
    if (!(await passwordLoginAllowed(this.settings, tenant._id, membership.role)))
      throw loginFailure('sso_required');

    if (user.mustChangePassword) {
      if (!req.newPassword) {
        await this.audit.record({
          tenantId: tenant._id,
          actorId: user._id,
          action: 'auth.password_change_required',
          ...meta,
        });
        throw new AppError(
          'FORBIDDEN',
          'Your password was reset. Choose a new password to continue.',
          { reason: PASSWORD_CHANGE_REQUIRED },
        );
      }
      if (req.newPassword === req.password)
        throw new AppError('VALIDATION_FAILED', 'Choose a password different from the old one.');
      await assertPasswordAllowed(this.db, req.newPassword);
      await t.users.updateOne(
        { _id: user._id },
        {
          $set: {
            passwordHash: await argon2.hash(req.newPassword, ARGON2_OPTIONS),
            mustChangePassword: false,
            passwordChangedAt: new Date(),
          },
        },
      );
      await this.audit.record({
        tenantId: tenant._id,
        actorId: user._id,
        action: 'auth.password_changed',
        target: { type: 'user', id: user._id },
        metadata: { how: 'after_reset', device: req.device.name, platform: req.device.platform },
        ...meta,
      });
    }

    if (this.mfa.enabled(user)) {
      await this.audit.record({
        tenantId: tenant._id,
        actorId: user._id,
        action: 'auth.mfa_challenge',
        ...meta,
      });
      return this.mfa.challenge({
        tenantId: tenant._id,
        userId: user._id,
        role: membership.role,
        workspaceId: membership.workspaceId,
        device: req.device,
        remember: req.remember !== false,
      });
    }
    // Console accounts may ask for an emailed one-time code instead (My account, off by default).
    if (tenant.slug === CONSOLE_TENANT_SLUG && this.mfa.emailEnabled(user)) {
      await this.audit.record({
        tenantId: tenant._id,
        actorId: user._id,
        action: 'auth.email_code_challenge',
        ...meta,
      });
      return this.mfa.emailChallenge(
        {
          tenantId: tenant._id,
          userId: user._id,
          role: membership.role,
          workspaceId: membership.workspaceId,
          device: req.device,
          remember: req.remember !== false,
        },
        user,
      );
    }
    return this.finishLogin(tenant._id, user._id, req.device, meta, 'password', {
      remember: req.remember !== false,
    });
  }

  /**
   * Finds the account a sign-in is for. The identifier is looked up in every space (each
   * organization and the personal SampConnect Network), not just the workspace typed: people
   * mistype or forget the workspace, or pick "Personal account" for a work login, and used to get
   * "incorrect password" for a correct password. A space other than the one typed is only used
   * once the password matches there, so nothing about other spaces leaks to a wrong password.
   */
  private async findAccount(
    slug: string | undefined,
    identifier: string,
    password: string,
    scope: { only?: string; exclude?: string | null } = {},
  ): Promise<
    | { ok: true; tenant: TenantDoc; user: UserDoc; membership: MembershipDoc }
    | {
        ok: false;
        reason: LoginFailureReason;
        penalize: boolean;
        workspaces?: LoginWorkspaceChoice[];
        audit: { tenantId: string; userId: string | null }[];
      }
  > {
    const requested = slug ? await this.db.tenants.findOne({ slug }) : null;
    const users = this.db.raw.collection<UserDoc>('users');
    let candidates: UserDoc[];
    if (EMAIL_RE.test(identifier)) {
      candidates = await users.find({ email: identifier }).limit(MAX_CANDIDATES).toArray();
    } else {
      // A Connect ID (@handle) signs in to a personal SampConnect Network account.
      const net = await this.db.tenants.findOne({ slug: NETWORK_TENANT_SLUG });
      const profile = net
        ? await this.db.for(net._id).network_profiles.findOne({
            handle: identifier.replace(/^@/, ''),
            kind: 'personal',
          })
        : null;
      const u = profile ? await this.db.for(net!._id).users.findOne({ _id: profile.userId }) : null;
      candidates = u ? [u] : [];
    }
    if (scope.only) candidates = candidates.filter((u) => u.tenantId === scope.only);
    else if (scope.exclude) candidates = candidates.filter((u) => u.tenantId !== scope.exclude);
    // The typed workspace first.
    if (requested)
      candidates.sort(
        (a, b) => Number(b.tenantId === requested._id) - Number(a.tenantId === requested._id),
      );

    if (!candidates.length) {
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      return {
        ok: false,
        reason: slug && !requested ? 'workspace_not_found' : 'account_not_found',
        penalize: true,
        audit: requested ? [{ tenantId: requested._id, userId: null }] : [],
      };
    }

    const matched: UserDoc[] = [];
    for (const u of candidates) {
      if (await argon2.verify(u.passwordHash, password).catch(() => false)) matched.push(u);
    }
    if (!matched.length)
      return {
        ok: false,
        reason: candidates.every((u) => u.pendingInvite)
          ? 'verification_required'
          : 'wrong_password',
        penalize: true,
        audit: candidates.map((u) => ({ tenantId: u.tenantId, userId: u._id })),
      };

    const tenants = new Map(
      (await this.db.tenants.find({ _id: { $in: matched.map((u) => u.tenantId) } }).toArray()).map(
        (x) => [x._id, x],
      ),
    );
    const resolved = await Promise.all(
      matched.map(async (user) => ({
        user,
        tenant: tenants.get(user.tenantId) ?? null,
        membership: await this.db.for(user.tenantId).memberships.findOne({ userId: user._id }),
      })),
    );
    const usable = resolved.filter(
      (r): r is { user: UserDoc; tenant: TenantDoc; membership: MembershipDoc } =>
        !!r.tenant &&
        !!r.membership &&
        r.user.status === 'active' &&
        !activeHold(r.user.hold) &&
        r.tenant.status === 'active',
    );
    const inRequested = requested ? resolved.find((r) => r.tenant?._id === requested._id) : null;
    const pick =
      inRequested && usable.includes(inRequested as never)
        ? inRequested
        : !inRequested && usable.length === 1
          ? usable[0]
          : null;
    if (pick) return { ok: true, ...(pick as (typeof usable)[number]) };

    if (!inRequested && usable.length > 1)
      return {
        ok: false,
        reason: 'choose_workspace',
        penalize: false,
        audit: [],
        workspaces: usable.map((r) => ({
          slug: r.tenant.slug,
          name: r.tenant.slug === NETWORK_TENANT_SLUG ? 'SampConnect Network' : r.tenant.name,
          personal: r.tenant.slug === NETWORK_TENANT_SLUG,
        })),
      };
    // The password is right but the account can't be used: say why.
    const r = inRequested ?? resolved[0]!;
    const reason: LoginFailureReason = !r.tenant
      ? 'account_not_found'
      : r.tenant.status !== 'active'
        ? 'organization_suspended'
        : r.user.status !== 'active'
          ? 'account_deactivated'
          : activeHold(r.user.hold)
            ? activeHold(r.user.hold)!.kind === 'locked'
              ? 'account_locked'
              : 'account_suspended'
            : 'account_not_found';
    return {
      ok: false,
      reason,
      penalize: false,
      audit: r.tenant ? [{ tenantId: r.tenant._id, userId: r.user._id }] : [],
    };
  }

  /** Second step of a login with two-step verification. */
  async verifyMfa(input: unknown, meta: RequestMeta): Promise<Session> {
    const req = parse(MfaVerifyRequestSchema, input);
    await this.rateLimit.consume('login_ip', meta.ip ?? 'unknown');
    const p = await this.mfa.verifyChallenge(req.challengeId, req.code);
    const how = p.idp
      ? 'social:sampledge'
      : p.kind === 'email'
        ? 'password+email'
        : 'password+totp';
    return this.finishLogin(p.tenantId, p.userId, p.device, meta, how, {
      remember: p.remember !== false,
      ...(p.idp ? { idp: p.idp } : {}),
    });
  }

  /** Issues the device session once every required factor has been checked. */
  async finishLogin(
    tenantId: string,
    userId: string,
    device: { deviceId: string; name: string; platform: string },
    meta: RequestMeta,
    method: string,
    opts: {
      remember?: boolean;
      context?: 'workplace' | 'panel';
      viaApp?: PartnerProduct;
      idp?: IdentitySession;
    } = {},
  ): Promise<Session> {
    const remember = opts.remember !== false;
    const t = this.db.for(tenantId);
    const [tenant, user, membership] = await Promise.all([
      this.db.tenants.findOne({ _id: tenantId, status: 'active' }),
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!tenant || !user || user.status !== 'active' || !membership)
      throw loginFailure('account_not_found');
    const held = activeHold(user.hold);
    if (held) throw loginFailure(held.kind === 'locked' ? 'account_locked' : 'account_suspended');
    // Signed-out devices keep their row, so a device counts as new only once. Someone's very
    // first sign-in is expected and says nothing.
    const [known, any] = await Promise.all([
      t.devices.findOne({ userId, deviceId: device.deviceId }, { projection: { _id: 1 } }),
      t.devices.findOne({ userId }, { projection: { _id: 1 } }),
    ]);
    // A panel member signs in on the panel, not here: opening SampConnect from the dashboard is no new sign-in.
    const fromPanel = method === 'launch' && tenant.slug === NETWORK_TENANT_SLUG;
    const newDevice = !known && !!any && !fromPanel;
    const issued = await this.sessions.create({
      tenantId,
      userId,
      role: membership.role,
      device,
      remember,
      method,
      ...(opts.context ? { context: opts.context } : {}),
      ...(opts.viaApp ? { viaApp: opts.viaApp } : {}),
      ...(opts.idp ? { idp: opts.idp } : {}),
    });
    await this.audit.record({
      tenantId,
      actorId: userId,
      action: 'auth.login',
      target: { type: 'device', id: issued.sessionId },
      metadata: { method, remember, device: device.name, ...(newDevice ? { newDevice } : {}) },
      ...meta,
    });
    if (newDevice)
      this.newDeviceListener?.({
        tenant,
        user,
        sessionId: issued.sessionId,
        deviceName: device.name,
        ip: meta.ip ?? null,
        at: new Date(),
      });
    return {
      ...issued,
      user: toUserSummary(user, membership.role, { self: true }),
      tenant: { tenantId, slug: tenant.slug, name: tenant.name },
      workspaceId: membership.workspaceId,
    };
  }

  /** You change your own password; your other devices are signed out. */
  async changePassword(ctx: TenantContext, input: unknown, meta: RequestMeta) {
    const req = parse(ChangePasswordRequestSchema, input);
    await this.rateLimit.consume('login_account', `pw:${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const user = await t.users.findOne({ _id: ctx.userId });
    if (!user) throw new AppError('UNAUTHENTICATED', 'Session no longer valid');
    if (!(await argon2.verify(user.passwordHash, req.currentPassword))) {
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'auth.password_change_failed',
        target: { type: 'user', id: ctx.userId },
        ...meta,
      });
      throw new AppError('FORBIDDEN', 'Your current password is not right.');
    }
    if (req.newPassword === req.currentPassword)
      throw new AppError('VALIDATION_FAILED', 'Choose a password different from the old one.');
    await assertPasswordAllowed(this.db, req.newPassword);
    await t.users.updateOne(
      { _id: ctx.userId },
      {
        $set: {
          passwordHash: await argon2.hash(req.newPassword, ARGON2_OPTIONS),
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      },
    );
    const signedOut = await this.signOutOthers(
      ctx.tenantId,
      ctx.userId,
      ctx.sessionId,
      'password_changed',
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.password_changed',
      target: { type: 'user', id: ctx.userId },
      metadata: { how: 'self', signedOutDevices: signedOut },
      ...meta,
    });
    return { signedOutDevices: signedOut };
  }

  /**
   * An owner or admin sets a temporary password for a member, who must choose their own at
   * their next sign-in. Every device of theirs is signed out. The caller has checked that they
   * may manage this person (WorkspaceAdminsService.assertManages).
   */
  async resetMemberPassword(ctx: TenantContext, userId: string, input: unknown, meta: RequestMeta) {
    const req = parse(ResetMemberPasswordSchema, input);
    if (userId === ctx.userId)
      throw new AppError('CONFLICT', 'Change your own password in your account settings.');
    const t = this.db.for(ctx.tenantId);
    const [user, membership] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
    ]);
    if (!user || !membership) throw new AppError('NOT_FOUND', 'Member not found');
    if (user.pendingInvite)
      throw new AppError(
        'CONFLICT',
        'This person hasn’t activated their account yet. Send the invitation again instead.',
      );
    await t.users.updateOne(
      { _id: userId },
      {
        $set: {
          passwordHash: await argon2.hash(req.temporaryPassword, ARGON2_OPTIONS),
          mustChangePassword: true,
          passwordChangedAt: new Date(),
        },
      },
    );
    const signedOut = await this.signOutOthers(ctx.tenantId, userId, null, 'password_reset');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'auth.password_reset_by_admin',
      target: { type: 'user', id: userId },
      metadata: { email: user.email, signedOutDevices: signedOut },
      ...meta,
    });
    return { userId, signedOutDevices: signedOut };
  }

  /**
   * SampConnect (a Console Admin) makes someone choose a new password: every device is signed out
   * and their next sign-in asks for a new password. Nobody ever sees a password.
   */
  async forcePasswordReset(tenantId: string, userId: string, byName: string, meta: RequestMeta) {
    const t = this.db.for(tenantId);
    const user = await t.users.findOne({ _id: userId });
    if (!user) throw new AppError('NOT_FOUND', 'Person not found');
    await t.users.updateOne({ _id: userId }, { $set: { mustChangePassword: true } });
    const signedOut = await this.signOutOthers(tenantId, userId, null, 'password_reset_forced');
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'auth.password_reset_forced',
      target: { type: 'user', id: userId },
      metadata: { by: byName, signedOutDevices: signedOut },
      ...meta,
    });
    return { user, signedOutDevices: signedOut };
  }

  /**
   * "Sign out all other devices" (Settings › Security). One person, one switch: a work account
   * and its linked SampConnect Network identity are signed out together, and this device keeps
   * both of its own sessions.
   */
  async signOutEverywhereElse(ctx: TenantContext, meta: RequestMeta) {
    await this.rateLimit.consume('login_account', `so:${ctx.tenantId}:${ctx.userId}`);
    let n = 0;
    for (const a of [ctx, ...(await this.linkedAccounts(ctx))]) {
      const own = await this.db
        .for(a.tenantId)
        .devices.findOne(
          { userId: a.userId, deviceId: ctx.deviceId, revokedAt: null },
          { projection: { _id: 1 } },
        );
      const count = await this.signOutOthers(
        a.tenantId,
        a.userId,
        own?._id ?? null,
        'signed_out_everywhere',
      );
      await this.audit.record({
        tenantId: a.tenantId,
        actorId: a.userId,
        action: 'auth.signed_out_others',
        target: { type: 'user', id: a.userId },
        metadata: { signedOutDevices: count },
        ...meta,
      });
      // A phone signed in to both accounts is one device to the person.
      n = Math.max(n, count);
    }
    return { signedOutDevices: n };
  }

  /** The same person's other account: their network identity, or the workspace behind it. */
  private async linkedAccounts(
    ctx: TenantContext,
  ): Promise<{ tenantId: string; userId: string }[]> {
    const net = await this.db.tenants.findOne(
      { slug: NETWORK_TENANT_SLUG },
      { projection: { _id: 1 } },
    );
    if (!net) return [];
    const profiles = this.db.for(net._id).network_profiles;
    if (ctx.tenantId === net._id) {
      const p = await profiles.findOne({ userId: ctx.userId });
      return p?.homeTenantId && p.homeUserId
        ? [{ tenantId: p.homeTenantId, userId: p.homeUserId }]
        : [];
    }
    const p = await profiles.findOne({ homeTenantId: ctx.tenantId, homeUserId: ctx.userId });
    return p ? [{ tenantId: net._id, userId: p.userId }] : [];
  }

  private async signOutOthers(
    tenantId: string,
    userId: string,
    keep: string | null,
    reason: string,
  ) {
    const devices = await this.db
      .for(tenantId)
      .devices.find({ userId, revokedAt: null }, { projection: { _id: 1 } })
      .toArray();
    let n = 0;
    for (const d of devices) {
      if (d._id === keep) continue;
      await this.sessions.revoke(tenantId, d._id, reason);
      this.realtime?.disconnectSession(tenantId, userId, d._id);
      n++;
    }
    return n;
  }

  async refresh(refreshToken: string): Promise<Session> {
    const r = await this.sessions.rotate(refreshToken);
    const t = this.db.for(r.tenantId);
    const [user, membership, tenant] = await Promise.all([
      t.users.findOne({ _id: r.userId }),
      t.memberships.findOne({ userId: r.userId }),
      this.db.tenants.findOne({ _id: r.tenantId }),
    ]);
    if (!user || !membership || !tenant)
      throw new AppError('UNAUTHENTICATED', 'Session no longer valid');
    return {
      accessToken: r.accessToken,
      accessTokenExpiresIn: r.accessTokenExpiresIn,
      refreshToken: r.refreshToken,
      user: toUserSummary(user, membership.role, { self: true }),
      tenant: { tenantId: tenant._id, slug: tenant.slug, name: tenant.name },
      workspaceId: membership.workspaceId,
    };
  }
}
