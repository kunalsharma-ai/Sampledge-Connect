import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  BUILT_IN_FEATURES,
  CONFIG_PARTS,
  CONFIG_PART_INFO,
  ConfigDraftAddSchema,
  ConfigPreviewQuerySchema,
  MAX_CONFIG_VERSIONS,
  NAV_SECTIONS,
  PublishConfigSchema,
  RestoreConfigSchema,
  SaveConfigVersionSchema,
  navSection,
  previewMenu,
  ruleWords,
  type ConfigCompare,
  type ConfigDraft,
  type ConfigDraftItem,
  type ConfigPart,
  type ConfigPreview,
  type ConfigVersion,
  type ConfigVersionReason,
  type ConfigView,
  type PlanAudience,
  type SectionSetting,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { ConfigDraftDoc, ConfigVersionDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { EntitlementsAdminService } from '../entitlements/entitlements-admin.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { bulkRules, FeatureControlService } from '../entitlements/feature-control.service.js';
import { resolveAll, type EffectiveRule, type RuleLayers } from '../entitlements/resolve.js';
import { HealthAlertsService } from '../health/health-alerts.service.js';
import { PermissionPolicy } from '../platform/permission-policy.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { PlatformService } from '../platform/platform.service.js';
import { workspaceSignupPolicy } from '../platform/signup-policy.js';
import { ContentPolicyService } from '../posts/content-policy.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { withLock } from '../redis/lock.js';
import { REDIS } from '../redis/redis.module.js';
import { withSafetyDefaults } from '../safety/engine/defaults.js';
import { StorageQuotaService } from '../storage/storage-quota.service.js';
import {
  changesBetween,
  cleanPlanRules,
  restored,
  sameConfig,
  stampOf,
  withPlan,
  type ConfigState,
  type FeatureState,
  type MenuRow,
  type PlanState,
} from './config-state.js';

const DRAFT_PARTS = ['plans', 'features', 'menus'] as const;
type DraftValue = PlanState | FeatureState | MenuRow[];

/**
 * Drafts, preview, saved versions and rollback of the console's settings
 * (docs/configuration.md). Publishing and restoring go through the same services as saving
 * each page by hand, so their permission checks, validation, history and live updates apply.
 */
@Injectable()
export class SystemConfigService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly engine: EntitlementsService,
    private readonly plans: EntitlementsAdminService,
    private readonly features: FeatureControlService,
    private readonly content: ContentPolicyService,
    private readonly storage: StorageQuotaService,
    private readonly platform: PlatformService,
    private readonly alerts: HealthAlertsService,
    private readonly permissions: PermissionPolicy,
  ) {}

  private get drafts() {
    return this.db.raw.collection<ConfigDraftDoc>('platform_config_drafts');
  }
  private get versions() {
    return this.db.raw.collection<ConfigVersionDoc>('platform_config_versions');
  }

  // ── reading ───────────────────────────────────────────────────────────────

  /** The settings now. Only what is listed here is ever saved: no secrets, people or clients. */
  private async live(): Promise<ConfigState> {
    const [
      catalogue,
      archivedRows,
      plans,
      menus,
      content,
      storage,
      signup,
      healthAlerts,
      permissions,
      safety,
    ] = await Promise.all([
      this.engine.catalogue(),
      this.db.featureCatalogue
        .find({ archivedAt: { $ne: null } } as never, { projection: { _id: 1 } })
        .toArray(),
      this.db.billingPlans.find({}, { sort: { sortOrder: 1, monthlyPerSeat: 1 } }).toArray(),
      this.db.sectionLayout.find({ tenantId: { $exists: false } }).toArray(),
      this.content.get(),
      this.storage.defaults(),
      workspaceSignupPolicy(this.db, this.cfg),
      this.alerts.settings(),
      this.permissions.platformDefault(),
      this.db.platformSettings.findOne({ _id: 'safety' }),
    ]);
    // An archived feature is off until it is brought back on its own page.
    const archived = new Set(archivedRows.map((r) => r._id));
    const menu = new Map(menus.map((r) => [r.sectionId ?? r._id, r]));
    const { retention: _never, ...contentRules } = content;
    return {
      plans: Object.fromEntries(
        plans.map((p): [string, PlanState] => [
          p._id,
          {
            name: p.name,
            audience: p.audience ?? 'workspace',
            isDefault: !!p.isDefault,
            highlight: p.highlight ?? null,
            color: p.color ?? null,
            rules: cleanPlanRules(p.rules),
          },
        ]),
      ),
      features: Object.fromEntries(
        catalogue
          .filter((f) => !archived.has(f.key))
          .map((f): [string, FeatureState] => [
            f.key,
            {
              label: f.label,
              description: f.description,
              rollout: f.rollout,
              addOnPrice: f.addOnPrice,
              defaultAccess: f.defaultAccess ?? 'on',
              hidden: !!f.hidden,
              mandatory: !!f.mandatory,
              order: f.order ?? null,
            },
          ]),
      ),
      menus: NAV_SECTIONS.map((s) => {
        const r = menu.get(s.id);
        return {
          id: s.id,
          label: r?.label ?? null,
          order: r?.order ?? null,
          hidden: !!r?.hidden && !s.required,
        };
      }),
      content: contentRules,
      storage: { ...storage },
      signup: { workspaceSignup: signup.open },
      healthAlerts: { ...healthAlerts },
      permissions: { ...permissions },
      safety: { ...withSafetyDefaults(safety?.safety) },
    };
  }

  async view(ctx: TenantContext): Promise<ConfigView> {
    await this.admins.assert(ctx, 'overview.view');
    const [canDraft, docs] = await Promise.all([
      this.admins.can(ctx, 'billing.manage'),
      this.versions
        .find({}, { projection: { state: 0 } })
        .sort({ at: -1 })
        .toArray(),
    ]);
    return {
      draft: canDraft ? await this.draft() : null,
      versions: docs.map(versionOf),
    };
  }

  // ── draft ─────────────────────────────────────────────────────────────────

  private async draft(live?: ConfigState, docs?: ConfigDraftDoc[]): Promise<ConfigDraft> {
    const now = live ?? (await this.live());
    const rows = docs ?? (await this.drafts.find().sort({ at: 1 }).toArray());
    return {
      items: rows.map((d): ConfigDraftItem => {
        const current = valueOf(now, d.part, d.key);
        const one = current ? changesBetween(now, withDraft(now, [d]), [d.part]) : [];
        const mine = one.find((c) => c.key === d.key || d.part === 'menus');
        return {
          id: d._id,
          part: d.part,
          key: d.key,
          label: mine?.label ?? d.label,
          fields: mine?.fields ?? [],
          gone: !current,
          conflict: !!current && !!mine && !sameConfig(current, d.before),
          at: d.at.toISOString(),
          byName: d.byName,
          ...(d.part === 'plans' ? { plan: d.after as PlanState } : {}),
          ...(d.part === 'menus' ? { menu: d.after as MenuRow[] } : {}),
        };
      }),
      stamp: draftStamp(now, rows),
    };
  }

  /** The same change as saving the page, kept for later. Checked now, so publishing works. */
  async addToDraft(ctx: TenantContext, body: unknown, ip: string | null): Promise<ConfigDraft> {
    await this.admins.assert(ctx, 'billing.manage');
    const input = parse(ConfigDraftAddSchema, body);
    const live = await this.live();
    const waiting = new Map((await this.drafts.find().toArray()).map((d) => [d._id, d]));
    /** On top of what is already in the draft, so changes add up. */
    const base = <T extends DraftValue>(part: ConfigDraftDoc['part'], key: string, now: T): T =>
      (waiting.get(`${part}:${key}`)?.after as T | undefined) ?? now;
    const next: { part: ConfigDraftDoc['part']; key: string; label: string; after: DraftValue }[] =
      [];

    if (input.kind === 'plan') {
      const now = live.plans[input.planId];
      if (!now) throw notFound('Plan');
      await this.plans.cleanRules(input.body.rules);
      next.push({
        part: 'plans',
        key: input.planId,
        label: now.name,
        after: { ...input.body, name: now.name, rules: cleanPlanRules(input.body.rules) },
      });
    } else if (input.kind === 'features') {
      const { target, keys } = input.body;
      for (const k of keys)
        if (!live.features[k]) throw new AppError('VALIDATION_FAILED', `Unknown feature: ${k}`);
      if (target.kind === 'clients')
        throw new AppError(
          'VALIDATION_FAILED',
          'The draft is for changes to everyone or to plans. Save changes for chosen clients straight away.',
        );
      if (target.kind === 'everyone')
        for (const key of new Set(keys)) {
          const was = base('features', key, live.features[key]!);
          const { rollout, defaultAccess, hidden, mandatory } = input.body;
          next.push({
            part: 'features',
            key,
            label: was.label,
            after: {
              ...was,
              ...(rollout !== undefined ? { rollout } : {}),
              ...(hidden !== undefined ? { hidden } : {}),
              ...(mandatory !== undefined ? { mandatory } : {}),
              ...(defaultAccess !== undefined
                ? { defaultAccess: defaultAccess ?? builtInAccess(key) }
                : {}),
            },
          });
        }
      else
        for (const id of new Set(target.ids)) {
          const now = live.plans[id];
          if (!now) throw notFound('Plan');
          const was = base('plans', id, now);
          const rules = bulkRules(was.rules, input.body);
          await this.plans.cleanRules(rules);
          next.push({ part: 'plans', key: id, label: now.name, after: { ...was, rules } });
        }
    } else {
      const sent = new Map(input.body.sections.map((s) => [s.id, s]));
      for (const s of sent.values()) {
        const def = navSection(s.id);
        if (!def || (s.hidden && def.required))
          throw new AppError('VALIDATION_FAILED', `${def?.label ?? s.id} can’t be set like that.`);
      }
      next.push({
        part: 'menus',
        key: 'all',
        label: 'Menu for everyone',
        after: live.menus.map((r): MenuRow => {
          const s = sent.get(r.id);
          if (!s) return r;
          const label = s.label && s.label !== navSection(r.id)!.label ? s.label : null;
          return { id: r.id, label, order: s.order, hidden: s.hidden };
        }),
      });
    }

    const byName = await this.nameOf(ctx);
    const changed: string[] = [];
    for (const n of next) {
      const _id = `${n.part}:${n.key}`;
      const before = valueOf(live, n.part, n.key);
      // Back to what is live: nothing to publish.
      if (sameConfig(before, n.after)) {
        await this.drafts.deleteOne({ _id });
        continue;
      }
      changed.push(n.label);
      // An unanswered conflict stays one: what the first change was based on is kept.
      const kept = waiting.get(_id)?.before;
      await this.drafts.replaceOne(
        { _id },
        { ...n, before: kept ?? before, at: new Date(), byId: ctx.userId, byName },
        { upsert: true },
      );
    }
    if (changed.length)
      await this.audit.record({
        ctx,
        action: 'platform.system_config_drafted',
        target: { type: 'config', id: 'draft', label: summary(changed) },
        metadata: { settings: changed.slice(0, 100) },
        ip,
      });
    this.changed();
    return this.draft(live);
  }

  async keepDraft(ctx: TenantContext, id: string): Promise<ConfigDraft> {
    await this.admins.assert(ctx, 'billing.manage');
    const doc = await this.drafts.findOne({ _id: id });
    const live = await this.live();
    const now = doc && valueOf(live, doc.part, doc.key);
    if (!now) throw notFound('Change');
    await this.drafts.updateOne({ _id: id }, { $set: { before: now } });
    this.changed();
    return this.draft(live);
  }

  async removeDraft(ctx: TenantContext, id: string | null, ip: string | null) {
    await this.admins.assert(ctx, 'billing.manage');
    const docs = await this.drafts.find(id ? { _id: id } : {}).toArray();
    if (id && !docs.length) throw notFound('Change');
    if (docs.length) {
      await this.drafts.deleteMany({ _id: { $in: docs.map((d) => d._id) } });
      const labels = docs.map((d) => d.label);
      await this.audit.record({
        ctx,
        action: 'platform.system_config_draft_removed',
        target: { type: 'config', id: 'draft', label: summary(labels) },
        metadata: { settings: labels.slice(0, 100) },
        ip,
      });
      this.changed();
    }
    return this.draft();
  }

  async publish(ctx: TenantContext, body: unknown, ip: string | null): Promise<ConfigView> {
    await this.admins.assert(ctx, 'billing.manage');
    const input = parse(PublishConfigSchema, body);
    await this.locked(async () => {
      const live = await this.live();
      const docs = await this.drafts.find().sort({ at: 1 }).toArray();
      if (!docs.length) throw new AppError('CONFLICT', 'The draft is empty');
      const draft = await this.draft(live, docs);
      if (draft.stamp !== input.stamp) throw moved();
      if (draft.items.some((i) => i.conflict || i.gone))
        throw new AppError(
          'CONFLICT',
          'Some settings changed after they were drafted. Keep or remove those first.',
        );
      const next = withDraft(live, docs);
      const changes = changesBetween(live, next, DRAFT_PARTS);
      if (changes.length) {
        await this.keep(ctx, live, 'publish', `Before publishing ${summary(labels(changes))}`);
        await this.apply(ctx, live, next, DRAFT_PARTS, input.note, ip);
      }
      await this.drafts.deleteMany({ _id: { $in: docs.map((d) => d._id) } });
      await this.audit.record({
        ctx,
        action: 'platform.system_config_published',
        target: { type: 'config', id: 'draft', label: summary(labels(changes)) },
        metadata: { note: input.note, changes: changes.slice(0, 100) },
        ip,
      });
    });
    this.changed();
    return this.view(ctx);
  }

  // ── versions ──────────────────────────────────────────────────────────────

  async saveVersion(ctx: TenantContext, body: unknown, ip: string | null): Promise<ConfigView> {
    await this.admins.assert(ctx, 'system.manage');
    const { name } = parse(SaveConfigVersionSchema, body);
    const id = await this.keep(ctx, await this.live(), 'manual', name);
    await this.audit.record({
      ctx,
      action: 'platform.system_config_saved',
      target: { type: 'config', id, label: name },
      ip,
    });
    this.changed();
    return this.view(ctx);
  }

  async deleteVersion(ctx: TenantContext, id: string, ip: string | null): Promise<ConfigView> {
    await this.admins.assert(ctx, 'system.manage');
    const doc = await this.versions.findOneAndDelete({ _id: id }, { projection: { state: 0 } });
    if (!doc) throw notFound('Version');
    await this.audit.record({
      ctx,
      action: 'platform.system_config_deleted',
      target: { type: 'config', id, label: doc.name },
      metadata: { reason: doc.reason, savedAt: doc.at },
      ip,
    });
    this.changed();
    return this.view(ctx);
  }

  async compare(ctx: TenantContext, id: string): Promise<ConfigCompare> {
    await this.admins.assert(ctx, 'overview.view');
    const doc = await this.version(id);
    const live = await this.live();
    const { state, missing } = restored(live, doc.state, CONFIG_PARTS);
    const parts = await Promise.all(
      CONFIG_PARTS.map(async (part) => {
        const allowed = await this.admins.can(ctx, CONFIG_PART_INFO[part].needs);
        return {
          part,
          allowed,
          changes: allowed ? changesBetween(live, state, [part]) : [],
          missing: allowed ? (missing[part] ?? []) : [],
        };
      }),
    );
    return { version: versionOf(doc), stamp: stampOf(live), parts };
  }

  async restore(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<ConfigView> {
    await this.admins.assert(ctx, 'overview.view');
    const input = parse(RestoreConfigSchema, body);
    // Every part is checked before anything changes; its own service checks again.
    for (const part of input.parts) {
      const info = CONFIG_PART_INFO[part];
      if (!info.restorable)
        throw new AppError(
          'VALIDATION_FAILED',
          `${info.label} can only be changed on its own page.`,
        );
      await this.admins.assert(ctx, info.needs);
    }
    const doc = await this.version(id);
    await this.locked(async () => {
      const live = await this.live();
      if (stampOf(live) !== input.stamp) throw moved();
      const { state } = restored(live, doc.state, input.parts);
      const changes = changesBetween(live, state, input.parts);
      if (!changes.length)
        throw new AppError('CONFLICT', 'These settings are already as they were then.');
      await this.keep(ctx, live, 'restore', `Before going back to “${doc.name}”`.slice(0, 120));
      await this.apply(
        ctx,
        live,
        state,
        input.parts,
        input.note || `Went back to “${doc.name}”`.slice(0, 200),
        ip,
      );
      await this.audit.record({
        ctx,
        action: 'platform.system_config_restored',
        target: { type: 'config', id, label: doc.name },
        metadata: { parts: input.parts, note: input.note, changes: changes.slice(0, 100) },
        ip,
      });
    });
    this.changed();
    return this.view(ctx);
  }

  private async version(id: string): Promise<ConfigVersionDoc> {
    const doc = await this.versions.findOne({ _id: id });
    if (!doc) throw notFound('Version');
    return doc;
  }

  /** Saves the settings as they are, and makes room by dropping the oldest automatic ones. */
  private async keep(
    ctx: TenantContext,
    state: ConfigState,
    reason: ConfigVersionReason,
    name: string,
  ): Promise<string> {
    const extra = (await this.versions.countDocuments()) - MAX_CONFIG_VERSIONS + 1;
    if (extra > 0) {
      const old = await this.versions
        .find({ reason: { $ne: 'manual' } }, { projection: { _id: 1 } })
        .sort({ at: 1 })
        .limit(extra)
        .toArray();
      if (old.length < extra)
        throw new AppError('CONFLICT', 'Delete a saved version first: there is no room for more.');
      await this.versions.deleteMany({ _id: { $in: old.map((d) => d._id) } });
    }
    const _id = newId();
    await this.versions.insertOne({
      _id,
      name,
      reason,
      state,
      at: new Date(),
      byId: ctx.userId,
      byName: await this.nameOf(ctx),
    });
    return _id;
  }

  /** Makes `next` live, only touching what differs. */
  private async apply(
    ctx: TenantContext,
    live: ConfigState,
    next: ConfigState,
    parts: readonly ConfigPart[],
    note: string,
    ip: string | null,
  ): Promise<void> {
    const differs = (part: ConfigPart) =>
      parts.includes(part) && !sameConfig(live[part], next[part]);
    if (differs('features'))
      await this.features.applySettings(
        ctx,
        Object.entries(next.features)
          .filter(([key, f]) => !sameConfig(f, live.features[key]))
          .map(([key, settings]) => ({ key, settings })),
        note,
        ip,
      );
    if (differs('plans'))
      for (const [id, { name: _name, ...plan }] of Object.entries(next.plans))
        if (!sameConfig(next.plans[id], live.plans[id]))
          await this.plans.setPlanEntitlements(ctx, id, plan, ip);
    if (differs('menus')) await this.plans.saveSectionLayout(ctx, { sections: next.menus }, ip);
    if (differs('content')) {
      const { retention } = await this.content.get();
      await this.content.set(ctx, { ...next.content, retention }, ip);
    }
    if (differs('storage')) {
      await this.admins.assert(ctx, 'orgs.manage');
      const d = await this.storage.setDefaults(next.storage, ctx.userId);
      await this.storage.invalidate(null);
      await this.audit.record({
        ctx,
        action: 'platform.storage_defaults_changed',
        metadata: { ...d },
        ip,
      });
      this.realtime.toPlatform('platform:changed', { area: 'storage' });
    }
    if (differs('signup')) await this.platform.setSignupPolicy(ctx, next.signup, ip);
    if (differs('healthAlerts')) await this.alerts.set(ctx, next.healthAlerts, ip);
  }

  // ── preview ───────────────────────────────────────────────────────────────

  /** The menu and features one workspace role or personal plan has now, and would have. */
  async preview(ctx: TenantContext, q: unknown): Promise<ConfigPreview> {
    await this.admins.assert(ctx, 'billing.manage');
    const query = parse(ConfigPreviewQuerySchema, q);
    const live = await this.live();
    let next: ConfigState;
    if (query.versionId) {
      const doc = await this.version(query.versionId);
      const wanted = query.parts?.split(',');
      next = restored(
        live,
        doc.state,
        DRAFT_PARTS.filter((p) => !wanted || wanted.includes(p)),
      ).state;
    } else next = withDraft(live, await this.drafts.find().sort({ at: 1 }).toArray());

    const active = new Set(
      (await this.db.billingPlans.find({ active: true }, { projection: { _id: 1 } }).toArray()).map(
        (p) => p._id,
      ),
    );
    let name: string;
    let audience: PlanAudience;
    let planId: string | null = null;
    let addOns: RuleLayers['addOns'] = [];
    let platform: Record<string, unknown>[] = [];
    let role: Record<string, unknown> | null = null;
    let own = new Map<string, SectionSetting>();
    if (query.tenantId) {
      const t = await this.plans.client(query.tenantId);
      name = t.name;
      audience = 'workspace';
      const src = await this.engine.planFor(t._id, 'none');
      // Without a plan of its own it follows whichever plan is the default.
      planId = src.source === 'workspace' ? (src.plan?._id ?? null) : null;
      addOns = src.addOns;
      const [overrides, rows] = await Promise.all([
        this.db.for(t._id).entitlement_overrides.find({}).toArray(),
        this.db.sectionLayout.find({ tenantId: t._id }).toArray(),
      ]);
      platform = overrides
        .filter((o) => o.by === 'platform' && o.subject === 'workspace')
        .map((o) => o.rules as Record<string, unknown>);
      if (query.role !== 'owner')
        role =
          (overrides.find(
            (o) => o.by === 'workspace' && o.subject === 'role' && o.subjectId === query.role,
          )?.rules as Record<string, unknown> | undefined) ?? null;
      own = new Map(
        rows.map((r) => [
          r.sectionId ?? r._id,
          { label: r.label, order: r.order, hidden: r.hidden },
        ]),
      );
    } else {
      const plan = live.plans[query.planId!];
      if (!plan) throw notFound('Plan');
      name = plan.name;
      audience = 'personal';
      planId = query.planId!;
    }

    const catalogue = await this.engine.catalogue();
    const see = (state: ConfigState) => {
      const id =
        planId ??
        Object.keys(state.plans).find(
          (k) =>
            active.has(k) && state.plans[k]!.isDefault && state.plans[k]!.audience === audience,
        ) ??
        null;
      const plan = id ? (state.plans[id] ?? null) : null;
      const rules = resolveAll(
        catalogue.map((f) => ({ ...f, ...state.features[f.key] })),
        {
          plan: plan?.rules ?? null,
          addOns,
          platform,
          workspace: [],
          distribution: role ? { role, groups: [], member: null } : null,
        },
      );
      return {
        plan: plan?.name ?? null,
        rules,
        menu: previewMenu(
          rules,
          Object.fromEntries(state.menus.map((r) => [r.id, own.get(r.id) ?? r])),
        ),
      };
    };
    const before = see(live);
    const after = see(next);
    return {
      name,
      role: query.tenantId ? query.role : null,
      audience,
      plan: { before: before.plan, after: after.plan },
      menu: { before: before.menu, after: after.menu },
      features: catalogue
        .filter((f) => f.audiences.includes(audience))
        .flatMap((f): ConfigPreview['features'] => {
          const [b, a] = [before.rules[f.key]!, after.rules[f.key]!];
          const [was, will] = [accessWords(b), accessWords(a)];
          if (was === will) return [];
          const [had, has] = [usable(b), usable(a)];
          return [
            {
              key: f.key,
              label: next.features[f.key]?.label ?? f.label,
              before: was,
              after: will,
              effect: had === has ? 'changed' : has ? 'gained' : 'lost',
            },
          ];
        }),
    };
  }

  // ── small helpers ─────────────────────────────────────────────────────────

  /** One publish or restore at a time, whichever server it runs on. */
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    return withLock(this.redis, `lock:${this.db.raw.databaseName}:platform-config`, fn, {
      ttlMs: 120_000,
      waitMs: 10_000,
    });
  }

  private changed() {
    this.realtime.toPlatform('platform:changed', { area: 'system' });
  }

  private async nameOf(ctx: TenantContext): Promise<string | null> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? null;
  }
}

const moved = () =>
  new AppError('CONFLICT', 'The settings changed since you opened this. Look again, then confirm.');

const labels = (changes: { label: string }[]) => changes.map((c) => c.label);
/** "Pro", "Pro and Vault", "Pro and 4 more". */
const summary = (names: string[]) =>
  names.length < 3
    ? names.join(' and ') || 'no changes'
    : `${names[0]} and ${names.length - 1} more`;

const versionOf = (d: Omit<ConfigVersionDoc, 'state'>): ConfigVersion => ({
  id: d._id,
  name: d.name,
  reason: d.reason,
  at: d.at.toISOString(),
  byName: d.byName,
});

const builtInAccess = (key: string) =>
  BUILT_IN_FEATURES.find((f) => f.key === key)?.defaultAccess ?? 'on';

function valueOf(s: ConfigState, part: ConfigDraftDoc['part'], key: string): DraftValue | null {
  return part === 'menus' ? s.menus : (s[part][key] ?? null);
}

function withDraft(live: ConfigState, docs: ConfigDraftDoc[]): ConfigState {
  const out: ConfigState = { ...live, features: { ...live.features } };
  for (const d of docs) {
    if (!valueOf(live, d.part, d.key)) continue;
    if (d.part === 'plans')
      out.plans = withPlan(out.plans, d.key, {
        ...(d.after as PlanState),
        name: live.plans[d.key]!.name,
      });
    else if (d.part === 'features') out.features[d.key] = d.after as FeatureState;
    else out.menus = d.after as MenuRow[];
  }
  return out;
}

const draftStamp = (live: ConfigState, docs: ConfigDraftDoc[]) =>
  stampOf([
    live.plans,
    live.features,
    live.menus,
    docs.map((d) => [d._id, d.before, d.after] as unknown[]),
  ]);

const usable = (r: EffectiveRule) => r.access === 'on' && !r.hidden;
const accessWords = (r: EffectiveRule) =>
  `${ruleWords({ access: r.access, limits: r.access === 'on' ? r.limits : [], allow: r.access === 'on' ? r.allow : null })}${r.hidden && r.access === 'on' ? ', hidden' : ''}`;
