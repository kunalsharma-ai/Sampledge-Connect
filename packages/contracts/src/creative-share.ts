import { z } from 'zod';
import {
  CreativeMediaPathSchema,
  CreativeMessageSchema,
  type CardBrand,
  type CreativeMessage,
} from './creative.js';

/**
 * Cards for people outside a chat (docs/creative-studio.md → Sending): a link anyone can open,
 * or an email. Each person gets a copy of their own, with their name on it.
 */
export const CARD_CODE = /^[A-Za-z0-9_-]{16}$/;
export const cardLinkPath = (code: string): string => `/card/${code}`;
/** People one card can go to at once, in chats or by email. */
export const CARD_PEOPLE_MAX = 50;
/** Links and emails kept per person; the oldest finished ones make room. */
export const CARD_LINKS_MAX = 500;
/** Emails a person can send in 24 hours. */
export const CARD_EMAILS_PER_DAY = 200;
export const CARD_NOTE_MAX = 600;

const shared = {
  creative: CreativeMessageSchema,
  /** A picture of the card, for link previews and the email. */
  picture: CreativeMediaPathSchema.optional(),
};
/** POST /v1/creative/links */
export const CreateCardLinkSchema = z
  .object({ ...shared, days: z.union([z.literal(7), z.literal(30), z.literal(365)]).nullish() })
  .strict();
export type CreateCardLink = z.input<typeof CreateCardLinkSchema>;

/** POST /v1/creative/emails */
export const CardEmailsSchema = z
  .object({
    ...shared,
    /** Made once per send by the app, so trying again never sends twice. */
    batchId: z.string().uuid(),
    people: z
      .array(
        z
          .object({
            name: z.string().trim().max(60).default(''),
            email: z.string().trim().toLowerCase().email('Check this email address').max(254),
          })
          .strict(),
      )
      .min(1, 'Add an email address')
      .max(CARD_PEOPLE_MAX, `Up to ${CARD_PEOPLE_MAX} people at once`),
    /** Put each person's own name on the card. */
    personal: z.boolean().default(true),
    subject: z.string().trim().max(120).default(''),
    note: z.string().trim().max(CARD_NOTE_MAX).default(''),
    /** Leave out to send now. */
    sendAt: z.string().datetime().nullish(),
  })
  .strict();
export type CardEmails = z.input<typeof CardEmailsSchema>;

export type CardEmailStatus = 'scheduled' | 'sent' | 'failed' | 'cancelled';
/** Something you shared: a link, or an email (which has a link of its own). */
export interface CardLink {
  code: string;
  title: string;
  creative: CreativeMessage;
  /** False once you turned it off or its time is over. */
  open: boolean;
  views: number;
  expiresAt: string | null;
  createdAt: string;
  email: {
    name: string;
    to: string;
    status: CardEmailStatus;
    sendAt: string;
    error: string | null;
  } | null;
}
/** What anyone with the link gets. */
export interface OpenCard {
  creative: CreativeMessage;
  picture: string | null;
}

/** GET /v1/creative/brand: the strip your organization lets you use, or null. */
export interface CreativeBrandState {
  brand: CardBrand | null;
  /** Personal accounts set their own strip. */
  own: boolean;
}

/** GET /v1/creative/sent: cards you sent in chats, newest first, each design once. */
export interface SentCard {
  messageId: string;
  creative: CreativeMessage;
  sentAt: string;
}

/** The same card made out to somebody else. */
export function cardFor<T extends CreativeMessage>(c: T, name: string): T {
  return c.kind === 'card' || c.kind === 'html'
    ? { ...c, card: { ...c.card, to: name.trim().slice(0, 60) } }
    : c;
}

/** Reads "Asha Rao <asha@example.com>, ravi@example.com" (commas, semicolons or lines). */
export function readEmailList(text: string): {
  people: { name: string; email: string }[];
  wrong: string[];
} {
  const people = new Map<string, { name: string; email: string }>();
  const wrong: string[] = [];
  for (const part of text.split(/[,;\n]+/)) {
    const s = part.trim();
    if (!s) continue;
    const m = /^(?:"?([^"<]*?)"?\s*<)?([^\s<>]+@[^\s<>]+?)>?$/.exec(s);
    const email = m && z.string().email().max(254).safeParse(m[2]!.toLowerCase());
    if (!m || !email?.success) wrong.push(s);
    else if (!people.has(email.data))
      people.set(email.data, { name: (m[1] ?? '').trim().slice(0, 60), email: email.data });
  }
  return { people: [...people.values()], wrong };
}
