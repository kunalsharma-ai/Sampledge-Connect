import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  EmergencySwitchSchema,
  BUILT_IN_FEATURES,
  FeatureBulkSchema,
  FeatureInputSchema,
  FeatureOrderSchema,
  featureModule,
  featureModuleLabel,
  type FeatureBulkRequest,
  type FeatureBulkResult,
  type FeatureClientRow,
  type FeatureControlDetail,
  type FeatureControlRow,
  type FeatureControlView,
  type FeatureRule,
  type FeatureRules,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BillingPlanDoc, EntitlementOverrideDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { CallsService } from '../calls/calls.service.js';
import { AllocationHistory } from './allocation-history.service.js';
import { EntitlementsAdminService } from './entitlements-admin.service.js';
import { EntitlementsService } from './entitlements.service.js';
import {
  logFeatureChanges,
  ruleChanges,
  settingChanges,
  type FeatureChangeInput,
} from './feature-changes.js';
import { readRule, resolveAll, type CatalogueEntry, type EffectiveRule } from './resolve.js';

const LIVE = ['trialing', 'active', 'past_due'];
const HISTORY = 60;
const BUILT_IN = new Map(BUILT_IN_FEATURES.map((f) => [f.key, f]));

interface Client {
  tenantId: string;
  name: string;
  plan: BillingPlanDoc | null;
  /** Rules set for this client only. */
  own: Record<string, unknown>;
  addOns: { rules: Record<string, unknown>; quantity: number }[];
  rules: Record<string, EffectiveRule>;
}

/**
 * Feature Management (docs/feature-control.md): every feature with its status, clients, plans,
 * usage and last change in one place, and changes to many at once. It reads and writes the same
 * catalogue, plan and client rules as the rest of the console, so the entitlement engine stays
 * the only source of truth. It never reads anything people wrote: only rules and counts.
 */
@Injectable()
export class FeatureControlService {
  constructor(
    private readonly db: TenantDb,
    private readonly engine: EntitlementsService,
    private readonly admin: EntitlementsAdminService,
    private readonly operators: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly history: AllocationHistory,
    private readonly calls: CallsService,
  ) {}

  // ─── reading ──────────────────────────────────────────────────────────────

  async view(ctx: TenantContext): Promise<FeatureControlView> {
    await this.operators.assert(ctx, 'overview.view');
    const [features, plans, clients, narrowed, last] = await Promise.all([
      this.admin.features(ctx),
      this.plans(),
      this.clients(),
      this.narrowed(),
      this.lastChanges(),
    ]);
    const emergency = new Map(
      (await this.engine.catalogue()).flatMap((f) =>
        f.emergency ? [[f.key, { ...f.emergency, at: f.emergency.at.toISOString() }] as const] : [],
      ),
    );
    const subscribers = new Map<string, number>();
    for (const c of clients)
      if (c.plan) subscribers.set(c.plan._id, (subscribers.get(c.plan._id) ?? 0) + 1);
    return {
      features: features.map((f): FeatureControlRow => {
        const counts = { on: 0, limited: 0, locked: 0, off: 0, custom: 0 };
        if (f.audiences.includes('workspace'))
          for (const c of clients) {
            const r = c.rules[f.key]!;
            if (r.access !== 'on') counts[r.access]++;
            else if (r.limits.length || r.allow) counts.limited++;
            else counts.on++;
            if (readRule(c.own[f.key])) counts.custom++;
          }
        return {
          key: f.key,
          label: f.label,
          builtInLabel: BUILT_IN.has(f.key) ? BUILT_IN.get(f.key)!.label : null,
          description: f.description,
          module: featureModule(f),
          audiences: f.audiences,
          builtIn: f.builtIn,
          archived: !!f.archivedAt,
          enforcement: f.enforcement,
          rollout: f.rollout,
          defaultAccess: f.defaultAccess ?? 'on',
          emergency: emergency.get(f.key) ?? null,
          hidden: !!f.hidden,
          mandatory: !!f.mandatory,
          order: f.order ?? null,
          plans: plans.flatMap((p) => {
            const r = readRule(p.rules?.[f.key]);
            return r
              ? [{ planId: p._id, name: p.name, access: r.access, limits: r.limits.length }]
              : [];
          }),
          clients: counts,
          narrowedIn: narrowed.get(f.key)?.size ?? 0,
          people30Days: f.usersLast30Days,
          uses30Days: f.usesLast30Days,
          lastChange: last.get(f.key) ?? null,
        };
      }),
      plans: plans.map((p) => ({
        planId: p._id,
        name: p.name,
        audience: p.audience ?? 'workspace',
        subscribers: subscribers.get(p._id) ?? 0,
      })),
      clients: clients.map((c) => ({
        tenantId: c.tenantId,
        name: c.name,
        planName: c.plan?.name ?? null,
      })),
    };
  }

  async detail(ctx: TenantContext, key: string): Promise<FeatureControlDetail> {
    const view = await this.view(ctx);
    const feature = view.features.find((f) => f.key === key);
    if (!feature) throw notFound('Feature');
    const [cat, clients, log] = await Promise.all([
      this.engine.catalogue(),
      this.clients(),
      this.db.featureChanges
        .find({ feature: key }, { sort: { at: -1, _id: -1 }, limit: HISTORY })
        .toArray(),
    ]);
    const def = cat.find((f) => f.key === key)!;
    const named = (list: CatalogueEntry[]) => list.map((f) => ({ key: f.key, label: f.label }));
    return {
      feature,
      dependsOn: named(cat.filter((f) => def.dependsOn?.includes(f.key))),
      neededBy: named(cat.filter((f) => f.dependsOn?.includes(key))),
      clients: def.audiences.includes('workspace') ? clients.map((c) => clientRow(def, c)) : [],
      history: log.map((h) => ({
        id: h._id,
        at: h.at.toISOString(),
        byName: h.byName,
        scope: h.scope,
        scopeName: h.scopeName,
        changes: h.changes,
        note: h.note,
      })),
    };
  }

  private plans() {
    return this.db.billingPlans.find({}, { sort: { sortOrder: 1, monthlyPerSeat: 1 } }).toArray();
  }

  /**
   * Every client workspace with its resolved rules, as its owner gets them. Clients on the same
   * plan with nothing of their own share one result, so this stays cheap with many clients.
   */
  private async clients(): Promise<Client[]> {
    const raw = this.db.raw;
    const [cat, plans, tenants, subs, addOns, own] = await Promise.all([
      this.engine.catalogue(),
      this.plans(),
      this.db.tenants
        .find({ kind: { $nin: ['network', 'console'] } } as never, {
          projection: { name: 1 },
          sort: { name: 1 },
        })
        .toArray(),
      raw
        .collection<{
          tenantId: string;
          planId: string | null;
          status: string;
          addOns?: { addOnId: string; quantity: number }[];
        }>('billing_subscriptions')
        .find({}, { projection: { tenantId: 1, planId: 1, status: 1, addOns: 1 } })
        .toArray(),
      this.db.addOns.find({ active: true }).toArray(),
      raw
        .collection<EntitlementOverrideDoc & { tenantId: string }>('entitlement_overrides')
        .find({ by: 'platform', subject: 'workspace' }, { projection: { tenantId: 1, rules: 1 } })
        .toArray(),
    ]);
    const planById = new Map(plans.map((p) => [p._id, p]));
    const fallback =
      plans.find((p) => p.isDefault && p.active && (p.audience ?? 'workspace') === 'workspace') ??
      null;
    const subOf = new Map(subs.map((s) => [s.tenantId, s]));
    const ownOf = new Map(own.map((o) => [o.tenantId, o.rules as Record<string, unknown>]));
    const shared = new Map<string, Record<string, EffectiveRule>>();
    return tenants.map((t) => {
      const sub = subOf.get(t._id);
      const plan =
        (sub?.planId && LIVE.includes(sub.status) && planById.get(sub.planId)) || fallback;
      const extra = (sub?.addOns ?? []).flatMap((a) => {
        const doc = addOns.find((x) => x._id === a.addOnId);
        return doc ? [{ rules: doc.rules ?? {}, quantity: a.quantity }] : [];
      });
      const mine = ownOf.get(t._id) ?? {};
      const sig = JSON.stringify([plan?._id ?? null, sub?.addOns ?? [], mine]);
      let rules = shared.get(sig);
      if (!rules) {
        rules = resolveAll(cat, {
          plan: plan ? (plan.rules ?? {}) : null,
          addOns: extra,
          platform: [mine],
          workspace: [],
        });
        shared.set(sig, rules);
      }
      return { tenantId: t._id, name: t.name, plan, own: mine, addOns: extra, rules };
    });
  }

  /** Per feature: the workspaces whose owner narrowed it for a role, group or person. */
  private async narrowed(): Promise<Map<string, Set<string>>> {
    const rows = await this.db.raw
      .collection<EntitlementOverrideDoc & { tenantId: string }>('entitlement_overrides')
      .find({ by: 'workspace' }, { projection: { tenantId: 1, rules: 1 } })
      .toArray();
    const out = new Map<string, Set<string>>();
    for (const o of rows)
      for (const key of Object.keys(o.rules ?? {}))
        out.set(key, (out.get(key) ?? new Set()).add(o.tenantId));
    return out;
  }

  private async lastChanges() {
    const rows = await this.db.featureChanges
      .aggregate<{ _id: string; at: Date; byName: string | null }>([
        { $sort: { feature: 1, at: -1 } },
        { $group: { _id: '$feature', at: { $first: '$at' }, byName: { $first: '$byName' } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, { at: r.at.toISOString(), byName: r.byName }]));
  }

  // ─── changing ─────────────────────────────────────────────────────────────

  async bulk(ctx: TenantContext, body: unknown, ip: string | null): Promise<FeatureBulkResult> {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(FeatureBulkSchema, body);
    const cat = await this.engine.catalogue();
    const keys = [...new Set(input.keys)];
    const features = keys.map((k) => {
      const f = cat.find((x) => x.key === k);
      if (!f) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${k}`);
      return f;
    });
    const { target } = input;
    const log: FeatureChangeInput[] = [];
    const touched: string[] = [];

    if (target.kind === 'everyone') {
      const set = Object.fromEntries(
        (['rollout', 'defaultAccess', 'hidden', 'mandatory'] as const)
          .filter((k) => input[k] !== undefined)
          .map((k) => [k, input[k]]),
      );
      for (const f of features) {
        const changes = settingChanges(f, set);
        if (!changes.length) continue;
        await this.saveFeature(ctx, f, set);
        log.push({
          feature: f.key,
          scope: 'feature',
          scopeId: null,
          scopeName: null,
          changes,
          note: input.note,
        });
      }
    } else {
      // Check the new limits against every feature before anything is written.
      if (input.limits)
        await this.admin.cleanRules(
          Object.fromEntries(
            keys.map((k) => [k, { access: 'on', limits: input.limits!, allow: null }]),
          ) as FeatureRules,
        );
      const next = (before: Record<string, unknown>) => bulkRules(before, input);
      const label = (k: string) => cat.find((f) => f.key === k)?.label ?? k;
      const ids = [...new Set(target.ids)];
      if (target.kind === 'plans') {
        const plans = await this.db.billingPlans.find({ _id: { $in: ids } }).toArray();
        if (plans.length !== ids.length) throw notFound('Plan');
        for (const p of plans) {
          const before = p.rules ?? {};
          const rules = next(before);
          const changes = AllocationHistory.diff(before, rules, label);
          if (!changes.length) continue;
          await this.db.billingPlans.updateOne(
            { _id: p._id },
            { $set: { rules, updatedAt: new Date(), updatedBy: ctx.userId } },
          );
          touched.push(p.name);
          log.push(
            ...ruleChanges(changes, {
              scope: 'plan',
              scopeId: p._id,
              scopeName: p.name,
              note: input.note,
            }),
          );
        }
      } else {
        const clients = [];
        for (const id of ids) clients.push(await this.admin.client(id));
        for (const c of clients) {
          const prev = await this.db.for(c._id).entitlement_overrides.findOne({
            subject: 'workspace',
            subjectId: null,
            by: 'platform',
          });
          const before = (prev?.rules ?? {}) as Record<string, unknown>;
          const rules = next(before);
          const changes = AllocationHistory.diff(before, rules, label);
          if (!changes.length) continue;
          const note = input.note || (prev?.note ?? '');
          await this.admin.writeOverride(ctx, c._id, 'workspace', null, 'platform', rules, note);
          // The client's own log says what SampConnect changed, like any other allocation.
          await this.history.record({
            ctx,
            tenantId: c._id,
            by: 'sampconnect',
            subject: 'workspace',
            subjectId: null,
            changes,
            note: input.note,
            ip,
          });
          touched.push(c.name);
          log.push(
            ...ruleChanges(changes, {
              scope: 'client',
              scopeId: c._id,
              scopeName: c.name,
              note: input.note,
            }),
          );
        }
      }
    }

    await this.record(ctx, log, {
      target: target.kind,
      label:
        features.length === 1
          ? features[0]!.label
          : `${features.length} features${touched.length === 1 ? `, ${touched[0]}` : ''}`,
      appliedTo: touched,
      note: input.note,
      ip,
    });
    return { changed: log.length, view: await this.view(ctx) };
  }

  /**
   * Many features' own settings at once, each with its own values: publishing a draft or going
   * back to a saved version (docs/configuration.md). The same checks, history and audit as
   * changing them by hand, and one live update instead of one per feature.
   */
  async applySettings(
    ctx: TenantContext,
    list: { key: string; settings: FeatureSettingsInput }[],
    note: string,
    ip: string | null,
  ): Promise<void> {
    await this.operators.assert(ctx, 'billing.manage');
    const cat = new Map((await this.engine.catalogue()).map((f) => [f.key, f]));
    const work = list.map(({ key, settings }) => {
      const f = cat.get(key);
      if (!f) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${key}`);
      const next = parse(FeatureSettingsSchema, settings);
      const now = f as unknown as Record<string, unknown>;
      const set = Object.fromEntries(
        Object.entries(next).filter(([k, v]) => v !== undefined && v !== (now[k] ?? null)),
      );
      return { f, set, changes: settingChanges(f, set) };
    });
    const log: FeatureChangeInput[] = [];
    for (const { f, set, changes } of work) {
      if (!changes.length) continue;
      await this.saveFeature(ctx, f, set);
      log.push({ feature: f.key, scope: 'feature', scopeId: null, scopeName: null, changes, note });
    }
    await this.record(ctx, log, {
      target: 'everyone',
      label: log.length === 1 ? cat.get(log[0]!.feature)!.label : `${log.length} features`,
      appliedTo: [],
      note,
      ip,
    });
  }

  private async record(
    ctx: TenantContext,
    log: FeatureChangeInput[],
    e: {
      target: FeatureBulkRequest['target']['kind'];
      label: string;
      appliedTo: string[];
      note: string;
      ip: string | null;
    },
  ) {
    if (!log.length) return;
    await logFeatureChanges(this.db, ctx, log);
    await this.audit.record({
      ctx,
      action: 'platform.features_bulk_changed',
      target: { type: 'features', id: e.target, label: e.label },
      metadata: {
        target: e.target,
        appliedTo: e.appliedTo.slice(0, 50),
        note: e.note,
        changes: log
          .slice(0, 100)
          .map((c) => ({ feature: c.feature, where: c.scopeName, changes: c.changes })),
      },
      ip: e.ip,
    });
    await this.engine.bump(e.target === 'everyone' ? 'catalogue' : 'plan');
  }

  /**
   * The global emergency switch (docs/console-control.md): off for every organization at once, on
   * their next request, whatever plans and client rules say. Those are not touched, so switching
   * back on brings back exactly what each client had. Nothing people made is deleted.
   */
  async emergency(
    ctx: TenantContext,
    body: unknown,
    ip: string | null,
  ): Promise<FeatureControlView> {
    await this.operators.assert(ctx, 'billing.manage');
    const input = parse(EmergencySwitchSchema, body);
    const cat = await this.engine.catalogue();
    const features = [...new Set(input.keys)].map((k) => {
      const f = cat.find((x) => x.key === k);
      if (!f) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${k}`);
      return f;
    });
    const change = features.filter((f) => !!f.emergencyOwn !== input.off);
    if (!change.length) return this.view(ctx);
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const now = new Date();
    const emergency = input.off
      ? {
          at: now,
          by: ctx.userId,
          byName: me?.displayName ?? 'Console Admin',
          reason: input.reason,
        }
      : null;
    for (const f of change)
      await this.db.featureCatalogue.updateOne(
        { _id: f.key },
        {
          $set: { emergency, updatedAt: now, updatedBy: ctx.userId },
          $setOnInsert: { custom: false, rollout: 'live', addOnPrice: null, createdAt: now },
        },
        { upsert: true },
      );
    await this.engine.bump('catalogue');
    // Calls already running on it end too; new ones are refused above.
    const callsEnded = input.off
      ? await this.calls.endLive({ features: change.map((f) => f.key) })
      : 0;
    const state = (off: boolean) => (off ? 'Off everywhere (emergency)' : 'As set before');
    const changes = [
      { field: 'Emergency switch', before: state(!input.off), after: state(input.off) },
    ];
    await logFeatureChanges(
      this.db,
      ctx,
      change.map((f) => ({
        feature: f.key,
        scope: 'feature' as const,
        scopeId: null,
        scopeName: null,
        changes,
        note: input.reason,
      })),
    );
    await this.audit.record({
      ctx,
      action: input.off ? 'platform.features_emergency_off' : 'platform.features_emergency_on',
      target: {
        type: 'features',
        id: change.length === 1 ? change[0]!.key : 'several',
        label: change
          .map((f) => f.label)
          .join(', ')
          .slice(0, 300),
      },
      metadata: {
        reason: input.reason,
        fields: change.map((f) => ({
          field: f.key,
          label: f.label,
          before: state(!input.off),
          after: state(input.off),
        })),
        callsEnded,
      },
      ip,
    });
    return this.view(ctx);
  }

  /** The order of a module's features on the dashboard, in plans and on people's plan pages. */
  async reorder(ctx: TenantContext, body: unknown, ip: string | null): Promise<FeatureControlView> {
    await this.operators.assert(ctx, 'billing.manage');
    const keys = [...new Set(parse(FeatureOrderSchema, body).keys)];
    const cat = await this.engine.catalogue();
    const features = keys.map((k) => {
      const f = cat.find((x) => x.key === k);
      if (!f) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${k}`);
      return f;
    });
    const module = featureModule(features[0]!);
    if (features.some((f) => featureModule(f) !== module))
      throw new AppError('VALIDATION_FAILED', 'Reorder the features of one module at a time.');
    const log: FeatureChangeInput[] = [];
    for (const [i, f] of features.entries()) {
      const changes = settingChanges(f, { order: i });
      if (!changes.length) continue;
      await this.saveFeature(ctx, f, { order: i });
      log.push({ feature: f.key, scope: 'feature', scopeId: null, scopeName: null, changes });
    }
    if (log.length) {
      await logFeatureChanges(this.db, ctx, log);
      await this.audit.record({
        ctx,
        action: 'platform.features_reordered',
        target: { type: 'features', id: module, label: featureModuleLabel(module) },
        metadata: { order: keys },
        ip,
      });
      await this.engine.bump('catalogue');
    }
    return this.view(ctx);
  }

  private async saveFeature(ctx: TenantContext, f: CatalogueEntry, set: Record<string, unknown>) {
    const now = new Date();
    await this.db.featureCatalogue.updateOne(
      { _id: f.key },
      {
        $set: { ...set, updatedAt: now, updatedBy: ctx.userId },
        $setOnInsert: {
          custom: !f.builtIn,
          ...('addOnPrice' in set ? {} : { addOnPrice: null }),
          createdAt: now,
          ...('rollout' in set ? {} : { rollout: 'live' as const }),
        },
      },
      { upsert: true },
    );
  }
}

const FeatureSettingsSchema = FeatureInputSchema.pick({
  label: true,
  description: true,
  rollout: true,
  addOnPrice: true,
  defaultAccess: true,
  hidden: true,
  mandatory: true,
  order: true,
});
export type FeatureSettingsInput = z.input<typeof FeatureSettingsSchema>;

/** A plan's or client's rules after the bulk change; limits and choices not given stay. */
export function bulkRules(
  before: Record<string, unknown>,
  input: Pick<FeatureBulkRequest, 'keys' | 'access' | 'limits'>,
): FeatureRules {
  const out = { ...before } as FeatureRules;
  for (const k of input.keys) {
    if (input.access === null) {
      delete out[k];
      continue;
    }
    const was = readRule(before[k]);
    out[k] = {
      access: input.access ?? was?.access ?? 'on',
      limits: (input.limits as FeatureRule['limits'] | undefined) ?? was?.limits ?? [],
      allow: was?.allow ?? null,
    } satisfies FeatureRule;
  }
  return out;
}

/** One client's result and where it comes from, most decisive first. */
function clientRow(f: CatalogueEntry, c: Client): FeatureClientRow {
  const r = c.rules[f.key]!;
  const plan = readRule(c.plan?.rules?.[f.key]);
  const added = c.addOns.some((a) => readRule(a.rules[f.key])?.access === 'on');
  return {
    tenantId: c.tenantId,
    name: c.name,
    planName: c.plan?.name ?? null,
    access: r.access,
    limits: r.limits.length,
    from:
      r.reason === 'rollout'
        ? 'everywhere'
        : r.reason === 'dependency'
          ? 'dependency'
          : readRule(c.own[f.key])
            ? 'client'
            : added
              ? 'add-on'
              : plan
                ? 'plan'
                : 'default',
  };
}
