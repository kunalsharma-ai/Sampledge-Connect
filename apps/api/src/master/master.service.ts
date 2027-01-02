import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Filter } from 'mongodb';
import {
  ACCOUNT_STATE_INFO,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  FEATURE_ACCESS_INFO,
  FEATURE_ROLLOUT_INFO,
  ORG_STATE_INFO,
  PLAN_EXPIRY_STAGE_LABEL,
  PLAN_LOCK_MODE_LABEL,
  PLATFORM_ROLE_INFO,
  TICKET_STATUS_LABELS,
  VOICE_PRIORITY_LABELS,
  VOICE_STATUS_LABELS,
  featureModuleLabel,
  formatMoney,
  isVoiceDone,
  orgState,
  type DirectoryPerson,
  type PlatformOrg,
  type SubscriptionStatus,
  type VoiceSummary,
} from '@sampledge/contracts';
import { activeHold } from '../auth/session.service.js';
import { AppError, notFound } from '../common/errors.js';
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
import { ConsoleControlController } from '../platform/console-control.controller.js';
import { PlatformDirectoryService } from '../platform/directory.service.js';
import { PlatformAdminsService } from '../platform/platform-admins.service.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { PlatformControlService } from '../platform/platform-control.service.js';
import { PlatformService } from '../platform/platform.service.js';
import { SiteService } from '../site/site.service.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import { VoiceDeskService } from '../voice/voice-desk.service.js';
import { actingAs } from './acting-as.js';
import { MasterOperators, type MasterContext } from './master-operators.js';
import { AUDIENCES, COPYING, INTERVALS, TONES, commandsFor } from './commands.js';
import type { Kind, Params, Scalar } from './fields.js';
import type { ListKey } from './manifest.js';

type Field = string | number | boolean | Date | null | undefined;
interface Query {
  q?: string;
  parent?: string;
  after?: string;
  limit: number;
}

/** These change while people simply use SampConnect, so they never make a prepared change outdated. */
const MOVING = ['lastActiveAt', 'lastLoginAt', 'lastSeenAt', 'people30Days', 'dismissed', 'users', 'daysLeft', 'updatedAt']; // prettier-ignore

const clean = (v: Field): Scalar =>
  v instanceof Date ? v.toISOString() : typeof v === 'string' ? v.slice(0, 4000) : (v ?? null);
const day = (v: string | null | undefined) => v?.slice(0, 10);

/**
 * One record for the Master Console. Fields that are no column of the list fill the forms. The
 * version changes whenever a field changes that somebody decides about.
 */
function row(list: ListKey, id: string, label: string, input: Record<string, Field>) {
  const fields: Params = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, clean(v)]));
  const decided = Object.entries(fields).filter(([k]) => !MOVING.includes(k));
  const version = createHash('sha256').update(JSON.stringify(decided)).digest('base64url');
  return {
    id,
    version: version.slice(0, 22),
    label: label.slice(0, 300),
    fields,
    commands: commandsFor(list, fields),
  };
}
export type Row = ReturnType<typeof row>;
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

const PAID = { manual: 'By invoice or bank transfer', stripe: 'Online', none: null };
const ORG_ROLE = { super_admin: 'Super Admin', admin: 'Admin', member: 'Member', guest: 'Guest' };
const deskOf = (ctx: MasterContext) => ({ scope: 'platform', ctx, manage: false }) as const;

const facts = (title: string, list: [label: string, value: Field, kind?: Kind][]) => ({
  kind: 'facts',
  title,
  facts: list
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([label, value, kind = 'text']) => ({ label, value: clean(value), kind })),
});
const table = <K extends string>(
  title: string,
  columns: Record<K, [label: string, kind?: Kind]>,
  rows: Record<K, Field>[],
) => ({
  kind: 'table',
  title,
  columns: Object.entries<[string, Kind?]>(columns).map(([key, [label, kind = 'text']]) => ({
    key,
    label,
    kind,
  })),
  rows: rows
    .slice(0, 200)
    .map((r) => Object.fromEntries(Object.entries<Field>(r).map(([k, v]) => [k, clean(v)]))),
});

const archiveRow = (o: PlatformOrg) =>
  row('archived-organisations', o.tenantId, o.name, {
    name: o.name,
    address: o.slug,
    archivedAt: o.archive?.at,
    archivedBy: o.archive?.byName,
    reason: o.archive?.reason,
    erasedOn: o.deletionScheduledFor,
  });
function personRow(p: DirectoryPerson, list: 'users' | 'organisation-people'): Row {
  const r = row(list, `${p.tenantId}:${p.userId}`, p.name, {
    name: p.name,
    email: p.email,
    organization: p.orgName,
    role: ORG_ROLE[p.orgRole],
    status: ACCOUNT_STATE_INFO[p.state].label,
    twoStep: p.twoStep,
    lastLoginAt: p.lastLoginAt,
    lastSeenAt: p.lastSeenAt,
    joinedAt: p.createdAt,
    title: p.title,
  });
  // Personal accounts belong to nobody's workspace; SampConnect's own Console looks after them.
  return p.space === 'personal' ? { ...r, commands: [] } : r;
}
const ticketRow = (v: VoiceSummary, client: string | null | undefined) =>
  row('tickets', v.id, `${v.ref} ${v.title}`, {
    ticket: v.ref,
    subject: v.title,
    client,
    raisedBy: v.requesterName,
    category: v.categoryLabel,
    priority: v.escalated && !isVoiceDone(v.status) ? 'Escalated' : VOICE_PRIORITY_LABELS[v.priority], // prettier-ignore
    status: VOICE_STATUS_LABELS[v.status],
    assignee: v.assigneeName,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    ownPriority: VOICE_PRIORITY_LABELS[v.priority],
    escalated: v.escalated,
  });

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
  private readonly expiryDesk: PlanExpiryService;
  private readonly notices: SystemNoticesService;
  private readonly control: PlatformControlService;

  constructor(
    private readonly db: TenantDb,
    private readonly operators: MasterOperators,
    private readonly platform: PlatformService,
    directory: PlatformDirectoryService,
    admins: PlatformAdminsService,
    entitlements: EntitlementsAdminService,
    features: FeatureControlService,
    private readonly desk: VoiceDeskService,
    private readonly audit: PlatformAudit,
    private readonly expiry: PlanExpiryService,
    private readonly site: SiteService,
    notices: SystemNoticesService,
    control: PlatformControlService,
    private readonly refs: ModuleRef,
  ) {
    const { use } = this.acting();
    this.orgs = use(platform);
    this.people = use(directory);
    this.admins = use(admins);
    this.plans = use(entitlements);
    this.features = use(features);
    this.expiryDesk = use(expiry);
    this.notices = use(notices);
    this.control = use(control);
  }

  private acting() {
    return actingAs({ operators: this.operators, consoleId: '', name: '' });
  }
  /** The routes behind Console → Sign-in & copy protection, which have no service of their own. */
  private get console(): ConsoleControlController {
    return this.acting().use(this.refs.get(ConsoleControlController, { strict: false }));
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
    const loaded = async (rows: Promise<Row[]>) => whole(await rows, q);
    const lists: Record<ListKey, () => Promise<Page>> = {
      organisations: () => this.orgPage(ctx, q),
      'archived-organisations': () => this.archivePage(ctx, q),
      'organisation-people': () => this.userPage(ctx, q, 'organisation-people'),
      users: () => this.userPage(ctx, q, 'users'),
      admins: () => loaded(this.adminRows(ctx)),
      plans: () => loaded(this.planRows(ctx)),
      'add-ons': () => loaded(this.addOnRows(ctx)),
      'plan-expiry': () => loaded(this.expiryRows(ctx)),
      features: () => loaded(this.featureRows(ctx)),
      tickets: () => this.ticketPage(ctx, q),
      enquiries: () => this.requestPage(q),
      audit: () => this.auditPage(q),
      activity: () => this.activityPage(ctx, q),
      announcements: () => loaded(this.noticeRows(ctx)),
      settings: () => loaded(this.settingRows(ctx)),
    };
    return lists[resource]();
  }

  /** One record as its list shows it now, for the record pages and before a change. */
  async one(resource: string, ctx: MasterContext, id: string): Promise<Row> {
    const pick = async (rows: Promise<Row[]>) => (await rows).find((r) => r.id === id);
    const one: Partial<Record<string, () => Promise<Row | undefined>>> = {
      organisations: () => this.oneOrg(id, false),
      'archived-organisations': () => this.oneOrg(id, true),
      users: () => this.onePerson(ctx, id),
      admins: () => pick(this.adminRows(ctx)),
      plans: () => pick(this.planRows(ctx)),
      'plan-expiry': () => pick(this.expiryRows(ctx)),
      features: () => pick(this.featureRows(ctx)),
      tickets: async () => {
        const v = await this.desk.get(deskOf(ctx), id);
        return ticketRow(v, v.organizationName);
      },
      announcements: () => pick(this.noticeRows(ctx)),
      settings: () => pick(this.settingRows(ctx)),
    };
    const found = await one[resource]?.();
    if (!found) throw notFound('Record');
    return found;
  }

  /** What an id chosen in a form stands for. */
  async nameOf(list: string, id: string): Promise<string | null> {
    const found =
      list === 'plans'
        ? await this.db.billingPlans.findOne({ _id: id }, { projection: { name: 1 } })
        : await this.db.tenants.findOne({ _id: id }, { projection: { name: 1 } });
    return found?.name ?? null;
  }

  async details(resource: string, ctx: MasterContext, id: string) {
    const item = await this.one(resource, ctx, id);
    const more: Partial<Record<string, () => Promise<unknown[]>>> = {
      organisations: () => this.orgSections(ctx, id),
      users: () => this.personSections(ctx, id),
      features: () => this.featureSections(ctx, id),
      tickets: () => this.ticketSections(ctx, id),
    };
    const sections = await more[resource]?.();
    if (!sections) throw notFound('Record');
    // A heading with nothing under it says nothing.
    const filled = sections.filter(
      (x) => !(x as { facts?: unknown[] }).facts || (x as { facts: unknown[] }).facts.length,
    );
    return { row: item, sections: filled };
  }

  // ─── organizations ────────────────────────────────────────────────────────

  private async orgRows(orgs: PlatformOrg[]): Promise<Row[]> {
    const docs = await this.db.tenants
      .find({ _id: { $in: orgs.map((o) => o.tenantId) } }, { projection: { client: 1 } })
      .toArray();
    const client = new Map(docs.map((d) => [d._id, d.client]));
    return orgs.map((o) => {
      const c = client.get(o.tenantId);
      return row('organisations', o.tenantId, o.name, {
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
        endDay: day(o.subscription.currentPeriodEnd),
        interval: INTERVALS[o.subscription.interval],
        seats: o.subscription.seats,
        legalName: c?.legalName,
        industry: c?.industry,
        country: c?.country,
        website: c?.website,
        postalAddress: c?.address,
        taxId: c?.taxId,
        notes: c?.notes,
      });
    });
  }

  private async orgPage(ctx: MasterContext, q: Query) {
    const r = await this.orgs.list(ctx, { q: search(q), page: pageNumber(q), limit: q.limit });
    return page(await this.orgRows(r.items), q, r.total);
  }

  private async archivePage(ctx: MasterContext, q: Query) {
    const r = await this.orgs.list(ctx, {
      q: search(q),
      page: pageNumber(q),
      limit: q.limit,
      status: 'archived',
    });
    return page(r.items.map(archiveRow), q, r.total);
  }

  private async oneOrg(id: string, archived: boolean) {
    const t = await this.orgs.tenant(id);
    if (!!t.archive !== archived) return undefined;
    const rows = await this.orgs.rows([t]);
    return archived ? archiveRow(rows[0]!) : (await this.orgRows(rows))[0];
  }

  private async orgSections(ctx: MasterContext, id: string) {
    const d = await this.orgs.detail(ctx, id);
    const c = d.client;
    const o = d.org;
    const ended = o.termination ?? o.lockdown ?? o.suspension;
    return [
      ...(ended
        ? [
            facts('Why nobody can sign in', [
              ['Since', ended.at, 'date'],
              ['By', ended.byName],
              ['Reason', ended.reason],
            ]),
          ]
        : []),
      facts('Company', [
        ['Legal name', c?.legalName],
        ['Industry', c?.industry],
        ['Country', c?.country],
        ['Website', c?.website],
        ['Address', c?.address],
        ['Tax number', c?.taxId],
        ['Notes', c?.notes],
        ['Created by', c?.createdByName],
      ]),
      facts('Contacts', [
        ['Contact person', c?.owner?.name],
        ['Email', c?.owner?.email],
        ['Phone', c?.owner?.phone],
        ['Billing contact', c?.billingContact?.name],
        ['Billing email', c?.billingContact?.email],
        ['Billing phone', c?.billingContact?.phone],
      ]),
      facts('Subscription', [
        ['Billed', INTERVALS[o.subscription.interval]],
        ['User places paid for', o.subscription.seats, 'number'],
        ['Trial ends', o.subscription.trialEndsAt, 'date'],
        ['Paid', PAID[o.subscription.provider ?? 'none']],
        ['Storage used (GB)', Math.round(o.storageBytes / 1024 ** 2 / 10.24) / 100, 'number'],
      ]),
      table(
        'Invoices',
        {
          number: ['Number'],
          status: ['Status', 'status'],
          total: ['Total'],
          at: ['Date', 'date'],
        },
        d.invoices.map((i) => ({
          number: i.number,
          status: capital(i.status),
          total: formatMoney(i.total, i.currency, 'en'),
          at: i.createdAt,
        })),
      ),
      table(
        'What the SampConnect team did',
        { at: ['When', 'date'], who: ['Who'], what: ['What'], reason: ['Reason'] },
        d.history.map((e) => ({
          at: e.at,
          who: e.actor?.name ?? 'SampConnect (automatic)',
          what: e.label,
          reason: e.reason,
        })),
      ),
    ];
  }

  // ─── people ───────────────────────────────────────────────────────────────

  private async userPage(ctx: MasterContext, q: Query, list: 'users' | 'organisation-people') {
    const inside = list === 'organisation-people';
    if (inside && !q.parent) throw new AppError('VALIDATION_FAILED', 'Which organization?');
    // Seen from an organization's page, its people need no more than the right to see it.
    const asked = inside ? { ...ctx, masterMay: [...ctx.masterMay, 'support.view' as const] } : ctx;
    const r = await this.people.people(asked, {
      q: search(q),
      page: pageNumber(q),
      limit: q.limit,
      ...(inside ? { tenantId: q.parent } : {}),
    });
    return page(
      r.items.map((p) => personRow(p, list)),
      q,
      r.total,
    );
  }

  private async onePerson(ctx: MasterContext, id: string) {
    const [tenantId, userId] = id.split(':');
    if (!tenantId || !userId) return undefined;
    const u = await this.db.for(tenantId).users.findOne({ _id: userId });
    if (!u) return undefined;
    const r = await this.people.people(ctx, { q: u.email, tenantId, limit: 100 });
    const p = r.items.find((x) => x.userId === userId);
    return p && personRow(p, 'users');
  }

  private async personSections(ctx: MasterContext, id: string) {
    const [tenantId, userId] = id.split(':') as [string, string];
    const d = await this.people.person(ctx, tenantId, userId, null);
    return [
      facts('Profile', [
        ['Job title', d.person.title],
        ['Department', d.profile.department],
        ['Phone', d.profile.phone],
        ['Country', d.profile.country],
        ['Time zone', d.profile.timeZone],
        ['Password changed', d.password.changedAt, 'date'],
        ['Has to choose a new password', d.password.mustChange, 'boolean'],
      ]),
      table(
        'Signed-in devices',
        { name: ['Device'], since: ['Since', 'date'], at: ['Last seen', 'date'] },
        d.sessions
          .filter((s) => s.active)
          .map((s) => ({ name: s.name, since: s.createdAt, at: s.lastSeenAt })),
      ),
      table(
        'Recent activity',
        { at: ['When', 'date'], what: ['What'], ip: ['IP address'] },
        d.activity.slice(0, 50).map((e) => ({ at: e.at, what: e.label, ip: e.ip })),
      ),
    ];
  }

  /** Console accounts that can't sign in now. */
  private async switchedOff(ids: string[]) {
    const consoleId = await this.operators.consoleId();
    const users = await this.db
      .for(consoleId)
      .users.find({ _id: { $in: ids } }, { projection: { status: 1, hold: 1 } })
      .toArray();
    return new Set(
      users.filter((u) => u.status !== 'active' || activeHold(u.hold)).map((u) => u._id),
    );
  }

  private async adminRows(ctx: MasterContext) {
    const list = await this.admins.list(ctx);
    const off = await this.switchedOff(list.map((a) => a.userId));
    return list.map((a) =>
      row('admins', a.adminId, a.name, {
        name: a.name,
        email: a.email,
        role: PLATFORM_ROLE_INFO[a.role].label,
        status: off.has(a.userId) ? 'Switched off' : 'Active',
        twoStep: a.twoStep,
        addedBy: a.addedByName,
        addedAt: a.addedAt,
      }),
    );
  }

  // ─── plans ────────────────────────────────────────────────────────────────

  private async planRows(ctx: MasterContext) {
    return (await this.plans.plans(ctx)).map((p) =>
      row('plans', p.planId, p.name, {
        name: p.name,
        status: !p.active ? 'Inactive' : p.public ? 'Public' : 'Not public',
        audience: p.audience === 'personal' ? 'Personal accounts' : 'Organizations',
        monthly: formatMoney(p.monthlyPerSeat, p.currency, 'en'),
        yearly: p.yearlyPerSeat === null ? null : formatMoney(p.yearlyPerSeat, p.currency, 'en'),
        trialDays: p.trialDays,
        seats: p.limits.seats,
        storageGb: p.limits.storageGb,
        subscribers: p.subscribers,
        description: p.description,
        currency: p.currency.toUpperCase(),
        monthlyPrice: p.monthlyPerSeat / 100,
        yearlyPrice: p.yearlyPerSeat === null ? null : p.yearlyPerSeat / 100,
        recordingHours: p.limits.recordingHours,
        features: p.features.join('\n'),
        public: p.public,
        active: p.active,
        sortOrder: p.sortOrder,
      }),
    );
  }

  private async addOnRows(ctx: MasterContext) {
    const every = { month: 'Monthly', year: 'Yearly', once: 'Once' };
    return (await this.plans.addOns(ctx)).map((a) =>
      row('add-ons', a.addOnId, a.name, {
        name: a.name,
        audience: a.audience === 'personal' ? 'Personal accounts' : 'Organizations',
        price: formatMoney(a.price, a.currency, 'en'),
        interval: every[a.interval],
        status: a.active ? 'Active' : 'Inactive',
      }),
    );
  }

  private async expiryRows(ctx: MasterContext) {
    return (await this.expiryDesk.consoleView(ctx)).orgs.map((o) =>
      row('plan-expiry', o.tenantId, o.name, {
        name: o.name,
        plan: o.planName,
        stage: PLAN_EXPIRY_STAGE_LABEL[o.state.stage],
        endsOn: o.state.endsAt,
        daysLeft: o.state.daysLeft,
        unlockedUntil: o.state.unlockedUntil,
        contact: o.ownerEmail,
      }),
    );
  }

  // ─── features ─────────────────────────────────────────────────────────────

  private async featureRows(ctx: MasterContext) {
    const { features } = await this.features.view(ctx);
    return features.map((f) =>
      row('features', f.key, f.label, {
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
        rollout: FEATURE_ROLLOUT_INFO[f.rollout].label,
        defaultAccess: FEATURE_ACCESS_INFO[f.defaultAccess].label,
        hidden: f.hidden,
        mandatory: f.mandatory,
      }),
    );
  }

  private async featureSections(ctx: MasterContext, key: string) {
    const d = await this.features.detail(ctx, key);
    const f = d.feature;
    return [
      facts('About', [
        ['Description', f.description],
        ['Needs', d.dependsOn.map((x) => x.label).join(', ')],
        ['Needed by', d.neededBy.map((x) => x.label).join(', ')],
        ['Emergency reason', f.emergency?.reason],
      ]),
      table(
        'Plans',
        { plan: ['Plan'], access: ['Access', 'status'] },
        f.plans.map((p) => ({ plan: p.name, access: FEATURE_ACCESS_INFO[p.access].label })),
      ),
      table(
        'Organizations',
        { name: ['Organization'], plan: ['Plan'], access: ['Access', 'status'], from: ['Decided by'] }, // prettier-ignore
        d.clients.map((c) => ({
          name: c.name,
          plan: c.planName,
          access: FEATURE_ACCESS_INFO[c.access].label,
          from: capital(c.from),
        })),
      ),
      table(
        'History',
        { at: ['When', 'date'], who: ['Who'], where: ['For'], what: ['What'], note: ['Note'] },
        d.history.map((e) => ({
          at: e.at,
          who: e.byName,
          where: e.scopeName ?? 'Everyone',
          what: e.changes.map((c) => `${c.field}: ${c.before} to ${c.after}`).join('; '),
          note: e.note,
        })),
      ),
    ];
  }

  // ─── announcements and settings ───────────────────────────────────────────

  private async noticeRows(ctx: MasterContext) {
    return (await this.notices.view(ctx)).announcements.map((a) =>
      row('announcements', a.id, a.title, {
        title: a.title,
        audience: ANNOUNCEMENT_AUDIENCE_LABELS[a.audience],
        tone: TONES[a.tone],
        startsAt: a.startsAt,
        endsAt: a.endsAt,
        createdBy: a.createdBy,
        dismissed: a.dismissed,
        text: a.text,
        link: a.link,
        startDay: day(a.startsAt),
        endDay: day(a.endsAt),
        dismissible: a.dismissible,
        // One for chosen workspaces or plans is changed where they are chosen: SampConnect's Console.
        simple: a.audience in AUDIENCES,
      }),
    );
  }

  private async settingRows(asked: MasterContext) {
    const ctx = { ...asked, tenantId: await this.operators.consoleId() };
    const [{ maintenance: m }, signup, expiry, password, copying, kept] = await Promise.all([
      this.notices.view(ctx),
      this.orgs.signupPolicy(ctx),
      this.expiry.rules(),
      this.console.passwordPolicy(ctx),
      this.console.copyProtection(ctx),
      this.control.retention(ctx),
    ]);
    const one = (key: string, name: string, value: string, more: Record<string, Field>) =>
      row('settings', key, name, { key, name, value, ...more });
    const needs = [
      `At least ${password.minLength} characters`,
      password.mixedCase && 'capital and small letters',
      password.number && 'a number',
      password.symbol && 'a symbol',
    ];
    return [
      one('maintenance', 'Maintenance', m.on ? 'On' : 'Off', {
        on: m.on,
        message: m.message,
        startsAt: m.startsAt,
        endsAt: m.endsAt,
        startDay: day(m.startsAt),
        endDay: day(m.endsAt),
        autoEnd: m.autoEnd,
      }),
      one('signup', 'Who creates workspaces', signup.workspaceSignup ? 'Companies and the SampConnect team' : 'Only the SampConnect team', { workspaceSignup: signup.workspaceSignup }), // prettier-ignore
      one(
        'plan-expiry',
        'When a plan ends',
        expiry.enabled
          ? `${expiry.graceDays} days of grace, then: ${PLAN_LOCK_MODE_LABEL[expiry.lockMode]}`
          : 'Nothing happens',
        {
          // prettier-ignore
          enabled: expiry.enabled,
          reminderDays: expiry.reminderDays.join(', '),
          graceDays: expiry.graceDays,
          lockMode: PLAN_LOCK_MODE_LABEL[expiry.lockMode],
          emails: expiry.emails,
        },
      ),
      one('password', 'Passwords', needs.filter(Boolean).join(', '), { ...password }),
      one('copying', 'Copying', copying.on ? COPYING.on : COPYING.off, {}),
      one('activity', 'Activity of organizations', kept.days ? `Kept for ${kept.days} days` : 'Kept forever', { days: kept.days }), // prettier-ignore
    ];
  }

  private async activityPage(ctx: MasterContext, q: Query): Promise<Page> {
    const r = await this.control.activity(ctx, { q: search(q), before: q.after, limit: q.limit });
    return {
      items: r.items.map((e) =>
        row('activity', e.id, e.label, {
          at: e.at,
          who: e.actor?.name,
          what: e.label,
          organization: e.org?.name,
          ip: e.ip,
        }),
      ),
      next: r.nextCursor,
    };
  }

  // ─── support ──────────────────────────────────────────────────────────────

  private async ticketSections(ctx: MasterContext, id: string) {
    const v = await this.desk.get(deskOf(ctx), id);
    const files = (n: unknown[]) =>
      n.length ? `${n.length} ${n.length === 1 ? 'file' : 'files'}, in SampConnect's Console` : undefined; // prettier-ignore
    return [
      facts('About', [
        ['From', v.requesterName],
        ['Email', v.requesterEmail],
        ['Organization', v.organizationName],
        ['Error shown', v.errorText],
        ['Joined with', v.mergedInto?.ref],
        ['Rating', v.rating?.stars, 'number'],
      ]),
      {
        kind: 'messages',
        title: 'Conversation',
        messages: [
          { who: v.requesterName, at: v.createdAt, text: v.body, note: files(v.files) },
          ...v.replies.map((r) => ({
            who: r.authorName,
            at: r.createdAt,
            text: r.text,
            note: files(r.files),
          })),
        ].slice(-300),
      },
      {
        kind: 'messages',
        title: 'Notes of the team',
        messages: v.notes.map((n) => ({ who: n.authorName, at: n.createdAt, text: n.text })),
      },
    ];
  }

  /** Your Voice's desk for the SampConnect team. Its pages are 30 long, so one here may need parts of several. */
  private async ticketPage(ctx: MasterContext, q: Query): Promise<Page> {
    const desk = deskOf(ctx);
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
      items: shown.map((v) => ticketRow(v, orgs.get(v.id))),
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
      row('enquiries', t._id, `${t.number} ${t.subject}`, {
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
        row('audit', e.id, e.label, {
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
