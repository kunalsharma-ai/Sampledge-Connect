import { z } from 'zod';
import type { RecordingKind } from './attachments.js';

/**
 * Storage quotas and Manage storage (docs/storage-quotas.md).
 *
 * SampConnect's console gives each super workspace a storage capacity (for example 1 GB). The
 * workspace owner, or a super admin they trusted with `storage.manage`, shares it out: one
 * amount for everyone, and a different amount for chosen people. Personal (SampConnect Network)
 * accounts get the console's personal default. Every upload is checked on the server against
 * both the person's share and what is left in the workspace. People see what uses their space
 * in Manage storage, download files or a chat export, then delete files to free it.
 *
 * Files live in a folder store on disk (or Nextcloud), one folder per workspace and person,
 * never as blobs in MongoDB.
 */

export const KB = 1024;
export const MB = 1024 * KB;
export const GB = 1024 * MB;

export const STORAGE_KINDS = [
  'photos',
  'videos',
  'audio',
  'voice',
  'documents',
  'recordings',
  'status',
  'posts',
  'other',
] as const;
export type StorageKind = (typeof STORAGE_KINDS)[number];
export const StorageKindSchema = z.enum(STORAGE_KINDS);

export const STORAGE_KIND_INFO: Record<StorageKind, { label: string; folder: string }> = {
  photos: { label: 'Photos', folder: 'Photos' },
  videos: { label: 'Videos', folder: 'Videos' },
  audio: { label: 'Audio', folder: 'Audio' },
  voice: { label: 'Voice messages', folder: 'Voice notes' },
  documents: { label: 'Documents', folder: 'Documents' },
  recordings: { label: 'Recordings', folder: 'Recordings' },
  status: { label: 'Status', folder: 'Status' },
  posts: { label: 'Posts', folder: 'Posts' },
  other: { label: 'Other files', folder: 'Other' },
};

const DOC_TYPES =
  /^(application\/(pdf|msword|rtf|vnd\.(openxmlformats-officedocument|ms-|oasis\.opendocument)[\w.+-]*|json|xml|csv|zip|x-7z-compressed|x-rar-compressed|gzip)|text\/)/;

/** Which Manage storage group (and which folder on disk) a file belongs to. */
export function storageKindOf(f: {
  mimeType: string;
  recording?: RecordingKind | null;
  conversationId?: string | null;
}): StorageKind {
  const scope = f.conversationId ?? '';
  if (scope.startsWith('status:')) return 'status';
  if (scope.startsWith('post:')) return 'posts';
  if (f.recording === 'voice') return 'voice';
  if (f.recording) return 'recordings';
  const m = f.mimeType.toLowerCase();
  if (m.startsWith('image/')) return 'photos';
  if (m.startsWith('video/')) return 'videos';
  if (m.startsWith('audio/')) return 'audio';
  if (DOC_TYPES.test(m)) return 'documents';
  return 'other';
}

/** "1.4 GB", "820 MB", "12 KB". */
export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return 'Unlimited';
  if (n < KB) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / KB;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** Below this share of a limit used, nothing is shown; above it, a warning; at 100%, full. */
export const STORAGE_WARN_PERCENT = 80;
export type StorageLevel = 'ok' | 'near' | 'full';
export function storageLevel(used: number, limit: number | null): StorageLevel {
  if (limit === null) return 'ok';
  if (used >= limit) return 'full';
  return used >= (limit * STORAGE_WARN_PERCENT) / 100 ? 'near' : 'ok';
}

// ─── console ──────────────────────────────────────────────────────────────

/** Console → Storage defaults. null = no limit. */
export interface StorageDefaults {
  /** Capacity of a workspace that has no capacity of its own. */
  workspaceBytes: number | null;
  /** Each personal (SampConnect Network) account. */
  personalBytes: number | null;
}
export const DEFAULT_STORAGE_DEFAULTS: StorageDefaults = {
  workspaceBytes: 1 * GB,
  personalBytes: 1 * GB,
};
/** Up to 100 TB. */
const Bytes = z
  .number()
  .int()
  .min(0)
  .max(100 * 1024 * GB);
export const StorageDefaultsSchema = z.object({
  workspaceBytes: Bytes.nullable(),
  personalBytes: Bytes.nullable(),
});

/** PUT /v1/platform/orgs/:tenantId/storage. `useDefault` follows the console default. */
export const SetWorkspaceCapacitySchema = z.object({
  capacityBytes: Bytes.nullable(),
  useDefault: z.boolean().default(false),
});
export type SetWorkspaceCapacityRequest = z.input<typeof SetWorkspaceCapacitySchema>;

export interface WorkspaceCapacity {
  /** What the workspace may store in total. null = no limit. */
  capacityBytes: number | null;
  /** `workspace`: set for this workspace; `default`: the console default. */
  source: 'workspace' | 'default';
  usedBytes: number;
  files: number;
  /** What the owner has given out to members so far. */
  allocatedBytes: number;
  members: number;
}

// ─── workspace owner ──────────────────────────────────────────────────────

export const STORAGE_RETENTION_MIN_DAYS = 7;
export const StorageRetentionSchema = z.object({
  enabled: z.boolean(),
  /** Delete files older than this many days. */
  days: z.number().int().min(STORAGE_RETENTION_MIN_DAYS).max(3650),
  /** Which kinds of file. Empty = every kind. */
  kinds: z.array(StorageKindSchema).max(STORAGE_KINDS.length).default([]),
});
export type StorageRetention = z.infer<typeof StorageRetentionSchema>;
export const DEFAULT_STORAGE_RETENTION: StorageRetention = { enabled: false, days: 365, kinds: [] };

/** PUT /v1/admin/storage/policy */
export const StoragePolicySchema = z.object({
  /** Every member's share unless they have their own. null = no per-person limit (shared pool). */
  memberDefaultBytes: Bytes.nullable(),
  retention: StorageRetentionSchema,
});
export type StoragePolicyRequest = z.input<typeof StoragePolicySchema>;

/** PUT /v1/admin/storage/members/:userId. null = back to the default share. */
export const SetMemberStorageSchema = z.object({ bytes: Bytes.nullable() });

export interface StorageMemberRow {
  userId: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  role: string;
  status: 'active' | 'deactivated';
  usedBytes: number;
  files: number;
  /** Their own share, if the owner gave them one. */
  allocationBytes: number | null;
  /** What applies to them: own share, else the default share, else null (shared pool). */
  limitBytes: number | null;
  level: StorageLevel;
}

export interface KindUsage {
  kind: StorageKind;
  bytes: number;
  files: number;
}

/** GET /v1/admin/storage */
export interface AdminStorage {
  capacity: WorkspaceCapacity;
  memberDefaultBytes: number | null;
  retention: StorageRetention;
  /** Capacity minus what is given out (null when there is no capacity). */
  unallocatedBytes: number | null;
  byKind: KindUsage[];
  members: StorageMemberRow[];
  /** Whether a legal hold keeps some files from being deleted by retention. */
  holdActive: boolean;
}

// ─── everyone ─────────────────────────────────────────────────────────────

export interface MyQuota {
  /** null = no limit for you (only the workspace capacity applies). */
  limitBytes: number | null;
  usedBytes: number;
  /** Uploads in progress, reserved until they finish or expire. */
  pendingBytes: number;
  files: number;
  /** `member`: your own share; `default`: the workspace's share for everyone; `personal`:
   *  SampConnect's personal-account size; `none`: no per-person limit. */
  source: 'member' | 'default' | 'personal' | 'none';
  level: StorageLevel;
}

export interface ChatUsage {
  /** A conversation id, or `status:…` / `post:…` for status and post media. */
  conversationId: string;
  title: string;
  kind: 'dm' | 'group' | 'channel' | 'status' | 'posts' | 'other';
  bytes: number;
  files: number;
}

/** GET /v1/storage/me */
export interface MyStorage {
  account: 'workspace' | 'personal';
  me: MyQuota;
  /** The workspace pool (work accounts). */
  workspace: {
    name: string;
    capacityBytes: number | null;
    usedBytes: number;
    level: StorageLevel;
  } | null;
  /** What is actually stopping uploads, if anything. */
  blockedBy: 'me' | 'workspace' | null;
  byKind: KindUsage[];
  byChat: ChatUsage[];
  retention: StorageRetention | null;
  /** Where files are kept (shown so people know it isn't the database). */
  store: 'disk' | 'nextcloud' | 'database';
}

export const STORAGE_FILE_SORTS = ['largest', 'oldest', 'newest'] as const;
export type StorageFileSort = (typeof STORAGE_FILE_SORTS)[number];

export interface StorageFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  kind: StorageKind;
  sizeBytes: number;
  createdAt: string;
  conversationId: string;
  chatTitle: string;
  /** Kept by a legal hold: it can be downloaded but not deleted. */
  held: boolean;
  /** Small preview for photos (signed link). */
  thumbUrl: string | null;
}

/** GET /v1/storage/me/files */
export interface StorageFilePage {
  items: StorageFile[];
  /** Offset for the next page, or null. */
  next: number | null;
  total: number;
  totalBytes: number;
}

/** What to delete or download: exact files, or everything matching a filter. */
export const StorageSelectionSchema = z
  .object({
    attachmentIds: z
      .array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/))
      .max(2000)
      .optional(),
    conversationId: z.string().min(1).max(120).optional(),
    kinds: z.array(StorageKindSchema).max(STORAGE_KINDS.length).optional(),
    /** Only files at least this many days old. */
    olderThanDays: z.number().int().min(0).max(36500).optional(),
    /** Only files at least this big. */
    minBytes: z.number().int().min(0).optional(),
  })
  .refine(
    (v) =>
      !!v.attachmentIds?.length ||
      !!v.conversationId ||
      !!v.kinds?.length ||
      v.olderThanDays !== undefined ||
      v.minBytes !== undefined,
    { message: 'Choose files, a chat, a type or an age' },
  );
export type StorageSelection = z.input<typeof StorageSelectionSchema>;

/** POST /v1/storage/me/clear */
export const ClearStorageSchema = z.object({
  selection: StorageSelectionSchema,
  /** true: only count what would go (for the confirmation). */
  dryRun: z.boolean().default(false),
});
export type ClearStorageRequest = z.input<typeof ClearStorageSchema>;

export interface ClearStorageResult {
  /** Files that will be (dry run) or were deleted. */
  files: number;
  bytes: number;
  /** Files a legal hold keeps; they stay. */
  held: number;
  dryRun: boolean;
  me: MyQuota;
}

/** POST /v1/storage/me/export: one ZIP link (files, or a chat with its messages and media). */
export const StorageExportSchema = z.object({
  selection: StorageSelectionSchema.optional(),
  /** Export this chat: chat.txt plus its media (like WhatsApp's Export chat). */
  chatId: z.string().min(1).max(120).optional(),
  /** With chatId: include media files (otherwise just the messages). */
  includeMedia: z.boolean().default(true),
  /** Viewer's time zone for chat.txt. */
  tz: z.string().max(64).optional(),
});
export type StorageExportRequest = z.input<typeof StorageExportSchema>;

export interface StorageExportLink {
  url: string;
  expiresAt: string;
  files: number;
  bytes: number;
  fileName: string;
}

/** A clear message for an upload that would go over a limit. */
export function storageFullMessage(
  scope: 'me' | 'workspace' | 'personal',
  limit: number,
  used: number,
  needed?: number,
): string {
  const free = Math.max(0, limit - used);
  // Nearly full: "full". Otherwise the file is simply bigger than what is left.
  const head =
    needed !== undefined && free >= limit * 0.05
      ? `This file (${formatBytes(needed)}) needs more space than is left: ${formatBytes(free)} free of ${formatBytes(limit)}.`
      : scope === 'workspace'
        ? `Your workspace has used ${formatBytes(used)} of its ${formatBytes(limit)}.`
        : `Your storage is full (${formatBytes(used)} of ${formatBytes(limit)}).`;
  if (scope === 'workspace')
    return `${head} Free up space in Manage storage, or ask your workspace owner to get more storage from SampConnect.`;
  if (scope === 'personal')
    return `${head} Open Manage storage to download and delete files you no longer need.`;
  return `${head} Open Manage storage to download and delete files, or ask your workspace admin for more space.`;
}
