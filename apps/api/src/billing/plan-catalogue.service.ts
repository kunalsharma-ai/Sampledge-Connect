import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  FEATURE_CATEGORY_INFO,
  currencyDigits,
  inEveryPlan,
  planAmount,
  publicPlans,
  type PlanPrice,
  type PlansStatus,
  type PublicPlans,
} from '@sampledge/contracts';
import type { BillingPlanDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { LIVE_SUBSCRIPTION, resolveAll, type CatalogueEntry } from '../entitlements/resolve.js';

/** With the browser's 30 seconds, a change shows on the website within a minute. */
const KEEP_MS = 25_000;
export const SEATS = 'users';

export interface PublicPlansAnswer extends PublicPlans {
  /** Days of free trial by plan key, for the plans that have one. */
  trialDays: Record<string, number>;
}

const isPersonal = (p: BillingPlanDoc) => p.audience === 'personal';
/** What clients and visitors can be told about: SampConnect holds people to it, and it is there. */
const offered = (f: CatalogueEntry) =>
  f.enforcement === 'server' &&
  f.audiences.includes('workspace') &&
  !f.hidden &&
  (f.rollout === 'live' || f.rollout === 'beta');

/**
 * Every plan in the shape the Master Console and the websites read (docs/master-console.md →
 * Plans). The one source for both, so they never disagree.
 */
@Injectable()
export class PlanCatalogue {
  private kept: { until: number; value: Promise<PublicPlansAnswer> } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly engine: EntitlementsService,
  ) {}

  docs(): Promise<BillingPlanDoc[]> {
    return this.db.billingPlans.find({}, { sort: { sortOrder: 1, monthlyPerSeat: 1 } }).toArray();
  }

  async features(): Promise<CatalogueEntry[]> {
    return (await this.engine.catalogue()).filter(offered);
  }

  /** The features this plan really gives, with what they need and the switches for everyone. */
  async included(rules: Record<string, unknown>): Promise<Set<string>> {
    const all = resolveAll(await this.engine.catalogue(), {
      plan: rules,
      addOns: [],
      platform: [],
      workspace: [],
    });
    return new Set(Object.entries(all).flatMap(([k, r]) => (r.access === 'on' ? [k] : [])));
  }

  async status(): Promise<PlansStatus> {
    const [docs, features, counts] = await Promise.all([
      this.docs(),
      this.features(),
      this.counts(),
    ]);
    const plans: PlansStatus['plans'] = [];
    for (const p of docs) {
      const has = await this.included(p.rules ?? {});
      plans.push({
        id: p._id,
        name: p.name,
        text: p.description,
        prices: pricesOf(p),
        priceText: p.priceText ?? '',
        features: features.filter((f) => !inEveryPlan(f) && has.has(f.key)).map((f) => f.key),
        limits: { [SEATS]: p.limits.seats },
        points: p.features,
        public: p.public && !isPersonal(p),
        active: p.active,
        highlighted: !!p.highlight,
        subscribers: counts.get(p._id) ?? 0,
        locked: isPersonal(p)
          ? 'This plan is for personal accounts, not for clients. Change it in the list of plans.'
          : null,
      });
    }
    const catalogue = features.map((f) => ({
      key: f.key,
      label: f.label,
      text: f.description,
      group: FEATURE_CATEGORY_INFO[f.category].label,
      always: inEveryPlan(f),
    }));
    return {
      version: createHash('sha256')
        .update(JSON.stringify([docs, catalogue]))
        .digest('hex')
        .slice(0, 24),
      parts: ['name', 'text', 'prices', 'priceText', 'features', 'limits', 'points', 'public', 'active', 'highlighted', 'order'], // prettier-ignore
      canAdd: true,
      subscriptions: { on: true, canSwitch: false },
      // Stripe keeps charging what a client agreed to; features and places follow the plan at once.
      priceAppliesTo: 'new',
      contentsApplyTo: 'all',
      pricing: {
        per: 'user',
        currencies: [],
        periods: ['month', 'year'],
        single: false,
        yearlyByMonth: false,
      },
      features: catalogue,
      limits: [{ key: SEATS, label: 'Users', unit: '', min: 1, max: null, unlimited: true }],
      plans,
    };
  }

  /** For SampConnect's own website. */
  public(): Promise<PublicPlansAnswer> {
    if (!this.kept || this.kept.until < Date.now()) {
      const value = this.read();
      const kept = { until: Date.now() + KEEP_MS, value };
      value.catch(() => this.kept === kept && (this.kept = null));
      this.kept = kept;
    }
    return this.kept.value;
  }

  /** After a change here. Other servers follow within the minute. */
  changed() {
    this.kept = null;
  }

  private async read(): Promise<PublicPlansAnswer> {
    const [status, docs] = await Promise.all([this.status(), this.docs()]);
    const shown = publicPlans(status);
    const days = new Map(docs.map((d) => [d._id, d.trialDays]));
    return {
      ...shown,
      trialDays: Object.fromEntries(
        shown.plans.flatMap((p) => (days.get(p.key) ? [[p.key, days.get(p.key)!]] : [])),
      ),
    };
  }

  private async counts() {
    const rows = await this.db.raw
      .collection('billing_subscriptions')
      .aggregate<{ _id: string; n: number }>([
        { $match: { status: { $in: LIVE_SUBSCRIPTION } } },
        { $group: { _id: '$planId', n: { $sum: 1 } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.n]));
  }
}

/** Main units, as people write them. A free plan has one price: 0 a month. */
function pricesOf(p: BillingPlanDoc): PlanPrice[] {
  const unit = 10 ** currencyDigits(p.currency);
  const currency = p.currency.toUpperCase();
  const at = { ...p, priceText: '' };
  return (['month', 'year'] as const).flatMap((every) => {
    const v = planAmount(at, every);
    return v === null || (v === 0 && every === 'year')
      ? []
      : [{ currency, every, amount: v / unit }];
  });
}
