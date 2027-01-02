import { readFileSync } from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Filter } from 'mongodb';
import {
  LockdownOrgSchema,
  ORG_STATE_INFO,
  ReinstateOrgSchema,
  TerminateOrgSchema,
  UpdateClientProfileSchema,
  orgState,
  type LockdownResult,
  CreateClientSchema,
  SignupPolicySchema,
  type ClientAccountProfile,
  type CreatedClient,
  type OwnerInvite,
  type SignupPolicy,
  ArchiveOrgSchema,
  CreatePlatformOrgSchema,
  ORG_DELETION_GRACE_DAYS,
  PlatformOrgQuerySchema,
  ScheduleDeletionSchema,
  SuspendOrgSchema,
  UpdatePlatformOrgSchema,
  type PlatformHealth,
  type PlatformOrg,
  type PlatformOrgDetail,
  type PlatformOrgPage,
  type PlatformOrgPerson,
  type PlatformOverview,
  type PlatformSupportView,
  orgRoleOf,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  BillingInvoiceDoc,
  BillingSubscriptionDoc,
  MembershipDoc,
  TenantDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { MIGRATIONS } from '../database/migrations/runner.js';
import { REDIS } from '../redis/redis.module.js';
import { ClientAppsService } from '../client-apps/client-apps.service.js';
import { CallsService } from '../calls/calls.service.js';
import { AdminService } from '../admin/admin.service.js';
import { AuthService } from '../auth/auth.service.js';
import { SessionService } from '../auth/session.service.js';
import { readOidcSettings } from '../auth/sso-settings.js';
import { BillingService, emptySub, toInvoice, toSubscription } from '../billing/billing.service.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { Metrics } from '../health/metrics.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { BrandingService } from '../branding/branding.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { ownerInvite } from './owner-invite.js';
import { PasswordResetService } from '../auth/password-reset.service.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { workspaceSignupPolicy } from './signup-policy.js';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { RateLimitService } from '../redis/redis.module.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';

const DAY = 86_400_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const VERSION: string = (() => {
  try {
    return (
      (
        JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
          version?: string;
        }
      ).version ?? 'unknown'
    );
  } catch {
    return 'unknown';
  }
})();

/** What the console can edit about a client, as the audit log names it. */
const CLIENT_FIELDS = {
  legalName: 'Legal name',
  industry: 'Industry',
  country: 'Country',
  website: 'Website',
  address: 'Address',
  taxId: 'Tax ID',
  notes: 'Notes',
  billingContact: 'Billing contact',
} as const;

/** Security events shown in the support view. */
const SUPPORT_EVENTS = [
  'auth.login_failed',
  'auth.mfa_failed',
  'auth.sso_failed',
  'auth.mfa_reset_by_admin',
  'auth.mfa_disabled',
  'auth.mfa_enabled',
  'device.revoked',
  'member.deactivated',
  'member.role_changed',
];

/**
 * The SampConnect Console (docs/console-admin.md): every organization, usage and health,
 * and the organization lifecycle. Each mutation is written to the platform audit log and
 * the organization's own log, and pushed live to every Console Admin.
 */
@Injectable()
export class PlatformService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly adminSvc: AdminService,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly billing: BillingService,
    private readonly settings: IntegrationSettingsService,
    private readonly metrics: Metrics,
    private readonly gateway: RealtimeGateway,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
    private readonly resets: PasswordResetService,
    private readonly invitations: InvitationsService,
    private readonly accountMail: AccountMailService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly branding: BrandingService,
    private readonly limits: WorkspaceLimitsService,
    private readonly rateLimit: RateLimitService,
    private readonly calls: CallsService,
    private readonly clientApps: ClientAppsService,
  ) {}

  // ─── new clients ──────────────────────────────────────────────────────────

  /**
   * SampConnect's team sets up a client: the company record, the owner (who gets an email to
   * choose a password) and the plan. The owner then adds members inside their workspace.
   */
  async createClient(ctx: TenantContext, body: unknown, ip: string | null): Promise<CreatedClient> {
    await this.admins.assert(ctx, 'orgs.manage');
    const req = parse(CreateClientSchema, body);
    if (req.plan.planId) await this.admins.assert(ctx, 'billing.manage');
    const p = await this.auth.provisionTenant({
      slug: req.company.slug,
      name: req.company.name,
      ownerEmail: req.owner.email,
      ownerName: req.owner.name,
      // Nobody knows this: the owner chooses their own password from the welcome link.
      password: randomBytes(32).toString('base64url'),
      ownerPhone: req.owner.phone,
      ownerCountry: req.company.country,
    });
    const tenantId = p.tenant._id;
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    try {
      if (req.plan.planId) {
        const trial = req.plan.trialDays > 0;
        await this.billing.assign(ctx, tenantId, {
          planId: req.plan.planId,
          status: trial ? 'trialing' : 'active',
          interval: req.plan.interval,
          seats: req.plan.seats,
          currentPeriodEnd: trial
            ? new Date(Date.now() + req.plan.trialDays * DAY).toISOString()
            : null,
        });
      }
    } catch (e) {
      await p.undo();
      throw e;
    }
    if (req.owner.title)
      await this.db
        .for(tenantId)
        .users.updateOne({ _id: p.user._id }, { $set: { title: req.owner.title } });
    await this.db.tenants.updateOne(
      { _id: tenantId },
      {
        $set: {
          client: {
            legalName: req.company.legalName,
            industry: req.company.industry,
            size: req.company.size,
            country: req.company.country,
            website: req.company.website,
            address: req.company.address,
            taxId: req.company.taxId,
            notes: req.company.notes,
            billingContact: req.billingContact,
            owner: {
              name: req.owner.name,
              email: req.owner.email,
              phone: req.owner.phone,
              title: req.owner.title,
            },
            createdBy: ctx.userId,
            createdByName: me?.displayName ?? null,
            createdAt: new Date(),
          },
          // The one number the console decides about people: total users, whatever their roles.
          limits: { userCapacity: req.plan.seats },
        },
      },
    );
    await this.db.for(tenantId).audit_logs.insertOne({
      actorId: null,
      action: 'tenant.created',
      target: { type: 'tenant', id: tenantId },
      ip: null,
      userAgent: null,
      at: new Date(),
      metadata: { by: 'SampConnect' },
    });
    const invite = await this.invitations.create({
      tenantId,
      userId: p.user._id,
      invitedBy: { userId: null, name: me?.displayName ?? 'The SampConnect team' },
      send: req.sendInvite && (await this.accountMail.invitesNewClients()),
      ip,
    });
    await this.audit.record({
      ctx,
      action: 'platform.org_created',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: req.company.name },
      metadata: {
        slug: req.company.slug,
        ownerEmail: req.owner.email,
        planId: req.plan.planId,
        seats: req.plan.seats,
        client: true,
        invited: invite.emailed,
      },
      ip,
    });
    // The Samp apps picked while creating it, then their own app: all in this one step (docs/client-apps.md).
    const apps = [];
    const picked = [...new Set(req.apps)];
    if (req.connect?.kind === 'samp' && !picked.includes(req.connect.product))
      picked.push(req.connect.product);
    for (const product of picked)
      apps.push(await this.clientApps.add(ctx, p.tenant, { kind: 'samp', product }, ip));
    const app =
      req.connect?.kind === 'own'
        ? await this.clientApps.add(ctx, p.tenant, req.connect, ip)
        : null;
    if (app) apps.push(app);
    this.changed(tenantId);
    return {
      org: (await this.rows([await this.tenant(tenantId)]))[0]!,
      invite: ownerInvite(invite),
      app: app ?? apps[0] ?? null,
      apps,
    };
  }

  /** A fresh "choose your password" link for the workspace owner (the old one stops working). */
  async resendOwnerInvite(
    ctx: TenantContext,
    tenantId: string,
    ip: string | null,
  ): Promise<OwnerInvite> {
    await this.admins.assert(ctx, 'orgs.manage');
    const t = await this.tenant(tenantId);
    const owner = await this.db.for(tenantId).memberships.findOne({ role: 'owner' });
    if (!owner) throw notFound('Owner');
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const user = await this.db.for(tenantId).users.findOne({ _id: owner.userId });
    if (!user) throw notFound('Primary Super Admin');
    const invitedBy = { userId: null, name: me?.displayName ?? 'The SampConnect team' };
    let invite: OwnerInvite;
    if (user.pendingInvite) {
      invite = ownerInvite(await this.invitations.resend(tenantId, user._id, invitedBy, ip));
    } else if (user.passwordChangedAt || (await this.everSignedIn(tenantId, user._id))) {
      // Already using the account: a normal reset link, so nobody else can take it over.
      invite = {
        link: null,
        emailed: await this.resets.sendLink(t, user),
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      };
    } else {
      // Set up before invitations existed and never used.
      invite = ownerInvite(
        await this.invitations.create({ tenantId, userId: user._id, invitedBy, ip }),
      );
    }
    await this.audit.record({
      ctx,
      action: 'platform.org_owner_invited',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: t.name },
      metadata: { emailed: invite.emailed },
      ip,
    });
    return invite;
  }

  private async everSignedIn(tenantId: string, userId: string) {
    return !!(await this.db.for(tenantId).devices.findOne({ userId }, { projection: { _id: 1 } }));
  }

  async signupPolicy(ctx: TenantContext): Promise<SignupPolicy> {
    await this.admins.assert(ctx, 'orgs.view');
    const p = await workspaceSignupPolicy(this.db, this.cfg);
    const by = p.updatedBy
      ? await this.db.raw
          .collection<{ _id: string; displayName: string }>('users')
          .findOne({ _id: p.updatedBy }, { projection: { displayName: 1 } })
      : null;
    return {
      workspaceSignup: p.open,
      source: p.source,
      updatedAt: p.updatedAt?.toISOString() ?? null,
      updatedByName: by?.displayName ?? null,
    };
  }

  async setSignupPolicy(
    ctx: TenantContext,
    body: unknown,
    ip: string | null,
  ): Promise<SignupPolicy> {
    await this.admins.assert(ctx, 'orgs.manage');
    const { workspaceSignup } = parse(SignupPolicySchema, body);
    await this.db.platformSettings.updateOne(
      { _id: 'signup' },
      { $set: { workspaceSignup, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.org_signup_policy_changed',
      metadata: { workspaceSignup },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'orgs' });
    return this.signupPolicy(ctx);
  }

  // ─── overview ─────────────────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<PlatformOverview> {
    await this.admins.assert(ctx, 'overview.view');
    const raw = this.db.raw;
    const netId = await this.network.id();
    const orgs = { tenantId: { $nin: [netId, await this.admins.consoleId()] } };
    const now = Date.now();
    const since30 = new Date(now - 30 * DAY);
    const [
      everyTenant,
      signupRows,
      people,
      twoStep,
      devices,
      recentDevices,
      messages,
      storage,
      subs,
      plans,
      openReports,
      health,
    ] = await Promise.all([
      this.db.tenants
        .find(
          { kind: { $nin: ['network', 'console'] } },
          { projection: { status: 1, deletion: 1, archive: 1, createdAt: 1 } },
        )
        .toArray(),
      this.db.tenants
        .aggregate<{ _id: string; n: number }>([
          { $match: { kind: { $nin: ['network', 'console'] }, createdAt: { $gte: since30 } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
              n: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      raw.collection('users').countDocuments({ ...orgs, status: 'active' }),
      raw.collection('users').countDocuments({
        ...orgs,
        status: 'active',
        'mfa.enabledAt': { $ne: null, $exists: true },
      }),
      raw.collection('devices').countDocuments({ ...orgs, revokedAt: null }),
      raw.collection('devices').countDocuments({
        ...orgs,
        revokedAt: null,
        lastSeenAt: { $gte: new Date(now - 7 * DAY) },
      }),
      raw
        .collection('messages')
        .countDocuments({ ...orgs, createdAt: { $gte: new Date(now - 7 * DAY) }, deletedAt: null }),
      raw
        .collection('attachments')
        .aggregate<{ bytes: number }>([
          { $match: { ...orgs, status: 'ready', deletedAt: { $in: [null] } } },
          {
            $group: { _id: null, bytes: { $sum: { $ifNull: ['$storedBytes', '$sizeBytes'] } } },
          },
        ])
        .toArray(),
      raw.collection<BillingSubscriptionDoc>('billing_subscriptions').find({}).toArray(),
      this.db.billingPlans.find({}).toArray(),
      raw.collection('network_reports').countDocuments({ tenantId: netId, status: 'open' }),
      this.health(),
    ]);

    // Archived clients are out of every number but their own.
    const tenants = everyTenant.filter((t) => !t.archive);
    const live = new Set(tenants.map((t) => t._id));
    const mine = subs.filter((s) => live.has(s.tenantId));
    const byPlan = new Map<string | null, number>();
    const counts = { trialing: 0, active: 0, pastDue: 0, none: 0 };
    const revenue = new Map<string, number>();
    const planById = new Map(plans.map((p) => [p._id, p]));
    for (const t of tenants) {
      const s = mine.find((x) => x.tenantId === t._id);
      const status = s?.status ?? 'none';
      if (status === 'trialing') counts.trialing++;
      else if (status === 'active') counts.active++;
      else if (status === 'past_due') counts.pastDue++;
      else counts.none++;
      const pid = s && status !== 'none' && status !== 'canceled' ? s.planId : null;
      byPlan.set(pid, (byPlan.get(pid) ?? 0) + 1);
      const plan = pid ? planById.get(pid) : undefined;
      if (plan && (status === 'active' || status === 'past_due')) {
        const per =
          s!.interval === 'year' && plan.yearlyPerSeat !== null
            ? Math.round(plan.yearlyPerSeat / 12)
            : plan.monthlyPerSeat;
        revenue.set(plan.currency, (revenue.get(plan.currency) ?? 0) + per * s!.seats);
      }
    }
    const signups = new Map(signupRows.map((r) => [r._id, r.n]));
    const days: { day: string; count: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const day = new Date(now - i * DAY).toISOString().slice(0, 10);
      days.push({ day, count: signups.get(day) ?? 0 });
    }
    return {
      organizations: {
        total: tenants.length,
        active: tenants.filter((t) => t.status === 'active').length,
        suspended: tenants.filter((t) => t.status === 'suspended').length,
        archived: everyTenant.length - tenants.length,
        pendingDeletion: everyTenant.filter((t) => !!t.deletion).length,
        newLast30Days: tenants.filter((t) => t.createdAt >= since30).length,
      },
      people: { active: people, twoStepOn: twoStep },
      devices: { active: devices, seenLast7Days: recentDevices },
      messagesLast7Days: messages,
      storageBytes: storage[0]?.bytes ?? 0,
      signups: days,
      subscriptions: counts,
      plans: [...byPlan.entries()]
        .map(([planId, n]) => ({
          planId,
          name: planId ? (planById.get(planId)?.name ?? 'Unknown plan') : 'No plan',
          organizations: n,
        }))
        .sort((a, b) => b.organizations - a.organizations),
      monthlyRevenue: [...revenue.entries()].map(([currency, amount]) => ({ currency, amount })),
      moderation: { openReports },
      health,
      activity: await this.activity(orgs, now),
    };
  }

  /** Conversations, meetings, calls and people counts for the console's command centre. */
  private async activity(
    orgs: { tenantId: { $nin: string[] } },
    now: number,
  ): Promise<PlatformOverview['activity']> {
    const raw = this.db.raw;
    const week = new Date(now - 7 * DAY);
    const [conversations, groups, activeConversations, upcoming, held, calls, inactive, canceled] =
      await Promise.all([
        raw.collection('conversations').countDocuments({ ...orgs, archivedAt: null }),
        raw
          .collection('conversations')
          .countDocuments({ ...orgs, archivedAt: null, kind: { $ne: 'dm' } }),
        raw.collection('conversations').countDocuments({ ...orgs, lastMessageAt: { $gte: week } }),
        raw.collection('meetings').countDocuments({ ...orgs, startsAt: { $gte: new Date(now) } }),
        raw.collection('meetings').countDocuments({
          ...orgs,
          startsAt: { $gte: new Date(now - 30 * DAY), $lt: new Date(now) },
        }),
        raw.collection('calls').countDocuments({ ...orgs, startedAt: { $gte: week } }),
        raw.collection('users').countDocuments({ ...orgs, status: { $ne: 'active' } }),
        raw.collection('billing_subscriptions').countDocuments({ ...orgs, status: 'canceled' }),
      ]);
    return {
      conversations,
      groups,
      activeConversations7Days: activeConversations,
      meetings: { upcoming, last30Days: held },
      callsLast7Days: calls,
      inactivePeople: inactive,
      canceledSubscriptions: canceled,
    };
  }

  async health(): Promise<PlatformHealth> {
    const time = async (f: () => Promise<unknown>) => {
      const t0 = performance.now();
      try {
        await f();
        return { ok: true, latencyMs: Math.round(performance.now() - t0) };
      } catch {
        return { ok: false, latencyMs: null };
      }
    };
    const [mongo, redis, applied, integrations] = await Promise.all([
      time(() => this.db.raw.command({ ping: 1 })),
      time(() => this.redis.ping()),
      this.db.raw
        .collection<{ _id: string }>('_migrations')
        .find({ _id: { $ne: '__lock__' } }, { projection: { _id: 1 } })
        .toArray(),
      this.settings.list({ tenantId: null }).catch(() => []),
    ]);
    const done = new Set(applied.map((m) => m._id));
    return {
      api: {
        version: VERSION,
        node: process.version,
        uptimeSeconds: Math.round((Date.now() - this.metrics.startedAt) / 1000),
      },
      mongo,
      redis,
      realtime: { sockets: this.gateway.connectedSockets() },
      migrations: {
        applied: done.size,
        pending: MIGRATIONS.map((m) => m.id).filter((id) => !done.has(id)),
      },
      http: this.metrics.totals(),
      integrations: integrations
        .filter((v) => !v.provider.planned)
        .map((v) => ({
          providerId: v.provider.id,
          name: v.provider.label,
          enabled: v.enabled,
          lastTest: v.lastTest ? { ok: v.lastTest.ok, at: v.lastTest.testedAt } : null,
        })),
    };
  }

  // ─── organizations ────────────────────────────────────────────────────────

  async list(ctx: TenantContext, query: unknown): Promise<PlatformOrgPage> {
    await this.admins.assert(ctx, 'orgs.view');
    const q = parse(PlatformOrgQuerySchema, query);
    const f: Filter<TenantDoc> = { kind: { $nin: ['network', 'console'] } };
    const other = { termination: null, lockdown: null };
    if (q.status === 'active') f.status = 'active';
    if (q.status === 'suspended') Object.assign(f, { status: 'suspended', ...other });
    if (q.status === 'locked')
      Object.assign(f, { lockdown: { $type: 'object' }, termination: null });
    if (q.status === 'terminated') Object.assign(f, { termination: { $type: 'object' } });
    // Archived clients leave the list and only show under Archived.
    Object.assign(f, { archive: q.status === 'archived' ? { $type: 'object' } : null });
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      f.$or = [{ name: re }, { slug: re }];
    }
    const [rows, total] = await Promise.all([
      this.db.tenants
        .find(f, { sort: { createdAt: -1, _id: -1 } })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .toArray(),
      this.db.tenants.countDocuments(f),
    ]);
    return { items: await this.rows(rows), total, page: q.page, pageSize: q.limit };
  }

  async detail(ctx: TenantContext, tenantId: string): Promise<PlatformOrgDetail> {
    await this.admins.assert(ctx, 'orgs.view');
    const t = await this.tenant(tenantId);
    const scoped = this.db.for(tenantId);
    const [org, overview, members, invoices, history] = await Promise.all([
      this.rows([t]).then((r) => r[0]!),
      this.adminSvc.overviewFor(tenantId),
      scoped.memberships.find({ role: { $in: ['owner', 'admin'] } }).toArray(),
      scoped.billing_invoices.find({}, { sort: { createdAt: -1 }, limit: 12 }).toArray(),
      this.audit.forOrg(tenantId),
    ]);
    return {
      org,
      overview,
      admins: await this.people(tenantId, new Map(members.map((m) => [m.userId, m]))),
      invoices: (invoices as BillingInvoiceDoc[]).map(toInvoice),
      history,
      client: t.client ? toClient(t.client) : null,
    };
  }

  async support(
    ctx: TenantContext,
    tenantId: string,
    ip: string | null,
  ): Promise<PlatformSupportView> {
    await this.admins.assert(ctx, 'support.view');
    const t = await this.tenant(tenantId);
    const s = this.db.for(tenantId);
    const [memberships, devices, integrations, sso, events] = await Promise.all([
      s.memberships
        .find({}, { projection: { userId: 1, role: 1, adminAccess: 1 } })
        .limit(1000)
        .toArray(),
      s.devices.find({}, { sort: { lastSeenAt: -1 }, limit: 200 }).toArray(),
      this.settings.list({ tenantId }).catch(() => []),
      readOidcSettings(this.settings, tenantId),
      s.audit_logs
        .find({ action: { $in: SUPPORT_EVENTS } }, { sort: { at: -1 }, limit: 50 })
        .toArray(),
    ]);
    const people = await this.people(tenantId, new Map(memberships.map((m) => [m.userId, m])));
    const name = new Map(people.map((p) => [p.userId, p.name]));
    const perUser = new Map<string, number>();
    for (const d of devices)
      if (!d.revokedAt) perUser.set(d.userId, (perUser.get(d.userId) ?? 0) + 1);
    await this.audit.record({
      ctx,
      action: 'platform.support_viewed',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: t.name },
      ip,
      orgAction: 'tenant.support_viewed',
    });
    return {
      tenantId,
      members: people.map((p) => ({ ...p, devices: perUser.get(p.userId) ?? 0 })),
      devices: devices.slice(0, 100).map((d) => ({
        sessionId: d._id,
        userName: name.get(d.userId) ?? 'Former member',
        name: d.name,
        platform: d.platform,
        lastSeenAt: d.lastSeenAt.toISOString(),
        revoked: !!d.revokedAt,
      })),
      integrations: integrations
        .filter((v) => !v.provider.planned && (v.enabled || v.saved))
        .map((v) => ({
          providerId: v.provider.id,
          name: v.provider.label,
          enabled: v.enabled,
          source: v.source,
          lastTest: v.lastTest
            ? { ok: v.lastTest.ok, at: v.lastTest.testedAt, message: v.lastTest.message }
            : null,
        })),
      signIn: { ssoEnabled: !!sso, passwordLogin: !sso || sso.allowPasswordLogin },
      events: await this.adminSvc.entries(tenantId, events),
    };
  }

  async create(ctx: TenantContext, body: unknown, ip: string | null): Promise<PlatformOrg> {
    await this.admins.assert(ctx, 'orgs.manage');
    const req = parse(CreatePlatformOrgSchema, body);
    const p = await this.auth.provisionTenant({
      slug: req.slug,
      name: req.name,
      ownerEmail: req.ownerEmail,
      ownerName: req.ownerName,
      password: randomBytes(32).toString('base64url'),
    });
    if (req.planId) {
      try {
        await this.billing.assign(ctx, p.tenant._id, {
          planId: req.planId,
          status: 'active',
          seats: 1,
        });
      } catch (e) {
        await p.undo();
        throw e;
      }
    }
    await this.audit.record({
      ctx,
      action: 'platform.org_created',
      tenantId: p.tenant._id,
      target: { type: 'tenant', id: p.tenant._id, label: req.name },
      metadata: { slug: req.slug, ownerEmail: req.ownerEmail, planId: req.planId },
      ip,
    });
    await this.db.for(p.tenant._id).audit_logs.insertOne({
      actorId: null,
      action: 'tenant.created',
      target: { type: 'tenant', id: p.tenant._id },
      ip: null,
      userAgent: null,
      at: new Date(),
      metadata: { by: 'SampConnect' },
    });
    this.changed(p.tenant._id);
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    await this.invitations.create({
      tenantId: p.tenant._id,
      userId: p.user._id,
      invitedBy: { userId: null, name: me?.displayName ?? 'The SampConnect team' },
      ip,
    });
    return (await this.rows([await this.tenant(p.tenant._id)]))[0]!;
  }

  async rename(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { name } = parse(UpdatePlatformOrgSchema, body);
    const t = await this.tenant(tenantId);
    if (t.name !== name) {
      // One rename path for the owner and the console: members' apps and Network copies follow.
      await this.branding.renameOrganization(tenantId, name);
      await this.audit.record({
        ctx,
        action: 'platform.org_renamed',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: name },
        metadata: { from: t.name, to: name },
        ip,
        orgAction: 'tenant.renamed_by_platform',
      });
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  async suspend(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { reason } = parse(SuspendOrgSchema, body);
    const t = await this.tenant(tenantId);
    this.assertRunning(t);
    // A partner's own pause has no record: ours goes on top, so the partner can't lift it.
    if (t.status !== 'suspended' || !t.suspension) {
      const me = await this.db
        .for(ctx.tenantId)
        .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            status: 'suspended',
            suspension: { at: new Date(), reason, byName: me?.displayName ?? 'Console Admin' },
          },
        },
      );
      await this.cut(tenantId);
      await this.audit.record({
        ctx,
        action: 'platform.org_suspended',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: { reason },
        ip,
        orgAction: 'tenant.suspended',
      });
      void this.accountMail.organizationChanged(tenantId, 'suspended');
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /** Lifts a suspension or a lockdown. */
  async reactivate(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { reason } = parse(ReinstateOrgSchema, body ?? {});
    const t = await this.tenant(tenantId);
    this.assertRunning(t, true);
    if (t.status !== 'active') {
      await this.db.tenants.updateOne(
        { _id: tenantId },
        { $set: { status: 'active', suspension: null, lockdown: null } },
      );
      await this.sessions.invalidateTenant(tenantId);
      await this.audit.record({
        ctx,
        action: 'platform.org_reactivated',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: {
          reason: reason || null,
          previousReason: t.lockdown?.reason ?? t.suspension?.reason ?? null,
          ...(t.lockdown ? { lockdownLifted: true } : {}),
        },
        ip,
        orgAction: 'tenant.reactivated',
      });
      void this.accountMail.organizationChanged(tenantId, 'reactivated');
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /**
   * What Delete does in the console (docs/hierarchy.md → Archive): nobody in the organization
   * can sign in, and every account, record and the subscription are kept until Restore.
   */
  async archive(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { reason } = parse(ArchiveOrgSchema, body);
    const t = await this.tenant(tenantId);
    if (!t.archive) {
      await this.assertNotPaying(tenantId);
      const byName = await this.myName(ctx);
      await this.db.tenants.updateOne(
        { _id: tenantId, archive: null },
        {
          $set: {
            status: 'suspended',
            archive: {
              at: new Date(),
              by: ctx.userId,
              byName,
              reason: reason || null,
              previousStatus: t.status,
            },
          },
        },
      );
      await this.cut(tenantId);
      await this.audit.record({
        ctx,
        action: 'platform.org_archived',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: { reason: reason || null, orgName: t.name },
        ip,
        orgAction: 'tenant.archived',
      });
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /** Out of the archive, as it was (a suspended client comes back suspended). */
  async restore(ctx: TenantContext, tenantId: string, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const t = await this.tenant(tenantId);
    if (t.mergedInto)
      throw new AppError(
        'CONFLICT',
        'Its people and chats are in another organization now, so it can’t be opened again.',
      );
    if (t.archive) {
      const res = await this.db.tenants.updateOne(
        { _id: tenantId, 'deletion.purgingAt': null },
        { $set: { status: t.archive.previousStatus, archive: null, deletion: null } },
      );
      if (!res.modifiedCount)
        throw new AppError('CONFLICT', 'The erase has already started and can’t be stopped.');
      await this.sessions.invalidateTenant(tenantId);
      await this.audit.record({
        ctx,
        action: 'platform.org_restored',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: {
          orgName: t.name,
          archivedAt: t.archive.at.toISOString(),
          archivedBy: t.archive.byName,
          deletionCancelled: !!t.deletion,
        },
        ip,
        orgAction: 'tenant.restored',
      });
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  private async assertNotPaying(tenantId: string) {
    const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
    if (sub?.provider === 'stripe' && sub.stripeSubscriptionId && sub.status !== 'canceled')
      throw new AppError(
        'CONFLICT',
        'This organization pays online. Cancel its subscription in the payment provider first, so nobody is charged while they can’t sign in.',
        { reason: 'pays_online' },
      );
  }

  /**
   * Ends the service for good (docs/console-control.md → Lifecycle): the subscription ends, every
   * session is revoked and nobody gets in. All records are kept; Reinstate undoes it.
   */
  async terminate(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const req = parse(TerminateOrgSchema, body);
    const t = await this.tenant(tenantId);
    this.assertNotArchived(t);
    if (req.confirmSlug !== t.slug)
      throw new AppError('VALIDATION_FAILED', `Type ${t.slug} to confirm.`);
    if (!t.termination) {
      await this.assertNotPaying(tenantId);
      const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            status: 'suspended',
            termination: {
              at: new Date(),
              by: ctx.userId,
              byName: await this.myName(ctx),
              reason: req.reason,
              previousStatus: t.status,
              subscription: sub
                ? { status: sub.status, currentPeriodEnd: sub.currentPeriodEnd }
                : null,
            },
          },
        },
      );
      if (sub?.planId) await this.billing.setByConsole(tenantId, { status: 'canceled' });
      const ended = await this.endAccess(tenantId, 'organization_terminated');
      await this.audit.record({
        ctx,
        action: 'platform.org_terminated',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: {
          reason: req.reason,
          orgName: t.name,
          before: ORG_STATE_INFO[orgState(t)].label,
          after: ORG_STATE_INFO.terminated.label,
          ...ended,
        },
        ip,
        orgAction: 'tenant.terminated',
      });
      void this.accountMail.organizationChanged(tenantId, 'suspended');
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /** The service starts again as it was before Terminate, subscription included. */
  async reinstate(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { reason } = parse(ReinstateOrgSchema, body ?? {});
    const t = await this.tenant(tenantId);
    this.assertNotArchived(t);
    if (t.termination) {
      const was = t.termination;
      // Still suspended or locked before it was terminated: that stays.
      const status = t.lockdown || t.suspension ? 'suspended' : was.previousStatus;
      await this.db.tenants.updateOne({ _id: tenantId }, { $set: { status, termination: null } });
      if (was.subscription)
        await this.billing.setByConsole(tenantId, {
          status: was.subscription.status as BillingSubscriptionDoc['status'],
        });
      await this.sessions.invalidateTenant(tenantId);
      const now = await this.tenant(tenantId);
      await this.audit.record({
        ctx,
        action: 'platform.org_reinstated',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: {
          reason: reason || null,
          before: ORG_STATE_INFO.terminated.label,
          after: ORG_STATE_INFO[orgState(now)].label,
        },
        ip,
        orgAction: 'tenant.reinstated',
      });
      if (status === 'active') void this.accountMail.organizationChanged(tenantId, 'reactivated');
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /**
   * Emergency lockdown, one action (docs/console-control.md → Lockdown): the organization is
   * closed first, then every session, live call and pending sign-in link ends. Nothing about
   * billing can hold it up. Reactivate lifts it.
   */
  async lockdown(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<LockdownResult> {
    await this.admins.assert(ctx, 'orgs.manage');
    const req = parse(LockdownOrgSchema, body);
    const t = await this.tenant(tenantId);
    this.assertNotArchived(t);
    await this.db.tenants.updateOne(
      { _id: tenantId },
      {
        $set: {
          status: 'suspended',
          lockdown: {
            at: new Date(),
            by: ctx.userId,
            byName: await this.myName(ctx),
            reason: req.reason,
          },
        },
      },
    );
    const ended = await this.endAccess(tenantId, 'organization_locked');
    const scoped = this.db.for(tenantId);
    // Reset links already on their way must not open anything afterwards.
    await this.resets.voidLinks(tenantId);
    if (req.requireNewPasswords)
      await scoped.users.updateMany(
        { pendingInvite: { $ne: true } },
        { $set: { mustChangePassword: true } },
      );
    await this.audit.record({
      ctx,
      action: 'platform.org_locked_down',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: t.name },
      metadata: {
        reason: req.reason,
        before: ORG_STATE_INFO[orgState(t)].label,
        after: ORG_STATE_INFO.locked.label,
        newPasswords: req.requireNewPasswords,
        ...ended,
      },
      ip,
      orgAction: 'tenant.locked_down',
    });
    this.changed(tenantId);
    return { org: (await this.rows([await this.tenant(tenantId)]))[0]!, ...ended };
  }

  /** Every session revoked, sockets cut and live calls ended. */
  async endAccess(tenantId: string, why: string) {
    await this.cut(tenantId);
    const sessionsEnded = await this.sessions.revokeAllForTenant(tenantId, why);
    const callsEnded = await this.calls.endLive({ tenantId });
    return { sessionsEnded, callsEnded };
  }

  /** The company details SampConnect keeps about a client. */
  async updateClient(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.manage');
    const { name, ...req } = parse(UpdateClientProfileSchema, body);
    const t = await this.tenant(tenantId);
    if (name && name !== t.name) await this.rename(ctx, tenantId, { name }, ip);
    const owner = await this.ownerOf(tenantId);
    const before: NonNullable<TenantDoc['client']> = t.client ?? {
      legalName: null,
      industry: null,
      size: null,
      country: null,
      website: null,
      address: null,
      taxId: null,
      notes: null,
      billingContact: { name: null, email: null, phone: null },
      owner,
      createdBy: null,
      createdByName: null,
      createdAt: t.createdAt,
    };
    const next = { ...before };
    for (const [k, v] of Object.entries(req))
      if (v !== undefined) (next as Record<string, unknown>)[k] = v === '' ? null : v;
    const show = (v: unknown) =>
      v && typeof v === 'object'
        ? Object.values(v).filter(Boolean).join(', ') || null
        : ((v as string | null) ?? null);
    const fields = (Object.keys(CLIENT_FIELDS) as (keyof typeof CLIENT_FIELDS)[])
      .map((k) => ({
        field: k,
        label: CLIENT_FIELDS[k],
        before: show(before[k]),
        after: show(next[k]),
      }))
      .filter((f) => f.before !== f.after);
    if (fields.length) {
      await this.db.tenants.updateOne({ _id: tenantId }, { $set: { client: next } });
      await this.audit.record({
        ctx,
        action: 'platform.org_client_changed',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: name ?? t.name },
        metadata: { fields },
        ip,
        orgAction: 'tenant.details_changed_by_platform',
      });
      this.changed(tenantId);
    }
    return this.detail(ctx, tenantId);
  }

  private async ownerOf(tenantId: string) {
    const s = this.db.for(tenantId);
    const m = await s.memberships.findOne({ role: 'owner' });
    const u = m ? await s.users.findOne({ _id: m.userId }) : null;
    return {
      name: u?.displayName ?? '',
      email: u?.email ?? '',
      phone: u?.phone ?? null,
      title: u?.title ?? null,
    };
  }

  /** For actions that only make sense while the organization is a running client. */
  private assertRunning(t: TenantDoc, lifting = false) {
    this.assertNotArchived(t);
    if (t.termination)
      throw new AppError('CONFLICT', 'This organization is terminated. Reinstate it first.', {
        reason: 'terminated',
      });
    if (t.lockdown && !lifting)
      throw new AppError('CONFLICT', 'This organization is already locked down.', {
        reason: 'locked',
      });
  }

  private assertNotArchived(t: TenantDoc) {
    if (t.archive)
      throw new AppError('CONFLICT', 'This organization is archived. Restore it first.', {
        reason: 'archived',
      });
  }

  async myName(ctx: TenantContext) {
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return me?.displayName ?? 'Console Admin';
  }

  /**
   * Permanent deletion, a separate step from the archive: only console admins with that right,
   * who type the organization's address and their own password again. Erased after a grace
   * period, during which it can still be cancelled or restored.
   */
  async scheduleDeletion(ctx: TenantContext, tenantId: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.delete');
    const { confirmSlug, password } = parse(ScheduleDeletionSchema, body);
    const t = await this.tenant(tenantId);
    if (!t.archive)
      throw new AppError(
        'CONFLICT',
        'Archive this organization first. Only archived organizations can be deleted permanently.',
        { reason: 'not_archived' },
      );
    if (t.mergedInto)
      throw new AppError(
        'CONFLICT',
        'Another organization uses its files now. It is erased together with that one.',
      );
    if (confirmSlug !== t.slug)
      throw new AppError('VALIDATION_FAILED', `Type ${t.slug} to confirm.`);
    await this.rateLimit.consume('login_account', `purge:${ctx.tenantId}:${ctx.userId}`);
    const self = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    if (!self || !(await argon2.verify(self.passwordHash, password).catch(() => false))) {
      await this.audit.record({
        ctx,
        action: 'platform.org_deletion_refused',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        ip,
      });
      throw new AppError('VALIDATION_FAILED', 'Your console password is not correct.', {
        reason: 'password',
      });
    }
    if (!t.deletion) {
      const now = new Date();
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            deletion: {
              scheduledFor: new Date(now.getTime() + ORG_DELETION_GRACE_DAYS * DAY),
              requestedAt: now,
              requestedBy: self.displayName,
              previousStatus: 'suspended',
              purgingAt: null,
            },
          },
        },
      );
      await this.audit.record({
        ctx,
        action: 'platform.org_deletion_scheduled',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        metadata: { graceDays: ORG_DELETION_GRACE_DAYS, orgName: t.name },
        ip,
        orgAction: 'tenant.deletion_scheduled',
      });
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  /** Stays in the archive. */
  async cancelDeletion(ctx: TenantContext, tenantId: string, ip: string | null) {
    await this.admins.assert(ctx, 'orgs.delete');
    const t = await this.tenant(tenantId);
    if (t.deletion) {
      const res = await this.db.tenants.updateOne(
        { _id: tenantId, 'deletion.purgingAt': null },
        { $set: { deletion: null } },
      );
      if (!res.modifiedCount)
        throw new AppError('CONFLICT', 'The erase has already started and can’t be stopped.');
      await this.audit.record({
        ctx,
        action: 'platform.org_deletion_cancelled',
        tenantId,
        target: { type: 'tenant', id: tenantId, label: t.name },
        ip,
        orgAction: 'tenant.deletion_cancelled',
      });
      this.changed(tenantId);
    }
    return (await this.rows([await this.tenant(tenantId)]))[0]!;
  }

  // ─── internals ────────────────────────────────────────────────────────────

  /** Signs everyone out of a suspended organization, on every device, right away. */
  async cut(tenantId: string) {
    await this.sessions.invalidateTenant(tenantId);
    this.realtime.disconnectTenant(tenantId);
  }

  changed(tenantId: string) {
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
  }

  async tenant(tenantId: string): Promise<TenantDoc> {
    const t = await this.db.tenants.findOne({ _id: tenantId });
    if (!t || t.kind === 'network' || t.kind === 'console') throw notFound('Organization');
    return t;
  }

  private async people(
    tenantId: string,
    members: Map<string, Pick<MembershipDoc, 'role' | 'adminAccess'>>,
  ): Promise<PlatformOrgPerson[]> {
    const ids = [...members.keys()];
    const s = this.db.for(tenantId);
    const [users, seen] = await Promise.all([
      s.users
        .find(
          { _id: { $in: ids } },
          { projection: { displayName: 1, email: 1, status: 1, mfa: 1 }, sort: { displayName: 1 } },
        )
        .toArray(),
      s.devices
        .aggregate<{ _id: string; at: Date }>([
          { $match: { userId: { $in: ids } } },
          { $group: { _id: '$userId', at: { $max: '$lastSeenAt' } } },
        ])
        .toArray(),
    ]);
    const last = new Map(seen.map((r) => [r._id, r.at]));
    return users.map((u) => ({
      userId: u._id,
      name: u.displayName,
      email: u.email,
      role: orgRoleOf(members.get(u._id)!),
      primary: members.get(u._id)!.role === 'owner',
      status: u.status,
      twoStep: !!u.mfa?.enabledAt,
      lastSeenAt: last.get(u._id)?.toISOString() ?? null,
    }));
  }

  async rows(tenants: TenantDoc[]): Promise<PlatformOrg[]> {
    if (!tenants.length) return [];
    const ids = tenants.map((t) => t._id);
    const [subs, plans, seen, usage, capacity] = await Promise.all([
      this.db.raw
        .collection<BillingSubscriptionDoc>('billing_subscriptions')
        .find({ tenantId: { $in: ids } })
        .toArray(),
      this.db.billingPlans.find({}, { projection: { name: 1 } }).toArray(),
      this.db.raw
        .collection('devices')
        .aggregate<{ _id: string; at: Date }>([
          { $match: { tenantId: { $in: ids } } },
          { $group: { _id: '$tenantId', at: { $max: '$lastSeenAt' } } },
        ])
        .toArray(),
      Promise.all(ids.map((id) => this.billing.usage(id))),
      Promise.all(ids.map((id) => this.limits.capacity(id))),
    ]);
    const sub = new Map(subs.map((s) => [s.tenantId, s]));
    const plan = new Map(plans.map((p) => [p._id, p.name]));
    const last = new Map(seen.map((r) => [r._id, r.at]));
    return tenants.map((t, i) => {
      const s = sub.get(t._id) ?? emptySub(t._id);
      return {
        tenantId: t._id,
        slug: t.slug,
        name: t.name,
        logoPath: BrandingService.logoPath(t),
        status: t.status,
        state: orgState(t),
        createdAt: t.createdAt.toISOString(),
        members: capacity[i]!.used,
        userCapacity: capacity[i]!.max,
        storageBytes: usage[i]!.storageBytes,
        plan:
          s.planId && s.status !== 'none' && s.status !== 'canceled'
            ? { planId: s.planId, name: plan.get(s.planId) ?? 'Unknown plan' }
            : null,
        subscription: toSubscription(s),
        suspension: t.suspension
          ? {
              at: t.suspension.at.toISOString(),
              reason: t.suspension.reason,
              byName: t.suspension.byName,
            }
          : t.status === 'suspended' && orgState(t) === 'suspended'
            ? { at: t.createdAt.toISOString(), reason: '', byName: '' }
            : null,
        termination: t.termination
          ? {
              at: t.termination.at.toISOString(),
              reason: t.termination.reason,
              byName: t.termination.byName,
            }
          : null,
        lockdown: t.lockdown
          ? {
              at: t.lockdown.at.toISOString(),
              reason: t.lockdown.reason,
              byName: t.lockdown.byName,
            }
          : null,
        archive: t.archive
          ? { at: t.archive.at.toISOString(), byName: t.archive.byName, reason: t.archive.reason }
          : null,
        deletionScheduledFor: t.deletion?.scheduledFor.toISOString() ?? null,
        lastActiveAt: last.get(t._id)?.toISOString() ?? null,
      };
    });
  }
}

function toClient(c: NonNullable<TenantDoc['client']>): ClientAccountProfile {
  return {
    legalName: c.legalName,
    industry: c.industry,
    size: c.size as ClientAccountProfile['size'],
    country: c.country,
    website: c.website,
    address: c.address,
    taxId: c.taxId,
    notes: c.notes,
    billingContact: c.billingContact,
    owner: c.owner,
    createdByName: c.createdByName,
    createdAt: c.createdAt.toISOString(),
  };
}
