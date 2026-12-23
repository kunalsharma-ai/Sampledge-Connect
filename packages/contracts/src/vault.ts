import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import { FileKindSchema, type FileItem, type FileKind } from './files.js';

/**
 * Vault (docs/vault.md): one place for a person's documents. It holds files they upload into it
 * and lists, by reference, every file sent and received in their chats. Folders, favourites,
 * tags and Trash are the person's own: nobody else sees them, admins included, and filing a chat
 * file never copies its bytes.
 */

/** Attachments uploaded into the Vault carry this scope in place of a conversation id. */
export const vaultScope = (userId: string) => `vault:${userId}`;
export const isVaultScope = (conversationId: string) => conversationId.startsWith('vault:');

export const VAULT_VIEWS = [
  'all',
  'mine',
  'received',
  'sent',
  'favourites',
  'recent',
  'trash',
] as const;
export const VaultViewSchema = z.enum(VAULT_VIEWS);
export type VaultView = z.infer<typeof VaultViewSchema>;

export const VAULT_SORTS = ['newest', 'oldest', 'name', 'largest'] as const;
export const VaultSortSchema = z.enum(VAULT_SORTS);
export type VaultSort = z.infer<typeof VaultSortSchema>;

export const VAULT_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#64748B',
] as const;

export const VAULT_MAX_FOLDERS = 1000;
export const VAULT_MAX_DEPTH = 8;
export const VAULT_MAX_TAGS = 10;
/** A document that runs out is announced this many days before, and again on the day. */
export const VAULT_EXPIRY_NOTICE_DAYS = 7;

const Name = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(120)
  // Folder names become folders in backup ZIPs.
  .refine((s) => !/[\\/]/.test(s) && s !== '.' && s !== '..', 'A name can’t contain / or \\');
const Day = z.iso.date();
const Tag = z.string().trim().min(1).max(30);

export interface VaultFolder {
  folderId: string;
  parentId: string | null;
  name: string;
  color: string;
  /** Files directly inside. */
  files: number;
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
}

/** GET /v1/vault/files */
export const VaultFilesQuerySchema = z.object({
  view: VaultViewSchema.default('all'),
  /** A folder id, or `none` for files that are in no folder. */
  folder: z.union([ServerIdSchema, z.literal('none')]).optional(),
  q: z.string().trim().max(200).optional(),
  kind: FileKindSchema.optional(),
  from: ServerIdSchema.optional(),
  in: ServerIdSchema.optional(),
  tag: Tag.optional(),
  /** Whole days, inclusive, in the person's time zone (`tzOffset` minutes, as in JS). */
  since: Day.optional(),
  until: Day.optional(),
  tzOffset: z.coerce.number().int().min(-900).max(900).default(0),
  sort: VaultSortSchema.default('newest'),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(48),
});
export type VaultFilesQuery = z.input<typeof VaultFilesQuerySchema>;

export interface VaultFile extends Omit<FileItem, 'kind'> {
  kind: FileKind;
  /** `vault`: uploaded here; `sent` / `received`: from a chat. */
  source: 'vault' | 'sent' | 'received';
  /** Who sent it (chat files). */
  senderName: string;
  /** The chat it came in; null for files uploaded to the Vault. */
  chatTitle: string | null;
  folderId: string | null;
  favourite: boolean;
  tags: string[];
  /** The document's own end date (a contract, an ID), YYYY-MM-DD. */
  expiresOn: string | null;
  openedAt: string | null;
  trashedAt: string | null;
  /** Signed preview link for pictures. */
  thumbUrl: string | null;
}

export interface VaultFilePage {
  items: VaultFile[];
  next: number | null;
  total: number;
}

/** GET /v1/vault */
export interface VaultOverview {
  counts: Record<VaultView, number>;
  byKind: Record<FileKind, number>;
  folders: VaultFolder[];
  /** Folders in Trash that were deleted themselves (not what went with them). */
  trashedFolders: VaultFolder[];
  recent: VaultFile[];
  /** Documents past their end date or within the notice period. */
  expiring: VaultFile[];
  tags: string[];
  backup: VaultBackup;
}

export interface VaultBackup {
  /** Remind me every N days; 0 = never. */
  everyDays: number;
  /** When a whole-Vault download last finished. */
  lastAt: string | null;
  due: boolean;
}
export const VAULT_BACKUP_DAYS = [0, 7, 30, 90] as const;
export const VaultPrefsSchema = z.object({
  everyDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.literal(90)]),
});

/** POST /v1/vault/folders */
export const CreateVaultFolderSchema = z.object({
  name: Name,
  color: z.enum(VAULT_COLORS).default(VAULT_COLORS[0]),
  parentId: ServerIdSchema.nullable().default(null),
});
export type CreateVaultFolderRequest = z.input<typeof CreateVaultFolderSchema>;
/** PATCH /v1/vault/folders/:id (rename, recolour, move). */
export const UpdateVaultFolderSchema = z.object({
  name: Name.optional(),
  color: z.enum(VAULT_COLORS).optional(),
  parentId: ServerIdSchema.nullable().optional(),
});
export type UpdateVaultFolderRequest = z.input<typeof UpdateVaultFolderSchema>;
/** POST /v1/vault/folders/:id/copy */
export const CopyVaultFolderSchema = z.object({ parentId: ServerIdSchema.nullable() });

/** POST /v1/vault/uploads: a ticket; the bytes and `complete` use the usual upload routes. */
export const VaultUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(200),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  folderId: ServerIdSchema.nullable().default(null),
});
export type VaultUploadRequest = z.input<typeof VaultUploadSchema>;

/** PATCH /v1/vault/files/:id. Renaming works for files uploaded to the Vault only. */
export const UpdateVaultFileSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine((s) => !/[\\/]/.test(s), 'A name can’t contain / or \\')
    .optional(),
  favourite: z.boolean().optional(),
  tags: z.array(Tag).max(VAULT_MAX_TAGS).optional(),
  expiresOn: Day.nullable().optional(),
});
export type UpdateVaultFileRequest = z.input<typeof UpdateVaultFileSchema>;

const Ids = z.array(ServerIdSchema).min(1).max(200);
/** POST /v1/vault/files/move and /copy */
export const PlaceVaultFilesSchema = z.object({
  attachmentIds: Ids,
  folderId: ServerIdSchema.nullable(),
});
/** POST /v1/vault/files/trash and /restore */
export const VaultFileIdsSchema = z.object({ attachmentIds: Ids });
/** POST /v1/vault/files/favourite */
export const FavouriteVaultFilesSchema = z.object({ attachmentIds: Ids, favourite: z.boolean() });
/** POST /v1/vault/files/delete: for good, and only what is already in Trash. */
export const DeleteVaultFilesSchema = z.object({
  /** Omitted: everything in Trash. */
  attachmentIds: Ids.optional(),
  dryRun: z.boolean().default(false),
});

export interface VaultDeleteResult {
  files: number;
  bytes: number;
  /** Kept by a legal hold. */
  held: number;
  /** Chat files: they stay in their chat, so there is nothing to erase. */
  inChats: number;
  dryRun: boolean;
}

export type VaultAction =
  | 'uploaded'
  | 'renamed'
  | 'moved'
  | 'copied'
  | 'trashed'
  | 'restored'
  | 'deleted'
  | 'shared'
  | 'expiry';
export interface VaultActivity {
  action: VaultAction;
  at: string;
  detail: string | null;
}
/** GET /v1/vault/files/:id */
export interface VaultFileDetails extends VaultFile {
  activity: VaultActivity[];
  /** Other files in your Vault with exactly the same content. */
  duplicates: { attachmentId: string; fileName: string; createdAt: string }[];
}

/** GET /v1/vault/duplicates */
export interface VaultDuplicates {
  groups: { sizeBytes: number; files: VaultFile[] }[];
  /** What removing all but one of each would free. */
  wastedBytes: number;
}

/** POST /v1/vault/backup: the whole Vault as one or more ZIPs, in your folders. */
export interface VaultBackupLinks {
  parts: { url: string; fileName: string; files: number; bytes: number }[];
  files: number;
  bytes: number;
}

/** `vault:changed`: refetch what is shown. */
export interface VaultChangedEvent {
  scope: 'files' | 'folders' | 'prefs';
}

/** Where a document stands against its end date. `today` is YYYY-MM-DD. */
export function vaultExpiryState(
  expiresOn: string | null,
  today: string,
): 'none' | 'ok' | 'soon' | 'expired' {
  if (!expiresOn) return 'none';
  if (expiresOn < today) return 'expired';
  const days = (Date.parse(expiresOn) - Date.parse(today)) / 86_400_000;
  return days <= VAULT_EXPIRY_NOTICE_DAYS ? 'soon' : 'ok';
}

/** "Clients / Acme / 2026" for a folder; stops at a missing or repeated parent. */
export function vaultPath(
  folderId: string | null,
  folders: Pick<VaultFolder, 'folderId' | 'parentId' | 'name'>[],
): string[] {
  const byId = new Map(folders.map((f) => [f.folderId, f]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (let id = folderId; id && !seen.has(id);) {
    seen.add(id);
    const f = byId.get(id);
    if (!f) break;
    out.unshift(f.name);
    id = f.parentId;
  }
  return out;
}
