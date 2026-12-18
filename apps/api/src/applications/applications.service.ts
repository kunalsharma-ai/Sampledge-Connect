import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  APP_ACTIVITY_LABELS,
  AppAccessRuleSchema,
  DEFAULT_APP_CATEGORIES,
  LaunchAppSchema,
  SEEDED_APPLICATIONS,
  SaveAppCategorySchema,
  SaveAppPrefsSchema,
  SaveApplicationSchema,
  appStatus,
  hostOf,
  sortApps,
  tenantCan,
  type AppAccessRule,
  type AppActivityItem,
  type AppActivityKind,
  type AppCategory,
  type AppClientSecret,
  type AppLaunch,
  type AppTestResult,
  type ApplicationAdmin,
  type ApplicationCard,
  type ApplicationsAdmin,
  type MyApplications,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { AppCategoryDoc, ApplicationDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { checkAddress, fetchLogo } from './address-check.js';

export const HANDOFF_TTL_S = 60;
export const handoffKey = (code: string) => `apps:handoff:${sha256(code)}`;
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

const SelfEntrySchema = SaveApplicationSchema.pick({
  name: true,
  description: true,
  logo: true,
  categoryId: true,
  enabled: true,
  isDefault: true,
});

const EMPTY_ACCESS: AppAccessRule = {
  mode: 'everyone',
  userIds: [],
  groupIds: [],
  roles: [],
  blockedUserIds: [],
};

/** The address of the active environment (falls back to production). */
export function envOf(a: ApplicationDoc) {
  const e = a.environments[a.environment] ?? a.environments.production;
  return {
    websiteUrl: e?.websiteUrl || null,
    loginUrl: e?.loginUrl || null,
    apiEndpoint: e?.apiEndpoint || null,
  };
}

export const oidcReady = (a: ApplicationDoc) =>
  !!a.oidc?.clientId &&
  a.oidc.redirectUris.length > 0 &&
  (a.oidc.publicClient || !!a.oidc.secretHash);

/**
 * My Applications (docs/applications.md): the registry, who may open what, one-click launch,
 * Test connection and the access history. The sign-in server itself is OidcService.
 */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  webBase() {
    return (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').trim().replace(/\/+$/, '');
  }
  issuer() {
    const api = (this.cfg.PUBLIC_API_URL ?? `${this.webBase()}/api`).replace(/\/+$/, '');
    return `${api}/oidc`;
  }

  private guard(ctx: TenantContext) {
    if (!tenantCan(ctx, 'integrations.manage'))
      throw forbidden(
        'Only the workspace owner, or a super admin they allow, manages applications.',
      );
  }

  /** https logos are downloaded and stored as small pictures (see fetchLogo). */
  private async logo(v: string): Promise<string> {
    if (!v.startsWith('https://')) return v;
    try {
      return await fetchLogo(v);
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', (e as Error).message);
    }
  }

  // ─── seeding ──────────────────────────────────────────────────────────────

  /** Writes the starter categories and entries once per workspace (deleted ones stay deleted). */
  async ensureSeeded(tenantId: string) {
    const t = this.db.for(tenantId);
    if (await t.app_hub_state.findOne({})) return;
    const claim = await t.app_hub_state.updateOne(
      {},
      { $setOnInsert: { seededAt: new Date() } },
      { upsert: true },
    );
    if (!claim.upsertedCount) return;
    const now = new Date();
    const cats = DEFAULT_APP_CATEGORIES.map((c, i) => ({
      _id: newId(),
      name: c.name,
      color: c.color,
      order: i,
      key: c.key,
      createdAt: now,
    }));
    await t.app_categories.insertMany(cats);
    const catId = (key: string) => cats.find((c) => c.key === key)?._id ?? null;
    const web = this.webBase();
    await t.applications.insertMany(
      SEEDED_APPLICATIONS.map((s) => ({
        _id: newId(),
        name: s.name,
        identifier: s.seedKey,
        description: s.description,
        logo: s.logo,
        categoryId: catId(s.category),
        authType: s.authType,
        environment: 'production' as const,
        environments:
          s.authType === 'self'
            ? { production: { websiteUrl: web, loginUrl: '', apiEndpoint: '' } }
            : {},
        oidc: null,
        enabled: true,
        maintenance: false,
        isDefault: s.authType === 'self',
        access: { ...EMPTY_ACCESS },
        connection: {
          lastTestAt: null,
          lastTestOk: null,
          lastTestDetail: null,
          lastSignInAt: null,
          lastError: null,
        },
        seedKey: s.seedKey,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  // ─── access ───────────────────────────────────────────────────────────────

  /** May this person open the app? Checked on every list, launch and sign-in (never the UI only). */
  async allowed(tenantId: string, userId: string, app: ApplicationDoc): Promise<boolean> {
    const t = this.db.for(tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }, { projection: { role: 1, adminAccess: 1 } }),
      t.users.findOne({ _id: userId }, { projection: { status: 1 } }),
    ]);
    if (!m || u?.status !== 'active') return false;
    if (m.role === 'owner') return true;
    const rule = app.access ?? EMPTY_ACCESS;
    if (rule.blockedUserIds.includes(userId)) return false;
    if (rule.mode === 'everyone') return m.role !== 'guest';
    if (rule.mode === 'admins') return m.role === 'admin' || !!m.adminAccess;
    if (rule.userIds.includes(userId) || rule.roles.includes(m.role)) return true;
    if (!rule.groupIds.length) return false;
    return (
      (await t.member_groups.countDocuments({ _id: { $in: rule.groupIds }, memberIds: userId })) > 0
    );
  }

  private async coveredCount(tenantId: string, rule: AppAccessRule): Promise<number | null> {
    if (rule.mode === 'everyone' && !rule.blockedUserIds.length) return null;
    const t = this.db.for(tenantId);
    const [members, users, groups] = await Promise.all([
      t.memberships.find({}, { projection: { userId: 1, role: 1, adminAccess: 1 } }).toArray(),
      t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray(),
      rule.groupIds.length
        ? t.member_groups.find({ _id: { $in: rule.groupIds } }).toArray()
        : Promise.resolve([]),
    ]);
    const active = new Set(users.map((u) => u._id));
    const inGroups = new Set(groups.flatMap((g) => g.memberIds ?? []));
    return members.filter((m) => {
      if (!active.has(m.userId)) return false;
      if (m.role === 'owner') return true;
      if (rule.blockedUserIds.includes(m.userId)) return false;
      if (rule.mode === 'everyone') return m.role !== 'guest';
      if (rule.mode === 'admins') return m.role === 'admin' || !!m.adminAccess;
      return (
        rule.userIds.includes(m.userId) || rule.roles.includes(m.role) || inGroups.has(m.userId)
      );
    }).length;
  }

  // ─── what each person sees ────────────────────────────────────────────────

  private card(
    a: ApplicationDoc,
    prefs: { favourites: string[]; lastOpened: Record<string, Date> },
  ): ApplicationCard {
    const env = envOf(a);
    const s = appStatus({
      authType: a.authType,
      enabled: a.enabled,
      maintenance: a.maintenance,
      websiteUrl: env.websiteUrl,
      loginUrl: env.loginUrl,
      oidcReady: oidcReady(a),
      lastTestOk: a.connection.lastTestOk,
      lastTestDetail: a.connection.lastTestDetail,
      lastSignInAt: a.connection.lastSignInAt?.toISOString() ?? null,
    });
    const last = prefs.lastOpened[a._id];
    return {
      id: a._id,
      name: a.name,
      description: a.description,
      logo: a.logo || null,
      categoryId: a.categoryId,
      domain: hostOf(env.websiteUrl ?? env.loginUrl),
      websiteUrl: env.websiteUrl,
      environment: a.environment,
      authType: a.authType,
      status: s.status,
      statusText: s.text,
      loginConfigured:
        a.authType === 'self' ||
        (a.authType === 'oidc' ? oidcReady(a) : !!(env.loginUrl || env.websiteUrl)),
      favourite: prefs.favourites.includes(a._id),
      isDefault: a.isDefault,
      lastOpenedAt: last ? new Date(last).toISOString() : null,
      openable:
        a.enabled &&
        !a.maintenance &&
        (a.authType === 'self' || !!(env.websiteUrl || env.loginUrl)),
    };
  }

  private async prefsOf(tenantId: string, userId: string) {
    const p = await this.db.for(tenantId).app_prefs.findOne({ userId });
    return {
      order: p?.order ?? [],
      favourites: p?.favourites ?? [],
      lastOpened: p?.lastOpened ?? {},
    };
  }

  private categoryDto = (c: AppCategoryDoc): AppCategory => ({
    id: c._id,
    name: c.name,
    color: c.color,
    order: c.order,
  });

  async mine(ctx: TenantContext): Promise<MyApplications> {
    await this.ensureSeeded(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [apps, cats, prefs] = await Promise.all([
      t.applications.find({}).toArray(),
      t.app_categories.find({}, { sort: { order: 1 } }).toArray(),
      this.prefsOf(ctx.tenantId, ctx.userId),
    ]);
    const visible: ApplicationCard[] = [];
    for (const a of apps) {
      // Switched-off apps stay visible to the people who may open them, marked Disabled.
      if (await this.allowed(ctx.tenantId, ctx.userId, a)) visible.push(this.card(a, prefs));
    }
    return {
      apps: sortApps(visible, prefs.order),
      categories: cats.map(this.categoryDto),
      order: prefs.order,
      canManage: tenantCan(ctx, 'integrations.manage'),
    };
  }

  /** An app this person may open; anything else is "not found" (never revealed). */
  private async visibleApp(ctx: TenantContext, id: string, ip: string | null) {
    const a = await this.db.for(ctx.tenantId).applications.findOne({ _id: id });
    if (!a) throw notFound('Application');
    if (!(await this.allowed(ctx.tenantId, ctx.userId, a))) {
      await this.log(ctx.tenantId, { app: a, userId: ctx.userId, kind: 'denied', ip });
      throw notFound('Application');
    }
    return a;
  }

  async launch(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<AppLaunch> {
    const req = parse(LaunchAppSchema, body ?? {});
    const a = await this.visibleApp(ctx, id, ip);
    if (!a.enabled) throw new AppError('FORBIDDEN', `${a.name} is switched off by an admin.`);
    if (a.maintenance)
      throw new AppError('UNAVAILABLE', `${a.name} is under maintenance. Try again later.`);
    const env = envOf(a);
    let out: AppLaunch;
    if (a.authType === 'self') out = { url: `${this.webBase()}/app`, mode: 'self', note: null };
    else if (a.authType === 'oidc' && oidcReady(a) && env.websiteUrl) {
      let target: string;
      if (a.oidc!.initiateLoginUri) {
        // OpenID Connect third-party initiated login: the app starts its sign-in with us.
        const u = new URL(a.oidc!.initiateLoginUri);
        u.searchParams.set('iss', this.issuer());
        u.searchParams.set('target_link_uri', env.websiteUrl);
        u.searchParams.set('client_id', a.oidc!.clientId);
        target = u.toString();
      } else target = env.websiteUrl;
      if (req.handoff) {
        // Phone: the system browser has no SampConnect session, so hand one over for this app
        // only, through a one-time code in the address fragment (never sent to any server log).
        const code = randomBytes(32).toString('base64url');
        await this.redis.set(
          handoffKey(code),
          JSON.stringify({ tenantId: ctx.tenantId, userId: ctx.userId, appId: a._id, target }),
          'EX',
          HANDOFF_TTL_S,
        );
        target = `${this.webBase()}/oidc/handoff#h=${code}`;
      }
      out = { url: target, mode: 'sso', note: null };
    } else {
      const url = env.loginUrl || env.websiteUrl;
      if (!url)
        throw new AppError('CONFLICT', `${a.name} has no address yet. Ask an admin to set it up.`);
      out = {
        url,
        mode: 'login_page',
        note:
          a.authType === 'oidc'
            ? `Single sign-on isn’t set up for ${a.name} yet, so you’ll sign in on its own page.`
            : `${a.name} doesn’t support single sign-on with SampConnect yet. Sign in on its own page.`,
      };
    }
    await this.db.for(ctx.tenantId).app_prefs.updateOne(
      { userId: ctx.userId },
      {
        $set: { [`lastOpened.${a._id}`]: new Date(), updatedAt: new Date() },
        $setOnInsert: { order: [], favourites: [] },
      },
      { upsert: true },
    );
    await this.log(ctx.tenantId, {
      app: a,
      userId: ctx.userId,
      kind: 'opened',
      ip,
      detail:
        out.mode === 'sso' ? 'Single sign-on' : out.mode === 'login_page' ? 'Sign-in page' : null,
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'tenant:updated', { area: 'apps' });
    return out;
  }

  async savePrefs(ctx: TenantContext, body: unknown): Promise<MyApplications> {
    const req = parse(SaveAppPrefsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    if (req.order) $set.order = [...new Set(req.order)];
    const update: Record<string, unknown> = { $set, $setOnInsert: { lastOpened: {} } };
    if (req.favourite) {
      if (req.favourite.on) update.$addToSet = { favourites: req.favourite.appId };
      else update.$pull = { favourites: req.favourite.appId };
    } else (update.$setOnInsert as Record<string, unknown>).favourites = [];
    if (!req.order) (update.$setOnInsert as Record<string, unknown>).order = [];
    await t.app_prefs.updateOne({ userId: ctx.userId }, update, { upsert: true });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'tenant:updated', { area: 'apps' });
    return this.mine(ctx);
  }

  /** Ends this person's single sign-on sessions with one app (or every app). */
  async signOut(ctx: TenantContext, id: string | null, ip: string | null) {
    const t = this.db.for(ctx.tenantId);
    const filter: Record<string, unknown> = { userId: ctx.userId, revokedAt: null };
    let app: ApplicationDoc | null = null;
    if (id) {
      app = await this.visibleApp(ctx, id, ip);
      filter.appId = id;
    }
    const r = await t.oidc_refresh_tokens.updateMany(filter, { $set: { revokedAt: new Date() } });
    await this.log(ctx.tenantId, {
      app,
      userId: ctx.userId,
      kind: 'signed_out',
      ip,
      detail: id ? null : 'All applications',
    });
    return { revoked: r.modifiedCount };
  }

  // ─── administration ───────────────────────────────────────────────────────

  private async adminView(a: ApplicationDoc): Promise<ApplicationAdmin> {
    return {
      ...this.card(a, { favourites: [], lastOpened: {} }),
      identifier: a.identifier,
      enabled: a.enabled,
      maintenance: a.maintenance,
      environments: a.environments,
      oidc: a.oidc
        ? {
            clientId: a.oidc.clientId,
            hasSecret: !!a.oidc.secretHash,
            publicClient: a.oidc.publicClient,
            redirectUris: a.oidc.redirectUris,
            initiateLoginUri: a.oidc.initiateLoginUri,
            postLogoutRedirectUris: a.oidc.postLogoutRedirectUris,
            backchannelLogoutUri: a.oidc.backchannelLogoutUri,
          }
        : null,
      access: a.access ?? EMPTY_ACCESS,
      coveredCount: await this.coveredCount(a.tenantId, a.access ?? EMPTY_ACCESS),
      connection: {
        lastTestAt: a.connection.lastTestAt?.toISOString() ?? null,
        lastTestOk: a.connection.lastTestOk,
        lastTestDetail: a.connection.lastTestDetail,
        lastSignInAt: a.connection.lastSignInAt?.toISOString() ?? null,
        lastError: a.connection.lastError,
      },
      seedKey: a.seedKey,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    };
  }

  async adminList(ctx: TenantContext): Promise<ApplicationsAdmin> {
    this.guard(ctx);
    await this.ensureSeeded(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [apps, cats] = await Promise.all([
      t.applications.find({}, { sort: { name: 1 } }).toArray(),
      t.app_categories.find({}, { sort: { order: 1 } }).toArray(),
    ]);
    return {
      apps: await Promise.all(apps.map((a) => this.adminView(a))),
      categories: cats.map(this.categoryDto),
      issuer: this.issuer(),
      discoveryUrl: `${this.issuer()}/.well-known/openid-configuration`,
    };
  }

  private async uniqueIdentifier(tenantId: string, base: string, exceptId?: string) {
    const t = this.db.for(tenantId);
    const clean =
      base
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36) || 'app';
    let id = clean.length >= 2 ? clean : `${clean}-app`;
    for (
      let i = 2;
      await t.applications.findOne({ identifier: id, _id: { $ne: exceptId ?? '' } });
      i++
    )
      id = `${clean}-${i}`;
    return id;
  }

  private async checkCategory(tenantId: string, categoryId: string | null) {
    if (categoryId && !(await this.db.for(tenantId).app_categories.findOne({ _id: categoryId })))
      throw new AppError('VALIDATION_FAILED', 'That category no longer exists.');
  }

  private oidcFrom(
    req: ReturnType<typeof SaveApplicationSchema.parse>,
    prev: ApplicationDoc['oidc'],
  ): ApplicationDoc['oidc'] {
    if (req.authType !== 'oidc' || !req.oidc) return req.authType === 'oidc' ? prev : null;
    return {
      clientId: prev?.clientId ?? `sc_${randomBytes(12).toString('hex')}`,
      secretHash: req.oidc.publicClient ? null : (prev?.secretHash ?? null),
      publicClient: req.oidc.publicClient,
      redirectUris: [...new Set(req.oidc.redirectUris)],
      initiateLoginUri: req.oidc.initiateLoginUri,
      postLogoutRedirectUris: [...new Set(req.oidc.postLogoutRedirectUris)],
      backchannelLogoutUri: req.oidc.backchannelLogoutUri,
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<ApplicationAdmin> {
    this.guard(ctx);
    await this.ensureSeeded(ctx.tenantId);
    const req = parse(SaveApplicationSchema, body);
    await this.checkCategory(ctx.tenantId, req.categoryId);
    const identifier = req.identifier
      ? await this.claimIdentifier(ctx.tenantId, req.identifier)
      : await this.uniqueIdentifier(ctx.tenantId, req.name);
    const now = new Date();
    const doc: ApplicationDoc = {
      _id: newId(),
      tenantId: ctx.tenantId,
      name: req.name,
      identifier,
      description: req.description,
      logo: await this.logo(req.logo),
      categoryId: req.categoryId,
      authType: req.authType,
      environment: req.environment,
      environments: req.environments,
      oidc: this.oidcFrom(req, null),
      enabled: req.enabled,
      maintenance: req.maintenance,
      isDefault: req.isDefault,
      access: { ...EMPTY_ACCESS },
      connection: {
        lastTestAt: null,
        lastTestOk: null,
        lastTestDetail: null,
        lastSignInAt: null,
        lastError: null,
      },
      seedKey: null,
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.for(ctx.tenantId).applications.insertOne(doc);
    await this.changed(ctx, doc, 'created', 'app.created');
    return this.adminView(doc);
  }

  private async claimIdentifier(tenantId: string, id: string, exceptId?: string) {
    const clash = await this.db
      .for(tenantId)
      .applications.findOne({ identifier: id, _id: { $ne: exceptId ?? '' } });
    if (clash)
      throw new AppError('CONFLICT', `Another application already uses the identifier “${id}”.`);
    return id;
  }

  private async own(ctx: TenantContext, id: string) {
    const a = await this.db.for(ctx.tenantId).applications.findOne({ _id: id });
    if (!a) throw notFound('Application');
    return a;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<ApplicationAdmin> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    if (a.authType === 'self') {
      // SampConnect's own entry: name, description, logo, category and on/off only.
      const r = parse(SelfEntrySchema, body);
      await this.checkCategory(ctx.tenantId, r.categoryId);
      await this.db
        .for(ctx.tenantId)
        .applications.updateOne(
          { _id: id },
          {
            $set: {
              ...r,
              logo: await this.logo(r.logo),
              updatedBy: ctx.userId,
              updatedAt: new Date(),
            },
          },
        );
      const next = await this.own(ctx, id);
      await this.changed(ctx, next, 'updated', 'app.updated', { enabled: next.enabled });
      return this.adminView(next);
    }
    const req = parse(SaveApplicationSchema, body);
    await this.checkCategory(ctx.tenantId, req.categoryId);
    const identifier = req.identifier
      ? await this.claimIdentifier(ctx.tenantId, req.identifier, id)
      : a.identifier;
    const oidc = this.oidcFrom(req, a.oidc);
    const urlChanged =
      JSON.stringify(envOf(a)) !==
      JSON.stringify(envOf({ ...a, environment: req.environment, environments: req.environments }));
    const $set: Partial<ApplicationDoc> = {
      name: req.name,
      identifier,
      description: req.description,
      logo: await this.logo(req.logo),
      categoryId: req.categoryId,
      authType: req.authType,
      environment: req.environment,
      environments: req.environments,
      oidc,
      enabled: req.enabled,
      maintenance: req.maintenance,
      isDefault: req.isDefault,
      updatedBy: ctx.userId,
      updatedAt: new Date(),
    };
    // A new address or a new sign-in setup must be proven again before showing Connected.
    if (urlChanged || a.authType !== req.authType || oidc?.clientId !== a.oidc?.clientId)
      Object.assign($set, {
        connection: { ...a.connection, lastTestOk: null, lastTestDetail: null, lastSignInAt: null },
      });
    await this.db.for(ctx.tenantId).applications.updateOne({ _id: id }, { $set });
    const next = await this.own(ctx, id);
    await this.changed(ctx, next, 'updated', 'app.updated', {
      enabled: next.enabled,
      maintenance: next.maintenance,
      authType: next.authType,
    });
    return this.adminView(next);
  }

  async saveAccess(ctx: TenantContext, id: string, body: unknown): Promise<ApplicationAdmin> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    const rule = parse(AppAccessRuleSchema, body);
    const t = this.db.for(ctx.tenantId);
    const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    if (owner && rule.blockedUserIds.includes(owner.userId))
      throw new AppError('VALIDATION_FAILED', 'The workspace owner can’t be blocked.');
    if (rule.groupIds.length) {
      const n = await t.member_groups.countDocuments({ _id: { $in: rule.groupIds } });
      if (n !== new Set(rule.groupIds).size)
        throw new AppError('VALIDATION_FAILED', 'One of those groups no longer exists.');
    }
    await t.applications.updateOne(
      { _id: id },
      { $set: { access: rule, updatedBy: ctx.userId, updatedAt: new Date() } },
    );
    // Anyone who lost access loses their single sign-on sessions with this app too.
    const tokens = await t.oidc_refresh_tokens
      .find({ appId: id, revokedAt: null }, { projection: { userId: 1 } })
      .toArray();
    const next = await this.own(ctx, id);
    const lost: string[] = [];
    for (const uid of new Set(tokens.map((x) => x.userId)))
      if (!(await this.allowed(ctx.tenantId, uid, next))) lost.push(uid);
    if (lost.length)
      await t.oidc_refresh_tokens.updateMany(
        { appId: id, userId: { $in: lost }, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    await this.changed(ctx, next, 'access_changed', 'app.access_changed', {
      mode: rule.mode,
      people: rule.userIds.length,
      groups: rule.groupIds.length,
      roles: rule.roles,
      blocked: rule.blockedUserIds.length,
    });
    return this.adminView(next);
  }

  /** Creates (or replaces) the client secret. Shown once; only its hash is kept. */
  async newSecret(ctx: TenantContext, id: string): Promise<AppClientSecret> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    if (a.authType !== 'oidc' || !a.oidc)
      throw new AppError('VALIDATION_FAILED', 'Save the single sign-on settings first.');
    if (a.oidc.publicClient)
      throw new AppError(
        'VALIDATION_FAILED',
        'Public clients (phone or browser apps) don’t use a secret.',
      );
    const secret = `scs_${randomBytes(32).toString('base64url')}`;
    await this.db.for(ctx.tenantId).applications.updateOne(
      { _id: id },
      {
        $set: {
          'oidc.secretHash': sha256(secret),
          updatedBy: ctx.userId,
          updatedAt: new Date(),
          'connection.lastSignInAt': null,
        },
      },
    );
    await this.changed(ctx, a, 'secret_created', 'app.secret_created');
    return { clientId: a.oidc.clientId, clientSecret: secret };
  }

  /** Removes the sign-in setup: the app goes back to Not connected and every session ends. */
  async disconnect(ctx: TenantContext, id: string): Promise<ApplicationAdmin> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    if (a.authType === 'self')
      throw new AppError('VALIDATION_FAILED', 'SampConnect can’t be disconnected.');
    const t = this.db.for(ctx.tenantId);
    await t.applications.updateOne(
      { _id: id },
      {
        $set: {
          oidc: null,
          connection: {
            lastTestAt: null,
            lastTestOk: null,
            lastTestDetail: null,
            lastSignInAt: null,
            lastError: null,
          },
          updatedBy: ctx.userId,
          updatedAt: new Date(),
        },
      },
    );
    await t.oidc_refresh_tokens.updateMany(
      { appId: id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    const next = await this.own(ctx, id);
    await this.changed(ctx, next, 'disconnected', 'app.disconnected');
    return this.adminView(next);
  }

  async remove(ctx: TenantContext, id: string) {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    if (a.authType === 'self')
      throw new AppError(
        'VALIDATION_FAILED',
        'SampConnect’s own entry can be switched off, not deleted.',
      );
    const t = this.db.for(ctx.tenantId);
    await t.oidc_refresh_tokens.updateMany(
      { appId: id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    await t.applications.deleteMany({ _id: id });
    await t.app_prefs.updateMany({}, { $pull: { favourites: id, order: id } });
    await this.changed(ctx, a, 'deleted', 'app.deleted');
    return { ok: true };
  }

  /** A real check: the addresses answer, over valid HTTPS, and (for single sign-on) the setup is complete. */
  async test(ctx: TenantContext, id: string): Promise<AppTestResult> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    const env = envOf(a);
    const checks: AppTestResult['checks'] = [];
    if (a.authType === 'self') {
      checks.push({ label: 'SampConnect', ok: true, detail: 'You are using it right now.' });
    } else {
      if (!env.websiteUrl && !env.loginUrl)
        checks.push({
          label: 'Address',
          ok: false,
          detail: 'No website or sign-in address saved.',
        });
      for (const [label, u] of [
        ['Website', env.websiteUrl],
        ['Sign-in page', env.loginUrl],
        ['Single sign-on start address', a.authType === 'oidc' ? a.oidc?.initiateLoginUri : null],
        ['API', env.apiEndpoint],
      ] as const) {
        if (!u) continue;
        const r = await checkAddress(u);
        checks.push({ label, ok: r.ok, detail: r.detail });
      }
      if (a.authType === 'oidc') {
        if (!a.oidc?.clientId)
          checks.push({
            label: 'Single sign-on',
            ok: false,
            detail: 'Single sign-on isn’t set up yet.',
          });
        else {
          checks.push({
            label: 'Redirect addresses',
            ok: a.oidc.redirectUris.length > 0,
            detail: a.oidc.redirectUris.length
              ? `${a.oidc.redirectUris.length} saved.`
              : 'Add the app’s redirect (callback) address.',
          });
          if (!a.oidc.publicClient)
            checks.push({
              label: 'Client secret',
              ok: !!a.oidc.secretHash,
              detail: a.oidc.secretHash
                ? 'Created.'
                : 'Create a client secret and give it to the app.',
            });
          checks.push({
            label: 'First sign-in through SampConnect',
            ok: !!a.connection.lastSignInAt,
            detail: a.connection.lastSignInAt
              ? `Last ${a.connection.lastSignInAt.toISOString()}.`
              : 'Not yet. Open the app once from My Applications to finish the check.',
          });
        }
      }
    }
    // Reachability failures are errors; a missing first sign-in is "waiting", not an error.
    const reachFail = checks.find(
      (c) =>
        !c.ok &&
        ![
          'First sign-in through SampConnect',
          'Client secret',
          'Redirect addresses',
          'Single sign-on',
          'Address',
        ].includes(c.label),
    );
    const now = new Date();
    await this.db.for(ctx.tenantId).applications.updateOne(
      { _id: id },
      {
        $set: {
          'connection.lastTestAt': now,
          'connection.lastTestOk': reachFail
            ? false
            : env.websiteUrl || env.loginUrl || a.authType === 'self'
              ? true
              : null,
          'connection.lastTestDetail': reachFail ? `${reachFail.label}: ${reachFail.detail}` : null,
          'connection.lastError': reachFail
            ? `${reachFail.label}: ${reachFail.detail}`
            : a.connection.lastError,
        },
      },
    );
    const next = await this.own(ctx, id);
    await this.log(ctx.tenantId, {
      app: next,
      userId: ctx.userId,
      kind: 'tested',
      ip: null,
      detail: reachFail ? `${reachFail.label}: ${reachFail.detail}` : 'All checks passed',
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
    const card = this.card(next, { favourites: [], lastOpened: {} });
    return { ok: checks.every((c) => c.ok), checks, status: card.status };
  }

  // ─── categories ───────────────────────────────────────────────────────────

  async createCategory(ctx: TenantContext, body: unknown): Promise<AppCategory> {
    this.guard(ctx);
    await this.ensureSeeded(ctx.tenantId);
    const req = parse(SaveAppCategorySchema, body);
    const t = this.db.for(ctx.tenantId);
    const last = await t.app_categories.findOne({}, { sort: { order: -1 } });
    const doc = {
      _id: newId(),
      name: req.name,
      color: req.color,
      order: (last?.order ?? -1) + 1,
      key: null,
      createdAt: new Date(),
    };
    await t.app_categories.insertOne(doc);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'app.category_created',
      target: { type: 'app_category', id: doc._id },
      metadata: { name: doc.name },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
    return this.categoryDto({ ...doc, tenantId: ctx.tenantId });
  }

  async updateCategory(ctx: TenantContext, id: string, body: unknown): Promise<AppCategory> {
    this.guard(ctx);
    const req = parse(SaveAppCategorySchema, body);
    const t = this.db.for(ctx.tenantId);
    const r = await t.app_categories.findOneAndUpdate(
      { _id: id },
      { $set: { name: req.name, color: req.color } },
      { returnDocument: 'after' },
    );
    if (!r) throw notFound('Category');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'app.category_updated',
      target: { type: 'app_category', id },
      metadata: { name: req.name },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
    return this.categoryDto(r);
  }

  /** Apps in a removed category become uncategorised (never deleted). */
  async removeCategory(ctx: TenantContext, id: string) {
    this.guard(ctx);
    const t = this.db.for(ctx.tenantId);
    const c = await t.app_categories.findOne({ _id: id });
    if (!c) throw notFound('Category');
    await t.applications.updateMany({ categoryId: id }, { $set: { categoryId: null } });
    await t.app_categories.deleteMany({ _id: id });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'app.category_deleted',
      target: { type: 'app_category', id },
      metadata: { name: c.name },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
    return { ok: true };
  }

  // ─── history ──────────────────────────────────────────────────────────────

  async log(
    tenantId: string,
    e: {
      app: ApplicationDoc | null;
      userId: string | null;
      kind: AppActivityKind;
      ip: string | null;
      detail?: string | null;
    },
  ) {
    await this.db.for(tenantId).app_activity.insertOne({
      _id: newId(),
      appId: e.app?._id ?? null,
      appName: e.app?.name ?? null,
      userId: e.userId,
      kind: e.kind,
      detail: e.detail?.slice(0, 300) ?? null,
      ip: e.ip,
      at: new Date(),
    });
    // Security-relevant events also go to the workspace's tamper-evident audit log.
    if (['denied', 'sign_in_failed', 'token_reuse', 'signed_out'].includes(e.kind))
      await this.audit.record({
        tenantId,
        actorId: e.userId,
        action: `app.${e.kind}`,
        target: e.app ? { type: 'application', id: e.app._id } : null,
        ip: e.ip,
        metadata: { app: e.app?.name ?? null, detail: e.detail ?? null },
      });
  }

  private async changed(
    ctx: TenantContext,
    a: ApplicationDoc,
    kind: AppActivityKind,
    action: string,
    metadata: Record<string, unknown> = {},
  ) {
    await this.log(ctx.tenantId, { app: a, userId: ctx.userId, kind, ip: null });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type: 'application', id: a._id },
      metadata: { name: a.name, ...metadata },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
  }

  async activity(
    ctx: TenantContext,
    q: { appId?: string; userId?: string; kind?: string },
  ): Promise<AppActivityItem[]> {
    this.guard(ctx);
    const filter: Record<string, unknown> = {};
    if (q.appId) filter.appId = q.appId;
    if (q.userId) filter.userId = q.userId;
    if (q.kind === 'security') filter.kind = { $in: ['denied', 'sign_in_failed', 'token_reuse'] };
    else if (q.kind) filter.kind = q.kind;
    const t = this.db.for(ctx.tenantId);
    const rows = await t.app_activity.find(filter, { sort: { at: -1 }, limit: 300 }).toArray();
    const ids = [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
    const users = ids.length
      ? await t.users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } }).toArray()
      : [];
    const names = new Map(
      users.map((u) => [u._id, (u as { displayName?: string }).displayName ?? null]),
    );
    return rows.map((r) => ({
      id: r._id,
      at: r.at.toISOString(),
      kind: r.kind,
      label: APP_ACTIVITY_LABELS[r.kind] ?? r.kind,
      userName: r.userId ? (names.get(r.userId) ?? null) : null,
      appName: r.appName,
      detail: r.detail,
    }));
  }
}
