import { z } from 'zod';
import { extensionOf } from './file-sharing.js';

/**
 * The chat every member of MADP's panels has with their panel's team (docs/panel-network.md →
 * Support chat): "T2O Support Team" and so on. The team answers in MADP, under the team's name.
 * It needs no connection and is open to teens and to people who have not joined yet.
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

export const SendSupportSchema = z
  .object({
    /** Made by the sender: the same message sent twice arrives once. */
    clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    text: z.string().trim().max(PANEL_SUPPORT_TEXT_MAX).default(''),
    fileId: z.string().min(8).max(64).nullish(),
  })
  .refine((m) => m.text || m.fileId, 'Write something or add a file');
export type SendSupport = z.input<typeof SendSupportSchema>;

export interface SupportFile {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
}
export interface SupportMessage {
  messageId: string;
  from: 'member' | 'team';
  text: string;
  file: SupportFile | null;
  at: string;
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

export const SUPPORT_FILTERS = ['waiting', 'open', 'closed', 'all'] as const;
export const SupportListSchema = z.object({
  /** `waiting`: the member wrote last and nobody has answered. */
  state: z.enum(SUPPORT_FILTERS).default('waiting'),
  /** Comma-separated panel ids; without it every panel. */
  panels: z.string().max(400).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export const SupportStateSchema = z.object({ state: z.enum(['open', 'closed']) });
export const SendTeamSupportSchema = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  text: z.string().trim().min(1).max(PANEL_SUPPORT_TEXT_MAX),
  close: z.boolean().default(false),
});

export interface AdminSupportChat {
  chatId: string;
  panel: string;
  externalUserId: string;
  /** MADP's own person id. */
  personId: string;
  displayName: string;
  audience: 'adult' | 'teen';
  state: 'open' | 'closed';
  waiting: boolean;
  unread: number;
  last: SupportChat['last'];
}
export interface AdminSupportPage {
  items: AdminSupportChat[];
  total: number;
  page: number;
  limit: number;
  counts: { waiting: number; open: number; closed: number };
}
export interface AdminSupportThread extends AdminSupportChat {
  messages: (SupportMessage & { by: string | null })[];
  before: string | null;
  /** The member has read up to here. */
  seenAt: string | null;
}
