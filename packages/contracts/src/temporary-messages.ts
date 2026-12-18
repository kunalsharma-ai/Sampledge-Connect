/**
 * Temporary messages (Snapchat-style view limits, docs/temporary-messages.md).
 *
 * The sender picks how a message (text, photo, video, audio, voice note, document or any other
 * file) may be seen: view once, a number of views, a few seconds per opening, or until a time
 * runs out. Every limit is enforced by the server:
 *
 * - Everywhere a temporary message is listed (sync, history, live events, search, bookmarks) it is
 *   **sealed**: no text and no files, only `metadata.temporary` (what it is and its limits).
 * - The content comes only from `POST /v1/messages/:id/view`, which counts the view, opens a
 *   viewing session and answers file links that work only while that session is open.
 * - When the time is up, or every recipient used every view, the server erases the text and files
 *   (the bubble stays as "Opened" / "Expired").
 *
 * Screenshots and screen recording can't be prevented on every device, so apps never promise that.
 */
import { z } from 'zod';
import type { Attachment } from './attachments.js';
import type { Message } from './messages.js';

export const TEMPORARY_MODES = ['once', 'limited', 'timed', 'expiring'] as const;
export type TemporaryMode = (typeof TEMPORARY_MODES)[number];

export const TEMPORARY_MAX_VIEWS = 10;
export const TEMPORARY_VIEW_SECONDS_MIN = 3;
export const TEMPORARY_VIEW_SECONDS_MAX = 300;
export const TEMPORARY_EXPIRES_MIN_SECONDS = 60;
export const TEMPORARY_EXPIRES_MAX_SECONDS = 30 * 86_400;
/** Unopened view-limited content is erased after this unless the sender picked a shorter time. */
export const TEMPORARY_DEFAULT_EXPIRES_SECONDS = 30 * 86_400;
/** Longest a viewing session lasts when the sender set no seconds (the viewer stays open). */
export const TEMPORARY_SESSION_MAX_SECONDS = 10 * 60;

/** Offered in apps for "Timed view" (seconds a recipient sees it per opening). */
export const TEMPORARY_VIEW_SECONDS_PRESETS = [3, 5, 10, 15, 30, 60] as const;
/** Offered in apps for "Expires after". */
export const TEMPORARY_EXPIRY_PRESETS: { seconds: number; label: string }[] = [
  { seconds: 5 * 60, label: '5 minutes' },
  { seconds: 3600, label: '1 hour' },
  { seconds: 6 * 3600, label: '6 hours' },
  { seconds: 86_400, label: '24 hours' },
  { seconds: 7 * 86_400, label: '7 days' },
  { seconds: 30 * 86_400, label: '30 days' },
];

export const TEMPORARY_MODE_INFO: Record<TemporaryMode, { label: string; description: string }> = {
  once: { label: 'View once', description: 'They can open it one time, then it’s gone.' },
  limited: { label: 'Limited views', description: 'You choose how many times they can open it.' },
  timed: {
    label: 'Timed view',
    description: 'Each opening lasts the seconds you choose, with a countdown.',
  },
  expiring: {
    label: 'Expires after',
    description: 'They can open it as often as they like until the time runs out.',
  },
};

/** What the sender chooses (`temporary` on POST /v1/conversations/:id/messages). */
export const TemporaryOptionsSchema = z
  .object({
    mode: z.enum(TEMPORARY_MODES),
    /** limited: 2-10. timed: 1-10 openings (default 1). Ignored for once (1) and expiring. */
    maxViews: z.number().int().min(1).max(TEMPORARY_MAX_VIEWS).nullable().default(null),
    /** timed: seconds per opening. */
    viewSeconds: z
      .number()
      .int()
      .min(TEMPORARY_VIEW_SECONDS_MIN)
      .max(TEMPORARY_VIEW_SECONDS_MAX)
      .nullable()
      .default(null),
    /** expiring: required. Other modes: optional (unopened content is erased then). */
    expiresInSeconds: z
      .number()
      .int()
      .min(TEMPORARY_EXPIRES_MIN_SECONDS)
      .max(TEMPORARY_EXPIRES_MAX_SECONDS)
      .nullable()
      .default(null),
    /** One extra opening after the views run out (Snapchat's replay). */
    allowReplay: z.boolean().default(false),
    /** Recipients may download the files. */
    allowDownload: z.boolean().default(false),
    /** Recipients may forward it (the forward is an ordinary message). */
    allowForward: z.boolean().default(false),
    /** Recipients may keep it in the chat (no more view limit for them) and save it. */
    allowSave: z.boolean().default(false),
  })
  .superRefine((o, ctx) => {
    if (o.mode === 'limited' && (o.maxViews === null || o.maxViews < 2))
      ctx.addIssue({ code: 'custom', path: ['maxViews'], message: 'Choose 2 to 10 views' });
    if (o.mode === 'timed' && o.viewSeconds === null)
      ctx.addIssue({ code: 'custom', path: ['viewSeconds'], message: 'Choose how many seconds' });
    if (o.mode === 'expiring' && o.expiresInSeconds === null)
      ctx.addIssue({
        code: 'custom',
        path: ['expiresInSeconds'],
        message: 'Choose when it expires',
      });
  });
export type TemporaryOptions = z.input<typeof TemporaryOptionsSchema>;

/** Views allowed per recipient, replay included; null = no limit (expiring). */
export function allowedViews(o: {
  mode: TemporaryMode;
  maxViews: number | null;
  allowReplay: boolean;
}): number | null {
  if (o.mode === 'expiring') return null;
  const base = o.mode === 'once' ? 1 : (o.maxViews ?? 1);
  return base + (o.allowReplay ? 1 : 0);
}

export type TemporaryContentKind = 'text' | 'image' | 'video' | 'audio' | 'voice' | 'document';

/** One recipient's viewing record (public: the sender and the chat see who opened it). */
export interface TemporaryViewRecord {
  userId: string;
  count: number;
  firstAt: string;
  lastAt: string;
  /** They kept it (sender allowed saving): no more view limit for them. */
  kept?: boolean;
}

/** `metadata.temporary` on a message: what it is and its limits, never the content. */
export interface TemporaryInfo {
  mode: TemporaryMode;
  /** Openings allowed per recipient (replay included); null = unlimited until it expires. */
  views: number | null;
  viewSeconds: number | null;
  allowReplay: boolean;
  allowDownload: boolean;
  allowForward: boolean;
  allowSave: boolean;
  /** What is inside (for the sealed bubble: "Photo", "Video", "Voice message"...). */
  kind: TemporaryContentKind;
  files: number;
  hasText: boolean;
  viewers: TemporaryViewRecord[];
  /** Set once the content is erased: why. The bubble stays, the content is gone. */
  ended?: { reason: 'viewed' | 'expired'; at: string };
}

export function temporaryOf(m: Pick<Message, 'metadata'>): TemporaryInfo | null {
  const v = m.metadata?.temporary;
  return v && typeof v === 'object' && 'mode' in (v as object) ? (v as TemporaryInfo) : null;
}

/** A file in an opened temporary message, with links that work only during the session. */
export interface TemporaryFile extends Attachment {
  url: string;
  /** Only when the sender allowed downloads (always for the sender). */
  downloadUrl: string | null;
}

/** What POST /v1/messages/:id/view answers. */
export interface TemporaryView {
  messageId: string;
  text: string;
  mentions: string[];
  files: TemporaryFile[];
  /** The session closes then (file links stop working); the app closes the viewer. */
  sessionEndsAt: string;
  /** Countdown seconds for timed views; null = open until closed. */
  viewSeconds: number | null;
  /** Openings used by the caller (0 for the sender). */
  used: number;
  /** Openings left after this one; null = unlimited. */
  left: number | null;
  kept: boolean;
  /** The caller can keep it (sender allowed it, they are a recipient, not kept yet). */
  canKeep: boolean;
  /** The message as everyone now sees it (view counts updated). */
  message: Message;
}

/** For the sealed bubble: "Photo", "Video", "Voice message", "Message"... */
export const TEMPORARY_KIND_LABEL: Record<TemporaryContentKind, string> = {
  text: 'Message',
  image: 'Photo',
  video: 'Video',
  audio: 'Audio',
  voice: 'Voice message',
  document: 'Document',
};

/** "View once photo", "Timed video (10s)", "Photo · 3 views"... for previews and pushes. */
export function temporaryLabel(t: Pick<TemporaryInfo, 'mode' | 'kind' | 'views' | 'viewSeconds'>) {
  const what = TEMPORARY_KIND_LABEL[t.kind].toLowerCase();
  if (t.mode === 'once') return `View once ${what}`;
  if (t.mode === 'timed') return `Timed ${what} (${t.viewSeconds ?? 0}s)`;
  if (t.mode === 'limited') return `${TEMPORARY_KIND_LABEL[t.kind]} · ${t.views ?? 0} views`;
  return `Temporary ${what}`;
}

export function temporaryKindOf(
  files: readonly { mimeType: string; recording?: string | null }[],
): TemporaryContentKind {
  const f = files[0];
  if (!f) return 'text';
  if (f.recording === 'voice') return 'voice';
  if (f.mimeType.startsWith('image/')) return 'image';
  if (f.mimeType.startsWith('video/')) return 'video';
  if (f.mimeType.startsWith('audio/')) return 'audio';
  return 'document';
}

/** The caller's own record, and openings left for them (null = unlimited). */
export function myTemporaryState(
  t: TemporaryInfo,
  me: string,
): { used: number; left: number | null; kept: boolean } {
  const r = t.viewers.find((v) => v.userId === me);
  const used = r?.count ?? 0;
  const kept = !!r?.kept;
  return { used, kept, left: kept || t.views === null ? null : Math.max(0, t.views - used) };
}

/** What an unsent temporary message shows on the sender's device until the server confirms it. */
export function pendingTemporaryInfo(
  options: TemporaryOptions,
  text: string,
  files: readonly { mimeType: string; recording?: string | null }[],
): TemporaryInfo {
  const o = TemporaryOptionsSchema.parse(options);
  return {
    mode: o.mode,
    views: allowedViews(o),
    viewSeconds: o.mode === 'timed' ? o.viewSeconds : null,
    allowReplay: o.mode === 'expiring' ? false : o.allowReplay,
    allowDownload: o.allowDownload,
    allowForward: o.allowForward,
    allowSave: o.allowSave,
    kind: temporaryKindOf(files),
    files: files.length,
    hasText: text.trim().length > 0,
    viewers: [],
  };
}
