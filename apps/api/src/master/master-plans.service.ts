import { Inject, Injectable } from '@nestjs/common';
import {
  PlanEntitlementsInputSchema,
  currencyDigits,
  inEveryPlan,
  plansSaveSchema,
  type FeatureRules,
  type PlanEdit,
  type PlanPrice,
  type PlansSaveResult,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import type { z } from 'zod';
import { BillingService } from '../billing/billing.service.js';
import { PlanCatalogue, SEATS } from '../billing/plan-catalogue.service.js';
import { AppError } from '../common/errors.js';
import type { BillingPlanDoc } from '../database/documents.js';
import { EntitlementsAdminService } from '../entitlements/entitlements-admin.service.js';
import { readRule } from '../entitlements/resolve.js';
import { REDIS } from '../redis/redis.module.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';

export const PlansSave = plansSaveSchema;
type Change = z.infer<typeof plansSaveSchema>['change'];

const LOCK = 'lock:master-plans';
const LOCK_MS = 15_000;
/** The badge on a highlighted plan that has no words of its own yet. */
const HIGHLIGHT = 'Recommended';

/** Something in the request can't be kept: by input name, as the Master Console shows it. */
class Wrong extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/**
 * Plans, features and prices for the Master Console (docs/master-console.md → Plans). Saved with
 * the same services as the Console's own plan screens, so the rules and the history are the same.
 */
@Injectable()
export class MasterPlans {
  constructor(
    private readonly acting: MasterActing,
    private readonly catalogue: PlanCatalogue,
    private readonly billing: BillingService,
    private readonly entitlements: EntitlementsAdminService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  status() {
    return this.catalogue.status();
  }

  async save(
    ctx: MasterContext,
    { baseVersion, change }: z.infer<typeof plansSaveSchema>,
  ): Promise<PlansSaveResult> {
    const answer = async (
      outcome: PlansSaveResult['outcome'],
      message?: string,
      fields?: Record<string, string>,
    ): Promise<PlansSaveResult> => ({
      outcome,
      ...(message ? { message } : {}),
      ...(fields && Object.keys(fields).length ? { fields } : {}),
      status: await this.status(),
    });
    // One save at a time: both would otherwise start from the same plans.
    if ((await this.redis.set(LOCK, ctx.userId, 'PX', LOCK_MS, 'NX')) !== 'OK')
      return answer('conflict', 'Somebody else is saving plans right now. Try again.');
    try {
      if ((await this.status()).version !== baseVersion)
        return await answer('conflict', 'The plans were changed meanwhile.');
      await this.apply(ctx, change);
      return await answer('applied');
    } catch (e) {
      if (e instanceof Wrong) return answer('refused', e.message, e.fields);
      if (e instanceof AppError && e.status < 500) return answer('refused', e.message);
      throw e;
    } finally {
      this.catalogue.changed();
      await this.redis.del(LOCK).catch(() => undefined);
    }
  }

  private async apply(ctx: MasterContext, change: Change) {
    if (change.kind === 'subscriptions')
      throw new Wrong('SampConnect always works with plans, so this can’t be switched.');
    const docs = await this.catalogue.docs();
    const a = await this.acting.for(ctx);
    const billing = a.use(this.billing);
    if (change.kind === 'order') {
      const ids = new Set(change.ids);
      if (
        ids.size !== docs.length ||
        change.ids.length !== docs.length ||
        docs.some((d) => !ids.has(d._id))
      )
        // prettier-ignore
        throw new Wrong('The new order must name every plan once.');
      await billing.orderPlans(a.own, change.ids);
      return;
    }
    const was = change.kind === 'change' ? docs.find((d) => d._id === change.id) : undefined;
    if (change.kind === 'change' && !was) throw new Wrong('This plan is gone.');
    if (was?.audience === 'personal')
      throw new Wrong('This plan is for personal accounts. Change it in the list of plans.');
    const edit = change.plan;
    const basics = basicsOf(edit, was, docs);
    const rules = await this.rulesOf(edit, was);
    // Checked before anything is written, so a refused change leaves nothing behind.
    await a.use(this.entitlements).cleanRules(rules);
    const saved = touches(edit, was)
      ? (await billing.savePlan(a.own, was?._id ?? null, basics)).planId
      : was!._id;
    if (!was || edit.features || edit.highlighted !== undefined)
      await a.use(this.entitlements).setPlanEntitlements(
        a.own,
        saved,
        {
          audience: 'workspace',
          isDefault: was?.isDefault ?? false,
          highlight: !(edit.highlighted ?? !!was?.highlight) ? null : (was?.highlight ?? HIGHLIGHT),
          color: was?.color ?? null,
          rules,
        },
        null,
      );
  }

  /**
   * The plan's feature rules with only the asked features on. Usage limits and lists of choices
   * stay, and so do rules of features that the Master Console doesn't show.
   */
  private async rulesOf(edit: PlanEdit, was: BillingPlanDoc | undefined): Promise<FeatureRules> {
    const now = { ...(was?.rules ?? {}) };
    const parsed = PlanEntitlementsInputSchema.shape.rules.safeParse(now);
    if (!parsed.success) throw new Wrong('Open this plan in SampConnect’s own console once.');
    const rules = parsed.data;
    if (was && !edit.features) return rules;
    const features = (await this.catalogue.features()).filter((f) => !inEveryPlan(f));
    const known = new Map(features.map((f) => [f.key, f]));
    const asked = new Set(edit.features ?? []);
    const fields: Record<string, string> = {};
    for (const key of asked)
      if (!known.has(key)) fields[`features.${key}`] = 'SampConnect has no such feature.';
    const before = was ? await this.catalogue.included(now) : new Set<string>();
    /** What a feature needs and doesn't get; a feature the list doesn't show keeps its own rule. */
    const missing = (key: string) =>
      (known.get(key)?.dependsOn ?? []).filter((d) => (known.has(d) ? !asked.has(d) : !before.has(d) && !!was)); // prettier-ignore
    for (const f of features) {
      const rule = readRule(now[f.key]);
      const on = (rule?.access ?? f.defaultAccess ?? 'on') === 'on';
      const lacks = missing(f.key);
      const set = (access: 'on' | 'locked') =>
        (rules[f.key] = { limits: [], allow: null, ...rule, access });
      if (asked.has(f.key)) {
        if (lacks.length && !before.has(f.key))
          fields[`features.${f.key}`] =
            `Needs ${lacks.map((d) => known.get(d)?.label ?? d).join(' and ')}.`;
        // One that was on and loses what it needs goes off with it, and comes back with it.
        else if (!on) set('on');
      } else if (on && (before.has(f.key) || !lacks.length || !was)) set('locked');
    }
    if (Object.keys(fields).length)
      throw new Wrong('Some features can’t be switched on like this.', fields);
    return rules;
  }
}

const BASICS = ['name', 'text', 'prices', 'priceText', 'limits', 'points', 'public', 'active'] as const; // prettier-ignore
const touches = (edit: PlanEdit, was: BillingPlanDoc | undefined) =>
  !was || BASICS.some((k) => edit[k] !== undefined);

function basicsOf(edit: PlanEdit, was: BillingPlanDoc | undefined, docs: BillingPlanDoc[]) {
  const fields: Record<string, string> = {};
  const limits = { ...(was?.limits ?? { seats: null, storageGb: null, recordingHours: null }) };
  for (const [key, v] of Object.entries(edit.limits ?? {}))
    if (key !== SEATS) fields[`limits.${key}`] = 'SampConnect has no such limit.';
    else if (v !== null && (!Number.isInteger(v) || v < 1))
      fields[`limits.${key}`] = 'Enter a whole number from 1, or leave it empty for no limit.';
    else limits.seats = v;
  if (edit.active === false && was?.isDefault)
    fields.active =
      'Clients without a plan of their own get this one, so it has to stay active. Choose another default plan first.';
  const fallback = docs.find((d) => d.audience !== 'personal')?.currency ?? 'inr';
  let price: ReturnType<typeof priceOf> | null = null;
  try {
    price = edit.prices || !was ? priceOf(edit.prices ?? [], was?.currency ?? fallback) : null;
  } catch (e) {
    if (!(e instanceof Wrong)) throw e;
    fields.prices = e.message;
  }
  if (Object.keys(fields).length) throw new Wrong(Object.values(fields)[0]!, fields);
  return {
    name: edit.name ?? was?.name,
    description: edit.text ?? was?.description ?? '',
    currency: was?.currency ?? fallback,
    monthlyPerSeat: was?.monthlyPerSeat ?? 0,
    yearlyPerSeat: was?.yearlyPerSeat ?? null,
    monthlyOff: was?.monthlyOff ?? false,
    ...price,
    priceText: edit.priceText ?? was?.priceText ?? '',
    limits,
    features: edit.points ?? was?.features ?? [],
    trialDays: was?.trialDays ?? 0,
    public: edit.public ?? was?.public ?? false,
    active: edit.active ?? was?.active ?? true,
    sortOrder: was?.sortOrder ?? Math.max(-1, ...docs.map((d) => d.sortOrder)) + 1,
  };
}

/** SampConnect keeps a monthly and a yearly price in one currency, and Stripe charges exactly these. */
function priceOf(prices: PlanPrice[], currency: string) {
  const used = [...new Set(prices.map((p) => p.currency))];
  if (used.length > 1)
    throw new Wrong('A plan has one currency here. Make another plan for the other one.');
  const cur = used[0]?.toLowerCase() ?? currency;
  const unit = 10 ** currencyDigits(cur);
  const minor = (every: PlanPrice['every']) => {
    const p = prices.find((x) => x.every === every);
    if (!p) return null;
    const v = Math.round(p.amount * unit);
    if (Math.abs(p.amount * unit - v) > 1e-6)
      throw new Wrong(`${cur.toUpperCase()} has no decimals.`);
    return v;
  };
  if (prices.some((p) => p.every === 'quarter'))
    throw new Wrong('SampConnect charges by the month or by the year.');
  const month = minor('month');
  const year = minor('year');
  if (month === 0 && year)
    throw new Wrong('A plan that is free by the month is free by the year too. Leave the yearly price empty.'); // prettier-ignore
  if (year === 0)
    throw new Wrong('For a free plan, enter 0 as the monthly price and leave the yearly price empty.'); // prettier-ignore
  return {
    currency: cur,
    monthlyPerSeat: month ?? 0,
    yearlyPerSeat: year,
    monthlyOff: month === null,
  };
}
