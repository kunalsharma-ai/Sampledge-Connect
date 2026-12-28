import { z } from 'zod';
import {
  FEATURE_ACCESS,
  FEATURE_ROLLOUTS,
  FeatureLimitSchema,
  describeLimit,
  type FeatureAccess,
  type FeatureDefinition,
  type FeatureRollout,
  type FeatureRule,
  type PlanAudience,
} from './entitlements.js';

/**
 * Feature Management (docs/feature-control.md): the console's one place to see and change every
 * feature, for everyone, a plan or a client. It writes the same rules the entitlement engine
 * reads (docs/entitlements.md), so there is no second source of truth.
 */

// ─── modules ────────────────────────────────────────────────────────────────

/** The part of the app a feature belongs to, in menu order. */
export const FEATURE_MODULES = [
  { id: 'messages', label: 'Messages' },
  { id: 'community', label: 'Teams & Channels' },
  { id: 'calls', label: 'Voice & video calls' },
  { id: 'meetings', label: 'Calendar & Meetings' },
  { id: 'calendar', label: 'My Calendar' },
  { id: 'knowledge', label: 'Knowledge Hub' },
  { id: 'vault', label: 'Vault' },
  { id: 'learning', label: 'Learning Hub' },
  { id: 'voice', label: 'Your Voice' },
  { id: 'live', label: 'VibeLive' },
  { id: 'files', label: 'Files & uploads' },
  { id: 'work', label: 'Projects, tasks & approvals' },
  { id: 'workspace', label: 'Workspace tools' },
  { id: 'games', label: 'Games' },
  { id: 'brain', label: 'Brain Arena' },
  { id: 'streaks', label: 'Streaks & Rewards' },
  { id: 'feed', label: 'Feed, posts & status' },
  { id: 'people', label: 'People & communities' },
  { id: 'profile', label: 'Profiles & insights' },
  { id: 'publishing', label: 'Social publishing' },
  { id: 'avatar', label: '3D Avatar Studio' },
  { id: 'look', label: 'Themes & animations' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'ai', label: 'AI' },
  { id: 'business', label: 'Business' },
  { id: 'custom', label: 'Added in the console' },
] as const;
export type FeatureModule = (typeof FEATURE_MODULES)[number]['id'];

const BY_PREFIX: Record<string, FeatureModule> = {
  messaging: 'messages',
  community: 'community',
  calls: 'calls',
  meetings: 'meetings',
  calendar: 'calendar',
  knowledge: 'knowledge',
  vault: 'vault',
  learning: 'learning',
  voice: 'voice',
  live: 'live',
  storage: 'files',
  games: 'games',
  brain: 'brain',
  streaks: 'streaks',
  social: 'feed',
  professional: 'profile',
  workspace: 'workspace',
  apps: 'workspace',
  integrations: 'workspace',
  ai: 'ai',
  avatar: 'avatar',
  creative: 'look',
  personalisation: 'look',
  notifications: 'notifications',
  business: 'business',
};
const BY_KEY: Record<string, FeatureModule> = {
  'messaging.games': 'games',
  'social.publishing': 'publishing',
  'social.accounts': 'publishing',
  'social.connections': 'people',
  'social.follow': 'people',
  'social.communities': 'people',
  'social.invites': 'people',
  'social.team_status': 'people',
  'professional.contacts': 'people',
  'professional.discovery': 'people',
  'workspace.projects': 'work',
  'workspace.tasks': 'work',
  'workspace.approvals': 'work',
  'workspace.reminders': 'work',
  'personalisation.profile_banner': 'profile',
};
export function featureModule(f: Pick<FeatureDefinition, 'key' | 'builtIn'>): FeatureModule {
  if (!f.builtIn) return 'custom';
  return BY_KEY[f.key] ?? BY_PREFIX[f.key.split('.')[0]!] ?? 'workspace';
}
export const featureModuleLabel = (id: FeatureModule) =>
  FEATURE_MODULES.find((m) => m.id === id)?.label ?? id;

// ─── the dashboard ──────────────────────────────────────────────────────────

/** How many clients (workspaces) get a feature, as their owner sees it. */
export interface FeatureClientCounts {
  on: number;
  /** On, with usage limits. */
  limited: number;
  locked: number;
  off: number;
  /** Set for that client only, whatever its plan says. */
  custom: number;
}

/** GET /v1/platform/feature-control */
export interface FeatureControlRow {
  key: string;
  label: string;
  /** The name in the code, when the console renamed it. */
  builtInLabel: string | null;
  description: string;
  module: FeatureModule;
  audiences: readonly PlanAudience[];
  builtIn: boolean;
  archived: boolean;
  enforcement: FeatureDefinition['enforcement'];
  rollout: FeatureRollout;
  /** What people get when their plan doesn't mention it. */
  defaultAccess: FeatureAccess;
  /** Switched off everywhere by the emergency switch; `rollout` still says what it was. */
  emergency: { at: string; byName: string; reason: string } | null;
  hidden: boolean;
  mandatory: boolean;
  order: number | null;
  /** Plans that say something about it. */
  plans: { planId: string; name: string; access: FeatureAccess; limits: number }[];
  clients: FeatureClientCounts;
  /** Workspaces whose owner narrowed it for a role, group or person. */
  narrowedIn: number;
  people30Days: number;
  uses30Days: number;
  lastChange: { at: string; byName: string | null } | null;
}

export interface FeatureControlView {
  features: FeatureControlRow[];
  plans: { planId: string; name: string; audience: PlanAudience; subscribers: number }[];
  clients: { tenantId: string; name: string; planName: string | null }[];
}

/** One client's result for one feature. */
export interface FeatureClientRow {
  tenantId: string;
  name: string;
  planName: string | null;
  access: FeatureAccess;
  limits: number;
  /** Where the result comes from. */
  from: 'everywhere' | 'client' | 'add-on' | 'plan' | 'default' | 'dependency';
}

export interface FeatureChangeEntry {
  id: string;
  at: string;
  byName: string | null;
  scope: 'feature' | 'plan' | 'client' | 'person';
  /** The plan's or client's name; null for the feature itself. */
  scopeName: string | null;
  /** Changed settings, in words the console shows as they are. */
  changes: { field: string; before: string; after: string }[];
  note: string;
}

/** GET /v1/platform/feature-control/:key */
export interface FeatureControlDetail {
  feature: FeatureControlRow;
  dependsOn: { key: string; label: string }[];
  neededBy: { key: string; label: string }[];
  clients: FeatureClientRow[];
  history: FeatureChangeEntry[];
}

// ─── bulk changes ───────────────────────────────────────────────────────────

export const FEATURE_BULK_MAX = 300;

/**
 * POST /v1/platform/feature-control/bulk. `everyone` changes the features themselves; `plans`
 * and `clients` set (or with `access: null` remove) their rule. A rule keeps the limits and
 * choices it already has unless `limits` is given.
 */
export const FeatureBulkSchema = z
  .object({
    keys: z.array(z.string().min(3).max(64)).min(1).max(FEATURE_BULK_MAX),
    target: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('everyone') }),
      z.object({
        kind: z.literal('plans'),
        ids: z.array(z.string().min(1).max(64)).min(1).max(200),
      }),
      z.object({
        kind: z.literal('clients'),
        ids: z.array(z.string().min(1).max(64)).min(1).max(500),
      }),
    ]),
    // everyone
    rollout: z.enum(FEATURE_ROLLOUTS).optional(),
    defaultAccess: z.enum(FEATURE_ACCESS).nullable().optional(),
    hidden: z.boolean().optional(),
    mandatory: z.boolean().optional(),
    // plans and clients
    access: z.enum(FEATURE_ACCESS).nullable().optional(),
    limits: z.array(FeatureLimitSchema).max(6).optional(),
    note: z.string().trim().max(200).default(''),
  })
  .superRefine((v, ctx) => {
    const everyone =
      v.rollout !== undefined ||
      v.defaultAccess !== undefined ||
      v.hidden !== undefined ||
      v.mandatory !== undefined;
    const rule = v.access !== undefined || v.limits !== undefined;
    if (v.target.kind === 'everyone' ? !everyone || rule : !rule || everyone)
      ctx.addIssue({
        code: 'custom',
        message: 'Choose what to change for this target',
        path: ['target'],
      });
  });
export type FeatureBulkRequest = z.input<typeof FeatureBulkSchema>;
export interface FeatureBulkResult {
  /** Features, plan rules or client rules that actually changed. */
  changed: number;
  view: FeatureControlView;
}

/** PUT /v1/platform/feature-control/order: features of one module, first to last. */
export const FeatureOrderSchema = z.object({
  keys: z.array(z.string().min(3).max(64)).min(1).max(FEATURE_BULK_MAX),
});

/** A rule in a few words, for history ("On, 20 per month"). */
export function ruleWords(r: FeatureRule | null): string {
  if (!r) return 'Not set';
  const a = r.access === 'on' ? 'On' : r.access === 'locked' ? 'Locked' : 'Off';
  const extra = [
    ...r.limits.map(
      (l) =>
        `${describeLimit({ ...l, days: l.days ?? null })}${l.scope === 'workspace' ? ' (shared)' : ''}`,
    ),
    r.allow ? `${r.allow.length} choice${r.allow.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  return [a, ...extra].join(', ');
}

// ─── calling rights ─────────────────────────────────────────────────────────

/** What a person may do in one call (docs/feature-control.md → Calling). */
export interface CallRights {
  voice: boolean;
  /** Turn the camera on. */
  video: boolean;
  screenShare: boolean;
}
export const ALL_CALL_RIGHTS: CallRights = { voice: true, video: true, screenShare: true };

/** Media sources the call server accepts from someone with these rights. */
export function publishSourcesWith<T extends string>(sources: readonly T[], r: CallRights): T[] {
  return sources.filter((s) =>
    s === 'camera' ? r.video : s.startsWith('screen_share') ? r.screenShare : true,
  );
}
