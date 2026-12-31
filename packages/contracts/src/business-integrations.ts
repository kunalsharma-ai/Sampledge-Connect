import { z } from 'zod';
import type { BusinessModuleKey } from './business.js';
import type { BusinessFace } from './loyalty.js';
import { WebDomainSchema } from './webchat.js';

/**
 * Business → Integrations (docs/business-integrations.md): keys for the REST API, events sent to
 * other systems, enquiry forms for the website and a page with everything the business offers.
 */

const words = (max: number) => z.string().trim().max(max).default('');
const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'Choose a colour');

// ─── API keys ─────────────────────────────────────────────────────────────

/** What a key may do, and the module it needs. */
export const API_SCOPES = {
  'contacts:read': { label: 'Read contacts', module: 'crm' },
  'contacts:write': { label: 'Add and change contacts', module: 'crm' },
  'deals:read': { label: 'Read deals', module: 'crm' },
  'products:read': { label: 'Read products and services', module: 'catalog' },
  'orders:read': { label: 'Read orders', module: 'orders' },
  'bookings:read': { label: 'Read bookings', module: 'bookings' },
  'tickets:read': { label: 'Read support tickets', module: 'support' },
} as const satisfies Record<string, { label: string; module: BusinessModuleKey }>;
export type ApiScope = keyof typeof API_SCOPES;
export const API_SCOPE_KEYS = Object.keys(API_SCOPES) as [ApiScope, ...ApiScope[]];

export const ApiKeyInputSchema = z.object({
  name: z.string().trim().min(1, 'Say what the key is for').max(80),
  scopes: z.array(z.enum(API_SCOPE_KEYS)).min(1, 'Choose what it may do'),
  /** Stops working by itself. null = until it is switched off. */
  days: z.number().int().min(1).max(730).nullable().default(365),
});
export type ApiKeyInput = z.input<typeof ApiKeyInputSchema>;
export interface BusinessApiKey {
  id: string;
  name: string;
  /** The first letters, to tell keys apart. The key itself is never shown again. */
  prefix: string;
  scopes: ApiScope[];
  createdAt: string;
  byName: string;
  lastUsedAt: string | null;
  endsAt: string | null;
}
/** Requests one key may make in a minute. */
export const API_PER_MINUTE = 120;

// ─── events ───────────────────────────────────────────────────────────────

export const HOOK_EVENTS = {
  'contact.added': { label: 'A contact is added', module: 'crm' },
  'deal.moved': { label: 'A deal moves to another stage', module: 'crm' },
  'order.placed': { label: 'An order comes in', module: 'orders' },
  'order.paid': { label: 'An order is paid', module: 'orders' },
  'order.changed': { label: 'An order moves on', module: 'orders' },
  'booking.made': { label: 'A booking is made', module: 'bookings' },
  'booking.changed': { label: 'A booking changes', module: 'bookings' },
  'form.sent': { label: 'Somebody sends an enquiry form', module: 'integrations' },
  'ticket.made': { label: 'A support ticket comes in', module: 'support' },
  'ticket.changed': { label: 'A support ticket moves on', module: 'support' },
  'feedback.given': { label: 'A customer says how it was', module: 'loyalty' },
} as const satisfies Record<string, { label: string; module: BusinessModuleKey }>;
export type HookEvent = keyof typeof HOOK_EVENTS;
export const HOOK_EVENT_KEYS = Object.keys(HOOK_EVENTS) as [HookEvent, ...HookEvent[]];

export const HookInputSchema = z.object({
  name: z.string().trim().min(1, 'Name it').max(80),
  url: z
    .url('Enter the whole address')
    .max(500)
    .refine((u) => u.startsWith('https://'), 'The address must start with https://'),
  events: z.array(z.enum(HOOK_EVENT_KEYS)).min(1, 'Choose at least one event'),
  on: z.boolean().default(true),
});
export type HookInput = z.input<typeof HookInputSchema>;
export interface BusinessHook extends z.output<typeof HookInputSchema> {
  id: string;
  /** Checks that a message really comes from SampConnect. For managers. */
  secret: string | null;
  lastOkAt: string | null;
  /** What went wrong the last time, until something arrives again. */
  problem: string | null;
  /** Switched off by SampConnect: nothing arrived for days. */
  stopped: boolean;
}
export type DeliveryState = 'waiting' | 'sent' | 'failed';
export interface HookDelivery {
  id: string;
  event: HookEvent | 'test';
  state: DeliveryState;
  tries: number;
  problem: string | null;
  at: string;
  nextAt: string | null;
}
/** Minutes after each try that did not arrive. Then it is given up. */
export const HOOK_RETRY_MINUTES = [1, 5, 30, 120, 720] as const;
export const HOOK_STOP_DAYS = 3;

// ─── enquiry forms ────────────────────────────────────────────────────────

export const FORM_FIELD_KINDS = ['text', 'long', 'choice', 'number', 'date'] as const;
export type FormFieldKind = (typeof FORM_FIELD_KINDS)[number];
export const FORM_FIELD_LABELS: Record<FormFieldKind, string> = {
  text: 'One line',
  long: 'More lines',
  choice: 'A choice',
  number: 'A number',
  date: 'A date',
};
export const FormFieldSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(40)
      .regex(/^[\w-]+$/),
    label: z.string().trim().min(1, 'Name every question').max(120),
    kind: z.enum(FORM_FIELD_KINDS),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  })
  .superRefine((f, ctx) => {
    if (f.kind === 'choice' && f.options.length < 2)
      ctx.addIssue({ code: 'custom', path: ['options'], message: `“${f.label}” needs two answers or more` }); // prettier-ignore
  });
export type FormField = z.output<typeof FormFieldSchema>;

export const ASK_FOR = ['no', 'optional', 'required'] as const;
export type AskFor = (typeof ASK_FOR)[number];
export const EnquiryFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the form').max(80),
    on: z.boolean().default(true),
    title: z.string().trim().min(1, 'Enter a title').max(120).default('Write to us'),
    intro: words(500),
    button: z.string().trim().min(1).max(40).default('Send'),
    thanks: z.string().trim().min(1).max(500).default('Thank you. We will answer soon.'),
    color: color.default('#0F6B4F'),
    /** The name is always asked for. */
    email: z.enum(ASK_FOR).default('required'),
    phone: z.enum(ASK_FOR).default('optional'),
    fields: z.array(FormFieldSchema).max(15).default([]),
    /** A box to tick for news and offers; empty = none. Never ticked beforehand. */
    offers: words(200),
    /** Websites that may show it inside their page. */
    domains: z.array(WebDomainSchema).max(20).default([]),
    /** For new contacts. */
    ownerId: z.string().max(64).nullable().default(null),
    tag: words(40),
  })
  .superRefine((f, ctx) => {
    if (f.email !== 'required' && f.phone !== 'required')
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Make email or phone required, so you can answer' }); // prettier-ignore
    if (new Set(f.fields.map((x) => x.id)).size < f.fields.length)
      ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Two questions are the same' });
  });
export type EnquiryFormInput = z.input<typeof EnquiryFormSchema>;
export interface EnquiryForm extends z.output<typeof EnquiryFormSchema> {
  id: string;
  url: string;
  /** To paste into a website. */
  embed: string;
  answers: number;
}
export interface PublicForm extends Pick<
  EnquiryForm,
  'title' | 'intro' | 'button' | 'thanks' | 'color' | 'email' | 'phone' | 'fields' | 'offers'
> {
  business: BusinessFace;
}
export const SendFormSchema = z.object({
  /** Made by the browser: pressing twice sends it once. */
  key: z.uuid(),
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z
    .union([z.literal(''), z.email('Enter a valid email').max(254)])
    .default('')
    .transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(32).default(''),
  answers: z.record(z.string().max(40), z.string().trim().max(3000)).default({}),
  offers: z.boolean().default(false),
  /** Hidden on the page: only a program fills it in. */
  website: z.string().max(500).default(''),
  /** Where the form was shown. */
  page: z.string().max(500).default(''),
});
export type SendFormInput = z.input<typeof SendFormSchema>;

/** Checks the answers of one form. Answers what is wrong, or the answers with their questions. */
export function checkForm(
  f: Pick<EnquiryForm, 'email' | 'phone' | 'fields'>,
  v: z.output<typeof SendFormSchema>,
): { problem: string } | { answers: { label: string; value: string }[] } {
  if (f.email === 'required' && !v.email) return { problem: 'Enter your email' };
  if (f.phone === 'required' && !v.phone) return { problem: 'Enter your phone number' };
  const answers: { label: string; value: string }[] = [];
  for (const x of f.fields) {
    const value = v.answers[x.id]?.trim() ?? '';
    if (!value) {
      if (x.required) return { problem: `Answer “${x.label}”` };
      continue;
    }
    if (x.kind === 'choice' && !x.options.includes(value))
      return { problem: `Choose an answer for “${x.label}”` };
    if (x.kind === 'number' && !Number.isFinite(Number(value)))
      return { problem: `“${x.label}” is not a number` };
    if (x.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      return { problem: `“${x.label}” is not a date` };
    if (x.kind === 'text' && value.length > 300) return { problem: `“${x.label}” is too long` };
    answers.push({ label: x.label, value });
  }
  return { answers };
}

export interface FormAnswer {
  id: string;
  formId: string;
  formName: string;
  name: string;
  email: string;
  phone: string;
  answers: { label: string; value: string }[];
  offers: boolean;
  page: string;
  contactId: string | null;
  /** The email or phone was known already; nobody checked that it is really them. */
  guess: boolean;
  at: string;
  done: { at: string; byName: string } | null;
}
export interface FormAnswerList {
  answers: FormAnswer[];
  open: number;
}

// ─── the page with everything ─────────────────────────────────────────────

export const LinksPageSchema = z.object({
  on: z.boolean().default(false),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'Use 3 to 40 letters, digits and dashes'),
  title: words(120),
  text: words(500),
  color: color.default('#0F6B4F'),
  domains: z.array(WebDomainSchema).max(20).default([]),
});
export type LinksPageInput = z.input<typeof LinksPageSchema>;
export type LinksPage = z.output<typeof LinksPageSchema>;
/** A page of the business that is open now. */
export interface BusinessLink {
  kind: 'shop' | 'bookings' | 'points' | 'feedback' | 'chat' | 'form' | 'help';
  label: string;
  url: string;
}
export interface PublicLinks {
  business: BusinessFace;
  title: string;
  text: string;
  color: string;
  links: BusinessLink[];
}

/** GET /v1/business/integrations/home */
export interface IntegrationsHome {
  canManage: boolean;
  keys: BusinessApiKey[];
  hooks: BusinessHook[];
  forms: EnquiryForm[];
  page: LinksPage & { url: string; embed: string };
  links: BusinessLink[];
  open: number;
  /** Console switched sending events on for this workspace. */
  webhooks: boolean;
  apiUrl: string;
  scopes: ApiScope[];
  events: HookEvent[];
  limits: { maxApiKeys: number | null; maxHooks: number | null; maxForms: number | null };
  people: { userId: string; name: string }[];
}

// ─── the REST API ─────────────────────────────────────────────────────────

export interface ApiContact {
  id: string;
  kind: 'person' | 'company';
  name: string;
  emails: string[];
  phones: string[];
  city: string | null;
  country: string | null;
  stage: string;
  source: string;
  tags: string[];
  consent: Record<string, string>;
  fields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}
export const ApiListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** `next` of the answer before. */
  cursor: z.string().max(200).default(''),
  /** Only what changed at or after this time. */
  since: z.union([z.literal(''), z.iso.datetime({ offset: true })]).default(''),
  status: z.string().max(40).default(''),
  email: z.string().trim().toLowerCase().max(254).default(''),
  phone: z.string().trim().max(32).default(''),
});
export interface ApiPage<T> {
  data: T[];
  /** Pass as `cursor` for the following rows; null at the end. */
  next: string | null;
}
const contact = {
  name: z.string().trim().min(1).max(160),
  email: z.union([z.literal(''), z.email().max(254)]).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(32),
  city: z.string().trim().max(80),
  country: z.string().trim().max(80),
  tags: z.array(z.string().trim().min(1).max(40)).max(20),
  fields: z
    .record(z.string().trim().min(1).max(40), z.string().trim().max(500))
    .refine((r) => Object.keys(r).length <= 30, 'Up to 30 fields'),
  /** A "no" that is stored already always stays. */
  consent: z.partialRecord(z.enum(['whatsapp', 'email', 'sms']), z.enum(['opted_in', 'opted_out'])),
};
export const ApiContactSchema = z
  .object({
    name: contact.name,
    email: contact.email.default(''),
    phone: contact.phone.default(''),
    city: contact.city.default(''),
    country: contact.country.default(''),
    tags: contact.tags.default([]),
    fields: contact.fields.default({}),
    consent: contact.consent.default({}),
  })
  .refine((c) => c.email || c.phone, { message: 'Send an email or a phone', path: ['email'] });
export const ApiContactPatchSchema = z.object(contact).partial();
