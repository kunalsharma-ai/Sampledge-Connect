import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  ACCOUNT_STATE_INFO,
  FEATURE_ROLLOUT_INFO,
  ORG_STATE_INFO,
  PLATFORM_ROLE_INFO,
  TICKET_STATUS_LABELS,
  VOICE_PRIORITY_LABELS,
  VOICE_STATUS_LABELS,
  featureModuleLabel,
  formatMoney,
  isVoiceDone,
  orgState,
  type SubscriptionStatus,
  type VoiceSummary,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type {
  BillingSubscriptionDoc,
  SupportDeskDoc,
  SupportTicketDoc,
  TenantDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsAdminService } from '../entitlements/entitlements-admin.service.js';
import { FeatureControlService } from '../entitlements/feature-control.service.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';
import { PlatformDirectoryService } from '../platform/directory.service.js';
import { PlatformAdminsService } from '../platform/platform-admins.service.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { PlatformService } from '../platform/platform.service.js';
import { SiteService } from '../site/site.service.js';
import { VoiceDeskService } from '../voice/voice-desk.service.js';
import { MasterOperators, withParts, type MasterContext } from './master-operators.js';
import type { ListKey } from './manifest.js';

type Field = string | number | boolean | Date | null | undefined;
interface Query {
  q?: string;
  after?: string;
  limit: number;
}

/** One record for the Master Console. The version changes whenever a field shown here changes. */
function row(id: string, label: string, input: Record<string, Field>) {
  const fields = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [
      k,
      v instanceof Date ? v.toISOString() : typeof v === 'string' ? v.slice(0, 4000) : (v ?? null),
    ]),
  );
  const version = createHash('sha256').update(JSON.stringify(fields)).digest('base64url');
  return { id, version: version.slice(0, 22), label: label.slice(0, 300), fields };
}
type Row = ReturnType<typeof row>;
interface Page {
  items: Row[];
  next: string | null;
  total?: number;
}

const SUBSCRIPTION: Record<SubscriptionStatus, string> = {
  none: 'None',
  trialing: 'Trial',
  active: 'Active',
  past_due: 'Past due',
  canceled: 'Ended',
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The Console's own searches take at most this much. */
const search = (q: Query) => q.q?.slice(0, 100) || undefined;

function offset(q: Query): number {
  if (q.after && !/^\d{1,6}$/.test(q.after))
    throw new AppError('VALIDATION_FAILED', 'Unknown page');
  return Number(q.after ?? 0);
}
/** The Console's lists go by page number, so a page here starts where one of theirs does. */
function pageNumber(q: Query): number {
  const from = offset(q);
  if (from % q.limit) throw new AppError('VALIDATION_FAILED', 'Unknown page');
  return from / q.limit + 1;
}
const page = (items: Row[], q: Query, total: number): Page => {
  const end = offset(q) + q.limit;
  return { items, next: end < total ? String(end) : null, total };
};
/** For lists the Console loads whole: search and paging happen here. */
function whole(rows: Row[], q: Query): Page {
  const needle = q.q?.toLowerCase();
  const found = needle
    ? rows.filter((r) => Object.values(r.fields).join('\n').toLowerCase().includes(needle))
    : rows;
  return page(found.slice(offset(q), offset(q) + q.limit), q, found.length);
}

/**
 * Reads for the Master Samp Console (docs/master-console.md). Lists come from the services behind
 * the same Console screens, asked with only the permissions the request's scope has. Nothing here
 * writes.
 */
@Injectable()
export class MasterService {
  private readonly orgs: PlatformService;
  private readonly people: PlatformDirectoryService;
  private readonly admins: PlatformAdminsService;
  private readonly plans: EntitlementsAdminService;
  private readonly features: FeatureControlService;

  constructor(
    private readonly db: TenantDb,
    operators: MasterOperators,
    private readonly platform: PlatformService,
    directory: PlatformDirectoryService,
    admins: PlatformAdminsService,
    entitlements: EntitlementsAdminService,
    control: FeatureControlService,
    private readonly desk: VoiceDeskService,
    private readonly audit: PlatformAudit,
    private readonly expiry: PlanExpiryService,
    private readonly site: SiteService,
  ) {
    this.orgs = withParts(platform, { admins: operators });
    this.people = withParts(directory, { admins: operators });
    this.admins = withParts(admins, { admins: operators });
    this.plans = withParts(entitlements, { operators });
    this.features = withParts(control, { operators, admin: this.plans });
  }

  async health() {
    const h = await this.platform.health();
    const pending = h.migrations.pending.length;
    const checks = [
      { name: 'Database', ok: h.mongo.ok },
      { name: 'Live messages (Redis)', ok: h.redis.ok },
      {
        name: 'Database updates',
        ok: !pending,
        ...(pending ? { detail: `${pending} not applied` } : {}),
      },
    ];
    return { status: checks.every((c) => c.ok) ? 'ok' : 'degraded', checks };
  }

  /**
   * Asked every minute, so it counts by the Console's rules without building its whole dashboard.
   * Archived organizations are left out, as in Console → Organizations. SampConnect doesn't approve
   * new clients, so that count is not sent.
   */
  async stats() {
    const raw = this.db.raw;
    const everyone = await this.db.tenants
      .find(
        { kind: { $nin: ['network', 'console'] } },
        { projection: { status: 1, archive: 1, termination: 1, lockdown: 1, partnerPlan: 1 } },
      )
      .toArray();
    const clients = everyone.filter((t) => !t.archive);
    const ids = everyone.map((t) => t._id);
    const queries = this.db.supportQueriesAllTenants;
    const [subs, members, users, open, done, requests] = await Promise.all([
      raw
        .collection<BillingSubscriptionDoc>('billing_subscriptions')
        .find({ tenantId: { $in: ids } })
        .toArray(),
      // Accounts without a membership are bots of partner apps; guests are not users.
      raw
        .collection<{ userId: string; role: string }>('memberships')
        .find({ tenantId: { $in: ids }, role: { $ne: 'guest' } }, { projection: { userId: 1 } })
        .toArray(),
      raw
        .collection<{ _id: string }>('users')
        .find({ tenantId: { $in: ids }, deletedAt: null } as never, { projection: { _id: 1 } })
        .toArray(),
      queries.countDocuments({
        route: 'platform',
        status: { $in: ['open', 'in_progress', 'needs_info', 'answered'] },
      }),
      queries.countDocuments({ route: 'platform', status: { $in: ['resolved', 'closed'] } }),
      this.requests(),
    ]);
    const states = clients.map((t) => orgState(t));
    const inState = (...s: string[]) => states.filter((x) => s.includes(x)).length;
    const sub = new Map(subs.map((s) => [s.tenantId, s]));
    const running = clients.filter((t) => orgState(t) !== 'terminated');
    const paying = (...s: SubscriptionStatus[]) =>
      running.filter((t) => {
        const mine = sub.get(t._id);
        return !!mine && !mine.suspended && s.includes(mine.status);
      }).length;
    const stages = await this.stages(running, sub);
    const person = new Set(members.map((m) => m.userId));
    return {
      clientsTotal: clients.length,
      clientsActive: inState('active'),
      clientsInactive: inState('terminated'),
      clientsSuspended: inState('suspended', 'locked'),
      clientsTrial: paying('trialing'),
      usersTotal: users.filter((u) => person.has(u._id)).length,
      subscriptionsActive: paying('active', 'past_due'),
      subscriptionsExpiringSoon: stages.filter((s) => s === 'reminder').length,
      subscriptionsExpired: stages.filter((s) => s === 'grace' || s === 'locked').length,
      ticketsOpen: open,
      ticketsResolved: done,
      ...(requests
        ? {
            enquiriesNew: await this.db.raw
              .collection<SupportTicketDoc>('support_tickets')
              .countDocuments({ ...requests, status: 'new' }),
          }
        : {}),
    };
  }

  /** Console → Plan expiry: where each organization with an end date is. */
  private async stages(
    orgs: Pick<TenantDoc, '_id' | 'partnerPlan'>[],
    sub: Map<string, BillingSubscriptionDoc>,
  ) {
    const dated = orgs.filter((t) => {
      const s = sub.get(t._id);
      return t.partnerPlan?.endsAt || (s?.provider === 'manual' && s.currentPeriodEnd);
    });
    const states = await Promise.all(dated.map((t) => this.expiry.stateOf(t._id)));
    return states.map((s) => s?.stage);
  }

  list(resource: ListKey, ctx: MasterContext, q: Query): Promise<Page> {
    const lists: Record<ListKey, () => Promise<Page>> = {
      organisations: () => this.orgPage(ctx, q),
      users: () => this.userPage(ctx, q),
      admins: () => this.adminPage(ctx, q),
      plans: () => this.planPage(ctx, q),
      features: () => this.featurePage(ctx, q),
      tickets: () => this.ticketPage(ctx, q),
      enquiries: () => this.requestPage(q),
      audit: () => this.auditPage(q),
    };
    return lists[resource]();
  }

  private async orgPage(ctx: MasterContext, q: Query) {
    const r = await this.orgs.list(ctx, { q: search(q), page: pageNumber(q), limit: q.limit });
    const items = r.items.map((o) =>
      row(o.tenantId, o.name, {
        name: o.name,
        address: o.slug,
        plan: o.plan?.name,
        status: ORG_STATE_INFO[o.state].label,
        subscription: o.subscription.suspended ? 'Suspended' : SUBSCRIPTION[o.subscription.status],
        users: o.members,
        userPlaces: o.userCapacity,
        endsOn: o.subscription.currentPeriodEnd,
        lastActiveAt: o.lastActiveAt,
        createdAt: o.createdAt,
      }),
    );
    return page(items, q, r.total);
  }

  private async userPage(ctx: MasterContext, q: Query) {
    const r = await this.people.people(ctx, {
      q: search(q),
      page: pageNumber(q),
      limit: q.limit,
    });
    const role = { super_admin: 'Super Admin', admin: 'Admin', member: 'Member', guest: 'Guest' };
    const items = r.items.map((p) =>
      row(`${p.tenantId}:${p.userId}`, p.name, {
        name: p.name,
        email: p.email,
        organization: p.orgName,
        role: role[p.orgRole],
        status: ACCOUNT_STATE_INFO[p.state].label,
        twoStep: p.twoStep,
        lastLoginAt: p.lastLoginAt,
        joinedAt: p.createdAt,
      }),
    );
    return page(items, q, r.total);
  }

  private async adminPage(ctx: MasterContext, q: Query) {
    const rows = await this.admins.list(ctx);
    return whole(
      rows.map((a) =>
        row(a.adminId, a.name, {
          name: a.name,
          email: a.email,
          role: PLATFORM_ROLE_INFO[a.role].label,
          twoStep: a.twoStep,
          addedBy: a.addedByName,
          addedAt: a.addedAt,
        }),
      ),
      q,
    );
  }

  private async planPage(ctx: MasterContext, q: Query) {
    const rows = await this.plans.plans(ctx);
    return whole(
      rows.map((p) =>
        row(p.planId, p.name, {
          name: p.name,
          status: !p.active ? 'Inactive' : p.public ? 'Public' : 'Not public',
          audience: p.audience === 'personal' ? 'Personal accounts' : 'Organizations',
          monthly: formatMoney(p.monthlyPerSeat, p.currency, 'en'),
          yearly: p.yearlyPerSeat === null ? null : formatMoney(p.yearlyPerSeat, p.currency, 'en'),
          trialDays: p.trialDays,
          seats: p.limits.seats,
          storageGb: p.limits.storageGb,
          subscribers: p.subscribers,
        }),
      ),
      q,
    );
  }

  private async featurePage(ctx: MasterContext, q: Query) {
    const { features } = await this.features.view(ctx);
    return whole(
      features.map((f) =>
        row(f.key, f.label, {
          name: f.label,
          module: featureModuleLabel(f.module),
          status: f.archived
            ? 'Archived'
            : f.emergency
              ? 'Emergency off'
              : FEATURE_ROLLOUT_INFO[f.rollout].label,
          on: f.clients.on + f.clients.limited,
          limited: f.clients.limited,
          people30Days: f.people30Days,
        }),
      ),
      q,
    );
  }

  /** Your Voice's desk for the SampConnect team. Its pages are 30 long, so one here may need parts of several. */
  private async ticketPage(ctx: MasterContext, q: Query): Promise<Page> {
    const desk = { scope: 'platform', ctx, manage: false } as const;
    const found: VoiceSummary[] = [];
    let cursor = q.after;
    do {
      const r = await this.desk.list(desk, { status: 'all', q: search(q), cursor });
      found.push(...r.items);
      cursor = r.next ?? undefined;
    } while (cursor && found.length <= q.limit);
    const shown = found.slice(0, q.limit);
    const last = shown.at(-1);
    const orgs = await this.orgNames(shown.map((v) => v.id));
    return {
      items: shown.map((v) =>
        row(v.id, `${v.ref} ${v.title}`, {
          ticket: v.ref,
          subject: v.title,
          client: orgs.get(v.id),
          raisedBy: v.requesterName,
          category: v.categoryLabel,
          priority: v.escalated && !isVoiceDone(v.status) ? 'Escalated' : VOICE_PRIORITY_LABELS[v.priority], // prettier-ignore
          status: VOICE_STATUS_LABELS[v.status],
          assignee: v.assigneeName,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
        }),
      ),
      next:
        last && (cursor || found.length > q.limit)
          ? `${Date.parse(last.updatedAt)}_${last.id}`
          : null,
    };
  }

  /** The organization each of these support requests came from. */
  private async orgNames(queryIds: string[]): Promise<Map<string, string>> {
    const rows = await this.db.supportQueriesAllTenants
      .find({ _id: { $in: queryIds } }, { projection: { tenantId: 1 } })
      .toArray();
    const orgs = await this.db.tenants
      .find({ _id: { $in: rows.map((r) => r.tenantId) } }, { projection: { name: 1 } })
      .toArray();
    const name = new Map(orgs.map((o) => [o._id, o.name]));
    return new Map(rows.map((r) => [r._id, name.get(r.tenantId) ?? 'Deleted organization']));
  }

  /**
   * What visitors sent with the request form of the public website: it goes to the support page
   * chosen in Console → Website. Null while none is chosen. Tickets the team made itself or from a
   * conversation are not website requests and stay out.
   */
  private async requests(): Promise<Filter<SupportTicketDoc> | null> {
    const slug = (await this.site.live()).settings.support.desk;
    if (!slug) return null;
    const desk = await this.db.raw.collection<SupportDeskDoc>('support_desks').findOne({ slug });
    return desk && { tenantId: desk.tenantId, source: 'page' };
  }

  private async requestPage(q: Query): Promise<Page> {
    const mine = await this.requests();
    if (!mine) return page([], q, 0);
    const filter: Filter<SupportTicketDoc> = { ...mine };
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      filter.$or = ['subject', 'customer.name', 'customer.email', 'customer.phone'].map((k) => ({
        [k]: re,
      }));
    }
    const tickets = this.db.raw.collection<SupportTicketDoc>('support_tickets');
    const [rows, total] = await Promise.all([
      tickets
        .find(filter, { sort: { createdAt: -1, _id: -1 }, skip: offset(q), limit: q.limit })
        .toArray(),
      tickets.countDocuments(filter),
    ]);
    const items = rows.map((t) =>
      row(t._id, `${t.number} ${t.subject}`, {
        number: t.number,
        name: t.customer.name,
        email: t.customer.email,
        phone: t.customer.phone,
        subject: t.subject,
        status: TICKET_STATUS_LABELS[t.status],
        createdAt: t.createdAt,
      }),
    );
    return page(items, q, total);
  }

  /** What Console Admins did. What people do inside an organization stays there. */
  private async auditPage(q: Query): Promise<Page> {
    const r = await this.audit.page({ q: search(q), before: q.after, limit: q.limit });
    return {
      items: r.items.map((e) =>
        row(e.id, e.label, {
          at: e.at,
          who: e.actor?.name ?? 'SampConnect (automatic)',
          what: e.label,
          organization: e.org?.name,
          target: e.target?.label,
          area: capital(e.area),
          ip: e.ip,
        }),
      ),
      next: r.nextCursor,
    };
  }
}
