import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import {
  CLIENT_APP_REF,
  FULL_LAYOUT,
  SaveAppLayoutSchema,
  partnerAppName,
  type AppLayout,
  type AppLayoutView,
  type MyAppLayout,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SampAppsService } from './samp-apps.service.js';

interface AppLayoutDoc extends AppLayout {
  /** `<app>|<tenantId>`, or `<app>|*` for every client. */
  _id: string;
  app: string;
  tenantId: string | null;
  updatedAt: Date;
  updatedBy: string;
}
const idOf = (app: string, tenantId: string | null) => `${app}|${tenantId ?? '*'}`;
const layoutOf = (d: AppLayout | null | undefined): AppLayout =>
  d ? { open: d.open, connect: d.connect, hidden: d.hidden } : { ...FULL_LAYOUT };

/**
 * What "Open full SampConnect" shows for each connected app (docs/app-layout.md). One setting for all clients of a Samp
 * app, and one of its own for any client; a client's own app has one. No setting means everything shows.
 */
@Injectable()
export class AppLayoutsService {
  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly sampApps: SampAppsService,
  ) {}

  private get docs() {
    return this.raw.collection<AppLayoutDoc>('app_layouts');
  }

  /** The client's own setting, else the one for every client, else everything. */
  async resolve(app: string, tenantId: string): Promise<AppLayout> {
    const rows = await this.docs
      .find({ _id: { $in: [idOf(app, tenantId), idOf(app, null)] } })
      .toArray();
    return layoutOf(rows.find((r) => r.tenantId) ?? rows[0]);
  }

  /** For a tab opened from an app: `from` is a Samp app's key or a client app's public id. */
  async mine(ctx: Pick<TenantContext, 'tenantId'>, from: string): Promise<MyAppLayout> {
    let app = from;
    if (from.startsWith(CLIENT_APP_REF)) {
      const doc = await this.raw
        .collection<{ _id: string; publicId: string; tenantId: string }>('client_apps')
        .findOne(
          { publicId: from.slice(CLIENT_APP_REF.length), tenantId: ctx.tenantId },
          { projection: { _id: 1 } },
        );
      // Removed since, or another client's app: this person's SampConnect is not its business.
      if (!doc) return { connect: true, hidden: [] };
      app = CLIENT_APP_REF + doc._id;
    }
    const { connect, hidden } = await this.resolve(app, ctx.tenantId);
    return { connect, hidden };
  }

  // ─── Console ──────────────────────────────────────────────────────────────

  async view(ctx: TenantContext, app: string, tenantId?: string): Promise<AppLayoutView> {
    const t = await this.target(ctx, app, tenantId, 'orgs.view');
    return this.read(t);
  }

  async save(ctx: TenantContext, app: string, body: unknown, ip: string | null) {
    // Who asks first, then what they sent; `target` below checks the exact right.
    await this.operators.assert(ctx, 'orgs.view');
    const { tenantId, ...layout } = parse(SaveAppLayoutSchema, body);
    const t = await this.target(ctx, app, tenantId, 'orgs.manage');
    const one = t.own ? null : (tenantId ?? null);
    const was = (await this.read(t)).layout;
    await this.docs.updateOne(
      { _id: idOf(app, one) },
      {
        $set: { app, tenantId: one, ...layout, updatedAt: new Date(), updatedBy: ctx.userId },
      },
      { upsert: true },
    );
    await this.changed(ctx, t, ip, {
      open: layout.open,
      connect: layout.connect,
      hidden: layout.hidden.filter((x) => !was.hidden.includes(x)),
      shown: was.hidden.filter((x) => !layout.hidden.includes(x)),
    });
    return this.read(t);
  }

  /** One client follows the setting for all clients again. */
  async follow(ctx: TenantContext, app: string, tenantId: string, ip: string | null) {
    const t = await this.target(ctx, app, tenantId, 'orgs.manage');
    if (!t.own) {
      await this.docs.deleteOne({ _id: idOf(app, tenantId) });
      await this.changed(ctx, t, ip, { follows: 'all clients' });
    }
    return this.read(t);
  }

  /** A client's own app was removed. */
  async forget(clientAppId: string) {
    await this.docs.deleteMany({ app: CLIENT_APP_REF + clientAppId });
  }

  // ─── helpers ──────────────────────────────────────────────────────────────

  private async clients(app: string) {
    const partners = await this.raw
      .collection<{ _id: string; product?: string | null }>('partners')
      .find(
        app === 'sampforce' ? { $or: [{ product: app }, { product: null }] } : { product: app },
        {
          projection: { _id: 1 },
        },
      )
      .toArray();
    const ids = await this.raw
      .collection('partner_orgs')
      .distinct('tenantId', { partnerId: { $in: partners.map((p) => p._id) } });
    return this.db.tenants
      .find({ _id: { $in: ids as string[] } }, { projection: { name: 1 }, sort: { name: 1 } })
      .toArray();
  }

  /** Which app, for whom, and whether this Console Admin may: every client needs the partner links right. */
  private async target(
    ctx: TenantContext,
    app: string,
    tenantId: string | undefined,
    need: 'orgs.view' | 'orgs.manage',
  ) {
    if (app.startsWith(CLIENT_APP_REF)) {
      await this.operators.assert(ctx, need);
      const doc = await this.raw
        .collection<{ _id: string; name: string; tenantId: string; kind: string }>('client_apps')
        .findOne({ _id: app.slice(CLIENT_APP_REF.length), kind: 'own' });
      if (!doc || (tenantId && doc.tenantId !== tenantId)) throw notFound('App connection');
      return { app, name: doc.name, own: true, tenantId: doc.tenantId, clients: [] };
    }
    await this.operators.assert(ctx, tenantId ? need : 'integrations.manage');
    if (!(await this.sampApps.exists(app))) throw notFound('App');
    const clients = await this.clients(app);
    if (tenantId && !clients.some((c) => c._id === tenantId)) throw notFound('Organization');
    return { app, name: partnerAppName(app), own: false, tenantId: tenantId ?? null, clients };
  }

  private async read(t: Awaited<ReturnType<AppLayoutsService['target']>>): Promise<AppLayoutView> {
    const rows = await this.docs.find({ app: t.app }).toArray();
    const all = rows.find((r) => !r.tenantId);
    const one = t.own || !t.tenantId ? null : rows.find((r) => r.tenantId === t.tenantId);
    return {
      app: t.app,
      layout: layoutOf(one ?? all),
      inherited: !t.own && !!t.tenantId && !one,
      clients: t.clients.map((c) => ({
        tenantId: c._id,
        name: c.name,
        own: rows.some((r) => r.tenantId === c._id),
      })),
    };
  }

  private async changed(
    ctx: TenantContext,
    t: Awaited<ReturnType<AppLayoutsService['target']>>,
    ip: string | null,
    metadata: Record<string, unknown>,
  ) {
    // Open tabs read their menu again.
    if (t.tenantId)
      this.realtime.toTenant(t.tenantId, 'entitlements:changed', { reason: 'catalogue' });
    else this.realtime.toEveryone('entitlements:changed', { reason: 'catalogue' });
    this.realtime.toPlatform('platform:changed', {
      area: 'orgs',
      ...(t.tenantId ? { tenantId: t.tenantId } : {}),
    });
    await this.platformAudit.record({
      ctx,
      action: 'platform.app_layout_changed',
      ...(t.tenantId ? { tenantId: t.tenantId } : {}),
      target: { type: 'samp_app', id: t.app, label: t.name },
      metadata,
      ip,
    });
  }
}
