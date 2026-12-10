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
  questions: z.array(
    z.object({ key: z.enum(['phone', 'company', 'purpose']), required: z.boolean() }),
  ),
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
    .array(z.object({ key: z.enum(['phone', 'company', 'purpose']), required: z.boolean() }))
    .max(3)
    .default([
      { key: 'company', required: false },
      { key: 'phone', required: false },
      { key: 'purpose', required: false },
    ]),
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
    .default('#6366F1'),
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

/** PATCH /v1/booking-pages/:id (any host). */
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
    category: Fields.category,
    durationOptions: Fields.durationOptions,
    maxPerDay: Fields.maxPerDay,
    questions: Fields.questions,
    cancelNoticeMinutes: Fields.cancelNoticeMinutes,
    rescheduleNoticeMinutes: Fields.rescheduleNoticeMinutes,
    location: Fields.location,
    color: Fields.color,
    requireConfirmation: Fields.requireConfirmation,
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
  questions: z
    .array(z.object({ key: z.enum(['phone', 'company', 'purpose']), required: z.boolean() }))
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
