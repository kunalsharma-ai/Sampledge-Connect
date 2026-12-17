import { Logger } from '@nestjs/common';
import { PassThrough, Transform, type Readable } from 'node:stream';
import type { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import type { RecordingKind } from '@sampledge/contracts';
import { DISK_PREFIX, diskKeyFor, type DiskStorage } from './disk-storage.js';
import type { FileStorage, GridFsStorage, StorageCommit } from './file-storage.js';
import {
  NEXTCLOUD_PROVIDER,
  NextcloudClient,
  nextcloudConfig,
  type NextcloudConfig,
} from './nextcloud.js';

/** Keys of files that live in Nextcloud: `nc:<tenantId>/<attachmentId>`. */
const NC = 'nc:';

/** Workspace and file id of any key (`<t>/<id>`, `nc:<t>/<id>`, `fs:<t>/<user>/<type>/<month>/<id>`). */
function split(key: string) {
  const raw = key.startsWith(NC)
    ? key.slice(NC.length)
    : key.startsWith(DISK_PREFIX)
      ? key.slice(DISK_PREFIX.length)
      : key;
  const i = raw.indexOf('/');
  return { tenantId: raw.slice(0, i), name: raw.slice(raw.lastIndexOf('/') + 1) };
}

/**
 * Uploads land in Connect's own store first: the folder store on disk (`fs:` keys, default) or
 * GridFS on setups without a volume. On commit, per the tenant's Nextcloud setting:
 * - off: stay in Connect's store.
 * - test: stay there and copy to Nextcloud in the background (reads never touch it).
 * - live: copy to Nextcloud, then drop the local copy. If Nextcloud fails, the file
 *   stays local and the upload still succeeds.
 * Reads follow the key, so switching modes or stores never strands an existing file.
 */
export class RoutingStorage implements FileStorage {
  private readonly log = new Logger('Storage');
  readonly primary: 'disk' | 'gridfs';

  constructor(
    private readonly local: GridFsStorage,
    private readonly settings: IntegrationSettingsService,
    private readonly disk: DiskStorage | null = null,
  ) {
    this.primary = disk ? 'disk' : 'gridfs';
  }

  keyFor(f: {
    tenantId: string;
    userId: string;
    attachmentId: string;
    mimeType: string;
    recording?: RecordingKind | null;
    conversationId?: string | null;
  }): string {
    return this.disk ? diskKeyFor(f) : `${f.tenantId}/${f.attachmentId}`;
  }

  private onDisk(key: string): DiskStorage | null {
    if (!key.startsWith(DISK_PREFIX)) return null;
    if (!this.disk) throw new Error('This file is in the folder store, which is not set up');
    return this.disk;
  }

  async relocate(oldKey: string, newKey: string): Promise<number> {
    if (!this.disk || !newKey.startsWith(DISK_PREFIX)) throw new Error('No folder store');
    let bytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _e, cb) {
        bytes += chunk.length;
        cb(null, chunk);
      },
    });
    await this.disk.put(newKey, this.local.get(oldKey), [meter]);
    return bytes;
  }

  async exists(key: string): Promise<boolean> {
    // Only the folder store can be checked cheaply; GridFS and Nextcloud answer when read.
    const disk = key.startsWith(DISK_PREFIX) ? this.disk : null;
    return disk ? disk.exists(key) : true;
  }

  async dropLegacy(oldKey: string) {
    if (oldKey.startsWith(DISK_PREFIX) || oldKey.startsWith(NC)) return;
    await this.local.delete(oldKey);
  }

  async purgeTenant(tenantId: string) {
    await this.disk?.purgeTenant(tenantId);
  }

  private async nextcloud(tenantId: string): Promise<NextcloudConfig | null> {
    const s = await this.settings.get(tenantId, NEXTCLOUD_PROVIDER.id).catch(() => null);
    if (!s?.enabled) return null;
    return nextcloudConfig(s.values);
  }

  /** Credentials for a file already in Nextcloud, even if the integration was since turned off. */
  private async nextcloudForRead(tenantId: string): Promise<NextcloudConfig | null> {
    const s = await this.settings.get(tenantId, NEXTCLOUD_PROVIDER.id).catch(() => null);
    return s ? nextcloudConfig(s.values) : null;
  }

  put(
    key: string,
    body: Readable,
    meta: { tenantId: string; contentType: string },
    transforms?: Transform[],
  ) {
    const disk = this.onDisk(key);
    if (disk) return disk.put(key, body, transforms);
    return this.local.put(key, body, meta, transforms);
  }

  get(key: string, range?: { start: number; end: number }): Readable {
    if (key.startsWith(DISK_PREFIX)) return this.onDisk(key)!.get(key, range);
    if (!key.startsWith(NC)) return this.local.get(key, range);
    const { tenantId, name } = split(key);
    // Resolve settings asynchronously but hand back a stream now, like GridFS does.
    const out = new PassThrough();
    this.nextcloudForRead(tenantId)
      .then((cfg) => {
        if (!cfg) throw new Error('Nextcloud is not configured for this organization');
        const src = new NextcloudClient(cfg).get(tenantId, name, range);
        src.on('error', (e) => out.destroy(e));
        src.pipe(out);
      })
      .catch((e: Error) => out.destroy(e));
    return out;
  }

  async delete(key: string) {
    const { tenantId, name } = split(key);
    if (key.startsWith(NC)) {
      const cfg = await this.nextcloudForRead(tenantId);
      if (cfg) await new NextcloudClient(cfg).delete(tenantId, name);
      return;
    }
    const disk = this.onDisk(key);
    if (disk) await disk.delete(key);
    else await this.local.delete(key);
    // A test-mode copy may exist too; removing it is best effort.
    const cfg = await this.nextcloud(tenantId);
    if (cfg)
      await new NextcloudClient(cfg)
        .delete(tenantId, name)
        .catch((e: Error) => this.log.warn(`Nextcloud mirror delete failed: ${e.message}`));
  }

  async commit(key: string, meta: { tenantId: string; size: number }): Promise<StorageCommit> {
    if (key.startsWith(NC)) return { key, backend: 'nextcloud' };
    const here = key.startsWith(DISK_PREFIX) ? 'disk' : 'gridfs';
    const cfg = await this.nextcloud(meta.tenantId);
    if (!cfg) return { key, backend: here };
    const { tenantId, name } = split(key);
    const copy = () => new NextcloudClient(cfg).put(tenantId, name, this.get(key), meta.size);

    if (cfg.mode === 'test') {
      const mirror = copy().then(
        () => ({ ok: true, error: null }),
        (e: Error) => {
          this.log.warn(`Nextcloud test-mode copy of ${key} failed: ${e.message}`);
          return { ok: false, error: e.message };
        },
      );
      return { key, backend: here, mirror };
    }

    try {
      await copy();
    } catch (e) {
      this.log.warn(`Nextcloud live upload of ${key} failed, kept in Connect: ${String(e)}`);
      return { key, backend: here, fallbackError: (e as Error).message };
    }
    if (here === 'disk') await this.disk!.delete(key).catch(() => undefined);
    else await this.local.delete(key).catch(() => undefined);
    return { key: `${NC}${tenantId}/${name}`, backend: 'nextcloud' };
  }
}
