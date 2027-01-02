import { Injectable } from '@nestjs/common';
import type { Collection } from 'mongodb';
import {
  AddOnInputSchema,
  AssignAddOnsSchema,
  AssignPersonalPlanSchema,
  CustomFeatureCreateSchema,
  FeatureInputSchema,
  FeatureRulesSchema,
  NAV_SECTIONS,
  OverrideInputSchema,
  SaveSectionLayoutSchema,
  navSection,
  type SectionLayoutView,
  PlanEntitlementsInputSchema,
  DELEGABLE_PERMISSIONS,
  TENANT_PERMISSIONS,
  TENANT_ROLES,
  tenantCan,
  type FeatureAccess,
  type AccountEntitlements,
  type AddOn,
  type CatalogueFeature,
  type DistributionGroup,
  type EffectiveFeature,
  type EntitlementOverride,
  type FeatureRules,
  type StudioPlan,
  type WorkspaceEntitlementsView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  AddOnDoc,
  BillingPlanDoc,
  EntitlementOverrideDoc,
  SectionLayoutDoc,
} from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { AllocationHistory } from './allocation-history.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { logFeatureChanges, ruleChanges, settingChanges } from './feature-changes.js';
import { windowFor, type CatalogueEntry } from './resolve.js';

const LIVE = ['trialing', 'active', 'past_due'];

/** Owners and anyone with workspace settings or the Share features power may share features. */
const canShare = (ctx: TenantContext) =>
  tenantCan(ctx, 'tenant.manage') || tenantCan(ctx, 'features.share');

/**
 * The Console Admin side of entitlements (docs/entitlements.md): the feature catalogue, each
 * plan's features and limits, add-ons, overrides for one workspace or person, and personal
 * plans. Also the workspace owner's restrictions for their roles and members.
 */
@Injectable()
export class EntitlementsAdminService {
  constructor(
    private readonly db: TenantDb,
    private readonly engine: EntitlementsService,
    private readonly operators: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly network: NetworkTenant,
    private readonly history: AllocationHistory,
  ) {}

  private async labeller() {
    const cat = await this.engine.catalogue();
    return (k: string) => cat.find((f) => f.key === k)?.label ?? k;
  }

  /** Groups & teams with member counts, for sharing features with them. */
  private async groupsOf(tenantId: string): Promise<DistributionGroup[]> {
    const gs = await this.db
      .for(tenantId)
      .member_groups.find(
        {},
        { sort: { name: 1 }, projection: { name: 1, color: 1, memberIds: 1 } },
      )
      .toArray();
    return gs.map((g) => ({
      groupId: g._id,
      name: g.name,
      color: g.color,
      memberCount: g.memberIds.length,
    }));
  }

  /** Names for people and groups that sharing rules point at. */
  private async named(tenantId: string, list: EntitlementOverride[]) {
    const t = this.db.for(tenantId);
    const ids = list.filter((o) => o.subject === 'member').map((o) => o.subjectId!);
    const gids = list.filter((o) => o.subject === 'group').map((o) => o.subjectId!);
    const [users, groups] = await Promise.all([
      ids.length
        ? t.users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } }).toArray()
        : [],
      gids.length
        ? t.member_groups.find({ _id: { $in: gids } }, { projection: { name: 1 } }).toArray()
        : [],
    ]);
    return list.map((o) => ({
      ...o,
      subjectName:
        o.subject === 'member'
          ? (users.find((u) => u._id === o.subjectId)?.displayName ?? 'Former member')
          : o.subject === 'group'
            ? (groups.find((g) => g._id === o.subjectId)?.name ?? 'Deleted group')
            : null,
    }));
  }

  /** Feature allocation history for one workspace (console). */
  async orgHistory(ctx: TenantContext, tenantId: string, before: string | null) {
    await this.operators.assert(ctx, 'orgs.view');
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!tenant) throw notFound('Organization');
    return this.history.page(tenantId, before);
  }

  /** The same history, for the workspace's owner and admins who manage it. */
  async workspaceHistory(ctx: TenantContext, before: string | null) {
    if (!canShare(ctx) && !tenantCan(ctx, 'audit.read')) throw forbidden();
    return this.history.page(ctx.tenantId, before);
  }

  // ─── catalogue ────────────────────────────────────────────────────────────

  async features(ctx: TenantContext): Promise<CatalogueFeature[]> {
    await this.operators.assert(ctx, 'overview.view');
    const [cat, plans, rows] = await Promise.all([
      this.engine.catalogue(),
      this.db.billingPlans.find({}, { projection: { rules: 1 } }).toArray(),
      this.db.featureCatalogue.find({}, { projection: { updatedAt: 1, archivedAt: 1 } }).toArray(),
    ]);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const days: string[] = [];
    for (let d = new Date(since); d <= new Date(); d = new Date(d.getTime() + 86_400_000))
      days.push(windowFor('day', null, d).key);
    const adoption = await this.db.raw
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
      ])
      .toArray();
    const ad = new Map(adoption.map((a) => [a._id, a]));
    const updated = new Map(rows.map((r) => [r._id, r.updatedAt]));
    const archived = new Map(rows.map((r) => [r._id, r.archivedAt ?? null]));
    return cat.map((f) => {
      const counts = { on: 0, locked: 0, off: 0 };
      for (const p of plans) {
        const r = (p.rules ?? {})[f.key] as { access?: 'on' | 'locked' | 'off' } | undefined;
        counts[r?.access ?? f.defaultAccess ?? 'on']++;
      }
      return {
        ...f,
        plans: counts,
        usersLast30Days: ad.get(f.key)?.users ?? 0,
        usesLast30Days: ad.get(f.key)?.uses ?? 0,
        updatedAt: updated.get(f.key)?.toISOString() ?? null,
        archivedAt: archived.get(f.key)?.toISOString() ?? null,
      };
    });
  }

  async addFeature(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(CustomFeatureCreateSchema, body);
    if ((await this.engine.catalogue()).some((f) => f.key === input.key))
      throw new AppError('CONFLICT', 'A feature with this key already exists.');
    await this.checkDeps(input.dependsOn, input.key);
    const now = new Date();
    await this.db.featureCatalogue.insertOne({
      _id: input.key,
      custom: true,
      label: input.label,
      category: input.category,
      description: input.description,
      audiences: input.audiences,
      units: input.units,
      dependsOn: input.dependsOn,
      rollout: input.rollout,
      addOnPrice: input.addOnPrice,
      createdAt: now,
      updatedAt: now,
      updatedBy: ctx.userId,
    });
    await this.audit.record({
      ctx,
      action: 'platform.plan_feature_added',
      target: { type: 'feature', id: input.key, label: input.label },
      ip,
    });
    await logFeatureChanges(this.db, ctx, [
      {
        feature: input.key,
        scope: 'feature',
        scopeId: null,
        scopeName: null,
        changes: [{ field: 'Feature', before: 'None', after: 'Added' }],
      },
    ]);
    await this.engine.bump('catalogue');
    return this.feature(ctx, input.key);
  }

  async updateFeature(ctx: TenantContext, key: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(FeatureInputSchema, body);
    const current = (await this.engine.catalogue()).find((f) => f.key === key);
    if (!current) throw notFound('Feature');
    await this.checkDeps(input.dependsOn, key);
    const now = new Date();
    // Built-in features keep their category, audiences, units and dependencies (code relies on them).
    const set = current.builtIn
      ? {
          label: input.label,
          description: input.description,
          rollout: input.rollout,
          addOnPrice: input.addOnPrice,
        }
      : {
          label: input.label,
          description: input.description,
          category: input.category,
          audiences: input.audiences,
          units: input.units,
          dependsOn: input.dependsOn,
          rollout: input.rollout,
          addOnPrice: input.addOnPrice,
        };
    // Only what was sent: older consoles don't know these settings.
    const extras = Object.fromEntries(
      (['defaultAccess', 'hidden', 'mandatory', 'order'] as const)
        .filter((k) => input[k] !== undefined)
        .map((k) => [k, input[k]]),
    );
    await this.db.featureCatalogue.updateOne(
      { _id: key },
      {
        $set: { ...set, ...extras, updatedAt: now, updatedBy: ctx.userId },
        $setOnInsert: { custom: !current.builtIn, createdAt: now },
      },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.plan_feature_changed',
      target: { type: 'feature', id: key, label: input.label },
      metadata: {
        rollout: input.rollout,
        before: { rollout: current.rollout, label: current.label },
      },
      ip,
    });
    await logFeatureChanges(this.db, ctx, [
      {
        feature: key,
        scope: 'feature',
        scopeId: null,
        scopeName: null,
        changes: settingChanges(current, { ...set, ...extras }),
      },
    ]);
    await this.engine.bump('catalogue');
    return this.feature(ctx, key);
  }

  /**
   * Custom features only. First an archive (off everywhere, plans keep their rules so a restore
   * brings it back as it was); deleting an archived feature removes it for good and plans and
   * add-ons stop mentioning it.
   */
  async removeFeature(ctx: TenantContext, key: string, ip: string | null, permanent = false) {
    await this.operators.assert(ctx, 'billing.manage');
    const row = await this.db.featureCatalogue.findOne({ _id: key });
    if (!row?.custom)
      throw new AppError(
        'CONFLICT',
        'Built-in features can’t be deleted. Switch it off everywhere, or turn it off in each plan.',
      );
    if (!permanent || !row.archivedAt) {
      if (row.archivedAt) return { archived: true };
      await this.db.featureCatalogue.updateOne(
        { _id: key },
        { $set: { archivedAt: new Date(), updatedAt: new Date(), updatedBy: ctx.userId } },
      );
      await this.audit.record({
        ctx,
        action: 'platform.plan_feature_archived',
        target: { type: 'feature', id: key, label: row.label ?? key },
        ip,
      });
      await this.logState(ctx, key, 'In use', 'Archived');
      await this.engine.bump('catalogue');
      return { archived: true };
    }
    await this.db.featureCatalogue.deleteOne({ _id: key });
    // Keys hold dots, so $unset can't reach them: write the rules back without this one.
    type WithRules = Collection<{ _id: string; rules?: Record<string, unknown> }>;
    for (const col of [this.db.billingPlans, this.db.addOns] as unknown as WithRules[])
      for (const d of await col.find({}, { projection: { rules: 1 } }).toArray()) {
        if (!d.rules || !(key in d.rules)) continue;
        const rules = { ...d.rules };
        delete rules[key];
        await col.updateOne({ _id: d._id }, { $set: { rules } });
      }
    await this.audit.record({
      ctx,
      action: 'platform.plan_feature_removed',
      target: { type: 'feature', id: key, label: row.label ?? key },
      ip,
    });
    await this.engine.bump('catalogue');
    return { removed: true };
  }

  /** Brings an archived custom feature back, with every plan rule it had. */
  async restoreFeature(ctx: TenantContext, key: string, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const row = await this.db.featureCatalogue.findOne({ _id: key });
    if (!row?.custom) throw notFound('Feature');
    if (!row.archivedAt) return this.feature(ctx, key);
    await this.db.featureCatalogue.updateOne(
      { _id: key },
      { $set: { archivedAt: null, updatedAt: new Date(), updatedBy: ctx.userId } },
    );
    await this.audit.record({
      ctx,
      action: 'platform.plan_feature_restored',
      target: { type: 'feature', id: key, label: row.label ?? key },
      ip,
    });
    await this.logState(ctx, key, 'Archived', 'In use');
    await this.engine.bump('catalogue');
    return this.feature(ctx, key);
  }

  private logState(ctx: TenantContext, feature: string, before: string, after: string) {
    return logFeatureChanges(this.db, ctx, [
      {
        feature,
        scope: 'feature',
        scopeId: null,
        scopeName: null,
        changes: [{ field: 'Feature', before, after }],
      },
    ]);
  }

  // ─── sections & menus ─────────────────────────────────────────────────────

  /**
   * Console → Features & modules → Sections & menus: every section with the console's settings,
   * for everyone or (with `tenantId`) as one client gets them.
   */
  async sectionLayout(
    ctx: TenantContext,
    tenantId: string | null = null,
  ): Promise<SectionLayoutView> {
    await this.operators.assert(ctx, 'overview.view');
    if (tenantId) await this.client(tenantId);
    const [base, own] = await Promise.all([this.menuRows(null), this.menuRows(tenantId)]);
    const byId = new Map([...base, ...own]);
    const rows = [...(tenantId ? own : base).values()];
    const last = rows.reduce<SectionLayoutDoc | null>(
      (a, r) => (!a || r.updatedAt > a.updatedAt ? r : a),
      null,
    );
    return {
      sections: NAV_SECTIONS.map((s) => {
        const r = byId.get(s.id);
        return {
          ...s,
          customLabel: r?.label ?? null,
          order: r?.order ?? null,
          hidden: !!r?.hidden && !s.required,
          updatedAt: r?.updatedAt.toISOString() ?? null,
          ...(tenantId ? { own: own.has(s.id) } : {}),
        };
      }),
      ...(tenantId ? { tenantId } : {}),
      updatedAt: last?.updatedAt.toISOString() ?? null,
      updatedByName: last?.updatedByName ?? null,
    };
  }

  /** Menu rows by section id: for everyone (null) or one client's own. */
  private async menuRows(tenantId: string | null): Promise<Map<string, SectionLayoutDoc>> {
    const rows = await this.db.sectionLayout
      .find(tenantId ? { tenantId } : { tenantId: { $exists: false } })
      .toArray();
    return new Map(rows.map((r) => [r.sectionId ?? r._id, r]));
  }

  /** A client workspace (never SampConnect's own console or the Network). */
  async client(tenantId: string): Promise<{ _id: string; name: string }> {
    const t = await this.db.tenants.findOne(
      { _id: tenantId },
      { projection: { name: 1, kind: 1 } },
    );
    if (!t || t.kind === 'network' || t.kind === 'console') throw notFound('Organization');
    return t;
  }

  /**
   * Rename, reorder and hide menu sections for every workspace, or for one client on top of
   * that (a section set back to what everyone gets follows it again). A side's first section
   * can't be hidden. Every device gets the new menu at once (`entitlements:changed`).
   */
  async saveSectionLayout(
    ctx: TenantContext,
    body: unknown,
    ip: string | null,
    tenantId: string | null = null,
  ) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(SaveSectionLayoutSchema, body);
    const client = tenantId ? await this.client(tenantId) : null;
    const base = await this.menuRows(null);
    const own = client ? await this.menuRows(client._id) : base;
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const now = new Date();
    const changes: { section: string; before: unknown; after: unknown }[] = [];
    for (const s of input.sections) {
      const def = navSection(s.id);
      if (!def) throw new AppError('VALIDATION_FAILED', `There’s no section called ${s.id}.`);
      if (s.hidden && def.required)
        throw new AppError(
          'VALIDATION_FAILED',
          `${def.label} is where its side opens, so it can be renamed or moved but not hidden.`,
        );
      const label = s.label && s.label !== def.label ? s.label : null;
      const look = (r: SectionLayoutDoc | undefined) => ({
        label: r?.label ?? null,
        order: r?.order ?? null,
        hidden: !!r?.hidden,
      });
      const was = look(own.get(s.id) ?? base.get(s.id));
      const now_ = { label, order: s.order, hidden: s.hidden };
      if (JSON.stringify(was) === JSON.stringify(now_)) continue;
      changes.push({ section: s.id, before: was, after: now_ });
      const rowId = client ? `${client._id}/${s.id}` : s.id;
      // The same as without a row: no row needed.
      const plain = client ? look(base.get(s.id)) : look(undefined);
      if (JSON.stringify(now_) === JSON.stringify(plain))
        await this.db.sectionLayout.deleteOne({ _id: rowId });
      else
        await this.db.sectionLayout.updateOne(
          { _id: rowId },
          {
            $set: {
              ...now_,
              ...(client ? { tenantId: client._id, sectionId: s.id } : {}),
              updatedAt: now,
              updatedBy: ctx.userId,
              updatedByName: me?.displayName ?? null,
            },
          },
          { upsert: true },
        );
    }
    if (changes.length) {
      await this.audit.record({
        ctx,
        action: client ? 'platform.client_sections_changed' : 'platform.sections_changed',
        ...(client ? { tenantId: client._id } : {}),
        target: client
          ? { type: 'tenant', id: client._id, label: client.name }
          : { type: 'sections', id: 'menu', label: 'Sections & menus' },
        metadata: { changes },
        ip,
      });
      await this.engine.bump('catalogue', client?._id);
    }
    return this.sectionLayout(ctx, tenantId);
  }

  private async feature(ctx: TenantContext, key: string) {
    return (await this.features(ctx)).find((f) => f.key === key)!;
  }

  private async checkDeps(deps: string[], self: string) {
    const keys = new Set((await this.engine.catalogue()).map((f) => f.key));
    for (const d of deps) {
      if (d === self) throw new AppError('VALIDATION_FAILED', 'A feature can’t depend on itself.');
      if (!keys.has(d)) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${d}`);
    }
  }

  /** Rules may only name known features, units they count and the plan's audience. */
  async cleanRules(rules: FeatureRules): Promise<FeatureRules> {
    const cat = new Map((await this.engine.catalogue()).map((f) => [f.key, f]));
    for (const [key, r] of Object.entries(rules)) {
      const f = cat.get(key);
      if (!f) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${key}`);
      for (const l of r.limits)
        if (!f.units.includes(l.unit))
          throw new AppError('VALIDATION_FAILED', `${f.label} can’t be limited in ${l.unit}.`);
    }
    return rules;
  }

  // ─── plans ────────────────────────────────────────────────────────────────

  async plans(ctx: TenantContext): Promise<StudioPlan[]> {
    await this.operators.assert(ctx, 'billing.manage');
    const rows = await this.db.billingPlans
      .find({}, { sort: { sortOrder: 1, monthlyPerSeat: 1 } })
      .toArray();
    const [subs, personal] = await Promise.all([
      this.db.raw
        .collection('billing_subscriptions')
        .aggregate<{ _id: string; n: number }>([
          { $match: { status: { $in: LIVE } } },
          { $group: { _id: '$planId', n: { $sum: 1 } } },
        ])
        .toArray(),
      this.db.raw
        .collection('personal_plans')
        .aggregate<{ _id: string; n: number }>([
          { $match: { planId: { $ne: null } } },
          { $group: { _id: '$planId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const count = new Map<string, number>();
    for (const s of [...subs, ...personal]) count.set(s._id, (count.get(s._id) ?? 0) + s.n);
    return rows.map((p) => toStudio(p, count.get(p._id) ?? 0));
  }

  async setPlanEntitlements(ctx: TenantContext, planId: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(PlanEntitlementsInputSchema, body);
    const plan = await this.db.billingPlans.findOne({ _id: planId });
    if (!plan) throw notFound('Plan');
    const rules = await this.cleanRules(input.rules);
    if (input.isDefault)
      await this.db.billingPlans.updateMany(
        {
          _id: { $ne: planId },
          audience: input.audience === 'workspace' ? { $in: ['workspace', null] } : 'personal',
        } as never,
        { $set: { isDefault: false } },
      );
    await this.db.billingPlans.updateOne(
      { _id: planId },
      {
        $set: {
          audience: input.audience,
          isDefault: input.isDefault,
          highlight: input.highlight,
          color: input.color,
          rules,
          updatedAt: new Date(),
          updatedBy: ctx.userId,
        },
      },
    );
    const label = await this.labeller();
    await logFeatureChanges(
      this.db,
      ctx,
      ruleChanges(
        AllocationHistory.diff(plan.rules ?? {}, rules as Record<string, unknown>, label),
        { scope: 'plan', scopeId: planId, scopeName: plan.name },
      ),
    );
    const locked = Object.values(rules).filter((r) => r.access !== 'on').length;
    const limited = Object.values(rules).filter((r) => r.limits.length > 0).length;
    await this.audit.record({
      ctx,
      action: 'platform.plan_entitlements_changed',
      target: { type: 'plan', id: planId, label: plan.name },
      metadata: { audience: input.audience, isDefault: input.isDefault, locked, limited },
      ip,
    });
    await this.engine.bump('plan');
    return (await this.plans(ctx)).find((p) => p.planId === planId)!;
  }

  async duplicatePlan(ctx: TenantContext, planId: string, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const plan = await this.db.billingPlans.findOne({ _id: planId });
    if (!plan) throw notFound('Plan');
    const id = newId();
    await this.db.billingPlans.insertOne({
      ...plan,
      _id: id,
      name: `${plan.name} (copy)`.slice(0, 60),
      isDefault: false,
      public: false,
      updatedAt: new Date(),
      updatedBy: ctx.userId,
    });
    await this.audit.record({
      ctx,
      action: 'platform.plan_duplicated',
      target: { type: 'plan', id, label: plan.name },
      ip,
    });
    await this.engine.bump('plan');
    return (await this.plans(ctx)).find((p) => p.planId === id)!;
  }

  /** Only plans nobody is on can be deleted; otherwise switch them off (Active). */
  async deletePlan(ctx: TenantContext, planId: string, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const plan = await this.db.billingPlans.findOne({ _id: planId });
    if (!plan) throw notFound('Plan');
    const [subs, personal] = await Promise.all([
      this.db.raw.collection('billing_subscriptions').countDocuments({ planId }),
      this.db.raw.collection('personal_plans').countDocuments({ planId }),
    ]);
    if (subs + personal > 0)
      throw new AppError(
        'CONFLICT',
        `${subs + personal} account${subs + personal === 1 ? ' is' : 's are'} on this plan. Move them to another plan first, or untick Active to stop offering it.`,
      );
    await this.db.billingPlans.deleteOne({ _id: planId });
    await this.audit.record({
      ctx,
      action: 'platform.plan_deleted',
      target: { type: 'plan', id: planId, label: plan.name },
      ip,
    });
    await this.engine.bump('plan');
    return { removed: true };
  }

  // ─── add-ons ──────────────────────────────────────────────────────────────

  async addOns(ctx: TenantContext): Promise<AddOn[]> {
    await this.operators.assert(ctx, 'orgs.view');
    return (await this.db.addOns.find({}, { sort: { audience: 1, price: 1 } }).toArray()).map(
      toAddOn,
    );
  }

  async saveAddOn(ctx: TenantContext, id: string | null, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(AddOnInputSchema, body);
    const rules = await this.cleanRules(input.rules);
    if (id && !(await this.db.addOns.findOne({ _id: id }))) throw notFound('Add-on');
    const addOnId = id ?? newId();
    await this.db.addOns.updateOne(
      { _id: addOnId },
      { $set: { ...input, rules, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.plan_addon_saved',
      target: { type: 'addon', id: addOnId, label: input.name },
      metadata: { price: input.price, currency: input.currency, interval: input.interval },
      ip,
    });
    await this.engine.bump('plan');
    return toAddOn((await this.db.addOns.findOne({ _id: addOnId }))!);
  }

  async removeAddOn(ctx: TenantContext, id: string, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const a = await this.db.addOns.findOne({ _id: id });
    if (!a) throw notFound('Add-on');
    await this.db.addOns.deleteOne({ _id: id });
    await this.db.raw
      .collection('billing_subscriptions')
      .updateMany({}, { $pull: { addOns: { addOnId: id } } } as never);
    await this.db.raw
      .collection('personal_plans')
      .updateMany({}, { $pull: { addOns: { addOnId: id } } } as never);
    await this.audit.record({
      ctx,
      action: 'platform.plan_addon_removed',
      target: { type: 'addon', id, label: a.name },
      ip,
    });
    await this.engine.bump('plan');
    return { removed: true };
  }

  // ─── one workspace or person ──────────────────────────────────────────────

  async account(
    ctx: TenantContext,
    tenantId: string,
    userId: string | null,
  ): Promise<AccountEntitlements> {
    await this.operators.assert(ctx, 'orgs.view');
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!tenant) throw notFound('Organization');
    const t = this.db.for(tenantId);
    // A workspace is looked at as its owner sees it (no owner restrictions apply to owners).
    let subjectId = userId;
    if (!subjectId) {
      const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
      subjectId = owner?.userId ?? 'none';
    }
    const subjectCtx = {
      tenantId,
      userId: subjectId,
      role: userId ? await this.roleOf(tenantId, userId) : ('owner' as const),
    };
    const src = await this.engine.planFor(tenantId, subjectId);
    const overrides = await t.entitlement_overrides.find({}).toArray();
    const own = overrides.find((o) =>
      userId
        ? o.by === 'platform' && o.subject === 'member' && o.subjectId === userId
        : o.by === 'platform' && o.subject === 'workspace',
    );
    const ids = userId
      ? ((await t.personal_plans.findOne({ userId }))?.addOns ?? [])
      : ((await t.billing_subscriptions.findOne({}))?.addOns ?? []);
    const addOnDocs = ids.length
      ? await this.db.addOns.find({ _id: { $in: ids.map((i) => i.addOnId) } }).toArray()
      : [];
    const { rules } = await this.engine.rules(subjectCtx);
    const effective: Record<string, EffectiveFeature> = {};
    for (const [key, r] of Object.entries(rules)) {
      const limits = await Promise.all(
        r.limits.map((l) => this.engine.limitUsage(subjectCtx, key, l)),
      );
      effective[key] = {
        key,
        access: r.access,
        reason: r.reason,
        beta: r.beta,
        limits,
        allow: r.allow,
        warning: limits.some((l) => l.amount > 0 && l.used >= l.amount * 0.8),
        exhausted: limits.some((l) => l.remaining <= 0),
      };
    }
    return {
      audience: src.audience,
      plan: src.plan ? { planId: src.plan._id, name: src.plan.name } : null,
      source: src.source,
      addOns: addOnDocs.map((a) => ({
        addOnId: a._id,
        name: a.name,
        quantity: ids.find((i) => i.addOnId === a._id)?.quantity ?? 1,
      })),
      override: own ? toOverride(own) : null,
      restrictions: await this.named(
        tenantId,
        overrides.filter((o) => o.by === 'workspace').map(toOverride),
      ),
      effective,
      groups: await this.groupsOf(tenantId),
    };
  }

  private async roleOf(tenantId: string, userId: string) {
    const m = await this.db
      .for(tenantId)
      .memberships.findOne({ userId }, { projection: { role: 1 } });
    return m?.role ?? 'member';
  }

  /** A Console Admin's override for a workspace (userId null) or one person. Empty rules clear it. */
  async setOverride(
    ctx: TenantContext,
    tenantId: string,
    userId: string | null,
    body: unknown,
    ip: string | null,
  ) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(OverrideInputSchema, body);
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    if (!tenant) throw notFound('Organization');
    const rules = await this.cleanRules(input.rules);
    const subject = userId ? 'member' : 'workspace';
    const prev = await this.db
      .for(tenantId)
      .entitlement_overrides.findOne({ subject, subjectId: userId, by: 'platform' });
    const changes = AllocationHistory.diff(
      (prev?.rules ?? {}) as Record<string, unknown>,
      rules as Record<string, unknown>,
      await this.labeller(),
    );
    await this.writeOverride(ctx, tenantId, subject, userId, 'platform', rules, input.note);
    await this.audit.record({
      ctx,
      action: 'platform.plan_override_changed',
      tenantId,
      target: { type: userId ? 'person' : 'tenant', id: userId ?? tenantId, label: tenant.name },
      metadata: { features: Object.keys(rules).length, note: input.note, changes },
      ip,
    });
    // The workspace's own log (and both history screens) get the before and after values.
    await this.history.record({
      ctx,
      tenantId,
      by: 'sampconnect',
      subject,
      subjectId: userId,
      changes,
      note: input.note,
      ip,
    });
    await logFeatureChanges(
      this.db,
      ctx,
      ruleChanges(changes, {
        scope: userId ? 'person' : 'client',
        scopeId: userId ?? tenantId,
        // People stay unnamed here: the client's own history says who.
        scopeName: userId ? `One person at ${tenant.name}` : tenant.name,
        note: input.note,
      }),
    );
    await this.engine.bump('override', tenantId);
    return this.account(ctx, tenantId, userId);
  }

  async setAddOns(
    ctx: TenantContext,
    tenantId: string,
    userId: string | null,
    body: unknown,
    ip: string | null,
  ) {
    await this.operators.assert(ctx, 'billing.manage');
    const { addOns } = parse(AssignAddOnsSchema, body);
    const tenant = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    if (!tenant) throw notFound('Organization');
    const known = await this.db.addOns.countDocuments({
      _id: { $in: addOns.map((a) => a.addOnId) },
    });
    if (known !== new Set(addOns.map((a) => a.addOnId)).size) throw notFound('Add-on');
    const t = this.db.for(tenantId);
    if (userId)
      await t.personal_plans.updateOne(
        { userId },
        {
          $set: { addOns, updatedAt: new Date(), updatedBy: ctx.userId },
          $setOnInsert: { planId: null, until: null },
        },
        { upsert: true },
      );
    else
      await t.billing_subscriptions.updateOne(
        {},
        {
          $set: { addOns, updatedAt: new Date() },
          $setOnInsert: {
            planId: null,
            status: 'none',
            interval: 'month',
            seats: 1,
            trialEndsAt: null,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
            provider: null,
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            stripeItemId: null,
            trialUsed: false,
          },
        },
        { upsert: true },
      );
    await this.audit.record({
      ctx,
      action: 'platform.plan_addons_assigned',
      tenantId,
      target: { type: userId ? 'person' : 'tenant', id: userId ?? tenantId, label: tenant.name },
      metadata: { addOns },
      ip,
    });
    await this.engine.bump('plan', tenantId);
    return this.account(ctx, tenantId, userId);
  }

  /** A personal (SampConnect Network) account's own plan. */
  async setPersonalPlan(ctx: TenantContext, userId: string, body: unknown, ip: string | null) {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(AssignPersonalPlanSchema, body);
    const tenantId = await this.network.id();
    const t = this.db.for(tenantId);
    const user = await t.users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    if (!user) throw notFound('Person');
    if (input.planId) {
      const plan = await this.db.billingPlans.findOne({ _id: input.planId });
      if (!plan) throw notFound('Plan');
      if ((plan.audience ?? 'workspace') !== 'personal')
        throw new AppError('VALIDATION_FAILED', 'Pick a personal plan for a personal account.');
    }
    await t.personal_plans.updateOne(
      { userId },
      {
        $set: {
          planId: input.planId,
          until: input.until ? new Date(input.until) : null,
          updatedAt: new Date(),
          updatedBy: ctx.userId,
        },
        $setOnInsert: { addOns: [] },
      },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.plan_personal_assigned',
      target: { type: 'person', id: userId, label: user.displayName },
      metadata: { planId: input.planId, until: input.until },
      ip,
    });
    await this.engine.bump('plan', tenantId);
    return this.account(ctx, tenantId, userId);
  }

  // ─── workspace owners ─────────────────────────────────────────────────────

  /** Administration → Plan & features: the workspace's plan and the owner's restrictions. */
  async workspace(ctx: TenantContext): Promise<WorkspaceEntitlementsView> {
    const canEdit = canShare(ctx);
    if (!canEdit && !tenantCan(ctx, 'audit.read')) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const ownerCtx = {
      tenantId: ctx.tenantId,
      userId: owner?.userId ?? ctx.userId,
      role: 'owner' as const,
    };
    const [{ rules, src }, overrides, catalogue] = await Promise.all([
      this.engine.rules(ownerCtx),
      t.entitlement_overrides.find({ by: 'workspace' }).toArray(),
      this.engine.catalogue(),
    ]);
    const effective: Record<string, EffectiveFeature> = {};
    for (const [key, r] of Object.entries(rules)) {
      const limits = await Promise.all(
        r.limits.map((l) => this.engine.limitUsage(ownerCtx, key, l)),
      );
      effective[key] = {
        key,
        access: r.access,
        reason: r.reason,
        beta: r.beta,
        limits,
        allow: r.allow,
        warning: limits.some((l) => l.amount > 0 && l.used >= l.amount * 0.8),
        exhausted: limits.some((l) => l.remaining <= 0),
      };
    }
    return {
      plan: src.plan,
      features: catalogue.filter((f) => f.audiences.includes('workspace')).map(stripEntry),
      effective,
      restrictions: await this.named(ctx.tenantId, overrides.map(toOverride)),
      groups: await this.groupsOf(ctx.tenantId),
      canEdit,
      yours: canEdit ? await this.yours(ctx) : null,
      selfId: ctx.userId,
    };
  }

  /** What the person sharing has themselves, when it is less than the whole allocation. */
  private async yours(ctx: TenantContext): Promise<Record<string, FeatureAccess> | null> {
    if (ctx.role === 'owner') return null;
    const owner = await this.db
      .for(ctx.tenantId)
      .memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const { rules } = await this.engine.rules(ctx);
    const { rules: whole } = await this.engine.rules({
      tenantId: ctx.tenantId,
      userId: owner?.userId ?? ctx.userId,
      role: 'owner',
    });
    const same = Object.keys(whole).every((k) => rules[k]?.access === whole[k]?.access);
    if (same) return null;
    return Object.fromEntries(Object.entries(rules).map(([k, r]) => [k, r.access]));
  }

  /**
   * Nobody changes the sharing rules of someone who holds admin powers they don't hold
   * themselves (the same rule as for changing super admins, docs/workspace-admins.md).
   */
  private async mayRuleFor(
    ctx: TenantContext,
    target: { role: string; adminAccess?: { level: string; permissions?: string[] } | null },
  ) {
    if (ctx.role === 'owner') return true;
    if (target.role === 'owner') return false;
    if (!target.adminAccess) return true;
    const mine = TENANT_PERMISSIONS.filter((p) => tenantCan(ctx, p));
    const callerFull = DELEGABLE_PERMISSIONS.every((p) => mine.includes(p));
    if (target.adminAccess.level === 'full') return callerFull;
    return (target.adminAccess.permissions ?? []).every((p) => (mine as string[]).includes(p));
  }

  /**
   * How the Super Workspace shares what SampConnect allocated (docs/feature-allocation.md): a
   * rule for a role, a group or one person. The most specific rule wins, so a person can get
   * back what their role doesn't have, but nothing can be shared that the workspace wasn't
   * given: such a rule is refused, and the engine clamps to the allocation anyway.
   */
  async setRestriction(
    ctx: TenantContext,
    subject: 'role' | 'member' | 'group',
    subjectId: string,
    body: unknown,
    ip: string | null = null,
  ) {
    if (!canShare(ctx)) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    if (
      subject === 'role' &&
      (!(TENANT_ROLES as readonly string[]).includes(subjectId) || subjectId === 'owner')
    )
      throw new AppError('VALIDATION_FAILED', 'Pick admin, member or guest.');
    if (subject === 'member') {
      const m = await t.memberships.findOne(
        { userId: subjectId },
        { projection: { role: 1, adminAccess: 1 } },
      );
      if (!m) throw notFound('Member');
      if (m.role === 'owner')
        throw new AppError(
          'VALIDATION_FAILED',
          'The primary Super Admin always has everything the workspace was given.',
        );
      // Nobody grants themselves anything: their own rules come from above them.
      if (subjectId === ctx.userId)
        throw new AppError('FORBIDDEN', 'You can’t change your own feature access.', {
          reason: 'self',
        });
      if (!(await this.mayRuleFor(ctx, m)))
        throw new AppError(
          'FORBIDDEN',
          'This person has admin powers you don’t have, so only someone above them can change their features.',
          { reason: 'hierarchy' },
        );
    }
    if (subject === 'group' && !(await t.member_groups.findOne({ _id: subjectId })))
      throw notFound('Group');
    const input = parse(OverrideInputSchema, body);
    const rules = parse(FeatureRulesSchema, await this.cleanRules(input.rules));

    // Never share beyond the allocation: what the workspace (as its owner) gets is the ceiling.
    const owner = await t.memberships.findOne({ role: 'owner' }, { projection: { userId: 1 } });
    const { rules: ceiling } = await this.engine.rules({
      tenantId: ctx.tenantId,
      userId: owner?.userId ?? ctx.userId,
      role: 'owner',
    });
    const label = await this.labeller();
    const prev = await t.entitlement_overrides.findOne({ subject, subjectId, by: 'workspace' });
    const changes = AllocationHistory.diff(
      (prev?.rules ?? {}) as Record<string, unknown>,
      rules as Record<string, unknown>,
      label,
    );
    // Only what this save changes is checked, so an older rule never blocks an unrelated save.
    const beyond = changes
      .filter(
        (c) =>
          c.after &&
          c.after.access !== 'off' &&
          ceiling[c.feature] &&
          ceiling[c.feature]!.access !== 'on',
      )
      .map((c) => c.label);
    if (beyond.length)
      throw new AppError(
        'FORBIDDEN',
        `${beyond.join(', ')} ${beyond.length === 1 ? 'isn’t' : 'aren’t'} in what SampConnect allocated to your workspace, so ${beyond.length === 1 ? 'it' : 'they'} can’t be shared.`,
        { reason: 'allocation', features: beyond },
      );
    // Features the console made mandatory stay on for everyone.
    const cat = await this.engine.catalogue();
    const kept = changes
      .filter(
        (c) =>
          c.after && c.after.access !== 'on' && cat.some((f) => f.key === c.feature && f.mandatory),
      )
      .map((c) => c.label);
    if (kept.length)
      throw new AppError(
        'FORBIDDEN',
        `${kept.join(', ')} ${kept.length === 1 ? 'is' : 'are'} always on for everyone in SampConnect, so ${kept.length === 1 ? 'it' : 'they'} can’t be switched off here.`,
        { reason: 'mandatory', features: kept },
      );
    // Permissions flow downwards only: an admin shares only what they have themselves.
    const yours = await this.yours(ctx);
    const notYours = yours
      ? changes
          .filter(
            (c) =>
              c.after && c.after.access !== 'off' && yours[c.feature] && yours[c.feature] !== 'on',
          )
          .map((c) => c.label)
      : [];
    if (notYours.length)
      throw new AppError(
        'FORBIDDEN',
        `You don’t have ${notYours.join(', ')} yourself, so you can’t share ${notYours.length === 1 ? 'it' : 'them'}.`,
        { reason: 'not_yours', features: notYours },
      );
    await this.writeOverride(ctx, ctx.tenantId, subject, subjectId, 'workspace', rules, input.note);
    await this.history.record({
      ctx,
      tenantId: ctx.tenantId,
      by: 'workspace',
      subject,
      subjectId,
      changes,
      note: input.note,
      ip,
    });
    await this.engine.bump('override', ctx.tenantId);
    return this.workspace(ctx);
  }

  async writeOverride(
    ctx: TenantContext,
    tenantId: string,
    subject: EntitlementOverrideDoc['subject'],
    subjectId: string | null,
    by: EntitlementOverrideDoc['by'],
    rules: FeatureRules,
    note: string,
  ) {
    const t = this.db.for(tenantId);
    if (Object.keys(rules).length === 0) {
      await t.entitlement_overrides.deleteMany({ subject, subjectId, by });
      return;
    }
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    await t.entitlement_overrides.updateOne(
      { subject, subjectId, by },
      {
        $set: {
          rules,
          note,
          updatedAt: new Date(),
          updatedBy: ctx.userId,
          updatedByName: by === 'platform' ? 'SampConnect' : (me?.displayName ?? null),
        },
      },
      { upsert: true },
    );
  }
}

function stripEntry(f: CatalogueEntry) {
  return f;
}

function toStudio(p: BillingPlanDoc, subscribers: number): StudioPlan {
  const rules = FeatureRulesSchema.safeParse(p.rules ?? {});
  return {
    planId: p._id,
    name: p.name,
    description: p.description,
    currency: p.currency,
    monthlyPerSeat: p.monthlyPerSeat,
    yearlyPerSeat: p.yearlyPerSeat,
    monthlyOff: p.monthlyOff ?? false,
    priceText: p.priceText ?? '',
    limits: p.limits,
    features: p.features,
    trialDays: p.trialDays,
    public: p.public,
    active: p.active,
    sortOrder: p.sortOrder,
    updatedAt: p.updatedAt.toISOString(),
    audience: p.audience ?? 'workspace',
    isDefault: p.isDefault ?? false,
    highlight: p.highlight ?? null,
    color: p.color ?? null,
    rules: rules.success ? rules.data : {},
    subscribers,
  };
}

function toAddOn(a: AddOnDoc): AddOn {
  const rules = FeatureRulesSchema.safeParse(a.rules ?? {});
  return {
    addOnId: a._id,
    name: a.name,
    description: a.description,
    audience: a.audience,
    currency: a.currency,
    price: a.price,
    interval: a.interval,
    rules: rules.success ? rules.data : {},
    active: a.active,
    updatedAt: a.updatedAt.toISOString(),
  };
}

function toOverride(o: EntitlementOverrideDoc): EntitlementOverride {
  const rules = FeatureRulesSchema.safeParse(o.rules ?? {});
  return {
    subject: o.subject,
    subjectId: o.subjectId,
    by: o.by,
    rules: rules.success ? rules.data : {},
    note: o.note,
    updatedAt: o.updatedAt.toISOString(),
    updatedByName: o.updatedByName,
  };
}
