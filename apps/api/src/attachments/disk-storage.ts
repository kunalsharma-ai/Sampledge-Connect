import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, rmdir, stat, unlink } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  STORAGE_KIND_INFO,
  storageKindOf,
  type RecordingKind,
  type StorageKind,
} from '@sampledge/contracts';
import type { AppConfig } from '../config/config.js';

/** Keys of files in the folder store: `fs:<relative path>`. */
export const DISK_PREFIX = 'fs:';

/** Root folder of the store (docs/storage-quotas.md). */
export function filesDir(cfg: Pick<AppConfig, 'FILES_DIR' | 'NODE_ENV'>): string {
  return resolve(cfg.FILES_DIR ?? (cfg.NODE_ENV === 'production' ? '/data/files' : 'data/files'));
}

const SAFE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * True when `dir` sits on the same filesystem as `/`, i.e. inside the container's own
 * writable layer rather than a mounted volume: everything in it is lost when the container is
 * recreated (an update or `docker compose up` after a change). Used for a loud boot warning.
 */
export async function onContainerLayer(dir: string): Promise<boolean> {
  try {
    const [d, root] = await Promise.all([stat(dir), stat('/')]);
    return d.dev === root.dev;
  } catch {
    return false;
  }
}

/**
 * Where a new file goes, like WhatsApp's and Teams' media folders:
 *
 *   <root>/<workspace id>/<person id>/<Photos|Videos|Voice notes|Documents|…>/<YYYY-MM>/<file id>
 *
 * One folder per workspace and per person, so a workspace or a person can be backed up, moved
 * or erased as a folder. File names are ids; the real names stay in Connect.
 */
export function diskKeyFor(f: {
  tenantId: string;
  userId: string;
  attachmentId: string;
  mimeType: string;
  recording?: RecordingKind | null;
  conversationId?: string | null;
  at?: Date;
}): string {
  for (const id of [f.tenantId, f.userId, f.attachmentId])
    if (!SAFE.test(id)) throw new Error('Unsafe storage path');
  const kind: StorageKind = storageKindOf(f);
  const at = f.at ?? new Date();
  const month = `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
  return `${DISK_PREFIX}${f.tenantId}/${f.userId}/${STORAGE_KIND_INFO[kind].folder}/${month}/${f.attachmentId}`;
}

/** The plain folder store. Writes go to `<file>.part` first and are renamed when complete. */
export class DiskStorage {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }

  /** Absolute path for a key, refusing anything that would leave the root. */
  path(key: string): string {
    const rel = key.startsWith(DISK_PREFIX) ? key.slice(DISK_PREFIX.length) : key;
    if (!rel || rel.includes('..') || rel.includes('\0') || rel.startsWith('/'))
      throw new Error('Invalid storage key');
    const p = resolve(this.root, rel);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, body: Readable, transforms: Transform[] = []): Promise<void> {
    body.pause();
    const target = this.path(key);
    await mkdir(dirname(target), { recursive: true });
    const part = `${target}.part`;
    try {
      await pipeline([body, ...transforms, createWriteStream(part)]);
      await rename(part, target);
    } catch (e) {
      await unlink(part).catch(() => undefined);
      throw e;
    }
  }

  get(key: string, range?: { start: number; end: number }): Readable {
    return createReadStream(this.path(key), range ? { start: range.start, end: range.end } : {});
  }

  async exists(key: string): Promise<boolean> {
    return stat(this.path(key)).then(
      (s) => s.isFile(),
      () => false,
    );
  }

  async delete(key: string): Promise<void> {
    const p = this.path(key);
    await unlink(p).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e;
    });
    // Tidy empty month / type / person folders, never the workspace folder or the root.
    let dir = dirname(p);
    for (let i = 0; i < 3 && dir.startsWith(this.root + sep); i++) {
      const left = await readdir(dir).catch(() => ['x']);
      if (left.length) break;
      await rmdir(dir).catch(() => undefined);
      dir = dirname(dir);
    }
  }

  /** Erases a whole workspace folder (organization purge). */
  async purgeTenant(tenantId: string): Promise<void> {
    if (!SAFE.test(tenantId)) return;
    await rm(join(this.root, tenantId), { recursive: true, force: true });
  }
}
