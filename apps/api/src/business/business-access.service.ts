import { Injectable } from '@nestjs/common';
import {
  BUILT_BUSINESS_MODULES,
  BUSINESS_HUB_FEATURE,
  BusinessRoleInputSchema,
  MAX_BUSINESS_ROLES,
  READY_BUSINESS_ROLES,
  BUSINESS_MODULES,
  BusinessModuleKeySchema,
  ConsoleBusinessSchema,
  SetBusinessPersonSchema,
  tenantCan,
  type BusinessAccessView,
  type BusinessBlockDetails,
  type BusinessLevels,
  type BusinessMe,
  type BusinessModuleKey,
  type BusinessPerson,
  type ConsoleBusinessView,
  type TenantRole,
} from '@sampledge/contracts';
import type { BusinessAccessDoc } from '../database/documents.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';

/** SampConnect messages a day until the Console sets another number (docs/broadcasts.md). */
export const DEFAULT_DAILY_MESSAGES = 10_000;

/** Chatbots and website chat until the Console sets other numbers (docs/chatbot.md). */
export const DEFAULT_SUPPORT_LIMITS = {
  maxChatbots: 10,
  maxWebsites: 5,
  webChatsPerDay: 2000,
  /** Workflows switched on at the same time (docs/automation.md). */
  maxWorkflows: 50,
  /** Products and services in the catalogue (docs/shop.md). */
  maxProducts: 500,
  /** Services that can be booked (docs/bookings.md). */
  maxServices: 100,
  /** Members of the points programme (docs/loyalty.md). */
  maxMembers: 10_000,
  /** docs/business-integrations.md */
  maxApiKeys: 5,
  maxHooks: 5,
  maxForms: 10,
  /** Help articles and announcements (docs/support-tickets.md). */
  maxArticles: 300,
  /** Saved reports (docs/business-reports.md). */
  maxReports: 50,
};
export type SupportLimits = Record<keyof typeof DEFAULT_SUPPORT_LIMITS, number | null> & {
  webhooks: boolean;
  onlinePayments: boolean;
};

/**
 * A manager of the section this request is for (docs/business-roles.md): the owner, whoever may
 * give Business, or a role that manages it.
 */
export const isBusinessManager = (ctx: TenantContext) =>
  ctx.role === 'owner' || ctx.business === 'manage' || tenantCan(ctx, 'business.manage');

const everything = (modules: readonly BusinessModuleKey[]): BusinessLevels =>
  Object.fromEntries(modules.map((m) => [m, 'manage']));
const levelsOf = (
  row: Pick<BusinessAccessDoc, 'modules' | 'levels'> | null | undefined,
  allowed: readonly BusinessModuleKey[],
): BusinessLevels =>
  Object.fromEntries(
    allowed.filter((m) => row?.modules.includes(m)).map((m) => [m, row?.levels?.[m] ?? 'work']),
  );

const MODULE_FEATURES = new Map(BUSINESS_MODULES.map((m) => [m.key, m.feature]));

/** What SampConnect allows a workspace: on/off and the built modules its rules turn on. */
interface WorkspaceBusiness {
  enabled: boolean;
  allowed: BusinessModuleKey[];
}

const notOn = (ws: WorkspaceBusiness) =>
  BUILT_BUSINESS_MODULES.filter((m) => !ws.allowed.includes(m));

/**
 * Who may use SampConnect Business (docs/business.md). One check for every Business route:
 * the workspace's rules (plan or console override) turn Business and each module on, the
 * console's seat limit caps how many people, and the owner picks the people and their modules.
 */
@Injectable()
export class BusinessAccessService {
  constructor(
    private readonly db: TenantDb,
    private readonly engine: EntitlementsService,
    private readonly limits: WorkspaceLimitsService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
  ) {}

  /** Workspace-level: read as the owner would see it (owner restrictions never apply). */
  private async workspace(tenantId: string): Promise<WorkspaceBusiness> {
    const owner = await this.db
      .for(tenantId)
      .memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const { rules } = await this.engine.rules({
      tenantId,
      userId: owner?.userId ?? '-',
      role: 'owner',
    });
    const on = (key: string) => rules[key]?.access === 'on';
    const enabled = on(BUSINESS_HUB_FEATURE);
    return {
      enabled,
      allowed: enabled ? BUILT_BUSINESS_MODULES.filter((k) => on(MODULE_FEATURES.get(k)!)) : [],
    };
  }

  /** Is the module on for this workspace? For what runs without a signed-in person. */
  async allows(tenantId: string, module: BusinessModuleKey): Promise<boolean> {
    return (await this.workspace(tenantId)).allowed.includes(module);
  }

  /** The modules on for this workspace, whoever has them. */
  async allowed(tenantId: string): Promise<BusinessModuleKey[]> {
    return (await this.workspace(tenantId)).allowed;
  }

  async supportLimits(tenantId: string): Promise<SupportLimits> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { businessSupport: 1 } },
    );
    return {
      ...DEFAULT_SUPPORT_LIMITS,
      webhooks: true,
      onlinePayments: true,
      ...t?.businessSupport,
    };
  }

  private canManage(ctx: Pick<TenantContext, 'role' | 'grants' | 'delegated'>) {
    return ctx.role === 'owner' || tenantCan(ctx, 'business.manage');
  }

  async me(ctx: TenantContext): Promise<BusinessMe> {
    const ws = await this.workspace(ctx.tenantId);
    if (!ws.enabled)
      return { enabled: false, seat: false, modules: [], levels: {}, canManage: false };
    const manage = this.canManage(ctx);
    if (ctx.role === 'owner')
      return {
        enabled: true,
        seat: true,
        modules: ws.allowed,
        levels: everything(ws.allowed),
        canManage: true,
        more: { notGiven: [], notOn: notOn(ws) },
      };
    const row = await this.db.for(ctx.tenantId).business_access.findOne({ userId: ctx.userId });
    const modules = row ? ws.allowed.filter((m) => row.modules.includes(m)) : [];
    const levels = manage ? everything(modules) : levelsOf(row, ws.allowed);
    return {
      enabled: true,
      seat: !!row,
      modules,
      levels,
      canManage: manage,
      ...(row && {
        more: {
          notGiven: ws.allowed.filter((m) => !modules.includes(m)),
          notOn: manage ? notOn(ws) : [],
        },
      }),
    };
  }

  /** Refuses with 403 (reason `business`) unless this person may open the module. */
  async assert(ctx: TenantContext, module: BusinessModuleKey | null): Promise<BusinessMe> {
    const me = await this.me(ctx);
    const block = (why: BusinessBlockDetails['why'], message: string) =>
      new AppError('FORBIDDEN', message, {
        reason: 'business',
        module,
        why,
      } satisfies BusinessBlockDetails);
    if (!me.enabled)
      throw block('off', 'Business isn’t turned on for this workspace. Ask SampConnect.');
    if (!me.seat)
      throw block('no_seat', 'You don’t have Business. Ask your workspace owner to add you.');
    if (module && !me.modules.includes(module)) {
      const ws = await this.workspace(ctx.tenantId);
      const label = BUSINESS_MODULES.find((m) => m.key === module)?.label ?? 'This module';
      throw ws.allowed.includes(module)
        ? block('not_given', `${label} wasn’t given to you. Ask your workspace owner.`)
        : block('module_off', `${label} isn’t included for this workspace.`);
    }
    return me;
  }

  /** People with a seat who can open a module (for live updates and assignment pickers). */
  async holders(tenantId: string, module: BusinessModuleKey): Promise<string[]> {
    const ws = await this.workspace(tenantId);
    if (!ws.enabled || !ws.allowed.includes(module)) return [];
    const t = this.db.for(tenantId);
    const [owner, rows] = await Promise.all([
      t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } }),
      t.business_access.find({ modules: module }, { projection: { userId: 1 } }).toArray(),
    ]);
    return [...new Set([...(owner ? [owner.userId] : []), ...rows.map((r) => r.userId)])];
  }

  /** Of them, who manages it: they approve and hear of what waits for a manager. */
  async managers(tenantId: string, module: BusinessModuleKey): Promise<string[]> {
    const t = this.db.for(tenantId);
    const [ids, owner, rows] = await Promise.all([
      this.holders(tenantId, module),
      t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } }),
      t.business_access.find({ modules: module }).toArray(),
    ]);
    const manage = new Set([
      ...(owner ? [owner.userId] : []),
      ...rows.filter((r) => r.levels?.[module] === 'manage').map((r) => r.userId),
    ]);
    return ids.filter((id) => manage.has(id));
  }

  // ─── owner: who gets Business ─────────────────────────────────────────────

  private async assertManager(ctx: TenantContext) {
    if (!this.canManage(ctx))
      throw new AppError('FORBIDDEN', 'Only the workspace owner can choose who gets Business.');
  }

  /** Seats in use: the owner plus every active person with a row. */
  private async seatsUsed(tenantId: string): Promise<number> {
    const t = this.db.for(tenantId);
    const rows = await t.business_access.find({}, { projection: { userId: 1 } }).toArray();
    if (!rows.length) return 1;
    const active = await t.users.countDocuments({
      _id: { $in: rows.map((r) => r.userId) },
      status: 'active',
    });
    return 1 + active;
  }

  /** Active people given sections one by one who lack some that are on. */
  private async peopleMissing(tenantId: string, allowed: BusinessModuleKey[]): Promise<number> {
    const t = this.db.for(tenantId);
    const [owner, rows] = await Promise.all([
      t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } }),
      t.business_access.find({}).toArray(),
    ]);
    const ids = rows
      .filter(
        (r) =>
          r.userId !== owner?.userId && !r.roleId && allowed.some((m) => !r.modules.includes(m)),
      )
      .map((r) => r.userId);
    return ids.length ? t.users.countDocuments({ _id: { $in: ids }, status: 'active' }) : 0;
  }

  async view(ctx: TenantContext): Promise<BusinessAccessView> {
    await this.assertManager(ctx);
    const t = this.db.for(ctx.tenantId);
    const [ws, limits, members, rows] = await Promise.all([
      this.workspace(ctx.tenantId),
      this.limits.get(ctx.tenantId),
      t.memberships
        .find({ role: { $ne: 'guest' } }, { projection: { userId: 1, role: 1 } })
        .toArray(),
      t.business_access.find({}).toArray(),
    ]);
    const own = await t.business_roles.find({}, { sort: { name: 1 } }).toArray();
    const users = await t.users
      .find(
        { _id: { $in: members.map((m) => m.userId) }, status: 'active' },
        {
          projection: {
            displayName: 1,
            email: 1,
            title: 1,
            avatarKey: 1,
            linkedAvatarUrl: 1,
            tenantId: 1,
          },
        },
      )
      .toArray();
    const roleOf = new Map(members.map((m) => [m.userId, m.role as TenantRole]));
    const rowOf = new Map(rows.map((r) => [r.userId, r]));
    const people: BusinessPerson[] = users
      .map((u) => {
        const role = roleOf.get(u._id) ?? 'member';
        const owner = role === 'owner';
        const row = rowOf.get(u._id);
        return {
          userId: u._id,
          displayName: u.displayName,
          email: u.email,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
          title: u.title,
          role,
          owner,
          seat: owner || !!row,
          modules: owner ? ws.allowed : ws.allowed.filter((m) => row?.modules.includes(m)),
          levels: owner ? everything(ws.allowed) : levelsOf(row, ws.allowed),
          roleId: row?.roleId ?? null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.owner) - Number(a.owner) ||
          Number(b.seat) - Number(a.seat) ||
          a.displayName.localeCompare(b.displayName),
      );
    return {
      enabled: ws.enabled,
      allowed: ws.allowed,
      maxSeats: limits.maxBusinessSeats,
      seatsUsed: people.filter((p) => p.seat).length,
      people,
      roles: [
        ...READY_BUSINESS_ROLES.map((r) => ({ ...r, ready: true })),
        ...own.map((r) => ({
          id: r._id,
          name: r.name,
          hint: r.hint,
          levels: r.levels,
          ready: false,
        })),
      ].map((r) => ({ ...r, people: people.filter((p) => p.roleId === r.id).length })),
    };
  }

  async setPerson(ctx: TenantContext, userId: string, body: unknown): Promise<BusinessAccessView> {
    await this.assertManager(ctx);
    const input = parse(SetBusinessPersonSchema, body);
    const t = this.db.for(ctx.tenantId);
    const ws = await this.workspace(ctx.tenantId);
    if (!ws.enabled)
      throw new AppError(
        'FORBIDDEN',
        'Business isn’t turned on for this workspace. Ask SampConnect.',
      );
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }, { projection: { role: 1 } }),
      t.users.findOne({ _id: userId }, { projection: { status: 1, displayName: 1 } }),
    ]);
    if (!m || !u) throw notFound('Member');
    if (m.role === 'owner')
      throw new AppError('VALIDATION_FAILED', 'The workspace owner always has Business.');
    if (m.role === 'guest')
      throw new AppError('VALIDATION_FAILED', 'Guests can’t be given Business.');
    const role = input.roleId ? await this.roleOf(ctx.tenantId, input.roleId) : null;
    const notAllowed = input.modules.filter((k) => !ws.allowed.includes(k));
    if (notAllowed.length)
      throw new AppError(
        'VALIDATION_FAILED',
        'Some of those modules aren’t included for this workspace.',
        { modules: notAllowed },
      );
    const existing = await t.business_access.findOne({ userId });
    if (!input.seat) {
      if (existing) await t.business_access.deleteMany({ userId });
    } else {
      if (!existing) {
        if (u.status !== 'active')
          throw new AppError('VALIDATION_FAILED', 'This person’s account is switched off.');
        const limits = await this.limits.get(ctx.tenantId);
        if (limits.maxBusinessSeats !== null) {
          const used = await this.seatsUsed(ctx.tenantId);
          if (used >= limits.maxBusinessSeats)
            throw new AppError(
              'CONFLICT',
              `Your workspace can give Business to ${limits.maxBusinessSeats} ${
                limits.maxBusinessSeats === 1 ? 'person' : 'people'
              } (you included), and all seats are in use. Ask SampConnect for more.`,
              { reason: 'limit', limit: 'maxBusinessSeats', max: limits.maxBusinessSeats },
            );
        }
      }
      const now = new Date();
      await t.business_access.updateOne(
        { userId },
        {
          $set: {
            // A role keeps its sections, also those SampConnect turns on later.
            modules: role ? Object.keys(role.levels) : input.modules,
            levels: role
              ? role.levels
              : Object.fromEntries(
                  Object.entries(input.levels).filter(([k]) =>
                    input.modules.includes(k as BusinessModuleKey),
                  ),
                ),
            roleId: input.roleId,
            updatedAt: now,
          },
          $setOnInsert: { grantedBy: ctx.userId, grantedAt: now },
        },
        { upsert: true },
      );
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: input.seat ? 'business.access_granted' : 'business.access_removed',
      target: { type: 'user', id: userId },
      metadata: {
        modules: role ? Object.keys(role.levels) : input.modules,
        ...(role ? { role: role.name } : { levels: input.levels }),
        name: u.displayName,
      },
    });
    this.realtime.toUser(ctx.tenantId, userId, 'business:changed', { area: 'access' });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'business:changed', { area: 'access' });
    return this.view(ctx);
  }

  // ─── roles ──────────────────────────────────────────────────────────────

  private async roleOf(tenantId: string, id: string) {
    const ready = READY_BUSINESS_ROLES.find((r) => r.id === id);
    if (ready) return ready;
    const own = await this.db.for(tenantId).business_roles.findOne({ _id: id });
    if (!own) throw notFound('Role');
    return { ...own, id: own._id };
  }

  /** Whoever has the role gets what it says from now on. */
  async saveRole(ctx: TenantContext, id: string | null, body: unknown) {
    await this.assertManager(ctx);
    const input = parse(BusinessRoleInputSchema, body);
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const same = [
      ...READY_BUSINESS_ROLES.map((r) => ({ id: r.id, name: r.name })),
      ...(await t.business_roles.find({}).toArray()).map((r) => ({ id: r._id, name: r.name })),
    ].some((r) => r.id !== id && r.name.toLowerCase() === input.name.toLowerCase());
    if (same) throw new AppError('CONFLICT', 'There is a role with this name already.');
    let people: string[] = [];
    if (id) {
      const r = await t.business_roles.updateOne(
        { _id: id },
        { $set: { ...input, updatedAt: now } },
      );
      if (!r.matchedCount) throw notFound('Role');
      people = (await t.business_access.find({ roleId: id }).toArray()).map((x) => x.userId);
      await t.business_access.updateMany(
        { roleId: id },
        { $set: { modules: Object.keys(input.levels), levels: input.levels, updatedAt: now } },
      );
    } else {
      if ((await t.business_roles.countDocuments({})) >= MAX_BUSINESS_ROLES)
        throw new AppError('CONFLICT', `You can have ${MAX_BUSINESS_ROLES} roles of your own.`);
      id = (await t.business_roles.insertOne({ ...input, createdBy: ctx.userId, createdAt: now, updatedAt: now }))._id; // prettier-ignore
    }
    await this.roleChanged(ctx, 'business.role_saved', id, { name: input.name, levels: input.levels }, people); // prettier-ignore
    return this.view(ctx);
  }

  /** Whoever has it keeps the same sections, chosen one by one from now on. */
  async deleteRole(ctx: TenantContext, id: string) {
    await this.assertManager(ctx);
    const t = this.db.for(ctx.tenantId);
    const r = await t.business_roles.findOne({ _id: id });
    if (!r) throw notFound('Role');
    await t.business_access.updateMany({ roleId: id }, { $set: { roleId: null } });
    await t.business_roles.deleteMany({ _id: id });
    await this.roleChanged(ctx, 'business.role_deleted', id, { name: r.name }, []);
    return this.view(ctx);
  }

  private async roleChanged(
    ctx: TenantContext,
    action: string,
    id: string,
    metadata: Record<string, unknown>,
    people: string[],
  ) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type: 'business_role', id },
      metadata,
    });
    this.realtime.toUsers(ctx.tenantId, [...people, ctx.userId], 'business:changed', {
      area: 'access',
    });
  }

  // ─── console ──────────────────────────────────────────────────────────────

  async consoleView(ctx: TenantContext, tenantId: string): Promise<ConsoleBusinessView> {
    await this.operators.assert(ctx, 'orgs.view');
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!tenant) throw notFound('Organization');
    return this.consoleState(tenantId);
  }

  private async consoleState(tenantId: string): Promise<ConsoleBusinessView> {
    const [ws, limits, override, tenant] = await Promise.all([
      this.workspace(tenantId),
      this.limits.get(tenantId),
      this.db
        .for(tenantId)
        .entitlement_overrides.findOne({ subject: 'workspace', subjectId: null, by: 'platform' }),
      this.db.tenants.findOne(
        { _id: tenantId },
        { projection: { businessReach: 1, businessSupport: 1 } },
      ),
    ]);
    const rules = (override?.rules ?? {}) as Record<string, { access?: string }>;
    return {
      enabled: ws.enabled,
      modules: ws.allowed,
      maxSeats: limits.maxBusinessSeats,
      dailyMessages: tenant?.businessReach
        ? tenant.businessReach.dailyMessages
        : DEFAULT_DAILY_MESSAGES,
      reachEveryone: tenant?.businessReach?.everyone ?? false,
      ...DEFAULT_SUPPORT_LIMITS,
      webhooks: true,
      onlinePayments: true,
      ...tenant?.businessSupport,
      seatsUsed: ws.enabled ? await this.seatsUsed(tenantId) : 0,
      peopleMissing: ws.enabled ? await this.peopleMissing(tenantId, ws.allowed) : 0,
      fromPlan: ws.enabled && rules[BUSINESS_HUB_FEATURE]?.access !== 'on',
    };
  }

  /**
   * Console: Business on or off for a workspace, its modules and seats. Written as the
   * workspace's SampConnect override (docs/entitlements.md), so plans, add-ons and the feature
   * control centre all show the same thing; seats go in the workspace limits.
   */
  async consoleSet(
    ctx: TenantContext,
    tenantId: string,
    body: unknown,
    ip: string | null,
  ): Promise<ConsoleBusinessView> {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(ConsoleBusinessSchema, body);
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    if (!tenant) throw notFound('Organization');
    const modules = input.modules.filter((k) => BusinessModuleKeySchema.safeParse(k).success);
    const t = this.db.for(tenantId);
    const filter = { subject: 'workspace' as const, subjectId: null, by: 'platform' as const };
    const cur = await t.entitlement_overrides.findOne(filter);
    const rules: Record<string, unknown> = { ...(cur?.rules ?? {}) };
    const rule = (on: boolean) => ({ access: on ? 'on' : 'off', limits: [], allow: null });
    rules[BUSINESS_HUB_FEATURE] = rule(input.enabled);
    for (const m of BUSINESS_MODULES)
      rules[m.feature] = rule(input.enabled && modules.includes(m.key));
    await t.entitlement_overrides.updateOne(
      filter,
      {
        $set: {
          rules: rules as never,
          note: 'Business (console)',
          updatedAt: new Date(),
          updatedBy: ctx.userId,
          updatedByName: 'SampConnect',
        },
      },
      { upsert: true },
    );
    if (input.dailyMessages !== undefined || input.reachEveryone !== undefined) {
      const now = await this.consoleState(tenantId);
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            businessReach: {
              dailyMessages:
                input.dailyMessages === undefined ? now.dailyMessages : input.dailyMessages,
              everyone: input.reachEveryone ?? now.reachEveryone,
            },
          },
        },
      );
    }
    const {
      maxChatbots,
      maxWebsites,
      webChatsPerDay,
      maxWorkflows,
      webhooks,
      maxProducts,
      maxServices,
      maxMembers,
      maxApiKeys,
      maxHooks,
      maxForms,
      maxArticles,
      maxReports,
      onlinePayments,
    } = input;
    if (
      [
        maxChatbots,
        maxWebsites,
        webChatsPerDay,
        maxWorkflows,
        webhooks,
        maxProducts,
        maxServices,
        maxMembers,
        maxApiKeys,
        maxHooks,
        maxForms,
        maxArticles,
        maxReports,
        onlinePayments,
      ].some((v) => v !== undefined)
    ) {
      const now = await this.supportLimits(tenantId);
      await this.db.tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            businessSupport: {
              maxChatbots: maxChatbots === undefined ? now.maxChatbots : maxChatbots,
              maxWebsites: maxWebsites === undefined ? now.maxWebsites : maxWebsites,
              webChatsPerDay: webChatsPerDay === undefined ? now.webChatsPerDay : webChatsPerDay,
              maxWorkflows: maxWorkflows === undefined ? now.maxWorkflows : maxWorkflows,
              webhooks: webhooks ?? now.webhooks,
              maxProducts: maxProducts === undefined ? now.maxProducts : maxProducts,
              maxServices: maxServices === undefined ? now.maxServices : maxServices,
              maxMembers: maxMembers === undefined ? now.maxMembers : maxMembers,
              maxApiKeys: maxApiKeys === undefined ? now.maxApiKeys : maxApiKeys,
              maxHooks: maxHooks === undefined ? now.maxHooks : maxHooks,
              maxForms: maxForms === undefined ? now.maxForms : maxForms,
              maxArticles: maxArticles === undefined ? now.maxArticles : maxArticles,
              maxReports: maxReports === undefined ? now.maxReports : maxReports,
              onlinePayments: onlinePayments ?? now.onlinePayments,
            },
          },
        },
      );
    }
    const limits = await this.limits.get(tenantId);
    await this.limits.set(tenantId, { ...limits, maxBusinessSeats: input.maxSeats });
    // People keep their rows when a module or Business is switched off, so turning it back on
    // restores everyone; the checks above ignore anything not allowed.
    await this.platformAudit.record({
      ctx,
      action: 'platform.business_changed',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: tenant.name },
      metadata: {
        enabled: input.enabled,
        modules,
        maxSeats: input.maxSeats,
        dailyMessages: input.dailyMessages,
        reachEveryone: input.reachEveryone,
        maxChatbots,
        maxWebsites,
        webChatsPerDay,
        maxWorkflows,
        webhooks,
        maxProducts,
        maxServices,
        maxMembers,
        maxApiKeys,
        maxHooks,
        maxForms,
        maxArticles,
        maxReports,
        onlinePayments,
      },
      ip,
      orgAction: 'business.changed_by_sampconnect',
    });
    await this.engine.bump('override', tenantId);
    this.realtime.toTenant(tenantId, 'business:changed', { area: 'access' });
    // Other console screens (Workspace limits) reload, so a stale draft can't undo the seats.
    this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId });
    return this.consoleState(tenantId);
  }
}
