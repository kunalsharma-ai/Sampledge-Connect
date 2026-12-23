import { Injectable } from '@nestjs/common';
import {
  SIGN_IN_HISTORY_DAYS,
  SIGN_IN_HISTORY_MAX,
  type SignInEvent,
  type SignInHistory,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { describeUserAgent } from './user-agent.js';

/** Things you did (or someone tried as you). */
const OWN: Record<string, SignInEvent['kind']> = {
  'auth.login': 'signed_in',
  'auth.login_failed': 'failed',
  'auth.mfa_failed': 'code_failed',
  'auth.email_code_failed': 'code_failed',
  'auth.logout': 'signed_out',
  'device.revoked': 'device_signed_out',
  'auth.signed_out_others': 'others_signed_out',
  'auth.password_changed': 'password_changed',
  'auth.password_reset_by_email': 'password_reset',
  'auth.identity_linked': 'method_connected',
  'auth.identity_unlinked': 'method_disconnected',
  'auth.mfa_enabled': 'two_step_on',
  'auth.mfa_disabled': 'two_step_off',
};
/** Things an admin did to your account. */
const BY_ADMIN: Record<string, SignInEvent['kind']> = {
  'auth.password_reset_by_admin': 'password_reset',
  'auth.password_reset_forced': 'password_reset',
  'auth.mfa_reset_by_admin': 'two_step_off',
};

/** The way in, in plain words; the provider's own name when it was kept. */
function viaOf(kind: SignInEvent['kind'], m: Record<string, unknown>): string | null {
  if (kind === 'method_connected' || kind === 'method_disconnected')
    return typeof m.providerName === 'string' ? m.providerName : null;
  if (kind !== 'signed_in' || typeof m.method !== 'string') return null;
  if (m.method.startsWith('social:')) {
    const id = m.method.slice('social:'.length);
    return id.charAt(0).toUpperCase() + id.slice(1);
  }
  return VIA[m.method] ?? null;
}
const VIA: Record<string, string> = {
  password: 'Password',
  'password+totp': 'Password and authenticator code',
  'password+email': 'Password and email code',
  sso: 'Single sign-on',
  'organization-link': 'Work account',
};

/** Your own sign-in history, read from the audit trail (docs/sign-in.md). Never anyone else's. */
@Injectable()
export class SignInHistoryService {
  constructor(private readonly db: TenantDb) {}

  async list(ctx: TenantContext): Promise<SignInHistory> {
    const t = this.db.for(ctx.tenantId);
    const since = new Date(Date.now() - SIGN_IN_HISTORY_DAYS * 86_400_000);
    const page = { sort: { at: -1, _id: -1 } as const, limit: SIGN_IN_HISTORY_MAX };
    const [own, admin] = await Promise.all([
      t.audit_logs
        .find({ actorId: ctx.userId, action: { $in: Object.keys(OWN) }, at: { $gte: since } }, page)
        .toArray(),
      t.audit_logs
        .find(
          { 'target.id': ctx.userId, action: { $in: Object.keys(BY_ADMIN) }, at: { $gte: since } },
          page,
        )
        .toArray(),
    ]);
    const rows = [
      ...own
        // An admin signing out someone else's device is not about their own account.
        .filter((r) => r.action !== 'device.revoked' || r.metadata?.userId === ctx.userId)
        .map((r) => ({ r, kind: OWN[r.action]! })),
      ...admin.map((r) => ({ r, kind: BY_ADMIN[r.action]! })),
    ]
      .sort((a, b) => b.r.at.getTime() - a.r.at.getTime())
      .slice(0, SIGN_IN_HISTORY_MAX);
    // Entries written before the device's name was kept in them: look the session up.
    const sessionIds = rows.flatMap(({ r }) => (r.target?.type === 'device' ? [r.target.id] : []));
    const names = new Map(
      (sessionIds.length
        ? await t.devices
            .find({ _id: { $in: sessionIds }, userId: ctx.userId }, { projection: { name: 1 } })
            .toArray()
        : []
      ).map((d) => [d._id, d.name]),
    );
    const own_ = new Set(own.map((r) => r._id));
    return {
      items: rows.map(({ r, kind }) => {
        const m = r.metadata ?? {};
        const session = r.target?.type === 'device' ? r.target.id : null;
        return {
          id: r._id,
          kind,
          at: r.at.toISOString(),
          via: viaOf(kind, m),
          device:
            (typeof m.device === 'string' ? m.device : null) ??
            names.get(session ?? '') ??
            (own_.has(r._id) ? describeUserAgent(r.userAgent) : null),
          // An admin's own address is not yours to see.
          ip: own_.has(r._id) ? r.ip : null,
          newDevice: m.newDevice === true,
          current: kind === 'signed_in' && session === ctx.sessionId,
        };
      }),
    };
  }
}
