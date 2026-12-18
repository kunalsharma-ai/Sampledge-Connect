import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BrandingInputSchema,
  BrandingSaveSchema,
  DEFAULT_APP_NAME,
  brandLogoPath,
  LOGO_MAX_BYTES,
  tenantCan,
  type Branding,
  type BrandingView,
  type PublicBranding,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { TenantDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { DiscoveryIndexer } from '../network/discovery-index.js';

const DEFAULTS: Branding = BrandingInputSchema.parse({});

/** A logo's decoded image, for `GET /v1/branding/logo/:tenantId`. */
export interface LogoImage {
  type: string;
  bytes: Buffer;
  version: string;
}

/**
 * White-label: per-organization name, logo, colors and sign-in page, stored on the tenant.
 * The tenant document is the one source of truth for the company's name (`name`) and brand
 * (`branding`); every screen, email and page reads it from here (docs/white-label.md).
 */
@Injectable()
export class BrandingService {
  private readonly log = new Logger('BrandingService');

  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
    private readonly discovery: DiscoveryIndexer,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** Short fingerprint of a logo: changes whenever the image does (cache busting). */
  static logoVersion(logo: string | null | undefined): string | null {
    return logo ? createHash('sha256').update(logo).digest('base64url').slice(0, 16) : null;
  }

  /** Versioned image path of the organization's logo under the API, or null without one. */
  static logoPath(t: Pick<TenantDoc, '_id' | 'branding'> | null): string | null {
    if (!t) return null;
    const v = BrandingService.logoVersion(BrandingService.resolve(t).logo);
    return v ? brandLogoPath(t._id, v) : null;
  }

  /** Absolute logo address for emails and other apps (null without a logo or a public URL). */
  logoUrl(t: Pick<TenantDoc, '_id' | 'branding'> | null): string | null {
    const path = BrandingService.logoPath(t);
    const base = this.cfg.PUBLIC_API_URL?.replace(/\/+$/, '');
    return path && base ? `${base}${path}` : null;
  }

  /** The logo as an image. Only the current version is served (an old `v` still gets it). */
  async logoImage(tenantId: string): Promise<LogoImage> {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { branding: 1 } });
    const logo = t ? BrandingService.resolve(t).logo : null;
    const m = logo ? /^data:(image\/[a-z+]+);base64,(.*)$/.exec(logo) : null;
    if (!logo || !m) throw notFound('Logo');
    return {
      type: m[1]!,
      bytes: Buffer.from(m[2]!, 'base64'),
      version: BrandingService.logoVersion(logo)!,
    };
  }

  /**
   * Renames the company (owner in Branding, or SampConnect in the console). Everything that
   * shows the name reads the tenant, except the Network identities of its members, which keep
   * a copy for search: those are updated here too. Every member's app updates live.
   */
  async renameOrganization(tenantId: string, name: string): Promise<boolean> {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    if (!t) throw notFound('Organization');
    if (t.name === name) return false;
    await this.db.tenants.updateOne({ _id: tenantId }, { $set: { name } });
    void this.syncNetworkCopies(tenantId, name);
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'branding' });
    return true;
  }

  /** Members' SampConnect Network identities show their company: keep that name current. */
  private async syncNetworkCopies(tenantId: string, name: string) {
    try {
      const net = await this.network.scoped();
      const rows = await net.network_profiles
        .find({ homeTenantId: tenantId }, { projection: { userId: 1 } })
        .toArray();
      if (!rows.length) return;
      await net.network_profiles.updateMany(
        { homeTenantId: tenantId },
        { $set: { organizationName: name } },
      );
      for (const r of rows) await this.discovery.reindex(r.userId);
    } catch (e) {
      this.log.warn(`network copies of ${tenantId}: ${String(e)}`);
    }
  }

  /** The organization's branding with defaults filled in (older tenants have none or a partial one). */
  static resolve(t: Pick<TenantDoc, 'branding'> | null): Branding {
    const b = (t?.branding ?? {}) as Partial<Branding> & { logoUrl?: string };
    const merged = { ...DEFAULTS, ...b };
    const r = BrandingInputSchema.safeParse(merged);
    return r.success ? r.data : DEFAULTS;
  }

  static displayName(t: Pick<TenantDoc, 'branding'> | null) {
    return BrandingService.resolve(t).appName ?? DEFAULT_APP_NAME;
  }

  async get(ctx: TenantContext): Promise<BrandingView> {
    const t = await this.db.tenants.findOne({ _id: ctx.tenantId });
    if (!t) throw notFound('Organization');
    return this.view(t, tenantCan(ctx, 'tenant.manage'));
  }

  async publicFor(slug: string): Promise<PublicBranding> {
    const t = await this.db.tenants.findOne({ slug, status: 'active' });
    if (!t) throw notFound('Workspace');
    const b = BrandingService.resolve(t);
    return {
      organizationName: t.name,
      displayName: b.appName ?? DEFAULT_APP_NAME,
      logo: b.logo,
      logoVersion: BrandingService.logoVersion(b.logo),
      primary: b.primary,
      secondary: b.secondary,
      mode: b.mode,
      loginMessage: b.loginMessage,
      hidePoweredBy: b.hidePoweredBy,
    };
  }

  async save(ctx: TenantContext, body: unknown): Promise<BrandingView> {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the organization owner can change branding');
    const { organizationName, ...b } = parse(BrandingSaveSchema, body);
    if (b.logo) {
      const bytes = Buffer.from(b.logo.slice(b.logo.indexOf(',') + 1), 'base64');
      if (bytes.length > LOGO_MAX_BYTES)
        throw new AppError('VALIDATION_FAILED', 'The logo must be 256 KB or smaller');
      if (
        b.logo.startsWith('data:image/svg+xml') &&
        /<script|\bon\w+\s*=|javascript:/i.test(bytes.toString('utf8'))
      )
        throw new AppError('VALIDATION_FAILED', 'SVG logos can’t contain scripts');
    }
    const now = new Date();
    const before = BrandingService.resolve(await this.db.tenants.findOne({ _id: ctx.tenantId }));
    await this.db.tenants.updateOne(
      { _id: ctx.tenantId },
      {
        $set: {
          branding: { ...b, updatedAt: now, updatedBy: ctx.userId } as TenantDoc['branding'],
        },
      },
    );
    const changed: string[] = (Object.keys(b) as (keyof Branding)[]).filter(
      (k) => JSON.stringify(b[k]) !== JSON.stringify(before[k]),
    );
    if (organizationName && (await this.renameOrganization(ctx.tenantId, organizationName)))
      changed.push('organizationName');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.branding_updated',
      metadata: { changed },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'branding' });
    return this.get(ctx);
  }

  private view(t: TenantDoc, canManage: boolean): BrandingView {
    const b = BrandingService.resolve(t);
    const meta = (t.branding ?? {}) as { updatedAt?: Date };
    return {
      ...b,
      organizationName: t.name,
      displayName: b.appName ?? DEFAULT_APP_NAME,
      logoVersion: BrandingService.logoVersion(b.logo),
      updatedAt: meta.updatedAt ? new Date(meta.updatedAt).toISOString() : null,
      canManage,
    };
  }
}
