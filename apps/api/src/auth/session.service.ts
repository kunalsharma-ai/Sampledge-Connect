import { Inject, Injectable } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  DEFAULT_SESSION_POLICY,
  NOT_REMEMBERED_HOURS,
  TWO_STEP_GRACE_DAYS,
  DELEGABLE_PERMISSIONS,
  PEOPLE_PERMISSIONS,
  TENANT_PERMISSIONS,
  orgState,
  type ClosedOrgState,
  type PartnerProduct,
  type SessionPolicy,
  type TenantPermission,
  type TenantRole,
  platformCan,
  sessionEndedReason,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { REDIS } from '../redis/redis.module.js';
import { PREVIEW_SESSION, previewKey, type StoredPreview } from './preview.js';
import type { IdentitySession } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { TokenService } from './token.service.js';
import { PermissionPolicy } from '../platform/permission-policy.service.js';
import { consoleDecision } from '../platform/console-context.js';
import { SafetyGate } from '../safety/gate.js';
import { AppSwitches } from '../system/app-switches.service.js';

/** Grace entries kept per session (several tabs refreshing at once). */
const MAX_GRACE = 5;
/** Retired token hashes kept for theft detection. */
const MAX_RETIRED = 10;

interface RotateResult {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  sessionId: string;
  userId: string;
  tenantId: string;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');

/** The secret that replaced `secret`, readable only by someone holding `secret`. */
function seal(secret: string, next: string): string {
  const key = createHash('sha256').update(`refresh-grace:${secret}`).digest();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(next, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

function unseal(secret: string, sealed: string): string | null {
  try {
    const buf = Buffer.from(sealed, 'base64url');
    const key = createHash('sha256').update(`refresh-grace:${secret}`).digest();
    const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/**
 * From a token still in its grace, follows the chain of replacements to the current secret
 * (a tab may be several rotations behind). null when it is not in grace.
 */
export function followGrace(
  secret: string,
  grace: { hash: string; next?: string }[],
  currentHash: string,
): string | null {
  let s = secret;
  for (let i = 0; i <= grace.length; i++) {
    const h = sha256(s);
    if (safeEqual(h, currentHash)) return i === 0 ? null : s;
    const g = grace.find((x) => safeEqual(h, x.hash));
    const next = g?.next ? unseal(s, g.next) : null;
    if (!next) return null;
    s = next;
  }
  return null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Refresh token wire format: `<tenantId>.<sessionId>.<secret>`; only sha256(secret) is stored. */
function parseRefresh(token: string): { tenantId: string; sessionId: string; secret: string } {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !p))
    throw new AppError('UNAUTHENTICATED', 'Invalid refresh token');
  return { tenantId: parts[0]!, sessionId: parts[1]!, secret: parts[2]! };
}

/** A suspension or lock that still applies (a lock with an end time lifts by itself). */
export function activeHold<H extends { until: Date | null }>(h: H | null | undefined): H | null {
  return h && (!h.until || h.until > new Date()) ? h : null;
}

export const SUSPENDED_MESSAGE =
  'This organization’s access to SampConnect is suspended. Contact SampConnect support.';

export const LOCKED_MESSAGE =
  'SampConnect has locked this organization for its safety. Contact SampConnect support.';

export const TERMINATED_MESSAGE =
  'This organization’s SampConnect service has ended. Its records are kept: contact SampConnect support.';

export const ARCHIVED_MESSAGE =
  'This organization’s account is closed. Its data is kept: contact SampConnect to open it again.';

/** Which installed app a device record belongs to; a browser is none. */
const appOf = (platform: string): TenantContext['app'] =>
  platform === 'ios' || platform === 'android'
    ? 'mobile'
    : platform === 'desktop'
      ? 'desktop'
      : undefined;

interface MemberCache {
  role: TenantRole;
  /** 'suspended' / 'locked' while a hold lasts (docs/account-management.md). */
  status: 'active' | 'deactivated' | 'suspended' | 'locked';
  workspaceId: string;
  /** Admin powers (docs/hierarchy.md). */
  adminAccess?: {
    level: 'full' | 'custom';
    permissions: TenantPermission[];
    groupIds: string[] | null;
  } | null;
  /** Permissions the console took from this person. */
  denied?: TenantPermission[];
  /** When the workspace's two-step rule applies to them (ISO): it is on and they have none. */
  twoStepDueAt?: string | null;
}

/** Sessions the two-step rule leaves alone: the identity provider or a module vouches for them. */
export const TWO_STEP_EXEMPT_METHODS: readonly string[] = ['sso', 'widget', 'launch'];

/**
 * Device sessions: one per (user, device). Refresh tokens rotate on every use;
 * presenting an already-rotated token revokes the session (theft detection).
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly db: TenantDb,
    private readonly tokens: TokenService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly policy: PermissionPolicy,
    private readonly safety: SafetyGate,
    private readonly switches: AppSwitches,
  ) {}

  /** The organization's session policy (Administration › Devices), cached briefly. */
  async sessionPolicy(tenantId: string): Promise<SessionPolicy> {
    const key = `session-policy:${tenantId}`;
    const hit = await this.redis.get(key).catch(() => null);
    if (hit) return JSON.parse(hit) as SessionPolicy;
    const p = await this.storedPolicy(tenantId);
    await this.redis.set(key, JSON.stringify(p), 'EX', 60).catch(() => undefined);
    return p;
  }

  private async storedPolicy(tenantId: string): Promise<SessionPolicy> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { sessionPolicy: 1 } });
    return { ...DEFAULT_SESSION_POLICY, ...(s?.sessionPolicy ?? {}) };
  }

  /**
   * The two-step rule (docs/sign-in.md): true once it applies to this session and the person
   * has not set two-step verification up. They can still reach their own sign-in settings.
   */
  async needsTwoStep(ctx: TenantContext): Promise<boolean> {
    const { twoStepDueAt } = await this.loadMember(ctx.tenantId, ctx.userId);
    if (!twoStepDueAt || Date.parse(twoStepDueAt) > Date.now()) return false;
    return !(await this.twoStepExempt(ctx));
  }

  /** Signed in through single sign-on (the provider's own rules apply) or by a module widget. */
  async twoStepExempt(ctx: TenantContext): Promise<boolean> {
    const d = await this.db
      .for(ctx.tenantId)
      .devices.findOne({ _id: ctx.sessionId }, { projection: { signInMethod: 1 } });
    return !!d?.signInMethod && TWO_STEP_EXEMPT_METHODS.includes(d.signInMethod);
  }

  /** The console fixed the sign-in rules of this organization (docs/console-control.md). */
  async assertPolicyOpen(tenantId: string) {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { consoleRules: 1 } });
    if (t?.consoleRules?.lockSignIn) throw consoleDecision();
  }

  /**
   * Saves the policy. Signed-in devices pick it up at their next refresh (within minutes);
   * a shorter fixed limit also applies to sessions that are already older.
   */
  async setPolicy(tenantId: string, actorId: string, input: SessionPolicy) {
    const before = await this.storedPolicy(tenantId);
    const requireTwoStep = input.requireTwoStep ?? before.requireTwoStep ?? false;
    const policy: SessionPolicy = {
      idleDays: input.idleDays,
      maxAgeDays: input.maxAgeDays,
      ...(requireTwoStep
        ? {
            requireTwoStep,
            // Turning the rule on starts the grace; saving again never restarts it.
            twoStepDueAt:
              (before.requireTwoStep && before.twoStepDueAt) ||
              new Date(Date.now() + TWO_STEP_GRACE_DAYS * 86_400_000).toISOString(),
          }
        : {}),
    };
    await this.db.for(tenantId).tenant_settings.updateOne(
      {},
      {
        $set: { sessionPolicy: policy, updatedAt: new Date(), updatedBy: actorId },
        $setOnInsert: { recordingRetentionDays: null, callRecordingEnabled: true } as never,
      },
      { upsert: true },
    );
    await this.redis.del(`session-policy:${tenantId}`);
    return this.sessionPolicy(tenantId);
  }

  /**
   * When the refresh token stops working if the device is not used: the organization's idle
   * limit, capped by its fixed limit counted from sign-in. Every refresh moves it forward.
   */
  private async refreshExpiry(tenantId: string, createdAt: Date, remember = true) {
    const p = await this.sessionPolicy(tenantId);
    const idle = Date.now() + p.idleDays * 86_400_000;
    const max = p.maxAgeDays ? createdAt.getTime() + p.maxAgeDays * 86_400_000 : Infinity;
    // "Remember me" off: a fixed short session from sign-in, however much it is used.
    const short = remember ? Infinity : createdAt.getTime() + NOT_REMEMBERED_HOURS * 3_600_000;
    return new Date(Math.min(idle, max, short));
  }

  async create(params: {
    tenantId: string;
    userId: string;
    role: TenantRole;
    device: { deviceId: string; name: string; platform: string };
    /** "Remember me"; false ends the session NOT_REMEMBERED_HOURS after sign-in. */
    remember?: boolean;
    /** How they signed in (DeviceDoc.signInMethod). */
    method?: string;
    /** A workplace session (DeviceDoc.context). */
    context?: 'workplace' | 'panel';
    /** Opened inside this Samp app (DeviceDoc.viaApp). */
    viaApp?: PartnerProduct;
    /** The Sampledge sign-in behind it (DeviceDoc.idp). */
    idp?: IdentitySession;
    /** Opened by a session that exists, so it is no new sign-in (the Network beside work). */
    continues?: boolean;
  }) {
    const remember = params.remember !== false;
    // Switched off in the Master Console (docs/master-console.md → Switches).
    if (!params.continues) await this.switches.assertSignIn(params.tenantId);
    await this.assertSwitchedOn(params.tenantId, params.userId);
    // Platform safety: a banned or suspended person gets no new session (docs/safety.md).
    await this.safety.assertCanSignIn(params.tenantId, params.userId);
    const t = this.db.for(params.tenantId);
    const replaceOld = async () => {
      const old = await t.devices
        .find({ userId: params.userId, deviceId: params.device.deviceId })
        .toArray();
      if (!old.length) return;
      await t.devices.deleteMany({ userId: params.userId, deviceId: params.device.deviceId });
      for (const o of old)
        await this.redis.set(`sess:${params.tenantId}:${o._id}`, '0', 'EX', 3600);
    };
    await replaceOld();
    const sessionId = newId();
    const secret = randomBytes(32).toString('base64url');
    const now = new Date();
    const doc = {
      _id: sessionId,
      userId: params.userId,
      deviceId: params.device.deviceId,
      name: params.device.name,
      platform: params.device.platform,
      refreshTokenHash: sha256(secret),
      previousRefreshTokenHash: null,
      refreshExpiresAt: await this.refreshExpiry(params.tenantId, now, remember),
      graceRefreshTokens: [],
      retiredRefreshTokenHashes: [],
      ...(remember ? {} : { remember: false }),
      ...(params.method ? { signInMethod: params.method } : {}),
      ...(params.context ? { context: params.context } : {}),
      ...(params.viaApp ? { viaApp: params.viaApp } : {}),
      ...(params.idp ? { idp: params.idp } : {}),
      createdAt: now,
      lastSeenAt: now,
      revokedAt: null,
      revokedReason: null,
    };
    try {
      await t.devices.insertOne(doc);
    } catch (e) {
      // Two sign-ins of the same device at the same moment (two SampConnect frames in one SampForce page): the
      // later one replaces the earlier, as one after the other would, instead of failing.
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      await replaceOld();
      await t.devices.insertOne(doc);
    }
    return this.issue(params.tenantId, sessionId, params.userId, params.role, secret);
  }

  private async issue(
    tenantId: string,
    sessionId: string,
    userId: string,
    role: TenantRole,
    secret: string,
  ) {
    const accessToken = await this.tokens.signAccess({
      sub: userId,
      tid: tenantId,
      sid: sessionId,
      role,
    });
    return {
      accessToken,
      accessTokenExpiresIn: this.tokens.accessTtlSeconds,
      refreshToken: `${tenantId}.${sessionId}.${secret}`,
      sessionId,
    };
  }

  /**
   * Swaps a refresh token for a new pair. Tokens rotate on every use. The token just replaced
   * stays usable for a short grace: another tab, or a retry after an answer lost on a bad
   * connection, presents it and gets the same current token back (no second branch). After the
   * grace, presenting it again means it was copied, and the whole session is revoked.
   */
  async rotate(refreshToken: string, attempt = 0): Promise<RotateResult> {
    const { tenantId, sessionId, secret } = parseRefresh(refreshToken);
    await this.switches.assertSpace(tenantId);
    const t = this.db.for(tenantId);
    const session = await t.devices.findOne({ _id: sessionId });
    const presented = sha256(secret);
    const now = new Date();
    // Signed out by a suspension: this device still learns why, and gets the appeal page
    // (docs/safety.md → Suspended accounts). Only with the token it really had.
    if (
      session?.revokedAt &&
      [
        session.refreshTokenHash,
        ...(session.graceRefreshTokens ?? []).map((g) => g.hash),
        ...(session.previousRefreshTokenHash ? [session.previousRefreshTokenHash] : []),
      ].some((h) => safeEqual(presented, h))
    ) {
      await this.safety.assertCanRefresh(tenantId, session.userId);
      // Ended by the Sampledge account: the device removes its copy (docs/sampledge-account.md).
      const reason = sessionEndedReason({ reason: session.revokedReason });
      if (reason) throw new AppError('UNAUTHENTICATED', 'Session revoked', { reason });
      await this.assertTenantActive(tenantId);
    }
    if (!session || session.revokedAt) throw new AppError('UNAUTHENTICATED', 'Session revoked');
    const grace = (session.graceRefreshTokens ?? []).filter((g) => g.until > now);

    if (!safeEqual(presented, session.refreshTokenHash)) {
      const current = followGrace(secret, grace, session.refreshTokenHash);
      if (current) {
        if (session.refreshExpiresAt < now)
          throw new AppError('UNAUTHENTICATED', 'Refresh token expired');
        await this.assertTenantActive(tenantId);
        const member = await this.loadMember(tenantId, session.userId);
        if (member.status !== 'active')
          throw new AppError('UNAUTHENTICATED', 'Account deactivated');
        await this.switches.assertPerson({ tenantId, ...member });
        await this.safety.assertCanRefresh(tenantId, session.userId);
        return {
          ...(await this.issue(tenantId, sessionId, session.userId, member.role, current)),
          userId: session.userId,
          tenantId,
        };
      }
      const retired = [
        ...(session.retiredRefreshTokenHashes ?? []),
        ...(session.graceRefreshTokens ?? []).map((g) => g.hash),
        ...(session.previousRefreshTokenHash ? [session.previousRefreshTokenHash] : []),
      ];
      if (retired.some((h) => safeEqual(presented, h))) {
        await this.revoke(tenantId, sessionId, 'refresh_token_reuse');
        throw new AppError('UNAUTHENTICATED', 'Session revoked');
      }
      throw new AppError('UNAUTHENTICATED', 'Invalid refresh token');
    }
    if (session.refreshExpiresAt < now)
      throw new AppError('UNAUTHENTICATED', 'Refresh token expired');

    await this.assertTenantActive(tenantId);
    const member = await this.loadMember(tenantId, session.userId);
    if (member.status !== 'active') throw new AppError('UNAUTHENTICATED', 'Account deactivated');
    await this.switches.assertPerson({ tenantId, ...member });
    await this.safety.assertCanRefresh(tenantId, session.userId);

    const nextSecret = randomBytes(32).toString('base64url');
    const until = new Date(now.getTime() + this.cfg.REFRESH_REUSE_GRACE_SECONDS * 1000);
    // The outgoing token joins the grace list, carrying the new secret sealed with itself.
    const nextGrace = [
      ...grace,
      { hash: session.refreshTokenHash, until, next: seal(secret, nextSecret) },
    ].slice(-MAX_GRACE);
    const retired = [
      ...(session.retiredRefreshTokenHashes ?? []),
      ...(session.graceRefreshTokens ?? []).filter((g) => g.until <= now).map((g) => g.hash),
    ].slice(-MAX_RETIRED);
    // Compare-and-swap on the current hash so two concurrent refreshes cannot both win.
    const res = await t.devices.updateOne(
      { _id: sessionId, refreshTokenHash: session.refreshTokenHash, revokedAt: null },
      {
        $set: {
          refreshTokenHash: sha256(nextSecret),
          previousRefreshTokenHash: session.refreshTokenHash,
          graceRefreshTokens: nextGrace,
          retiredRefreshTokenHashes: retired,
          refreshExpiresAt: await this.refreshExpiry(
            tenantId,
            session.createdAt,
            session.remember !== false,
          ),
          lastSeenAt: now,
        },
      },
    );
    if (res.modifiedCount !== 1) {
      // Another refresh of this session won the race: ours is now in its grace list.
      if (attempt < 2) return this.rotate(refreshToken, attempt + 1);
      throw new AppError('UNAUTHENTICATED', 'Refresh token already used');
    }
    return {
      ...(await this.issue(tenantId, sessionId, session.userId, member.role, nextSecret)),
      userId: session.userId,
      tenantId,
    };
  }

  async revoke(tenantId: string, sessionId: string, reason: string) {
    await this.db
      .for(tenantId)
      .devices.updateOne(
        { _id: sessionId },
        { $set: { revokedAt: new Date(), revokedReason: reason, push: null } },
      );
    await this.redis.set(`sess:${tenantId}:${sessionId}`, '0', 'EX', 3600);
  }

  async revokeAllForUser(tenantId: string, userId: string, reason: string) {
    const sessions = await this.db
      .for(tenantId)
      .devices.find({ userId, revokedAt: null })
      .toArray();
    for (const s of sessions) await this.revoke(tenantId, s._id, reason);
  }

  /** Only the sessions a panel opened: the person's own app stays signed in. */
  async revokePanelSessions(tenantId: string, userId: string, reason: string) {
    const rows = await this.db
      .for(tenantId)
      .devices.find({ userId, revokedAt: null, context: 'panel' })
      .toArray();
    for (const s of rows) await this.revoke(tenantId, s._id, reason);
  }

  /** Every session of an organization at once (lockdown, termination, sign everyone out). */
  async revokeAllForTenant(tenantId: string, reason: string): Promise<number> {
    const t = this.db.for(tenantId);
    const live = await t.devices.find({ revokedAt: null }, { projection: { _id: 1 } }).toArray();
    if (!live.length) return 0;
    await t.devices.updateMany(
      { revokedAt: null },
      { $set: { revokedAt: new Date(), revokedReason: reason, push: null } },
    );
    const pipe = this.redis.pipeline();
    for (const s of live) pipe.set(`sess:${tenantId}:${s._id}`, '0', 'EX', 3600);
    await pipe.exec();
    return live.length;
  }

  /** Resolve an access token to a full tenant context (used by REST guard and socket handshake). */
  async resolve(accessToken: string): Promise<TenantContext> {
    const claims = await this.tokens.verifyAccess(accessToken);
    if (claims.sid.startsWith(PREVIEW_SESSION)) return this.resolvePreview(claims);
    await this.switches.assertSpace(claims.tid);
    const t = this.db.for(claims.tid);
    const key = `sess:${claims.tid}:${claims.sid}`;
    let cached = await this.redis.get(key);
    // "<deviceId>", then "workplace" (a workplace session, DeviceDoc.context) and
    // "via:<Samp app>" (DeviceDoc.viaApp), "app:mobile" / "app:desktop" (which app signed in) when they apply; "0" = ended.
    if (cached === null) {
      const s = await t.devices.findOne({ _id: claims.sid });
      const active = !!s && !s.revokedAt && s.userId === claims.sub;
      cached = active
        ? [
            s!.deviceId,
            ...(s!.context ? [s!.context] : []),
            ...(s!.viaApp ? [`via:${s!.viaApp}`] : []),
            ...(appOf(s!.platform) ? [`app:${appOf(s!.platform)}`] : []),
          ].join(' ')
        : '0';
      await this.redis.set(key, cached, 'EX', 60);
    }
    const [deviceId, ...marks] = cached && cached !== '0' ? cached.split(' ') : [];
    if (!deviceId) {
      await this.safety.assertActive(claims.tid, claims.sub);
      throw new AppError('UNAUTHENTICATED', 'Session revoked');
    }
    await this.assertTenantActive(claims.tid);
    const member = await this.loadMember(claims.tid, claims.sub);
    if (member.status !== 'active') throw new AppError('UNAUTHENTICATED', 'Account deactivated');
    await this.switches.assertPerson({ tenantId: claims.tid, ...member });
    await this.safety.assertActive(claims.tid, claims.sub);
    const app = marks.find((x) => x?.startsWith('app:'))?.slice(4) as TenantContext['app'];
    const via = marks.find((x) => x?.startsWith('via:'))?.slice(4) as TenantContext['viaApp'];
    return {
      ...(await this.context(claims, member)),
      deviceId,
      ...(via ? { viaApp: via } : {}),
      ...(marks.includes('workplace') ? { context: 'workplace' as const } : {}),
      ...(marks.includes('panel') ? { context: 'panel' as const } : {}),
      ...(app ? { app } : {}),
    };
  }

  /** Who this is and what they may do, with everything the console switched off left out. */
  private async context(
    claims: { sub: string; tid: string; sid: string },
    member: MemberCache,
  ): Promise<TenantContext> {
    const [grants, orgDenied] = await Promise.all([
      this.policy.grants(claims.tid, member.role),
      this.policy.denied(claims.tid),
    ]);
    const denied = new Set([...orgDenied, ...(member.denied ?? [])]);
    const allowed = <T extends TenantPermission>(list: readonly T[]) =>
      denied.size ? list.filter((p) => !denied.has(p)) : [...list];
    const teams = this.teamPowers(member);
    return {
      tenantId: claims.tid,
      userId: claims.sub,
      sessionId: claims.sid,
      deviceId: '',
      role: member.role,
      workspaceId: member.workspaceId,
      grants: allowed(grants),
      delegated: allowed(this.delegated(member)),
      ...(teams ? { teams: { ...teams, permissions: allowed(teams.permissions) } } : {}),
      ...(member.role === 'owner' || member.adminAccess?.level === 'full'
        ? { superAdmin: true }
        : {}),
    };
  }

  /**
   * The console's read-only preview (docs/console-control.md → Preview): works while its Redis
   * entry lives, also for an organization or account that is switched off, because that is often
   * what is being looked into. AuthGuard only lets it read, and nothing private.
   */
  private async resolvePreview(claims: {
    sub: string;
    tid: string;
    sid: string;
  }): Promise<TenantContext> {
    const id = claims.sid.slice(PREVIEW_SESSION.length);
    const raw = await this.redis.get(previewKey(id));
    const p = raw ? (JSON.parse(raw) as StoredPreview) : null;
    if (!p || p.tenantId !== claims.tid || p.userId !== claims.sub)
      throw new AppError('UNAUTHENTICATED', 'This preview has ended');
    if (!(await this.mayStillPreview(p.by))) {
      await this.redis.del(previewKey(id));
      throw new AppError('UNAUTHENTICATED', 'This preview has ended');
    }
    const member = await this.loadMember(claims.tid, claims.sub);
    return { ...(await this.context(claims, member)), deviceId: 'preview', preview: { id } };
  }

  /** A preview never outlives the sign-in, the account or the right of whoever started it. */
  private async mayStillPreview(by: TenantContext): Promise<boolean> {
    const t = this.db.for(by.tenantId);
    const [session, user, admin] = await Promise.all([
      t.devices.findOne({ _id: by.sessionId, revokedAt: null }, { projection: { _id: 1 } }),
      t.users.findOne({ _id: by.userId }, { projection: { status: 1, hold: 1 } }),
      this.db.platformAdmins.findOne(
        { tenantId: by.tenantId, userId: by.userId },
        { projection: { role: 1 } },
      ),
    ]);
    return (
      !!session &&
      user?.status === 'active' &&
      !activeHold(user.hold) &&
      platformCan(admin?.role ?? null, 'orgs.preview')
    );
  }

  /**
   * The admin powers this person holds for the whole organization (docs/hierarchy.md): all of
   * them for a Console Admin, the chosen ones for an admin. Powers over people that were narrowed
   * to certain teams are left out here and only come through `teamPowers`.
   */
  delegated(member: Pick<MemberCache, 'role' | 'adminAccess'>): TenantPermission[] {
    const a = member.adminAccess;
    if (member.role !== 'admin' || !a) return [];
    if (a.level === 'full') return [...TENANT_PERMISSIONS];
    return a.permissions.filter(
      (p) => DELEGABLE_PERMISSIONS.includes(p) && !(a.groupIds && PEOPLE_PERMISSIONS.includes(p)),
    );
  }

  teamPowers(member: Pick<MemberCache, 'role' | 'adminAccess'>): TenantContext['teams'] {
    const a = member.adminAccess;
    if (member.role !== 'admin' || a?.level !== 'custom' || !a.groupIds) return undefined;
    return {
      groupIds: a.groupIds,
      permissions: a.permissions.filter((p) => PEOPLE_PERMISSIONS.includes(p)),
    };
  }

  /** Not stopped by a switch of the Master Console (docs/master-console.md → Switches). */
  async assertSwitchedOn(tenantId: string, userId: string) {
    await this.switches.assertSpace(tenantId);
    if (this.switches.levelsOff())
      await this.switches.assertPerson({ tenantId, ...(await this.loadMember(tenantId, userId)) });
  }

  async loadMember(tenantId: string, userId: string): Promise<MemberCache> {
    const key = `member:${tenantId}:${userId}`;
    const hit = await this.redis.get(key);
    if (hit) return JSON.parse(hit) as MemberCache;
    const t = this.db.for(tenantId);
    const [user, membership, policy] = await Promise.all([
      t.users.findOne({ _id: userId }),
      t.memberships.findOne({ userId }),
      this.sessionPolicy(tenantId),
    ]);
    if (!user || !membership)
      throw new AppError('UNAUTHENTICATED', 'Not a member of this organization');
    const held = user.status === 'active' ? activeHold(user.hold) : null;
    const value: MemberCache = {
      role: membership.role,
      status: held ? held.kind : user.status,
      workspaceId: membership.workspaceId,
      adminAccess: membership.adminAccess
        ? {
            level: membership.adminAccess.level,
            permissions: membership.adminAccess.permissions,
            groupIds: membership.adminAccess.groupIds ?? null,
          }
        : null,
      denied: membership.denied ?? [],
      twoStepDueAt:
        policy.requireTwoStep && !(user.mfa?.enabledAt && user.mfa.totpSecret)
          ? (policy.twoStepDueAt ?? null)
          : null,
    };
    // A lock that lifts by itself is re-read when it ends.
    const ttl = held?.until
      ? Math.max(1, Math.min(60, Math.ceil((held.until.getTime() - Date.now()) / 1000)))
      : 60;
    await this.redis.set(key, JSON.stringify(value), 'EX', ttl);
    return value;
  }

  /** The console suspended or archived the organization: nobody in it gets in. */
  async assertTenantActive(tenantId: string) {
    const key = `tenant-status:${tenantId}`;
    let status = await this.redis.get(key);
    if (status === null) {
      const t = await this.db.tenants.findOne(
        { _id: tenantId },
        { projection: { status: 1, archive: 1, termination: 1, lockdown: 1 } },
      );
      status = t ? orgState(t) : 'missing';
      await this.redis.set(key, status, 'EX', 30);
    }
    // `organization` lets the app close the workspace and say why (docs/master-console.md).
    const closed = (message: string, organization: ClosedOrgState) =>
      new AppError('UNAUTHENTICATED', message, { organization });
    if (status === 'archived') throw closed(ARCHIVED_MESSAGE, 'archived');
    if (status === 'terminated') throw closed(TERMINATED_MESSAGE, 'terminated');
    if (status === 'locked') throw closed(LOCKED_MESSAGE, 'locked');
    if (status !== 'active') throw closed(SUSPENDED_MESSAGE, 'suspended');
  }

  invalidateTenant(tenantId: string) {
    return this.redis.del(`tenant-status:${tenantId}`);
  }

  invalidateMember(tenantId: string, userId: string) {
    return this.redis.del(`member:${tenantId}:${userId}`);
  }
}
