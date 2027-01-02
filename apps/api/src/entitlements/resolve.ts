import {
  FeatureRuleSchema,
  inEveryPlan,
  type FeatureAccess,
  type FeatureDefinition,
  type FeatureLimit,
  type FeatureRollout,
  type FeatureRule,
  type LimitPeriod,
} from '@sampledge/contracts';

/**
 * The pure part of the entitlement engine (docs/entitlements.md): how a plan, add-ons and
 * overrides combine into one rule per feature, and which usage window a limit counts in.
 * No database here, so it is unit tested on its own.
 */

/** Statuses in which a workspace has its plan. */
export const LIVE_SUBSCRIPTION = ['trialing', 'active', 'past_due'];

export interface CatalogueEntry extends FeatureDefinition {
  rollout: FeatureRollout;
  addOnPrice: number | null;
  /** The console's extras (docs/feature-control.md). */
  hidden?: boolean;
  order?: number | null;
  /** Switched off everywhere, by its own emergency switch or with its whole module. */
  emergency?: { at: Date; byName: string; reason: string } | null;
  /** Its own emergency switch alone. */
  emergencyOwn?: boolean;
}

export interface EffectiveRule {
  access: FeatureAccess;
  reason: 'plan' | 'rollout' | 'workspace' | 'dependency' | null;
  beta: boolean;
  /** Works, but apps show no button for it. */
  hidden?: boolean;
  limits: FeatureLimit[];
  allow: string[] | null;
}

export interface RuleLayers {
  /** The plan's rules; null = no plan (everything on). */
  plan: Record<string, unknown> | null;
  /** Add-ons, each with its quantity. */
  addOns: { rules: Record<string, unknown>; quantity: number }[];
  /** Console Admin overrides, applied in order (workspace, then member). They replace the rule. */
  platform: Record<string, unknown>[];
  /** Workspace owner restrictions that always narrow, applied in order. */
  workspace: Record<string, unknown>[];
  /**
   * How the Super Workspace shares what it was given (docs/feature-allocation.md). The most
   * specific rule wins (person, then their groups, then their role), so a person can be given
   * back a feature their role doesn't have, but never more than SampConnect allocated: the
   * result is always clamped to the workspace's own rule. Absent for the owner and full super
   * admins, who get the whole allocation.
   */
  distribution?: Distribution | null;
}

export interface Distribution {
  role: Record<string, unknown> | null;
  groups: Record<string, unknown>[];
  member: Record<string, unknown> | null;
}

/** The rule the Super Workspace chose for this person and feature, most specific first. */
export function distributionRule(d: Distribution, key: string): FeatureRule | null {
  const own = d.member ? readRule(d.member[key]) : null;
  if (own) return own;
  const fromGroups = d.groups.map((g) => readRule(g[key])).filter((r): r is FeatureRule => !!r);
  if (fromGroups.length) {
    // Belonging to several groups gives the most generous of them.
    fromGroups.sort(
      (a, b) =>
        RANK[a.access] - RANK[b.access] ||
        (a.limits.length === 0 ? 0 : 1) - (b.limits.length === 0 ? 0 : 1),
    );
    const best = fromGroups[0]!;
    const same = fromGroups.filter((r) => r.access === best.access);
    const allow = same.some((r) => !r.allow)
      ? null
      : [...new Set(same.flatMap((r) => r.allow ?? []))];
    return { ...best, allow };
  }
  return d.role ? readRule(d.role[key]) : null;
}

const RANK: Record<FeatureAccess, number> = { on: 0, locked: 1, off: 2 };
const stricter = (a: FeatureAccess, b: FeatureAccess): FeatureAccess =>
  RANK[a] >= RANK[b] ? a : b;

/** Reads a stored rule; anything malformed counts as "on, unlimited". */
export function readRule(raw: unknown): FeatureRule | null {
  if (raw === undefined || raw === null) return null;
  const r = FeatureRuleSchema.safeParse(raw);
  return r.success ? r.data : null;
}

const sameLimit = (a: FeatureLimit, b: FeatureLimit) =>
  a.unit === b.unit &&
  a.period === b.period &&
  a.scope === b.scope &&
  (a.days ?? null) === (b.days ?? null);

export function resolveFeature(f: CatalogueEntry, layers: RuleLayers): EffectiveRule {
  const planRule = layers.plan && !inEveryPlan(f) ? readRule(layers.plan[f.key]) : null;
  // A feature no plan rule mentions gets its default: Business is off (docs/business.md), and
  // the console can change any feature's default (docs/feature-control.md).
  let access: FeatureAccess = planRule?.access ?? f.defaultAccess ?? 'on';
  let limits: FeatureLimit[] = planRule ? planRule.limits.map((l) => ({ ...l })) : [];
  let allow: string[] | null = planRule?.allow ?? null;
  let reason: EffectiveRule['reason'] = access === 'on' ? null : 'plan';

  // Add-ons: unlock, add to matching limits, widen choice lists.
  for (const a of layers.addOns) {
    const r = readRule(a.rules[f.key]);
    if (!r || r.access !== 'on') continue;
    if (access !== 'on') {
      access = 'on';
      reason = null;
    }
    for (const extra of r.limits) {
      const m = limits.find((l) => sameLimit(l, extra));
      if (m) m.amount += extra.amount * a.quantity;
    }
    if (allow && r.allow) allow = [...new Set([...allow, ...r.allow])];
    else if (!r.allow) allow = null;
  }

  // Console Admin overrides replace the rule for that feature.
  for (const o of layers.platform) {
    const r = readRule(o[f.key]);
    if (!r) continue;
    access = r.access;
    limits = r.limits.map((l) => ({ ...l }));
    allow = r.allow;
    reason = access === 'on' ? null : 'plan';
  }

  // Workspace owners narrow: stricter access, extra limits (all must pass), intersected choices.
  for (const o of layers.workspace) {
    const r = readRule(o[f.key]);
    if (!r) continue;
    const next = stricter(access, r.access);
    if (next !== access) {
      access = next;
      reason = 'workspace';
    }
    limits = [...limits, ...r.limits.map((l) => ({ ...l }))];
    if (r.allow) allow = allow ? allow.filter((x) => r.allow!.includes(x)) : [...r.allow];
  }

  // The Super Workspace's sharing, clamped to what it was allocated.
  const shared = layers.distribution ? distributionRule(layers.distribution, f.key) : null;
  if (shared) {
    // Mandatory features can't be taken away inside the workspace.
    const next = f.mandatory ? access : stricter(access, shared.access);
    if (next !== access) {
      access = next;
      reason = 'workspace';
    }
    limits = [...limits, ...shared.limits.map((l) => ({ ...l }))];
    if (shared.allow)
      allow = allow ? allow.filter((x) => shared.allow!.includes(x)) : [...shared.allow];
  }

  if (f.rollout === 'off' || (f.rollout === 'locked' && access !== 'off')) {
    access = f.rollout;
    reason = 'rollout';
  }
  // A limit on a unit the feature can't count is ignored.
  limits = limits.filter((l) => f.units.includes(l.unit));
  return {
    access,
    reason,
    beta: f.rollout === 'beta',
    limits,
    allow: f.choice ? allow : null,
    ...(f.hidden ? { hidden: true } : {}),
  };
}

/** Resolves every feature, then applies dependencies (a feature needs what it depends on). */
export function resolveAll(
  catalogue: CatalogueEntry[],
  layers: RuleLayers,
): Record<string, EffectiveRule> {
  const out: Record<string, EffectiveRule> = {};
  for (const f of catalogue) out[f.key] = resolveFeature(f, layers);
  for (let pass = 0; pass < 3; pass++)
    for (const f of catalogue) {
      const me = out[f.key]!;
      for (const dep of f.dependsOn ?? []) {
        const d = out[dep];
        if (d && d.access !== 'on' && RANK[d.access] > RANK[me.access]) {
          me.access = d.access;
          me.reason = 'dependency';
        }
      }
    }
  return out;
}

// ─── usage windows ──────────────────────────────────────────────────────────

const DAY = 86_400_000;

export interface UsageWindow {
  key: string;
  start: Date;
  end: Date;
}

/** The window a limit counts in at `now` (UTC days; weeks start on Monday). */
export function windowFor(period: LimitPeriod, days: number | null, now = new Date()): UsageWindow {
  const d0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (period === 'day') {
    const start = new Date(d0);
    return { key: `day:${iso(start)}`, start, end: new Date(d0 + DAY) };
  }
  if (period === 'week') {
    const dow = (new Date(d0).getUTCDay() + 6) % 7; // Monday = 0
    const start = new Date(d0 - dow * DAY);
    return { key: `week:${iso(start)}`, start, end: new Date(start.getTime() + 7 * DAY) };
  }
  if (period === 'month') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return { key: `month:${iso(start).slice(0, 7)}`, start, end };
  }
  const n = Math.max(1, days ?? 1);
  const idx = Math.floor(d0 / DAY / n);
  const start = new Date(idx * n * DAY);
  return { key: `d${n}:${idx}`, start, end: new Date(start.getTime() + n * DAY) };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
