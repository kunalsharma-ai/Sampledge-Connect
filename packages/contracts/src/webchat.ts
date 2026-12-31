import { z } from 'zod';
import type { BotLink, BotReply } from './chatbot.js';
import type { ExternalDeliveryState } from './client-inbox.js';

/**
 * Business → Website chat (docs/website-chat.md): a chat button for the business's own websites.
 * Visitors need no account; people with SampConnect can go on with theirs. Everything arrives in
 * the Business Inbox.
 */

/** "example.com" (with www), "*.example.com" (every subdomain) or "localhost:3000" for testing. */
export const WEB_DOMAIN =
  /^(localhost(:\d{2,5})?|(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,61}(:\d{2,5})?)$/;
export const WebDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
  .pipe(z.string().max(253).regex(WEB_DOMAIN, 'Write the address like example.com'));

/** The addresses a browser may show the chat in. */
export function webchatOrigins(domains: readonly string[]): string[] {
  return domains.flatMap((d) =>
    d.startsWith('localhost')
      ? [`http://${d}`]
      : d.startsWith('*.') || d.startsWith('www.')
        ? [`https://${d}`]
        : [`https://${d}`, `https://www.${d}`],
  );
}
export function webchatAllows(domains: readonly string[], origin: string): boolean {
  return webchatOrigins(domains).some((o) => {
    if (!o.includes('*.')) return o === origin;
    const [scheme, host] = o.split('*.') as [string, string];
    return origin.startsWith(scheme) && origin.endsWith(`.${host}`);
  });
}

export const WEBCHAT_DETAILS = ['never', 'optional', 'required'] as const;
export type WebchatDetails = (typeof WEBCHAT_DETAILS)[number];

export const WebchatSettingsSchema = z.object({
  name: z.string().trim().min(1, 'Name this website').max(80),
  enabled: z.boolean().default(true),
  /** The chatbot that answers first; null = straight to the team. */
  botId: z.string().max(64).nullable().default(null),
  domains: z.array(WebDomainSchema).max(20).default([]),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, 'Choose a colour')
    .default('#0F6B4F'),
  position: z.enum(['right', 'left']).default('right'),
  theme: z.enum(['auto', 'light', 'dark']).default('auto'),
  /** Next to the button; empty = only the button. */
  launcher: z.string().trim().max(40).default(''),
  title: z.string().trim().max(60).default(''),
  subtitle: z.string().trim().max(120).default('We usually reply within a few minutes'),
  showLogo: z.boolean().default(true),
  /** First words when no chatbot answers. */
  greeting: z.string().trim().min(1).max(500).default('Hello! How can we help you?'),
  offlineText: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .default('We are away right now. Leave a message and we will reply here.'),
  /** Name and email, asked when a person of the team is to answer. */
  details: z.enum(WEBCHAT_DETAILS).default('optional'),
  categories: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
});
export type WebchatSettings = z.output<typeof WebchatSettingsSchema>;
export type WebchatSettingsInput = z.input<typeof WebchatSettingsSchema>;
export const WebchatPatchSchema = z.object(
  Object.fromEntries(
    Object.entries(WebchatSettingsSchema.shape).map(([k, v]) => [
      k,
      (v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : v).optional(),
    ]),
  ) as Record<string, z.ZodType>,
);

export interface WebchatWidget extends WebchatSettings {
  id: string;
  /** Public: part of the snippet. */
  key: string;
  snippet: string;
  /** The chat as a page of its own, to share as a link. */
  pageUrl: string;
  chats30: number;
  lastChatAt: string | null;
  updatedAt: string;
}
export interface WebchatHome {
  widgets: WebchatWidget[];
  max: number | null;
  /** New website chats a day this workspace may have, and today's. */
  dailyChats: number | null;
  chatsToday: number;
  bots: { id: string; name: string; live: boolean }[];
}

// ─── what the visitor's browser gets ────────────────────────────────────────

export interface WebchatConfig {
  key: string;
  businessName: string;
  title: string;
  subtitle: string;
  logo: string | null;
  color: string;
  position: 'right' | 'left';
  theme: 'auto' | 'light' | 'dark';
  launcher: string;
  /** Somebody of the team is there. */
  online: boolean;
  offlineText: string;
  details: WebchatDetails;
  categories: string[];
  /** Shown before anything is written. */
  welcome: Pick<BotReply, 'text' | 'links' | 'options'>[];
  bot: boolean;
}

export interface WebchatMessage {
  id: string;
  from: 'visitor' | 'bot' | 'team';
  /** Who of the team answered. */
  name: string | null;
  text: string;
  links: BotLink[];
  options: { id: string; label: string }[];
  state: ExternalDeliveryState;
  at: string;
}
export interface WebchatThread {
  messages: WebchatMessage[];
  /** bot: the chatbot answers. waiting: for a person. human: a person is on it. */
  state: 'bot' | 'waiting' | 'human' | 'done';
  online: boolean;
  /** The team still needs their name and email. */
  needDetails: boolean;
  details: { name: string | null; email: string | null };
  /** They go on with their SampConnect account. */
  account: { name: string } | null;
}
/** GET …/messages?v=: `same` when nothing changed since that version. */
export type WebchatPoll = { v: string; same: true } | ({ v: string; same?: false } & WebchatThread);

/** The visitor's key, made in their browser; the server keeps only its hash. */
export const WEBCHAT_VISITOR_HEADER = 'x-webchat-visitor';
export const WEBCHAT_VISITOR_KEY = /^[A-Za-z0-9_-]{40,100}$/;

export const WebchatDetailsSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(254),
  phone: z.string().trim().max(32).optional(),
  category: z.string().trim().max(40).optional(),
});

export const WebchatSendSchema = z
  .object({
    clientMessageId: z.uuid(),
    text: z.string().trim().max(2000).default(''),
    optionId: z.string().max(40).optional(),
    page: z.string().max(500).optional(),
    /** Given before the first message. */
    details: WebchatDetailsSchema.optional(),
  })
  .refine((v) => v.text || v.optionId, 'Write a message');
export const WebchatLinkSchema = z.object({ code: z.string().min(20).max(100) });
export const BusinessChatKeySchema = z.object({ key: z.string().min(10).max(80) });
