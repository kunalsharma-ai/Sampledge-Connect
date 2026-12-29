import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  MADP_KEY_PREFIX,
  makeConnectionCode,
  type MadpLinkCode,
  type MadpLinkView,
  type MadpMembersPage,
  type PanelActivity,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { hashKey } from '../integrations/signing.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { PanelAccess } from './panel-access.js';
import { PanelOversightService } from './panel-oversight.service.js';
import { PanelNetworkService } from './panel-network.service.js';
import { PanelStore } from './panel-store.js';

/**
 * MADP in the Console → Connected apps (docs/panel-network.md → Setting it up): one code to paste in
 * MADP, instead of settings on the server. Who may do it: the admins who connect the other apps.
 */
@Injectable()
export class MadpLinkService {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly store: PanelStore,
    private readonly access: PanelAccess,
    private readonly network: PanelNetworkService,
    private readonly oversight: PanelOversightService,
  ) {}

  async view(ctx: TenantContext): Promise<MadpLinkView> {
    await this.operators.assert(ctx, 'integrations.manage');
    return this.now();
  }

  /** Who came from MADP and how many use SampConnect. To look only: MADP decides about them. */
  async activity(ctx: TenantContext): Promise<PanelActivity> {
    await this.operators.assert(ctx, 'integrations.manage');
    return this.oversight.activity();
  }
  async members(ctx: TenantContext, query: unknown, ip: string | null): Promise<MadpMembersPage> {
    await this.operators.assert(ctx, 'integrations.manage');
    const page = await this.oversight.memberList(query);
    await this.platformAudit.record({
      ctx,
      action: 'platform.madp_members_viewed',
      target: { type: 'madp', id: 'link', label: 'MADP' },
      metadata: { shown: page.items.length },
      ip,
    });
    return page;
  }

  private async now(): Promise<MadpLinkView> {
    const [link, settings, panels, counts] = await Promise.all([
      this.store.link.findOne({ _id: 'link' }),
      this.store.settings(),
      this.store.panels.find({}, { sort: { _id: 1 } }).toArray(),
      this.network.counts(),
    ]);
    return {
      state: !link?.keyHash ? 'none' : link.lastUsedAt ? 'connected' : 'waiting',
      createdAt: link?.keyHash ? link.createdAt.toISOString() : null,
      lastUsedAt: link?.keyHash ? (link.lastUsedAt?.toISOString() ?? null) : null,
      open: settings.enabled,
      people: counts.people,
      panels: panels.map((p) => ({
        panel: p._id,
        name: p.name,
        enabled: p.enabled,
        lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
      })),
    };
  }

  /** A new code. The one before stops at once; members who are using SampConnect notice nothing. */
  async makeCode(ctx: TenantContext, ip: string | null): Promise<MadpLinkCode> {
    await this.operators.assert(ctx, 'integrations.manage');
    const key = `${MADP_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
    const prefix = key.slice(0, MADP_KEY_PREFIX.length + 6);
    await this.store.link.updateOne(
      { _id: 'link' },
      {
        $set: {
          keyHash: hashKey(key),
          keyPrefix: prefix,
          createdAt: new Date(),
          createdBy: ctx.userId,
          lastUsedAt: null,
        },
      },
      { upsert: true },
    );
    await this.access.refresh();
    await this.platformAudit.record({
      ctx,
      action: 'platform.madp_code_made',
      target: { type: 'madp', id: 'link', label: 'MADP' },
      metadata: { prefix },
      ip,
    });
    return {
      link: await this.now(),
      key,
      connectionCode: this.cfg.PUBLIC_API_URL
        ? makeConnectionCode(this.cfg.PUBLIC_API_URL, key)
        : null,
    };
  }

  /**
   * MADP can do nothing here any more, so nobody could look after its members: SampConnect closes for
   * them until it is connected again and switched on there. Their accounts and chats stay.
   */
  async disconnect(ctx: TenantContext, ip: string | null): Promise<MadpLinkView> {
    await this.operators.assert(ctx, 'integrations.manage');
    await this.store.link.updateOne(
      { _id: 'link' },
      { $set: { keyHash: null, keyPrefix: null, lastUsedAt: null } },
    );
    if ((await this.store.settings()).enabled)
      await this.network.updateSettings({ enabled: false }, `console:${ctx.userId}`);
    await this.platformAudit.record({
      ctx,
      action: 'platform.madp_disconnected',
      target: { type: 'madp', id: 'link', label: 'MADP' },
      ip,
    });
    return this.now();
  }
}
