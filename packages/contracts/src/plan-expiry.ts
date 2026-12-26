import { z } from 'zod';

/**
 * Plan expiry (docs/plan-expiry.md). When an organization's plan has an end date, the dates decide what its people
 * may do: everything while the plan runs (with reminders before the end), everything during the grace period after
 * it, then read-only or a full lock until it is renewed. Access is worked out from the stored dates and the server's
 * clock on every request, so it is exact and needs nobody to sign in; the server's sweep only records each stage once
 * (notifications, emails, audit). Nothing is ever deleted, and Chat with Support keeps working while locked.
 *
 * The dates come from one of two places:
 * - `manual`: a plan the Console Admin assigned with an end date (Billing → Organizations).
 * - `partner`: an organization made by SampForce follows its SampForce plan dates
 *   (`PUT /v1/partner/orgs/{id}/plan`).
 * Plans paid online through Stripe follow Stripe's own payment rules instead, and trials and plans without an end
 * date never lock.
 */

/** The `details.reason` of a request refused because the plan ended (403). */
export const PLAN_LOCKED = 'plan_locked';

export function isPlanLockedError(e: { details?: unknown } | null | undefined): boolean {
  return (e?.details as { reason?: unknown } | null | undefined)?.reason === PLAN_LOCKED;
}

/** Where an organization is: no end date, running, in the reminder window, in grace, or locked. */
export const PLAN_EXPIRY_STAGES = ['none', 'active', 'reminder', 'grace', 'locked'] as const;
export type PlanExpiryStage = (typeof PLAN_EXPIRY_STAGES)[number];

/** What people may do: everything, read only (history, settings, support), or only support and renewal. */
export const PLAN_ACCESS = ['full', 'read_only', 'locked'] as const;
export type PlanAccess = (typeof PLAN_ACCESS)[number];

export const PLAN_LOCK_MODES = ['read_only', 'locked'] as const;
export type PlanLockMode = (typeof PLAN_LOCK_MODES)[number];

export const PLAN_LOCK_MODE_LABEL: Record<PlanLockMode, string> = {
  read_only: 'Read only (history stays readable)',
  locked: 'Full lock (only renewal and support)',
};

export const PLAN_EXPIRY_STAGE_LABEL: Record<PlanExpiryStage, string> = {
  none: 'No end date',
  active: 'Active',
  reminder: 'Expiring soon',
  grace: 'Grace period',
  locked: 'Locked',
};

const DAY = 86_400_000;
const Wording = z.string().trim().max(400);

/** The Console Admin's default rules for every organization (platform setting `plan-expiry`). */
export const PlanExpiryRulesSchema = z
  .object({
    /** Off: end dates are shown but nothing locks and no reminders are sent. */
    enabled: z.boolean(),
    /** Reminders before the end date, in days (each sent once per end date). */
    reminderDays: z
      .array(z.number().int().min(1).max(90))
      .max(10)
      .transform((d) => [...new Set(d)].sort((a, b) => b - a)),
    /** Days after the end date during which everything still works (the expired card shows how many are left). */
    graceDays: z.number().int().min(0).max(60),
    /** What happens once the grace period is over. */
    lockMode: z.enum(PLAN_LOCK_MODES),
    /** Email the organization's Super Admins (owner and admins) at each stage, besides the in-app notice. */
    emails: z.boolean(),
    /** Extra words shown under the standard text (empty: the standard text alone). */
    messages: z.object({ reminder: Wording, expired: Wording, locked: Wording }),
  })
  .strict();
export type PlanExpiryRules = z.infer<typeof PlanExpiryRulesSchema>;

export const DEFAULT_PLAN_EXPIRY_RULES: PlanExpiryRules = {
  enabled: true,
  reminderDays: [30, 15, 7, 3, 1],
  graceDays: 7,
  lockMode: 'read_only',
  emails: true,
  messages: { reminder: '', expired: '', locked: '' },
};

/** Reads stored rules; anything missing or broken falls back to the default. */
export function parsePlanExpiryRules(raw: unknown): PlanExpiryRules {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const merged = {
    ...DEFAULT_PLAN_EXPIRY_RULES,
    ...r,
    messages: {
      ...DEFAULT_PLAN_EXPIRY_RULES.messages,
      ...(r.messages && typeof r.messages === 'object' ? r.messages : {}),
    },
  };
  const ok = PlanExpiryRulesSchema.safeParse(merged);
  return ok.success ? ok.data : DEFAULT_PLAN_EXPIRY_RULES;
}

/** One organization's own rules over the defaults (only what is set here differs). */
export const PlanExpiryOverrideSchema = z
  .object({
    enabled: z.boolean().optional(),
    reminderDays: PlanExpiryRulesSchema.shape.reminderDays.optional(),
    graceDays: PlanExpiryRulesSchema.shape.graceDays.optional(),
    lockMode: z.enum(PLAN_LOCK_MODES).optional(),
    emails: z.boolean().optional(),
  })
  .strict();
export type PlanExpiryOverride = z.infer<typeof PlanExpiryOverrideSchema>;

export function effectivePlanExpiryRules(
  rules: PlanExpiryRules,
  override: unknown,
): PlanExpiryRules {
  const o = PlanExpiryOverrideSchema.safeParse(override ?? {});
  return o.success ? { ...rules, ...o.data } : rules;
}

export interface PlanExpiryInput {
  /** Where the end date comes from; null = nothing to follow (no plan, Stripe, trial). */
  source: 'manual' | 'partner' | null;
  endsAt: Date | string | null;
  /** SampForce's own grace end, when it sent one (else the rules' grace days apply). */
  graceEndsAt?: Date | string | null;
  /** The Console Admin moved the end date out (Extend). */
  extendedUntil?: Date | string | null;
  /** The Console Admin unlocked the organization until then (Unlock). */
  unlockedUntil?: Date | string | null;
}

export interface PlanExpiryState {
  stage: PlanExpiryStage;
  access: PlanAccess;
  source: 'manual' | 'partner' | null;
  /** The end date in force (an extension included). */
  endsAt: string | null;
  graceEndsAt: string | null;
  /** Whole days until the end date (0 on the last day, negative after it); null without an end date. */
  daysLeft: number | null;
  /** Whole days of grace left; null outside the grace period. */
  graceDaysLeft: number | null;
  /** The reminder this falls into (30, 15, 7, 3 or 1 by default); null outside the reminder window. */
  reminderDay: number | null;
  unlockedUntil: string | null;
  lockMode: PlanLockMode;
}

const time = (d: Date | string | null | undefined) =>
  d === null || d === undefined ? null : new Date(d).getTime();
const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

/** The organization's stage and access right now. Pure: the same dates and clock give the same answer. */
export function planExpiryOf(
  input: PlanExpiryInput,
  rules: PlanExpiryRules,
  now: Date = new Date(),
): PlanExpiryState {
  const t = now.getTime();
  const base = time(input.endsAt);
  const ext = time(input.extendedUntil);
  const end = base === null ? null : Math.max(base, ext ?? base);
  const unlocked = time(input.unlockedUntil);
  const sent = time(input.graceEndsAt);
  const graceEnd =
    end === null
      ? null
      : ext !== null && ext > (base ?? 0)
        ? end + rules.graceDays * DAY
        : (sent ?? end + rules.graceDays * DAY);
  const out = (
    stage: PlanExpiryStage,
    access: PlanAccess,
    extra: Partial<PlanExpiryState> = {},
  ) => ({
    stage,
    access,
    source: input.source,
    endsAt: iso(end),
    graceEndsAt: iso(graceEnd),
    daysLeft: end === null ? null : Math.floor((end - t) / DAY),
    graceDaysLeft: null,
    reminderDay: null,
    unlockedUntil: unlocked !== null && unlocked > t ? iso(unlocked) : null,
    lockMode: rules.lockMode,
    ...extra,
  });
  if (!input.source || end === null || !rules.enabled) return out('none', 'full');
  if (t < end) {
    const left = (end - t) / DAY;
    const due = rules.reminderDays.filter((d) => left <= d);
    const reminderDay = due.length ? Math.min(...due) : null;
    return out(reminderDay === null ? 'active' : 'reminder', 'full', { reminderDay });
  }
  if (graceEnd !== null && t < graceEnd)
    return out('grace', 'full', { graceDaysLeft: Math.ceil((graceEnd - t) / DAY) });
  const unlockedNow = unlocked !== null && unlocked > t;
  return out('locked', unlockedNow ? 'full' : rules.lockMode);
}

/**
 * Requests that keep working while an organization is locked, whatever the lock: signing in and out, devices,
 * the person's own settings, notifications, Chat with Support (support requests), billing and renewal, and what the
 * apps need to open. Read only adds every read (GET) and the message sync, so history stays readable.
 */
const OPEN_WHEN_LOCKED: { path: RegExp; methods?: string[] }[] = [
  { path: /^\/v1\/(auth|devices|client-errors|system|plan-expiry|billing|support)(\/|$)/ },
  { path: /^\/v1\/notifications(\/|$)/ },
  { path: /^\/v1\/me(\/|$)/ },
  { path: /^\/v1\/branding(\/|$)/, methods: ['GET'] },
  { path: /^\/v1\/(entitlements|features|help)(\/|$)/, methods: ['GET'] },
];
const OPEN_WHEN_READ_ONLY: { path: RegExp; methods?: string[] }[] = [
  { path: /./, methods: ['GET', 'HEAD'] },
  // The message sync only reads; receipts and presence only mark what was seen.
  { path: /^\/v1\/sync$/ },
  { path: /^\/v1\/(receipts|presence)(\/|$)/ },
];

const API_PREFIX_RE = /^\/api(?=\/)/;

/** Whether a request may pass for this access. Messages in a support chat are checked separately. */
export function allowedWhilePlanEnded(access: PlanAccess, method: string, url: string): boolean {
  if (access === 'full') return true;
  const path = url.split('?')[0]!.replace(API_PREFIX_RE, '');
  const m = method.toUpperCase();
  const hit = (list: typeof OPEN_WHEN_LOCKED) =>
    list.some((o) => o.path.test(path) && (!o.methods || o.methods.includes(m)));
  if (hit(OPEN_WHEN_LOCKED)) return true;
  return access === 'read_only' && hit(OPEN_WHEN_READ_ONLY);
}

/** `POST /v1/conversations/{id}/messages`: the conversation, so a support chat can still be answered. */
export function messageSendTarget(method: string, url: string): string | null {
  if (method.toUpperCase() !== 'POST') return null;
  const path = url.split('?')[0]!.replace(API_PREFIX_RE, '');
  return /^\/v1\/conversations\/([^/]+)\/messages$/.exec(path)?.[1] ?? null;
}

/** `GET /v1/plan-expiry`: what the organization's own people see. */
export interface MyPlanExpiry extends PlanExpiryState {
  planName: string | null;
  /** The person may renew (the organization's owner); everyone else is told to ask the owner. */
  canRenew: boolean;
  ownerName: string | null;
  /** The Console Admin's extra words for the current stage ('' = none). */
  message: string;
  /** Set when the plan was renewed after it ended: the app shows "Welcome back!" once per value. */
  renewedAt: string | null;
  /** Renewal happens in SampForce for organizations made by SampForce, in SampBidx for those made by SampBidx. */
  renewIn: 'sampconnect' | 'sampforce' | 'sampbidx';
}

/** One organization in the Console's "Expiring soon" list. */
export interface PlanExpiryOrgRow {
  tenantId: string;
  name: string;
  planName: string | null;
  state: PlanExpiryState;
  /** Its own rules over the defaults; null = the defaults. */
  override: PlanExpiryOverride | null;
  extendedUntil: string | null;
  partner: string | null;
  ownerEmail: string | null;
}

export interface PlanExpiryConsoleView {
  rules: PlanExpiryRules;
  orgs: PlanExpiryOrgRow[];
  counts: Record<PlanExpiryStage, number>;
}

export const PlanExpiryExtendSchema = z.object({ until: z.iso.datetime({ offset: true }) });
export const PlanExpiryRenewSchema = z.object({ endsAt: z.iso.datetime({ offset: true }) });
export const PlanExpiryUnlockSchema = z.object({
  /** Unlocked until then; null takes an earlier unlock back. */
  until: z.iso.datetime({ offset: true }).nullable(),
});
export const PlanExpiryMessageSchema = z.object({ text: z.string().trim().min(1).max(1000) });
export const PlanExpiryOverrideRequestSchema = z.object({
  override: PlanExpiryOverrideSchema.nullable(),
});

/** `PUT /v1/partner/orgs/{externalOrgId}/plan`: SampForce's plan dates for one organization. */
export const PartnerPlanSchema = z.object({
  planName: z.string().trim().min(1).max(80),
  /** null: no end date (never locks). */
  endsAt: z.iso.datetime({ offset: true }).nullable(),
  /** SampForce's own grace end; absent = SampConnect's grace rules. */
  graceEndsAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type PartnerPlan = z.input<typeof PartnerPlanSchema>;

/** One recorded stage (each once per end date): notifications, emails and the audit come from it. */
export type PlanExpiryEventKind = 'reminder' | 'expired' | 'locked' | 'renewed';
