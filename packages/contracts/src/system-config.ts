import { z } from 'zod';
import {
  PlanEntitlementsInputSchema,
  type FeatureAccess,
  type PlanAudience,
  type PlanEntitlements,
} from './entitlements.js';
import { FeatureBulkSchema } from './feature-control.js';
import { TENANT_ROLES, type TenantRole } from './permissions.js';
import type { PlatformPermission } from './platform.js';
import {
  NAV_SECTIONS,
  SaveSectionLayoutSchema,
  navSection,
  sectionState,
  type NavSectionSide,
  type SectionSetting,
  type SectionState,
} from './sections.js';

/**
 * Drafts, saved versions, preview and rollback of the console's settings
 * (docs/configuration.md). Secrets, people and organizations are never part of a version.
 */
export const CONFIG_PARTS = [
  'plans',
  'features',
  'menus',
  'content',
  'storage',
  'signup',
  'healthAlerts',
  'permissions',
  'safety',
] as const;
export type ConfigPart = (typeof CONFIG_PARTS)[number];

export const CONFIG_PART_INFO: Record<
  ConfigPart,
  {
    label: string;
    /** Changing it on its own page needs this; seeing and restoring it here does too. */
    needs: PlatformPermission;
    /**
     * False: kept to compare with, never restored. What people may do and what safety checks
     * could have been tightened for a reason, so going back is a decision for their own page.
     */
    restorable: boolean;
  }
> = {
  plans: { label: 'Plan features and limits', needs: 'billing.manage', restorable: true },
  features: { label: 'Feature settings', needs: 'billing.manage', restorable: true },
  menus: { label: 'Sections & menus', needs: 'billing.manage', restorable: true },
  content: { label: 'Content rules', needs: 'content.manage', restorable: true },
  storage: { label: 'Storage defaults', needs: 'orgs.manage', restorable: true },
  signup: { label: 'Workspace sign-up', needs: 'orgs.manage', restorable: true },
  healthAlerts: { label: 'Health alerts', needs: 'system.manage', restorable: true },
  permissions: { label: 'Role permissions', needs: 'permissions.manage', restorable: false },
  safety: { label: 'Safety settings', needs: 'safety.manage', restorable: false },
};

/** One setting that is different, in words. */
export interface ConfigField {
  field: string;
  before: string;
  after: string;
  /** People get something they don't have now (a feature comes back, sign-up opens). */
  opens?: boolean;
}

export interface ConfigChange {
  part: ConfigPart;
  /** The plan, the feature, or `all` for parts that are one thing. */
  key: string;
  label: string;
  fields: ConfigField[];
}

// ─── draft ──────────────────────────────────────────────────────────────────

/** POST /v1/platform/config/draft: the same bodies as saving, but nothing goes live. */
export const ConfigDraftAddSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('plan'),
    planId: z.string().min(1).max(64),
    body: PlanEntitlementsInputSchema,
  }),
  z.object({ kind: z.literal('features'), body: FeatureBulkSchema }),
  z.object({ kind: z.literal('menus'), body: SaveSectionLayoutSchema }),
]);
export type ConfigDraftAdd = z.input<typeof ConfigDraftAddSchema>;

export interface ConfigDraftItem extends ConfigChange {
  id: string;
  /** The live setting changed after this was drafted: keep the draft's version or remove it. */
  conflict: boolean;
  /** The plan or feature was deleted meanwhile. */
  gone: boolean;
  at: string;
  byName: string | null;
  /** The drafted values, to go on editing them on their own page. */
  plan?: Omit<PlanEntitlements, 'planId'>;
  menu?: { id: string; label: string | null; order: number | null; hidden: boolean }[];
}

export interface ConfigDraft {
  items: ConfigDraftItem[];
  /** Sent back when publishing, so nobody publishes something they haven't seen. */
  stamp: string;
}

export const PublishConfigSchema = z.object({
  stamp: z.string().min(1).max(100),
  note: z.string().trim().max(200).default(''),
});
export type PublishConfigRequest = z.input<typeof PublishConfigSchema>;

// ─── versions ───────────────────────────────────────────────────────────────

export const CONFIG_VERSION_REASONS = ['manual', 'publish', 'restore'] as const;
export type ConfigVersionReason = (typeof CONFIG_VERSION_REASONS)[number];
/** The oldest automatic versions go first; versions saved by hand stay until deleted. */
export const MAX_CONFIG_VERSIONS = 100;

export const SaveConfigVersionSchema = z.object({ name: z.string().trim().min(1).max(80) });

export interface ConfigVersion {
  id: string;
  name: string;
  /** Saved by hand, or automatically just before something was published or restored. */
  reason: ConfigVersionReason;
  at: string;
  byName: string | null;
}

/** GET /v1/platform/config */
export interface ConfigView {
  /** null: this admin can't change plans, features and menus. */
  draft: ConfigDraft | null;
  versions: ConfigVersion[];
}

/** GET /v1/platform/config/versions/:id: what restoring it would change now. */
export interface ConfigCompare {
  version: ConfigVersion;
  stamp: string;
  parts: {
    part: ConfigPart;
    /** false: this admin may not see or change this part. */
    allowed: boolean;
    changes: ConfigChange[];
    /** Plans and features of the version that no longer exist. */
    missing: string[];
  }[];
}

export const RestoreConfigSchema = z.object({
  stamp: z.string().min(1).max(100),
  parts: z.array(z.enum(CONFIG_PARTS)).min(1),
  note: z.string().trim().max(200).default(''),
});
export type RestoreConfigRequest = z.input<typeof RestoreConfigSchema>;

// ─── preview ────────────────────────────────────────────────────────────────

/** GET /v1/platform/config/preview: the draft, or a version, as one workspace or plan has it. */
export const ConfigPreviewQuerySchema = z
  .object({
    tenantId: z.string().min(1).max(64).optional(),
    /** A plan for personal accounts, instead of a workspace. */
    planId: z.string().min(1).max(64).optional(),
    role: z.enum(TENANT_ROLES).default('owner'),
    versionId: z.string().min(1).max(64).optional(),
    /** With a version: only these parts of it (comma separated). */
    parts: z.string().max(200).optional(),
  })
  .refine((q) => !!q.tenantId !== !!q.planId, 'Choose a workspace or a plan');
export type ConfigPreviewQuery = z.input<typeof ConfigPreviewQuerySchema>;

export interface PreviewSection {
  id: string;
  side: NavSectionSide;
  label: string;
  state: SectionState;
}
export interface ConfigPreview {
  name: string;
  role: TenantRole | null;
  audience: PlanAudience;
  plan: { before: string | null; after: string | null };
  menu: { before: PreviewSection[]; after: PreviewSection[] };
  /** Only features that change for them. */
  features: {
    key: string;
    label: string;
    before: string;
    after: string;
    effect: 'gained' | 'lost' | 'changed';
  }[];
}

/**
 * The ids that really moved between two orders: the fewest that explain the difference, so
 * dragging one section up doesn't mark everything below it.
 */
export function movedIds(before: string[], after: string[]): Set<string> {
  const a = before.filter((x) => after.includes(x));
  const b = after.filter((x) => before.includes(x));
  // Longest common subsequence, from the end.
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      len[i]![j] =
        a[i] === b[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!);
  const moved = new Set(b);
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (a[i] === b[j]) {
      moved.delete(b[j]!);
      i++;
      j++;
    } else if (len[i + 1]![j]! > len[i]![j + 1]!) i++;
    else j++;
  return moved;
}

/** Section ids of one side in the order people see them; untouched ones keep the usual order. */
export function menuOrder(
  side: NavSectionSide,
  settings: Record<string, { order: number | null } | undefined>,
): string[] {
  return NAV_SECTIONS.map((s, i) => ({ s, at: settings[s.id]?.order ?? 1000 + i }))
    .filter(({ s }) => s.side === side)
    .sort((a, b) => a.at - b.at)
    .map(({ s }) => s.id);
}

/** The menu as the apps draw it: order, names, locks, without what is hidden or not built yet. */
export function previewMenu(
  features: Record<string, { access: FeatureAccess; hidden?: boolean } | undefined>,
  settings: Record<string, SectionSetting | undefined>,
): PreviewSection[] {
  return (['work', 'social', 'business'] as const)
    .flatMap((side) => menuOrder(side, settings))
    .map((id) => ({ s: navSection(id)!, set: settings[id] }))
    .filter(({ s }) => !s.planned)
    .map(({ s, set }) => ({
      id: s.id,
      side: s.side,
      label: set?.label ?? s.label,
      state: sectionState(s.id, features, set),
    }))
    .filter((s) => s.state !== 'hidden');
}
