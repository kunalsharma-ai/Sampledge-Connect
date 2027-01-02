import { z } from 'zod';
import type { BusinessLevels, BusinessRole } from './business-roles.js';

/**
 * SampConnect Business (docs/business.md): the third side of the menu, next to Work and Connect,
 * for customer-facing work (Business Inbox, CRM & Leads, campaigns...).
 *
 * Three levels decide who sees it, each only narrowing the one above:
 *  1. SampConnect's console turns Business on for a workspace, picks its modules (feature
 *     catalogue `business.*`, OFF unless a plan or the console turns them on) and sets how many
 *     people may have it (`maxBusinessSeats` in the workspace limits).
 *  2. The workspace owner (or a super admin given `business.manage`) gives seats to selected
 *     people and picks which of the allowed modules each one sees.
 *  3. Only those people see the Business switch; the API refuses everyone else.
 */

export const BUSINESS_MODULE_KEYS = [
  'inbox',
  'chatbot',
  'webchat',
  'crm',
  'campaigns',
  'ads',
  'broadcasts',
  'automation',
  'catalog',
  'orders',
  'bookings',
  'loyalty',
  'integrations',
  'support',
  'analytics',
  'profile',
] as const;
export type BusinessModuleKey = (typeof BUSINESS_MODULE_KEYS)[number];
export const BusinessModuleKeySchema = z.enum(BUSINESS_MODULE_KEYS);

export type BusinessGroup = 'customers' | 'growth' | 'operations' | 'intelligence' | 'setup';
export const BUSINESS_GROUPS: { id: BusinessGroup; label: string }[] = [
  { id: 'customers', label: 'Customers' },
  { id: 'growth', label: 'Growth' },
  { id: 'operations', label: 'Operations' },
  { id: 'intelligence', label: 'Intelligence' },
  { id: 'setup', label: 'Setup' },
];

export interface BusinessModuleInfo {
  key: BusinessModuleKey;
  label: string;
  /** Feature catalogue key (docs/entitlements.md). */
  feature: string;
  group: BusinessGroup;
  description: string;
  /** false = not built yet: never shown as a menu item, only listed as coming in the console. */
  built: boolean;
  phase: number;
}

export const BUSINESS_HUB_FEATURE = 'business.hub';

export const BUSINESS_MODULES: readonly BusinessModuleInfo[] = [
  {
    key: 'inbox',
    label: 'Business Inbox',
    feature: 'business.inbox',
    group: 'customers',
    description: 'Customer conversations from connected channels, shared by your team',
    built: true,
    phase: 1,
  },
  {
    key: 'chatbot',
    label: 'Chatbot',
    feature: 'business.chatbot',
    group: 'customers',
    description:
      'Clickable questions and answers for people who write to you, with a way to an executive',
    built: true,
    phase: 2,
  },
  {
    key: 'webchat',
    label: 'Website Chat',
    feature: 'business.webchat',
    group: 'customers',
    description:
      'A chat button for your own websites: visitors need no account, chats arrive in the Business Inbox',
    built: true,
    phase: 2,
  },
  {
    key: 'crm',
    label: 'CRM & Leads',
    feature: 'business.crm',
    group: 'customers',
    description: 'Leads, contacts, companies, deals and the sales pipeline',
    built: true,
    phase: 1,
  },
  {
    key: 'campaigns',
    label: 'Campaigns',
    feature: 'business.campaigns',
    group: 'growth',
    description:
      'Group broadcasts and workflows under one goal: calendar, results, comparison, tracked links and QR codes',
    built: true,
    phase: 3,
  },
  {
    key: 'ads',
    label: 'Advertisement Manager',
    feature: 'business.ads',
    group: 'growth',
    description: 'Meta and Google ad accounts, budgets and results',
    built: false,
    phase: 3,
  },
  {
    key: 'broadcasts',
    label: 'Broadcasts',
    feature: 'business.broadcasts',
    group: 'growth',
    description:
      'Messages to opted-in customers on WhatsApp, email and SMS: audiences, templates, approvals, scheduling and delivery tracking',
    built: true,
    phase: 2,
  },
  {
    key: 'catalog',
    label: 'Catalogue & Shop',
    feature: 'business.catalog',
    group: 'operations',
    description:
      'Products and services with prices and stock, on a shop page anybody can open and share',
    built: true,
    phase: 2,
  },
  {
    key: 'orders',
    label: 'Orders',
    feature: 'business.orders',
    group: 'operations',
    description: 'Orders from the shop or the team: status, payments, invoices, returns',
    built: true,
    phase: 2,
  },
  {
    key: 'bookings',
    label: 'Bookings',
    feature: 'business.bookings',
    group: 'operations',
    description:
      'Appointments and reservations: services, free times, a booking page, reminders to customers',
    built: true,
    phase: 2,
  },
  {
    key: 'loyalty',
    label: 'Loyalty & Feedback',
    feature: 'business.loyalty',
    group: 'growth',
    description:
      'Points, levels and rewards for returning customers, and asking them how it was. Needs CRM & Leads',
    built: true,
    phase: 3,
  },
  {
    key: 'integrations',
    label: 'Integrations',
    feature: 'business.integrations',
    group: 'operations',
    description:
      'Enquiry forms for the website, keys for the REST API, and events sent to other systems',
    built: true,
    phase: 3,
  },
  {
    key: 'support',
    label: 'Tickets & Help',
    feature: 'business.support',
    group: 'operations',
    description:
      'Tickets with due times, a support page for customers, help articles and announcements',
    built: true,
    phase: 4,
  },
  {
    key: 'automation',
    label: 'Automation',
    feature: 'business.automation',
    group: 'growth',
    description:
      'Workflows: when something happens in the CRM or a campaign, send messages, wait, branch, tag, assign and notify the team',
    built: true,
    phase: 2,
  },
  {
    key: 'analytics',
    label: 'Analytics & Reports',
    feature: 'business.analytics',
    group: 'intelligence',
    description:
      'The numbers of every Business section next to the period before, with Excel, PDF and reports by email',
    built: true,
    phase: 4,
  },
  {
    key: 'profile',
    label: 'Business profile',
    feature: 'business.profile',
    group: 'setup',
    description: 'Your business details for customers',
    built: true,
    phase: 1,
  },
];

export const businessModule = (key: BusinessModuleKey): BusinessModuleInfo =>
  BUSINESS_MODULES.find((m) => m.key === key)!;
export const BUILT_BUSINESS_MODULES = BUSINESS_MODULES.filter((m) => m.built).map((m) => m.key);

/** GET /v1/business/me: whether to show the Business switch, and with which entries. */
export interface BusinessMe {
  /** SampConnect turned Business on for this workspace. */
  enabled: boolean;
  /** This person has a Business seat (the owner always does while Business is on). */
  seat: boolean;
  /** Modules this person may open: built, allowed for the workspace and given to them. */
  modules: BusinessModuleKey[];
  /** What they may do in each of them (docs/business-roles.md). */
  levels: BusinessLevels;
  /** May give seats and modules to people (owner, or `business.manage`). */
  canManage: boolean;
  /**
   * Built sections missing from this person's menu, and who can change that. Absent without a
   * seat, and from a server before 2027-01.
   */
  more?: {
    /** On for the workspace, not given to this person: whoever gives Business access can. */
    notGiven: BusinessModuleKey[];
    /** Not on for the workspace: only SampConnect's console can. Only sent to managers. */
    notOn: BusinessModuleKey[];
  };
}

/** Refusal details on 403 from a Business route. */
export interface BusinessBlockDetails {
  reason: 'business';
  module: BusinessModuleKey | null;
  why: 'off' | 'module_off' | 'no_seat' | 'not_given' | 'view_only';
}

// ─── console ───────────────────────────────────────────────────────────────

/** Console → organization → Business (GET/PUT /v1/platform/orgs/:tenantId/business). */
export const ConsoleBusinessSchema = z.object({
  enabled: z.boolean(),
  modules: z.array(BusinessModuleKeySchema).max(BUSINESS_MODULE_KEYS.length),
  /** People who may have Business, the owner included. null = no limit. */
  maxSeats: z.number().int().min(1).max(100_000).nullable(),
  /** SampConnect messages this workspace may send a day. null = no limit. */
  dailyMessages: z.number().int().min(0).max(10_000_000).nullable().optional(),
  /** May write to everyone on SampConnect and to new registrations, not only its own network. */
  reachEveryone: z.boolean().optional(),
  /** Chatbots, websites with a chat button, and new website chats a day. null = no limit. */
  maxChatbots: z.number().int().min(0).max(1000).nullable().optional(),
  maxWebsites: z.number().int().min(0).max(1000).nullable().optional(),
  webChatsPerDay: z.number().int().min(0).max(1_000_000).nullable().optional(),
  /** Workflows switched on at the same time. null = no limit. */
  maxWorkflows: z.number().int().min(0).max(1000).nullable().optional(),
  /** Workflows may send what happened to addresses of the business (webhooks). */
  webhooks: z.boolean().optional(),
  /** Products and services in the catalogue. null = no limit. */
  maxProducts: z.number().int().min(0).max(100_000).nullable().optional(),
  /** Services that can be booked. null = no limit. */
  maxServices: z.number().int().min(0).max(10_000).nullable().optional(),
  /** Members of the points programme. null = no limit. */
  maxMembers: z.number().int().min(0).max(10_000_000).nullable().optional(),
  /** Keys for the REST API, addresses that get events, enquiry forms. null = no limit. */
  maxApiKeys: z.number().int().min(0).max(1000).nullable().optional(),
  maxHooks: z.number().int().min(0).max(1000).nullable().optional(),
  maxForms: z.number().int().min(0).max(1000).nullable().optional(),
  /** Help articles and announcements. */
  maxArticles: z.number().int().min(0).max(10_000).nullable().optional(),
  /** Saved reports, also the ones sent by email. null = no limit. */
  maxReports: z.number().int().min(0).max(1000).nullable().optional(),
  /** The shop may take payments online, through the business's own Razorpay or Stripe. */
  onlinePayments: z.boolean().optional(),
});
export type ConsoleBusinessInput = z.input<typeof ConsoleBusinessSchema>;
export interface ConsoleBusinessView extends Required<z.output<typeof ConsoleBusinessSchema>> {
  seatsUsed: number;
  /** Turned on by the workspace's plan rather than a console override. */
  fromPlan: boolean;
  /** People given sections one by one who don't have all that are on (not those with a role). */
  peopleMissing: number;
}

// ─── owner: who gets Business ─────────────────────────────────────────────

export interface BusinessPerson {
  userId: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  title: string | null;
  role: string;
  seat: boolean;
  /** Modules given to this person (always within the workspace's allowed modules). */
  modules: BusinessModuleKey[];
  levels: BusinessLevels;
  /** Their role; null: sections were chosen one by one. */
  roleId: string | null;
  owner: boolean;
}

/**
 * Sections that are on for the workspace but this person doesn't have. Empty for the owner (has
 * all) and for somebody with a role, whose sections are the role's choice.
 */
export const sectionsNotGiven = (
  p: Pick<BusinessPerson, 'owner' | 'seat' | 'roleId' | 'modules'>,
  allowed: readonly BusinessModuleKey[],
): BusinessModuleKey[] =>
  p.owner || !p.seat || p.roleId ? [] : allowed.filter((m) => !p.modules.includes(m));

export interface BusinessAccessView {
  enabled: boolean;
  /** Modules SampConnect allows this workspace (built ones only). */
  allowed: BusinessModuleKey[];
  maxSeats: number | null;
  seatsUsed: number;
  people: BusinessPerson[];
  roles: BusinessRole[];
}

// ─── business profile ─────────────────────────────────────────────────────

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const BusinessHoursSchema = z.object({
  day: z.number().int().min(0).max(6),
  closed: z.boolean(),
  open: HHMM,
  close: HHMM,
});
export type BusinessHours = z.infer<typeof BusinessHoursSchema>;

export const BUSINESS_CATEGORIES = [
  'Retail',
  'Professional services',
  'Education',
  'Healthcare',
  'Finance',
  'Real estate',
  'Travel and hospitality',
  'Food and restaurants',
  'Manufacturing',
  'Technology',
  'Market research',
  'Non-profit',
  'Other',
] as const;

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null);

export const BusinessProfileSchema = z.object({
  name: z.string().trim().min(1, 'Enter the business name').max(120),
  category: optText(60),
  description: optText(512),
  email: z
    .string()
    .trim()
    .max(254)
    .transform((v) => (v === '' ? null : v.toLowerCase()))
    .nullable()
    .default(null)
    .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email'),
  phone: optText(32),
  website: z
    .string()
    .trim()
    .max(300)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null)
    .refine((v) => v === null || /^https?:\/\/\S+\.\S+/.test(v), 'Start the website with https://'),
  address: optText(300),
  timezone: optText(64),
  hours: z.array(BusinessHoursSchema).max(7).default([]),
});
export type BusinessProfileInput = z.input<typeof BusinessProfileSchema>;
export interface BusinessProfile extends z.output<typeof BusinessProfileSchema> {
  updatedAt: string | null;
  updatedByName: string | null;
}

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Open at this moment, in the business's own time zone. null = no hours set. */
export function isOpenNow(
  p: { hours: BusinessHours[]; timezone: string | null } | null,
  now = new Date(),
): boolean | null {
  if (!p?.hours.length) return null;
  const part = (options: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        ...options,
        timeZone: p.timezone ?? 'UTC',
      }).format(now);
    } catch {
      return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(now);
    }
  };
  return isOpenAt(
    p.hours,
    DAY_NAMES.indexOf(part({ weekday: 'long' })),
    part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  );
}

/** Open now? `now` is read in the profile's time zone by the caller (web/phone pass local). */
export function isOpenAt(hours: BusinessHours[], day: number, hhmm: string): boolean | null {
  if (!hours.length) return null;
  const h = hours.find((x) => x.day === day);
  if (!h || h.closed) return false;
  return h.open <= hhmm && hhmm < h.close;
}

// ─── CRM ──────────────────────────────────────────────────────────────────

export const CRM_KINDS = ['person', 'company'] as const;
export type CrmKind = (typeof CRM_KINDS)[number];

/** Where a lead came from. */
export const LEAD_SOURCES = [
  'inbox',
  'website',
  'referral',
  'event',
  'ads',
  'campaign',
  'phone',
  'email',
  'partner',
  'shop',
  'bookings',
  'api',
  'manual',
  'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  inbox: 'Business Inbox',
  website: 'Website',
  referral: 'Referral',
  event: 'Event',
  ads: 'Advertising',
  campaign: 'Campaign',
  phone: 'Phone call',
  email: 'Email',
  partner: 'Partner',
  shop: 'Shop',
  bookings: 'Bookings',
  api: 'Other system (API)',
  manual: 'Added by hand',
  other: 'Other',
};

/** Where a contact is in its life with you. */
export const LIFECYCLE_STAGES = ['lead', 'qualified', 'customer', 'inactive', 'lost'] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];
export const LIFECYCLE_LABELS: Record<LifecycleStage, string> = {
  lead: 'Lead',
  qualified: 'Qualified',
  customer: 'Customer',
  inactive: 'Inactive',
  lost: 'Lost',
};

export const MARKETING_CONSENT_STATES = ['unknown', 'opted_in', 'opted_out'] as const;
export type MarketingConsentState = (typeof MARKETING_CONSENT_STATES)[number];
export const CONSENT_CHANNELS = ['whatsapp', 'email', 'sms'] as const;
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];

const tag = z.string().trim().min(1).max(40);
const customFields = z
  .record(z.string().trim().min(1).max(40), z.string().max(500))
  .refine((r) => Object.keys(r).length <= 30, 'Up to 30 custom fields');

/** Optional text without a default, for patches (`undefined` = leave as it is). */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();

const dayDate = z.iso
  .date('Use a date like 1990-04-23')
  .nullable()
  .refine((v) => !v || v >= '1900-01-01', 'Use a date after 1900');

/** Contact fields with no defaults: a patch only changes what it names. */
const contactFields = {
  kind: z.enum(CRM_KINDS),
  name: z.string().trim().min(1, 'Enter a name').max(160),
  title: text(120),
  companyId: z.string().max(64).nullable(),
  emails: z.array(z.string().trim().toLowerCase().email('Enter a valid email').max(254)).max(5),
  phones: z.array(z.string().trim().min(3).max(32)).max(5),
  website: text(300),
  city: text(80),
  country: text(80),
  /** IANA time zone (Asia/Kolkata) for broadcasts sent at each contact's local time. */
  timezone: text(64).refine(
    (v) => {
      if (!v) return true;
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Use a time zone like Asia/Kolkata' },
  ),
  source: z.enum(LEAD_SOURCES),
  sourceDetail: text(160),
  lifecycle: z.enum(LIFECYCLE_STAGES),
  ownerId: z.string().max(64).nullable(),
  tags: z.array(tag).max(20),
  customFields,
  consent: z.partialRecord(z.enum(CONSENT_CHANNELS), z.enum(MARKETING_CONSENT_STATES)),
  notes: text(4000),
  /** YYYY-MM-DD, for greetings (Automation → Birthday or anniversary). */
  birthday: dayDate,
  anniversary: dayDate,
  /** Link to a Business Inbox customer (creating a lead from a conversation). */
  inboxClientId: z.string().max(64).nullable(),
};

export const CrmContactInputSchema = z.object({
  ...contactFields,
  kind: contactFields.kind.default('person'),
  title: contactFields.title.default(null),
  companyId: contactFields.companyId.default(null),
  emails: contactFields.emails.default([]),
  phones: contactFields.phones.default([]),
  website: contactFields.website.default(null),
  city: contactFields.city.default(null),
  country: contactFields.country.default(null),
  timezone: contactFields.timezone.default(null),
  source: contactFields.source.default('manual'),
  sourceDetail: contactFields.sourceDetail.default(null),
  lifecycle: contactFields.lifecycle.default('lead'),
  ownerId: contactFields.ownerId.default(null),
  tags: contactFields.tags.default([]),
  customFields: contactFields.customFields.default({}),
  consent: contactFields.consent.default({}),
  notes: contactFields.notes.default(null),
  birthday: contactFields.birthday.default(null),
  anniversary: contactFields.anniversary.default(null),
  inboxClientId: contactFields.inboxClientId.default(null),
});
export type CrmContactInput = z.input<typeof CrmContactInputSchema>;
export const CrmContactPatchSchema = z.object(contactFields).partial();
export type CrmContactPatch = z.input<typeof CrmContactPatchSchema>;

export interface CrmPersonRef {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface CrmContact {
  id: string;
  kind: CrmKind;
  name: string;
  title: string | null;
  companyId: string | null;
  companyName: string | null;
  emails: string[];
  phones: string[];
  website: string | null;
  city: string | null;
  country: string | null;
  timezone: string | null;
  source: LeadSource;
  sourceDetail: string | null;
  lifecycle: LifecycleStage;
  owner: CrmPersonRef | null;
  tags: string[];
  customFields: Record<string, string>;
  consent: Partial<Record<ConsentChannel, MarketingConsentState>>;
  birthday: string | null;
  anniversary: string | null;
  inboxClientId: string | null;
  score: LeadScore;
  openDeals: number;
  openValue: number;
  /** Deals won so far: two or more make a repeat customer. */
  wonDeals: number;
  nextFollowUpAt: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
}

export interface CrmContactDetail extends CrmContact {
  notes: string | null;
  people: Pick<CrmContact, 'id' | 'name' | 'title' | 'emails' | 'phones'>[];
  deals: CrmDeal[];
  activities: CrmActivity[];
}

export const CRM_LIST_FILTERS = [
  'all',
  'mine',
  'leads',
  'qualified',
  'customers',
  'unassigned',
  'follow_up_due',
  'companies',
] as const;
export type CrmListFilter = (typeof CRM_LIST_FILTERS)[number];
export const CRM_FILTER_LABELS: Record<CrmListFilter, string> = {
  all: 'All',
  mine: 'Mine',
  leads: 'Leads',
  qualified: 'Qualified',
  customers: 'Customers',
  unassigned: 'Unassigned',
  follow_up_due: 'Follow-up due',
  companies: 'Companies',
};

/** "₹2,50,000" style money in the deal's currency (web and phone). */
export function dealMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${Math.round(value).toLocaleString()}`;
  }
}

/** Per-currency totals in one line ("₹2,50,000 · $1,200"). */
export function dealTotals(t: Record<string, number>): string {
  const parts = Object.entries(t).filter(([, v]) => v > 0);
  return parts.length ? parts.map(([c, v]) => dealMoney(v, c)).join(' · ') : dealMoney(0, 'INR');
}

export interface CrmContactList {
  items: CrmContact[];
  total: number;
  counts: Record<CrmListFilter, number>;
}

/**
 * Lead score 0-100 with the reasons, so a person can see why (no hidden model). Deterministic
 * from the record: reachable, owned, engaged, progressing.
 */
export interface LeadScore {
  value: number;
  reasons: { label: string; points: number }[];
}
export interface LeadScoreFacts {
  emails: number;
  phones: number;
  hasCompany: boolean;
  hasOwner: boolean;
  lifecycle: LifecycleStage;
  openDeals: number;
  openValue: number;
  lastActivityAt: Date | null;
  now?: Date;
}
export function leadScore(f: LeadScoreFacts): LeadScore {
  const reasons: LeadScore['reasons'] = [];
  const add = (label: string, points: number) => reasons.push({ label, points });
  if (f.lifecycle === 'lost' || f.lifecycle === 'inactive') return { value: 0, reasons: [] };
  if (f.emails > 0) add('Has an email', 10);
  if (f.phones > 0) add('Has a phone number', 10);
  if (f.hasCompany) add('Company known', 10);
  if (f.hasOwner) add('Has an owner', 5);
  if (f.lifecycle === 'qualified') add('Qualified', 20);
  if (f.lifecycle === 'customer') add('Already a customer', 25);
  if (f.openDeals > 0) add('Open deal', 20);
  if (f.openValue > 0) add('Deal has a value', 5);
  const now = (f.now ?? new Date()).getTime();
  if (f.lastActivityAt) {
    const days = (now - f.lastActivityAt.getTime()) / 86_400_000;
    if (days <= 7) add('Active in the last 7 days', 15);
    else if (days <= 30) add('Active in the last 30 days', 5);
  }
  const value = Math.min(
    100,
    reasons.reduce((s, r) => s + r.points, 0),
  );
  return { value, reasons };
}

// Pipeline

export const STAGE_KINDS = ['open', 'won', 'lost'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];
export const STAGE_COLORS = [
  '#64748b',
  '#0ea5e9',
  '#6366f1',
  '#8b5cf6',
  '#f59e0b',
  '#f97316',
  '#10b981',
  '#ef4444',
  '#ec4899',
  '#14b8a6',
  '#65a30d',
  '#eab308',
] as const;

export interface CrmStage {
  id: string;
  name: string;
  color: string;
  kind: StageKind;
  order: number;
  /** How likely an open deal here is won, in percent (the forecast). Won is 100, lost is 0. */
  probability: number;
}

/** The recommended pipeline (Kunal's brief): New Lead → … → Won / Lost. Admins can change it. */
export const DEFAULT_STAGES: Omit<CrmStage, 'id'>[] = [
  { name: 'New Lead', color: '#64748b', kind: 'open', order: 0, probability: 10 },
  { name: 'Contacted', color: '#14b8a6', kind: 'open', order: 1, probability: 20 },
  { name: 'Qualified', color: '#65a30d', kind: 'open', order: 2, probability: 40 },
  { name: 'Proposal Sent', color: '#eab308', kind: 'open', order: 3, probability: 60 },
  { name: 'Negotiation', color: '#f97316', kind: 'open', order: 4, probability: 80 },
  { name: 'Won', color: '#10b981', kind: 'won', order: 5, probability: 100 },
  { name: 'Lost', color: '#ef4444', kind: 'lost', order: 6, probability: 0 },
];

export const PipelineStagesSchema = z
  .array(
    z.object({
      /** Existing stage id; absent for a new stage. */
      id: z.string().max(64).optional(),
      name: z.string().trim().min(1, 'Name every stage').max(40),
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      kind: z.enum(STAGE_KINDS),
      probability: z.number().int().min(0).max(100).optional(),
    }),
  )
  .min(2)
  .max(15)
  .refine((s) => s.some((x) => x.kind === 'open'), 'Keep at least one open stage')
  .refine((s) => s.filter((x) => x.kind === 'won').length === 1, 'Keep exactly one Won stage')
  .refine((s) => s.filter((x) => x.kind === 'lost').length === 1, 'Keep exactly one Lost stage')
  .refine(
    (s) => new Set(s.map((x) => x.name.toLowerCase())).size === s.length,
    'Stage names must be different',
  );
export const SetPipelineSchema = z.object({
  stages: PipelineStagesSchema,
  /** Where deals in a removed stage go (required when a stage with deals is removed). */
  moveTo: z.string().max(64).nullable().default(null),
});
export type SetPipelineRequest = z.input<typeof SetPipelineSchema>;

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'] as const;

const dealFields = {
  title: z.string().trim().min(1, 'Name the deal').max(160),
  contactId: z.string().max(64).nullable(),
  companyId: z.string().max(64).nullable(),
  value: z.number().min(0).max(1e12),
  currency: z.enum(CURRENCIES),
  stageId: z.string().max(64).nullable(),
  ownerId: z.string().max(64).nullable(),
  expectedCloseAt: z.iso.datetime().nullable(),
  source: z.enum(LEAD_SOURCES).nullable(),
};
export const CrmDealInputSchema = z.object({
  ...dealFields,
  contactId: dealFields.contactId.default(null),
  companyId: dealFields.companyId.default(null),
  value: dealFields.value.default(0),
  currency: dealFields.currency.default('INR'),
  stageId: dealFields.stageId.default(null),
  ownerId: dealFields.ownerId.default(null),
  expectedCloseAt: dealFields.expectedCloseAt.default(null),
  source: dealFields.source.default(null),
});
export type CrmDealInput = z.input<typeof CrmDealInputSchema>;
export const CrmDealPatchSchema = z
  .object(dealFields)
  .partial()
  .extend({
    lostReason: z.string().trim().max(300).nullable().optional(),
    /** Position in its stage column (Kanban order). */
    order: z.number().optional(),
  });
export type CrmDealPatch = z.input<typeof CrmDealPatchSchema>;

export type DealStatus = 'open' | 'won' | 'lost';
export interface CrmDeal {
  id: string;
  title: string;
  contactId: string | null;
  contactName: string | null;
  companyId: string | null;
  companyName: string | null;
  value: number;
  currency: string;
  stageId: string;
  status: DealStatus;
  owner: CrmPersonRef | null;
  expectedCloseAt: string | null;
  closedAt: string | null;
  lostReason: string | null;
  source: LeadSource | null;
  order: number;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineView {
  stages: (CrmStage & { count: number; total: Record<string, number> })[];
  deals: CrmDeal[];
  canEditStages: boolean;
  /** Totals of open deals, per currency. */
  openTotal: Record<string, number>;
  wonThisMonth: Record<string, number>;
}

/** The same everywhere, so lost deals can be compared; a note can follow the reason. */
export const LOST_REASONS = [
  'Price',
  'Chose somebody else',
  'No budget',
  'No answer any more',
  'Not the right time',
  'Something was missing',
  'Other',
] as const;

// Reports and forecast

export const CRM_REPORT_DAYS = [30, 90, 365] as const;
type Money = Record<string, number>;
/** GET /v1/business/crm/reports?days= : everything is counted from the records, per currency. */
export interface CrmReport {
  days: number;
  /**
   * Contacts added in the period, and how many of them are now this far. `repeat`: customers
   * (new or not) who won the business at least a second deal in the period.
   */
  leads: { added: number; qualified: number; customers: number; repeat: number };
  deals: {
    created: number;
    won: number;
    lost: number;
    /** won / (won + lost) in percent, null when nothing was closed. */
    winRate: number | null;
    wonValue: Money;
    /** Average days from creating a deal to winning it. */
    daysToWin: number | null;
  };
  /** Open deals now, with the value weighted by the chance of their stage. */
  stages: {
    id: string;
    name: string;
    color: string;
    probability: number;
    count: number;
    value: Money;
    weighted: Money;
  }[];
  /** Open deals by expected closing month; the ones without a date come last (month null). */
  forecast: { month: string | null; count: number; value: Money; weighted: Money }[];
  lostReasons: { reason: string; count: number }[];
  sources: { source: LeadSource; added: number; customers: number; wonValue: Money }[];
  team: {
    person: CrmPersonRef | null;
    contacts: number;
    open: number;
    won: number;
    lost: number;
    wonValue: Money;
    overdue: number;
  }[];
}

// Duplicates

/** GET /v1/business/crm/duplicates */
export interface CrmDuplicateGroup {
  why: 'email' | 'phone' | 'name';
  /** The email, phone or name they share. */
  value: string;
  contacts: Pick<
    CrmContact,
    'id' | 'kind' | 'name' | 'emails' | 'phones' | 'companyName' | 'lifecycle' | 'updatedAt'
  >[];
}
export const MergeContactsSchema = z.object({
  /** Stays; its own answers win over the other's. */
  keepId: z.string().min(1).max(64),
  mergeId: z.string().min(1).max(64),
});

// Activities (the customer timeline)

export const ACTIVITY_KINDS = [
  'note',
  'follow_up',
  'call',
  'meeting',
  'email',
  'created',
  'stage',
  'won',
  'lost',
  'assigned',
  'conversation',
  'lifecycle',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const CrmActivityInputSchema = z
  .object({
    kind: z.enum(['note', 'follow_up', 'call', 'meeting', 'email']),
    text: z.string().trim().min(1, 'Write something').max(4000),
    contactId: z.string().max(64).nullable().default(null),
    dealId: z.string().max(64).nullable().default(null),
    dueAt: z.iso.datetime().nullable().default(null),
    assigneeId: z.string().max(64).nullable().default(null),
  })
  .refine((v) => v.contactId || v.dealId, 'Pick a contact or a deal')
  .refine((v) => v.kind !== 'follow_up' || !!v.dueAt, {
    message: 'Pick when to follow up',
    path: ['dueAt'],
  });
export type CrmActivityInput = z.input<typeof CrmActivityInputSchema>;

export interface CrmActivity {
  id: string;
  kind: ActivityKind;
  text: string;
  contactId: string | null;
  dealId: string | null;
  dueAt: string | null;
  done: boolean;
  doneAt: string | null;
  assignee: CrmPersonRef | null;
  actorName: string | null;
  at: string;
}

/** Follow-ups due (today strip in CRM). */
export interface CrmFollowUps {
  overdue: CrmActivity[];
  today: CrmActivity[];
  upcoming: CrmActivity[];
}

/** Realtime: something in Business changed; devices refetch what they show. */
export interface BusinessChangedEvent {
  area:
    | 'access'
    | 'profile'
    | 'contacts'
    | 'pipeline'
    | 'deals'
    | 'activities'
    | 'broadcasts'
    | 'audiences'
    | 'templates'
    | 'marketing'
    | 'workflows'
    | 'campaigns'
    | 'links'
    | 'chatbots'
    | 'webchat'
    | 'shop'
    | 'orders'
    | 'bookings'
    | 'reports'
    | 'loyalty'
    | 'integrations'
    | 'support'
    | 'activity';
  id?: string;
}
