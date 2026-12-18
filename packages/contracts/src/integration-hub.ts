import { z } from 'zod';
import type { CalendarApiKey, CalendarAddressCheck } from './calendar.js';
import { SAMPFORCE_PROVIDER_ID } from './calendar.js';
import type {
  IntegrationCategory,
  IntegrationProviderDef,
  IntegrationView,
} from './integration-settings.js';
import type { WorkspaceLimits, WorkspaceUsage } from './workspace-admins.js';

/**
 * Integrations hub (docs/integration-hub.md): every integration as a card, a guided connection,
 * and who may use it. Four layers, kept apart on purpose:
 *  1. Workspace connection: the admin connects the app once (settings in the database).
 *  2. Personal connection: each person connects their own account when the app needs it
 *     (a personal SampForce key, their own calendar link). One person's credentials are never
 *     used for anyone else.
 *  3. Assignment: who may use the integration (everyone, selected people and groups, admins).
 *  4. Features: which of its features those people get.
 */

export interface IntegrationFeature {
  key: string;
  label: string;
  description: string;
}

export interface IntegrationGuideStep {
  title: string;
  body: string;
}

export interface IntegrationCatalogEntry {
  /** The settings provider id where there is one (`sampforce.calendar`), else a catalogue id. */
  id: string;
  name: string;
  tagline: string;
  category: IntegrationCategory;
  /** Card artwork: a coloured tile with a short mark; `logo` is an official image when we have one. */
  brand: { color: string; mark: string; logo?: string; logoBackground?: string };
  whatItDoes: string[];
  dataAccess: string[];
  /** What SampConnect needs from the other app, in plain words. */
  needs: string[];
  features: IntegrationFeature[];
  /** How the workspace connects it. */
  auth: 'api_key' | 'calendar_link' | 'server_settings';
  /** Why this way (for example: SampForce works with keys, not OAuth). */
  authNote: string;
  /** Can the admin choose who uses it? Server-wide plumbing (email, calls) is for everyone. */
  assignable: boolean;
  /** What each person connects themselves, if anything. */
  personal: 'sampforce_key' | 'calendar_link' | null;
  /** Integration settings behind the workspace connection (null: nothing to set up centrally). */
  settingsProviderId: string | null;
  setupGuide: IntegrationGuideStep[];
}

export const CALENDAR_LINK_INTEGRATIONS = [
  'calendar.google',
  'calendar.outlook',
  'calendar.apple',
  'calendar.ical',
] as const;
export type CalendarLinkIntegration = (typeof CALENDAR_LINK_INTEGRATIONS)[number];

/** The hub integration behind an outside calendar the person added. */
export function feedIntegrationId(
  provider: 'google' | 'outlook' | 'apple' | 'other',
): CalendarLinkIntegration {
  return provider === 'other' ? 'calendar.ical' : `calendar.${provider}`;
}

/** Which calendar-link integration a pasted calendar address belongs to. */
export function calendarLinkIntegration(url: string): CalendarLinkIntegration {
  let host = '';
  try {
    host = new URL(url.replace(/^webcal:/i, 'https:')).hostname.toLowerCase();
  } catch {
    return 'calendar.ical';
  }
  if (host.endsWith('google.com') || host.endsWith('googleusercontent.com'))
    return 'calendar.google';
  if (
    host.endsWith('outlook.office365.com') ||
    host.endsWith('outlook.live.com') ||
    host.endsWith('office.com') ||
    host.endsWith('outlook.com')
  )
    return 'calendar.outlook';
  if (host.endsWith('icloud.com')) return 'calendar.apple';
  return 'calendar.ical';
}

const calendarLinkEntry = (
  id: CalendarLinkIntegration,
  name: string,
  color: string,
  mark: string,
  where: string,
): IntegrationCatalogEntry => ({
  id,
  name,
  tagline: `Show your ${name} busy times in SampConnect and close booking slots.`,
  category: 'crm',
  brand: { color, mark },
  whatItDoes: [
    `Each person adds their own ${name} as a private calendar link.`,
    'Busy times appear in their SampConnect calendar and close their booking link slots.',
    'Refreshed every 15 minutes, and on demand.',
  ],
  dataAccess: [
    'Start and end times of events (titles stay private, used only for the person themselves).',
    'Nothing is ever written back.',
  ],
  needs: [`The secret address (iCal / ICS link) of the person's ${name}.`],
  features: [
    {
      key: 'busy',
      label: 'Busy times',
      description: 'Busy times from this calendar close booking slots and show in the calendar.',
    },
  ],
  auth: 'calendar_link',
  authNote:
    'Read-only calendar links need no app password or OAuth app: each person pastes their own private link.',
  assignable: true,
  personal: 'calendar_link',
  settingsProviderId: null,
  setupGuide: [
    { title: 'Open your calendar settings', body: where },
    {
      title: 'Copy the secret address',
      body: 'Copy the private iCal / ICS address (it starts with https:// or webcal://). Keep it private: anyone with it can read your busy times.',
    },
    {
      title: 'Add it in SampConnect',
      body: 'Calendar → Other calendars → Add calendar, paste the link and press Add. SampConnect checks it straight away.',
    },
  ],
});

/** Integrations with a guided card. Others (email, calls, storage…) get a generic card. */
export const INTEGRATION_CATALOG: IntegrationCatalogEntry[] = [
  {
    id: SAMPFORCE_PROVIDER_ID,
    name: 'SampForce',
    tagline: 'Two-way calendar sync with SampForce CRM: book in SampForce, meet in SampConnect.',
    category: 'crm',
    brand: {
      color: '#0b1220',
      mark: 'SF',
      logo: '/integrations/sampforce-logo-dark.png',
      logoBackground: '#020617',
    },
    whatItDoes: [
      'Meetings booked in SampForce appear in SampConnect with a meeting room and join link.',
      'Meetings made in SampConnect appear in SampForce.',
      'Busy times close slots in both, so nobody is double-booked.',
      'SampForce can show live free times from each person’s SampConnect calendar.',
    ],
    dataAccess: [
      'Meetings of the people who may use SampForce: title, time, attendees, join link.',
      'Free and busy times of those people (no titles unless you allow it).',
      'Nothing else: no chats, files or contacts.',
    ],
    needs: [
      'A SampConnect key pasted into SampForce (SampConnect makes it for you).',
      'SampForce’s webhook address and signing secret, pasted back here.',
    ],
    features: [
      {
        key: 'meetings',
        label: 'Meeting sync',
        description:
          'Meetings booked in SampForce land in the person’s calendar, and theirs go to SampForce.',
      },
      {
        key: 'availability',
        label: 'Free and busy times',
        description: 'SampForce may read the person’s free times to book calls with clients.',
      },
    ],
    auth: 'api_key',
    authNote:
      'SampForce connects with a SampConnect key and a signed webhook (SampForce has no OAuth sign-in). SampConnect creates the key for you and checks both directions.',
    assignable: true,
    personal: 'sampforce_key',
    settingsProviderId: SAMPFORCE_PROVIDER_ID,
    setupGuide: [
      {
        title: 'Create the connection key',
        body: 'Press “Create connection key”. SampConnect shows the API address and a key, and checks that the address works from outside.',
      },
      {
        title: 'Paste both into SampForce',
        body: 'In SampForce open Settings → Integrations → SampConnect calendar, paste the API address and the key, and save.',
      },
      {
        title: 'Copy SampForce’s webhook details back',
        body: 'SampForce then shows a webhook address and a signing secret. Paste them in step 3 here.',
      },
      {
        title: 'Test and choose who uses it',
        body: 'Press “Test connection”, then pick the people or groups who may use SampForce.',
      },
    ],
  },
  calendarLinkEntry(
    'calendar.google',
    'Google Calendar',
    '#1a73e8',
    'G',
    'In Google Calendar on a computer: Settings → choose your calendar under “Settings for my calendars” → Integrate calendar → “Secret address in iCal format”.',
  ),
  calendarLinkEntry(
    'calendar.outlook',
    'Microsoft Outlook',
    '#0f6cbd',
    'O',
    'In Outlook on the web: Settings → Calendar → Shared calendars → Publish a calendar → choose “Can view when I’m busy” → Publish, then copy the ICS link.',
  ),
  calendarLinkEntry(
    'calendar.apple',
    'Apple iCloud Calendar',
    '#111827',
    'iC',
    'On icloud.com/calendar: next to the calendar press the share icon → tick “Public Calendar” → copy the link.',
  ),
  calendarLinkEntry(
    'calendar.ical',
    'Other calendar (iCal)',
    '#7c3aed',
    'ICS',
    'Any calendar app that can publish an iCal (.ics) link works: find “Publish”, “Share” or “Export as iCal” in its settings.',
  ),
];

/** The guided entry, or a generic one built from the settings provider. */
export function catalogEntryFor(
  id: string,
  provider?: IntegrationProviderDef | null,
): IntegrationCatalogEntry {
  const known = INTEGRATION_CATALOG.find((e) => e.id === id);
  if (known) return known;
  const name = provider?.label ?? id;
  return {
    id,
    name,
    tagline: provider?.description ?? '',
    category: provider?.category ?? 'communication',
    brand: { color: '#334155', mark: initials(name) },
    whatItDoes: provider?.description ? [provider.description] : [],
    dataAccess: ['Only what this service needs to do its job for your workspace.'],
    needs: (provider?.fields ?? [])
      .filter((f) => f.required)
      .map((f) => `${f.label}${f.help ? `: ${f.help}` : ''}`),
    features: [],
    auth: 'server_settings',
    authNote: 'Set up once for the whole workspace. Secrets are encrypted and never shown again.',
    assignable: false,
    personal: null,
    settingsProviderId: provider ? id : null,
    setupGuide: [],
  };
}

function initials(name: string) {
  const words = name.replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '•'
  );
}

// ---------- access ----------

export const INTEGRATION_ACCESS_MODES = ['everyone', 'selected', 'admins'] as const;
export type IntegrationAccessMode = (typeof INTEGRATION_ACCESS_MODES)[number];
export const INTEGRATION_ACCESS_MODE_LABELS: Record<IntegrationAccessMode, string> = {
  everyone: 'All workspace members',
  selected: 'Selected people and groups',
  admins: 'Administrators only',
};

export interface IntegrationAccessRule {
  integrationId: string;
  /** Off: nobody uses it, whatever the mode (the workspace connection stays saved). */
  enabled: boolean;
  mode: IntegrationAccessMode;
  userIds: string[];
  groupIds: string[];
  /**
   * People who never get it, whatever their groups or the mode say: a person's own restriction
   * can't be bypassed by group or workspace access (docs/integration-hub.md).
   */
  excludedUserIds: string[];
  /** Features switched off for everyone who has access. */
  disabledFeatures: string[];
  updatedAt: string | null;
  updatedByName: string | null;
}

/**
 * Integrations that are hidden and off unless someone grants them (Kunal, 2026-12-18): the
 * console must include them for the workspace (WorkspaceLimits.grantedIntegrations), and inside
 * the workspace nobody has them until the owner or an admin picks people, groups or everyone.
 */
export const INTEGRATIONS_OFF_BY_DEFAULT: readonly string[] = [SAMPFORCE_PROVIDER_ID];
export const isOffByDefault = (integrationId: string) =>
  INTEGRATIONS_OFF_BY_DEFAULT.includes(integrationId);

/**
 * No rule saved = everyone, every feature (how SampConnect worked before the hub), except the
 * integrations that are off by default: for those nobody has it until someone is chosen.
 */
export const defaultAccessRule = (integrationId: string): IntegrationAccessRule => ({
  integrationId,
  enabled: true,
  mode: isOffByDefault(integrationId) ? 'selected' : 'everyone',
  userIds: [],
  groupIds: [],
  excludedUserIds: [],
  disabledFeatures: [],
  updatedAt: null,
  updatedByName: null,
});

/** PUT /v1/admin/integration-hub/:id/access */
export const SaveIntegrationAccessSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(INTEGRATION_ACCESS_MODES),
  userIds: z.array(z.string().min(1).max(64)).max(5000).default([]),
  groupIds: z.array(z.string().min(1).max(64)).max(500).default([]),
  excludedUserIds: z.array(z.string().min(1).max(64)).max(5000).default([]),
  disabledFeatures: z.array(z.string().min(1).max(40)).max(50).default([]),
});
export type SaveIntegrationAccessRequest = z.input<typeof SaveIntegrationAccessSchema>;

// ---------- groups ----------

export interface MemberGroup {
  id: string;
  name: string;
  description: string;
  color: string;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export const GROUP_COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
] as const;

export const SaveMemberGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).default(''),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(GROUP_COLORS[0]),
  memberIds: z.array(z.string().min(1).max(64)).max(5000).default([]),
});
export type SaveMemberGroupRequest = z.input<typeof SaveMemberGroupSchema>;

// ---------- hub ----------

export const HUB_STATUSES = [
  'connected',
  'pending',
  'failed',
  'available',
  'off',
  'locked',
] as const;
export type HubStatus = (typeof HUB_STATUSES)[number];
export const HUB_STATUS_LABELS: Record<HubStatus, string> = {
  connected: 'Connected',
  pending: 'Pending',
  failed: 'Needs attention',
  available: 'Available',
  off: 'Off',
  locked: 'Not in your plan',
};

export interface IntegrationHubCard {
  entry: IntegrationCatalogEntry;
  status: HubStatus;
  /** One line under the status: what is missing or when it last worked. */
  statusText: string;
  /** The workspace connection settings (null for integrations with nothing to set up). */
  view: IntegrationView | null;
  access: IntegrationAccessRule;
  /** People who may use it (null = everyone in the workspace). */
  assignedCount: number | null;
  /** People who connected their own account. */
  personalConnections: number;
  lastSync: { at: string; ok: boolean; message: string | null } | null;
  /** False when SampConnect's console doesn't allow it for this workspace. */
  allowed: boolean;
}

/** GET /v1/admin/integration-hub */
export interface IntegrationHub {
  cards: IntegrationHubCard[];
  limits: WorkspaceLimits;
  usage: WorkspaceUsage;
  groups: MemberGroup[];
}

/** One line of an integration's activity log. */
export interface IntegrationActivity {
  id: string;
  at: string;
  label: string;
  actorName: string | null;
  detail: string | null;
}

// ---------- my integrations ----------

export interface MyIntegration {
  entry: IntegrationCatalogEntry;
  /** Feature keys this person may use. */
  features: string[];
  /** Whether the workspace connection is ready (SampForce saved; calendar links always). */
  workspaceReady: boolean;
  /** This person's own connection. */
  connection: {
    connected: boolean;
    detail: string;
    keys: CalendarApiKey[];
    calendars: number;
  };
}

/** GET /v1/me/integrations */
export interface MyIntegrations {
  items: MyIntegration[];
  /** The address SampForce calls (for personal keys). */
  apiBaseUrl: string;
}

/** POST /v1/me/integrations/sampforce/keys */
export interface MyIntegrationKeyIssued {
  key: string;
  apiBaseUrl: string;
  keyInfo: CalendarApiKey;
  check: CalendarAddressCheck | null;
}
