import { z } from 'zod';
import {
  CONSENT_CHANNELS,
  LEAD_SOURCES,
  LIFECYCLE_STAGES,
  type ConsentChannel,
  type MarketingConsentState,
} from './business.js';
import {
  BroadcastBatchSchema,
  BroadcastReminderSchema,
  MAX_REMINDERS,
  NetworkAudienceRulesSchema,
  type NetworkSource,
} from './business-reach.js';

/**
 * Business → Broadcasts (docs/broadcasts.md): messages to opted-in customers on official
 * channels only. A broadcast reaches a contact on a channel only when the contact opted in on
 * that channel and is not on the suppression list; every message carries a way to opt out.
 */

export const BROADCAST_CHANNELS = ['sampconnect', ...CONSENT_CHANNELS] as const;
export type BroadcastChannel = 'sampconnect' | ConsentChannel;

export interface ChannelGuide {
  channel: BroadcastChannel;
  label: string;
  /** Integrations provider that sends it (null = SampConnect itself, switched on in Channels). */
  provider: 'whatsapp_cloud' | 'smtp' | 'sms' | null;
  /** What the official channel allows and requires, shown before anyone sets it up. */
  facts: string[];
  /** Official page to set the account up. */
  setupUrl: string;
}

export const CHANNEL_GUIDES: Record<BroadcastChannel, ChannelGuide> = {
  sampconnect: {
    channel: 'sampconnect',
    label: 'SampConnect',
    provider: null,
    facts: [
      'Goes to people on SampConnect as a chat from your business account, with buttons they can press. Free, nothing to connect.',
      'Offers and promotions only reach people who said yes to them. The others can be asked once, with a Yes / No question.',
      'Announcements, surveys, events and reminders reach people who are connected with you, follow you, are in your communities or work with you.',
      'Every message has Stop. Whoever stops, blocks you or switched business messages off is left out at once.',
    ],
    setupUrl: '',
  },
  whatsapp: {
    channel: 'whatsapp',
    label: 'WhatsApp',
    provider: 'whatsapp_cloud',
    facts: [
      'Official WhatsApp Business Platform (Cloud API) only: needs a Meta business account, a WhatsApp Business account and a phone number registered for the Cloud API.',
      'Broadcasts must use a message template approved by Meta. Free text is only possible inside the 24-hour window after the customer writes to you.',
      'Meta charges per delivered template message (marketing rates vary by country) and limits how many customers you can start conversations with per day (messaging tier).',
      'Only customers who opted in to WhatsApp messages from you. People who reply STOP are taken off at once.',
    ],
    setupUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started',
  },
  email: {
    channel: 'email',
    label: 'Email',
    provider: 'smtp',
    facts: [
      "Sent through your workspace's own mail server (Integrations → Email). SampConnect's shared mail server is never used for marketing.",
      'Every email has an unsubscribe link and one-click unsubscribe headers (needed by Gmail and Yahoo for bulk senders).',
      'Set up SPF, DKIM and DMARC for your sending domain with your mail provider, or emails will land in spam.',
      "Your mail provider's own sending limits apply; set the speed under Settings.",
    ],
    setupUrl: 'https://support.google.com/a/answer/81126',
  },
  sms: {
    channel: 'sms',
    label: 'SMS',
    provider: 'sms',
    facts: [
      'Sent through the SMS provider in Integrations → Text messages (Twilio, Vonage or your own gateway). Each part of a message is charged by the provider.',
      'India: promotional SMS need DLT registration (entity, header and template) with your telecom operator; send only DLT-approved text.',
      'Every SMS ends with a short opt-out link. Promotional SMS may be blocked outside the hours allowed in your country.',
    ],
    setupUrl: 'https://www.twilio.com/docs/messaging',
  },
};

// ─── audiences ─────────────────────────────────────────────────────────────

/** A segment: contacts matching every rule given (empty rule = not used). */
export const AudienceRulesSchema = z.object({
  lifecycle: z.array(z.enum(LIFECYCLE_STAGES)).max(LIFECYCLE_STAGES.length).default([]),
  sources: z.array(z.enum(LEAD_SOURCES)).max(LEAD_SOURCES.length).default([]),
  /** Has any of these tags. */
  tagsAny: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  /** Has none of these tags. */
  tagsNone: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  countries: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  cities: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  ownerIds: z.array(z.string().max(64)).max(50).default([]),
  /** Added in the last N days. */
  addedWithinDays: z.number().int().min(1).max(3650).nullable().default(null),
});
export type AudienceRules = z.output<typeof AudienceRulesSchema>;

/** network: people of SampConnect (docs/broadcasts.md → SampConnect); the others are CRM contacts. */
export const AUDIENCE_KINDS = ['list', 'segment', 'network'] as const;
export type AudienceKind = (typeof AUDIENCE_KINDS)[number];

export const AudienceInputSchema = z.object({
  name: z.string().trim().min(1, 'Name the audience').max(80),
  description: z
    .string()
    .trim()
    .max(300)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null),
  kind: z.enum(AUDIENCE_KINDS).default('list'),
  rules: AudienceRulesSchema.default(AudienceRulesSchema.parse({})),
  network: NetworkAudienceRulesSchema.nullable().default(null),
});
export type AudienceInput = z.input<typeof AudienceInputSchema>;
export const AudiencePatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  rules: AudienceRulesSchema.optional(),
  network: NetworkAudienceRulesSchema.optional(),
});

export const AudienceMembersSchema = z.object({
  add: z.array(z.string().max(64)).max(5000).default([]),
  remove: z.array(z.string().max(64)).max(5000).default([]),
});

export interface MarketingAudience {
  id: string;
  name: string;
  description: string | null;
  kind: AudienceKind;
  rules: AudienceRules;
  network: z.output<typeof NetworkAudienceRulesSchema> | null;
  /** Network audiences: how many people each source gives (one person can be in several). */
  sources?: Partial<Record<NetworkSource, number>>;
  /** Network audiences: how many said yes to offers. */
  offersReachable?: number;
  /** Contacts in it now. */
  size: number;
  /** Of those, how many may get each channel (opted in, has an address, not suppressed). */
  reachable: Record<BroadcastChannel, number>;
  createdAt: string;
  createdByName: string | null;
}

export interface AudienceMember {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
  consent: Partial<Record<ConsentChannel, MarketingConsentState>>;
  tags: string[];
}

// ─── CSV import ────────────────────────────────────────────────────────────

export const IMPORT_COLUMNS = [
  'name',
  'email',
  'phone',
  'title',
  'company',
  'city',
  'country',
  'timezone',
  'tags',
] as const;

export const ContactImportSchema = z
  .object({
    csv: z.string().min(1, 'The file is empty').max(5_000_000, 'Files up to 5 MB'),
    /** Put every imported contact in this list. */
    audienceId: z.string().max(64).nullable().default(null),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    /** Record opt-in for these channels: only when the people really agreed (and say how). */
    optIn: z.array(z.enum(CONSENT_CHANNELS)).max(3).default([]),
    consentSource: z
      .string()
      .trim()
      .max(200)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
    /** Update contacts that already exist (matched by email, then phone). */
    updateExisting: z.boolean().default(true),
  })
  .refine((v) => v.optIn.length === 0 || !!v.consentSource, {
    message: 'Say how these people agreed to hear from you',
    path: ['consentSource'],
  });
export type ContactImportInput = z.input<typeof ContactImportSchema>;

export interface ContactImportResult {
  rows: number;
  created: number;
  updated: number;
  /** Same person twice in the file. */
  duplicates: number;
  errors: { row: number; reason: string }[];
}

/** Reads CSV (RFC 4180: quotes, doubled quotes, commas and newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',' || ch === ';' || ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) out.push(row);
  return out;
}

export interface ImportedContact {
  row: number;
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  company: string | null;
  city: string | null;
  country: string | null;
  timezone: string | null;
  tags: string[];
  customFields: Record<string, string>;
}

const HEADER_ALIASES: Record<string, (typeof IMPORT_COLUMNS)[number]> = {
  'full name': 'name',
  'first name': 'name',
  'e-mail': 'email',
  'email address': 'email',
  mobile: 'phone',
  'phone number': 'phone',
  whatsapp: 'phone',
  'job title': 'title',
  organisation: 'company',
  organization: 'company',
  'time zone': 'timezone',
  tag: 'tags',
};

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
/** E.164 (+ and 8 to 15 digits); spaces, dashes and brackets are dropped first. */
export function normalizePhone(v: string): string | null {
  const d = v.replace(/[\s\-().]/g, '');
  const p = d.startsWith('00') ? `+${d.slice(2)}` : d;
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}
export const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Turns CSV rows into contacts, with a reason for each row that cannot be used. */
export function readContactCsv(text: string): {
  contacts: ImportedContact[];
  errors: { row: number; reason: string }[];
  columns: string[];
} {
  const rows = parseCsv(text);
  const errors: { row: number; reason: string }[] = [];
  if (rows.length < 2)
    return {
      contacts: [],
      errors: [{ row: 1, reason: 'Needs a header row and at least one contact' }],
      columns: [],
    };
  if (rows.length > 20_001)
    return {
      contacts: [],
      errors: [{ row: 1, reason: 'Up to 20,000 contacts per file' }],
      columns: [],
    };
  const header = rows[0]!.map((h) => h.trim());
  const keys = header.map((h) => {
    const k = h.toLowerCase();
    return (IMPORT_COLUMNS as readonly string[]).includes(k) ? k : (HEADER_ALIASES[k] ?? null);
  });
  if (!keys.includes('name') && !keys.includes('email') && !keys.includes('phone'))
    return {
      contacts: [],
      errors: [{ row: 1, reason: 'The first row must name the columns: name, email, phone…' }],
      columns: header,
    };
  const contacts: ImportedContact[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]!;
    const row = i + 1;
    const c: ImportedContact = {
      row,
      name: '',
      email: null,
      phone: null,
      title: null,
      company: null,
      city: null,
      country: null,
      timezone: null,
      tags: [],
      customFields: {},
    };
    header.forEach((h, j) => {
      const v = (r[j] ?? '').trim();
      if (!v) return;
      const k = keys[j];
      if (k === 'tags')
        c.tags = v
          .split(/[|,]/)
          .map((t) => t.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 20);
      else if (k === 'email') c.email = v.toLowerCase();
      else if (k === 'name') c.name = c.name ? `${c.name} ${v}` : v;
      else if (k) (c as unknown as Record<string, string>)[k] = v.slice(0, 160);
      else if (Object.keys(c.customFields).length < 30)
        c.customFields[h.slice(0, 40)] = v.slice(0, 500);
    });
    if (c.email && !isEmail(c.email)) {
      errors.push({ row, reason: `"${c.email}" is not an email address` });
      continue;
    }
    if (c.phone) {
      const p = normalizePhone(c.phone);
      if (!p) {
        errors.push({ row, reason: `"${c.phone}" is not a phone number in +country format` });
        continue;
      }
      c.phone = p;
    }
    if (c.timezone && !isTimeZone(c.timezone)) {
      errors.push({ row, reason: `"${c.timezone}" is not a time zone (use e.g. Asia/Kolkata)` });
      continue;
    }
    if (!c.email && !c.phone) {
      errors.push({ row, reason: 'Needs an email or a phone number' });
      continue;
    }
    c.name = (c.name || c.email || c.phone || '').slice(0, 160);
    contacts.push(c);
  }
  return { contacts, errors, columns: header };
}

// ─── templates ─────────────────────────────────────────────────────────────

/** Variables a message may use; filled per contact when it is sent. */
export const MESSAGE_VARIABLES = [
  { key: 'first_name', label: 'First name', example: 'Priya' },
  { key: 'name', label: 'Full name', example: 'Priya Shah' },
  { key: 'company', label: 'Company', example: 'Acme Traders' },
  { key: 'city', label: 'City', example: 'Pune' },
  { key: 'business_name', label: 'Your business name', example: 'Northwind' },
  { key: 'campaign_name', label: 'Broadcast name', example: 'Customer survey' },
  { key: 'date', label: 'Today’s date', example: '5 March 2027' },
  { key: 'time', label: 'Time of sending', example: '10:30' },
] as const;
export type MessageVariableKey = (typeof MESSAGE_VARIABLES)[number]['key'];

const VAR_RE = /\{\{\s*([a-z_]+(?:\.[A-Za-z0-9 _-]{1,40})?)\s*\}\}/g;

/** Variables used in a text, in order of first use (`custom.<field>` for custom fields). */
export function variablesIn(text: string): string[] {
  const seen: string[] = [];
  for (const m of text.matchAll(VAR_RE)) if (!seen.includes(m[1]!)) seen.push(m[1]!);
  return seen;
}

export function unknownVariables(text: string): string[] {
  const known = MESSAGE_VARIABLES.map((v) => v.key as string);
  return variablesIn(text).filter((v) => !known.includes(v) && !v.startsWith('custom.'));
}

/** Fills {{variables}}; an empty value falls back to `fallback` (e.g. "there"). */
export function fillVariables(
  text: string,
  values: Record<string, string | null | undefined>,
  fallback = '',
): string {
  return text.replace(VAR_RE, (_m, k: string) => values[k]?.trim() || fallback);
}

/** WhatsApp templates number their variables: {{first_name}} → {{1}}, in order of first use. */
export function toPositional(text: string): { text: string; order: string[] } {
  const order = variablesIn(text);
  return { text: text.replace(VAR_RE, (_m, k: string) => `{{${order.indexOf(k) + 1}}}`), order };
}

/** done: "I have finished it" (SampConnect only), so reminders stop. */
export const TEMPLATE_BUTTON_KINDS = ['url', 'quick_reply', 'phone', 'done'] as const;
export const TemplateButtonSchema = z
  .object({
    kind: z.enum(TEMPLATE_BUTTON_KINDS),
    label: z.string().trim().min(1, 'Name the button').max(25, 'Up to 25 characters'),
    value: z.string().trim().max(500).default(''),
  })
  .refine((b) => b.kind !== 'url' || /^https:\/\/\S+\.\S+/.test(b.value), {
    message: 'Links start with https://',
    path: ['value'],
  })
  .refine((b) => b.kind !== 'phone' || /^\+[1-9]\d{7,14}$/.test(b.value), {
    message: 'Phone numbers in +country format',
    path: ['value'],
  });
export type TemplateButton = z.output<typeof TemplateButtonSchema>;

export const TEMPLATE_CATEGORIES = ['marketing', 'utility'] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

/** Languages offered for templates (WhatsApp language codes). */
export const TEMPLATE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'en_US', label: 'English (US)' },
  { code: 'en_GB', label: 'English (UK)' },
  { code: 'hi', label: 'Hindi' },
  { code: 'mr', label: 'Marathi' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'bn', label: 'Bengali' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'ur', label: 'Urdu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt_BR', label: 'Portuguese (Brazil)' },
  { code: 'id', label: 'Indonesian' },
] as const;
const LANGUAGE_CODES = TEMPLATE_LANGUAGES.map((l) => l.code) as [string, ...string[]];

export const MarketingTemplateSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the template').max(60),
    channel: z.enum(BROADCAST_CHANNELS),
    language: z.enum(LANGUAGE_CODES).default('en'),
    category: z.enum(TEMPLATE_CATEGORIES).default('marketing'),
    /** Email only. */
    subject: z.string().trim().max(150).default(''),
    body: z.string().trim().min(1, 'Write the message').max(4000),
    /** WhatsApp footer or email footer line (not SMS). */
    footer: z.string().trim().max(60).default(''),
    /** Public https picture shown above the text in email. */
    imageUrl: z
      .string()
      .trim()
      .max(500)
      .default('')
      .refine(
        (v) => v === '' || /^https:\/\/\S+\.\S+/.test(v),
        'Picture links start with https://',
      ),
    buttons: z.array(TemplateButtonSchema).max(10).default([]),
  })
  .superRefine((t, ctx) => {
    if (t.channel === 'email' && !t.subject)
      ctx.addIssue({ code: 'custom', message: 'Emails need a subject', path: ['subject'] });
    if (t.channel === 'sms' && t.body.length > 918)
      ctx.addIssue({
        code: 'custom',
        message: 'SMS up to 918 characters (6 parts)',
        path: ['body'],
      });
    if (t.channel === 'whatsapp' && t.body.length > 1024)
      ctx.addIssue({
        code: 'custom',
        message: 'WhatsApp templates up to 1,024 characters',
        path: ['body'],
      });
    if (t.channel !== 'sampconnect') {
      if (t.buttons.length > 3)
        ctx.addIssue({ code: 'custom', message: 'Up to 3 buttons', path: ['buttons'] });
      if (t.buttons.some((b) => b.kind === 'done'))
        ctx.addIssue({
          code: 'custom',
          message: '“Finished” buttons work in SampConnect only',
          path: ['buttons'],
        });
    }
    if (t.channel === 'sms' && t.buttons.length)
      ctx.addIssue({ code: 'custom', message: 'SMS has no buttons', path: ['buttons'] });
    for (const field of ['body', 'subject'] as const) {
      const bad = unknownVariables(t[field]);
      if (bad.length)
        ctx.addIssue({ code: 'custom', message: `Unknown variable {{${bad[0]}}}`, path: [field] });
    }
  });
export type MarketingTemplateInput = z.input<typeof MarketingTemplateSchema>;

export const WA_TEMPLATE_STATUSES = [
  'not_submitted',
  'pending',
  'approved',
  'rejected',
  'paused',
  'disabled',
] as const;
export type WaTemplateStatus = (typeof WA_TEMPLATE_STATUSES)[number];
export const WA_STATUS_LABELS: Record<WaTemplateStatus, string> = {
  not_submitted: 'Not sent to Meta',
  pending: 'Waiting for Meta',
  approved: 'Approved by Meta',
  rejected: 'Rejected by Meta',
  paused: 'Paused by Meta',
  disabled: 'Disabled by Meta',
};

export interface MarketingTemplate extends z.output<typeof MarketingTemplateSchema> {
  id: string;
  /** WhatsApp only: Meta's review. */
  whatsapp: {
    status: WaTemplateStatus;
    /** Name used at Meta (lowercase, underscores). */
    metaName: string;
    reason: string | null;
    checkedAt: string | null;
  } | null;
  /** Ready to send: always for email/SMS, after Meta's approval for WhatsApp. */
  usable: boolean;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
}

/** Meta's rule for template names. */
export const metaTemplateName = (name: string, id: string) =>
  `${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'template'
  }_${id.slice(-6)}`;

// ─── broadcasts ────────────────────────────────────────────────────────────

export const BROADCAST_STATUSES = [
  'draft',
  'pending_approval',
  'scheduled',
  'sending',
  'paused',
  'completed',
  'cancelled',
] as const;
export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];
export const BROADCAST_STATUS_LABELS: Record<BroadcastStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  scheduled: 'Scheduled',
  sending: 'Sending',
  paused: 'Paused',
  completed: 'Sent',
  cancelled: 'Cancelled',
};

export const SCHEDULE_KINDS = ['now', 'at', 'local', 'repeat'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export const BroadcastScheduleSchema = z
  .object({
    kind: z.enum(SCHEDULE_KINDS).default('now'),
    /** 'at' and 'repeat': the moment (ISO). */
    at: z.string().datetime({ offset: true }).nullable().default(null),
    /** 'local': the day (YYYY-MM-DD) and time (HH:MM) in each contact's own time zone. */
    localDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .default(null),
    localTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable()
      .default(null),
    every: z.enum(['day', 'week', 'month']).nullable().default(null),
    /** 'repeat': stop after this many sends (2-52). */
    times: z.number().int().min(2).max(52).nullable().default(null),
  })
  .superRefine((s, ctx) => {
    if ((s.kind === 'at' || s.kind === 'repeat') && !s.at)
      ctx.addIssue({ code: 'custom', message: 'Pick when to send', path: ['at'] });
    if (s.kind === 'local' && (!s.localDate || !s.localTime))
      ctx.addIssue({ code: 'custom', message: 'Pick the day and time', path: ['localTime'] });
    if (s.kind === 'repeat' && (!s.every || !s.times))
      ctx.addIssue({
        code: 'custom',
        message: 'Pick how often and how many times',
        path: ['every'],
      });
  });
export type BroadcastSchedule = z.output<typeof BroadcastScheduleSchema>;

/** Channels in order: a contact gets the first one they opted in to and can be reached on. */
export const BroadcastContentSchema = z.object({
  channel: z.enum(BROADCAST_CHANNELS),
  templateId: z.string().min(1, 'Pick a template').max(64),
});

export const BroadcastInputSchema = z.object({
  name: z.string().trim().min(1, 'Name the broadcast').max(100),
  audienceIds: z.array(z.string().max(64)).max(20).default([]),
  excludeAudienceIds: z.array(z.string().max(64)).max(20).default([]),
  content: z
    .array(BroadcastContentSchema)
    .max(4)
    .default([])
    .refine((c) => new Set(c.map((x) => x.channel)).size === c.length, 'Each channel once'),
  schedule: BroadcastScheduleSchema.default(BroadcastScheduleSchema.parse({})),
  /** Text when a variable has no value, e.g. "Hi {{first_name}}" → "Hi there". */
  fallback: z.string().trim().max(40).default('there'),
  /** Utm tags added to links (campaign = this). */
  utmCampaign: z
    .string()
    .trim()
    .max(80)
    .regex(/^[A-Za-z0-9_.-]*$/, 'Letters, numbers, dots, dashes and underscores')
    .default(''),
  /** Send in groups of `size`, one group every `everyMinutes` (null = as fast as the speed allows). */
  batch: BroadcastBatchSchema.nullable().default(null),
  /** Follow-ups for people who have not reacted. */
  reminders: z
    .array(BroadcastReminderSchema)
    .max(MAX_REMINDERS)
    .default([])
    .refine(
      (l) => l.every((r, i) => i === 0 || r.afterHours > l[i - 1]!.afterHours),
      'Each reminder comes later than the one before',
    ),
  /** SampConnect offers: ask people who never answered whether they want offers. */
  askFirst: z.boolean().default(false),
  /** Links carry a reference, so the survey's end page can report that somebody finished. */
  trackDone: z.boolean().default(false),
});
export type BroadcastInput = z.input<typeof BroadcastInputSchema>;
export const BroadcastPatchSchema = BroadcastInputSchema.partial();

export const SEND_STATUSES = [
  'queued',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
  'skipped',
  'paused',
  'cancelled',
  /** Asked whether they want offers; the message goes out when they say yes. */
  'asked',
] as const;
export type SendStatus = (typeof SEND_STATUSES)[number];

export const SKIP_REASONS = [
  'no_consent',
  'suppressed',
  'no_address',
  'frequency_cap',
  'duplicate_address',
  'answered',
  'unavailable',
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
export const SKIP_LABELS: Record<SkipReason, string> = {
  no_consent: 'Not opted in',
  suppressed: 'Unsubscribed',
  no_address: 'No address',
  frequency_cap: 'Messaged too often',
  duplicate_address: 'Same address twice',
  answered: 'Already answered',
  unavailable: 'Cannot be written to',
};

export interface BroadcastStats {
  recipients: number;
  queued: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  clicked: number;
  replied: number;
  unsubscribed: number;
  byChannel: Partial<Record<BroadcastChannel, { sent: number; failed: number; skipped: number }>>;
  skippedBy: Partial<Record<SkipReason, number>>;
  /** Clicked, answered or finished: people, not presses. */
  engaged: number;
  /** Reported finished (the "Finished" button or the survey's end page). */
  done: number;
  /** Asked whether they want offers, no answer yet. */
  asked: number;
  reminders: { waiting: number; sent: number; notNeeded: number; failed: number };
  /** Batches started, of all. */
  batches: { started: number; total: number };
  /** What people pressed, by button. */
  answers: Record<string, number>;
}

export const emptyBroadcastStats = (): BroadcastStats => ({
  recipients: 0,
  queued: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  skipped: 0,
  clicked: 0,
  replied: 0,
  unsubscribed: 0,
  byChannel: {},
  skippedBy: {},
  engaged: 0,
  done: 0,
  asked: 0,
  reminders: { waiting: 0, sent: 0, notNeeded: 0, failed: 0 },
  batches: { started: 0, total: 0 },
  answers: {},
});

export interface Broadcast extends z.output<typeof BroadcastInputSchema> {
  id: string;
  status: BroadcastStatus;
  /** Which send this is (repeating broadcasts count up). */
  run: number;
  nextRunAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  stats: BroadcastStats;
  createdBy: { userId: string; displayName: string } | null;
  approvedBy: { userId: string; displayName: string } | null;
  approvedAt: string | null;
  /** Why an approver sent it back. */
  rejectedNote: string | null;
  /** Why it paused by itself (e.g. a channel was disconnected); fix it and resume. */
  problem: string | null;
  createdAt: string;
  updatedAt: string;
  /** For this person: may approve, edit, control. */
  can: { edit: boolean; approve: boolean; control: boolean };
}

export interface BroadcastEstimate {
  audience: number;
  /** Who would get it on each channel, after consent, suppression, caps and fallbacks. */
  perChannel: Partial<Record<BroadcastChannel, number>>;
  skipped: Partial<Record<SkipReason, number>>;
  /** People asked first whether they want offers; the message follows a Yes. */
  ask: number;
  /** Problems that block sending, in words. */
  blockers: string[];
}

export interface BroadcastRecipient {
  id: string;
  contactId: string;
  contactName: string;
  channel: BroadcastChannel;
  /** Masked address (pr•••@gmail.com, +91 98•••••10). */
  to: string;
  status: SendStatus;
  skipReason: SkipReason | null;
  error: string | null;
  attempts: number;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  clickedAt: string | null;
  repliedAt: string | null;
  doneAt: string | null;
  /** The button they pressed. */
  answer: string | null;
  /** 0 = the first message, 1-3 = that reminder. */
  reminder: number;
}

export const TestSendSchema = z.object({
  channel: z.enum(BROADCAST_CHANNELS),
  /** Email addresses or +phone numbers of your team; up to 5. */
  to: z.array(z.string().trim().min(3).max(254)).min(1, 'Add an address').max(5, 'Up to 5'),
});

export const ReviewSchema = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(500).default(''),
});

// ─── settings, consent, suppression ────────────────────────────────────────

export const MarketingSettingsSchema = z.object({
  /** Broadcasts from people who are not managers wait for a manager's approval. */
  requireApproval: z.boolean().default(true),
  /** Most marketing messages per contact in `capDays` days (null = no cap). */
  capPerContact: z.number().int().min(1).max(50).nullable().default(3),
  capDays: z.number().int().min(1).max(30).default(7),
  /** Messages per second per channel (your provider's limits are lower bounds). */
  rate: z
    .object({
      whatsapp: z.number().int().min(1).max(80).default(20),
      email: z.number().int().min(1).max(50).default(5),
      sms: z.number().int().min(1).max(50).default(5),
      sampconnect: z.number().int().min(1).max(50).default(20),
    })
    .default({ whatsapp: 20, email: 5, sms: 5, sampconnect: 20 }),
  /** The SampConnect channel is on: the business account exists and may write. */
  sampconnect: z.boolean().default(false),
  /** Email opens via a tiny picture: off by default (privacy; Apple Mail hides it anyway). */
  trackOpens: z.boolean().default(false),
  /** Postal address in email footers (CAN-SPAM, many countries). */
  postalAddress: z.string().trim().max(300).default(''),
});
export type MarketingSettings = z.output<typeof MarketingSettingsSchema>;
export interface MarketingSettingsView extends MarketingSettings {
  /** WhatsApp webhook address to paste in Meta's app dashboard. */
  whatsappWebhookUrl: string;
  /** Where a survey sends people who finished; {ref} is the sc_ref value of their link. */
  doneUrl: string;
  /** Messages a day on SampConnect this workspace may send (Console); null = no limit. */
  dailyLimit: number | null;
  canEdit: boolean;
}

export const SUPPRESSION_REASONS = [
  'unsubscribed',
  'stop_reply',
  'bounced',
  'complaint',
  'manual',
] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];
export const SUPPRESSION_LABELS: Record<SuppressionReason, string> = {
  unsubscribed: 'Unsubscribed',
  stop_reply: 'Replied STOP',
  bounced: 'Bounced',
  complaint: 'Marked as spam',
  manual: 'Added by your team',
};
export const SuppressionInputSchema = z.object({
  channel: z.enum(CONSENT_CHANNELS),
  address: z.string().trim().min(3).max(254),
  note: z.string().trim().max(200).default(''),
});
export interface Suppression {
  id: string;
  channel: BroadcastChannel;
  address: string;
  reason: SuppressionReason;
  note: string | null;
  contactName: string | null;
  at: string;
}

export interface ChannelStatus {
  channel: BroadcastChannel;
  /** Set up in Integrations and switched on. */
  connected: boolean;
  /** Who it sends as (number, address), never secrets. */
  sender: string | null;
  /** Why it cannot send yet. */
  problem: string | null;
}

export interface MarketingOverview {
  channels: ChannelStatus[];
  contacts: number;
  optedIn: Record<BroadcastChannel, number>;
  suppressed: number;
  last30: {
    broadcasts: number;
    sent: number;
    delivered: number;
    read: number;
    clicked: number;
    replied: number;
    unsubscribed: number;
    failed: number;
  };
  recent: Broadcast[];
  waitingForYou: number;
}

export type MarketingChangedArea = 'broadcasts' | 'audiences' | 'templates' | 'marketing';

// ─── time zones ────────────────────────────────────────────────────────────

/** Offset of `tz` from UTC at `at`, in minutes (e.g. Asia/Kolkata → 330). */
export function tzOffsetMinutes(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The moment it is `date` `time` (YYYY-MM-DD, HH:MM) on the wall clock in `tz`. */
export function localMoment(date: string, time: string, tz: string): Date {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - tzOffsetMinutes(tz, new Date(guess)) * 60_000;
  // Around a daylight-saving change the offset at the answer can differ from the guess's.
  return new Date(guess - tzOffsetMinutes(tz, new Date(first)) * 60_000);
}

/** Masks an address for lists: pr•••@gmail.com, +9198•••••210. */
export function maskAddress(a: string): string {
  if (a.includes('@')) {
    const [u, d] = a.split('@') as [string, string];
    return `${u.slice(0, 2)}•••@${d}`;
  }
  return a.length > 7
    ? `${a.slice(0, 5)}${'•'.repeat(Math.max(3, a.length - 8))}${a.slice(-3)}`
    : a;
}
