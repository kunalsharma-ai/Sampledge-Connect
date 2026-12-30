import { z } from 'zod';
import { AvatarStickerMessageSchema, avatarStickerText } from './avatar.js';
import { extensionOf } from './file-sharing.js';
import { GreetingCardSchema } from './greetings.js';
import { StickerMessageSchema, stickerText } from './stickers.js';

/**
 * The chat every member of MADP's panels has with their panel's team (docs/panel-network.md →
 * Support chat): "T2O Support Team" and so on. The team answers in MADP, under the team's name.
 * It needs no connection and is open to people who have not joined yet.
 */
export const PANEL_SUPPORT_TEXT_MAX = 2000;
/** Files somebody would send with a question. Nothing that can run. */
export const SUPPORT_FILE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export const supportFileType = (name: string): string | null =>
  SUPPORT_FILE_TYPES[extensionOf(name)] ?? null;
export const supportTeamName = (panel: string) => `${panel.toUpperCase()} Support Team`;

/** Made by the sender: the same message sent twice arrives once. */
const ClientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const FileId = z.string().min(8).max(64);
const words = z.string().trim().max(PANEL_SUPPORT_TEXT_MAX).default('');

/** A question with answers to pick from: whoever did not ask it answers it. */
export const SupportPollSchema = z
  .object({
    question: z.string().trim().min(1).max(300),
    options: z.array(z.string().trim().min(1).max(200)).min(2).max(6),
    multiple: z.boolean().default(false),
  })
  .refine((p) => new Set(p.options.map((o) => o.toLowerCase())).size === p.options.length, {
    message: 'Each answer can be there once',
  });
export type SendSupportPoll = z.input<typeof SupportPollSchema>;

/** What a member's message can be besides words: everything SampConnect itself brings. */
export const SupportExtraSchema = z.union([
  z.object({ kind: z.literal('sticker'), sticker: StickerMessageSchema }),
  z.object({ kind: z.literal('avatar'), avatarSticker: AvatarStickerMessageSchema }),
  z.object({ kind: z.literal('greeting'), card: GreetingCardSchema }),
]);
export type SupportExtra = z.infer<typeof SupportExtraSchema>;

export const SendSupportSchema = z
  .object({
    clientId: ClientId,
    text: words,
    fileId: FileId.nullish(),
    extra: SupportExtraSchema.nullish(),
    poll: SupportPollSchema.nullish(),
    /** The message this one answers. */
    replyTo: z.string().min(8).max(64).nullish(),
  })
  .refine((m) => m.text || m.fileId || m.extra || m.poll, 'Write something or add a file')
  .refine((m) => [m.fileId, m.extra, m.poll].filter(Boolean).length < 2, 'One thing at a time');
export type SendSupport = z.input<typeof SendSupportSchema>;

/** One reaction for each side; null takes it away. */
export const SupportReactionSchema = z.object({
  emoji: z
    .string()
    .min(1)
    .max(16)
    .regex(/\p{Extended_Pictographic}/u)
    .nullable(),
});
/** The numbers of the chosen answers, counted from 0. */
export const SupportVoteSchema = z.object({
  options: z.array(z.number().int().min(0).max(5)).max(6),
});

export interface SupportFile {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
}
export interface SupportPoll {
  question: string;
  options: string[];
  multiple: boolean;
  /** The numbers of the answers chosen by the side that was asked. */
  chosen: number[];
}
export interface SupportLink {
  url: string;
  label: string;
}
export interface SupportMessage {
  messageId: string;
  from: 'member' | 'team';
  text: string;
  file: SupportFile | null;
  at: string;
  extra?: SupportExtra;
  poll?: SupportPoll;
  /** A button under a message to everybody. */
  link?: SupportLink;
  /** What it answers; the start of its words. */
  replyTo?: { messageId: string; from: 'member' | 'team'; text: string };
  reactions?: { member?: string; team?: string };
}
/** What a message says in one line: in lists, quotes, and for the team where no drawing is shown. */
export function supportLine(m: Pick<SupportMessage, 'text' | 'file' | 'extra' | 'poll'>): string {
  const x = m.extra;
  const lead =
    x?.kind === 'sticker'
      ? stickerText(x.sticker.id)
      : x?.kind === 'avatar'
        ? avatarStickerText(x.avatarSticker.sticker, x.avatarSticker.words)
        : x?.kind === 'greeting'
          ? `💌 ${x.card.title}`
          : m.poll
            ? `📊 ${m.poll.question}`
            : '';
  return [lead, m.text].filter(Boolean).join(' · ') || (m.file ? `📎 ${m.file.name}` : '');
}
/** One chat in the member's list. It is there before anything was written. */
export interface SupportChat {
  panel: string;
  name: string;
  state: 'open' | 'closed';
  unread: number;
  last: { from: 'member' | 'team'; text: string; at: string } | null;
}
export interface SupportThread extends SupportChat {
  /** Oldest first. */
  messages: SupportMessage[];
  /** The team has read up to here. */
  seenAt: string | null;
  /** Ask again with this for the messages before. */
  before: string | null;
}

// ─── For MADP ────────────────────────────────────────────────────────────────

/** A question that waits longer than this is late. */
export const SUPPORT_LATE_HOURS = 24;
export const SUPPORT_FILTERS = ['waiting', 'late', 'open', 'closed', 'all'] as const;
/** An admin of MADP, by MADP's own id. */
const AdminId = z.string().trim().min(1).max(128);
export const SupportListSchema = z.object({
  /** `waiting`: the member wrote last and nobody has answered. */
  state: z.enum(SUPPORT_FILTERS).default('waiting'),
  /** Comma-separated panel ids; without it every panel. */
  panels: z.string().max(400).optional(),
  q: z.string().trim().max(80).optional(),
  /** Only the chats this admin takes care of; `none`: the ones nobody does. */
  assignedTo: AdminId.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export const SupportStateSchema = z
  .object({ state: z.enum(['open', 'closed']), assignedTo: AdminId.nullable() })
  .partial()
  .refine((p) => p.state || p.assignedTo !== undefined, 'Nothing to change');
export const SendTeamSupportSchema = z
  .object({
    clientId: ClientId,
    text: words,
    fileId: FileId.nullish(),
    poll: SupportPollSchema.nullish(),
    replyTo: z.string().min(8).max(64).nullish(),
    close: z.boolean().default(false),
  })
  .refine((m) => m.text || m.fileId || m.poll, 'Write something or add a file')
  .refine((m) => !(m.fileId && m.poll), 'One thing at a time');

export interface AdminSupportChat {
  chatId: string;
  panel: string;
  externalUserId: string;
  /** MADP's own person id. */
  personId: string;
  displayName: string;
  state: 'open' | 'closed';
  waiting: boolean;
  unread: number;
  last: SupportChat['last'];
  /** Since when the member waits for an answer, and whether that is too long. */
  waitingSince: string | null;
  late: boolean;
  assignedTo: string | null;
}
export interface AdminSupportPage {
  items: AdminSupportChat[];
  total: number;
  page: number;
  limit: number;
  counts: { waiting: number; late: number; open: number; closed: number };
}
export interface AdminSupportThread extends AdminSupportChat {
  /** `line` says it in words, also a sticker or a poll. */
  messages: (SupportMessage & { by: string | null; line: string })[];
  before: string | null;
  /** The member has read up to here. */
  seenAt: string | null;
}

// ─── To everybody ────────────────────────────────────────────────────────────

/**
 * One message of a panel's team to all its members, in the chat each of them has with that team
 * (docs/panel-network.md → To everybody). Chats it lands in don't wait for an answer.
 */
const BroadcastPanels = z
  .array(z.string().regex(/^[a-z][a-z0-9-]{1,23}$/))
  .min(1)
  .max(20)
  .transform((p) => [...new Set(p)].sort());
export const BroadcastAudienceSchema = z.object({ panels: BroadcastPanels });
export const SendBroadcastSchema = z
  .object({
    clientId: ClientId,
    panels: BroadcastPanels,
    text: words,
    fileId: FileId.nullish(),
    link: z
      .object({
        url: z.url({ protocol: /^https$/ }).max(500),
        label: z.string().trim().min(1).max(40).default('Open'),
      })
      .nullish(),
  })
  .refine((m) => m.text || m.fileId, 'Write something or add a file');
export type SendBroadcast = z.input<typeof SendBroadcastSchema>;
export const BroadcastListSchema = z.object({
  panels: z.string().max(400).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type SupportBroadcastStatus = 'sending' | 'sent' | 'withdrawing' | 'withdrawn';
export interface SupportBroadcast {
  broadcastId: string;
  panels: string[];
  text: string;
  file: SupportFile | null;
  link: SupportLink | null;
  status: SupportBroadcastStatus;
  /** Chats it was meant for when it was sent, and chats it is in by now. */
  total: number;
  reached: number;
  by: string;
  at: string;
  finishedAt: string | null;
  withdrawnAt: string | null;
}
export interface SupportBroadcastPage {
  items: SupportBroadcast[];
  total: number;
  page: number;
  limit: number;
}
export interface BroadcastAudience {
  total: number;
  panels: Record<string, number>;
}
