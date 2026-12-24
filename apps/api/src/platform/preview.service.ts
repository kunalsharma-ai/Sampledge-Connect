import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import {
  PREVIEW_MINUTES,
  StartPreviewSchema,
  type PreviewInfo,
  type PreviewSession,
  type PreviewStarted,
} from '@sampledge/contracts';
import {
  PREVIEW_SESSION,
  previewCodeKey,
  previewKey,
  type StoredPreview,
} from '../auth/preview.js';
import { toUserSummary } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { TokenService } from '../auth/token.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';

const CODE_SECONDS = 60;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Preview (docs/console-control.md): a Console Admin sees the app as one person does, to find out
 * why something looks wrong for them. No password is used or changed, no session or device is
 * made for the person, nothing can be changed and nothing private is shown (auth/preview-gate.ts).
 * It ends by itself after 30 minutes. Both audit logs say who looked, at whom and why.
 */
@Injectable()
export class PreviewService {
  constructor(
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async start(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<PreviewStarted> {
    await this.operators.assert(ctx, 'orgs.preview');
    const req = parse(StartPreviewSchema, body);
    const t = this.db.for(tenantId);
    const [tenant, u, m, me] = await Promise.all([
      this.db.tenants.findOne({ _id: tenantId }),
      t.users.findOne({ _id: req.userId }),
      t.memberships.findOne({ userId: req.userId }),
      this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId }),
    ]);
    if (!tenant || tenant.kind === 'network' || tenant.kind === 'console')
      throw notFound('Organization');
    if (!u || !m || u.deletedAt) throw notFound('Person');
    const id = newId();
    const now = Date.now();
    const p: StoredPreview = {
      previewId: id,
      tenantId,
      orgName: tenant.name,
      userId: u._id,
      userName: u.displayName,
      byName: me?.displayName ?? 'Console Admin',
      reason: req.reason,
      startedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + PREVIEW_MINUTES * 60_000).toISOString(),
      by: ctx,
    };
    const code = randomBytes(32).toString('base64url');
    await this.redis.set(previewKey(id), JSON.stringify(p), 'EX', PREVIEW_MINUTES * 60);
    await this.redis.set(previewCodeKey(sha256(code)), id, 'EX', CODE_SECONDS);
    await this.log(p, 'platform.support_preview_started', 'tenant.preview_started', ip);
    return { previewId: id, code, expiresAt: p.expiresAt };
  }

  /** The preview window trades its one-time code for a token that can only read. */
  async open(body: unknown): Promise<PreviewSession> {
    const { code } = parse(z.object({ code: z.string().min(20).max(100) }), body);
    const id = await this.redis.getdel(previewCodeKey(sha256(code)));
    const p = id ? await this.read(id) : null;
    if (!p)
      throw new AppError(
        'NOT_FOUND',
        'This preview link has expired. Start it again in the console.',
      );
    const t = this.db.for(p.tenantId);
    const [tenant, u, member] = await Promise.all([
      this.db.tenants.findOne({ _id: p.tenantId }),
      t.users.findOne({ _id: p.userId }),
      this.sessions.loadMember(p.tenantId, p.userId),
    ]);
    if (!tenant || !u) throw notFound('Person');
    const left = Math.max(1, Math.ceil((Date.parse(p.expiresAt) - Date.now()) / 1000));
    return {
      accessToken: await this.tokens.signAccess(
        { sub: u._id, tid: p.tenantId, sid: `${PREVIEW_SESSION}${p.previewId}`, role: member.role },
        left,
      ),
      preview: info(p),
      user: toUserSummary(u, member.role, { self: true }),
      tenant: { tenantId: tenant._id, slug: tenant.slug, name: tenant.name },
      workspaceId: member.workspaceId,
    };
  }

  /** From the preview window itself. */
  async end(ctx: TenantContext, ip: string | null) {
    const p = ctx.preview ? await this.read(ctx.preview.id) : null;
    if (p && (await this.redis.del(previewKey(p.previewId))))
      await this.log(p, 'platform.support_preview_ended', 'tenant.preview_ended', ip);
    return { ended: true as const };
  }

  private async read(id: string): Promise<StoredPreview | null> {
    const raw = await this.redis.get(previewKey(id));
    return raw ? (JSON.parse(raw) as StoredPreview) : null;
  }

  private log(p: StoredPreview, action: string, orgAction: string, ip: string | null) {
    return this.audit.record({
      ctx: p.by,
      action,
      tenantId: p.tenantId,
      target: { type: 'person', id: p.userId, label: `${p.userName} (${p.orgName})` },
      metadata: { name: p.userName, reason: p.reason },
      ip,
      orgAction,
    });
  }
}

const info = ({ by: _by, ...p }: StoredPreview): PreviewInfo => p;
