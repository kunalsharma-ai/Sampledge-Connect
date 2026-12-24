import { createHash } from 'node:crypto';
import {
  CONFIG_PARTS,
  formatBytes,
  menuOrder,
  movedIds,
  navSection,
  ruleWords,
  type ConfigChange,
  type ConfigField,
  type ConfigPart,
  type FeatureAccess,
  type FeatureRollout,
  type FeatureRule,
  type PlanEntitlements,
} from '@sampledge/contracts';
import { settingChanges } from '../entitlements/feature-changes.js';
import { readRule } from '../entitlements/resolve.js';

/**
 * The pure part of saved versions and drafts (docs/configuration.md): what the settings are,
 * how two states differ in words, and what restoring one would give. No database here.
 */

export type PlanState = Omit<PlanEntitlements, 'planId'> & { name: string };
export interface FeatureState {
  label: string;
  description: string;
  rollout: FeatureRollout;
  addOnPrice: number | null;
  defaultAccess: FeatureAccess;
  hidden: boolean;
  mandatory: boolean;
  order: number | null;
}
export interface MenuRow {
  id: string;
  label: string | null;
  order: number | null;
  hidden: boolean;
}
export interface ConfigState {
  /** By plan id. Prices, seats and trials are not here: they are tied to payments. */
  plans: Record<string, PlanState>;
  /** By feature key. */
  features: Record<string, FeatureState>;
  menus: MenuRow[];
  /** Without the retention days: going back must never delete anybody's posts or drafts. */
  content: Record<string, unknown>;
  storage: Record<string, unknown>;
  signup: { workspaceSignup: boolean };
  healthAlerts: Record<string, unknown>;
  permissions: Record<string, unknown>;
  safety: Record<string, unknown>;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** The same text for the same settings, whatever order their fields were stored in. */
export const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    isObject(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  ) ?? 'null';
export const sameConfig = (a: unknown, b: unknown) => stable(a) === stable(b);
export const stampOf = (v: unknown) => createHash('sha256').update(stable(v)).digest('hex');

/** `over` on top of `base`; settings added after `over` was saved keep today's value. */
export function layer<T>(base: T, over: unknown): T {
  if (!isObject(base) || !isObject(over)) return (over === undefined ? base : over) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = layer(out[k], v);
  return out as T;
}

export function cleanPlanRules(rules: unknown): Record<string, FeatureRule> {
  const out: Record<string, FeatureRule> = {};
  for (const [k, v] of Object.entries((rules ?? {}) as Record<string, unknown>)) {
    const r = readRule(v);
    if (r) out[k] = r;
  }
  return out;
}

/**
 * What the settings become when these parts of an earlier state are restored. Plans and
 * features deleted since stay deleted, new ones stay as they are.
 */
export function restored(
  live: ConfigState,
  version: ConfigState,
  parts: readonly ConfigPart[],
): { state: ConfigState; missing: Partial<Record<ConfigPart, string[]>> } {
  const state: ConfigState = { ...live };
  const missing: Partial<Record<ConfigPart, string[]>> = {};
  for (const part of parts) {
    if (part === 'plans') {
      const plans = { ...live.plans };
      for (const [id, p] of Object.entries(version.plans)) {
        const now = live.plans[id];
        if (!now) {
          (missing.plans ??= []).push(p.name);
          continue;
        }
        plans[id] = {
          ...p,
          name: now.name,
          // Rules of features that no longer exist mean nothing.
          rules: Object.fromEntries(
            Object.entries(cleanPlanRules(p.rules)).filter(
              ([k]) => live.features[k] || now.rules[k],
            ),
          ),
        };
      }
      state.plans = keepDefault(live.plans, plans);
    } else if (part === 'features') {
      const features = { ...live.features };
      for (const [key, f] of Object.entries(version.features)) {
        if (live.features[key]) features[key] = layer(live.features[key], f);
        else (missing.features ??= []).push(f.label);
      }
      state.features = features;
    } else if (part === 'menus') {
      const was = new Map(version.menus.map((r) => [r.id, r]));
      state.menus = live.menus.map((r) => was.get(r.id) ?? r);
    } else (state as unknown as Record<string, unknown>)[part] = layer(live[part], version[part]);
  }
  return { state, missing };
}

/** An audience that has a default plan now never ends up without one, and has only one. */
function keepDefault(live: ConfigState['plans'], next: ConfigState['plans']): ConfigState['plans'] {
  const out = { ...next };
  for (const audience of ['workspace', 'personal'] as const) {
    const now = Object.keys(live).find(
      (id) => live[id]!.isDefault && live[id]!.audience === audience,
    );
    const chosen = Object.keys(out).filter(
      (id) => out[id]!.isDefault && out[id]!.audience === audience,
    );
    if (!chosen.length && now && out[now]!.audience === audience)
      out[now] = { ...out[now]!, isDefault: true };
    // The restored one wins over the one that is the default today.
    if (chosen.length > 1 && now && chosen.includes(now))
      out[now] = { ...out[now]!, isDefault: false };
  }
  return out;
}

/** One plan made the default takes it from the others, as saving it does. */
export function withPlan(plans: ConfigState['plans'], id: string, plan: PlanState) {
  const out = { ...plans, [id]: plan };
  if (plan.isDefault)
    for (const [k, p] of Object.entries(out))
      if (k !== id && p.isDefault && p.audience === plan.audience)
        out[k] = { ...p, isDefault: false };
  return out;
}

// ─── differences in words ───────────────────────────────────────────────────

const RANK: Record<string, number> = { on: 0, live: 0, beta: 0, locked: 1, off: 2 };
const opensAccess = (before: string, after: string) => RANK[after]! < RANK[before]!;

export function planFields(
  before: PlanState,
  after: PlanState,
  features: ConfigState['features'],
): ConfigField[] {
  const out: ConfigField[] = [];
  const put = (field: string, b: string, a: string, opens = false) => {
    if (b !== a) out.push({ field, before: b, after: a, ...(opens ? { opens } : {}) });
  };
  const who = (p: PlanState) => (p.audience === 'workspace' ? 'Workspaces' : 'Personal accounts');
  put('Who it’s for', who(before), who(after));
  put('Default plan', before.isDefault ? 'Yes' : 'No', after.isDefault ? 'Yes' : 'No');
  put('Card label', before.highlight ?? 'None', after.highlight ?? 'None');
  put('Colour', before.color ?? 'None', after.color ?? 'None');
  for (const key of [...new Set([...Object.keys(before.rules), ...Object.keys(after.rules)])]) {
    const b = before.rules[key] ?? null;
    const a = after.rules[key] ?? null;
    if (sameConfig(b, a)) continue;
    const plain = features[key]?.defaultAccess ?? 'on';
    const field = features[key]?.label ?? key;
    const [bw, aw] = [ruleWords(b), ruleWords(a)];
    // Different choices of the same number read the same.
    out.push({
      field,
      before: bw,
      after: bw === aw ? `${aw}, with different choices` : aw,
      ...(opensAccess(b?.access ?? plain, a?.access ?? plain) ? { opens: true } : {}),
    });
  }
  return out;
}

export function featureFields(before: FeatureState, after: FeatureState): ConfigField[] {
  return settingChanges(before, after).map((c) => ({
    ...c,
    ...((c.field === 'Status' && opensAccess(before.rollout, after.rollout)) ||
    (c.field === 'When a plan doesn’t mention it' &&
      opensAccess(before.defaultAccess, after.defaultAccess))
      ? { opens: true }
      : {}),
  }));
}

function menuFields(before: MenuRow[], after: MenuRow[]): ConfigField[] {
  const by = (rows: MenuRow[]) => Object.fromEntries(rows.map((r) => [r.id, r]));
  const [was, will] = [by(before), by(after)];
  return (['work', 'social', 'business'] as const).flatMap((side) => {
    const [o1, o2] = [menuOrder(side, was), menuOrder(side, will)];
    const moved = movedIds(o1, o2);
    return o2.flatMap((id): ConfigField[] => {
      const [b, a] = [was[id], will[id]];
      if (!b || !a) return [];
      const name = navSection(id)!.label;
      const words = (r: MenuRow, order: string[]) =>
        [
          r.hidden ? 'Hidden' : 'Shown',
          (b.label ?? name) !== (a.label ?? name) ? `“${r.label ?? name}”` : null,
          moved.has(id) ? `place ${order.indexOf(id) + 1}` : null,
        ]
          .filter(Boolean)
          .join(', ');
      const [x, y] = [words(b, o1), words(a, o2)];
      return x === y ? [] : [{ field: name, before: x, after: y }];
    });
  });
}

const humanise = (path: string[]) => {
  const s = path
    .map((p) => p.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]/g, ' '))
    .join(': ')
    .toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
function valueWords(path: string[], v: unknown): string {
  const last = path.at(-1) ?? '';
  if (v === undefined) return 'Not set';
  if (v === null) return last === 'recipients' ? 'Every admin' : 'No limit';
  if (typeof v === 'boolean') return v ? 'On' : 'Off';
  if (typeof v === 'number') return /bytes$/i.test(last) ? formatBytes(v) : String(v);
  if (typeof v === 'string') return v;
  if (last === 'recipients') return `${(v as unknown[]).length} chosen`;
  if (Array.isArray(v) && v.every((x) => typeof x === 'string'))
    return v.length ? v.join(', ') : 'None';
  return Array.isArray(v) ? `${v.length} levels` : 'Set';
}

/** Any other settings: every value that is different, by its place. */
export function valueFields(before: unknown, after: unknown, path: string[] = []): ConfigField[] {
  if (isObject(before) && isObject(after))
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((k) =>
      valueFields(before[k], after[k], [...path, k]),
    );
  if (sameConfig(before ?? null, after ?? null)) return [];
  const [b, a] = [valueWords(path, before), valueWords(path, after)];
  return [{ field: humanise(path), before: b, after: a === b ? `${a}, changed` : a }];
}

const WHOLE: Partial<Record<ConfigPart, string>> = {
  menus: 'Menu for everyone',
  content: 'Content rules',
  storage: 'Storage for new workspaces and accounts',
  signup: 'Workspace sign-up',
  healthAlerts: 'Health alerts',
  permissions: 'What each role may do',
  safety: 'Safety settings',
};

/** Everything that differs between two states, in words. */
export function changesBetween(
  before: ConfigState,
  after: ConfigState,
  parts: readonly ConfigPart[] = CONFIG_PARTS,
): ConfigChange[] {
  const out: ConfigChange[] = [];
  const put = (part: ConfigPart, key: string, label: string, fields: ConfigField[]) => {
    if (fields.length) out.push({ part, key, label, fields });
  };
  for (const part of parts) {
    if (part === 'plans') {
      for (const [id, p] of Object.entries(after.plans))
        if (before.plans[id])
          put(part, id, p.name, planFields(before.plans[id], p, before.features));
    } else if (part === 'features') {
      for (const [key, f] of Object.entries(after.features))
        if (before.features[key])
          put(part, key, before.features[key].label, featureFields(before.features[key], f));
    } else {
      const fields =
        part === 'menus'
          ? menuFields(before.menus, after.menus)
          : part === 'signup'
            ? signupFields(before.signup, after.signup)
            : valueFields(before[part], after[part]);
      put(part, 'all', WHOLE[part]!, fields);
    }
  }
  return out;
}

const signupFields = (b: ConfigState['signup'], a: ConfigState['signup']): ConfigField[] =>
  b.workspaceSignup === a.workspaceSignup
    ? []
    : [
        {
          field: 'Anyone can create a workspace',
          before: b.workspaceSignup ? 'Yes' : 'No',
          after: a.workspaceSignup ? 'Yes' : 'No',
          ...(a.workspaceSignup ? { opens: true } : {}),
        },
      ];
