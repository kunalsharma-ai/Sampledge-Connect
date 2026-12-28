import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { COUNTRY_NAMES } from './country-names.js';
import {
  CALENDY_MAX_FILES,
  CalendyFields,
  calendyDate,
  calendyInstant,
  calendyOccurrences,
  calendyTimeRule,
  type CalendyFile,
  type CalendyRepeat,
  type CalendySchedule,
} from './calendy.js';
import { addDaysYmd } from './special-days.js';

/**
 * Shared events (docs/global-calendar.md): a special day, event or announcement published to
 * everyone on SampConnect, an organization, teams, departments or chosen people. It is stored
 * once; everyone who may see it reads that one record, and only what a person does with it
 * (answer, save, reminders) is theirs. Times follow the same rules as personal events.
 */

export const WORLD_CATEGORIES = [
  { id: 'international', label: 'International', emoji: '🌍', color: '#0369A1' },
  { id: 'festival', label: 'Festivals & celebrations', emoji: '🎉', color: '#B45309' },
  { id: 'announcement', label: 'Company announcements', emoji: '📣', color: '#1D4ED8' },
  { id: 'important_day', label: 'Important days', emoji: '⭐', color: '#A16207' },
  { id: 'birthday', label: 'Birthdays & anniversaries', emoji: '🎂', color: '#BE185D' },
  { id: 'conference', label: 'Conferences & webinars', emoji: '🎤', color: '#6D28D9' },
  { id: 'training', label: 'Training & workshops', emoji: '🎓', color: '#0F766E' },
  { id: 'meeting', label: 'Meetings', emoji: '🤝', color: '#2563EB' },
  { id: 'launch', label: 'Product launches', emoji: '🚀', color: '#C2410C' },
  { id: 'social', label: 'Social gatherings', emoji: '🥳', color: '#A21CAF' },
  { id: 'competition', label: 'Competitions', emoji: '🏆', color: '#9A3412' },
  { id: 'activity', label: 'Team activities', emoji: '🎯', color: '#166534' },
  { id: 'custom', label: 'Something else', emoji: '📌', color: '#475569' },
] as const;
export type WorldCategory = (typeof WORLD_CATEGORIES)[number]['id'];
const CATEGORY_IDS = WORLD_CATEGORIES.map((c) => c.id) as [WorldCategory, ...WorldCategory[]];
export const worldCategory = (id: string) =>
  WORLD_CATEGORIES.find((c) => c.id === id) ?? WORLD_CATEGORIES[WORLD_CATEGORIES.length - 1]!;

/** Ready-made banners, drawn by the apps; a picture of your own replaces them. */
export const EVENT_COVERS = [
  { id: 'aurora', label: 'Aurora', colors: ['#064E3B', '#0E7490', '#4338CA'], motif: 'waves' },
  { id: 'marigold', label: 'Marigold', colors: ['#9A3412', '#C2410C', '#B45309'], motif: 'petals' },
  { id: 'midnight', label: 'Midnight', colors: ['#0F172A', '#1E1B4B', '#4C1D95'], motif: 'stars' },
  { id: 'fiesta', label: 'Fiesta', colors: ['#9D174D', '#7E22CE', '#1D4ED8'], motif: 'confetti' },
  { id: 'lagoon', label: 'Lagoon', colors: ['#0C4A6E', '#0F766E', '#166534'], motif: 'waves' },
  { id: 'rose', label: 'Rose', colors: ['#881337', '#BE123C', '#9D174D'], motif: 'petals' },
  { id: 'summit', label: 'Summit', colors: ['#1E293B', '#334155', '#0F766E'], motif: 'rings' },
  {
    id: 'launchpad',
    label: 'Launchpad',
    colors: ['#1E3A8A', '#6D28D9', '#C2410C'],
    motif: 'rings',
  },
] as const;
export type EventCoverId = (typeof EVENT_COVERS)[number]['id'];
const COVER_IDS = EVENT_COVERS.map((c) => c.id) as [EventCoverId, ...EventCoverId[]];
export const eventCover = (id: string) => EVENT_COVERS.find((c) => c.id === id) ?? EVENT_COVERS[0];

export const WORLD_AUDIENCES = [
  { id: 'public', label: 'Everyone on SampConnect', short: 'Public' },
  { id: 'organization', label: 'My organization', short: 'Organization' },
  { id: 'departments', label: 'Departments', short: 'Department' },
  { id: 'groups', label: 'Teams', short: 'Team' },
  { id: 'people', label: 'Chosen people', short: 'Shared' },
] as const;
export type WorldAudience = (typeof WORLD_AUDIENCES)[number]['id'];
export const worldAudience = (id: WorldAudience) => WORLD_AUDIENCES.find((a) => a.id === id)!;

export const COUNTRY_CODES = Object.keys(COUNTRY_NAMES);
const Country = z.string().refine((c) => c in COUNTRY_NAMES, 'Unknown country');

export const WORLD_REACTIONS = ['🎉', '❤️', '👏', '🔥', '🙏', '😮'] as const;
export const WORLD_ANSWERS = ['going', 'interested', 'declined'] as const;
export type WorldAnswer = (typeof WORLD_ANSWERS)[number];
export const WORLD_MAX_INVITED = 200;

const Options = z
  .object({
    comments: z.boolean(),
    reactions: z.boolean(),
    /** Others see who is going (the organizer always does). */
    participants: z.boolean(),
    /** Others may invite people and share it in chats. */
    sharing: z.boolean(),
  })
  .strict();
export type WorldEventOptions = z.infer<typeof Options>;
export const DEFAULT_WORLD_OPTIONS: WorldEventOptions = {
  comments: true,
  reactions: true,
  participants: true,
  sharing: true,
};

const AudienceSchema = z
  .object({
    kind: z.enum(WORLD_AUDIENCES.map((a) => a.id) as [WorldAudience, ...WorldAudience[]]),
    groupIds: z.array(ServerIdSchema).max(50).default([]),
    departments: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
    userIds: z.array(ServerIdSchema).max(WORLD_MAX_INVITED).default([]),
  })
  .strict();
export type WorldAudienceInput = z.input<typeof AudienceSchema>;

const RegistrationSchema = z
  .object({
    /** People must register (answer "Going") before the closing date. */
    required: z.boolean(),
    capacity: z.number().int().min(1).max(1_000_000).nullable(),
    /** Last day to register, included. */
    closesOn: CalendyFields.shape.date.nullable(),
  })
  .strict();
export type WorldRegistration = z.infer<typeof RegistrationSchema>;
export const OPEN_REGISTRATION: WorldRegistration = {
  required: false,
  capacity: null,
  closesOn: null,
};

const Fields = CalendyFields.omit({ type: true, guestIds: true })
  .extend({
    category: z.enum(CATEGORY_IDS),
    cover: z.enum(COVER_IDS),
    /** A picture uploaded with POST /v1/calendy/world/images; null = the ready-made cover. */
    coverUrl: z
      .string()
      .regex(/^\/v1\/avatars\/[A-Za-z0-9_-]{1,64}\/[a-f0-9]{32}$/)
      .nullable(),
    /** Where it matters; empty = worldwide. */
    countries: z
      .array(Country)
      .max(30)
      .transform((c) => [...new Set(c)]),
    city: z.string().trim().max(100),
    audience: AudienceSchema,
    registration: RegistrationSchema,
    options: Options,
    fileIds: z.array(ServerIdSchema).max(CALENDY_MAX_FILES),
  })
  .strict();

const audienceRule = (v: { audience?: z.output<typeof AudienceSchema> }) => {
  const a = v.audience;
  if (!a) return true;
  if (a.kind === 'groups') return a.groupIds.length > 0;
  if (a.kind === 'departments') return a.departments.length > 0;
  if (a.kind === 'people') return a.userIds.length > 0;
  return true;
};
const AUDIENCE_HELP = { message: 'Choose who can see it', path: ['audience'] };

/** POST /v1/calendy/world/events */
export const CreateWorldEventSchema = Fields.partial({
  color: true,
  description: true,
  location: true,
  link: true,
  time: true,
  durationMinutes: true,
  days: true,
  repeat: true,
  reminders: true,
  cover: true,
  coverUrl: true,
  countries: true,
  city: true,
  registration: true,
  options: true,
  fileIds: true,
})
  .extend({
    eventId: ClientIdSchema,
    /** Tell the audience now (public events: the organizer's followers). */
    announce: z.boolean().default(true),
    /** Also make a SampConnect video meeting and use its guest link as the event's link. */
    videoCall: z.boolean().default(false),
  })
  .strict()
  .refine(calendyTimeRule, { message: 'Pick a start time', path: ['time'] })
  .refine(audienceRule, AUDIENCE_HELP);
export type CreateWorldEvent = z.input<typeof CreateWorldEventSchema>;

/** PATCH /v1/calendy/world/events/:id: only what changed. */
export const UpdateWorldEventSchema = Fields.partial().strict().refine(audienceRule, AUDIENCE_HELP);
export type UpdateWorldEvent = z.input<typeof UpdateWorldEventSchema>;

export const CancelWorldEventSchema = z
  .object({ reason: z.string().trim().max(300).default('') })
  .strict();
/** PUT …/events/:id/me: what I do with it; only the fields sent change. */
export const WorldMineSchema = z
  .object({
    answer: z.enum(WORLD_ANSWERS).nullable().optional(),
    saved: z.boolean().optional(),
    reaction: z.enum(WORLD_REACTIONS).nullable().optional(),
    /** My own reminders about it; replaces the organizer's suggestion. */
    reminders: CalendyFields.shape.reminders.optional(),
    /** How it was, 1 to 5; once it has started, for people who said they would go. */
    rating: z.number().int().min(1).max(5).nullable().optional(),
    /** Off my calendar (still in Discover). */
    hidden: z.boolean().optional(),
  })
  .strict();
export type WorldMineInput = z.input<typeof WorldMineSchema>;
export const WorldCommentSchema = z
  .object({ commentId: ClientIdSchema, text: z.string().trim().min(1).max(1000) })
  .strict();
export const WorldInviteSchema = z
  .object({ userIds: z.array(ServerIdSchema).min(1).max(50) })
  .strict();
export const WorldReportSchema = z
  .object({ reason: z.string().trim().min(3, 'Say what is wrong').max(500) })
  .strict();

/** `review`: waiting for SampConnect; `refused`/`removed`: by SampConnect, seen by the organizer only. */
export type WorldStatus = 'live' | 'review' | 'cancelled' | 'refused' | 'removed';

export interface WorldPerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
  organization: string | null;
}
export interface WorldEvent extends CalendySchedule {
  eventId: string;
  title: string;
  description: string;
  category: WorldCategory;
  color: string;
  cover: EventCoverId;
  coverUrl: string | null;
  location: string;
  city: string;
  countries: string[];
  link: string | null;
  /** The SampConnect meeting behind `link`; only told to the organizer. */
  meetingId: string | null;
  repeat: CalendyRepeat | null;
  reminders: number[];
  files: CalendyFile[];
  audience: {
    kind: WorldAudience;
    /** Teams or departments by name, for the label. */
    names: string[];
    /** Full lists, for whoever can change the event. */
    groupIds?: string[];
    departments?: string[];
    userIds?: string[];
  };
  registration: WorldRegistration;
  options: WorldEventOptions;
  organizer: WorldPerson;
  /** I follow the organizer. */
  following: boolean;
  status: WorldStatus;
  /** Why it was cancelled, refused or removed. */
  note: string;
  featured: boolean;
  counts: {
    going: number;
    interested: number;
    comments: number;
    reactions: Record<string, number>;
    /** What people who went thought of it; null = nobody said yet. */
    rating: { average: number; people: number } | null;
  };
  mine: {
    rating: number | null;
    /** It has started and I said I would go. */
    canRate: boolean;
    answer: WorldAnswer | null;
    saved: boolean;
    reaction: string | null;
    reminders: number[];
    hidden: boolean;
    /** Someone invited me and I haven't answered. */
    invitedBy: string | null;
  };
  /** I am the organizer. */
  own: boolean;
  canEdit: boolean;
  /** The next (or current) day it is on; null when it is over. */
  nextDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorldComment {
  commentId: string;
  author: WorldPerson;
  text: string;
  mine: boolean;
  /** Mine, or on an event I manage. */
  canDelete: boolean;
  createdAt: string;
}
export interface WorldPage<T> {
  items: T[];
  /** Pass back as `cursor` for more; null at the end. */
  next: string | null;
}
export interface WorldParticipant extends WorldPerson {
  answer: WorldAnswer;
}

export const WORLD_WHENS = ['now', 'today', 'week', 'month', 'upcoming', 'past', 'any'] as const;
export const WORLD_SORTS = ['soon', 'trending', 'new'] as const;
export const WORLD_LISTS = [
  'all',
  'public',
  'organization',
  'team',
  'shared',
  'mine',
  'invited',
  'going',
  'saved',
  'following',
  /** Everything shared inside my organization: all of it, my teams, and with me by name. */
  'work',
] as const;
export type WorldList = (typeof WORLD_LISTS)[number];
/** GET /v1/calendy/world/discover */
export const WorldDiscoverSchema = z.object({
  q: z.string().trim().max(100).default(''),
  category: z.enum(CATEGORY_IDS).optional(),
  country: Country.optional(),
  region: z.string().max(20).optional(),
  when: z.enum(WORLD_WHENS).default('upcoming'),
  sort: z.enum(WORLD_SORTS).default('soon'),
  list: z.enum(WORLD_LISTS).default('all'),
  organizer: ServerIdSchema.optional(),
  /** A day of the reader's calendar. */
  date: CalendyFields.shape.date.optional(),
  tz: z.string().max(64).optional(),
  cursor: z.coerce.number().int().min(0).max(5000).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type WorldDiscover = z.input<typeof WorldDiscoverSchema>;

/** GET /v1/calendy/world/home: the front page of "What's happening worldwide?". */
export interface WorldHome {
  now: WorldEvent[];
  featured: WorldEvent[];
  trending: WorldEvent[];
  soon: WorldEvent[];
  countries: { code: string; count: number }[];
  /** Public events coming up. */
  total: number;
}

/** GET /v1/calendy/world/holidays?country=&from=&to= */
export interface WorldHoliday {
  /** YYYY-MM-DD, local to the country. */
  date: string;
  days: number;
  name: string;
  /** `public`: offices closed by law; `bank`, `school`, `observance`, `optional`. */
  type: 'public' | 'bank' | 'school' | 'optional' | 'observance';
  country: string;
}
export interface WorldHolidays {
  items: WorldHoliday[];
  /** Switched off in the console. */
  off: boolean;
  source: string;
}

export const WORLD_PUBLISH = ['direct', 'review', 'off'] as const;
export type WorldPublish = (typeof WORLD_PUBLISH)[number];
/** Console → Global calendar. */
export const CalendarPlatformPolicySchema = z
  .object({
    /** Public events by an organization's admins, its members, and personal accounts. */
    admins: z.enum(WORLD_PUBLISH),
    members: z.enum(WORLD_PUBLISH),
    personal: z.enum(WORLD_PUBLISH),
    /** Public events one person may publish a day. */
    perDay: z.number().int().min(1).max(100),
    publicComments: z.boolean(),
    /** The built-in public holiday tables of each country. */
    holidays: z.boolean(),
  })
  .strict();
export type CalendarPlatformPolicy = z.infer<typeof CalendarPlatformPolicySchema>;
export const DEFAULT_PLATFORM_CALENDAR: CalendarPlatformPolicy = {
  admins: 'direct',
  members: 'review',
  personal: 'review',
  perDay: 5,
  publicComments: true,
  holidays: true,
};
/** An organization's own rules (Super Admins). */
export const CalendarOrgPolicySchema = z
  .object({
    /** Who may publish to the whole organization. */
    organization: z.enum(['admins', 'everyone']),
    /** Who may publish to a team or department: admins, or its members too. */
    teams: z.enum(['admins', 'members']),
    /** Who may ask to publish outside, to everyone on SampConnect. */
    public: z.enum(['nobody', 'admins', 'everyone']),
  })
  .strict();
export type CalendarOrgPolicy = z.infer<typeof CalendarOrgPolicySchema>;
export const DEFAULT_ORG_CALENDAR: CalendarOrgPolicy = {
  organization: 'admins',
  teams: 'members',
  public: 'everyone',
};

/** GET /v1/calendy/world/options: what I may publish, to whom. */
export interface WorldOptions {
  public: WorldPublish;
  organization: boolean;
  groups: { groupId: string; name: string; color: string; members: number }[];
  departments: string[];
  /** A SampConnect meeting can be made with the event (work accounts). */
  videoCall: boolean;
  organizationName: string | null;
  policy: CalendarOrgPolicy;
  canSetPolicy: boolean;
}

/** Console list. */
export interface WorldModerationItem {
  event: WorldEvent;
  reports: { reason: string; at: string }[];
}
export interface WorldModeration {
  policy: CalendarPlatformPolicy;
  counts: { review: number; reported: number; live: number };
}
export const WorldModerateSchema = z
  .object({
    action: z.enum(['approve', 'refuse', 'remove', 'feature', 'unfeature', 'dismiss_reports']),
    reason: z.string().trim().max(300).default(''),
  })
  .strict();
export type WorldModerate = z.input<typeof WorldModerateSchema>;

/** Shared events with my changes that still wait on this device already in them. */
export function overlayWorld(
  events: WorldEvent[],
  pending: { method: string; path: string; body?: unknown }[],
): WorldEvent[] {
  for (const p of pending) {
    const id = /^\/v1\/calendy\/world\/events\/([^/]+)\/me$/.exec(p.path)?.[1];
    if (!id) continue;
    const b = (p.body ?? {}) as WorldMineInput;
    events = events.map((e) => {
      if (e.eventId !== id) return e;
      const counts = { ...e.counts, reactions: { ...e.counts.reactions } };
      const was = e.mine;
      if (b.answer !== undefined && b.answer !== was.answer) {
        for (const [a, n] of [
          [was.answer, -1],
          [b.answer, 1],
        ] as const)
          if (a === 'going' || a === 'interested') counts[a] = Math.max(0, counts[a] + n);
      }
      if (b.reaction !== undefined && b.reaction !== was.reaction) {
        for (const [r, n] of [
          [was.reaction, -1],
          [b.reaction, 1],
        ] as const)
          if (r) counts.reactions[r] = Math.max(0, (counts.reactions[r] ?? 0) + n);
      }
      const known = Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined));
      return { ...e, counts, mine: { ...was, ...known } };
    });
  }
  return events;
}

// ── Countries and regions ──

export const WORLD_REGIONS = [
  { id: 'asia', label: 'Asia' },
  { id: 'middle_east', label: 'Middle East' },
  { id: 'europe', label: 'Europe' },
  { id: 'africa', label: 'Africa' },
  { id: 'north_america', label: 'North America' },
  { id: 'south_america', label: 'South America' },
  { id: 'oceania', label: 'Oceania' },
] as const;
export type WorldRegion = (typeof WORLD_REGIONS)[number]['id'];
const REGION_CODES: Record<WorldRegion, string> = {
  asia: 'AF AM AZ BD BN BT CC CN CX GE HK ID IN IO JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN',
  middle_east: 'AE BH CY EG IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  europe:
    'AD AL AT AX BA BE BG BY CH CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK',
  africa:
    'AC AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TA TD TG TN TZ UG YT ZA ZM ZW',
  north_america:
    'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC TT US VC VG VI',
  south_america: 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE',
  oceania: 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PW SB TK TO TV VU WF WS',
};
export const countriesOfRegion = (region: string): string[] =>
  (REGION_CODES[region as WorldRegion] ?? '').split(' ').filter(Boolean);
export const regionOfCountry = (code: string): WorldRegion | null =>
  WORLD_REGIONS.find((r) => REGION_CODES[r.id].split(' ').includes(code))?.id ?? null;
export const countryName = (code: string) => COUNTRY_NAMES[code] ?? code;
/** 🇮🇳 from "IN". */
export const countryFlag = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));

// ── Time ──

const FAR = new Date(Date.UTC(9999, 0, 1));
/** All-day dates begin up to 14 hours before UTC midnight and end 12 hours after, somewhere. */
const DAY_SPREAD = { before: 14 * 3_600_000, after: 12 * 3_600_000 };

/** First and last moment of an event anywhere in the world, for finding it by period. */
export function worldSpan(e: CalendySchedule): { from: Date; to: Date } {
  const zone = e.allDay ? 'UTC' : e.timeZone;
  const start = calendyInstant(e.date, e.allDay ? null : e.time, zone);
  const lasts = e.allDay ? e.days * 86_400_000 : e.durationMinutes * 60_000;
  let end = new Date(start.getTime() + lasts);
  if (e.repeat) {
    if (e.repeat.endsOn)
      end = new Date(calendyInstant(e.repeat.endsOn, '23:59', zone).getTime() + lasts);
    else if (e.repeat.endsAfter) {
      const all = calendyOccurrences(
        e,
        start,
        new Date(start.getTime() + 366 * 100 * 86_400_000),
        zone,
      );
      end = all[all.length - 1]?.end ?? end;
    } else end = FAR;
  }
  if (!e.allDay) return { from: start, to: end };
  return {
    from: new Date(start.getTime() - DAY_SPREAD.before),
    to: end === FAR ? FAR : new Date(end.getTime() + DAY_SPREAD.after),
  };
}

/** The occurrence that is on now or comes next; null when it is over. */
export function nextWorldOccurrence(e: CalendySchedule, now: Date) {
  const zone = e.allDay ? 'UTC' : e.timeZone;
  // An all-day event is over when its day has ended everywhere.
  const from = e.allDay ? new Date(now.getTime() - DAY_SPREAD.after) : now;
  for (const days of [62, 800, 366 * 9]) {
    const next = calendyOccurrences(e, from, new Date(from.getTime() + days * 86_400_000), zone)[0];
    if (next)
      return e.allDay
        ? {
            date: next.date,
            start: new Date(next.start.getTime() - DAY_SPREAD.before),
            end: new Date(next.end.getTime() + DAY_SPREAD.after),
          }
        : next;
    if (!e.repeat && days >= 800) break;
  }
  // Further away than nine years: only a one-off event.
  const s = worldSpan(e);
  return !e.repeat && s.to > now ? { date: e.date, start: s.from, end: s.to } : null;
}

export interface EventCountdown {
  state: 'before' | 'live' | 'over';
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}
/** Time left until an event for a person in `zone`. */
export function eventCountdown(e: CalendySchedule, now: Date, zone: string): EventCountdown {
  const from = calendyInstant(addDaysYmd(calendyDate(now, zone), -1), null, zone);
  const next = calendyOccurrences(
    e,
    from,
    new Date(now.getTime() + 366 * 9 * 86_400_000),
    zone,
  ).find((o) => o.end > now);
  const zero = { days: 0, hours: 0, minutes: 0, seconds: 0 };
  if (!next) return { state: 'over', ...zero };
  const left = Math.floor((next.start.getTime() - now.getTime()) / 1000);
  if (left <= 0) return { state: 'live', ...zero };
  return {
    state: 'before',
    days: Math.floor(left / 86_400),
    hours: Math.floor(left / 3600) % 24,
    minutes: Math.floor(left / 60) % 60,
    seconds: left % 60,
  };
}

// ── Links and files ──

/** The page of a shared event: opens the app when signed in, a public card otherwise. */
export const worldEventPath = (eventId: string) => `/e/${eventId}`;
/** The event a link leads to, when it is one of ours (`origin` = the app's own address). */
export function worldEventIdOf(url: string, origin?: string | null): string | null {
  try {
    const u = new URL(url);
    if (origin && u.origin !== new URL(origin).origin) return null;
    return /^\/e\/([0-9a-f-]{36})\/?$/i.exec(u.pathname)?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

/** What a public link shows without signing in: public events only. */
export type PublicWorldEvent = Pick<
  WorldEvent,
  | 'eventId'
  | 'title'
  | 'description'
  | 'category'
  | 'color'
  | 'cover'
  | 'coverUrl'
  | 'location'
  | 'city'
  | 'countries'
  | 'allDay'
  | 'date'
  | 'time'
  | 'durationMinutes'
  | 'days'
  | 'timeZone'
  | 'repeat'
  | 'skipped'
  | 'status'
  | 'nextDate'
> & { organizer: { name: string; organization: string | null }; going: number };

const icsText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines of at most 75 bytes, as calendar files require. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n =
      ch.codePointAt(0)! < 0x80 ? 1 : ch.codePointAt(0)! < 0x800 ? 2 : ch.length > 1 ? 4 : 3;
    if (size + n > 73) {
      out.push(cur);
      cur = ' ';
      size = 1;
    }
    cur += ch;
    size += n;
  }
  return [...out, cur].join('\r\n');
};
export type IcsEvent = CalendySchedule & {
  eventId: string;
  title: string;
  description: string;
  location: string;
  link: string | null;
  updatedAt?: string;
};
/** A calendar file any other calendar opens (Google, Outlook, Apple). */
export function calendyIcs(events: IcsEvent[], now = new Date()): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const day = (d: string) => d.replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SampConnect//Calendar//EN'];
  for (const e of events) {
    const at = (date: string, time: string | null) =>
      e.allDay
        ? `;VALUE=DATE:${day(date)}`
        : e.repeat
          ? `;TZID=${e.timeZone}:${day(date)}T${time!.replace(':', '')}00`
          : `:${stamp(calendyInstant(date, time, e.timeZone))}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.eventId}@sampconnect`,
      `DTSTAMP:${stamp(e.updatedAt ? new Date(e.updatedAt) : now)}`,
      `DTSTART${at(e.date, e.time)}`,
      e.allDay
        ? `DTEND;VALUE=DATE:${day(addDaysYmd(e.date, e.days))}`
        : `DURATION:PT${e.durationMinutes}M`,
      `SUMMARY:${icsText(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${icsText(e.location)}`);
    if (e.link) lines.push(`URL:${e.link}`);
    const r = e.repeat;
    if (r) {
      const parts = [`FREQ=${r.frequency.toUpperCase()}`];
      if ((r.interval ?? 1) > 1) parts.push(`INTERVAL=${r.interval}`);
      if (r.weekdays?.length && r.frequency === 'weekly')
        parts.push(
          `BYDAY=${r.weekdays.map((d) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d]).join()}`,
        );
      if (r.endsAfter) parts.push(`COUNT=${r.endsAfter}`);
      if (r.endsOn)
        parts.push(
          `UNTIL=${e.allDay ? day(r.endsOn) : stamp(calendyInstant(r.endsOn, '23:59', e.timeZone))}`,
        );
      lines.push(`RRULE:${parts.join(';')}`);
      for (const s of e.skipped) lines.push(`EXDATE${at(s, e.time)}`);
    }
    lines.push('END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
