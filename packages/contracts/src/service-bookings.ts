import { z } from 'zod';
import { zonedParts, zonedTime } from './celebrations.js';
import { IanaZoneSchema } from './meetings.js';
import { SHOP_CURRENCIES } from './shop.js';

/**
 * Business → Bookings (docs/bookings.md): services with a length and opening times that customers
 * book on a page anybody with the link can open. Not the personal meeting links of a colleague
 * (booking.ts): those make meetings, these make appointments and reservations with the business.
 * Free times are always worked out by the server, in the time zone of the business.
 */

export const BOOKINGS_SLUG = /^(?!visit$)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const id = z.string().min(1).max(64);
const words = (max: number) => z.string().trim().max(max).default('');
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30');
const day = z.iso.date();

const hours = z
  .array(z.object({ day: z.number().int().min(0).max(6), start: HHMM, end: HHMM }))
  .max(42)
  .superRefine((list, ctx) => {
    for (const h of list)
      if (h.end <= h.start)
        ctx.addIssue({
          code: 'custom',
          message: 'Each closing time must be after its opening time',
        });
    const sorted = [...list].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
    if (
      sorted.some((h, i) => i > 0 && sorted[i - 1]!.day === h.day && sorted[i - 1]!.end > h.start)
    )
      ctx.addIssue({ code: 'custom', message: 'Two opening times on one day overlap' });
  });
export type OpenHours = z.output<typeof hours>;

export const REMINDER_HOURS = [1, 2, 3, 6, 12, 24, 48, 72, 168] as const;

export const BookingSettingsSchema = z.object({
  /** The page answers at /bookings/<slug>. */
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(BOOKINGS_SLUG, 'Use 3 to 40 letters, numbers and dashes'),
  open: z.boolean().default(false),
  title: words(80),
  intro: words(400),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#4338CA'),
  timeZone: IanaZoneSchema,
  currency: z.enum(SHOP_CURRENCIES).default('INR'),
  hours: hours.default([1, 2, 3, 4, 5].map((d) => ({ day: d, start: '10:00', end: '18:00' }))),
  /** Closed on these dates, whatever the weekday. */
  daysOff: z
    .array(z.object({ date: day, label: words(60) }))
    .max(200)
    .default([]),
  /** Hours between booking and the start, at least. */
  noticeHours: z.number().int().min(0).max(720).default(2),
  /** Days ahead that can be booked. */
  horizonDays: z.number().int().min(1).max(365).default(60),
  /** The customer can move or cancel until this many hours before. */
  changeHours: z.number().int().min(0).max(720).default(12),
  /** false: every booking waits for a yes of the team. The time is kept meanwhile. */
  autoConfirm: z.boolean().default(true),
  /** Hours before the start that the customer is reminded. */
  reminders: z
    .array(
      z
        .number()
        .int()
        .refine((n) => (REMINDER_HOURS as readonly number[]).includes(n)),
    )
    .max(3)
    .default([24]),
  needPhone: z.boolean().default(false),
  /** Shown before booking: what to bring, what happens when somebody does not come. */
  terms: words(4000),
});
export type BookingSettings = z.output<typeof BookingSettingsSchema>;
export type BookingSettingsInput = z.input<typeof BookingSettingsSchema>;

export const SERVICE_PLACES = ['business', 'customer', 'phone', 'online'] as const;
export type ServicePlace = (typeof SERVICE_PLACES)[number];
export const SERVICE_PLACE_LABELS: Record<ServicePlace, string> = {
  business: 'At your business',
  customer: 'At the customer’s address',
  phone: 'By phone',
  online: 'Online, with a link',
};

export const BookingServiceSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name').max(120),
    description: words(2000),
    minutes: z.number().int().min(5, 'At least 5 minutes').max(720, 'At most 12 hours'),
    /** Kept free after it, to clean up or to travel. */
    bufferMinutes: z.number().int().min(0).max(240).default(0),
    /** A start is offered every this many minutes. */
    stepMinutes: z.number().int().min(5).max(720).default(30),
    /** Places at one time: 1 for an appointment, more for a class or a room of tables. */
    seats: z.number().int().min(1).max(500).default(1),
    /** For one place. null = "Ask for the price". */
    price: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
    /** Who does it. Empty = nobody in particular. */
    staffIds: z.array(id).max(50).default([]),
    /** The customer may choose the person. */
    chooseStaff: z.boolean().default(false),
    place: z.enum(SERVICE_PLACES).default('business'),
    /** The address, or the link for "online": told once the booking is confirmed. */
    placeText: words(500),
    /** Own times, for example a class on Monday at ten. null = the opening times. */
    hours: hours.nullable().default(null),
    /** What an order made from the booking sells (Catalogue). */
    productId: id.nullable().default(null),
    live: z.boolean().default(true),
  })
  .superRefine((s, ctx) => {
    if (s.place === 'online' && s.placeText && !/^https:\/\/\S+\.\S+/.test(s.placeText))
      ctx.addIssue({
        code: 'custom',
        path: ['placeText'],
        message: 'Start the link with https://',
      });
  });
export type BookingServiceInput = z.input<typeof BookingServiceSchema>;
export interface BookingServiceItem extends z.output<typeof BookingServiceSchema> {
  id: string;
  url: string;
  /** Bookings from now on. */
  upcoming: number;
}

export interface BookingStaff {
  userId: string;
  name: string;
}
export interface BookingsHome {
  settings: BookingSettings;
  /** false until the settings were saved once. */
  ready: boolean;
  url: string;
  services: BookingServiceItem[];
  /** People who have Bookings: only they can be given to a service. */
  staff: BookingStaff[];
  maxServices: number | null;
  /** Products without choices, for "Make an order". Empty without the Catalogue. */
  products: { id: string; name: string }[];
  canOrder: boolean;
  canManage: boolean;
}

// ─── times ────────────────────────────────────────────────────────────────

export const SlotsQuerySchema = z.object({
  serviceId: id,
  /** First day, as a date of the business. */
  from: day,
  days: z.coerce.number().int().min(1).max(14).default(7),
  people: z.coerce.number().int().min(1).max(500).default(1),
  staffId: id.optional(),
});
export type SlotsQuery = z.input<typeof SlotsQuerySchema>;
export interface BookingSlot {
  at: string;
  /** Places still free, for things with more than one. */
  left: number;
}
export interface BookingSlots {
  timeZone: string;
  days: { date: string; slots: BookingSlot[] }[];
}

// ─── what a customer sees ─────────────────────────────────────────────────

export interface PublicService {
  id: string;
  name: string;
  description: string;
  minutes: number;
  seats: number;
  price: number | null;
  place: ServicePlace;
  /** Only when the customer may choose. */
  staff: { id: string; name: string }[];
}
export interface BookingFace {
  slug: string;
  name: string;
  title: string;
  color: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  chatUrl: string | null;
  timeZone: string;
  open: boolean;
}
export interface PublicBookings extends BookingFace {
  intro: string;
  currency: string;
  /** First and last day that can be booked. */
  firstDay: string;
  lastDay: string;
  changeHours: number;
  autoConfirm: boolean;
  needPhone: boolean;
  terms: string;
  services: PublicService[];
}

// ─── bookings ─────────────────────────────────────────────────────────────

const customer = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  email: z
    .union([z.literal(''), z.email('Enter a valid email').max(254)])
    .default('')
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((v) => v === '' || /^[+\d][\d\s().-]{4,}$/.test(v), 'Enter a valid phone number')
    .default(''),
  address: words(500),
});
const visit = {
  /** Made by the browser: pressing twice makes one booking. */
  key: z.uuid(),
  serviceId: id,
  startsAt: z.iso.datetime(),
  people: z.number().int().min(1).max(500).default(1),
  staffId: id.nullable().default(null),
  customer,
  note: words(1000),
};
export const MakeBookingSchema = z
  .object({
    ...visit,
    timeZone: IanaZoneSchema.optional(),
    /** The member who sent them (docs/loyalty.md). */
    ref: z.string().trim().max(12).default(''),
  })
  .superRefine((b, ctx) => {
    if (!b.customer.email && !b.customer.phone)
      ctx.addIssue({
        code: 'custom',
        path: ['customer', 'email'],
        message: 'Enter an email or a phone number',
      });
  });
export type MakeBookingInput = z.input<typeof MakeBookingSchema>;
/** Written down by the team: from a chat, a call or the counter. Also outside the opening times. */
export const TeamBookingSchema = z.object({ ...visit, contactId: id.nullable().default(null) });
export type TeamBookingInput = z.input<typeof TeamBookingSchema>;

export const BOOKING_STEPS = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled'] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];
export const BOOKING_STEP_LABELS: Record<BookingStep, string> = {
  pending: 'To confirm',
  confirmed: 'Confirmed',
  completed: 'Done',
  no_show: 'Did not come',
  cancelled: 'Cancelled',
};
/** Done and "did not come" only once it has started; the two can be corrected into each other. */
export function nextBookingSteps(from: BookingStep, startsAt: string | Date, now = Date.now()) {
  const begun = new Date(startsAt).getTime() <= now;
  const next: BookingStep[] =
    from === 'pending'
      ? ['confirmed', 'cancelled']
      : from === 'confirmed'
        ? begun
          ? ['completed', 'no_show', 'cancelled']
          : ['cancelled']
        : from === 'completed'
          ? ['no_show']
          : from === 'no_show'
            ? ['completed']
            : [];
  return next;
}

export const BookingUpdateSchema = z
  .object({
    status: z.enum(BOOKING_STEPS),
    /** Sent to the customer with the new status. */
    message: z.string().trim().max(600),
    /** Another address or link than the one of the service. */
    placeText: z.string().trim().max(500),
    /** Only the team sees it. */
    teamNote: z.string().trim().max(2000),
  })
  .partial();
export type BookingUpdateInput = z.input<typeof BookingUpdateSchema>;
export const MoveBookingSchema = z.object({
  startsAt: z.iso.datetime(),
  /** Team only: somebody else does it. Left out = the same person when free. */
  staffId: id.nullable().optional(),
  message: words(600),
});
export type MoveBookingInput = z.input<typeof MoveBookingSchema>;

export interface BookingEvent {
  at: string;
  text: string;
  byName: string | null;
}
export interface VisitBase {
  id: string;
  number: number;
  status: BookingStep;
  serviceId: string;
  serviceName: string;
  minutes: number;
  people: number;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  staffName: string | null;
  /** For everybody together. */
  price: number | null;
  currency: string;
  place: ServicePlace;
  placeText: string;
  customer: { name: string; email: string; phone: string; address: string };
  note: string;
  createdAt: string;
  updatedAt: string;
}
export interface PublicVisit extends VisitBase {
  business: BookingFace;
  history: BookingEvent[];
  canChange: boolean;
  /** Why it can't be moved or cancelled here. */
  changeHint: string;
  /** The order to pay, when the business made one. */
  orderLink: string | null;
}
export interface Visit extends VisitBase {
  source: 'page' | 'team';
  link: string;
  signedIn: boolean;
  staffId: string | null;
  contactId: string | null;
  contactName: string | null;
  contactGuess: boolean;
  teamNote: string;
  history: BookingEvent[];
  next: BookingStep[];
  orderId: string | null;
  /** The service sells a product, and no order was made yet. */
  canOrder: boolean;
}
export type VisitRow = Pick<
  VisitBase,
  | 'id'
  | 'number'
  | 'status'
  | 'serviceId'
  | 'serviceName'
  | 'minutes'
  | 'people'
  | 'startsAt'
  | 'endsAt'
  | 'staffName'
> & { staffId: string | null; customerName: string };

export const VISIT_FILTERS = ['coming', 'pending', 'open', 'past', 'cancelled', 'all'] as const;
export type VisitFilter = (typeof VISIT_FILTERS)[number];
export const VISIT_FILTER_LABELS: Record<VisitFilter, string> = {
  coming: 'Coming up',
  pending: 'To confirm',
  open: 'Not closed',
  past: 'Past',
  cancelled: 'Cancelled',
  all: 'All',
};
export interface VisitList {
  bookings: VisitRow[];
  next: string | null;
  counts: Record<VisitFilter, number>;
  timeZone: string;
}
/** Bookings of a signed-in person, at every business. */
export interface MyVisit extends Pick<
  VisitBase,
  'number' | 'status' | 'serviceName' | 'startsAt' | 'timeZone'
> {
  businessName: string;
  link: string;
}

export const bookingPrice = (price: number | null, people: number) =>
  price === null ? null : price * people;

/** "Thu, 7 Jan 2027, 10:30 (IST)", in the zone given. */
export function visitWhen(at: string | Date, timeZone: string, locale = 'en-GB'): string {
  const d = new Date(at);
  const part = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone, ...o }).format(d);
  const zone =
    new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'short' })
      .formatToParts(d)
      .find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  return `${part({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} (${/^Asia\/(Kolkata|Calcutta)$/.test(timeZone) ? 'IST' : zone})`;
}

const two = (n: number) => String(n).padStart(2, '0');
/** The date and the time an instant has in a zone: "2027-01-07" and "10:30". */
export function wallClock(at: string | Date, timeZone: string) {
  const p = zonedParts(new Date(at), timeZone);
  return {
    date: `${p.year}-${two(p.month)}-${two(p.day)}`,
    time: `${two(p.hour)}:${two(p.minute)}`,
  };
}
/** The instant of a date and a time in a zone. */
export function fromWallClock(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(zonedTime(y!, m!, d!, h!, timeZone).getTime() + min! * 60_000);
}
/** "45 min", "1 h", "1 h 30 min". */
export const howLong = (minutes: number) =>
  [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 ? `${minutes % 60} min` : '']
    .filter(Boolean)
    .join(' ');
/** "Thursday 7 January" for a date without a time. */
export const dayName = (date: string, o: Intl.DateTimeFormatOptions, locale = 'en-GB') =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(new Date(`${date}T12:00:00Z`));

/** Bookings whose time was in the last days, and what is ahead. */
export interface BookingNumbers {
  days: number;
  today: number;
  coming: number;
  pending: number;
  done: number;
  noShow: number;
  cancelled: number;
  top: { name: string; count: number }[];
}
