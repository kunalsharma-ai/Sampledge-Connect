import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { DeviceInfoSchema, type Session } from '@sampledge/contracts';
import { z } from 'zod';
import type { RequestMeta } from '../auth/auth.service.js';
import { AuthService } from '../auth/auth.service.js';
import { activeHold } from '../auth/session.service.js';
import { AppError } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { REDIS } from '../redis/redis.module.js';
import { MasterActing } from './master-acting.service.js';
import { masterContext, type MasterContext } from './master-operators.js';

const TTL_S = 60;
const keyOf = (code: string) =>
  `master:launch:${createHash('sha256').update(code).digest('base64url')}`;

const OpenRequest = z.object({
  code: z.string().regex(/^[\w-]{43}$/),
  device: DeviceInfoSchema,
});
/** One answer for every code that doesn't work, so it says nothing about why. */
const closed = () =>
  new AppError(
    'UNAUTHENTICATED',
    'This link was already used, is too old, or its account is no longer active. Open the console again from the Master Console.',
  );

/**
 * Opens the SampConnect Console already signed in, for a Console Admin the Master Console linked
 * to one of its own people (docs/master-console.md → One sign-in). The session is that account's
 * normal one, with its own role. Nothing here makes an account or gives anyone a role.
 */
@Injectable()
export class MasterLaunch {
  constructor(
    private readonly db: TenantDb,
    private readonly auth: AuthService,
    private readonly acting: MasterActing,
    private readonly mails: AccountMailService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** The account behind a row of the list "admins", when it may sign in now. */
  private async account(adminId: string) {
    const admin = await this.db.platformAdmins.findOne({ _id: adminId });
    const user = admin && (await this.db.for(admin.tenantId).users.findOne({ _id: admin.userId }));
    if (!admin || !user || user.status !== 'active' || activeHold(user.hold)) return null;
    return { adminId, tenantId: admin.tenantId, userId: user._id, name: user.displayName };
  }

  async start(ctx: MasterContext, adminId: string) {
    const a = await this.account(adminId);
    if (!a)
      return {
        outcome: 'refused' as const,
        message: 'This Console Admin no longer exists in SampConnect, or is switched off there.',
      };
    await this.record(ctx, a, 'platform.admin_console_requested');
    const code = randomBytes(32).toString('base64url');
    // Only a hash is kept: reading Redis is not enough to get in.
    await this.redis.set(keyOf(code), JSON.stringify({ adminId, actor: ctx.actor }), 'EX', TTL_S);
    // After "#", which browsers never send to a server.
    return { outcome: 'ready' as const, url: `${this.mails.webBase}/console/open#code=${code}` };
  }

  async open(body: unknown, meta: RequestMeta): Promise<Session> {
    const req = OpenRequest.safeParse(body);
    if (!req.success) throw closed();
    const raw = await this.redis.getdel(keyOf(req.data.code));
    if (!raw) throw closed();
    const p = JSON.parse(raw) as { adminId: string; actor: MasterContext['actor'] };
    // Asked again: the account can have been switched off since.
    const a = await this.account(p.adminId);
    if (!a) throw closed();
    // Two-step verification was done in the Master Console, so it isn't asked for again.
    const session = await this.auth
      .finishLogin(a.tenantId, a.userId, req.data.device, meta, 'launch', { remember: false })
      .catch((e: unknown) => {
        throw e instanceof AppError && e.status < 500 ? closed() : e;
      });
    await this.record(masterContext([], p.actor), a, 'platform.admin_console_opened', meta.ip);
    return session;
  }

  private async record(
    ctx: MasterContext,
    a: { userId: string; name: string },
    action: string,
    ip: string | null = null,
  ) {
    const { audit, own } = await this.acting.for(ctx);
    await audit.record({
      ctx: own,
      action,
      target: { type: 'user', id: a.userId, label: a.name },
      ip,
    });
  }
}
