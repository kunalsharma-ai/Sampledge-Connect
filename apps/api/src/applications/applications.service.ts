import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  APP_ACTIVITY_LABELS,
  APP_GUIDES,
  AppAccessRuleSchema,
  DEFAULT_APP_CATEGORIES,
  LaunchAppSchema,
  SEEDED_APPLICATIONS,
  cleanAppAddress,
  guideAddresses,
  SaveAppCategorySchema,
  SaveAppPrefsSchema,
  SaveApplicationSchema,
  appStatus,
  hostOf,
  partnerApps,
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
  type PartnerOpenIdentity,
  sampAppKey,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { AppCategoryDoc, ApplicationDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { WorkCardsService } from '../work/work-cards.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { activeHold } from '../auth/session.service.js';
import { runJob } from '../health/jobs.js';
import { BrandingService } from '../branding/branding.service.js';
import { logoFromDataUrl } from '../documents/model.js';
import { renderPdf } from '../documents/pdf.js';
import { appChecklistModel } from './checklist.js';
import { OneClickService, productOfApp, type OneClickMap } from './one-click.service.js';
import { checkAddress, checkSignInStart, fetchLogo } from './address-check.js';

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

/** Is the sign-in setup complete? Signed launch needs only an audience and a launch address. */
export const oidcReady = (a: ApplicationDoc) =>
  a.authType === 'signed_launch'
    ? !!a.oidc?.clientId && !!a.oidc.initiateLoginUri
    : !!a.oidc?.clientId &&
      a.oidc.redirectUris.length > 0 &&
      (a.oidc.publicClient || !!a.oidc.secretHash);

export const LAUNCH_TTL_S = 60;
export const launchKey = (ticket: string) => `oidc:launch:${sha256(ticket)}`;
/** Scheduled checks: every 30 minutes, history of the latest 48 (one day). */
export const HEALTH_EVERY_MS = 30 * 60_000;
const HEALTH_KEEP = 48;

/** Told when someone's sessions with some apps end (OidcService sends back-channel logouts). */
export type SignedOutHook = (
  tenantId: string,
  userId: string,
  apps: ApplicationDoc[],
  ip: string | null,
) => Promise<void>;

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
    private readonly workCards: WorkCardsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly oneClick: OneClickService,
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
        'Only the workspace owner, or a Super Admin they allow, manages applications.',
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
    const state = await t.app_hub_state.findOne({});
    if (state) return this.ensureLater(tenantId, state.later ?? []);
    const claim = await t.app_hub_state.updateOne(
      {},
      {
        $setOnInsert: {
          seededAt: new Date(),
          later: SEEDED_APPLICATIONS.filter((s) => s.later).map((s) => s.seedKey),
        },
      },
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
    await t.applications.insertMany(
      SEEDED_APPLICATIONS.map((s) => this.starter(s, s.seedKey, catId(s.category), now)),
    );
  }

  /**
   * Starter entries that came after this workspace was set up: added once, so a deleted one stays deleted. An entry an
   * admin already made for the same app is kept instead.
   */
  private async ensureLater(tenantId: string, had: string[]) {
    const missing = SEEDED_APPLICATIONS.filter((s) => s.later && !had.includes(s.seedKey));
    if (!missing.length) return;
    const t = this.db.for(tenantId);
    for (const s of missing) {
      // Claimed first, so two people opening the page together make one card.
      const claim = await t.app_hub_state.updateOne(
        { later: { $ne: s.seedKey } },
        { $addToSet: { later: s.seedKey } },
      );
      if (!claim.modifiedCount) continue;
      const apps = await t.applications.find({}).toArray();
      if (apps.some((a) => productOfApp(a) === s.seedKey || sampAppKey(a.name) === s.seedKey))
        continue;
      const cat = await t.app_categories.findOne({ key: s.category });
      await t.applications.insertOne(
        this.starter(
          s,
          await this.uniqueIdentifier(tenantId, s.seedKey),
          cat?._id ?? null,
          new Date(),
        ),
      );
    }
  }

  private starter(
    s: (typeof SEEDED_APPLICATIONS)[number],
    identifier: string,
    categoryId: string | null,
    now: Date,
  ) {
    return {
      _id: newId(),
      name: s.name,
      identifier,
      description: s.description,
      logo: s.logo,
      categoryId,
      authType: s.authType,
      environment: 'production' as const,
      environments:
        s.authType === 'self'
          ? { production: { websiteUrl: this.webBase(), loginUrl: '', apiEndpoint: '' } }
          : {},
      oidc: null,
      enabled: true,
      maintenance: false,
      isDefault: s.authType === 'self',
      access: { ...EMPTY_ACCESS, mode: s.access ?? EMPTY_ACCESS.mode },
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
    };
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
    return (await this.coveredIds(tenantId, rule)).length;
  }

  /** Everyone a rule lets in. */
  private async coveredIds(tenantId: string, rule: AppAccessRule): Promise<string[]> {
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
    return members
      .filter((m) => {
        if (!active.has(m.userId)) return false;
        if (m.role === 'owner') return true;
        if (rule.blockedUserIds.includes(m.userId)) return false;
        if (rule.mode === 'everyone') return m.role !== 'guest';
        if (rule.mode === 'admins') return m.role === 'admin' || !!m.adminAccess;
        return (
          rule.userIds.includes(m.userId) || rule.roles.includes(m.role) || inGroups.has(m.userId)
        );
      })
      .map((m) => m.userId);
  }

  // ─── what each person sees ────────────────────────────────────────────────

  private card(
    a: ApplicationDoc,
    prefs: { favourites: string[]; lastOpened: Record<string, Date> },
    oc?: OneClickMap,
  ): ApplicationCard {
    const own = envOf(a);
    const open = oc?.get(productOfApp(a) ?? '');
    // Someone without an account over the connection keeps the sign-in an admin set up by hand.
    const oneClick =
      !open || (!open.person && a.authType !== 'self' && oidcReady(a))
        ? null
        : open.person
          ? 'ready'
          : 'no_account';
    const env = oneClick ? { ...own, websiteUrl: own.websiteUrl ?? open!.origin } : own;
    const s = appStatus({
      authType: a.authType,
      enabled: a.enabled,
      maintenance: a.maintenance,
      websiteUrl: env.websiteUrl,
      loginUrl: env.loginUrl,
      oidcStarted: !!a.oidc?.clientId,
      oidcReady: oidcReady(a),
      lastTestOk: a.connection.lastTestOk,
      lastTestDetail: a.connection.lastTestDetail,
      lastSignInAt: a.connection.lastSignInAt?.toISOString() ?? null,
      oneClick,
      name: a.name,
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
      oneClick,
      loginConfigured:
        oneClick === 'ready' ||
        a.authType === 'self' ||
        (a.authType === 'oidc' || a.authType === 'signed_launch'
          ? oidcReady(a)
          : !!(env.loginUrl || env.websiteUrl)),
      favourite: prefs.favourites.includes(a._id),
      isDefault: a.isDefault,
      lastOpenedAt: last ? new Date(last).toISOString() : null,
      provider: a.provider ?? '',
      openable:
        a.enabled &&
        !a.maintenance &&
        oneClick !== 'no_account' &&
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
    const oc = await this.oneClick.forPerson(ctx.tenantId, ctx.userId);
    await this.ensureConnected(ctx.tenantId, oc);
    const t = this.db.for(ctx.tenantId);
    const [apps, cats, prefs] = await Promise.all([
      t.applications.find({}).toArray(),
      t.app_categories.find({}, { sort: { order: 1 } }).toArray(),
      this.prefsOf(ctx.tenantId, ctx.userId),
    ]);
    const visible: ApplicationCard[] = [];
    for (const a of apps) {
      // Switched-off apps stay visible to the people who may open them, marked Disabled.
      if (await this.allowed(ctx.tenantId, ctx.userId, a)) visible.push(this.card(a, prefs, oc));
    }
    return {
      apps: sortApps(visible, prefs.order),
      categories: cats.map(this.categoryDto),
      order: prefs.order,
      canManage: tenantCan(ctx, 'integrations.manage'),
    };
  }

  /**
   * A card for every connected app that opens with one click, without Add application: an app added in the Console
   * after the starter entries were written. Made once; an admin who deletes it is not overruled.
   */
  private async ensureConnected(tenantId: string, oc: OneClickMap) {
    const products = [...oc.keys()].filter(
      (k) => !SEEDED_APPLICATIONS.some((s) => s.seedKey === k),
    );
    if (!products.length) return;
    const t = this.db.for(tenantId);
    const state = await t.app_hub_state.findOne({});
    for (const product of products) {
      if (state?.connected?.includes(product)) continue;
      // Claimed first, so two people opening the page together make one card.
      const claim = await t.app_hub_state.updateOne(
        { connected: { $ne: product } },
        { $addToSet: { connected: product } },
      );
      if (!claim.modifiedCount) continue;
      if ((await t.applications.find({}).toArray()).some((a) => productOfApp(a) === product))
        continue;
      const info = partnerApps().find((a) => a.key === product);
      const name = info?.name ?? product;
      const now = new Date();
      await t.applications.insertOne({
        _id: newId(),
        name,
        identifier: await this.uniqueIdentifier(tenantId, product),
        description: '',
        logo: info?.logo ?? '',
        categoryId: null,
        authType: 'oidc',
        environment: 'production',
        environments: {},
        oidc: null,
        enabled: true,
        maintenance: false,
        isDefault: false,
        access: { ...EMPTY_ACCESS },
        connection: {
          lastTestAt: null,
          lastTestOk: null,
          lastTestDetail: null,
          lastSignInAt: null,
          lastError: null,
        },
        seedKey: product,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  /** `POST /v1/partner/open/exchange`: the app learns, once, which of its own accounts to sign in. */
  async exchangeOpen(
    partnerId: string,
    code: string,
    ip: string | null,
  ): Promise<PartnerOpenIdentity> {
    const expired = () =>
      new AppError('NOT_FOUND', 'This link has expired or was already used. Open the app again.');
    const g = await this.oneClick.takeCode(code);
    if (!g || g.partnerId !== partnerId) throw expired();
    const app = await this.db.for(g.tenantId).applications.findOne({ _id: g.appId });
    // Asked again now: access, the account link and the connection may have changed since the click.
    const now = app
      ? (await this.oneClick.forPerson(g.tenantId, g.userId)).get(productOfApp(app) ?? '')
      : undefined;
    const user = await this.db.for(g.tenantId).users.findOne({ _id: g.userId });
    if (
      !app?.enabled ||
      app.maintenance ||
      !user ||
      activeHold(user.hold) ||
      now?.partnerId !== partnerId ||
      now.person?.externalUserId !== g.externalUserId ||
      now.person.externalOrgId !== g.externalOrgId ||
      !(await this.allowed(g.tenantId, g.userId, app))
    ) {
      await this.log(g.tenantId, {
        app,
        userId: g.userId,
        kind: 'launch_rejected',
        ip,
        detail: 'One-click opening',
      });
      throw expired();
    }
    await this.db
      .for(g.tenantId)
      .applications.updateOne(
        { _id: app._id },
        { $set: { 'connection.lastSignInAt': new Date(), 'connection.lastError': null } },
      );
    await this.log(g.tenantId, {
      app,
      userId: g.userId,
      kind: 'signed_in',
      ip,
      detail: 'One-click opening',
    });
    return {
      externalOrgId: g.externalOrgId,
      externalUserId: g.externalUserId,
      sampconnectUserId: g.userId,
      email: user.email,
      twoStep: g.twoStep,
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

  /** OpenID Connect third-party initiated login: the app starts its sign-in with us. */
  private startUrl(a: ApplicationDoc) {
    const u = new URL(a.oidc!.initiateLoginUri);
    u.searchParams.set('iss', this.issuer());
    u.searchParams.set('target_link_uri', envOf(a).websiteUrl ?? '');
    u.searchParams.set('client_id', a.oidc!.clientId);
    return u.toString();
  }

  /** Before someone's first single sign-on into an app: which account it needs, and who to ask. */
  private async firstTimeHint(ctx: TenantContext, a: ApplicationDoc) {
    const t = this.db.for(ctx.tenantId);
    const before = await t.app_activity.findOne(
      { appId: a._id, userId: ctx.userId, kind: { $in: ['signed_in', 'launch_verified'] } },
      { projection: { _id: 1 } },
    );
    if (before) return null;
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { email: 1 } });
    return u
      ? `First time in ${a.name}? It needs an account there for ${u.email}. If it says you don’t have one, ask your ${a.name} admin to add you.`
      : null;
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
    const product = productOfApp(a);
    const open = product
      ? (await this.oneClick.forPerson(ctx.tenantId, ctx.userId)).get(product)
      : undefined;
    let out: AppLaunch;
    if (open?.person) {
      // Over the app's own connection: nothing to set up, and the saved account link says who it is.
      const ticket = await this.oneClick.ticket(ctx, a._id, open);
      out = {
        url: `${this.webBase()}/oidc/launch#t=${ticket}`,
        mode: 'one_click',
        note: null,
        hint: null,
      };
    } else if (open && !oidcReady(a))
      throw new AppError(
        'CONFLICT',
        `You don’t have an account in ${a.name} yet. Ask your ${a.name} admin to add you.`,
      );
    else if (a.authType === 'self')
      out = { url: `${this.webBase()}/app`, mode: 'self', note: null, hint: null };
    else if (a.authType === 'oidc' && oidcReady(a) && env.websiteUrl) {
      let target: string;
      // No start address: the app's own sign-in page is closer to signed in than its home page.
      if (a.oidc!.initiateLoginUri) target = this.startUrl(a);
      else target = env.loginUrl || env.websiteUrl;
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
      // Without a start address the app opens on its own page, where one step is left to do.
      const note = a.oidc!.initiateLoginUri
        ? null
        : `${a.name} can’t start its sign-in from a link yet. On its page choose single sign-on; no password is needed.`;
      out = { url: target, mode: 'sso', note, hint: await this.firstTimeHint(ctx, a) };
    } else if (a.authType === 'signed_launch' && oidcReady(a) && env.websiteUrl) {
      // A one-minute, single-use ticket in the address fragment; SampConnect's launch page swaps
      // it for the signed token and POSTs that to the app (docs/applications.md → Signed launch).
      const ticket = randomBytes(32).toString('base64url');
      await this.redis.set(
        launchKey(ticket),
        JSON.stringify({ tenantId: ctx.tenantId, userId: ctx.userId, appId: a._id }),
        'EX',
        LAUNCH_TTL_S,
      );
      out = {
        url: `${this.webBase()}/oidc/launch#t=${ticket}`,
        mode: 'signed',
        note: null,
        hint: await this.firstTimeHint(ctx, a),
      };
    } else {
      const url = env.loginUrl || env.websiteUrl;
      if (!url)
        throw new AppError('CONFLICT', `${a.name} has no address yet. Ask an admin to set it up.`);
      out = {
        url,
        mode: 'login_page',
        note:
          a.authType === 'oidc' || a.authType === 'signed_launch'
            ? `Single sign-on isn’t set up for ${a.name} yet, so you’ll sign in on its own page.`
            : `${a.name} doesn’t support single sign-on with SampConnect yet. Sign in on its own page.`,
        hint: null,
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
        out.mode === 'one_click'
          ? 'One click'
          : out.mode === 'sso'
            ? 'Single sign-on'
            : out.mode === 'signed'
              ? 'Signed launch'
              : out.mode === 'login_page'
                ? 'Sign-in page'
                : null,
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
    const apps = app ? [app] : await this.usedBy(ctx.tenantId, ctx.userId);
    const r = await t.oidc_refresh_tokens.updateMany(filter, { $set: { revokedAt: new Date() } });
    await this.log(ctx.tenantId, {
      app,
      userId: ctx.userId,
      kind: 'signed_out',
      ip,
      detail: id ? null : 'All applications',
    });
    await this.signedOut(ctx.tenantId, ctx.userId, apps, ip);
    return { revoked: r.modifiedCount };
  }

  /** Set by OidcService: tells each app (back-channel logout) that a person's session ended. */
  onSignedOut: SignedOutHook | null = null;

  private async signedOut(
    tenantId: string,
    userId: string,
    apps: ApplicationDoc[],
    ip: string | null,
  ) {
    const targets = apps.filter((a) => a.oidc?.backchannelLogoutUri);
    if (targets.length && this.onSignedOut)
      await this.onSignedOut(tenantId, userId, targets, ip).catch(() => undefined);
  }

  /** Apps this person has a SampConnect session with, or has opened. */
  private async usedBy(tenantId: string, userId: string) {
    const t = this.db.for(tenantId);
    const [tokens, prefs] = await Promise.all([
      t.oidc_refresh_tokens.distinct('appId', { userId, revokedAt: null }),
      t.app_prefs.findOne({ userId }, { projection: { lastOpened: 1 } }),
    ]);
    const ids = [...new Set([...tokens, ...Object.keys(prefs?.lastOpened ?? {})])];
    return ids.length ? t.applications.find({ _id: { $in: ids } }).toArray() : [];
  }

  // ─── administration ───────────────────────────────────────────────────────

  private async adminView(a: ApplicationDoc, known?: OneClickMap): Promise<ApplicationAdmin> {
    const oc = known ?? (await this.oneClick.forCompany(a.tenantId));
    return {
      ...this.card(a, { favourites: [], lastOpened: {} }, oc),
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
      healthChecks: a.healthChecks !== false,
      health: (a.health ?? []).map((h) => ({ ...h, at: h.at.toISOString() })),
      uptime: a.health?.length
        ? Math.round((a.health.filter((h) => h.ok).length / a.health.length) * 100)
        : null,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    };
  }

  async adminList(ctx: TenantContext): Promise<ApplicationsAdmin> {
    this.guard(ctx);
    await this.ensureSeeded(ctx.tenantId);
    const oc = await this.oneClick.forCompany(ctx.tenantId);
    await this.ensureConnected(ctx.tenantId, oc);
    const t = this.db.for(ctx.tenantId);
    const [apps, cats] = await Promise.all([
      t.applications.find({}, { sort: { name: 1 } }).toArray(),
      t.app_categories.find({}, { sort: { order: 1 } }).toArray(),
    ]);
    return {
      apps: await Promise.all(apps.map((a) => this.adminView(a, oc))),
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
    const signs = req.authType === 'oidc' || req.authType === 'signed_launch';
    if (!signs || !req.oidc) return signs ? prev : null;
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
      provider: req.provider,
      logo: await this.logo(req.logo),
      categoryId: req.categoryId,
      authType: req.authType,
      environment: req.environment,
      environments: req.environments,
      oidc: this.oidcFrom(req, null),
      enabled: req.enabled,
      maintenance: req.maintenance,
      isDefault: req.isDefault,
      healthChecks: req.healthChecks,
      health: [],
      nextHealthAt: req.healthChecks ? now : null,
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
      await this.db.for(ctx.tenantId).applications.updateOne(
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
      provider: req.provider,
      logo: await this.logo(req.logo),
      categoryId: req.categoryId,
      authType: req.authType,
      environment: req.environment,
      environments: req.environments,
      oidc,
      enabled: req.enabled,
      maintenance: req.maintenance,
      isDefault: req.isDefault,
      healthChecks: req.healthChecks,
      updatedBy: ctx.userId,
      updatedAt: new Date(),
    };
    if (req.healthChecks && (a.healthChecks === false || urlChanged))
      $set.nextHealthAt = new Date();
    if (!req.healthChecks) $set.nextHealthAt = null;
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
    const had = new Set(await this.coveredIds(ctx.tenantId, a.access ?? EMPTY_ACCESS));
    await t.applications.updateOne(
      { _id: id },
      { $set: { access: rule, updatedBy: ctx.userId, updatedAt: new Date() } },
    );
    // Anyone who lost access loses their single sign-on sessions with this app too.
    const [tokens, openers] = await Promise.all([
      t.oidc_refresh_tokens.distinct('userId', { appId: id, revokedAt: null }),
      t.app_prefs.distinct('userId', { [`lastOpened.${id}`]: { $exists: true } }),
    ]);
    const next = await this.own(ctx, id);
    const lost: string[] = [];
    for (const uid of new Set([...tokens, ...openers]))
      if (!(await this.allowed(ctx.tenantId, uid, next))) lost.push(uid);
    if (lost.length)
      await t.oidc_refresh_tokens.updateMany(
        { appId: id, userId: { $in: lost }, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    for (const uid of lost) await this.signedOut(ctx.tenantId, uid, [next], null);
    await this.changed(ctx, next, 'access_changed', 'app.access_changed', {
      mode: rule.mode,
      people: rule.userIds.length,
      groups: rule.groupIds.length,
      roles: rule.roles,
      blocked: rule.blockedUserIds.length,
    });
    if (this.card(next, { favourites: [], lastOpened: {} }).openable) {
      const added = (await this.coveredIds(ctx.tenantId, rule)).filter((u) => !had.has(u));
      await this.workCards.give(ctx, {
        userIds: added,
        kind: 'work_shared',
        headline: 'gave you access to an app',
        preview: next.name,
        card: {
          kind: 'app',
          id,
          title: next.name,
          status: 'active',
          summary: 'App · open it from My Applications',
          action: 'gave you access to an app',
        },
        text: `App: ${next.name}`,
        refs: { appId: id },
      });
    }
    return this.adminView(next);
  }

  /**
   * SampForce's single sign-on, set up by SampForce itself through the partner API (docs/applications.md → Made by
   * SampForce). Does what the Connect SampForce wizard does: the SampForce entry gets the callback and start addresses
   * worked out from SampForce's address and sign-in name, keeps its client ID, and gets a secret the first time (or
   * when asked). Access rules, health checks and anything else an admin chose stay as they are. Nothing says
   * Connected until a real sign-in.
   */
  async wireSampforce(
    tenantId: string,
    ownerUserId: string,
    req: { websiteUrl: string; workspace: string; issueSecret?: boolean },
  ): Promise<{ issuer: string; clientId: string; clientSecret: string | null; appId: string }> {
    const guide = APP_GUIDES.find((g) => g.key === 'sampforce')!;
    const origin = cleanAppAddress(req.websiteUrl);
    if (!origin)
      throw new AppError('VALIDATION_FAILED', 'SampForce’s address is not a web address.');
    const a = guideAddresses(guide, origin, req.workspace);
    await this.ensureSeeded(tenantId);
    const t = this.db.for(tenantId);
    // The pre-filled entry, or one an admin added for SampForce earlier; a deleted one is made again.
    const existing =
      (await t.applications.findOne({ seedKey: 'sampforce' })) ??
      (await t.applications.findOne({ identifier: 'sampforce', authType: { $ne: 'self' } }));
    const seed = SEEDED_APPLICATIONS.find((x) => x.seedKey === 'sampforce')!;
    const now = new Date();
    const prevEnv = existing?.environments?.production;
    const env = {
      websiteUrl: a.websiteUrl,
      loginUrl: a.loginUrl,
      apiEndpoint: prevEnv?.apiEndpoint ?? '',
    };
    const oidc = {
      clientId: existing?.oidc?.clientId ?? `sc_${randomBytes(12).toString('hex')}`,
      secretHash: existing?.oidc?.secretHash ?? null,
      publicClient: false,
      redirectUris: [a.redirectUri!],
      initiateLoginUri: a.initiateLoginUri,
      postLogoutRedirectUris: existing?.oidc?.postLogoutRedirectUris ?? [],
      backchannelLogoutUri: existing?.oidc?.backchannelLogoutUri ?? '',
    };
    const secret =
      !oidc.secretHash || req.issueSecret ? `scs_${randomBytes(32).toString('base64url')}` : null;
    if (secret) oidc.secretHash = sha256(secret);
    const changed =
      !existing ||
      existing.authType !== 'oidc' ||
      existing.environment !== 'production' ||
      prevEnv?.websiteUrl !== env.websiteUrl ||
      existing.oidc?.initiateLoginUri !== oidc.initiateLoginUri ||
      (existing.oidc?.redirectUris ?? []).join(' ') !== oidc.redirectUris.join(' ') ||
      !!secret;
    let id: string;
    if (!existing) {
      const cat = await t.app_categories.findOne({ key: seed.category });
      const doc: ApplicationDoc = {
        _id: newId(),
        tenantId,
        name: seed.name,
        identifier: (await t.applications.findOne({ identifier: 'sampforce' }))
          ? await this.uniqueIdentifier(tenantId, seed.name)
          : 'sampforce',
        description: seed.description,
        provider: '',
        logo: seed.logo,
        categoryId: cat?._id ?? null,
        authType: 'oidc',
        environment: 'production',
        environments: { production: env },
        oidc,
        enabled: true,
        maintenance: false,
        isDefault: false,
        healthChecks: true,
        health: [],
        nextHealthAt: now,
        access: { ...EMPTY_ACCESS },
        connection: {
          lastTestAt: null,
          lastTestOk: null,
          lastTestDetail: null,
          lastSignInAt: null,
          lastError: null,
        },
        seedKey: 'sampforce',
        createdBy: ownerUserId,
        updatedBy: ownerUserId,
        createdAt: now,
        updatedAt: now,
      };
      await t.applications.insertOne(doc);
      id = doc._id;
    } else {
      id = existing._id;
      if (changed)
        await t.applications.updateOne(
          { _id: id },
          {
            $set: {
              authType: 'oidc',
              environment: 'production',
              'environments.production': env,
              oidc,
              updatedBy: ownerUserId,
              updatedAt: now,
              // New addresses or a new secret must be proven again by a real sign-in.
              connection: {
                ...existing.connection,
                lastTestOk: null,
                lastTestDetail: null,
                lastSignInAt: null,
              },
              ...(existing.healthChecks !== false ? { nextHealthAt: now } : {}),
            },
          },
        );
    }
    if (changed) {
      const doc = (await t.applications.findOne({ _id: id }))!;
      const ctx = { tenantId, userId: ownerUserId } as TenantContext;
      await this.changed(
        ctx,
        doc,
        existing ? 'updated' : 'created',
        existing ? 'app.updated' : 'app.created',
        {
          by: 'sampforce',
        },
      );
      if (secret)
        await this.changed(ctx, doc, 'secret_created', 'app.secret_created', { by: 'sampforce' });
    }
    return { issuer: this.issuer(), clientId: oidc.clientId, clientSecret: secret, appId: id };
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

  /** "Details needed" for one app as a PDF, with this workspace's real sign-in address filled in. */
  async checklist(ctx: TenantContext, key: string) {
    this.guard(ctx);
    const guide = APP_GUIDES.find((g) => g.key === key);
    if (!guide) throw notFound('Checklist');
    const tenant = await this.db.tenants.findOne({ _id: ctx.tenantId });
    const b = BrandingService.resolve(tenant);
    const model = appChecklistModel(guide, {
      issuer: this.issuer(),
      orgName: tenant?.name ?? 'Organization',
      appName: BrandingService.displayName(tenant),
      logo: logoFromDataUrl(b.logo),
      brand: b.primary,
    });
    return {
      fileName: `${guide.key}-details-needed.pdf`,
      body: await renderPdf(model, 'modern'),
    };
  }

  /** A real check: the addresses answer, over valid HTTPS, and the sign-in setup is complete. */
  async test(ctx: TenantContext, id: string): Promise<AppTestResult> {
    this.guard(ctx);
    const a = await this.own(ctx, id);
    const r = await this.runChecks(a);
    const next = await this.saveCheck(a, r);
    await this.log(ctx.tenantId, {
      app: next,
      userId: ctx.userId,
      kind: 'tested',
      ip: null,
      detail: r.fail ?? 'All checks passed',
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'apps' });
    const card = this.card(next, { favourites: [], lastOpened: {} });
    return { ok: r.checks.every((c) => c.ok), checks: r.checks, status: card.status };
  }

  private async runChecks(a: ApplicationDoc) {
    const env = envOf(a);
    const checks: AppTestResult['checks'] = [];
    const signed = a.authType === 'signed_launch';
    const firstLabel = signed
      ? 'First signed launch confirmed by the app'
      : 'First sign-in through SampConnect';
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
        ['Launch address', signed ? a.oidc?.initiateLoginUri : null],
        ['API', env.apiEndpoint],
      ] as const) {
        if (!u) continue;
        // The start address is tried the way Open uses it, once there is a client to check for.
        const r =
          label === 'Single sign-on start address' && a.oidc?.clientId
            ? await checkSignInStart(this.startUrl(a), {
                issuer: this.issuer(),
                clientId: a.oidc.clientId,
                redirectUris: a.oidc.redirectUris,
              })
            : await checkAddress(u);
        checks.push({ label, ok: r.ok, detail: r.detail });
      }
      if (a.authType === 'oidc' || signed) {
        if (!a.oidc?.clientId)
          checks.push({
            label: 'Single sign-on',
            ok: false,
            detail: 'Single sign-on isn’t set up yet.',
          });
        else {
          if (signed)
            checks.push({
              label: 'Launch address saved',
              ok: !!a.oidc.initiateLoginUri,
              detail: a.oidc.initiateLoginUri
                ? 'Saved.'
                : 'Add the address where the app receives the signed launch.',
            });
          else
            checks.push({
              label: 'Redirect addresses',
              ok: a.oidc.redirectUris.length > 0,
              detail: a.oidc.redirectUris.length
                ? `${a.oidc.redirectUris.length} saved.`
                : 'Add the app’s redirect (callback) address.',
            });
          if (!signed && !a.oidc.publicClient)
            checks.push({
              label: 'Client secret',
              ok: !!a.oidc.secretHash,
              detail: a.oidc.secretHash
                ? 'Created.'
                : 'Create a client secret and give it to the app.',
            });
          checks.push({
            label: firstLabel,
            ok: !!a.connection.lastSignInAt,
            detail: a.connection.lastSignInAt
              ? `Last ${a.connection.lastSignInAt.toISOString()}.`
              : 'Not yet. Open the app once from My Applications to finish the check.',
          });
        }
      }
    }
    // Reachability failures are errors; an unfinished setup is "waiting", not an error.
    const setup = [
      firstLabel,
      'Launch address saved',
      'Client secret',
      'Redirect addresses',
      'Single sign-on',
      'Address',
    ];
    const reach = checks.find((c) => !c.ok && !setup.includes(c.label));
    return {
      checks,
      fail: reach ? `${reach.label}: ${reach.detail}` : null,
      reachable: !!(env.websiteUrl || env.loginUrl || a.authType === 'self'),
    };
  }

  /** Saves a check's outcome on the app, and keeps it in the short health history. */
  private async saveCheck(
    a: ApplicationDoc,
    r: Awaited<ReturnType<ApplicationsService['runChecks']>>,
  ) {
    const now = new Date();
    const t = this.db.for(a.tenantId);
    const point = {
      at: now,
      ok: !r.fail,
      detail: r.fail ?? r.checks.find((c) => c.label === 'Website')?.detail ?? 'All checks passed',
    };
    await t.applications.updateOne(
      { _id: a._id },
      {
        $set: {
          'connection.lastTestAt': now,
          'connection.lastTestOk': r.fail ? false : r.reachable ? true : null,
          'connection.lastTestDetail': r.fail,
          'connection.lastError': r.fail ?? a.connection.lastError,
          ...(a.healthChecks !== false
            ? { nextHealthAt: new Date(now.getTime() + HEALTH_EVERY_MS) }
            : {}),
        },
        ...(r.reachable && a.authType !== 'self'
          ? { $push: { health: { $each: [point], $position: 0, $slice: HEALTH_KEEP } } }
          : {}),
      },
    );
    return (await t.applications.findOne({ _id: a._id })) ?? a;
  }

  /**
   * Scheduled checks (every 30 minutes per app, a few apps per run, no more than one run at a
   * time across servers). A change between passing and failing goes in the access history and
   * tells the workspace's screens to refresh.
   */
  async healthSweep(now = new Date(), limit = 20): Promise<number> {
    const lock = await this.redis.set('apps:health:lock', '1', 'EX', 900, 'NX');
    if (!lock) return 0;
    try {
      const due = await this.db.applicationsByClient
        .find({
          authType: { $ne: 'self' },
          enabled: true,
          maintenance: false,
          healthChecks: { $ne: false },
          $or: [{ nextHealthAt: { $lte: now } }, { nextHealthAt: { $exists: false } }],
        })
        .limit(limit)
        .toArray();
      for (const a of due) {
        const r = await this.runChecks(a);
        if (!r.reachable) {
          await this.db
            .for(a.tenantId)
            .applications.updateOne(
              { _id: a._id },
              { $set: { nextHealthAt: new Date(now.getTime() + HEALTH_EVERY_MS) } },
            );
          continue;
        }
        const wasOk = a.health?.[0]?.ok;
        const next = await this.saveCheck(a, r);
        if (wasOk !== undefined && wasOk !== !r.fail)
          await this.log(a.tenantId, {
            app: next,
            userId: null,
            kind: r.fail ? 'health_failed' : 'health_recovered',
            ip: null,
            detail: r.fail,
          });
        this.realtime.toTenant(a.tenantId, 'tenant:updated', { area: 'apps' });
      }
      return due.length;
    } finally {
      await this.redis.del('apps:health:lock');
    }
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call healthSweep() directly
    this.timer = setInterval(
      () => void runJob('apps.health', () => this.healthSweep()),
      5 * 60_000,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }
  private timer: NodeJS.Timeout | null = null;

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
