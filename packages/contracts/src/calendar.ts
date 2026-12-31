import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { Meeting } from './meetings.js';
import type { IntegrationProviderDef } from './integration-settings.js';

/**
 * Calendar & Meetings.
 *
 * Every calendar event is a meeting (meetings.ts) with a `calendar` block: its category, the
 * client it is with, internal notes, outcome, where it came from (SampConnect, a booking link
 * or SampForce) and its sync state with SampForce. Busy time that is not a meeting (a block,
 * leave, a SampForce block) is a CalendarBlock.
 *
 * The app's own calendar endpoints are under /v1/schedule. /v1/calendar is the SampForce
 * calendar API (Bearer API key per organization), matching SampForce's contract version 2.
 */

// ---------- categories, states, sources ----------

export const DEFAULT_CALENDAR_CATEGORIES = [
  { id: 'discovery', label: 'Client discovery call', color: '#0EA5E9' },
  { id: 'sales', label: 'Sales meeting', color: '#6366F1' },
  { id: 'demo', label: 'Product demonstration', color: '#A855F7' },
  { id: 'follow_up', label: 'Follow-up meeting', color: '#14B8A6' },
  { id: 'business', label: 'Business discussion', color: '#F59E0B' },
  { id: 'vendor', label: 'Vendor meeting', color: '#84CC16' },
  { id: 'internal', label: 'Internal team meeting', color: '#64748B' },
  { id: 'interview', label: 'Interview', color: '#EC4899' },
  { id: 'general', label: 'General meeting', color: '#3B82F6' },
] as const;

export const CalendarCategorySchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9_-]+$/, 'use lowercase letters, numbers, dashes and underscores'),
  label: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'use a #RRGGBB colour'),
});
export type CalendarCategory = z.infer<typeof CalendarCategorySchema>;

/**
 * What the host marks (or the system works out after the meeting): confirmed, tentative
 * (pending confirmation), completed, missed. Cancelled comes from the meeting status.
 */
export const CALENDAR_STATES = ['confirmed', 'tentative', 'completed', 'missed'] as const;
export const CalendarStateSchema = z.enum(CALENDAR_STATES);
export type CalendarState = z.infer<typeof CalendarStateSchema>;

/** What the calendar shows (colour-coded). */
export const CALENDAR_DISPLAY_STATUSES = [
  'confirmed',
  'pending',
  'completed',
  'cancelled',
  'rescheduled',
  'missed',
] as const;
export type CalendarDisplayStatus = (typeof CALENDAR_DISPLAY_STATUSES)[number];

export const CALENDAR_STATUS_LABELS: Record<CalendarDisplayStatus, string> = {
  confirmed: 'Confirmed',
  pending: 'Pending confirmation',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rescheduled: 'Rescheduled',
  missed: 'Missed',
};

export const CALENDAR_SOURCES = ['sampconnect', 'booking', 'sampforce'] as const;
export type CalendarSource = (typeof CALENDAR_SOURCES)[number];
export const CALENDAR_SOURCE_LABELS: Record<CalendarSource, string> = {
  sampconnect: 'SampConnect',
  booking: 'Booking link',
  sampforce: 'SampForce',
};

/** off: this meeting isn't sent to SampForce (not connected, or not a client meeting). */
export const SYNC_STATES = ['synced', 'pending', 'failed', 'action_required', 'off'] as const;
export type SyncState = (typeof SYNC_STATES)[number];
export const SYNC_STATE_LABELS: Record<SyncState, string> = {
  synced: 'Synced',
  pending: 'Sync pending',
  failed: 'Sync failed',
  action_required: 'Action required',
  off: 'Not synced',
};

export const CalendarClientSchema = z.object({
  name: z.string().trim().max(120).default(''),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'enter a valid email')
    .default(''),
  phone: z.string().trim().max(40).default(''),
  company: z.string().trim().max(120).default(''),
});
export type CalendarClient = z.infer<typeof CalendarClientSchema>;

/** The calendar block on a meeting, as clients see it. */
export const MeetingCalendarInfoSchema = z.object({
  category: z.string(),
  /** Set by the host or worked out after the meeting; null = nothing set (confirmed). */
  state: CalendarStateSchema.nullable(),
  /** Moved at least once after it was booked. */
  rescheduled: z.boolean(),
  client: CalendarClientSchema.nullable(),
  location: z.string(),
  /** Internal notes (never shown to guests, never sent to SampForce). */
  notes: z.string(),
  outcome: z.string(),
  source: z.enum(CALENDAR_SOURCES),
  /** The SampForce appointment, when it came from (or was sent to) SampForce. */
  sampforce: z
    .object({
      id: z.string().nullable(),
      url: z.string().nullable(),
      mtgRef: z.string().nullable(),
    })
    .nullable(),
  sync: z.object({
    state: z.enum(SYNC_STATES),
    at: z.string().datetime().nullable(),
    error: z.string().nullable(),
  }),
  bookingPageId: z.string().nullable(),
  followUpOf: z.string().nullable(),
  /** Shareable room link (the client's join link, or the in-app link). */
  joinUrl: z.string().nullable(),
  /** Booked meetings: how it happens (video, audio, in person, another tool's link). */
  format: z.enum(['video', 'audio', 'in_person', 'external']).optional(),
  externalUrl: z.string().optional(),
});
export type MeetingCalendarInfo = z.infer<typeof MeetingCalendarInfoSchema>;

/** Calendar fields on POST /v1/meetings and PATCH /v1/meetings/:id. */
export const CalendarFieldsInputSchema = z.object({
  category: z.string().trim().min(1).max(40).optional(),
  state: CalendarStateSchema.nullable().optional(),
  client: CalendarClientSchema.nullable().optional(),
  location: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(8000).optional(),
  outcome: z.string().trim().max(4000).optional(),
  followUpOf: ServerIdSchema.nullable().optional(),
});
export type CalendarFieldsInput = z.input<typeof CalendarFieldsInputSchema>;

/** PATCH /v1/schedule/events/:meetingId: notes, outcome, state (any attendee for notes). */
export const UpdateCalendarEventSchema = CalendarFieldsInputSchema;

// ---------- busy blocks ----------

export const CALENDAR_BLOCK_SOURCES = ['manual', 'sampforce', 'feed', 'business'] as const;

export const CalendarBlockSchema = z.object({
  blockId: ServerIdSchema,
  /** Whose time is blocked; null = the whole company. */
  userId: z.string().nullable(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  allDay: z.boolean(),
  title: z.string(),
  source: z.enum(CALENDAR_BLOCK_SOURCES),
  sampforceBlockId: z.string().nullable(),
  createdBy: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CalendarBlock = z.infer<typeof CalendarBlockSchema>;

const blockRange = (r: { startsAt?: string; endsAt?: string }) =>
  !r.startsAt ||
  !r.endsAt ||
  (Date.parse(r.endsAt) > Date.parse(r.startsAt) &&
    Date.parse(r.endsAt) - Date.parse(r.startsAt) <= 62 * 86_400_000);

/** POST /v1/schedule/blocks. `company: true` blocks everyone (admins only). */
export const CreateCalendarBlockSchema = z
  .object({
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    allDay: z.boolean().default(false),
    title: z.string().trim().max(120).default('Busy'),
    company: z.boolean().default(false),
  })
  .refine(blockRange, { message: 'end must be after start (max 62 days)', path: ['endsAt'] });
export type CreateCalendarBlockRequest = z.input<typeof CreateCalendarBlockSchema>;

export const UpdateCalendarBlockSchema = z
  .object({
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    allDay: z.boolean(),
    title: z.string().trim().max(120),
  })
  .partial()
  .refine(blockRange, { message: 'end must be after start (max 62 days)', path: ['endsAt'] });

// ---------- availability preferences ----------

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:MM');
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');

/** Reminder choices offered in the app (minutes before the start). */
export const CALENDAR_REMINDER_CHOICES = [1440, 720, 60, 30, 15, 10, 5, 0] as const;
export const MAX_MEETING_REMINDERS = 5;

/**
 * GET/PUT /v1/schedule/prefs. Everything here (with working hours, meetings and blocks)
 * decides the free times offered on booking links and in "find a time".
 * Times are in the person's working-hours time zone.
 */
export const CalendarPrefsSchema = z.object({
  /** Breaks on working days (lunch, personal). day: 0 = Sunday, null = every day. */
  breaks: z
    .array(
      z.object({
        day: z.number().int().min(0).max(6).nullable(),
        start: HHMM,
        end: HHMM,
        label: z.string().trim().max(60).default('Break'),
      }),
    )
    .max(30)
    .default([]),
  /** Days off (holidays, leave): no free time, busy all day. */
  holidays: z
    .array(z.object({ date: DATE, label: z.string().trim().max(80).default('Holiday') }))
    .max(200)
    .default([]),
  /** Temporary availability changes: on `date` use these hours instead (empty = unavailable). */
  overrides: z
    .array(
      z.object({
        date: DATE,
        ranges: z.array(z.object({ start: HHMM, end: HHMM })).max(6),
      }),
    )
    .max(200)
    .default([]),
  /** Most meetings on one day (0 = no limit). */
  maxPerDay: z.number().int().min(0).max(50).default(0),
  /** Most meetings in one week, Monday to Sunday (0 = no limit). */
  maxPerWeek: z.number().int().min(0).max(200).default(0),
  /** Reminder emails to outside guests (minutes before; 1440 = 24 hours). */
  guestReminders: z.array(z.number().int().min(5).max(2880)).max(3).default([1440, 60]),
  /** Free time kept between meetings (also on every booking link). */
  bufferMinutes: z.number().int().min(0).max(120).default(0),
  defaultDurationMinutes: z.number().int().min(5).max(480).default(30),
  /** Reminders for new meetings (minutes before). */
  reminders: z
    .array(z.number().int().min(0).max(1440))
    .max(MAX_MEETING_REMINDERS)
    .default([60, 15]),
  /** Own categories, on top of the default ones. */
  categories: z.array(CalendarCategorySchema).max(30).default([]),
  /** Remind about missed or unrecorded outcomes, and offer a follow-up. */
  followUpPrompt: z.boolean().default(true),
});
export type CalendarPrefs = z.infer<typeof CalendarPrefsSchema>;
export type CalendarPrefsInput = z.input<typeof CalendarPrefsSchema>;

export const DEFAULT_CALENDAR_PREFS: CalendarPrefs = CalendarPrefsSchema.parse({});

// ---------- the calendar feed and statistics ----------

/** GET /v1/schedule/feed?from=&to=&q=&category=&status=&source= (at most 400 days). */
export const CalendarFeedQuerySchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
    q: z.string().trim().max(120).optional(),
    category: z.string().max(40).optional(),
    status: z.enum(CALENDAR_DISPLAY_STATUSES).optional(),
    source: z.enum(CALENDAR_SOURCES).optional(),
    /** Someone else in the organization (shared availability: busy times only). */
    userId: ServerIdSchema.optional(),
  })
  .refine(
    (q) =>
      Date.parse(q.to) > Date.parse(q.from) &&
      Date.parse(q.to) - Date.parse(q.from) <= 400 * 86_400_000,
    { message: 'range must be positive and at most 400 days', path: ['to'] },
  );
export type CalendarFeedQuery = z.input<typeof CalendarFeedQuerySchema>;

export const CalendarHolidaySchema = z.object({
  date: z.string(),
  label: z.string(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
});

/** Busy time without details (a colleague's calendar, or someone else's private meeting). */
export const CalendarBusySchema = z.object({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  kind: z.enum(['meeting', 'block', 'holiday']),
});

export interface CalendarFeed {
  events: Meeting[];
  blocks: CalendarBlock[];
  holidays: z.infer<typeof CalendarHolidaySchema>[];
  busy: z.infer<typeof CalendarBusySchema>[];
  truncated: boolean;
}

/** GET /v1/schedule/stats?from=&to= */
export interface CalendarStats {
  range: { from: string; to: string };
  total: number;
  today: number;
  upcoming: number;
  completed: number;
  cancelled: number;
  rescheduled: number;
  pending: number;
  missed: number;
  /** Free 30-minute (default duration) slots in the next 7 days. */
  availableSlots: number;
  byCategory: { category: string; count: number }[];
  bySource: { source: CalendarSource; count: number }[];
  /** Meetings per local day in the range (for the chart). */
  byDay: { date: string; count: number }[];
  sync: CalendarSyncSummary;
}

export interface CalendarSyncSummary {
  /** SampForce calendar sync is set up and on for this organization. */
  connected: boolean;
  lastSuccessAt: string | null;
  pending: number;
  failed: number;
}

/**
 * GET /v1/schedule/sampforce: one person's SampForce sync, shown in their Calendar.
 * `available` is false when the organization hasn't connected SampForce (or the person has no
 * access to it); the rest is then empty.
 */
export interface MySampforceSync {
  available: boolean;
  /** The person sends their meetings to SampForce (they can turn it off for themselves). */
  enabled: boolean;
  /** Which of their meetings go: every one, or only meetings with clients. */
  scope: 'all' | 'clients';
  /** Their meetings and blocks SampForce has accepted. */
  synced: number;
  pending: number;
  failed: number;
  /** Last time SampForce accepted one of their changes. */
  lastSuccessAt: string | null;
  /** Last delivery that failed for good, with SampForce's answer. */
  lastError: { at: string; message: string; meetingId: string | null; title: string | null } | null;
}

export const UpdateMySampforceSyncSchema = z.object({ enabled: z.boolean() });

/** POST /v1/schedule/sampforce/sync answer. */
export interface SampforceSyncNowResult {
  /** Meetings and blocks queued (each one is sent once; SampForce updates by id, no duplicates). */
  queued: number;
  /** Failed deliveries retried. */
  retried: number;
  status: MySampforceSync;
}

/** GET /v1/schedule/history?email= : earlier meetings with this client. */
export interface CalendarHistoryItem {
  meetingId: string;
  title: string;
  startsAt: string;
  status: CalendarDisplayStatus;
  outcome: string;
}

/** Works out what the calendar shows for a meeting. */
export function calendarStatus(m: {
  status: 'scheduled' | 'cancelled';
  endsAt: string;
  calendar?: MeetingCalendarInfo | null;
}): CalendarDisplayStatus {
  if (m.status === 'cancelled') return 'cancelled';
  const c = m.calendar;
  if (c?.state === 'completed') return 'completed';
  if (c?.state === 'missed') return 'missed';
  if (c?.state === 'tentative') return 'pending';
  if (c?.rescheduled) return 'rescheduled';
  return 'confirmed';
}

export function calendarCategories(prefs?: Pick<CalendarPrefs, 'categories'> | null) {
  const own = prefs?.categories ?? [];
  const ids = new Set(own.map((c) => c.id));
  return [
    ...DEFAULT_CALENDAR_CATEGORIES.filter((c) => !ids.has(c.id)),
    ...own,
  ] as CalendarCategory[];
}

// ---------- booking links (extra settings; see booking.ts) ----------

export const BOOKING_QUESTIONS = ['phone', 'company', 'purpose'] as const;
export type BookingQuestion = (typeof BOOKING_QUESTIONS)[number];

// ---------- SampForce connection (admin) ----------

export const SAMPFORCE_PROVIDER_ID = 'sampforce.calendar';

/**
 * Admin → Integrations → SampForce calendar. The webhook address and signing secret come from
 * SampForce (Integrations → Add → SampConnect calendar). API keys are issued separately
 * (POST /v1/admin/calendar/keys), shown once, stored hashed.
 */
export const SAMPFORCE_PROVIDER: IntegrationProviderDef = {
  id: SAMPFORCE_PROVIDER_ID,
  label: 'SampForce calendar',
  description:
    'Two-way calendar sync with SampForce: meetings booked in SampForce appear in SampConnect with a meeting room, meetings made here appear in SampForce, and busy times close slots in both.',
  category: 'crm',
  scopes: ['tenant'],
  testable: true,
  fields: [
    {
      key: 'webhookUrl',
      label: 'Webhook address',
      type: 'url',
      required: true,
      placeholder: 'https://sampforce.example.com/api/v1/hooks/sampconnect-calendar/…',
      help: 'Shown in SampForce after you connect SampConnect calendar.',
    },
    {
      key: 'signingSecret',
      label: 'Webhook signing secret',
      type: 'secret',
      required: true,
      help: 'The same secret you entered in SampForce. Signs every webhook (X-Sampforce-Signature).',
    },
    {
      key: 'calendarOwner',
      label: 'Company calendar',
      type: 'email',
      placeholder: 'kunal@company.com',
      help: 'Whose SampConnect calendar is the company calendar. SampForce meetings without a matching organizer go here. Empty: the organization owner.',
    },
    {
      key: 'invitations',
      label: 'Who emails attendees',
      type: 'select',
      default: 'sampforce',
      options: [
        { value: 'sampforce', label: 'SampForce (it already sends calendar files)' },
        { value: 'sampconnect', label: 'SampConnect (invite with join link)' },
      ],
      help: 'For meetings booked in SampForce, so clients never get two invitations.',
    },
    {
      key: 'syncScope',
      label: 'Meetings sent to SampForce',
      type: 'select',
      default: 'all',
      options: [
        { value: 'all', label: 'Every meeting and busy block' },
        { value: 'clients', label: 'Client meetings only (with a guest or a client set)' },
      ],
      help: 'Every meeting: internal, client and recurring meetings and your busy blocks appear in SampForce. Client meetings only: the rest still close slots as busy times. People can also turn sending off for themselves in Calendar.',
    },
    {
      key: 'shareBusyTitles',
      label: 'Show meeting titles in busy times',
      type: 'boolean',
      default: false,
      help: 'Off: SampForce sees only that a time is busy.',
    },
  ],
};

/** Webhook retry schedule (seconds after the previous try): 8 tries over about 13 hours. */
export const SAMPFORCE_WEBHOOK_RETRY_SECONDS = [0, 30, 120, 600, 1800, 3600, 3 * 3600, 8 * 3600];
export const SAMPFORCE_API_RATE_PER_MINUTE = 600;
export const SAMPFORCE_MAX_BUSY = 5000;

export interface CalendarApiKey {
  keyId: string;
  name: string;
  /** First characters, to tell keys apart. */
  prefix: string;
  createdAt: string;
  createdBy: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  /** A personal key (My integrations): it only reaches this person's own calendar. */
  personal?: { userId: string; name: string } | null;
}

/** Whether SampConnect could reach its own calendar API at the address given to SampForce. */
export interface CalendarAddressCheck {
  ok: boolean;
  /** Plain-language result: what works, or what to fix. */
  message: string;
  checkedAt: string;
}

/** POST /v1/admin/calendar/keys answer: the key itself, shown only once. */
export interface CalendarApiKeyIssued extends CalendarApiKey {
  key: string;
  /** The API base URL to paste into SampForce together with the key. */
  apiBaseUrl: string;
  /** SampConnect called its own address with the new key, as SampForce will. */
  check: CalendarAddressCheck | null;
}

export const CreateCalendarApiKeySchema = z.object({
  name: z.string().trim().min(1).max(60).default('SampForce'),
});

/** One line of the sync log (kept 90 days). */
export interface CalendarSyncLogEntry {
  id: string;
  at: string;
  direction: 'in' | 'out';
  /** e.g. "PUT event", "DELETE block", "calendar.event.created". */
  action: string;
  ok: boolean;
  status: number | null;
  message: string;
  meetingId: string | null;
  sampforceId: string | null;
  deliveryId: string | null;
}

export interface CalendarWebhookDelivery {
  id: string;
  event: string;
  status: 'pending' | 'delivered' | 'failed';
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  lastStatus: number | null;
  meetingId: string | null;
  createdAt: string;
  deliveredAt: string | null;
}

/** GET /v1/admin/calendar: everything the SampForce panel shows. */
export interface CalendarAdminOverview {
  /** Base address SampForce calls (…/api). */
  apiBaseUrl: string;
  /**
   * Set when the address can't work for SampForce (not set up, localhost or plain http): what
   * to fix, in plain words. The web screen also compares it with the address in the browser.
   */
  addressProblem: string | null;
  /** SampForce has called SampConnect with one of the keys (health check or any call). */
  sampforceCalledIn: boolean;
  /** The webhook address and signing secret are saved (SampConnect can call SampForce). */
  webhookSaved: boolean;
  connected: boolean;
  keys: CalendarApiKey[];
  sync: CalendarSyncSummary;
  deliveries: CalendarWebhookDelivery[];
  log: CalendarSyncLogEntry[];
}

// ---------- SampForce calendar API (they call us) ----------

export const SampforceAttendeeSchema = z
  .object({
    name: z.string().max(200).nullish(),
    email: z.string().max(254),
    /** organizer | team | client (anything else is treated as client). */
    role: z.string().max(40).nullish(),
  })
  .passthrough();

/** PUT /v1/calendar/events/{sampforceId} */
export const SampforceEventPutSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().max(20000).nullish(),
    agenda: z.string().max(20000).nullish(),
    start: z.string().datetime({ offset: true }),
    end: z.string().datetime({ offset: true }),
    timeZone: z.string().max(64).nullish(),
    status: z.enum(['tentative', 'confirmed', 'cancelled', 'declined']).nullish(),
    attendees: z.array(SampforceAttendeeSchema).max(300).nullish(),
    link: z.string().max(2000).nullish(),
    url: z.string().max(2000).nullish(),
    mtgRef: z.string().max(120).nullish(),
    eventId: z.string().max(64).nullish(),
    revision: z.number().int().nonnegative().nullish(),
    location: z.string().max(300).nullish(),
    type: z.string().max(60).nullish(),
    company: z
      .object({ name: z.string().max(200).nullish(), domain: z.string().max(200).nullish() })
      .nullish(),
    calendar: z.string().max(254).nullish(),
    media: z.enum(['audio', 'video']).nullish(),
  })
  .passthrough();
export type SampforceEventPut = z.infer<typeof SampforceEventPutSchema>;

/** PUT /v1/calendar/blocks/{sampforceBlockId} (section 5 C). */
export const SampforceBlockPutSchema = z
  .object({
    start: z.string().datetime({ offset: true }),
    end: z.string().datetime({ offset: true }),
    allDay: z.boolean().nullish(),
    title: z.string().max(300).nullish(),
    /** Email of one person, or empty for the whole company. */
    person: z.string().max(254).nullish(),
    source: z
      .object({ app: z.string().nullish(), type: z.string().nullish() })
      .passthrough()
      .nullish(),
  })
  .passthrough();

export const SampforceBusyQuerySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  calendar: z.string().max(4000).optional(),
});

export interface SampforceBusyItem {
  id: string;
  start: string;
  end: string;
  allDay?: boolean;
  title?: string;
  sampforceId?: string;
  sampforceBlockId?: string;
  person?: string;
}

/**
 * GET /v1/calendar/availability: free times only, for SampForce's calendar views. Uses the
 * same rules as the person's booking link (hours, breaks, holidays, meetings, blocks, buffers,
 * limits). Never carries meeting details.
 */
export const SampforceAvailabilityQuerySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  /** Person's email; empty = the company calendar. */
  calendar: z.string().max(254).optional(),
  duration: z.coerce.number().int().min(5).max(480).optional(),
  /** Minutes between slot starts (default: 15 for short meetings, else 30). */
  step: z.coerce.number().int().min(5).max(120).optional(),
});
export interface SampforceAvailability {
  calendar: string;
  timeZone: string;
  durationMinutes: number;
  slots: { start: string; end: string }[];
  /** Busy times in the range, without any details. */
  busy: { start: string; end: string }[];
  /** The person's personal booking link, when switched on. */
  bookingUrl: string | null;
}

export const SAMPFORCE_WEBHOOK_EVENTS = [
  'calendar.event.created',
  'calendar.event.updated',
  'calendar.event.deleted',
  'calendar.busy.changed',
  'ping',
] as const;
export type SampforceWebhookEvent = (typeof SAMPFORCE_WEBHOOK_EVENTS)[number];

// ---------- outside calendars (Google, Outlook, Apple) ----------

/**
 * A person's other calendar, read through its private iCal address (Google: "Secret address in
 * iCal format"; Outlook: "Publish calendar → ICS"). Its events become busy blocks (source
 * `feed`), so they close slots on booking links and in SampForce. Read-only.
 */
export const CALENDAR_FEED_PROVIDERS = ['google', 'outlook', 'apple', 'other'] as const;
export type CalendarFeedProvider = (typeof CALENDAR_FEED_PROVIDERS)[number];
export const CALENDAR_FEED_LABELS: Record<CalendarFeedProvider, string> = {
  google: 'Google Calendar',
  outlook: 'Microsoft Outlook',
  apple: 'Apple iCloud',
  other: 'Other calendar',
};
export const MAX_CALENDAR_FEEDS = 5;
export const CALENDAR_FEED_REFRESH_MINUTES = 15;

export const ConnectedCalendarSchema = z.object({
  feedId: z.string(),
  provider: z.enum(CALENDAR_FEED_PROVIDERS),
  name: z.string(),
  /** The address with its secret part hidden. */
  addressHint: z.string(),
  status: z.enum(['ok', 'error', 'pending']),
  error: z.string().nullable(),
  lastSyncAt: z.string().datetime().nullable(),
  busyCount: z.number().int(),
  createdAt: z.string().datetime(),
});
export type ConnectedCalendar = z.infer<typeof ConnectedCalendarSchema>;

export const ConnectCalendarSchema = z.object({
  provider: z.enum(CALENDAR_FEED_PROVIDERS).default('other'),
  name: z.string().trim().max(60).default(''),
  url: z
    .string()
    .trim()
    .max(2000)
    .transform((v) => v.replace(/^webcal:\/\//i, 'https://'))
    .refine((v) => /^https:\/\/[^\s]+$/i.test(v), 'use the https:// (or webcal://) address'),
});
export type ConnectCalendarRequest = z.input<typeof ConnectCalendarSchema>;
