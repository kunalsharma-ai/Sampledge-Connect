import { z } from 'zod';
import type { BusinessFace } from './loyalty.js';

/**
 * Business → Tickets & Help (docs/support-tickets.md): questions of customers that need work until
 * they are solved, a support page where customers send and follow them, help articles and
 * announcements. A customer needs no account: whoever has the link of a ticket can see it.
 */

const words = (max: number) => z.string().trim().max(max).default('');
const id = z.string().min(1).max(40).regex(/^[\w-]+$/); // prettier-ignore

export const TICKET_STATUSES = ['new', 'open', 'waiting', 'solved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: 'New',
  open: 'In work',
  waiting: 'Waiting for the customer',
  solved: 'Solved',
  closed: 'Closed',
};
/** The same, for the customer. */
export const TICKET_STATUS_FOR_CUSTOMER: Record<TicketStatus, string> = {
  new: 'Received',
  open: 'We are working on it',
  waiting: 'We need your answer',
  solved: 'Solved',
  closed: 'Closed',
};
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};
export const TICKET_SOURCES = ['page', 'team', 'inbox'] as const;
export type TicketSource = (typeof TICKET_SOURCES)[number];
export const TICKET_SOURCE_LABELS: Record<TicketSource, string> = {
  page: 'Support page',
  team: 'Made by the team',
  inbox: 'From a conversation',
};

// ─── settings ─────────────────────────────────────────────────────────────

const hours = (reply: number, solve: number) =>
  z
    .object({
      /** Hours of the clock, nights and weekends too. */
      reply: z.number().int().min(1).max(720),
      solve: z.number().int().min(1).max(2160),
    })
    .default({ reply, solve });

export const SupportSettingsSchema = z
  .object({
    /** The support page is open. */
    on: z.boolean().default(false),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'Use 3 to 40 letters, digits and dashes'),
    title: z.string().trim().min(1, 'Enter a title').max(120).default('How can we help?'),
    intro: words(500),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default('#1D4ED8'),
    /** Customers may send questions from the page; off: only the articles. */
    tickets: z.boolean().default(true),
    categories: z
      .array(
        z.object({
          id,
          name: z.string().trim().min(1, 'Name every category').max(60),
          /** Gets the new tickets of the category. */
          ownerId: z.string().max(64).nullable().default(null),
        }),
      )
      .max(30)
      .default([]),
    due: z
      .object({
        low: hours(48, 240),
        normal: hours(24, 120),
        high: hours(8, 48),
        urgent: hours(2, 24),
      })
      .prefault({}),
    /** Hears of tickets that are late, next to whoever has them. */
    lateTo: z.string().max(64).nullable().default(null),
    /** Days after "solved" until it closes for good. */
    closeDays: z.number().int().min(1).max(90).default(7),
  })
  .superRefine((s, ctx) => {
    if (new Set(s.categories.map((c) => c.id)).size < s.categories.length)
      ctx.addIssue({
        code: 'custom',
        path: ['categories'],
        message: 'Two categories are the same',
      });
  });
export type SupportSettings = z.output<typeof SupportSettingsSchema>;
export type SupportSettingsInput = z.input<typeof SupportSettingsSchema>;

// ─── tickets ──────────────────────────────────────────────────────────────

/** Pictures and PDF: what the bytes are is checked, not the name. */
export const TICKET_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] as const; // prettier-ignore
export const TICKET_FILE_BYTES = 10 * 1024 * 1024;
export const TICKET_FILES = 5;

const customer = {
  name: z.string().trim().min(1, 'Enter a name').max(120),
  email: z
    .union([z.literal(''), z.email('Enter a valid email').max(254)])
    .default('')
    .transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(32).default(''),
};
const subject = z.string().trim().min(3, 'Say in a few words what it is about').max(160);
const text = z.string().trim().min(1, 'Write something').max(5000);
const files = z.array(z.string().max(64)).max(TICKET_FILES).default([]);

/** From the team. */
export const TicketInputSchema = z.object({
  ...customer,
  subject,
  text,
  categoryId: id.nullable().default(null),
  priority: z.enum(TICKET_PRIORITIES).default('normal'),
  assigneeId: z.string().max(64).nullable().default(null),
  contactId: z.string().max(64).nullable().default(null),
  /** A conversation of the Business Inbox it came out of. */
  conversationId: z.string().max(64).nullable().default(null),
  /** Send the customer the link to follow it. */
  tell: z.boolean().default(true),
});
export type TicketInput = z.input<typeof TicketInputSchema>;

export const TicketPatchSchema = z
  .object({
    status: z.enum(TICKET_STATUSES).exclude(['new']),
    priority: z.enum(TICKET_PRIORITIES),
    categoryId: id.nullable(),
    assigneeId: z.string().max(64).nullable(),
    subject,
    /** Own time to be solved by. */
    dueAt: z.iso.datetime(),
    /** What solved it; goes to the customer with "solved". */
    resolution: z.string().trim().max(2000),
  })
  .partial();
export type TicketPatch = z.input<typeof TicketPatchSchema>;

export const TicketReplySchema = z.object({
  key: z.uuid(),
  text: z.string().trim().max(5000).default(''),
  files,
  /** Team: what happens to the ticket with it. */
  status: z.enum(['open', 'waiting', 'solved']).default('waiting'),
}).refine((r) => r.text || r.files.length, 'Write something or add a file'); // prettier-ignore
export type TicketReplyInput = z.input<typeof TicketReplySchema>;

export const TicketEscalateSchema = z.object({
  toId: z.string().min(1, 'Choose who takes it').max(64),
  note: z.string().trim().min(1, 'Say why').max(1000),
});
export type TicketEscalateInput = z.input<typeof TicketEscalateSchema>;

/** From the support page. */
export const SendTicketSchema = z.object({
  key: z.uuid(),
  ...customer,
  subject,
  text,
  categoryId: id.nullable().default(null),
  /** Hidden on the page: only a program fills it in. */
  website: z.string().max(500).default(''),
});
export type SendTicketInput = z.input<typeof SendTicketSchema>;

export interface TicketFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  /** null while it is checked, or when it was found to be dangerous. */
  url: string | null;
}
export interface TicketMessage {
  id: string;
  /** note: only for the team. event: what changed ("Mia took it"). */
  kind: 'customer' | 'team' | 'note' | 'event';
  name: string;
  text: string;
  files: TicketFile[];
  at: string;
  /** Team answers: why the customer was not told, or null when they were. */
  problem?: string | null;
}
export interface TicketRow {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  categoryId: string | null;
  assigneeId: string | null;
  customer: { name: string; email: string; phone: string };
  source: TicketSource;
  /** The customer waits for an answer until then. */
  replyDueAt: string | null;
  dueAt: string;
  late: boolean;
  escalated: boolean;
  reopened: number;
  createdAt: string;
  updatedAt: string;
}
export interface Ticket extends TicketRow {
  messages: TicketMessage[];
  contactId: string | null;
  /** The email or phone was known already; nobody checked that it is really them. */
  guess: boolean;
  conversationId: string | null;
  resolution: string;
  solvedAt: string | null;
  /** The page of the customer. */
  url: string;
  /** Others of the same contact. */
  others: { id: string; number: number; subject: string; status: TicketStatus }[];
}

export const TICKET_VIEWS = ['answer', 'mine', 'free', 'late', 'open', 'done', 'all'] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];
export const TICKET_VIEW_LABELS: Record<TicketView, string> = {
  answer: 'To answer',
  mine: 'Mine',
  free: 'Nobody’s',
  late: 'Late',
  open: 'Not solved',
  done: 'Solved',
  all: 'All',
};
export interface TicketList {
  tickets: TicketRow[];
  counts: Record<Exclude<TicketView, 'done' | 'all'>, number>;
  next: string | null;
}
/** Late: the customer waits too long, or it should be solved by now. */
export function ticketLate(
  t: { status: TicketStatus; replyDueAt: Date | string | null; dueAt: Date | string },
  now = Date.now(),
) {
  if (t.status !== 'new' && t.status !== 'open') return false;
  return (
    (t.replyDueAt !== null && new Date(t.replyDueAt).getTime() < now) ||
    new Date(t.dueAt).getTime() < now
  );
}

// ─── help ─────────────────────────────────────────────────────────────────

export const HELP_KINDS = ['article', 'question', 'notice'] as const;
export type HelpKind = (typeof HELP_KINDS)[number];
export const HELP_KIND_LABELS: Record<HelpKind, string> = {
  article: 'Article',
  question: 'Question and answer',
  notice: 'Announcement',
};
export const HelpArticleSchema = z.object({
  kind: z.enum(HELP_KINDS).default('article'),
  title: z.string().trim().min(3, 'Enter a title').max(160),
  /** Plain words: "## " starts a heading, "- " a list. */
  body: z.string().trim().min(1, 'Write the text').max(20_000),
  section: words(60),
  live: z.boolean().default(false),
  /** Only the team sees it: how things are done here. */
  team: z.boolean().default(false),
  /** Announcements: gone from the page after this day. */
  until: z.iso.date().nullable().default(null),
});
export type HelpArticleInput = z.input<typeof HelpArticleSchema>;
export interface HelpArticle extends z.output<typeof HelpArticleSchema> {
  id: string;
  url: string | null;
  views: number;
  helped: number;
  notHelped: number;
  updatedAt: string;
}

/** GET /v1/business/support/home */
export interface SupportHome {
  settings: SupportSettings;
  url: string;
  canManage: boolean;
  people: { userId: string; name: string }[];
  articles: HelpArticle[];
  maxArticles: number | null;
}

export interface PublicHelp {
  business: BusinessFace;
  title: string;
  intro: string;
  color: string;
  tickets: boolean;
  categories: { id: string; name: string }[];
  notices: { id: string; title: string; body: string; at: string }[];
  questions: { id: string; title: string; body: string; section: string }[];
  articles: { id: string; title: string; section: string; start: string }[];
}
export interface PublicArticle {
  business: BusinessFace;
  color: string;
  id: string;
  title: string;
  body: string;
  section: string;
  at: string;
}
export interface PublicTicket {
  business: BusinessFace & { slug: string | null };
  color: string;
  number: number;
  subject: string;
  status: TicketStatus;
  name: string;
  resolution: string;
  createdAt: string;
  /** Days left to write again after "solved"; null: it is closed. */
  open: boolean;
  messages: Omit<TicketMessage, 'problem'>[];
}

/** The body of an article in blocks, so every app shows it the same way and never runs what is in it. */
export type HelpBlock =
  { kind: 'heading' | 'text'; text: string } | { kind: 'list'; items: string[] };
export function helpBlocks(body: string): HelpBlock[] {
  const out: HelpBlock[] = [];
  for (const part of body.replace(/\r/g, '').split(/\n{2,}/)) {
    let lines: string[] = [];
    let items: string[] = [];
    const flush = () => {
      if (lines.length) out.push({ kind: 'text', text: lines.join('\n') });
      if (items.length) out.push({ kind: 'list', items });
      lines = [];
      items = [];
    };
    for (const l of part.split('\n')) {
      const heading = /^#{1,3}\s+(.+)/.exec(l);
      const item = /^\s*[-*•]\s+(.+)/.exec(l);
      if (heading) {
        flush();
        out.push({ kind: 'heading', text: heading[1]! });
      } else if (item) {
        if (lines.length) flush();
        items.push(item[1]!);
      } else if (l.trim()) {
        if (items.length) flush();
        lines.push(l);
      }
    }
    flush();
  }
  return out;
}
