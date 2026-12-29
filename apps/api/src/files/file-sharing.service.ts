import { Body, Controller, Get, Injectable, Put, UseGuards } from '@nestjs/common';
import {
  DEFAULT_FILE_SHARING_POLICY,
  FileSharingPolicySchema,
  tenantCan,
  type FileSharingPolicy,
  type FileSharingState,
} from '@sampledge/contracts';
import { forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PanelAccess } from '../panel-network/panel-access.js';

/**
 * File sharing rules for chats (docs/file-sharing.md); what is in a file is the security gate's
 * job (docs/security.md). They live on the tenant (`fileSharing`)
 * and are changed by people with `storage.manage` (the owner, or a super admin given storage).
 * Changing them emits `tenant:updated` area `files`, so every open app reloads them.
 */
@Injectable()
export class FileSharingService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly panel: PanelAccess,
  ) {}

  async policy(ctx: Pick<TenantContext, 'tenantId' | 'userId'>): Promise<FileSharingPolicy> {
    const t = await this.db.tenants.findOne(
      { _id: ctx.tenantId },
      { projection: { fileSharing: 1 } },
    );
    const r = FileSharingPolicySchema.safeParse(t?.fileSharing ?? {});
    const policy = r.success ? r.data : DEFAULT_FILE_SHARING_POLICY;
    // Members of MADP's panels: 1 MB, whatever the rules say (docs/panel-network.md).
    return (await this.panel.isMember(ctx.userId)) ? { ...policy, maxFileMb: 1 } : policy;
  }

  /** The size MADP set for its members' files; no extra rule for everybody else. */
  assertFits(ctx: TenantContext, sizeBytes: number): Promise<void> {
    return this.panel.assertFileFits(ctx, sizeBytes);
  }

  async state(ctx: TenantContext): Promise<FileSharingState> {
    return {
      policy: await this.policy(ctx),
      canManage: tenantCan(ctx, 'storage.manage'),
    };
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<FileSharingState> {
    if (!tenantCan(ctx, 'storage.manage'))
      throw forbidden('Only the owner or an admin with storage access can change these rules');
    const policy = parse(FileSharingPolicySchema, body);
    policy.blockedExtensions = [...new Set(policy.blockedExtensions)];
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { fileSharing: policy } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'files.rules_updated',
      metadata: {
        maxFileMb: policy.maxFileMb,
        allowed: policy.allowed,
        blockedExtensions: policy.blockedExtensions,
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'files' });
    return this.state(ctx);
  }
}

@Controller('v1/file-sharing')
@UseGuards(AuthGuard)
export class FileSharingController {
  constructor(private readonly svc: FileSharingService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.svc.state(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.svc.setPolicy(ctx, body);
  }
}
