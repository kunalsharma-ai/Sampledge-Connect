import { z } from 'zod';

/**
 * Maintenance mode and announcements (docs/maintenance.md): what console admins tell everyone
 * who uses SampConnect. During maintenance the server refuses work with MAINTENANCE and the apps
 * behave as if they were offline: saved chats stay readable, and what people write waits.
 */

/** `details.reason` of the UNAVAILABLE answer while maintenance is on. */
export const MAINTENANCE = 'maintenance';

export function isMaintenanceError(e: { details?: unknown } | null | undefined): boolean {
  return (e?.details as { reason?: unknown } | null | undefined)?.reason === MAINTENANCE;
}

const when = z.iso.datetime({ offset: true }).nullable();

export const MaintenanceSettingsSchema = z
  .object({
    on: z.boolean(),
    /** null = straight away. */
    startsAt: when,
    /** When it is expected to be over; null = not known. */
    endsAt: when,
    /** Opens again by itself at `endsAt`. Otherwise it stays until an admin turns it off. */
    autoEnd: z.boolean(),
    /** Shown to everyone, as typed; '' = the standard text in each person's language. */
    message: z.string().trim().max(300),
    /** Workspaces that keep working, to check everything before opening again. */
    allowTenants: z.array(z.string().max(64)).max(20),
  })
  .refine((m) => !m.on || !m.autoEnd || !!m.endsAt, {
    path: ['endsAt'],
    message: 'Choose when it ends, or turn off opening again by itself',
  })
  .refine((m) => !m.endsAt || !m.startsAt || Date.parse(m.endsAt) > Date.parse(m.startsAt), {
    path: ['endsAt'],
    message: 'The end has to be after the start',
  });
export type MaintenanceSettings = z.infer<typeof MaintenanceSettingsSchema>;

export const DEFAULT_MAINTENANCE: MaintenanceSettings = {
  on: false,
  startsAt: null,
  endsAt: null,
  autoEnd: false,
  message: '',
  allowTenants: [],
};

/** What everyone may know about maintenance; null = none on or planned. */
export type MaintenanceNotice = Pick<
  MaintenanceSettings,
  'startsAt' | 'endsAt' | 'autoEnd' | 'message'
>;
export type MaintenancePhase = 'off' | 'planned' | 'on';

/** Computed from the times, so it starts and ends on time without anyone pressing anything. */
export function maintenancePhase(
  m: Omit<MaintenanceNotice, 'message'> | null | undefined,
  now = Date.now(),
): MaintenancePhase {
  if (!m) return 'off';
  if (m.autoEnd && m.endsAt && Date.parse(m.endsAt) <= now) return 'off';
  return m.startsAt && Date.parse(m.startsAt) > now ? 'planned' : 'on';
}

// ─── announcements ──────────────────────────────────────────────────────────

export const ANNOUNCEMENT_TONES = ['info', 'success', 'warning'] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

export const ANNOUNCEMENT_AUDIENCES = [
  'everyone',
  'work',
  'personal',
  'workspaces',
  'plans',
] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];
export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  everyone: 'Everyone',
  work: 'Every workspace',
  personal: 'Every personal account',
  workspaces: 'Chosen workspaces',
  plans: 'Chosen plans',
};

export const AnnouncementInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Write a title').max(80),
    text: z.string().trim().max(500),
    tone: z.enum(ANNOUNCEMENT_TONES),
    /** "Read more"; https only. */
    link: z
      .url({ protocol: /^https$/, message: 'Use a full https:// address' })
      .max(500)
      .nullable(),
    audience: z.enum(ANNOUNCEMENT_AUDIENCES),
    tenantIds: z.array(z.string().max(64)).max(200),
    planIds: z.array(z.string().max(64)).max(50),
    /** null = straight away. */
    startsAt: when,
    /** null = until it is taken down. */
    endsAt: when,
    /** People can close it. */
    dismissible: z.boolean(),
  })
  .refine((a) => a.audience !== 'workspaces' || a.tenantIds.length > 0, {
    path: ['tenantIds'],
    message: 'Choose at least one workspace',
  })
  .refine((a) => a.audience !== 'plans' || a.planIds.length > 0, {
    path: ['planIds'],
    message: 'Choose at least one plan',
  })
  .refine((a) => !a.endsAt || Date.parse(a.endsAt) > (a.startsAt ? Date.parse(a.startsAt) : 0), {
    path: ['endsAt'],
    message: 'The end has to be after the start',
  });
export type AnnouncementInput = z.infer<typeof AnnouncementInputSchema>;

/** One announcement as the people it is for see it. */
export interface Announcement {
  id: string;
  title: string;
  text: string;
  tone: AnnouncementTone;
  link: string | null;
  startsAt: string | null;
  endsAt: string | null;
  dismissible: boolean;
}

export function announcementPhase(
  a: Pick<AnnouncementInput, 'startsAt' | 'endsAt'>,
  now = Date.now(),
): 'planned' | 'showing' | 'over' {
  if (a.endsAt && Date.parse(a.endsAt) <= now) return 'over';
  return a.startsAt && Date.parse(a.startsAt) > now ? 'planned' : 'showing';
}

/** GET /v1/system/status, also without signing in. */
export interface SystemStatus {
  maintenance: MaintenanceNotice | null;
  /** Copying is limited to messages (docs/copy-protection.md); missing = an older server. */
  copyProtection?: boolean;
}

/** GET /v1/system/notices: what this person should see (planned ones up to a day ahead). */
export interface SystemNotices extends SystemStatus {
  /** This workspace keeps working during maintenance. */
  exempt: boolean;
  announcements: Announcement[];
}

/** Socket event `system:changed`, to everyone. */
export interface SystemChangedEvent {
  /** Set when maintenance changed: apply it straight away. */
  maintenance?: MaintenanceNotice | null;
  /** Refetch the announcements. */
  announcements?: boolean;
  /** Set when the console switched copy protection: apply it straight away. */
  copyProtection?: boolean;
}

/** Refetch after a random wait of up to this long, so not every device asks at once. */
export const SYSTEM_REFETCH_SPREAD_MS = 5000;

// ─── copy protection ────────────────────────────────────────────────────────

/** GET and PUT /v1/platform/copy-protection (docs/copy-protection.md). On unless switched off. */
export const CopyProtectionSchema = z.object({ on: z.boolean() });
export type CopyProtection = z.infer<typeof CopyProtectionSchema>;

// ─── console ────────────────────────────────────────────────────────────────

export interface ConsoleAnnouncement extends AnnouncementInput {
  id: string;
  createdAt: string;
  createdBy: string | null;
  /** How many people closed it. */
  dismissed: number;
}

/** GET /v1/platform/notices */
export interface ConsoleNotices {
  maintenance: MaintenanceSettings;
  maintenanceChanged: { at: string; by: string | null } | null;
  /** Newest first; over ones stay in the list until they are deleted. */
  announcements: ConsoleAnnouncement[];
  workspaces: { tenantId: string; name: string }[];
  plans: { planId: string; name: string }[];
}

// ─── switches of the Master Console ─────────────────────────────────────────

/**
 * Switched off in the Master Console for everybody or for a group of people
 * (docs/master-console.md → Switches). The refusal also carries `reason: MAINTENANCE`, so an app
 * keeps its session and everything not sent yet; this tells it to close the workspace as well.
 */
export const CLOSING_SWITCHES = [
  'application',
  'client-access',
  'super-admin-access',
  'admin-access',
] as const;
export type ClosingSwitch = (typeof CLOSING_SWITCHES)[number];
export function closedBySwitch(details: unknown): ClosingSwitch | null {
  const c = (details as { closed?: unknown } | null | undefined)?.closed;
  return CLOSING_SWITCHES.find((s) => s === c) ?? null;
}
