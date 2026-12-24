import { Injectable } from '@nestjs/common';
import {
  ControlOverviewQuerySchema,
  ORG_STATES,
  accountState,
  orgState,
  type AccountState,
  type ControlOverview,
  type OrgState,
} from '@sampledge/contracts';
import { activeHold } from '../auth/session.service.js';
import { csv } from '../common/csv.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BillingSubscriptionDoc, TenantDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { ConsoleOrgService } from './console-org.service.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';
import { PlatformService } from './platform.service.js';

const DAY = 86_400_000;
const NEARLY_FULL = 0.9;
const EXPORT_MAX = 50_000;

/** The console's dashboard and exports (docs/console-control.md → Dashboard). Counts only. */
@Injectable()
export class ConsoleOverviewService {
  constructor(
    private readonly db: TenantDb,
    private readonly operators: PlatformAdmins,
    private readonly platform: PlatformService,
    private readonly orgs: ConsoleOrgService,
    private readonly audit: PlatformAudit,
    private readonly engine: EntitlementsService,
  ) {}

  private clients(): Promise<TenantDoc[]> {
    return this.db.tenants
      .find({ kind: { $nin: ['network', 'console'] } }, { sort: { name: 1 } })
      .toArray();
  }

  /** Everyone in client organizations with the state shown for them; partner bots left out. */
  private async people(ids: string[]) {
    const raw = this.db.raw;
    const [users, members, signedIn] = await Promise.all([
      raw
        .collection<UserDoc>('users')
        .find({ tenantId: { $in: ids }, deletedAt: { $in: [null, undefined] } } as never, {
          projection: {
            tenantId: 1,
            displayName: 1,
            email: 1,
            title: 1,
            department: 1,
            status: 1,
            hold: 1,
            removedAt: 1,
            terminated: 1,
            createdAt: 1,
          },
        })
        .toArray(),
      raw
        .collection<{ userId: string; role: string; adminAccess?: { level: string } | null }>(
          'memberships',
        )
        .find({ tenantId: { $in: ids } }, { projection: { userId: 1, role: 1, adminAccess: 1 } })
        .toArray(),
      raw
        .collection('devices')
        .aggregate<{ _id: string; at: Date }>([
          { $match: { tenantId: { $in: ids } } },
          { $group: { _id: '$userId', at: { $max: '$lastSeenAt' } } },
        ])
        .toArray(),
    ]);
    const role = new Map(members.map((m) => [m.userId, m]));
    const seen = new Map(signedIn.map((d) => [d._id, d.at]));
    return users.flatMap((u) => {
      const m = role.get(u._id);
      if (!m || m.role === 'guest') return [];
      const hold = activeHold(u.hold);
      return [
        {
          u,
          role:
            m.role === 'owner' || m.adminAccess?.level === 'full'
              ? 'Super Admin'
              : m.role === 'admin'
                ? 'Admin'
                : 'Member',
          lastSeenAt: seen.get(u._id) ?? null,
          state: accountState({
            status: u.status,
            hold: hold as never,
            removedAt: u.removedAt ?? null,
            terminated: u.terminated,
            signedIn: seen.has(u._id),
          }),
        },
      ];
    });
  }

  async overview(ctx: TenantContext, query: unknown): Promise<ControlOverview> {
    await this.operators.assert(ctx, 'overview.view');
    const { days } = parse(ControlOverviewQuerySchema, query);
    const since = new Date(Date.now() - days * DAY);
    const raw = this.db.raw;
    const tenants = await this.clients();
    const ids = tenants.map((t) => t._id);
    const mine = { tenantId: { $in: ids } };
    const [people, subs, plans, catalogue, calls, storage, mail, invited, alerts, recent] =
      await Promise.all([
        this.people(ids),
        raw.collection<BillingSubscriptionDoc>('billing_subscriptions').find(mine).toArray(),
        this.db.billingPlans.find({}, { projection: { name: 1 } }).toArray(),
        this.engine.catalogue(),
        raw
          .collection('calls')
          .aggregate<{ _id: string; calls: number; ms: number }>([
            { $match: { ...mine, startedAt: { $gte: since } } },
            {
              $group: {
                _id: '$media',
                calls: { $sum: 1 },
                ms: { $sum: { $subtract: [{ $ifNull: ['$endedAt', '$$NOW'] }, '$startedAt'] } },
              },
            },
          ])
          .toArray(),
        raw
          .collection('attachments')
          .aggregate<{ bytes: number }>([
            { $match: { ...mine, status: 'ready', deletedAt: { $in: [null] } } },
            { $group: { _id: null, bytes: { $sum: { $ifNull: ['$storedBytes', '$sizeBytes'] } } } },
          ])
          .toArray(),
        raw
          .collection('email_deliveries')
          .aggregate<{ _id: string; n: number }>([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: '$status', n: { $sum: 1 } } },
          ])
          .toArray(),
        raw
          .collection('account_invitations')
          .countDocuments({ ...mine, status: 'pending', expiresAt: { $gt: new Date() } }),
        this.orgs.alerts(),
        this.audit.page({ limit: 10 }),
      ]);
    const organizations = Object.fromEntries([
      ['total', tenants.length],
      ...ORG_STATES.map((s) => [s, tenants.filter((t) => orgState(t) === s).length]),
    ]) as ControlOverview['organizations'];
    const users = {
      total: people.length,
      active: 0,
      invited: 0,
      suspended: 0,
      locked: 0,
      deactivated: 0,
      terminated: 0,
      archived: 0,
    } satisfies Record<AccountState, number> & { total: number };
    for (const p of people) users[p.state]++;

    const planName = new Map(plans.map((p) => [p._id, p.name]));
    const subOf = new Map(subs.map((s) => [s.tenantId, s]));
    // Terminated and archived clients take no places and pay for nothing.
    const running = tenants.filter(
      (t) => !(['terminated', 'archived'] as OrgState[]).includes(orgState(t)),
    );
    const rows = await this.platform.rows(running);
    const capacity: ControlOverview['capacity'] = {
      places: 0,
      used: 0,
      unlimited: 0,
      nearlyFull: [],
    };
    for (const o of rows) {
      if (o.userCapacity === null) {
        capacity.unlimited++;
        continue;
      }
      capacity.places += o.userCapacity;
      capacity.used += o.members;
      if (o.members >= o.userCapacity * NEARLY_FULL)
        capacity.nearlyFull.push({
          tenantId: o.tenantId,
          name: o.name,
          used: o.members,
          max: o.userCapacity,
        });
    }
    const tally = (keys: string[]) => {
      const n = new Map<string, number>();
      for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
      return [...n].sort((a, b) => b[1] - a[1]);
    };
    const statusOf = (t: TenantDoc) => {
      const s = subOf.get(t._id);
      return s?.suspended ? 'suspended' : (s?.status ?? 'none');
    };
    const count = (s: string) => mail.find((m) => m._id === s)?.n ?? 0;
    const call = (media: string) => {
      const c = calls.find((x) => x._id === media);
      return { calls: c?.calls ?? 0, minutes: Math.round((c?.ms ?? 0) / 60_000) };
    };
    const soon = Date.now() + 14 * DAY;
    const emergency = catalogue.flatMap((f) =>
      f.emergency
        ? [
            {
              key: f.key,
              label: f.label,
              at: f.emergency.at.toISOString(),
              byName: f.emergency.byName,
              reason: f.emergency.reason,
            },
          ]
        : [],
    );
    return {
      days,
      organizations,
      users,
      pendingInvitations: invited,
      capacity: {
        ...capacity,
        nearlyFull: capacity.nearlyFull
          .sort((a, b) => b.used / b.max - a.used / a.max)
          .slice(0, 10),
      },
      subscriptions: tally(running.map(statusOf)).map(([status, n]) => ({
        status,
        organizations: n,
      })),
      plans: tally(
        running.map((t) => {
          const s = subOf.get(t._id);
          return s?.planId && !['none', 'canceled'].includes(s.status)
            ? (planName.get(s.planId) ?? 'Unknown plan')
            : 'No plan';
        }),
      ).map(([name, n]) => ({ name, organizations: n })),
      endingSoon: running
        .flatMap((t) => {
          const s = subOf.get(t._id);
          const at = s && s.status !== 'canceled' ? s.currentPeriodEnd : null;
          return at && at.getTime() <= soon
            ? [{ tenantId: t._id, name: t.name, at: at.toISOString() }]
            : [];
        })
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(0, 20),
      features: {
        total: catalogue.length,
        live: catalogue.filter((f) => f.rollout === 'live' || f.rollout === 'beta').length,
        limited: catalogue.filter((f) => !f.emergency && ['off', 'locked'].includes(f.rollout))
          .length,
        emergency,
      },
      calls: { voice: call('audio'), video: call('video') },
      storageBytes: storage[0]?.bytes ?? 0,
      email: {
        sent: count('sent'),
        queued: count('queued') + count('pending'),
        failed: count('failed'),
      },
      alerts: alerts.slice(0, 20),
      recent: (await this.operators.can(ctx, 'audit.view')) ? recent.items : [],
    };
  }

  async exportOrgs(ctx: TenantContext, ip: string | null): Promise<string> {
    await this.operators.assert(ctx, 'orgs.view');
    const rows = await this.platform.rows((await this.clients()).slice(0, EXPORT_MAX));
    await this.audit.record({
      ctx,
      action: 'platform.org_exported',
      metadata: { rows: rows.length },
      ip,
    });
    return csv(
      [
        'organization',
        'address',
        'status',
        'users',
        'user_places',
        'plan',
        'subscription',
        'ends',
        'storage_bytes',
        'created',
        'last_active',
      ],
      rows.map((o) => [
        o.name,
        o.slug,
        o.state,
        o.members,
        o.userCapacity ?? 'no limit',
        o.plan?.name ?? '',
        o.subscription.suspended ? 'suspended' : o.subscription.status,
        o.subscription.currentPeriodEnd ?? '',
        o.storageBytes,
        o.createdAt,
        o.lastActiveAt ?? '',
      ]),
    );
  }

  async exportUsers(ctx: TenantContext, tenantId: string | null, ip: string | null) {
    await this.operators.assert(ctx, 'orgs.manage');
    const tenants = tenantId ? [await this.platform.tenant(tenantId)] : await this.clients();
    const name = new Map(tenants.map((t) => [t._id, t.name]));
    const people = (await this.people(tenants.map((t) => t._id))).slice(0, EXPORT_MAX);
    await this.audit.record({
      ctx,
      action: 'platform.member_exported',
      tenantId,
      metadata: { rows: people.length },
      ip,
    });
    return csv(
      [
        'organization',
        'name',
        'email',
        'role',
        'status',
        'job_title',
        'department',
        'added',
        'last_seen',
      ],
      people.map((p) => [
        name.get(p.u.tenantId),
        p.u.displayName,
        p.u.email,
        p.role,
        p.state,
        p.u.title,
        p.u.department,
        p.u.createdAt.toISOString(),
        p.lastSeenAt?.toISOString() ?? '',
      ]),
    );
  }
}
