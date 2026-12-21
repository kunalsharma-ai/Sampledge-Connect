import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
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
} from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BillingPlanDoc, FeatureCatalogueDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { loadLimits } from '../workspace-admins/workspace-limits.service.js';
import {
  resolveAll,
  windowFor,
  type CatalogueEntry,
  type EffectiveRule,
  type RuleLayers,
} from './resolve.js';

const TTL_S = 30;
const VERSION_KEY = 'entitlements:ver';
const CATALOGUE_MS = 10_000;
const WARN_AT = 0.8;
/** Counters are kept a while after their window ends, for reports. */
const KEEP_AFTER_MS = 400 * 86_400_000;
const LIVE_SUBSCRIPTION = ['trialing', 'active', 'past_due'];

export interface PlanSource {
  audience: PlanAudience;
  plan: BillingPlanDoc | null;
  source: MyEntitlements['source'];
  addOns: { rules: Record<string, unknown>; quantity: number }[];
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

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly network: NetworkTenant,
    private readonly realtime: RealtimePublisher,
  ) {}

  // ─── catalogue ────────────────────────────────────────────────────────────

  /** Built-in features with super admin changes, plus custom features. */
  async catalogue(): Promise<CatalogueEntry[]> {
    const ver = await this.version();
    if (this.cat && this.cat.ver === ver && Date.now() - this.cat.at < CATALOGUE_MS)
      return this.cat.list;
    const rows = await this.db.featureCatalogue.find({}).toArray();
    const byKey = new Map(rows.map((r) => [r._id, r]));
    const list: CatalogueEntry[] = BUILT_IN_FEATURES.map((f) => {
      const r = byKey.get(f.key);
      return {
        ...f,
        label: r?.label ?? f.label,
        description: r?.description ?? f.description,
        rollout: r?.rollout ?? 'live',
        addOnPrice: r?.addOnPrice ?? null,
      };
    });
    for (const r of rows) if (r.custom) list.push(customEntry(r));
    this.cat = { at: Date.now(), ver, list };
    return list;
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
    if (audience === 'workspace') {
      const sub = await this.db.for(tenantId).billing_subscriptions.findOne({});
      if (sub && sub.planId && LIVE_SUBSCRIPTION.includes(sub.status)) {
        planId = sub.planId;
        source = 'workspace';
      }
      addOnRefs = sub?.addOns ?? [];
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
    return { audience, plan, source, addOns };
  }

  async defaultPlan(audience: PlanAudience): Promise<BillingPlanDoc | null> {
    const filter =
      audience === 'workspace'
        ? { isDefault: true, active: true, audience: { $in: ['workspace', null] } }
        : { isDefault: true, active: true, audience: 'personal' };
    return this.db.billingPlans.findOne(filter as never);
  }

  // ─── rules ────────────────────────────────────────────────────────────────

  /** Every feature's effective rule for this person (cached 30 seconds). */
  async rules(ctx: Pick<TenantContext, 'tenantId' | 'userId' | 'role'>) {
    const ver = await this.version();
    const key = `entitlements:${ver}:${ctx.tenantId}:${ctx.userId}`;
    const hit = await this.redis.get(key).catch(() => null);
    if (hit) return JSON.parse(hit) as { src: CachedSource; rules: Record<string, EffectiveRule> };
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
    const whole =
      ctx.role === 'owner' ||
      (membership?.adminAccess?.level === 'full' &&
        (await loadLimits(this.db, this.redis, ctx.tenantId)).allowFullDelegation);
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
    const cached: CachedSource = {
      audience: src.audience,
      source: src.source,
      plan: src.plan
        ? { planId: src.plan._id, name: src.plan.name, color: src.plan.color ?? null }
        : null,
      monthly: src.plan?.monthlyPerSeat ?? 0,
    };
    const value = { src: cached, rules };
    await this.redis.set(key, JSON.stringify(value), 'EX', TTL_S).catch(() => undefined);
    return value;
  }

  // ─── checking and counting ────────────────────────────────────────────────

  /**
   * Refuses (FORBIDDEN with PlanBlockDetails) when the feature is locked or off, a choice isn't
   * allowed, or a limit is used up. `need` is how much this action uses of each unit.
   */
  /**
   * An avatar sticker or avatar reaction: Avatar stickers is on (it needs Avatar Studio) and at
   * least one of the sticker's packs is allowed (docs/avatar-studio.md → Admin controls).
   */
  async checkAvatarSticker(ctx: TenantContext, stickerId: string): Promise<void> {
    await this.check(ctx, 'avatar.stickers', { choices: avatarSticker(stickerId)?.packs ?? [] });
  }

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
    if (rule.access !== 'on') {
      const message =
        rule.reason === 'rollout'
          ? `${label} is switched off on SampConnect right now.`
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
      if (r.access === 'on' && r.limits.length === 0 && !r.allow && !r.beta) continue;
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
      sections: await this.sections(),
      computedAt: new Date().toISOString(),
    };
  }

  private sectionCache: { ver: string; at: number; v: MyEntitlements['sections'] } | null = null;

  /** The console's menu settings (Sections & menus); cached with the catalogue version. */
  async sections(): Promise<MyEntitlements['sections']> {
    const ver = await this.version();
    if (this.sectionCache?.ver === ver && Date.now() - this.sectionCache.at < CATALOGUE_MS)
      return this.sectionCache.v;
    const rows = await this.db.sectionLayout.find({}).toArray();
    const v = Object.fromEntries(
      rows.map((r) => [r._id, { label: r.label, order: r.order, hidden: r.hidden }]),
    );
    this.sectionCache = { ver, at: Date.now(), v };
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

interface CachedSource {
  audience: PlanAudience;
  source: MyEntitlements['source'];
  plan: MyEntitlements['plan'];
  monthly: number;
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
    rollout: r.archivedAt ? 'off' : r.rollout,
    addOnPrice: r.addOnPrice,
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
