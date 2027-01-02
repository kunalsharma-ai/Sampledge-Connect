import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { MongoServerError, type Db } from 'mongodb';
import {
  CONSOLE_DECISION_MESSAGE,
  CONSOLE_DECISION_REASON,
  AdoptPartnerOrgSchema,
  COMPANY_MATCH_REASON,
  CompanyMatchDecisionSchema,
  CreatePartnerSchema,
  PARTNER_KEY_PREFIX,
  makeConnectionCode,
  PartnerOpenExchangeSchema,
  PartnerOpenSchema,
  PartnerOriginsSchema,
  readConnectionCode,
  partnerAppName,
  PartnerOrgUpsertSchema,
  PartnerPeopleUpsertSchema,
  SAMPFORCE_PROVIDER_ID,
  UpdatePartnerSchema,
  type CompanyMatchView,
  type PartnerCircle,
  type PartnerCredentials,
  type PartnerMe,
  type PartnerOrgLinkView,
  type PartnerProduct,
  type SampledgeModule,
  type PartnerSignOutResult,
  type PartnerOrgResult,
  type PartnerWorkplaceFeatures,
  type WorkplaceActivity,
  type PartnerPeopleResult,
  type PartnerPersonResult,
  type PartnerView,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MONGO_DB } from '../database/database.module.js';
import { PartnerSafetyService } from './partner-safety.service.js';
import { CompanyDoublesService } from './company-doubles.service.js';
import { NetworkPolicyService } from '../network/network-policy.service.js';
import { NetworkService } from '../network/network.service.js';
import { possibleCompanies, PUBLIC_MAIL } from './company-match.js';
import { mergeFeatures, partnerLinks, partnerProducts } from './partner-links.js';
import { AppLinksService } from '../conversations/app-links.service.js';
import { WorkplaceService } from './workplace.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { ARGON2_OPTIONS, AuthService } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';
import { AuditService } from '../audit/audit.service.js';
import { BillingService } from '../billing/billing.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { ModuleKeysService } from '../integrations/module-keys.service.js';
import { RecordsService } from '../integrations/records.service.js';
import { ModuleSettingsService, providerId } from '../integrations/module-settings.service.js';
import { SampAppsService } from './samp-apps.service.js';
import { ClientAppsService } from '../client-apps/client-apps.service.js';
import { hashKey } from '../integrations/signing.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { ApplicationsService } from '../applications/applications.service.js';
import { SampforceSyncService } from '../calendar/sampforce-sync.service.js';
import { IntegrationAccessService } from '../integration-hub/integration-access.service.js';

/**
 * Integrations a partner's organizations get on top of their plan. SampForce's calendar contract is
 * off by default for workspaces (docs/integration-hub.md); SampForce's organizations get it.
 */
const GRANTED: Record<PartnerProduct, string[] | undefined> = {
  sampforce: ['sampforce.calendar'],
};

/** Keys made before SampCrew could be a partner have no product: they are SampForce's. */
const productOf = (p: Pick<PartnerDoc, 'product'> | null | undefined): PartnerProduct =>
  p?.product ?? 'sampforce';

export interface PartnerDoc {
  _id: string;
  /** Missing on keys made before 2026-12-23 (SampForce). */
  product?: PartnerProduct;
  name: string;
  keyPrefix: string;
  keyHash: string;
  origins: string[];
  /** The client whose own copy of the app this is (docs/connecting-apps.md → A client with its own copy). */
  copyFor?: string | null;
  /** Where My Applications opens the app signed in (docs/applications.md → One-click opening). */
  openUrl?: string | null;
  createdAt: Date;
  createdBy: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface PartnerOrgDoc {
  _id: string;
  partnerId: string;
  externalOrgId: string;
  tenantId: string;
  /** `adopted`: an organization that used SampConnect before, linked by a Console operator. */
  origin?: 'created' | 'adopted';
  /** The partner's workplace switches for the whole organization (docs/sampcrew-partner.md → Workplace mode). */
  workplace?: PartnerWorkplaceFeatures | null;
  /** Whether this app keeps the organization active (docs/company-chat.md). */
  status?: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

/** A new client that may be a company another Samp app already has here (docs/company-chat.md). */
interface PartnerOrgRequestDoc {
  _id: string;
  partnerId: string;
  externalOrgId: string;
  name: string;
  ownerEmail: string;
  candidates: string[];
  status: 'waiting' | 'joined' | 'separate';
  createdAt: Date;
  updatedAt: Date;
}

/** One app's link to a person, with what that app last said about them. */
interface PersonLink {
  tenantId: string;
  module: string;
  externalUserId: string;
  userId: string;
  createdAt: Date;
  partnerRole?: 'admin' | 'member' | 'guest';
  partnerStatus?: 'active' | 'inactive';
  partnerId?: string;
  partnerOrgId?: string;
}
const ROLE_RANK = { guest: 0, member: 1, admin: 2 } as const;

export interface PartnerPrincipal {
  partnerId: string;
  name: string;
  /** The module this partner's organizations, people and launches use. */
  product: PartnerProduct;
}

const ExternalOrgId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:@-]+$/);

/** "Frequent Research" -> "frequent-research-k3x9q2": unique, readable, inside the slug rules. */
function slugFor(name: string): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30)
      .replace(/-+$/, '') || 'org';
  return `${base}-${randomBytes(4).toString('hex').slice(0, 6)}`;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * Partner provisioning (docs/sampforce-partner.md): SampForce creates its customers' SampConnect
 * organizations and people, so nobody registers twice. SampForce stays the owner of who people are
 * and what role they hold; SampConnect owns every message, call and file. A partner key only reaches
 * organizations that partner created, and never reads conversations.
 */
@Injectable()
export class PartnerService {
  private readonly log = new Logger(PartnerService.name);

  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly db: TenantDb,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly billing: BillingService,
    private readonly realtime: RealtimePublisher,
    private readonly settings: IntegrationSettingsService,
    private readonly limits: WorkspaceLimitsService,
    private readonly keys: ModuleKeysService,
    private readonly records: RecordsService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly workplace: WorkplaceService,
    private readonly calendarSync: SampforceSyncService,
    private readonly access: IntegrationAccessService,
    private readonly conversations: ConversationsService,
    private readonly apps: ApplicationsService,
    private readonly planExpiry: PlanExpiryService,
    private readonly appLinks: AppLinksService,
    private readonly modules: ModuleSettingsService,
    private readonly sampApps: SampAppsService,
    private readonly clientApps: ClientAppsService,
    private readonly safetyNotices: PartnerSafetyService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly doubles: CompanyDoublesService,
    private readonly networkPolicy: NetworkPolicyService,
    private readonly network: NetworkService,
  ) {}

  private get partners() {
    return this.raw.collection<PartnerDoc>('partners');
  }
  private get orgs() {
    return this.raw.collection<PartnerOrgDoc>('partner_orgs');
  }
  private get requests() {
    return this.raw.collection<PartnerOrgRequestDoc>('partner_org_requests');
  }
  private get personLinks() {
    return this.raw.collection<PersonLink>('identity_links');
  }

  // ─── Console: partner keys ────────────────────────────────────────────────

  private async view(p: PartnerDoc): Promise<PartnerView> {
    const links = await this.orgs
      .find({ partnerId: p._id }, { projection: { tenantId: 1 } })
      .toArray();
    let peopleCount = 0;
    for (const l of links)
      peopleCount += await this.raw
        .collection('identity_links')
        .countDocuments({ tenantId: l.tenantId, module: productOf(p) });
    return {
      partnerId: p._id,
      product: productOf(p),
      name: p.name,
      copyFor: p.copyFor ?? null,
      opensSignedIn: !!p.openUrl,
      keyPrefix: p.keyPrefix,
      origins: p.origins,
      createdAt: p.createdAt.toISOString(),
      lastUsedAt: iso(p.lastUsedAt),
      revokedAt: iso(p.revokedAt),
      orgCount: links.length,
      peopleCount,
      safetyNotice: await this.safetyNotices.view(p._id),
    };
  }

  private newKey(product: PartnerProduct) {
    const key = `${PARTNER_KEY_PREFIX}${product}_${randomBytes(32).toString('base64url')}`;
    return {
      key,
      prefix: key.slice(0, PARTNER_KEY_PREFIX.length + product.length + 7),
      hash: hashKey(key),
    };
  }

  async list(ctx: TenantContext): Promise<PartnerView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const rows = await this.partners.find({}, { sort: { createdAt: -1 } }).toArray();
    return Promise.all(rows.map((p) => this.view(p)));
  }

  async create(ctx: TenantContext, body: unknown, ip: string | null): Promise<PartnerCredentials> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(CreatePartnerSchema, body);
    if (!(await this.sampApps.exists(req.product)))
      throw new AppError('VALIDATION_FAILED', 'Add the app first, then make its key.');
    const k = this.newKey(req.product);
    const doc: PartnerDoc = {
      _id: randomUUID(),
      product: req.product,
      name:
        req.name ??
        (req.copyFor
          ? `${partnerAppName(req.product)} (${req.copyFor})`.slice(0, 80)
          : partnerAppName(req.product)),
      ...(req.copyFor ? { copyFor: req.copyFor } : {}),
      keyPrefix: k.prefix,
      keyHash: k.hash,
      origins: [...new Set(req.origins)],
      createdAt: new Date(),
      createdBy: ctx.userId,
      lastUsedAt: null,
      revokedAt: null,
    };
    await this.partners.insertOne(doc);
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_created',
      target: { type: 'partner', id: doc._id, label: doc.name },
      metadata: { product: doc.product, prefix: doc.keyPrefix, origins: doc.origins },
      ip,
    });
    return { partner: await this.view(doc), partnerKey: k.key, connectionCode: this.code(k.key) };
  }

  async update(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<PartnerView> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(UpdatePartnerSchema, body);
    const doc = await this.partners.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...(req.name ? { name: req.name } : {}),
          ...(req.origins ? { origins: [...new Set(req.origins)] } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Partner');
    await this.syncOrigins(doc);
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_updated',
      target: { type: 'partner', id, label: doc.name },
      metadata: req,
      ip,
    });
    return this.view(doc);
  }

  /** A new key; the old one stops working at once. */
  async renew(ctx: TenantContext, id: string, ip: string | null): Promise<PartnerCredentials> {
    await this.operators.assert(ctx, 'integrations.manage');
    const current = await this.partners.findOne({ _id: id });
    if (!current) throw notFound('Partner');
    const k = this.newKey(productOf(current));
    const doc = await this.partners.findOneAndUpdate(
      { _id: id },
      { $set: { keyPrefix: k.prefix, keyHash: k.hash, revokedAt: null } },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Partner');
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_key_renewed',
      target: { type: 'partner', id, label: doc.name },
      metadata: { prefix: k.prefix },
      ip,
    });
    return { partner: await this.view(doc), partnerKey: k.key, connectionCode: this.code(k.key) };
  }

  async revoke(ctx: TenantContext, id: string, ip: string | null): Promise<PartnerView> {
    await this.operators.assert(ctx, 'integrations.manage');
    const doc = await this.partners.findOneAndUpdate(
      { _id: id },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Partner');
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_revoked',
      target: { type: 'partner', id, label: doc.name },
      ip,
    });
    return this.view(doc);
  }

  /** Every address any live partner or client's own app may show SampConnect inside (the web app's frame-ancestors). */
  async embedOrigins(): Promise<string[]> {
    const [rows, own] = await Promise.all([
      this.partners.find({ revokedAt: null }, { projection: { origins: 1 } }).toArray(),
      this.clientApps.origins(),
    ]);
    return [...new Set([...rows.flatMap((r) => r.origins), ...own])].sort();
  }

  /**
   * The people of this person's company in any of its Samp apps (docs/company-chat.md), so SampConnect inside one of
   * them notifies only for them. Same-organization people only; nobody from Network or another organization.
   */
  async circle(ctx: TenantContext): Promise<PartnerCircle> {
    // Inside the client's own app (docs/client-apps.md) everyone in the organization is a colleague.
    if (
      ctx.context === 'workplace' &&
      !ctx.viaApp &&
      (await this.clientApps.hasOwnApp(ctx.tenantId))
    ) {
      const everyone = await this.db
        .for(ctx.tenantId)
        .users.find({ status: 'active', _id: { $ne: ctx.userId } }, { projection: { _id: 1 } })
        .limit(20_000)
        .toArray();
      return { linked: true, userIds: everyone.map((u) => u._id).sort(), apps: {}, via: null };
    }
    const col = this.personLinks;
    const linkedBy = (products: readonly string[]) =>
      col.findOne(
        { tenantId: ctx.tenantId, userId: ctx.userId, module: { $in: [...products] } },
        { projection: { module: 1 } },
      );
    // The apps this organization is linked to. People can also be linked without their app being a partner here (a
    // module connected by hand): then the circle is that one module's people, SampForce and SampCrew first.
    let modules: string[] = await partnerProducts(this.raw, ctx.tenantId);
    if (!modules.length || !(await linkedBy(modules))) {
      const own = (await linkedBy(['sampforce', 'sampcrew'])) ?? (await linkedBy(['sampbidx']));
      if (!own) return { linked: false, userIds: [], apps: {}, via: ctx.viaApp ?? null };
      modules = [own.module];
    }
    const links = await col
      .find(
        { tenantId: ctx.tenantId, module: { $in: modules }, partnerStatus: { $ne: 'inactive' } },
        { projection: { userId: 1, module: 1 } },
      )
      .limit(20_000)
      .toArray();
    const active = await this.db
      .for(ctx.tenantId)
      .users.find(
        { _id: { $in: [...new Set(links.map((l) => l.userId))] }, status: 'active' },
        { projection: { _id: 1 } },
      )
      .toArray();
    const ids = new Set(active.map((u) => u._id));
    const apps: PartnerCircle['apps'] = {};
    if (modules.length > 1)
      for (const l of links)
        if (ids.has(l.userId)) {
          const list = (apps[l.userId] ??= []);
          const product = l.module as PartnerProduct;
          if (!list.includes(product)) list.push(product);
        }
    ids.delete(ctx.userId);
    return { linked: true, userIds: [...ids].sort(), apps, via: ctx.viaApp ?? null };
  }

  // ─── Partner API ──────────────────────────────────────────────────────────

  /** Resolves `Authorization: Bearer pk_sampforce_...` to a partner. */
  async authenticate(authorization: string | undefined): Promise<PartnerPrincipal> {
    // The connection code (key and address together) works as the key too, so an app may store just that.
    const given = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    const key = readConnectionCode(given)?.partnerKey ?? given;
    if (!key.startsWith(PARTNER_KEY_PREFIX))
      throw new AppError('UNAUTHENTICATED', 'Missing partner key');
    const doc = await this.partners.findOne({
      keyHash: hashKey(key),
      revokedAt: null,
    });
    if (!doc) throw new AppError('UNAUTHENTICATED', 'Invalid or revoked partner key');
    if (!doc.lastUsedAt || Date.now() - doc.lastUsedAt.getTime() > 60_000)
      void this.partners.updateOne({ _id: doc._id }, { $set: { lastUsedAt: new Date() } });
    return { partnerId: doc._id, name: doc.name, product: productOf(doc) };
  }

  /** The key and this SampConnect's API address in one string (docs/connecting-apps.md). */
  private code(key: string): string | null {
    return this.cfg.PUBLIC_API_URL ? makeConnectionCode(this.cfg.PUBLIC_API_URL, key) : null;
  }

  /** `PUT /v1/partner/me/open`: the app is ready for one-click opening, and where. */
  async setOpenUrl(p: PartnerPrincipal, body: unknown): Promise<{ openUrl: string | null }> {
    const { openUrl } = parse(PartnerOpenSchema, body);
    const before = await this.partners.findOneAndUpdate(
      { _id: p.partnerId },
      { $set: { openUrl } },
      { returnDocument: 'before' },
    );
    if (!before) throw notFound('Partner');
    if ((before.openUrl ?? null) !== openUrl)
      await this.platformAudit.record({
        ctx: null,
        action: 'platform.partner_updated',
        target: { type: 'partner', id: p.partnerId, label: before.name },
        metadata: { openUrl, by: 'app' },
        ip: null,
      });
    return { openUrl };
  }

  /** `POST /v1/partner/open/exchange`: whose one-time code this is. Works once. */
  exchangeOpen(p: PartnerPrincipal, body: unknown, ip: string | null) {
    return this.apps.exchangeOpen(p.partnerId, parse(PartnerOpenExchangeSchema, body).code, ip);
  }

  /**
   * `PUT /v1/partner/me/origins`: the app names the web addresses it opens SampConnect in, so the Console never asks
   * for them. Only adds; the Console can still remove one. A key holder can already open SampConnect for its people,
   * so letting it say where adds no access.
   */
  async addOwnOrigins(p: PartnerPrincipal, body: unknown): Promise<string[]> {
    const req = parse(PartnerOriginsSchema, body);
    const doc = await this.partners.findOne({ _id: p.partnerId });
    if (!doc) throw notFound('Partner');
    const fresh = req.origins.filter((o) => !doc.origins.includes(o));
    if (!fresh.length) return doc.origins;
    const origins = [...doc.origins, ...fresh].slice(-10);
    const after = (await this.partners.findOneAndUpdate(
      { _id: p.partnerId },
      { $set: { origins } },
      { returnDocument: 'after' },
    ))!;
    await this.syncOrigins(after);
    await this.platformAudit.record({
      ctx: null,
      action: 'platform.partner_updated',
      target: { type: 'partner', id: p.partnerId, label: doc.name },
      metadata: { origins: fresh, by: 'app' },
      ip: null,
    });
    return origins;
  }

  async me(p: PartnerPrincipal): Promise<Omit<PartnerMe, 'webUrl'>> {
    const doc = await this.partners.findOne({ _id: p.partnerId });
    return {
      partnerId: p.partnerId,
      product: p.product,
      name: p.name,
      origins: doc?.origins ?? [],
      orgCount: await this.orgs.countDocuments({ partnerId: p.partnerId }),
    };
  }

  /** The tenant behind one of this partner's organizations; another partner's (or any other) is "not found". */
  async tenantOf(p: PartnerPrincipal, externalOrgId: string, open = true): Promise<string> {
    const link = await this.orgs.findOne({
      partnerId: p.partnerId,
      externalOrgId: parse(ExternalOrgId, externalOrgId),
    });
    if (!link) throw notFound('Organization');
    if (open) await this.assertNotClosed(link.tenantId);
    return link.tenantId;
  }

  /**
   * SampConnect's console closed it: a partner can neither use nor reopen it. An organization the
   * partner itself suspended stays theirs to bring back.
   */
  private async assertNotClosed(tenantId: string) {
    const t = await this.db.tenants.findOne({ _id: tenantId });
    if (t && (t.archive || t.termination || t.lockdown || t.suspension))
      throw new AppError(
        'CONFLICT',
        t.archive
          ? 'This organization is archived in SampConnect'
          : 'SampConnect has closed this organization. Only SampConnect can open it again.',
        { reason: t.archive ? 'archived' : 'closed_by_sampconnect' },
      );
  }

  /** The partner module's chat widget origins follow the partner's addresses (CORS for the widget). */
  private async syncOrigins(partner: PartnerDoc) {
    const links = await this.orgs.find({ partnerId: partner._id }).toArray();
    for (const l of links)
      await this.saveModule(productOf(partner), l.tenantId, {
        widgetOrigins: partner.origins.join(','),
      });
  }

  private async saveModule(
    product: PartnerProduct,
    tenantId: string,
    values: Record<string, string>,
  ) {
    this.modules.ensure(product as SampledgeModule);
    const r = await this.settings.get(tenantId, providerId(product as SampledgeModule));
    await this.settings.save(
      { tenantId },
      providerId(product as SampledgeModule),
      { enabled: r?.source === 'tenant' ? r.enabled || true : true, values },
      null,
    );
  }

  async upsertOrg(
    p: PartnerPrincipal,
    externalOrgIdRaw: string,
    body: unknown,
  ): Promise<PartnerOrgResult> {
    const externalOrgId = parse(ExternalOrgId, externalOrgIdRaw);
    const req = parse(PartnerOrgUpsertSchema, body);
    const partner = (await this.partners.findOne({ _id: p.partnerId }))!;
    const product = productOf(partner);
    // A client's own server is not ours: what it says about an email proves nothing, so it never joins another
    // organization by itself. A Console Admin answers "Same company?" instead.
    const own = !!partner.copyFor;
    if (own) req.owner.emailProved = undefined;
    let link = await this.orgs.findOne({ partnerId: p.partnerId, externalOrgId });
    let created = false;
    let joined = false;
    let ownerUserId: string;
    if (!link) {
      // A client that was made in the Console with "In a Samp app" (docs/client-apps.md) waits for this call.
      const waiting = own ? null : await this.clientApps.expected(product, req.owner.email);
      if (waiting) {
        await this.joinWaiting(partner, externalOrgId, waiting);
        link = await this.orgs.findOne({ partnerId: p.partnerId, externalOrgId });
        joined = true;
      }
    }
    if (!link && req.owner.emailProved) {
      // The same person, proved on both sides, already runs this company here: join it, no second organization.
      const mine = await this.ownOrganization(p, externalOrgId, req.owner.email);
      if (mine) {
        await this.joinWaiting(partner, externalOrgId, mine);
        await this.requests.updateOne(
          { partnerId: p.partnerId, externalOrgId, status: 'waiting' },
          { $set: { status: 'joined', updatedAt: new Date() } },
        );
        link = await this.orgs.findOne({ partnerId: p.partnerId, externalOrgId });
        joined = true;
      }
    }
    if (link && link.origin === 'created' && req.owner.emailProved) {
      // Made here twice before apps joined the company's own organization: put together by itself when the same
      // proved owner runs the other one (docs/company-chat.md → Here twice). Nothing happens otherwise.
      const mine = await this.ownOrganization(p, externalOrgId, req.owner.email);
      if (
        mine &&
        mine !== link.tenantId &&
        (await this.doubles.putTogetherByItself(mine, link.tenantId))
      ) {
        // The app's module key moved with it and keeps working, so no new key is issued.
        link = await this.orgs.findOne({ partnerId: p.partnerId, externalOrgId });
      }
    }
    if (!link) {
      await this.assertNotSameCompany(p, externalOrgId, req);
      const t = await this.auth.provisionTenant({
        slug: slugFor(req.name),
        name: req.name,
        ownerEmail: req.owner.email,
        ownerName: req.owner.name,
        // Nobody knows this: people sign in through the partner (or set one with "Forgot password").
        password: randomBytes(32).toString('base64url'),
      });
      ownerUserId = t.user._id;
      try {
        await this.orgs.insertOne({
          _id: randomUUID(),
          partnerId: p.partnerId,
          externalOrgId,
          tenantId: t.tenant._id,
          origin: 'created',
          status: req.status,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      } catch (e) {
        // A parallel call made it first: keep that one, drop ours.
        await t.undo();
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        return this.upsertOrg(p, externalOrgId, body);
      }
      created = true;
      // The company's people now see this app's name and logo.
      this.realtime.toTenant(t.tenant._id, 'samp-apps:changed');
      link = (await this.orgs.findOne({ partnerId: p.partnerId, externalOrgId }))!;
      const tdb = this.db.for(link.tenantId);
      await tdb.users.updateOne({ _id: ownerUserId }, { $set: { passwordUnset: true } });
      await this.db.tenants.updateOne({ _id: link.tenantId }, {
        $set: {
          partner: { partnerId: p.partnerId, name: partner.name, externalOrgId },
          ...(GRANTED[product]?.length ? { 'limits.grantedIntegrations': GRANTED[product] } : {}),
        },
      } as never);
      await this.records.saveLink(
        link.tenantId,
        product as SampledgeModule,
        req.owner.externalUserId,
        ownerUserId,
        req.owner.email,
        'manual',
      );
      await this.rememberPerson(link.tenantId, product, req.owner.externalUserId, 'admin', true);
      await this.audit.record({
        tenantId: link.tenantId,
        actorId: null,
        action: 'tenant.created',
        target: { type: 'tenant', id: link.tenantId },
        metadata: { by: partner.name, externalOrgId },
      });
    } else {
      const owner = await this.db.for(link.tenantId).memberships.findOne({ role: 'owner' });
      ownerUserId = owner?.userId ?? '';
      await this.orgs.updateOne({ _id: link._id }, { $set: { updatedAt: new Date() } });
    }
    const tenantId = link.tenantId;
    const tenant = await this.db.tenants.findOne({ _id: tenantId });
    if (!tenant) throw notFound('Organization');
    // Only SampConnect's console opens what it closed.
    await this.assertNotClosed(tenantId);
    // The company's first app names it; another app's spelling of the name changes nothing.
    if (tenant.name !== req.name && (tenant.partner?.partnerId ?? p.partnerId) === p.partnerId)
      await this.db.tenants.updateOne({ _id: tenantId }, { $set: { name: req.name } });
    await this.applyOrgStatus(tenantId, tenant.status, link, req.status);
    await this.saveModule(product, tenantId, {
      widgetOrigins: partner.origins.join(','),
      ...(req.module
        ? {
            baseUrl: req.module.baseUrl,
            ...(req.module.apiKey ? { apiKey: req.module.apiKey, mode: 'live' } : {}),
          }
        : {}),
    });
    if (req.features) {
      await this.orgs.updateOne({ _id: link._id }, { $set: { workplace: req.features } });
      await this.applyOrgFeatures(tenantId);
    }
    let moduleKey: PartnerOrgResult['moduleKey'] = null;
    if (created || joined || req.issueModuleKey) {
      const ctx = { tenantId, userId: ownerUserId } as TenantContext;
      const k = await this.keys.issue(ctx, product, {
        generateSigningSecret: true,
        partnerApp: true,
      });
      moduleKey = { connectApiKey: k.connectApiKey, signingSecret: k.signingSecret! };
    }
    await this.listInNetwork(tenantId, ownerUserId);
    // SampForce's calendar contract is SampForce's alone: another partner's organizations don't get it.
    const calendarKey =
      req.calendar && product === 'sampforce'
        ? await this.wireCalendar(tenantId, ownerUserId, req.calendar)
        : null;
    // SampForce's single sign-on entry is SampForce's alone, like the calendar.
    const sso =
      req.sso && product === 'sampforce'
        ? await this.apps.wireSampforce(tenantId, ownerUserId, req.sso)
        : null;
    const now = (await this.db.tenants.findOne({ _id: tenantId }))!;
    return {
      externalOrgId,
      tenantId,
      slug: now.slug,
      name: now.name,
      status: now.status === 'suspended' ? 'suspended' : 'active',
      created,
      ownerUserId,
      moduleKey,
      calendarKey,
      sso,
    };
  }

  /**
   * Kunal, 2026-12-28: everyone an app creates can be found in SampConnect Network, whether or not the company uses
   * SampConnect itself. A company an app brings here lists its members in Network, unless one of its admins already
   * chose otherwise (Administration → SampConnect Network). Each person can still hide themselves.
   */
  private async listInNetwork(tenantId: string, actorId: string) {
    const saved = await this.db.for(tenantId).tenant_settings.findOne({});
    if (saved?.networkPolicy || !actorId) return;
    const now = await this.networkPolicy.get(tenantId);
    if (!now.enabled || now.listMembers) return;
    await this.networkPolicy.set(tenantId, actorId, { ...now, listMembers: true });
  }

  private async joinWaiting(partner: PartnerDoc, externalOrgId: string, tenantId: string) {
    await this.assertNotClosed(tenantId);
    await this.linkOrg(partner, externalOrgId, tenantId);
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'tenant.partner_linked',
      target: { type: 'tenant', id: tenantId },
      metadata: { by: partner.name, externalOrgId },
    });
  }

  /**
   * The organization the partner's owner already runs here (docs/sampforce-partner.md → Same email, one account): the
   * one open organization, without this app yet, where an account with that email is the owner (or an admin, for a
   * company mail domain) and its address is proved here too. The partner proved it on its side. None, or more than one,
   * and a Console Admin decides as before; so does a company a Console Admin already called a different one.
   */
  private async ownOrganization(
    p: PartnerPrincipal,
    externalOrgId: string,
    email: string,
  ): Promise<string | null> {
    const known = await this.requests.findOne({ partnerId: p.partnerId, externalOrgId });
    if (known?.status === 'separate') return null;
    const accounts = await this.raw
      .collection<{ _id: string; tenantId: string }>('users')
      .find(
        { email: email.toLowerCase(), status: 'active' },
        { projection: { _id: 1, tenantId: 1 } },
      )
      .toArray();
    const company = !PUBLIC_MAIL.test(email.toLowerCase().split('@')[1] ?? '');
    const found = new Set<string>();
    for (const a of accounts) {
      const t = await this.db.tenants.findOne({
        _id: a.tenantId,
        archive: null,
        termination: null,
        mergedInto: null,
        status: { $ne: 'suspended' },
        kind: { $nin: ['network', 'console'] },
      } as never);
      if (!t) continue;
      if ((await partnerProducts(this.raw, t._id)).includes(p.product)) continue;
      const m = await this.db.for(t._id).memberships.findOne({ userId: a._id });
      if (!m || !(m.role === 'owner' || (m.role === 'admin' && company))) continue;
      const user = await this.db.for(t._id).users.findOne({ _id: a._id });
      if (!user || !(await this.emailProved(user))) continue;
      found.add(t._id);
    }
    return found.size === 1 ? [...found][0]! : null;
  }

  /**
   * This company may already be here, from another Samp app or by itself (docs/company-chat.md). Then nothing is made until a Console
   * Admin says once whether it is the same company; the partner tries again by itself and gets the answer.
   */
  private async assertNotSameCompany(
    p: PartnerPrincipal,
    externalOrgId: string,
    req: { name: string; owner: { email: string } },
  ) {
    const key = { partnerId: p.partnerId, externalOrgId };
    const known = await this.requests.findOne(key);
    if (known?.status === 'separate') return;
    const candidates = await possibleCompanies(this.raw, p.product, {
      name: req.name,
      ownerEmail: req.owner.email,
    });
    if (!candidates.length) {
      if (known) await this.requests.deleteOne({ _id: known._id, status: 'waiting' });
      return;
    }
    const now = new Date();
    await this.requests.updateOne(
      key,
      {
        $set: { name: req.name, ownerEmail: req.owner.email, candidates, updatedAt: now },
        $setOnInsert: { _id: randomUUID(), status: 'waiting', createdAt: now },
      },
      { upsert: true },
    );
    throw new AppError(
      'CONFLICT',
      'This company may already use SampConnect. A Console Admin confirms it once in the SampConnect Console, under Partner links.',
      { reason: COMPANY_MATCH_REASON },
    );
  }

  /**
   * Active while any of the company's apps keeps it active. When only one of several apps suspends it, the
   * organization goes on; people who came only through that app are signed out and cannot be launched from it.
   */
  private async applyOrgStatus(
    tenantId: string,
    current: string,
    link: PartnerOrgDoc,
    wanted: 'active' | 'suspended',
  ) {
    const was = link.status ?? (current === 'suspended' ? 'suspended' : 'active');
    if (link.status !== wanted) {
      await this.orgs.updateOne({ _id: link._id }, { $set: { status: wanted } });
      this.appLinks.forget(tenantId);
    }
    const links = await partnerLinks(this.raw, tenantId);
    const status = links.some((l) =>
      l._id === link._id ? wanted === 'active' : l.status !== 'suspended',
    )
      ? 'active'
      : 'suspended';
    const users = () =>
      this.db
        .for(tenantId)
        .users.find({}, { projection: { _id: 1 } })
        .toArray();
    if (current !== status) {
      await this.db.tenants.updateOne({ _id: tenantId }, { $set: { status } });
      if (status === 'suspended')
        for (const u of await users())
          await this.sessions.revokeAllForUser(tenantId, u._id, 'partner_suspended');
    } else if (status === 'active' && wanted === 'suspended' && was !== 'suspended') {
      const product = links.find((l) => l._id === link._id)!.product;
      const rest = links.filter((l) => l._id !== link._id).map((l) => l.product as string);
      const mine = await this.personLinks.distinct('userId', { tenantId, module: product });
      const elsewhere = new Set(
        await this.personLinks.distinct('userId', {
          tenantId,
          module: { $in: rest },
          partnerStatus: { $ne: 'inactive' },
        }),
      );
      for (const userId of mine)
        if (!elsewhere.has(userId))
          await this.sessions.revokeAllForUser(tenantId, userId, 'partner_suspended');
    }
    if (links.length > 1 && was !== wanted) await this.planExpiry.refreshPartnerPlan(tenantId);
  }

  /** The switches of all the company's apps together. */
  private async applyOrgFeatures(tenantId: string) {
    const links = await partnerLinks(this.raw, tenantId);
    if (!links.some((l) => l.workplace)) return;
    await this.workplace.applyRules(
      tenantId,
      { kind: 'workspace' },
      mergeFeatures(links.map((l) => l.workplace)),
    );
  }

  /** Whether this app may open SampConnect for its people here: it has not suspended the company itself. */
  async mayLaunch(tenantId: string, product: string): Promise<boolean> {
    const link = (await partnerLinks(this.raw, tenantId)).find((l) => l.product === product);
    return link?.status !== 'suspended';
  }

  /**
   * SampForce's calendar sync with no admin steps (docs/sampforce-calendar.md → Made by SampForce): SampForce's
   * webhook address and secret are saved and the sync turned on, the organization is given the SampForce calendar
   * (an organization made before that grant existed gets it now), and everyone in it may use calendar and meetings:
   * SampForce decides who is in the organization, so a rule that left people out (or nobody in) is opened up again.
   * Only people an admin took out by name stay out. A calendar key is made when asked.
   */
  private async wireCalendar(
    tenantId: string,
    ownerUserId: string,
    c: { webhookUrl: string; signingSecret: string; issueKey: boolean },
  ): Promise<PartnerOrgResult['calendarKey']> {
    await this.settings.save(
      { tenantId },
      SAMPFORCE_PROVIDER_ID,
      { enabled: true, values: { webhookUrl: c.webhookUrl, signingSecret: c.signingSecret } },
      null,
    );
    await this.db.tenants.updateOne({ _id: tenantId }, {
      $addToSet: { 'limits.grantedIntegrations': SAMPFORCE_PROVIDER_ID },
    } as never);
    await this.limits.invalidate(tenantId);
    await this.db.for(tenantId).integration_access.updateOne(
      { integrationId: SAMPFORCE_PROVIDER_ID },
      {
        $set: { enabled: true, mode: 'everyone', disabledFeatures: [] },
        $setOnInsert: {
          integrationId: SAMPFORCE_PROVIDER_ID,
          userIds: [],
          groupIds: [],
          excludedUserIds: [],
          // The organization's owner: partner-made organizations have no other admin at first.
          updatedBy: ownerUserId,
          updatedAt: new Date(),
        },
      } as never,
      { upsert: true },
    );
    await this.access.invalidate(tenantId, SAMPFORCE_PROVIDER_ID);
    if (!c.issueKey) return null;
    const k = await this.calendarSync.issueKey(
      { tenantId, userId: ownerUserId } as TenantContext,
      { name: 'SampForce (made automatically)' },
      { check: false },
    );
    return { key: k.key, apiBaseUrl: k.apiBaseUrl };
  }

  /**
   * The direct chat between a linked person and another linked person of the organization (made if there is none),
   * for a launch that opens it. Null when the other person is not linked or a rule refuses the chat.
   */
  async directChatId(
    product: string,
    tenantId: string,
    userId: string,
    otherExternalId: string,
  ): Promise<string | null> {
    const link = await this.raw
      .collection<{ tenantId: string; module: string; externalUserId: string; userId: string }>(
        'identity_links',
      )
      .findOne({ tenantId, module: product, externalUserId: otherExternalId });
    if (!link || link.userId === userId) return null;
    const me = await this.db.for(tenantId).memberships.findOne({ userId });
    if (!me) return null;
    const ctx = {
      tenantId,
      userId,
      sessionId: 'partner',
      deviceId: 'partner',
      role: me.role,
      workspaceId: me.workspaceId,
    } as TenantContext;
    // The app's own chat with that person (docs/app-chats.md); modules that are no partner app have none.
    const app = (await this.appLinks.sharedNow(tenantId, userId, link.userId)).find(
      (a) => a === product,
    );
    try {
      return (await this.conversations.create(ctx, { kind: 'dm', memberIds: [link.userId], app }))
        .conversationId;
    } catch (e) {
      if (e instanceof AppError) return null;
      throw e;
    }
  }

  /** Direct chats between this person and the listed people of the organization (by the partner's ids). */
  private async ensureDms(
    product: PartnerProduct,
    tenantId: string,
    userId: string,
    externalIds: string[],
  ) {
    const links = await this.raw
      .collection<{ tenantId: string; module: string; externalUserId: string; userId: string }>(
        'identity_links',
      )
      .find({ tenantId, module: product, externalUserId: { $in: externalIds } })
      .toArray();
    const t = this.db.for(tenantId);
    const me = await t.memberships.findOne({ userId });
    if (!me) return;
    for (const other of new Set(links.map((l) => l.userId))) {
      if (other === userId) continue;
      const ctx = {
        tenantId,
        userId,
        sessionId: 'partner',
        deviceId: 'partner',
        role: me.role,
        workspaceId: me.workspaceId,
      } as TenantContext;
      try {
        await this.conversations.create(ctx, { kind: 'dm', memberIds: [other], app: product });
      } catch (e) {
        // A deactivated person, or a rule that refuses: that chat is skipped, the rest are made.
        if (!(e instanceof AppError)) throw e;
      }
    }
  }

  async getOrg(p: PartnerPrincipal, externalOrgId: string) {
    // Also for a closed organization: the partner should see that it is.
    const tenantId = await this.tenantOf(p, externalOrgId, false);
    const t = await this.db.tenants.findOne({ _id: tenantId });
    const people = await this.raw
      .collection('identity_links')
      .countDocuments({ tenantId, module: p.product });
    return { externalOrgId, tenantId, slug: t?.slug, name: t?.name, status: t?.status, people };
  }

  /**
   * Creates, links, updates or deactivates people. Idempotent: the same list twice changes nothing
   * the second time. Someone who already has an account in this organization with the same email
   * is linked, never duplicated. Each person succeeds or fails on their own.
   */
  async upsertPeople(
    p: PartnerPrincipal,
    externalOrgId: string,
    body: unknown,
  ): Promise<PartnerPeopleResult> {
    const tenantId = await this.tenantOf(p, externalOrgId);
    const req = parse(PartnerPeopleUpsertSchema, body);
    // A client's own copy cannot vouch for an email (upsertOrg).
    if ((await this.partners.findOne({ _id: p.partnerId }))?.copyFor)
      for (const person of req.people) person.emailProved = undefined;
    const results: PartnerPersonResult[] = [];
    const changed: string[] = [];
    for (const person of req.people) {
      try {
        const r = await this.upsertPerson(p.product, tenantId, person);
        if (r.userId) await this.tagLink(p, tenantId, externalOrgId, person.externalUserId);
        if (r.outcome !== 'unchanged' && r.userId) changed.push(r.userId);
        if (person.features && r.userId)
          await this.workplace.applyPerson(
            tenantId,
            p.product,
            person.externalUserId,
            r.userId,
            person.features,
            await partnerProducts(this.raw, tenantId),
          );
        if (r.userId && person.dmWith?.length && person.status === 'active')
          await this.ensureDms(p.product, tenantId, r.userId, person.dmWith);
        results.push(r);
      } catch (e) {
        const message = e instanceof AppError ? e.message : 'Something went wrong. Try again.';
        if (!(e instanceof AppError))
          this.log.warn(`partner person failed: ${(e as Error).message}`);
        results.push({
          externalUserId: person.externalUserId,
          userId: null,
          outcome: 'failed',
          error: message,
        });
      }
    }
    this.appLinks.forget(tenantId);
    // New people show in SampConnect Network at once, not only at the next scheduled listing.
    if (changed.length)
      void this.network
        .listMembers(tenantId)
        .catch((e: unknown) => this.log.warn(`listing ${tenantId} in Network: ${String(e)}`));
    if (changed.length) {
      void this.billing.syncSeats(tenantId);
      for (const userId of changed)
        this.realtime.toTenant(tenantId, 'directory:updated', { userId });
    }
    return { results };
  }

  private async upsertPerson(
    product: PartnerProduct,
    tenantId: string,
    person: z.output<typeof PartnerPeopleUpsertSchema>['people'][number],
  ): Promise<PartnerPersonResult> {
    const t = this.db.for(tenantId);
    const w = this.raw.collection<{
      tenantId: string;
      module: string;
      externalUserId: string;
      userId: string;
    }>('identity_links');
    const link = await w.findOne({
      tenantId,
      module: product,
      externalUserId: person.externalUserId,
    });
    let user = link ? await t.users.findOne({ _id: link.userId }) : null;
    const done = (
      outcome: PartnerPersonResult['outcome'],
      userId: string,
    ): PartnerPersonResult => ({
      externalUserId: person.externalUserId,
      userId,
      outcome,
      error: null,
    });
    const wantsActive = person.status === 'active';

    const guest = person.role === 'guest';
    if (!user) {
      // Someone already in this organization with that email: link them (no second account).
      user = await t.users.findOne({ email: person.email });
      if (user) {
        // Matching email is not proof of ownership (an organization joined through "Link existing
        // organization" can hold accounts people made themselves). Link only an address proved to
        // belong to that account; otherwise the person proves it once with Forgot password (which
        // verifies the address) and the next sync links them.
        if (!(await this.emailProved(user)) && !(await this.vouchedFor(tenantId, user._id))) {
          if (!person.emailProved || guest)
            throw new AppError(
              'CONFLICT',
              'A SampConnect account with this email exists but the email is not verified yet. Ask the person to verify it in SampConnect (Forgot password), then sync again.',
            );
          await this.claimForProvedOwner(tenantId, user._id);
        }
        // SampCrew's support guest needs its own account; SampForce's Console guest who is already a member stays one.
        if (
          guest &&
          product === 'sampcrew' &&
          (await t.memberships.findOne({ userId: user._id }))?.role !== 'guest'
        )
          throw new AppError(
            'CONFLICT',
            'A member already uses that email; a guest needs its own address',
          );
        await this.records.saveLink(
          tenantId,
          product as SampledgeModule,
          person.externalUserId,
          user._id,
          person.email,
          'manual',
        );
        const r = await this.applyChanges(tenantId, product, user._id, person);
        await this.rememberPerson(
          tenantId,
          product,
          person.externalUserId,
          person.role,
          wantsActive,
        );
        return done(
          r === 'unchanged' ? 'linked' : r === 'deactivated' ? 'deactivated' : 'linked',
          user._id,
        );
      }
      if (!wantsActive)
        return {
          externalUserId: person.externalUserId,
          userId: null,
          outcome: 'unchanged',
          error: null,
        };
      // A new account: no password anyone knows, no invitation, no separate sign-up.
      // Guests take no place (docs/sampforce-partner.md → Guests).
      const create = () => this.createPerson(tenantId, product, person);
      return done('created', await (guest ? create() : this.limits.withUserSlot(tenantId, create)));
    }

    const r = await this.applyChanges(tenantId, product, user._id, person);
    await this.rememberPerson(tenantId, product, person.externalUserId, person.role, wantsActive);
    return done(r, user._id);
  }

  /**
   * Notes which connection and company sent this link, so one-click opening picks the person's account in that company
   * and never one another company of the app (or an account it deleted and made again) left behind (ADR 0223 on
   * SampForce). Nothing is switched off: chat and launch keep every link as before.
   */
  private async tagLink(
    p: PartnerPrincipal,
    tenantId: string,
    externalOrgId: string,
    externalUserId: string,
  ) {
    await this.personLinks.updateOne(
      { tenantId, module: p.product, externalUserId },
      { $set: { partnerId: p.partnerId, partnerOrgId: externalOrgId } },
    );
  }

  /** What this app says about the person, for when another app of the company speaks about them too. */
  private async rememberPerson(
    tenantId: string,
    module: PartnerProduct,
    externalUserId: string,
    role: 'admin' | 'member' | 'guest',
    active: boolean,
  ) {
    await this.personLinks.updateOne(
      { tenantId, module, externalUserId },
      { $set: { partnerRole: role, partnerStatus: active ? 'active' : 'inactive' } },
    );
  }

  /**
   * The partner proved the address belongs to its person, and this account never proved it here. The account is that
   * person's from now on: its address counts as verified, and a password someone may have chosen before (and every
   * session) stops working, so only the address's owner gets in: through the app, or with Forgot password.
   */
  private async claimForProvedOwner(tenantId: string, userId: string) {
    await this.db.for(tenantId).users.updateOne({ _id: userId }, {
      $set: {
        emailVerifiedAt: new Date(),
        passwordUnset: true,
        passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS),
      },
    } as never);
    await this.sessions.revokeAllForUser(tenantId, userId, 'email_claimed');
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'user.email_claimed',
      target: { type: 'user', id: userId },
      metadata: { by: 'partner' },
    });
  }

  /**
   * A member of an organization a SampConnect Console Admin joined to the app ("Same company", "Link existing
   * organization"). That admin vouches for the organization. Its members were added by its own admins, by address, and
   * nobody knows the password of one who has not opened the invitation yet. A guest is not of the company.
   */
  private async vouchedFor(tenantId: string, userId: string): Promise<boolean> {
    if (!(await this.orgs.findOne({ tenantId, origin: 'adopted' }))) return false;
    const m = await this.db.for(tenantId).memberships.findOne({ userId });
    return !!m && m.role !== 'guest';
  }

  /**
   * True when the account's email is proved to be its owner's: opened a link we emailed, signed in
   * with a provider that vouched for the address, or was made without a password anyone chose
   * (by this or another partner, or an admin invitation not yet taken).
   */
  private async emailProved(user: {
    _id: string;
    email: string;
    emailVerifiedAt?: Date | null;
    passwordUnset?: boolean;
  }): Promise<boolean> {
    if (user.emailVerifiedAt) return true;
    const email = user.email.toLowerCase();
    const vouched = await this.db.socialIdentities
      .find({ userId: user._id, emailVerified: true })
      .toArray();
    if (vouched.some((v) => v.email?.toLowerCase() === email)) return true;
    // Made by a partner (no one knows its password): no person could have claimed the address.
    if (user.passwordUnset && !(await this.db.socialIdentities.findOne({ userId: user._id })))
      return true;
    return false;
  }

  private async createPerson(
    tenantId: string,
    product: PartnerProduct,
    person: z.output<typeof PartnerPeopleUpsertSchema>['people'][number],
  ): Promise<string> {
    const t = this.db.for(tenantId);
    const guest = person.role === 'guest';
    let user;
    const ws = await t.workspaces.findOne({ isDefault: true });
    if (!ws) throw new AppError('INTERNAL', 'Workspace missing');
    const now = new Date();
    try {
      user = await t.users.insertOne({
        email: person.email,
        passwordHash: await argon2.hash(randomBytes(32).toString('base64url'), ARGON2_OPTIONS),
        passwordUnset: true,
        displayName: person.name,
        title: person.title ?? null,
        status: 'active',
        createdAt: now,
        ...(person.phone ? { phone: person.phone } : {}),
      } as never);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Another SampConnect account in this organization uses that email',
        );
      throw e;
    }
    await t.memberships.insertOne({
      userId: user._id,
      workspaceId: ws._id,
      role: person.role,
      createdAt: now,
    });
    const general = await t.conversations.findOne({
      workspaceId: ws._id,
      kind: 'channel_public',
      name: 'general',
      deletedAt: null,
    });
    if (general && !guest)
      await t.conversation_members.insertOne({
        conversationId: general._id,
        userId: user._id,
        role: 'member',
        joinedAt: now,
      });
    await this.records.saveLink(
      tenantId,
      product as SampledgeModule,
      person.externalUserId,
      user._id,
      person.email,
      'manual',
    );
    await this.rememberPerson(tenantId, product, person.externalUserId, person.role, true);
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'member.created_by_partner',
      target: { type: 'user', id: user._id },
      metadata: { role: person.role },
    });
    return user._id;
  }

  /**
   * Brings an existing account in line with the partner's record. The owner's role never changes. Someone who uses
   * several of the company's apps has one account (docs/company-chat.md): the first app that knows them gives the
   * name, title, phone and email, the highest role counts, and the account ends when no app has them any more.
   */
  private async applyChanges(
    tenantId: string,
    product: PartnerProduct,
    userId: string,
    person: z.output<typeof PartnerPeopleUpsertSchema>['people'][number],
  ): Promise<'updated' | 'unchanged' | 'deactivated'> {
    const t = this.db.for(tenantId);
    const user = (await t.users.findOne({ _id: userId }))!;
    const membership = await t.memberships.findOne({ userId });
    const set: Record<string, unknown> = {};
    const { others, leads } = await this.otherApps(tenantId, product, userId, person);
    if (leads && user.displayName !== person.name) set.displayName = person.name;
    if (
      (leads || !user.title) &&
      (person.title ?? null) !== (user.title ?? null) &&
      person.title !== undefined
    )
      set.title = person.title ?? null;
    const phone = (user as { phone?: string | null }).phone;
    if (person.phone && (leads || !phone) && phone !== person.phone) set.phone = person.phone;
    if (leads && user.email !== person.email) {
      const clash = await t.users.findOne({ email: person.email, _id: { $ne: userId } } as never);
      if (clash)
        throw new AppError(
          'CONFLICT',
          'Another SampConnect account in this organization uses that email',
        );
      set.email = person.email;
    }
    const wantsActive = person.status === 'active';
    // SampConnect switched the account off: only SampConnect brings it back.
    if (wantsActive && membership?.consoleLock)
      throw new AppError('CONFLICT', CONSOLE_DECISION_MESSAGE, { reason: CONSOLE_DECISION_REASON });
    let deactivated = false;
    if (wantsActive && user.status !== 'active') {
      set.status = 'active';
      set.removedAt = null;
    } else if (
      !wantsActive &&
      !others.length &&
      user.status === 'active' &&
      membership?.role !== 'owner'
    ) {
      set.status = 'deactivated';
      deactivated = true;
    }
    // The highest role any app gives them. An app that has not said one yet keeps the role they have.
    const role = [
      ...(wantsActive ? [person.role] : []),
      ...others.map((o) => o.partnerRole ?? (membership?.role === 'admin' ? 'admin' : 'member')),
    ].reduce<'admin' | 'member' | 'guest'>(
      (a, b) => (ROLE_RANK[b] > ROLE_RANK[a] ? b : a),
      'guest',
    );
    let roleChanged = false;
    // SampCrew's guest is only for accounts made as guests: neither kind is switched into the other, and it is told so.
    const guestSwitch = (membership?.role === 'guest') !== (person.role === 'guest');
    if (guestSwitch && membership && product === 'sampcrew')
      throw new AppError(
        'CONFLICT',
        'A guest account and a member account cannot be switched into each other',
      );
    if (
      membership &&
      membership.role !== 'owner' &&
      !membership.roleLock &&
      membership.role !== role &&
      // Someone already in the organization stays who they are when a partner also lists them as a guest.
      !(role === 'guest' && membership.role !== 'guest') &&
      (wantsActive || others.length > 0)
    ) {
      await t.memberships.updateOne(
        { userId },
        { $set: { role, ...(role !== 'admin' ? { adminAccess: null } : {}) } },
      );
      roleChanged = true;
    }
    const save = async () => {
      if (Object.keys(set).length) await t.users.updateOne({ _id: userId }, { $set: set });
    };
    if (set.status === 'active' && membership?.role !== 'guest')
      await this.limits.withUserSlot(tenantId, save);
    else await save();
    if (deactivated) {
      const devices = await t.devices.find({ userId, revokedAt: null }).toArray();
      await this.sessions.revokeAllForUser(tenantId, userId, 'deactivated');
      for (const d of devices) this.realtime.disconnectSession(tenantId, userId, d._id);
    }
    // For the app that asked they are switched off, also when another app keeps the account.
    const outcome = () => (deactivated || (!wantsActive && others.length) ? 'deactivated' : null);
    if (!Object.keys(set).length && !roleChanged) return outcome() ?? 'unchanged';
    await this.sessions.invalidateMember(tenantId, userId);
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'member.updated_by_partner',
      target: { type: 'user', id: userId },
      metadata: { ...set, ...(roleChanged ? { role } : {}) },
    });
    return outcome() ?? 'updated';
  }

  /** The company's other apps that have this person active, and whether this app leads (it knew them first). */
  private async otherApps(
    tenantId: string,
    product: PartnerProduct,
    userId: string,
    person: { externalUserId: string; status: string },
  ): Promise<{ others: PersonLink[]; leads: boolean }> {
    const links = await partnerLinks(this.raw, tenantId);
    const live = links
      .filter((l) => l.product !== product && l.status !== 'suspended')
      .map((l) => l.product as string);
    if (!live.length) return { others: [], leads: true };
    const [others, own] = await Promise.all([
      this.personLinks
        .find({
          tenantId,
          userId,
          module: { $in: live },
          partnerStatus: { $ne: 'inactive' },
        })
        .toArray(),
      this.personLinks.findOne({
        tenantId,
        module: product,
        externalUserId: person.externalUserId,
      }),
    ]);
    const since = own?.createdAt.getTime() ?? Infinity;
    return {
      others,
      leads: person.status === 'active' && others.every((o) => o.createdAt.getTime() > since),
    };
  }

  // ─── Sign-out and existing organizations ──────────────────────────────────

  /**
   * Ends the sessions the partner opened for one person (launch codes), for example when they sign
   * out of the partner product. Their phone app and anything they signed in to themselves stay.
   */
  async signOutPerson(
    p: PartnerPrincipal,
    externalOrgId: string,
    externalUserId: string,
  ): Promise<PartnerSignOutResult> {
    const tenantId = await this.tenantOf(p, externalOrgId);
    const ext = parse(ExternalOrgId, externalUserId);
    const link = await this.raw
      .collection<{ userId: string }>('identity_links')
      .findOne({ tenantId, module: p.product, externalUserId: ext });
    if (!link) throw notFound('Person');
    const t = this.db.for(tenantId);
    const sessions = await t.devices
      .find({ userId: link.userId, revokedAt: null, signInMethod: 'launch' } as never)
      .toArray();
    for (const d of sessions) {
      await this.sessions.revoke(tenantId, d._id, 'partner_signed_out');
      this.realtime.disconnectSession(tenantId, link.userId, d._id);
    }
    return { externalUserId: ext, ended: sessions.length };
  }

  /**
   * What is waiting for one person from verified colleagues (docs/sampcrew-partner.md → Workplace mode). The partner
   * asks for its own signed-in person only; the answer is never stored by SampConnect.
   */
  async workplaceActivity(
    p: PartnerPrincipal,
    externalOrgId: string,
    externalUserId: string,
    preview: boolean,
  ): Promise<WorkplaceActivity> {
    const tenantId = await this.tenantOf(p, externalOrgId);
    const ext = parse(ExternalOrgId, externalUserId);
    const link = await this.raw
      .collection<{ userId: string }>('identity_links')
      .findOne({ tenantId, module: p.product, externalUserId: ext });
    if (!link) throw notFound('Person');
    const user = await this.db
      .for(tenantId)
      .users.findOne({ _id: link.userId, status: 'active' }, { projection: { _id: 1 } });
    if (!user) throw notFound('Person');
    return this.workplace.activity(tenantId, p.product, link.userId, { preview });
  }

  /** Console: the organizations one partner reaches, with how each came to it. */
  async listOrgs(ctx: TenantContext, partnerId: string): Promise<PartnerOrgLinkView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const partner = await this.partners.findOne({ _id: partnerId });
    if (!partner) throw notFound('Partner');
    const links = await this.orgs.find({ partnerId }, { sort: { createdAt: -1 } }).toArray();
    const out: PartnerOrgLinkView[] = [];
    for (const l of links) {
      const t = await this.db.tenants.findOne({ _id: l.tenantId });
      out.push({
        externalOrgId: l.externalOrgId,
        tenantId: l.tenantId,
        slug: t?.slug ?? '',
        name: t?.name ?? '',
        status: t?.status ?? 'deleted',
        origin: l.origin ?? 'created',
        people: await this.raw
          .collection('identity_links')
          .countDocuments({ tenantId: l.tenantId, module: productOf(partner) }),
        createdAt: l.createdAt.toISOString(),
        alsoIn: (await partnerProducts(this.raw, l.tenantId)).filter(
          (x) => x !== productOf(partner),
        ),
      });
    }
    return out;
  }

  /**
   * Console: an organization that already used SampConnect becomes one of this partner's. Nothing
   * in it changes: its people, chats, files and settings stay. From then on the partner's people
   * calls link to the accounts that already have their email in it (never a second account), and
   * the partner's next organization call with `issueModuleKey` gets the key it launches with.
   */
  async adoptOrg(
    ctx: TenantContext,
    partnerId: string,
    body: unknown,
    ip: string | null,
  ): Promise<PartnerOrgLinkView> {
    await this.operators.assert(ctx, 'integrations.manage');
    const req = parse(AdoptPartnerOrgSchema, body);
    const partner = await this.partners.findOne({ _id: partnerId });
    if (!partner) throw notFound('Partner');
    const tenant = await this.db.tenants.findOne({ slug: req.tenantSlug });
    if (!tenant || (tenant as { kind?: string }).kind === 'network') throw notFound('Organization');
    if (await this.orgs.findOne({ partnerId, externalOrgId: req.externalOrgId }))
      throw new AppError('CONFLICT', 'The partner already uses that id for another organization');
    await this.linkOrg(partner, req.externalOrgId, tenant._id);
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_org_adopted',
      target: { type: 'tenant', id: tenant._id, label: tenant.name },
      metadata: { partnerId, partner: partner.name, externalOrgId: req.externalOrgId },
      ip,
    });
    await this.audit.record({
      tenantId: tenant._id,
      actorId: null,
      action: 'tenant.partner_linked',
      target: { type: 'tenant', id: tenant._id },
      metadata: { by: partner.name, externalOrgId: req.externalOrgId },
    });
    return (await this.listOrgs(ctx, partnerId)).find((o) => o.tenantId === tenant._id)!;
  }

  /** One more app for an organization that is already here. Its people, chats, files and settings stay as they are. */
  private async linkOrg(partner: PartnerDoc, externalOrgId: string, tenantId: string) {
    const product = productOf(partner);
    const tenant = (await this.db.tenants.findOne({ _id: tenantId }))!;
    const before = await partnerLinks(this.raw, tenantId);
    if (before.some((l) => l.product === product))
      throw new AppError('CONFLICT', 'This organization is already linked to a partner');
    const now = new Date();
    // Links from before several apps could share one say nothing about their own status.
    await this.orgs.updateMany(
      { tenantId, status: { $exists: false } },
      {
        $set: { status: tenant.status === 'suspended' ? 'suspended' : 'active' },
      },
    );
    try {
      await this.orgs.insertOne({
        _id: randomUUID(),
        partnerId: partner._id,
        externalOrgId,
        tenantId,
        origin: 'adopted',
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'This organization is already linked to a partner');
      throw e;
    }
    await this.db.tenants.updateOne({ _id: tenantId }, {
      $set: {
        partner: tenant.partner ?? { partnerId: partner._id, name: partner.name, externalOrgId },
      },
      ...(GRANTED[product]?.length
        ? { $addToSet: { 'limits.grantedIntegrations': { $each: GRANTED[product] } } }
        : {}),
    } as never);
    await this.saveModule(product, tenantId, { widgetOrigins: partner.origins.join(',') });
    await this.applyOrgFeatures(tenantId);
    await this.clientApps.arrived(product, tenantId);
    // Its people now see this app's name and logo.
    this.realtime.toTenant(tenantId, 'samp-apps:changed');
  }

  // ─── Console: one chat per company ────────────────────────────────────────

  /** Clients that wait for a Console Admin to say whether another app already has the same company. */
  async companyMatches(ctx: TenantContext): Promise<CompanyMatchView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const rows = await this.requests
      .find({ status: 'waiting' }, { sort: { createdAt: 1 }, limit: 200 })
      .toArray();
    const out: CompanyMatchView[] = [];
    for (const q of rows) {
      const partner = await this.partners.findOne({ _id: q.partnerId });
      if (!partner) continue;
      const candidates: CompanyMatchView['candidates'] = [];
      for (const id of q.candidates) {
        const t = await this.db.tenants.findOne({ _id: id });
        if (!t) continue;
        const tdb = this.db.for(id);
        const owner = await tdb.memberships.findOne({ role: 'owner' });
        candidates.push({
          tenantId: id,
          name: t.name,
          slug: t.slug,
          ownerEmail: owner
            ? ((await tdb.users.findOne({ _id: owner.userId }))?.email ?? null)
            : null,
          people: await tdb.users.countDocuments({ status: 'active' }),
          products: await partnerProducts(this.raw, id),
        });
      }
      out.push({
        requestId: q._id,
        product: productOf(partner),
        name: q.name,
        ownerEmail: q.ownerEmail,
        createdAt: q.createdAt.toISOString(),
        candidates,
      });
    }
    return out;
  }

  async decideCompany(
    ctx: TenantContext,
    requestId: string,
    body: unknown,
    ip: string | null,
  ): Promise<CompanyMatchView[]> {
    await this.operators.assert(ctx, 'integrations.manage');
    const d = parse(CompanyMatchDecisionSchema, body);
    const q = await this.requests.findOne({ _id: requestId, status: 'waiting' });
    if (!q) throw notFound('Company');
    const partner = await this.partners.findOne({ _id: q.partnerId });
    if (!partner) throw notFound('Partner');
    let tenant = null;
    if (d.decision === 'join') {
      if (!q.candidates.includes(d.tenantId)) throw notFound('Organization');
      tenant = await this.db.tenants.findOne({ _id: d.tenantId });
      if (!tenant) throw notFound('Organization');
      await this.assertNotClosed(tenant._id);
      await this.linkOrg(partner, q.externalOrgId, tenant._id);
    }
    await this.requests.updateOne(
      { _id: q._id },
      { $set: { status: tenant ? 'joined' : 'separate', updatedAt: new Date() } },
    );
    await this.platformAudit.record({
      ctx,
      action: tenant ? 'platform.company_joined' : 'platform.company_kept_separate',
      target: tenant
        ? { type: 'tenant', id: tenant._id, label: tenant.name }
        : { type: 'partner', id: partner._id, label: q.name },
      metadata: { partner: partner.name, name: q.name, externalOrgId: q.externalOrgId },
      ip,
    });
    if (tenant)
      await this.audit.record({
        tenantId: tenant._id,
        actorId: null,
        action: 'tenant.partner_linked',
        target: { type: 'tenant', id: tenant._id },
        metadata: { by: partner.name, externalOrgId: q.externalOrgId },
      });
    return this.companyMatches(ctx);
  }
}
