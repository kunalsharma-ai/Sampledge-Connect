import { z } from 'zod';
import {
  BLOCKED_EXTENSIONS,
  MAX_ATTACHMENT_BYTES,
  MAX_UPLOAD_CEILING_BYTES,
} from './attachments.js';

/**
 * File sharing rules for chats (docs/file-sharing.md): how big a file may be, which kinds of
 * files people may share, and how uploaded files are checked. The workspace owner (or a super
 * admin with storage.manage) sets them in Settings → Storage → File sharing rules. The server
 * enforces them; the apps read them to warn before a byte is sent.
 */

/** Files are sent in pieces of this size, so a dropped connection resumes instead of restarting. */
export const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
/** A paused or interrupted upload can be resumed for this long after its last piece. */
export const RESUMABLE_UPLOAD_TTL_SECONDS = 24 * 60 * 60;

export const FILE_GROUPS = ['documents', 'images', 'videos', 'audio', 'archives', 'other'] as const;
export type FileGroup = (typeof FILE_GROUPS)[number];

export const FILE_GROUP_INFO: Record<FileGroup, { label: string; examples: string }> = {
  documents: { label: 'Documents', examples: 'PDF, Word, Excel, PowerPoint, TXT, CSV' },
  images: { label: 'Images', examples: 'JPG, PNG, WEBP, GIF, HEIC' },
  videos: { label: 'Videos', examples: 'MP4, MOV, WEBM, MKV' },
  audio: { label: 'Audio', examples: 'MP3, M4A, WAV, OGG, voice recordings' },
  archives: { label: 'Archives', examples: 'ZIP, RAR, 7Z, TAR, GZ' },
  other: { label: 'Other files', examples: 'Anything else that is not blocked' },
};

const GROUP_EXTENSIONS: Record<Exclude<FileGroup, 'other'>, readonly string[]> = {
  documents: [
    'pdf',
    'doc',
    'docx',
    'xls',
    'xlsx',
    'xlsm',
    'ppt',
    'pptx',
    'txt',
    'csv',
    'tsv',
    'md',
    'rtf',
    'odt',
    'ods',
    'odp',
    'pages',
    'numbers',
    'key',
    'json',
    'xml',
  ],
  images: [
    'jpg',
    'jpeg',
    'png',
    'webp',
    'gif',
    'avif',
    'heic',
    'heif',
    'bmp',
    'tif',
    'tiff',
    'svg',
  ],
  videos: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', '3gp', 'wmv'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'amr', 'weba'],
  archives: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'],
};

/** The lower-case extension of a file name, without the dot ('' when there is none). */
export function extensionOf(fileName: string): string {
  const i = fileName.lastIndexOf('.');
  return i > 0 && i < fileName.length - 1 ? fileName.slice(i + 1).toLowerCase() : '';
}

/** Which group a file belongs to, by its extension first and its type second. */
export function fileGroupOf(fileName: string, mimeType = ''): FileGroup {
  const ext = extensionOf(fileName);
  for (const g of FILE_GROUPS) {
    if (g !== 'other' && GROUP_EXTENSIONS[g].includes(ext)) return g;
  }
  const m = mimeType.toLowerCase();
  if (m.startsWith('image/')) return 'images';
  if (m.startsWith('video/')) return 'videos';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf' || m.startsWith('text/')) return 'documents';
  if (/zip|compressed|x-tar|x-7z|x-rar/.test(m)) return 'archives';
  return 'other';
}

const Extension = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => s.replace(/^\.+/, ''))
  .pipe(z.string().regex(/^[a-z0-9]{1,12}$/, 'Use extensions like "iso" or "psd"'));

export const SCANNER_MODES = ['basic', 'clamav'] as const;
export type ScannerMode = (typeof SCANNER_MODES)[number];

export const FileScannerSchema = z.object({
  /**
   * basic: built-in checks (the file's real content must match its name, programs and scripts
   * are refused whatever they are called). clamav: the basic checks plus your own ClamAV server.
   */
  mode: z.enum(SCANNER_MODES).default('basic'),
  /** ClamAV (clamd) address on your own network, e.g. `clamav` or `10.0.0.5`. */
  host: z.string().trim().max(253).default(''),
  port: z.number().int().min(1).max(65535).default(3310),
  /** What happens when the ClamAV server can't be reached: let the file through or refuse it. */
  onUnavailable: z.enum(['allow', 'block']).default('allow'),
});
export type FileScanner = z.infer<typeof FileScannerSchema>;

export const FileSharingPolicySchema = z.object({
  /** Largest file in MB (1 to 2000). */
  maxFileMb: z
    .number()
    .int()
    .min(1)
    .max(MAX_UPLOAD_CEILING_BYTES / 1024 / 1024)
    .default(MAX_ATTACHMENT_BYTES / 1024 / 1024),
  /** Kinds of files people may share. Programs and scripts are always refused. */
  allowed: z
    .object({
      documents: z.boolean().default(true),
      images: z.boolean().default(true),
      videos: z.boolean().default(true),
      audio: z.boolean().default(true),
      archives: z.boolean().default(true),
      other: z.boolean().default(true),
    })
    .default({
      documents: true,
      images: true,
      videos: true,
      audio: true,
      archives: true,
      other: true,
    }),
  /** Extra extensions this workspace refuses (on top of the built-in list). */
  blockedExtensions: z.array(Extension).max(50).default([]),
  scanner: FileScannerSchema.default({
    mode: 'basic',
    host: '',
    port: 3310,
    onUnavailable: 'allow',
  }),
});
export type FileSharingPolicy = z.infer<typeof FileSharingPolicySchema>;
export const DEFAULT_FILE_SHARING_POLICY: FileSharingPolicy = FileSharingPolicySchema.parse({});

/** GET /v1/file-sharing */
export interface FileSharingState {
  policy: FileSharingPolicy;
  /** Settings → Storage → File sharing rules can be changed by this person. */
  canManage: boolean;
}

/** POST /v1/file-sharing/scanner/test */
export interface ScannerTestResult {
  ok: boolean;
  message: string;
}

/** GET /v1/uploads/:id: how much of a resumable upload the server already has. */
export interface UploadProgress {
  uploadId: string;
  received: number;
  sizeBytes: number;
  status: 'pending' | 'ready';
}

/**
 * Why a file can't be shared under these rules, or null when it can. The same words on the
 * server, the web app and the phone. `recording` clips skip the kind rules (only the size counts).
 */
export function fileRejectReason(
  f: { name: string; size: number; type?: string | null; recording?: boolean },
  policy: FileSharingPolicy = DEFAULT_FILE_SHARING_POLICY,
): string | null {
  if (f.size <= 0) return 'This file is empty';
  const maxBytes = policy.maxFileMb * 1024 * 1024;
  if (f.size > maxBytes) return `Too large: files can be up to ${formatLimit(policy.maxFileMb)}`;
  if (f.recording) return null;
  const ext = extensionOf(f.name);
  if ((BLOCKED_EXTENSIONS as readonly string[]).includes(ext))
    return 'Programs and scripts can’t be shared';
  if (ext && policy.blockedExtensions.includes(ext))
    return `.${ext} files aren’t allowed in this workspace`;
  const group = fileGroupOf(f.name, f.type ?? '');
  if (!policy.allowed[group])
    return `${FILE_GROUP_INFO[group].label} aren’t allowed in this workspace`;
  return null;
}

/** "100 MB" or "2 GB". */
export function formatLimit(mb: number): string {
  return mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb} MB`;
}

/**
 * The same file dropped or picked twice (a double drop, or the same file from two places): its
 * name and size. The change time is left out on purpose: browsers and phone pickers don't all
 * report it, and a copy of the same file must still count as the same file.
 */
export function fileFingerprint(f: { name: string; size: number }): string {
  return `${f.name.trim().toLowerCase()}\u0000${f.size}`;
}
