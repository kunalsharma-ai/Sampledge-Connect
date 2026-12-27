import { Injectable } from '@nestjs/common';
import type { Document } from 'mongodb';
import {
  BUILT_IN_FEATURES,
  DirectoryQuerySchema,
  SOCIAL_NAMES,
  accountState,
  type DirectoryPage,
  orgRoleOf,
  type AdminAccessLevel,
  type DirectoryPerson,
  type DirectoryPersonDetail,
  type DirectorySignIn,
  type PlanAudience,
  type PlatformDashboard,
  type SignInMethod,
  type TenantRole,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  AuditLogDoc,
  BillingPlanDoc,
  BillingSubscriptionDoc,
  TenantDoc,
  UserDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AdminService } from '../admin/admin.service.js';
import { readOidcSettings } from '../auth/sso-settings.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { socialSides } from '../network/social-accounts.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { windowFor } from '../entitlements/resolve.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';

const DAY = 86_400_000;
const LIVE = ['trialing', 'active', 'past_due'];
const SIGN_IN_ACTIONS = ['auth.login', 'auth.login_failed', 'auth.mfa_failed', 'auth.logout'];

/** Rows of the `social_identities` collection (social sign-in, docs/social-login.md). */
interface SocialRow {
  provider: string;
  providerName?: string;
  tenantId: string;
  userId: string;
  email?: string | null;
  primary?: boolean;
  linkedAt: Date;
  lastUsedAt?: Date | null;
}

interface SocialEventRow {
  at: Date;
  provider: string | null;
  result: string;
  reason: string | null;
  tenantId: string | null;
  userId: string | null;
  ip: string | null;
  device: string | null;
}

/** What the users aggregation returns for one person. */
interface Row {
  _id: string;
  tenantId: string;
  email: string;
  displayName: string;
  title: string | null;
  status: 'active' | 'deactivated';
  createdAt: Date;
  avatarKey?: string | null;
  linkedAvatarUrl?: string | null;
  hold?: UserDoc['hold'];
  removedAt?: Date | null;
  terminated?: UserDoc['terminated'];
  passwordUnset?: boolean;
  mfa?: { enabledAt?: Date | null } | null;
  role: TenantRole | null;
  adminAccess?: { level: AdminAccessLevel } | null;
  lastSeenAt: Date | null;
  activeSessions: number;
  /** Newest device session: every sign-in (and sign-up) starts one. */
  lastSessionAt: Date | null;
  social: { provider: string; providerName?: string }[];
}

/**
 * Console Admin "Users & identity" and the platform dashboard (docs/entitlements.md). Reads only:
 * the one write is the audit entry made when a person's details are opened. Password hashes,
 * MFA secrets and tokens are never read out of the database here.
 */
@Injectable()
export class PlatformDirectoryService {
  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly adminSvc: AdminService,
    private readonly settings: IntegrationSettingsService,
    private readonly network: NetworkTenant,
    private readonly engine: EntitlementsService,
  ) {}

  // ─── people ───────────────────────────────────────────────────────────────

  async people(ctx: TenantContext, query: unknown): Promise<DirectoryPage> {
    await this.admins.assert(ctx, 'support.view');
    const q = parse(DirectoryQuerySchema, query);
    const netId = await this.network.id();
    const now = Date.now();
    const consoleId = await this.admins.consoleId();
    const match: Document = {};
    // SampConnect Console accounts are staff, listed under Console Admins, not here.
    if (q.tenantId) match.tenantId = q.tenantId === consoleId ? '-' : q.tenantId;
    else if (q.space === 'work') match.tenantId = { $nin: [netId, consoleId] };
    else if (q.space === 'personal') match.tenantId = netId;
    else match.tenantId = { $ne: consoleId };
    match.deletedAt = null;
    if (q.status !== 'any') match.status = q.status === 'active' ? 'active' : 'deactivated';
    if (q.status === 'archived') match.removedAt = { $ne: null };
    if (q.status === 'deactivated') match.removedAt = null;
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      match.$or = [{ displayName: re }, { email: re }, { phone: re }];
    }
    const sso = await this.ssoTenants();
    const after: Document = {};
    if (q.role !== 'any') after.role = q.role;
    const ago = (d: number) => new Date(now - d * DAY);
    if (q.activity === 'today') after.lastSeenAt = { $gte: ago(1) };
    if (q.activity === '7d') after.lastSeenAt = { $gte: ago(7) };
    if (q.activity === '30d') after.lastSeenAt = { $gte: ago(30) };
    if (q.activity === 'inactive') after.lastSeenAt = { $lt: ago(30) };
    if (q.activity === 'never') after.lastSeenAt = null;
    if (q.method === 'social') after['social.0'] = { $exists: true };
    if (q.method === 'sso') after.tenantId = { $in: [...sso.keys()] };
    if (q.method === 'password') after.passwordUnset = { $ne: true };

    const [res] = await this.db.raw
      .collection('users')
      .aggregate<{
        items: Row[];
        total: { n: number }[];
        summary: { owners: number; twoStepOn: number; active7Days: number }[];
      }>([
        { $match: match },
        ...this.joins(now),
        ...(Object.keys(after).length ? [{ $match: after }] : []),
        {
          $facet: {
            items: [
              { $sort: { lastSeenAt: -1, displayName: 1, _id: 1 } },
              { $skip: (q.page - 1) * q.limit },
              { $limit: q.limit },
            ],
            total: [{ $count: 'n' }],
            summary: [
              {
                $group: {
                  _id: null,
                  owners: { $sum: { $cond: [{ $eq: ['$role', 'owner'] }, 1, 0] } },
                  twoStepOn: { $sum: { $cond: [{ $gt: ['$mfa.enabledAt', null] }, 1, 0] } },
                  active7Days: { $sum: { $cond: [{ $gte: ['$lastSeenAt', ago(7)] }, 1, 0] } },
                },
              },
            ],
          },
        },
      ])
      .toArray();
    const rows = res?.items ?? [];
    const items = await this.toPeople(rows, netId, sso);
    const s = res?.summary[0];
    return {
      items,
      total: res?.total[0]?.n ?? 0,
      page: q.page,
      pageSize: q.limit,
      summary: {
        people: res?.total[0]?.n ?? 0,
        owners: s?.owners ?? 0,
        twoStepOn: s?.twoStepOn ?? 0,
        active7Days: s?.active7Days ?? 0,
      },
    };
  }

  async person(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    ip: string | null,
  ): Promise<DirectoryPersonDetail> {
    await this.admins.assert(ctx, 'support.view');
    const netId = await this.network.id();
    const now = Date.now();
    const [row] = await this.db.raw
      .collection('users')
      .aggregate<Row>([{ $match: { tenantId, _id: userId, deletedAt: null } }, ...this.joins(now)])
      .toArray();
    if (!row) throw notFound('Person');
    const sso = await this.ssoTenants();
    const [person] = await this.toPeople([row], netId, sso);
    const t = this.db.for(tenantId);
    const [user, devices, social, socialEvents, logs, signInLogs, profile] = await Promise.all([
      t.users.findOne(
        { _id: userId },
        {
          projection: {
            phone: 1,
            country: 1,
            department: 1,
            timeZone: 1,
            passwordChangedAt: 1,
            mustChangePassword: 1,
            passwordUnset: 1,
          },
        },
      ),
      t.devices.find({ userId }, { sort: { lastSeenAt: -1 }, limit: 50 }).toArray(),
      this.db.raw
        .collection<SocialRow>('social_identities')
        .find({ tenantId, userId })
        .sort({ primary: -1, linkedAt: 1 })
        .toArray(),
      this.db.raw
        .collection<SocialEventRow>('social_auth_events')
        .find({ tenantId, userId })
        .sort({ at: -1 })
        .limit(30)
        .toArray(),
      t.audit_logs
        .find(
          { actorId: userId, action: { $nin: SIGN_IN_ACTIONS } },
          { sort: { at: -1 }, limit: 60 },
        )
        .toArray(),
      t.audit_logs
        .find(
          { actorId: userId, action: { $in: SIGN_IN_ACTIONS } },
          { sort: { at: -1 }, limit: 40 },
        )
        .toArray(),
      tenantId === netId
        ? this.db.for(netId).network_profiles.findOne({ userId })
        : this.db
            .for(netId)
            .network_profiles.findOne({ homeTenantId: tenantId, homeUserId: userId }),
    ]);
    const signIns: DirectorySignIn[] = [
      ...signInLogs.map((l) => toSignIn(l)),
      ...socialEvents
        .filter((e) => e.result === 'failure')
        .map((e) => ({
          at: e.at.toISOString(),
          ok: false,
          method: e.provider ? `social:${e.provider}` : 'social',
          reason: e.reason,
          ip: e.ip,
          device: e.device,
        })),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 40);
    let linked: DirectoryPersonDetail['linked'] = null;
    if (profile) {
      if (tenantId === netId && profile.homeTenantId && profile.homeUserId) {
        const org = await this.db.tenants.findOne(
          { _id: profile.homeTenantId },
          { projection: { name: 1 } },
        );
        linked = {
          tenantId: profile.homeTenantId,
          userId: profile.homeUserId,
          space: 'work',
          orgName: org?.name ?? 'Organization',
        };
      } else if (tenantId !== netId) {
        linked = {
          tenantId: netId,
          userId: profile.userId,
          space: 'personal',
          orgName: 'SampConnect Network',
        };
      }
    }
    await this.audit.record({
      ctx,
      action: 'platform.support_person_viewed',
      tenantId,
      target: { type: 'user', id: userId, label: person!.name },
      ip,
      orgAction: 'tenant.support_person_viewed',
    });
    return {
      person: person!,
      profile: {
        phone: user?.phone ?? null,
        country: user?.country ?? null,
        department: user?.department ?? null,
        timeZone: user?.timeZone ?? null,
      },
      password: {
        set: !(user as { passwordUnset?: boolean } | null)?.passwordUnset,
        changedAt: user?.passwordChangedAt?.toISOString() ?? null,
        mustChange: !!user?.mustChangePassword,
      },
      socialIdentities: social.map((s) => ({
        provider: s.provider,
        providerName: s.providerName || SOCIAL_NAMES[s.provider] || s.provider,
        email: s.email ?? null,
        primary: !!s.primary,
        linkedAt: s.linkedAt.toISOString(),
        lastUsedAt: s.lastUsedAt?.toISOString() ?? null,
      })),
      sessions: devices.map((d) => ({
        sessionId: d._id,
        name: d.name,
        platform: d.platform,
        createdAt: d.createdAt.toISOString(),
        lastSeenAt: d.lastSeenAt.toISOString(),
        active: !d.revokedAt && d.refreshExpiresAt.getTime() > now,
        revokedReason: d.revokedReason,
      })),
      signIns,
      activity: await this.adminSvc.entries(tenantId, logs),
      linked,
    };
  }

  // ─── dashboard ────────────────────────────────────────────────────────────

  async dashboard(ctx: TenantContext): Promise<PlatformDashboard> {
    await this.admins.assert(ctx, 'overview.view');
    const raw = this.db.raw;
    const netId = await this.network.id();
    const consoleId = await this.admins.consoleId();
    const now = Date.now();
    const since30 = new Date(now - 30 * DAY);
    const activeSince = (d: number) =>
      raw
        .collection('devices')
        .aggregate<{ n: number }>([
          {
            $match: { tenantId: { $ne: consoleId }, lastSeenAt: { $gte: new Date(now - d * DAY) } },
          },
          { $group: { _id: { t: '$tenantId', u: '$userId' } } },
          { $count: 'n' },
        ])
        .toArray()
        .then((r) => r[0]?.n ?? 0);
    const days: string[] = [];
    for (let d = new Date(since30); d <= new Date(now); d = new Date(d.getTime() + DAY))
      days.push(windowFor('day', null, d).key);
    const [
      tenants,
      peopleBySpace,
      today,
      week,
      month,
      signupRows,
      methods,
      subs,
      plans,
      personalPlans,
      adoption,
      sizes,
      catalogue,
    ] = await Promise.all([
      this.db.tenants
        .find(
          { kind: { $nin: ['network', 'console'] } },
          { projection: { name: 1, status: 1, deletion: 1, createdAt: 1 } },
        )
        .toArray() as Promise<
        Pick<TenantDoc, '_id' | 'name' | 'status' | 'deletion' | 'createdAt'>[]
      >,
      raw
        .collection('users')
        .aggregate<{ _id: boolean; n: number; fresh: number }>([
          { $match: { status: 'active', tenantId: { $ne: consoleId } } },
          {
            $group: {
              _id: { $eq: ['$tenantId', netId] },
              n: { $sum: 1 },
              fresh: { $sum: { $cond: [{ $gte: ['$createdAt', since30] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      activeSince(1),
      activeSince(7),
      activeSince(30),
      raw
        .collection('users')
        .aggregate<{ _id: { day: string; personal: boolean }; n: number }>([
          { $match: { createdAt: { $gte: since30 }, tenantId: { $ne: consoleId } } },
          {
            $group: {
              _id: {
                day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                personal: { $eq: ['$tenantId', netId] },
              },
              n: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      raw
        .collection('audit_logs')
        .aggregate<{ _id: string | null; n: number }>([
          { $match: { action: 'auth.login', at: { $gte: since30 }, tenantId: { $ne: consoleId } } },
          { $group: { _id: '$metadata.method', n: { $sum: 1 } } },
        ])
        .toArray(),
      raw.collection<BillingSubscriptionDoc>('billing_subscriptions').find({}).toArray(),
      this.db.billingPlans.find({}).toArray(),
      raw
        .collection('personal_plans')
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              planId: { $ne: null },
              $or: [{ until: null }, { until: { $exists: false } }, { until: { $gt: new Date() } }],
            },
          },
          { $group: { _id: '$planId', n: { $sum: 1 } } },
        ])
        .toArray(),
      raw
        .collection('usage_counters')
        .aggregate<{ _id: string; users: number; uses: number }>([
          { $match: { window: { $in: days }, subject: { $regex: '^u:' }, unit: 'uses' } },
          {
            $group: {
              _id: '$feature',
              people: { $addToSet: { $concat: ['$tenantId', '$subject'] } },
              uses: { $sum: '$amount' },
            },
          },
          { $project: { users: { $size: '$people' }, uses: 1 } },
          { $sort: { users: -1, uses: -1 } },
          { $limit: 12 },
        ])
        .toArray(),
      raw
        .collection('memberships')
        .aggregate<{ _id: string; n: number }>([
          { $match: { tenantId: { $nin: [netId, consoleId] } } },
          { $group: { _id: '$tenantId', n: { $sum: 1 } } },
          { $sort: { n: -1 } },
          { $limit: 8 },
        ])
        .toArray(),
      this.engine.catalogue(),
    ]);

    const work = peopleBySpace.find((r) => !r._id);
    const personal = peopleBySpace.find((r) => r._id);
    const live = new Set(tenants.map((t) => t._id));
    const planById = new Map(plans.map((p) => [p._id, p]));
    const subByTenant = new Map(
      subs.filter((s) => live.has(s.tenantId)).map((s) => [s.tenantId, s]),
    );
    const counts = new Map<string | null, number>();
    const revenue = new Map<string, number>();
    const add = (k: string | null, n: number) => counts.set(k, (counts.get(k) ?? 0) + n);
    const defaultOf = (a: PlanAudience) =>
      plans.find((p) => p.active && p.isDefault && (p.audience ?? 'workspace') === a)?._id ?? null;
    for (const t of tenants) {
      const s = subByTenant.get(t._id);
      const pid = s && s.planId && LIVE.includes(s.status) ? s.planId : null;
      add(pid ?? defaultOf('workspace'), 1);
      const plan = pid ? planById.get(pid) : undefined;
      if (plan && s && (s.status === 'active' || s.status === 'past_due')) {
        const per =
          s.interval === 'year' && plan.yearlyPerSeat !== null
            ? Math.round(plan.yearlyPerSeat / 12)
            : plan.monthlyPerSeat;
        revenue.set(plan.currency, (revenue.get(plan.currency) ?? 0) + per * s.seats);
      }
    }
    let assigned = 0;
    for (const p of personalPlans) {
      assigned += p.n;
      add(p._id, p.n);
      const plan = planById.get(p._id);
      if (plan && plan.monthlyPerSeat > 0)
        revenue.set(plan.currency, (revenue.get(plan.currency) ?? 0) + plan.monthlyPerSeat * p.n);
    }
    const restPersonal = Math.max(0, (personal?.n ?? 0) - assigned);
    if (restPersonal) add(defaultOf('personal') ?? 'personal:none', restPersonal);

    const signups = new Map<string, { work: number; personal: number }>();
    for (const r of signupRows) {
      const e = signups.get(r._id.day) ?? { work: 0, personal: 0 };
      if (r._id.personal) e.personal += r.n;
      else e.work += r.n;
      signups.set(r._id.day, e);
    }
    const series: PlatformDashboard['signups'] = [];
    for (let i = 29; i >= 0; i--) {
      const day = new Date(now - i * DAY).toISOString().slice(0, 10);
      series.push({ day, ...(signups.get(day) ?? { work: 0, personal: 0 }) });
    }

    const methodCounts = new Map<string, number>();
    for (const m of methods) {
      const k = methodKey(m._id);
      methodCounts.set(k, (methodCounts.get(k) ?? 0) + m.n);
    }
    const labels = new Map(catalogue.map((f) => [f.key, f]));
    const builtIn = new Map(BUILT_IN_FEATURES.map((f) => [f.key, f]));

    const topIds = sizes.map((s) => s._id);
    const owners = await raw
      .collection('memberships')
      .find(
        { tenantId: { $in: topIds }, role: 'owner' },
        { projection: { tenantId: 1, userId: 1 } },
      )
      .toArray();
    const ownerNames = await raw
      .collection('users')
      .find({ _id: { $in: owners.map((o) => o.userId as string) } } as Document, {
        projection: { displayName: 1, tenantId: 1 },
      })
      .toArray();
    const ownerByTenant = new Map(
      owners.map((o) => [
        o.tenantId as string,
        (ownerNames.find((u) => u._id === o.userId && u.tenantId === o.tenantId)
          ?.displayName as string) ?? null,
      ]),
    );
    const nameByTenant = new Map(tenants.map((t) => [t._id, t.name]));

    return {
      people: {
        total: (work?.n ?? 0) + (personal?.n ?? 0),
        work: work?.n ?? 0,
        personal: personal?.n ?? 0,
        activeToday: today,
        active7Days: week,
        active30Days: month,
        newLast30Days: (work?.fresh ?? 0) + (personal?.fresh ?? 0),
      },
      workspaces: {
        total: tenants.length,
        active: tenants.filter((t) => t.status === 'active').length,
        suspended: tenants.filter((t) => t.status === 'suspended').length,
        newLast30Days: tenants.filter((t) => t.createdAt >= since30).length,
      },
      signups: series,
      signInMethods: [...methodCounts.entries()]
        .map(([method, count]) => ({ method, count }))
        .sort((a, b) => b.count - a.count),
      plans: [...counts.entries()]
        .map(([planId, n]) => {
          const p = planId ? planById.get(planId) : undefined;
          const personalNone = planId === 'personal:none';
          return {
            planId: p ? p._id : null,
            name: p?.name ?? (personalNone ? 'Personal, no plan' : 'No plan'),
            audience: (p?.audience ?? (personalNone ? 'personal' : 'workspace')) as PlanAudience,
            subscribers: n,
            color: (p as BillingPlanDoc | undefined)?.color ?? null,
          };
        })
        .sort((a, b) => b.subscribers - a.subscribers),
      monthlyRevenue: [...revenue.entries()].map(([currency, amount]) => ({ currency, amount })),
      adoption: adoption.map((a) => {
        const f = labels.get(a._id) ?? builtIn.get(a._id);
        return {
          key: a._id,
          label: f?.label ?? a._id,
          category: f?.category ?? 'workspace',
          users: a.users,
          uses: a.uses,
        };
      }),
      topWorkspaces: sizes
        .filter((s) => nameByTenant.has(s._id))
        .map((s) => {
          const sub = subByTenant.get(s._id);
          const pid = sub && LIVE.includes(sub.status) ? sub.planId : defaultOf('workspace');
          return {
            tenantId: s._id,
            name: nameByTenant.get(s._id)!,
            members: s.n,
            planName: pid ? (planById.get(pid)?.name ?? null) : null,
            ownerName: ownerByTenant.get(s._id) ?? null,
          };
        }),
    };
  }

  // ─── helpers ──────────────────────────────────────────────────────────────

  /** Role, last seen, live sessions and linked social accounts for each user. */
  private joins(now: number): Document[] {
    return [
      {
        $lookup: {
          from: 'memberships',
          let: { t: '$tenantId', u: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $and: [{ $eq: ['$tenantId', '$$t'] }, { $eq: ['$userId', '$$u'] }] },
              },
            },
            { $project: { role: 1, adminAccess: 1 } },
            { $limit: 1 },
          ],
          as: 'm',
        },
      },
      {
        $lookup: {
          from: 'devices',
          let: { t: '$tenantId', u: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $and: [{ $eq: ['$tenantId', '$$t'] }, { $eq: ['$userId', '$$u'] }] },
              },
            },
            {
              $group: {
                _id: null,
                at: { $max: '$lastSeenAt' },
                started: { $max: '$createdAt' },
                live: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: [{ $ifNull: ['$revokedAt', null] }, null] },
                          { $gt: ['$refreshExpiresAt', new Date(now)] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          as: 'd',
        },
      },
      {
        $lookup: {
          from: 'social_identities',
          let: { t: '$tenantId', u: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $and: [{ $eq: ['$tenantId', '$$t'] }, { $eq: ['$userId', '$$u'] }] },
              },
            },
            { $project: { _id: 0, provider: 1, providerName: 1 } },
          ],
          as: 'social',
        },
      },
      {
        $addFields: {
          role: { $ifNull: [{ $first: '$m.role' }, null] },
          adminAccess: { $ifNull: [{ $first: '$m.adminAccess' }, null] },
          lastSeenAt: { $ifNull: [{ $first: '$d.at' }, null] },
          activeSessions: { $ifNull: [{ $first: '$d.live' }, 0] },
          lastSessionAt: { $ifNull: [{ $first: '$d.started' }, null] },
        },
      },
      {
        // Only what the console shows: never the password hash, MFA secret or tokens.
        $project: {
          tenantId: 1,
          email: 1,
          displayName: 1,
          title: 1,
          status: 1,
          hold: 1,
          removedAt: 1,
          terminated: 1,
          createdAt: 1,
          avatarKey: 1,
          linkedAvatarUrl: 1,
          passwordUnset: 1,
          'mfa.enabledAt': 1,
          role: 1,
          adminAccess: 1,
          lastSeenAt: 1,
          activeSessions: 1,
          lastSessionAt: 1,
          social: 1,
        },
      },
    ];
  }

  /** Workspaces whose single sign-on is switched on and complete, with "password still allowed". */
  private async ssoTenants(): Promise<Map<string, boolean>> {
    const rows = await this.db.raw
      .collection('integration_settings')
      .find(
        { providerId: 'sso.oidc', enabled: true, tenantId: { $ne: null } },
        { projection: { tenantId: 1 } },
      )
      .toArray();
    const out = new Map<string, boolean>();
    for (const r of rows) {
      const s = await readOidcSettings(this.settings, r.tenantId as string);
      if (s) out.set(r.tenantId as string, s.allowPasswordLogin);
    }
    return out;
  }

  private async toPeople(
    rows: Row[],
    netId: string,
    sso: Map<string, boolean>,
  ): Promise<DirectoryPerson[]> {
    if (!rows.length) return [];
    const tenantIds = [...new Set(rows.map((r) => r.tenantId))];
    const [orgs, subs, plans, personal, sides, lastLogins] = await Promise.all([
      this.db.tenants
        .find({ _id: { $in: tenantIds } }, { projection: { name: 1, slug: 1 } })
        .toArray(),
      this.db.raw
        .collection<BillingSubscriptionDoc>('billing_subscriptions')
        .find({ tenantId: { $in: tenantIds } })
        .toArray(),
      this.db.billingPlans
        .find({}, { projection: { name: 1, audience: 1, isDefault: 1, active: 1 } })
        .toArray(),
      this.db.raw
        .collection<{ userId: string; planId: string | null; until?: Date | null }>(
          'personal_plans',
        )
        .find({ tenantId: netId, userId: { $in: rows.map((r) => r._id) } })
        .toArray(),
      socialSides(
        this.db,
        netId,
        rows.filter((r) => r.tenantId === netId).map((r) => r._id),
      ),
      this.db.raw
        .collection<AuditLogDoc & { tenantId: string }>('audit_logs')
        .aggregate<{ _id: { t: string; u: string }; at: Date; method: string | null }>([
          {
            $match: {
              action: 'auth.login',
              $or: rows.map((r) => ({ tenantId: r.tenantId, actorId: r._id })),
            },
          },
          { $sort: { at: -1 } },
          {
            $group: {
              _id: { t: '$tenantId', u: '$actorId' },
              at: { $first: '$at' },
              method: { $first: '$metadata.method' },
            },
          },
        ])
        .toArray(),
    ]);
    const org = new Map(orgs.map((o) => [o._id, o]));
    const planName = new Map(plans.map((p) => [p._id, p.name]));
    const def = (a: PlanAudience) =>
      plans.find((p) => p.active && p.isDefault && (p.audience ?? 'workspace') === a)?.name ?? null;
    const sub = new Map(subs.map((s) => [s.tenantId, s]));
    const mine = new Map(personal.map((p) => [p.userId, p]));
    const login = new Map(lastLogins.map((l) => [`${l._id.t}|${l._id.u}`, l]));
    return rows.map((r) => {
      const isPersonal = r.tenantId === netId;
      const role = (r.role ?? 'member') as TenantRole;
      const methods: SignInMethod[] = [];
      const ssoOn = sso.get(r.tenantId);
      const passwordOk = ssoOn === undefined || ssoOn || role === 'owner';
      const side = isPersonal ? (sides.get(r._id) ?? null) : null;
      // A Social side has no sign-in of its own: it opens from the work account.
      if (!r.passwordUnset && passwordOk && !side)
        methods.push({ kind: 'password', provider: null, label: 'Password' });
      if (ssoOn !== undefined)
        methods.push({ kind: 'sso', provider: null, label: 'Company single sign-on' });
      for (const s of r.social)
        methods.push({
          kind: 'social',
          provider: s.provider,
          label: s.providerName || SOCIAL_NAMES[s.provider] || s.provider,
        });
      let plan: string | null;
      if (isPersonal) {
        const p = mine.get(r._id);
        plan =
          p?.planId && (!p.until || p.until > new Date())
            ? (planName.get(p.planId) ?? null)
            : def('personal');
      } else {
        const s = sub.get(r.tenantId);
        plan =
          s?.planId && LIVE.includes(s.status)
            ? (planName.get(s.planId) ?? null)
            : def('workspace');
      }
      const l = login.get(`${r.tenantId}|${r._id}`);
      const o = org.get(r.tenantId);
      const avatar = r.avatarKey
        ? `/v1/avatars/${r.tenantId}/${r.avatarKey}`
        : (r.linkedAvatarUrl ?? null);
      return {
        tenantId: r.tenantId,
        userId: r._id,
        space: isPersonal ? 'personal' : 'work',
        orgName: isPersonal ? 'SampConnect Network' : (o?.name ?? 'Organization'),
        orgSlug: o?.slug ?? '',
        name: r.displayName,
        email: r.email,
        title: r.title ?? null,
        role,
        orgRole: orgRoleOf({ role, adminAccess: r.adminAccess }),
        isOwner: role === 'owner' && !isPersonal,
        socialSideOf: side,
        status: r.status,
        state: accountState({
          status: r.status,
          hold: r.hold
            ? { ...r.hold, at: r.hold.at.toISOString(), until: r.hold.until?.toISOString() ?? null }
            : null,
          removedAt: r.removedAt,
          terminated: r.terminated,
        }),
        avatarUrl: avatar,
        methods,
        twoStep: !!r.mfa?.enabledAt,
        lastLoginAt: (l?.at ?? r.lastSessionAt)?.toISOString() ?? null,
        lastLoginMethod: l?.method ?? null,
        lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
        activeSessions: r.activeSessions,
        planName: plan,
        createdAt: r.createdAt.toISOString(),
      } satisfies DirectoryPerson;
    });
  }
}

function toSignIn(l: AuditLogDoc): DirectorySignIn {
  const m = (l.metadata ?? {}) as { method?: string; reason?: string };
  const ok = l.action === 'auth.login' || l.action === 'auth.logout';
  return {
    at: l.at.toISOString(),
    ok,
    method:
      l.action === 'auth.logout'
        ? 'signed out'
        : l.action === 'auth.mfa_failed'
          ? 'two-step code'
          : (m.method ?? (l.action === 'auth.login_failed' ? 'password' : null)),
    reason: ok ? null : (m.reason ?? (l.action === 'auth.mfa_failed' ? 'wrong code' : null)),
    ip: l.ip ?? null,
    device: l.userAgent ?? null,
  };
}

/** Groups login methods for the dashboard: password, sso, and one entry per social provider. */
function methodKey(m: string | null): string {
  if (!m) return 'password';
  if (m === 'password+totp') return 'password';
  return m;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
