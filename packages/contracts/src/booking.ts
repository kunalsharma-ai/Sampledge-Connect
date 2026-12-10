import { z } from 'zod';
import { ServerIdSchema } from './ids.js';

/**
 * Booking pages: a public link (`/book/<slug>`) where people outside the organization pick a
 * free time with one person or a team. The free times come from the hosts' working hours and
 * meetings, like "find a time". A booking becomes an ordinary meeting with the booker as an
 * external guest (calendar invite by email, join link, lobby).
 *
 * `all`: every host attends, so a slot needs all of them free.
 * `any`: one host attends: whoever is free, preferring the one with the fewest bookings that day.
 */
export const BOOKING_MODES = ['all', 'any'] as const;

/**
 * Details a booking link can ask for. `purpose` is shown as "Meeting objectives".
 * Name and email are always asked; free comments (`notes`) are always offered.
 */
export const BOOKING_QUESTION_KEYS = [
  'title',
  'agenda',
  'description',
  'company',
  'phone',
  'purpose',
  'participants',
  'attachments',
] as const;
export type BookingQuestionKey = (typeof BOOKING_QUESTION_KEYS)[number];
export const BOOKING_QUESTION_LABELS: Record<BookingQuestionKey, string> = {
  title: 'Meeting title',
  agenda: 'Meeting agenda',
  description: 'Meeting description',
  company: 'Company name',
  phone: 'Phone number',
  purpose: 'Meeting objectives',
  participants: 'Colleagues to invite',
  attachments: 'Documents',
};
export const BookingQuestionSchema = z.object({
  key: z.enum(BOOKING_QUESTION_KEYS),
  required: z.boolean(),
});
export type BookingFormQuestion = z.infer<typeof BookingQuestionSchema>;
/** What new links ask (Kunal's brief: title, agenda and company required). */
export const DEFAULT_BOOKING_QUESTIONS: BookingFormQuestion[] = [
  { key: 'title', required: true },
  { key: 'agenda', required: true },
  { key: 'description', required: false },
  { key: 'company', required: true },
  { key: 'phone', required: false },
  { key: 'purpose', required: false },
  { key: 'participants', required: false },
  { key: 'attachments', required: false },
];

/**
 * How the meeting happens. video/audio: a SampConnect room. in_person: at `location`.
 * external: at `externalUrl` (another meeting tool). Every meeting still gets a room.
 */
export const BOOKING_FORMATS = ['video', 'audio', 'in_person', 'external'] as const;
export type BookingFormat = (typeof BOOKING_FORMATS)[number];
export const BOOKING_FORMAT_LABELS: Record<BookingFormat, string> = {
  video: 'SampConnect video meeting',
  audio: 'Audio call',
  in_person: 'In person',
  external: 'External meeting link',
};

/** Colleagues a client can add to one booking. */
export const MAX_BOOKING_PARTICIPANTS = 10;
/** Files a client can attach to one booking, and their size. */
export const MAX_BOOKING_FILES = 3;
export const BOOKING_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** File types a client may attach (documents, sheets, slides, images, text). */
export const BOOKING_FILE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};
export const MAX_BOOKING_HOSTS = 20;

export const BookingSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'use lowercase letters, numbers and dashes');

export const BookingPageSchema = z.object({
  bookingPageId: ServerIdSchema,
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  durationMinutes: z.number().int(),
  hostIds: z.array(ServerIdSchema),
  mode: z.enum(BOOKING_MODES),
  /** Free time kept before and after each meeting. */
  bufferMinutes: z.number().int(),
  /** Earliest a booking can start, from now. */
  minNoticeMinutes: z.number().int(),
  /** How many days ahead people can book. */
  horizonDays: z.number().int(),
  media: z.enum(['audio', 'video']),
  enabled: z.boolean(),
  /** Calendar category for meetings booked here (calendar.ts). */
  category: z.string(),
  /** Lengths the client can pick from (always includes durationMinutes). */
  durationOptions: z.array(z.number().int()),
  /** Most bookings from this link on one day (0 = no limit). */
  maxPerDay: z.number().int(),
  /** Extra details asked of the client; required ones must be filled in. */
  questions: z.array(BookingQuestionSchema),
  format: z.enum(BOOKING_FORMATS),
  /** Meeting address for `external` (shown to the client and in their invite). */
  externalUrl: z.string(),
  /** Most bookings from this link in one week, Monday to Sunday (0 = no limit). */
  maxPerWeek: z.number().int(),
  /** Shown to the client before they pick a time. */
  instructions: z.string(),
  /** Clients may cancel or move a booking up to this many minutes before it starts. */
  cancelNoticeMinutes: z.number().int(),
  rescheduleNoticeMinutes: z.number().int(),
  /** Where the meeting happens, when not only the video room (shown to the client). */
  location: z.string(),
  /** Accent colour of the public page. */
  color: z.string(),
  /** Booked meetings start as "pending confirmation" until the host confirms. */
  requireConfirmation: z.boolean(),
  createdBy: ServerIdSchema,
  /** Public link. */
  url: z.string(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type BookingPage = z.infer<typeof BookingPageSchema>;

const Fields = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).default(''),
  durationMinutes: z.number().int().min(10).max(240).default(30),
  hostIds: z.array(ServerIdSchema).max(MAX_BOOKING_HOSTS).default([]),
  mode: z.enum(BOOKING_MODES).default('any'),
  bufferMinutes: z.number().int().min(0).max(120).default(0),
  minNoticeMinutes: z
    .number()
    .int()
    .min(0)
    .max(14 * 24 * 60)
    .default(4 * 60),
  horizonDays: z.number().int().min(1).max(90).default(30),
  media: z.enum(['audio', 'video']).default('video'),
  enabled: z.boolean().default(true),
  category: z.string().trim().min(1).max(40).default('discovery'),
  durationOptions: z.array(z.number().int().min(10).max(240)).max(6).default([]),
  maxPerDay: z.number().int().min(0).max(50).default(0),
  questions: z
    .array(BookingQuestionSchema)
    .max(BOOKING_QUESTION_KEYS.length)
    .default(DEFAULT_BOOKING_QUESTIONS),
  format: z.enum(BOOKING_FORMATS).optional(),
  externalUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https:\/\/\S+$/.test(v), 'use an https:// address')
    .default(''),
  maxPerWeek: z.number().int().min(0).max(200).default(0),
  instructions: z.string().trim().max(1000).default(''),
  cancelNoticeMinutes: z
    .number()
    .int()
    .min(0)
    .max(14 * 24 * 60)
    .default(60),
  rescheduleNoticeMinutes: z
    .number()
    .int()
    .min(0)
    .max(14 * 24 * 60)
    .default(60),
  location: z.string().trim().max(300).default(''),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#7C3AED'),
  requireConfirmation: z.boolean().default(false),
};

/** A short random tail added to new links so they can't be guessed (`kunal-intro-x7k2m9`). */
export const BOOKING_LINK_TAIL_LENGTH = 6;

/** POST /v1/booking-pages. The creator is always a host. */
export const CreateBookingPageSchema = z.object({
  ...Fields,
  /** Optional: generated from the title, with a random tail, when left out. */
  slug: BookingSlugSchema.optional(),
  /** Add a random tail to the chosen slug (default on). */
  secureTail: z.boolean().default(true),
});
export type CreateBookingPageRequest = z.input<typeof CreateBookingPageSchema>;

/**
 * PATCH /v1/booking-pages/:id (any host). Fields without their defaults (`unwrap`), so a
 * change to one setting never resets the others.
 */
export const UpdateBookingPageSchema = z
  .object({
    title: Fields.title,
    description: z.string().trim().max(2000),
    durationMinutes: z.number().int().min(10).max(240),
    hostIds: z.array(ServerIdSchema).min(1).max(MAX_BOOKING_HOSTS),
    mode: z.enum(BOOKING_MODES),
    bufferMinutes: z.number().int().min(0).max(120),
    minNoticeMinutes: z
      .number()
      .int()
      .min(0)
      .max(14 * 24 * 60),
    horizonDays: z.number().int().min(1).max(90),
    media: z.enum(['audio', 'video']),
    enabled: z.boolean(),
    slug: BookingSlugSchema,
    category: Fields.category.unwrap(),
    durationOptions: Fields.durationOptions.unwrap(),
    maxPerDay: Fields.maxPerDay.unwrap(),
    questions: Fields.questions.unwrap(),
    cancelNoticeMinutes: Fields.cancelNoticeMinutes.unwrap(),
    rescheduleNoticeMinutes: Fields.rescheduleNoticeMinutes.unwrap(),
    location: Fields.location.unwrap(),
    color: Fields.color.unwrap(),
    requireConfirmation: Fields.requireConfirmation.unwrap(),
    format: z.enum(BOOKING_FORMATS),
    externalUrl: Fields.externalUrl.unwrap(),
    maxPerWeek: Fields.maxPerWeek.unwrap(),
    instructions: Fields.instructions.unwrap(),
  })
  .partial();
export type UpdateBookingPageRequest = z.input<typeof UpdateBookingPageSchema>;

// ---------- public ----------

/** GET /v1/book/:slug: what the public page shows. Host names only, never emails. */
export const PublicBookingPageSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  durationMinutes: z.number().int(),
  mode: z.enum(BOOKING_MODES),
  hosts: z.array(
    z.object({
      name: z.string(),
      title: z.string().nullable(),
      /** Public profile photo, when the host has one. */
      avatarUrl: z.string().nullable().optional(),
      headline: z.string().nullable().optional(),
    }),
  ),
  organizationName: z.string(),
  /** Organization logo (Branding), when set. */
  organizationLogoUrl: z.string().nullable().optional(),
  media: z.enum(['audio', 'video']),
  durationOptions: z.array(z.number().int()).optional(),
  questions: z.array(BookingQuestionSchema).optional(),
  format: z.enum(BOOKING_FORMATS).optional(),
  instructions: z.string().optional(),
  /** First free time from now (null: nothing free in the booking window). */
  nextAvailable: z.string().datetime().nullable().optional(),
  /** Set when the link opened is someone's personal link: their profile and meeting types. */
  personal: z
    .object({
      handle: z.string(),
      intro: z.string(),
      types: z.array(
        z.object({
          slug: z.string(),
          title: z.string(),
          description: z.string(),
          durationMinutes: z.number().int(),
          durationOptions: z.array(z.number().int()),
          format: z.enum(BOOKING_FORMATS),
          color: z.string(),
        }),
      ),
    })
    .optional(),
  location: z.string().optional(),
  color: z.string().optional(),
  categoryLabel: z.string().optional(),
  /** The hosts' time zone (the client sees times in their own). */
  hostTimeZone: z.string().optional(),
  requireConfirmation: z.boolean().optional(),
  /** First and last moment a booking may start. */
  opensAt: z.string().datetime(),
  closesAt: z.string().datetime(),
});
export type PublicBookingPage = z.infer<typeof PublicBookingPageSchema>;

/** GET /v1/book/:slug/slots?from=&to= (at most 14 days per request). */
export const BookingSlotsQuerySchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
    /** One of the page's durationOptions. */
    duration: z.coerce.number().int().min(10).max(240).optional(),
  })
  .refine(
    (q) =>
      Date.parse(q.to) > Date.parse(q.from) &&
      Date.parse(q.to) - Date.parse(q.from) <= 14 * 86_400_000,
    { message: 'range must be positive and at most 14 days', path: ['to'] },
  );
export const BookingSlotsResponseSchema = z.object({
  slots: z.array(z.object({ startsAt: z.string().datetime(), endsAt: z.string().datetime() })),
});
export type BookingSlotsResponse = z.infer<typeof BookingSlotsResponseSchema>;

/** POST /v1/book/:slug */
export const CreateBookingSchema = z.object({
  startsAt: z.string().datetime(),
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  notes: z.string().trim().max(1000).default(''),
  /** The booker's IANA time zone, for their confirmation email. */
  timeZone: z.string().max(64).optional(),
  phone: z.string().trim().max(40).default(''),
  company: z.string().trim().max(120).default(''),
  purpose: z.string().trim().max(1000).default(''),
  durationMinutes: z.number().int().min(10).max(240).optional(),
  /** The meeting as the client names and describes it. */
  title: z.string().trim().max(120).default(''),
  agenda: z.string().trim().max(2000).default(''),
  description: z.string().trim().max(4000).default(''),
  /** Colleagues the client invites: each gets their own invite and join link. */
  participants: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        email: z.string().trim().toLowerCase().email().max(254),
      }),
    )
    .max(MAX_BOOKING_PARTICIPANTS)
    .default([]),
  /** Files sent first to POST /v1/book/:slug/files. */
  fileIds: z.array(z.string().max(64)).max(MAX_BOOKING_FILES).default([]),
  /** Anti-spam: a hidden field people never fill in. */
  website: z.string().max(200).optional(),
});
export type CreateBookingRequest = z.input<typeof CreateBookingSchema>;

export const BookingConfirmationSchema = z.object({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  title: z.string(),
  hostNames: z.array(z.string()),
  /** The booker's join link (also emailed with the calendar invite when email is set up). */
  joinUrl: z.string(),
  emailed: z.boolean(),
  /** Where the client can move or cancel the booking. */
  manageUrl: z.string().optional(),
  /** Pending until the host confirms. */
  pending: z.boolean().optional(),
});
export type BookingConfirmation = z.infer<typeof BookingConfirmationSchema>;

// ---------- client manages their booking ----------

/** GET /v1/book/manage/:token */
export interface ManagedBooking {
  title: string;
  startsAt: string;
  endsAt: string;
  status: 'scheduled' | 'cancelled';
  hostNames: string[];
  slug: string | null;
  durationMinutes: number;
  canCancel: boolean;
  canReschedule: boolean;
  /** Why not, when one of them is false. */
  reason: string | null;
  joinUrl: string;
}

/** POST /v1/book/manage/:token/reschedule */
export const RescheduleBookingSchema = z.object({ startsAt: z.string().datetime() });
/** POST /v1/book/manage/:token/cancel */
export const CancelBookingSchema = z.object({ reason: z.string().trim().max(500).default('') });

/** POST /v1/booking-pages/:id/regenerate: a new link; the old one stops working. */
export const RegenerateBookingLinkSchema = z.object({ slug: BookingSlugSchema.optional() });

/** POST /v1/book/:slug/files (raw body, X-File-Name header): a file for the booking form. */
export interface BookingFileTicket {
  fileId: string;
  fileName: string;
  sizeBytes: number;
}

/** A file a client attached to their booking (hosts download it from the meeting). */
export interface BookingFileInfo {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Signed-in download (attendees of the meeting only). */
  url: string;
}

// ---------- personal booking link ----------

/** Handles look like slugs: 3 to 40 lowercase letters, numbers and dashes. */
export const BookingHandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'use lowercase letters, numbers and dashes');

/**
 * GET/PUT /v1/booking-profile: one personal link (`/book/<handle>`) for an email signature.
 * It shows the person's profile and their meeting types (their own booking links).
 */
export const BookingProfileSchema = z.object({
  handle: z.string(),
  enabled: z.boolean(),
  /** Short introduction on the public page. */
  intro: z.string(),
  /** Booking links shown as meeting types, in order; the first is opened by default. */
  pageIds: z.array(ServerIdSchema),
  url: z.string(),
  updatedAt: z.string().datetime(),
});
export type BookingProfile = z.infer<typeof BookingProfileSchema>;

export const UpdateBookingProfileSchema = z
  .object({
    handle: BookingHandleSchema,
    enabled: z.boolean(),
    intro: z.string().trim().max(600),
    pageIds: z.array(ServerIdSchema).max(12),
  })
  .partial();
export type UpdateBookingProfileRequest = z.input<typeof UpdateBookingProfileSchema>;

/** The email signature block for a booking link (HTML for mail apps, text for the rest). */
export function bookingSignature(url: string, name?: string) {
  const safe = url.replace(/"/g, '%22');
  return {
    text: `Schedule a meeting with me\nBook a convenient time directly through my calendar: ${url}`,
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1f2937">` +
      `<div style="font-weight:600;margin-bottom:4px">Schedule a meeting with me</div>` +
      `<div style="margin-bottom:8px">Book a convenient time directly through my calendar.</div>` +
      `<a href="${safe}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;padding:8px 14px;border-radius:8px;font-weight:600">Schedule a meeting${name ? ` with ${name.replace(/[<>&"]/g, '')}` : ''}</a>` +
      `</div>`,
  };
}
