import { Injectable } from '@nestjs/common';
import {
  CONSOLE_TENANT_SLUG,
  DEFAULT_VOICE_SETTINGS,
  VoiceSettingsSchema,
  platformCan,
  tenantCan,
  voiceCategories,
  type VoiceRoute,
  type VoiceRules,
  type VoiceSettings,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PermissionPolicy } from '../platform/permission-policy.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** One team's desk: a workspace's own, or the SampConnect team's in the console. */
export interface VoiceDesk {
  scope: VoiceRoute;
  ctx: TenantContext;
  /** Settings, moderation and analytics, not only answering. */
  manage: boolean;
}

const CACHE_MS = 5_000;

/** Your Voice: who may do what, and each team's settings (docs/your-voice.md → Settings). */
@Injectable()
export class VoiceSettingsService {
  private readonly cache = new Map<string, { at: number; v: VoiceSettings }>();

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly platformAdmins: PlatformAdmins,
    private readonly policy: PermissionPolicy,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly platformAudit: PlatformAudit,
  ) {}

  key(scope: VoiceRoute, tenantId: string): string {
    return scope === 'platform' ? 'platform' : tenantId;
  }

  async get(key: string): Promise<VoiceSettings> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.v;
    const doc = await this.db.voice.settings.findOne({ _id: key });
    const v = doc
      ? (VoiceSettingsSchema.safeParse(doc.settings).data ?? DEFAULT_VOICE_SETTINGS)
      : DEFAULT_VOICE_SETTINGS;
    this.cache.set(key, { at: Date.now(), v });
    return v;
  }

  /** The desk, or FORBIDDEN. `manage` asks for more than answering. */
  async desk(
    ctx: TenantContext,
    scope: VoiceRoute,
    need: 'answer' | 'manage' = 'answer',
  ): Promise<VoiceDesk> {
    if (scope === 'platform') {
      const role = await this.platformAdmins.roleOf(ctx);
      const manage = !!role && platformCan(role, 'content.manage');
      // Answering is support's; ideas and settings belong to the people who run content.
      if (!role || !(need === 'manage' ? manage : platformCan(role, 'support.view')))
        throw forbidden();
      return { scope, ctx, manage };
    }
    const manage = tenantCan(ctx, 'voice.manage');
    if (await this.network.isNetwork(ctx.tenantId)) throw forbidden();
    if (!manage && (need === 'manage' || !(await this.isAgent(ctx)))) throw forbidden();
    return { scope, ctx, manage };
  }

  async standing(ctx: TenantContext): Promise<{ desk: boolean; manage: boolean }> {
    if (await this.network.isNetwork(ctx.tenantId)) return { desk: false, manage: false };
    const manage = tenantCan(ctx, 'voice.manage');
    return { desk: manage || (await this.isAgent(ctx)), manage };
  }

  private async isAgent(ctx: TenantContext): Promise<boolean> {
    return (await this.get(ctx.tenantId)).agentIds.includes(ctx.userId);
  }

  /** The people who answer for a workspace: admins with the permission, and chosen members. */
  async team(tenantId: string): Promise<string[]> {
    const [settings, policy] = await Promise.all([
      this.get(tenantId),
      this.policy.effective(tenantId),
    ]);
    const roles = (['owner', 'admin'] as const).filter((r) => policy[r].includes('voice.manage'));
    const rows = await this.db
      .for(tenantId)
      .memberships.find(
        { $or: [{ role: { $in: roles } }, { userId: { $in: settings.agentIds } }] },
        { projection: { userId: 1 } },
      )
      .toArray();
    return [...new Set(rows.map((r) => r.userId))];
  }

  /** What someone may send to a team, with its categories and file rules. */
  async rules(ctx: TenantContext, route: VoiceRoute): Promise<VoiceRules> {
    const s = await this.get(this.key(route, ctx.tenantId));
    const canSubmit =
      s.whoCanSubmit === 'everyone' ||
      (s.whoCanSubmit === 'members'
        ? ctx.role !== 'guest'
        : ctx.role === 'owner' || ctx.role === 'admin');
    return {
      canSubmit,
      categories: voiceCategories(s),
      files: s.files,
      responseTime: s.responseTime || null,
    };
  }

  async routes(ctx: TenantContext): Promise<VoiceRoute[]> {
    // A personal account has no workspace team.
    return (await this.network.isNetwork(ctx.tenantId)) ? ['platform'] : ['platform', 'org'];
  }

  async save(desk: VoiceDesk, body: unknown, ip: string | null): Promise<VoiceSettings> {
    const next = parse(VoiceSettingsSchema, body);
    if (desk.scope === 'platform') next.agentIds = [];
    else if (next.agentIds.length) {
      const known = await this.db
        .for(desk.ctx.tenantId)
        .memberships.find({ userId: { $in: next.agentIds }, role: { $ne: 'guest' } } as never, {
          projection: { userId: 1 },
        })
        .toArray();
      const ids = new Set(known.map((m) => m.userId));
      next.agentIds = [...new Set(next.agentIds)].filter((id) => ids.has(id));
    }
    if (!voiceCategories(next).length)
      throw new AppError('VALIDATION_FAILED', 'Keep at least one category');
    const key = this.key(desk.scope, desk.ctx.tenantId);
    await this.db.voice.settings.updateOne(
      { _id: key },
      { $set: { settings: next, updatedAt: new Date(), updatedBy: desk.ctx.userId } },
      { upsert: true },
    );
    this.cache.delete(key);
    if (desk.scope === 'platform') {
      await this.platformAudit.record({
        ctx: desk.ctx,
        action: 'platform.voice_settings_changed',
        target: { type: 'voice_settings', id: key, label: 'Your Voice' },
        ip,
      });
      this.realtime.toPlatform('voice:changed', { area: 'settings' });
      this.realtime.toEveryone('voice:changed', { area: 'settings' });
    } else {
      await this.audit.record({
        tenantId: desk.ctx.tenantId,
        actorId: desk.ctx.userId,
        action: 'voice.settings_changed',
        target: { type: 'voice_settings', id: key },
        ip,
      });
      this.realtime.toTenant(desk.ctx.tenantId, 'voice:changed', { area: 'settings' });
    }
    return next;
  }

  /** People a submission can be given to. */
  async assignable(desk: VoiceDesk): Promise<{ userId: string; name: string }[]> {
    let tenantId = desk.ctx.tenantId;
    let ids: string[];
    if (desk.scope === 'platform') {
      const console = await this.db.tenants.findOne(
        { slug: CONSOLE_TENANT_SLUG },
        { projection: { _id: 1 } },
      );
      tenantId = console?._id ?? tenantId;
      const admins = await this.db.platformAdmins.find({ tenantId }).toArray();
      ids = admins.filter((a) => platformCan(a.role, 'support.view')).map((a) => a.userId);
    } else ids = await this.team(tenantId);
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: ids }, status: 'active' },
        { projection: { displayName: 1 }, sort: { displayName: 1 } },
      )
      .toArray();
    return users.map((u) => ({ userId: u._id, name: u.displayName }));
  }
}
