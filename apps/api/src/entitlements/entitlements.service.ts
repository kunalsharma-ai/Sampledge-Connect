import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  PANEL_FEATURES,
  avatarSticker,
  BUILT_IN_FEATURES,
  FEATURE_CATEGORIES,
  LIMIT_UNITS,
  PLAN_AUDIENCES,
  type FeatureCategory,
  type FeatureLimit,
  type LimitUnit,
  type LimitUsage,
  type MyEntitlements,
  type PlanAudience,
  type PlanBlockDetails,
  featureModule,
  SUSPENDED_PLAN_FEATURES,
  type CallRights,
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BillingPlanDoc, FeatureCatalogueDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import {
  LIVE_SUBSCRIPTION,
  resolveAll,
  windowFor,
  type CatalogueEntry,
  type EffectiveRule,
  type RuleLayers,
  readRule,
} from './resolve.js';
import { AppSwitches } from '../system/app-switches.service.js';

const TTL_S = 30;
const VERSION_KEY = 'entitlements:ver';
const CATALOGUE_MS = 10_000;
const WARN_AT = 0.8;
/** Counters are kept a while after their window ends, for reports. */
const KEEP_AFTER_MS = 400 * 86_400_000;

export interface PlanSource {
  audience: PlanAudience;
  plan: BillingPlanDoc | null;
  source: MyEntitlements['source'];
  addOns: { rules: Record<string, unknown>; quantity: number }[];
  /** The console suspended the subscription (docs/console-control.md → Subscriptions). */
  suspended?: boolean;
}

/**
 * The entitlement engine (docs/entitlements.md): which features a person has, with which
 * limits, and how much of each limit is used. Rules are cached for 30 seconds per person;
 * any change bumps a version so every API instance recomputes on the next request.
 *
 * With no plan, or a plan that doesn't mention a feature, the feature is on and unlimited.
 */
@Injectable()
export class EntitlementsService {
  private readonly log = new Logger('Entitlements');
  private cat: { at: number; ver: string; list: CatalogueEntry[] } | null = null;
  private readonly lack = new Map<string, { value: boolean; until: number }>();

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly network: NetworkTenant,
    private readonly realtime: RealtimePublisher,
    private readonly switches: AppSwitches,
  ) {}

  // ─── catalogue ────────────────────────────────────────────────────────────

  /** Built-in features with Console Admin changes, plus custom features. */
  async catalogue(): Promise<CatalogueEntry[]> {
    const ver = await this.version();
    if (this.cat && this.cat.ver === ver && Date.now() - this.cat.at < CATALOGUE_MS)
      return this.cat.list;
    // Modules switched off in the Master Console, read with the rest so both are equally fresh.
    const [rows, switchedOff] = await Promise.all([
      this.db.featureCatalogue.find({}).toArray(),
      this.switches.stored(),
    ]);
    const byKey = new Map(rows.map((r) => [r._id, r]));
    const list: CatalogueEntry[] = BUILT_IN_FEATURES.map((f) => {
      const r = byKey.get(f.key);
      return {
        ...f,
        label: r?.label ?? f.label,
        description: r?.description ?? f.description,
        rollout: r?.emergency ? 'off' : (r?.rollout ?? 'live'),
        emergency: r?.emergency
          ? { at: r.emergency.at, byName: r.emergency.byName, reason: r.emergency.reason }
          : null,
        addOnPrice: r?.addOnPrice ?? null,
        defaultAccess: r?.defaultAccess ?? f.defaultAccess,
        hidden: r?.hidden ?? false,
        mandatory: r?.mandatory ?? false,
        order: r?.order ?? null,
      };
    });
    for (const r of rows) if (r.custom) list.push(customEntry(r));
    for (const f of list) {
      f.emergencyOwn = !!f.emergency;
      const off = switchedOff.find((s) => s.key === `module.${featureModule(f)}`);
      if (!off || f.emergency) continue;
      f.emergency = { at: off.at, byName: off.by, reason: off.reason };
      f.rollout = 'off';
    }
    this.cat = { at: Date.now(), ver, list: inModuleOrder(list) };
    return this.cat.list;
  }

  // ─── whose plan ───────────────────────────────────────────────────────────

  async audienceOf(tenantId: string): Promise<PlanAudience> {
    return (await this.network.isNetwork(tenantId)) ? 'personal' : 'workspace';
  }

  /** The plan and add-ons that apply to this person. */
  async planFor(tenantId: string, userId: string): Promise<PlanSource> {
    const audience = await this.audienceOf(tenantId);
    let planId: string | null = null;
    let addOnRefs: { addOnId: string; quantity: number }[] = [];
    let source: MyEntitlements['source'] = 'none';
    let suspended = false;
    if (audience === 'workspace') {
      const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
      if (sub && sub.planId && LIVE_SUBSCRIPTION.includes(sub.status)) {
        planId = sub.planId;
        source = 'workspace';
      }
      addOnRefs = sub?.addOns ?? [];
      suspended = !!sub?.suspended;
    } else {
      const mine = await this.db.for(tenantId).personal_plans.findOne({ userId });
      if (mine?.planId && (!mine.until || mine.until > new Date())) {
        planId = mine.planId;
        source = 'personal';
      }
      addOnRefs = mine?.addOns ?? [];
    }
    let plan = planId ? await this.db.billingPlans.findOne({ _id: planId }) : null;
    if (!plan) {
      plan = await this.defaultPlan(audience);
      source = plan ? 'default' : 'none';
    }
    const addOnDocs = addOnRefs.length
      ? await this.db.addOns
          .find({ _id: { $in: addOnRefs.map((a) => a.addOnId) }, active: true })
          .toArray()
      : [];
    const addOns = addOnDocs.map((a) => ({
      rules: a.rules ?? {},
      quantity: addOnRefs.find((r) => r.addOnId === a._id)?.quantity ?? 1,
    }));
    return { audience, plan, source, addOns, suspended };
  }

  async defaultPlan(audience: PlanAudience): Promise<BillingPlanDoc | null> {
    const filter =
      audience === 'workspace'
        ? { isDefault: true, active: true, audience: { $in: ['workspace', null] } }
        : { isDefault: true, active: true, audience: 'personal' };
    return this.db.billingPlans.findOne(filter as never);
  }

  // ─── rules ────────────────────────────────────────────────────────────────

  private async cachedRules(tenantId: string, userId: string, ver?: string) {
    const key = rulesKey(ver ?? (await this.version()), tenantId, userId);
    const hit = await this.redis.get(key).catch(() => null);
    return hit
      ? (JSON.parse(hit) as { src: CachedSource; rules: Record<string, EffectiveRule> })
      : null;
  }

  /** Every feature's effective rule for this person (cached 30 seconds). */
  async rules(ctx: Pick<TenantContext, 'tenantId' | 'userId' | 'role' | 'context'>) {
    const ver = await this.version();
    // Somebody's own account, opened inside a panel: the same person has other rules outside it.
    const inPanel = ctx.context === 'panel';
    const who = inPanel ? `${ctx.userId}:panel` : ctx.userId;
    const key = rulesKey(ver, ctx.tenantId, who);
    const hit = await this.cachedRules(ctx.tenantId, who, ver);
    if (hit) return hit;
    const src = await this.planFor(ctx.tenantId, ctx.userId);
    const t = this.db.for(ctx.tenantId);
    const overrides = await t.entitlement_overrides.find({}).toArray();
    const pick = (subject: string, subjectId: string | null, by: string) =>
      overrides.find((o) => o.subject === subject && o.subjectId === subjectId && o.by === by)
        ?.rules ?? null;
    // The owner, and super admins with full access, get everything the workspace was given.
    const membership =
      ctx.role === 'owner'
        ? null
        : await t.memberships.findOne({ userId: ctx.userId }, { projection: { adminAccess: 1 } });
    const whole = ctx.role === 'owner' || membership?.adminAccess?.level === 'full';
    const groupIds = whole
      ? []
      : (
          await t.member_groups
            .find({ memberIds: ctx.userId }, { projection: { _id: 1 } })
            .toArray()
        ).map((g) => g._id);
    const layers: RuleLayers = {
      plan: src.plan ? (src.plan.rules ?? {}) : null,
      addOns: src.addOns,
      platform: [
        pick('workspace', null, 'platform'),
        pick('member', ctx.userId, 'platform'),
      ].filter((x): x is Record<string, unknown> => !!x),
      workspace: [],
      distribution: whole
        ? null
        : {
            role: pick('role', ctx.role, 'workspace'),
            groups: overrides
              .filter(
                (o) =>
                  o.by === 'workspace' && o.subject === 'group' && groupIds.includes(o.subjectId!),
              )
              .map((o) => o.rules as Record<string, unknown>),
            member: pick('member', ctx.userId, 'workspace'),
          },
    };
    const rules = resolveAll(await this.catalogue(), layers);
    if (src.suspended)
      for (const [k, r] of Object.entries(rules))
        if (r.access === 'on' && !SUSPENDED_PLAN_FEATURES.includes(k)) {
          r.access = 'locked';
          r.reason = 'plan';
        }
    // Members of MADP's panels, and everybody inside a panel, have a fixed set of features and no
    // plans: the rest, calls first of all, is hidden in the app and refused on the server
    // (docs/panel-network.md).
    if (await this.network.isNetwork(ctx.tenantId)) {
      const panel =
        inPanel ||
        !!(await t.network_profiles.findOne({ userId: ctx.userId }, { projection: { panel: 1 } }))
          ?.panel;
      for (const [k, r] of Object.entries(panel ? rules : {}))
        Object.assign(
          r,
          PANEL_FEATURES.has(k)
            ? { access: 'on', reason: null, hidden: false, limits: [], allow: null }
            : { access: 'off', hidden: true },
        );
    }
    const cached: CachedSource = {
      audience: src.audience,
      source: src.source,
      plan: src.plan
        ? { planId: src.plan._id, name: src.plan.name, color: src.plan.color ?? null }
        : null,
      monthly: src.plan?.monthlyPerSeat ?? 0,
      ...(src.suspended ? { suspended: true } : {}),
    };
    const value = { src: cached, rules };
    await this.redis.set(key, JSON.stringify(value), 'EX', TTL_S).catch(() => undefined);
    return value;
  }

  /**
   * The emergency switch (docs/console-control.md): refuses every route of a module that is
   * switched off everywhere, reading included. Decided on each request, from memory unless the
   * catalogue changed.
   */
  async assertNotStopped(path: string): Promise<void> {
    const off = (await this.catalogue()).filter((f) => f.emergency);
    for (const f of off)
      if ((MODULE_ROUTES[f.key] ?? []).some((p) => path === p || path.startsWith(`${p}/`)))
        throw stopped(f);
  }

  // ─── checking and counting ────────────────────────────────────────────────

  /**
   * An avatar sticker or avatar reaction: Avatar stickers is on (it needs Avatar Studio) and at
   * least one of the sticker's packs is allowed (docs/avatar-studio.md → Admin controls).
   */
  async checkAvatarSticker(ctx: TenantContext, stickerId: string): Promise<void> {
    await this.check(ctx, 'avatar.stickers', { choices: avatarSticker(stickerId)?.packs ?? [] });
  }

  /** Whether a person has a feature at all (limits don't count). */
  async can(
    ctx: Pick<TenantContext, 'tenantId' | 'userId' | 'role'>,
    key: string,
  ): Promise<boolean> {
    return ((await this.rules(ctx)).rules[key]?.access ?? 'on') === 'on';
  }

  /** The same for someone else in a workspace (who may be rung, shown, notified…). */
  async canUser(tenantId: string, userId: string, key: string): Promise<boolean> {
    const hit = await this.cachedRules(tenantId, userId);
    if (hit) return (hit.rules[key]?.access ?? 'on') === 'on';
    const m = await this.db
      .for(tenantId)
      .memberships.findOne({ userId }, { projection: { role: 1 } });
    return this.can({ tenantId, userId, role: m?.role ?? 'member' }, key);
  }

  /** Which of these people have a feature. One cached read each, none when nobody lacks it. */
  async withFeature(
    tenantId: string,
    userIds: readonly string[],
    key: string,
  ): Promise<Set<string>> {
    const ids = [...new Set(userIds)];
    if (!ids.length || !(await this.mayLack(tenantId, key))) return new Set(ids);
    const ok = await Promise.all(ids.map((id) => this.canUser(tenantId, id, key)));
    return new Set(ids.filter((_, i) => ok[i]));
  }

  /**
   * Whether anyone in this workspace could be without a feature. Most features are on for
   * everyone, and presence and receipts ask about every member, so this answers from memory
   * until something about plans changes (30 seconds at most).
   */
  private async mayLack(tenantId: string, key: string): Promise<boolean> {
    const ver = await this.version();
    const id = `${ver}:${tenantId}:${key}`;
    const hit = this.lack.get(id);
    if (hit && hit.until > Date.now()) return hit.value;
    const cat = new Map((await this.catalogue()).map((f) => [f.key, f]));
    const keys = new Set([key]);
    for (const k of keys) for (const d of cat.get(k)?.dependsOn ?? []) keys.add(d);
    const refuses = (rules: Record<string, unknown> | null | undefined) =>
      [...keys].some((k) => (readRule(rules?.[k])?.access ?? 'on') !== 'on');
    let value = [...keys].some((k) => {
      const f = cat.get(k);
      return (
        !!f && (f.rollout === 'off' || f.rollout === 'locked' || (f.defaultAccess ?? 'on') !== 'on')
      );
    });
    if (!value) {
      const src = await this.planFor(tenantId, 'none');
      const paused = src.suspended && [...keys].some((k) => !SUSPENDED_PLAN_FEATURES.includes(k));
      // Personal accounts each have their own plan.
      const plans =
        src.audience === 'personal'
          ? await this.db.billingPlans
              .find({ audience: 'personal' }, { projection: { rules: 1 } })
              .toArray()
          : src.plan
            ? [src.plan]
            : [];
      const overrides = await this.db
        .for(tenantId)
        .entitlement_overrides.find({}, { projection: { rules: 1 } })
        .toArray();
      value =
        !!paused ||
        [...plans, ...overrides].some((x) =>
          refuses(x.rules as Record<string, unknown> | undefined),
        );
    }
    if (this.lack.size > 5000) this.lack.clear();
    this.lack.set(id, { value, until: Date.now() + TTL_S * 1000 });
    return value;
  }

  /** What a person may do in a call of this size (docs/feature-control.md → Calling). */
  async callRights(tenantId: string, userId: string, group: boolean): Promise<CallRights> {
    const [voice, video, screenShare] = await Promise.all(
      [
        group ? 'calls.group_voice' : 'calls.voice',
        group ? 'calls.group_video' : 'calls.video',
        'calls.screen_share',
      ].map((k) => this.canUser(tenantId, userId, k)),
    );
    return { voice: !!voice, video: !!video, screenShare: !!screenShare };
  }

  /** The choices of `all` this person's rule leaves out (games they weren't given). */
  async blockedChoices(
    ctx: Pick<TenantContext, 'tenantId' | 'userId' | 'role'>,
    key: string,
    all: readonly string[],
  ): Promise<string[]> {
    const rule = (await this.rules(ctx)).rules[key];
    if (!rule) return [];
    if (rule.access !== 'on') return [...all];
    return rule.allow ? all.filter((x) => !rule.allow!.includes(x)) : [];
  }

  /** Checks features, does the work, then counts one use of each (sockets and services). */
  async use<T>(ctx: TenantContext, keys: readonly string[], work: () => Promise<T>): Promise<T> {
    for (const k of keys) await this.check(ctx, k);
    const out = await work();
    for (const k of keys) void this.record(ctx, k);
    return out;
  }

  /**
   * Refuses (FORBIDDEN with PlanBlockDetails) when the feature is locked or off, a choice isn't
   * allowed, or a limit is used up. `need` is how much this action uses of each unit.
   */
  async check(
    ctx: TenantContext,
    key: string,
    opts: {
      choice?: string | null;
      /** Allowed when any one of these is (an avatar reaction sits in several packs). */
      choices?: readonly string[];
      need?: Partial<Record<LimitUnit, number>>;
    } = {},
  ): Promise<void> {
    const { src, rules } = await this.rules(ctx);
    const rule = rules[key];
    if (!rule) return;
    const f = (await this.catalogue()).find((x) => x.key === key);
    const label = f?.label ?? key;
    const upgradeBy = this.upgradeBy(ctx, src.audience);
    if (f?.emergency) throw stopped(f);
    if (rule.access !== 'on') {
      const message =
        src.suspended && rule.reason === 'plan'
          ? `${label} is paused because your organization’s subscription is suspended.`
          : rule.reason === 'rollout'
            ? `${label} is ${rule.access === 'locked' ? 'locked' : 'switched off'} on SampConnect right now.`
            : rule.reason === 'workspace'
              ? `${label} isn’t available to you in this workspace. Ask your workspace owner.`
              : `${label} isn’t included in ${src.plan ? `the ${src.plan.name} plan` : 'your plan'}.${upgradeHint(upgradeBy)}`;
      throw new AppError('FORBIDDEN', message, {
        reason: 'plan',
        feature: key,
        label,
        kind: 'locked',
        upgradeBy,
      } satisfies PlanBlockDetails);
    }
    if (
      rule.allow &&
      ((opts.choice && !rule.allow.includes(opts.choice)) ||
        (opts.choices && !opts.choices.some((c) => rule.allow!.includes(c))))
    )
      throw new AppError(
        'FORBIDDEN',
        `That choice isn’t included in ${src.plan ? `the ${src.plan.name} plan` : 'your plan'}.${upgradeHint(upgradeBy)}`,
        {
          reason: 'plan',
          feature: key,
          label,
          kind: 'locked',
          upgradeBy,
        } satisfies PlanBlockDetails,
      );
    for (const l of rule.limits) {
      const need = opts.need?.[l.unit] ?? (l.unit === 'uses' ? 1 : 0);
      const u = await this.limitUsage(ctx, key, l);
      // Minutes are known after the call: refuse a new call only once they are all used.
      const over = l.unit === 'minutes' ? u.remaining <= 0 : u.remaining < need;
      if (over)
        throw new AppError(
          'FORBIDDEN',
          `You’ve used all ${l.scope === 'workspace' ? 'of your workspace’s ' : ''}${label.toLowerCase()} for ${
            l.period === 'custom' ? 'this period' : `this ${l.period}`
          } (${u.amount.toLocaleString()} ${l.unit === 'minutes' ? 'minutes' : 'times'}). It resets ${shortDate(u.resetsAt)}.${upgradeHint(upgradeBy)}`,
          {
            reason: 'plan',
            feature: key,
            label,
            kind: 'limit',
            limit: u,
            upgradeBy,
          } satisfies PlanBlockDetails,
        );
    }
  }

  /**
   * Counts one use (after the action succeeded): the windows its limits need, plus a daily
   * per-person counter for adoption reports. Tells the person's devices when a limit nears.
   */
  async record(ctx: TenantContext, key: string, amount = 1): Promise<void> {
    try {
      const { rules } = await this.rules(ctx);
      const rule = rules[key];
      if (!rule) return;
      const now = new Date();
      const t = this.db.for(ctx.tenantId);
      const bumps = new Map<string, { subject: string; window: { key: string; end: Date } }>();
      const day = windowFor('day', null, now);
      bumps.set(`u:${ctx.userId}|${day.key}`, { subject: `u:${ctx.userId}`, window: day });
      for (const l of rule.limits) {
        if (l.unit !== 'uses') continue;
        const w = windowFor(l.period, l.days, now);
        const subject = l.scope === 'workspace' ? 't' : `u:${ctx.userId}`;
        bumps.set(`${subject}|${w.key}`, { subject, window: w });
      }
      await Promise.all(
        [...bumps.values()].map((b) =>
          t.usage_counters.updateOne(
            { subject: b.subject, feature: key, unit: 'uses', window: b.window.key },
            {
              $inc: { amount },
              $set: { updatedAt: now, expiresAt: new Date(b.window.end.getTime() + KEEP_AFTER_MS) },
            },
            { upsert: true },
          ),
        ),
      );
      // Crossing 80% or 100% of a limit: the apps refresh their meters and show the warning.
      for (const l of rule.limits) {
        if (l.unit !== 'uses' || l.amount <= 0) continue;
        const u = await this.limitUsage(ctx, key, l);
        const before = u.used - amount;
        if (
          (before < l.amount * WARN_AT && u.used >= l.amount * WARN_AT) ||
          (before < l.amount && u.used >= l.amount)
        ) {
          if (l.scope === 'workspace')
            this.realtime.toTenant(ctx.tenantId, 'entitlements:changed', { reason: 'usage' });
          else
            this.realtime.toUser(ctx.tenantId, ctx.userId, 'entitlements:changed', {
              reason: 'usage',
            });
          break;
        }
      }
    } catch (e) {
      this.log.warn(`usage for ${key} not counted: ${String(e)}`);
    }
  }

  /** How much of one limit is used in its current window. */
  async limitUsage(
    ctx: Pick<TenantContext, 'tenantId' | 'userId'>,
    key: string,
    l: FeatureLimit,
    now = new Date(),
  ): Promise<LimitUsage> {
    const w = windowFor(l.period, l.days, now);
    let used = 0;
    if (l.unit === 'minutes') {
      used = await this.callMinutes(
        ctx.tenantId,
        key,
        l.scope === 'workspace' ? null : ctx.userId,
        w.start,
      );
    } else {
      const row = await this.db.for(ctx.tenantId).usage_counters.findOne({
        subject: l.scope === 'workspace' ? 't' : `u:${ctx.userId}`,
        feature: key,
        unit: 'uses',
        window: w.key,
      });
      used = row?.amount ?? 0;
    }
    return {
      unit: l.unit,
      period: l.period,
      days: l.days ?? null,
      scope: l.scope,
      amount: l.amount,
      used,
      remaining: Math.max(0, l.amount - used),
      resetsAt: w.end.toISOString(),
    };
  }

  /**
   * Call minutes come from the calls themselves (start to end, or to now while live), counted
   * for calls the person started (or anyone in the workspace for a shared pool).
   */
  private async callMinutes(tenantId: string, key: string, userId: string | null, since: Date) {
    const media = key === 'calls.voice' || key === 'calls.group_voice' ? 'audio' : 'video';
    const group = key.startsWith('calls.group_');
    if (!key.startsWith('calls.')) return 0;
    const now = Date.now();
    const rows = await this.db
      .for(tenantId)
      .calls.aggregate<{ ms: number }>([
        {
          $match: {
            startedAt: { $gte: since },
            media,
            ...(userId ? { startedBy: userId } : {}),
            'participants.2': { $exists: group },
          },
        },
        {
          $group: {
            _id: null,
            ms: { $sum: { $subtract: [{ $ifNull: ['$endedAt', new Date(now)] }, '$startedAt'] } },
          },
        },
      ])
      .toArray();
    return Math.ceil((rows[0]?.ms ?? 0) / 60_000);
  }

  // ─── what the apps read ───────────────────────────────────────────────────

  async mine(ctx: TenantContext): Promise<MyEntitlements> {
    const { src, rules } = await this.rules(ctx);
    const features: MyEntitlements['features'] = {};
    for (const [key, r] of Object.entries(rules)) {
      if (r.access === 'on' && r.limits.length === 0 && !r.allow && !r.beta && !r.hidden) continue;
      const limits = await Promise.all(r.limits.map((l) => this.limitUsage(ctx, key, l)));
      features[key] = {
        key,
        access: r.access,
        reason: r.reason,
        beta: r.beta,
        limits,
        allow: r.allow,
        warning: limits.some((l) => l.amount > 0 && l.used >= l.amount * WARN_AT),
        exhausted: limits.some((l) => (l.unit === 'minutes' ? l.remaining <= 0 : l.remaining < 1)),
        ...(r.hidden ? { hidden: true } : {}),
      };
    }
    const others = await this.db.billingPlans
      .find({ active: true, public: true, _id: { $ne: src.plan?.planId ?? '' } } as never, {
        sort: { sortOrder: 1, monthlyPerSeat: 1 },
      })
      .toArray();
    const upgrades = others
      .filter(
        (p) => (p.audience ?? 'workspace') === src.audience && p.monthlyPerSeat >= src.monthly,
      )
      .map((p) => ({
        planId: p._id,
        name: p.name,
        color: p.color ?? null,
        highlight: p.highlight ?? null,
      }));
    return {
      audience: src.audience,
      plan: src.plan,
      source: src.source,
      features,
      upgrades,
      upgradeBy: upgrades.length ? this.upgradeBy(ctx, src.audience) : null,
      sections: await this.sections(ctx.tenantId),
      labels: Object.fromEntries(
        (await this.catalogue())
          .filter((f) => f.builtIn && BUILT_IN_LABELS.get(f.key) !== f.label)
          .map((f) => [f.key, f.label]),
      ),
      computedAt: new Date().toISOString(),
    };
  }

  private sectionCache = new Map<
    string,
    { ver: string; at: number; v: MyEntitlements['sections'] }
  >();

  /**
   * The console's menu settings (Sections & menus): the menu for everyone, then this
   * workspace's own on top. Cached with the catalogue version.
   */
  async sections(tenantId: string): Promise<MyEntitlements['sections']> {
    const ver = await this.version();
    const hit = this.sectionCache.get(tenantId);
    if (hit?.ver === ver && Date.now() - hit.at < CATALOGUE_MS) return hit.v;
    const rows = await this.db.sectionLayout
      .find({ $or: [{ tenantId: { $exists: false } }, { tenantId }] })
      .toArray();
    const v: MyEntitlements['sections'] = {};
    for (const own of [false, true])
      for (const r of rows)
        if (!!r.tenantId === own)
          v[r.sectionId ?? r._id] = { label: r.label, order: r.order, hidden: r.hidden };
    if (this.sectionCache.size > 5_000) this.sectionCache.clear();
    this.sectionCache.set(tenantId, { ver, at: Date.now(), v });
    return v;
  }

  private upgradeBy(ctx: Pick<TenantContext, 'role'>, audience: PlanAudience) {
    return audience === 'personal'
      ? ('me' as const)
      : ctx.role === 'owner'
        ? ('me' as const)
        : ('owner' as const);
  }

  // ─── changes ──────────────────────────────────────────────────────────────

  private async version(): Promise<string> {
    return (await this.redis.get(VERSION_KEY).catch(() => null)) ?? '0';
  }

  /** After any change to plans, the catalogue, add-ons or overrides. */
  async bump(reason: 'plan' | 'catalogue' | 'override', tenantId?: string) {
    await this.redis.incr(VERSION_KEY).catch(() => undefined);
    this.cat = null;
    if (tenantId) this.realtime.toTenant(tenantId, 'entitlements:changed', { reason });
    else this.realtime.toEveryone('entitlements:changed', { reason });
    this.realtime.toPlatform('platform:changed', { area: 'entitlements', tenantId });
  }
}

/** What the emergency switch closes completely, besides the actions ROUTE_RULES already checks. */
const MODULE_ROUTES: Record<string, readonly string[]> = {
  'games.hub': ['/v1/games', '/v1/game-share', '/v1/game-guest'],
  'games.rooms': ['/v1/games/rooms'],
  'brain.arena': ['/v1/brain'],
  'streaks.rewards': ['/v1/streaks', '/v1/rewards', '/v1/rankings'],
  'avatar.studio': ['/v1/avatar-studio', '/v1/shown-avatars', '/v1/avatar-share'],
  'creative.studio': ['/v1/studio'],
  'social.publishing': ['/v1/social-publishing'],
  'social.posts': ['/v1/network/posts'],
  'professional.scan_profile': ['/v1/scan', '/v1/me/scan-card'],
  'professional.contacts': ['/v1/contacts'],
  'professional.insights': ['/v1/network/insights'],
  'meetings.schedule': ['/v1/meetings'],
  'meetings.booking_links': ['/v1/book', '/v1/booking-pages', '/v1/booking-profile'],
  'meetings.guests': ['/v1/guest', '/v1/guest-link'],
  'knowledge.hub': ['/v1/knowledge'],
  'vault.hub': ['/v1/vault'],
  'learning.hub': ['/v1/learning'],
  'voice.hub': ['/v1/voice'],
  'community.hub': ['/v1/hub'],
  'community.social': ['/v1/hub/social'],
  'community.insights': ['/v1/hub/insights'],
  'community.recognition': ['/v1/hub/board', '/v1/hub/highlights', '/v1/hub/badges'],
  'community.campaigns': ['/v1/hub/campaigns', '/v1/hub/ideas'],
  'community.library': ['/v1/hub/library'],
  'live.hub': ['/v1/network/live'],
  'voice.ideas': ['/v1/voice/ideas'],
  'calendar.personal': ['/v1/calendy'],
  'business.hub': ['/v1/business'],
  'apps.hub': ['/v1/apps'],
  'workspace.client_inbox': ['/v1/inbox'],
  'workspace.celebrations': ['/v1/celebrations'],
  'messaging.search': ['/v1/search'],
};

const stopped = (f: CatalogueEntry) =>
  new AppError(
    'FORBIDDEN',
    `${f.label} is switched off on SampConnect for now. Nothing was deleted; it will be back as it was.`,
    {
      reason: 'plan',
      feature: f.key,
      label: f.label,
      kind: 'locked',
      upgradeBy: null,
    } satisfies PlanBlockDetails,
  );

const rulesKey = (ver: string, tenantId: string, userId: string) =>
  `entitlements:${ver}:${tenantId}:${userId}`;
/** The console's order inside each module; modules and untouched features stay where they are. */
function inModuleOrder(list: CatalogueEntry[]): CatalogueEntry[] {
  if (!list.some((f) => f.order !== null && f.order !== undefined)) return list;
  const byModule = new Map<string, CatalogueEntry[]>();
  for (const f of list) {
    const m = featureModule(f);
    byModule.set(m, [...(byModule.get(m) ?? []), f]);
  }
  for (const items of byModule.values())
    items.sort((a, b) => (a.order ?? 10_000) - (b.order ?? 10_000));
  return list.map((f) => byModule.get(featureModule(f))!.shift()!);
}

const BUILT_IN_LABELS = new Map(BUILT_IN_FEATURES.map((f) => [f.key, f.label]));

interface CachedSource {
  audience: PlanAudience;
  source: MyEntitlements['source'];
  plan: MyEntitlements['plan'];
  monthly: number;
  suspended?: boolean;
}

function customEntry(r: FeatureCatalogueDoc): CatalogueEntry {
  const category = (FEATURE_CATEGORIES as readonly string[]).includes(r.category ?? '')
    ? (r.category as FeatureCategory)
    : 'messaging';
  return {
    key: r._id,
    label: r.label ?? r._id,
    category,
    description: r.description ?? '',
    audiences: (r.audiences ?? ['workspace', 'personal']).filter((a): a is PlanAudience =>
      (PLAN_AUDIENCES as readonly string[]).includes(a),
    ),
    units: (r.units ?? []).filter((u): u is LimitUnit =>
      (LIMIT_UNITS as readonly string[]).includes(u),
    ),
    enforcement: 'app',
    dependsOn: r.dependsOn ?? [],
    builtIn: false,
    // Archived: off everywhere until the console restores it.
    rollout: r.archivedAt || r.emergency ? 'off' : r.rollout,
    emergency: r.emergency
      ? { at: r.emergency.at, byName: r.emergency.byName, reason: r.emergency.reason }
      : null,
    addOnPrice: r.addOnPrice,
    defaultAccess: r.defaultAccess ?? 'on',
    hidden: r.hidden ?? false,
    mandatory: r.mandatory ?? false,
    order: r.order ?? null,
  };
}

const upgradeHint = (by: 'me' | 'owner' | null) =>
  by === 'me'
    ? ' Upgrade your plan to get more.'
    : by === 'owner'
      ? ' Ask your workspace owner to upgrade.'
      : '';

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
