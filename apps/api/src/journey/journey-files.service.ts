import { Readable } from 'node:stream';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { BOOKING_FILE_TYPES, JOURNEY_FILE_MAX_BYTES, type JourneyFile } from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AppError, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { JourneyFileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import type { Owner } from '../streaks/people.service.js';

const DAY = 86_400_000;
const PICTURES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
/** Photos are made smaller as WebP by the web app before they are sent. */
const TYPES: Record<string, string> = {
  ...BOOKING_FILE_TYPES,
  'image/webp': 'webp',
  'image/gif': 'gif',
};
export const isPicture = (mimeType: string) => PICTURES.has(mimeType);

/**
 * Pictures and documents in My Journey (docs/my-journey.md → Files). A file is uploaded first and
 * belongs to a goal, board, habit or journal day once that is saved; one that is taken off is
 * deleted. This service only stores: who may open one is decided by the caller.
 */
@Injectable()
export class JourneyFiles {
  private readonly log = new Logger('JourneyFiles');

  constructor(
    private readonly db: TenantDb,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  private col(o: Owner) {
    return this.db.for(o.tenantId).journey_files;
  }
  out(f: JourneyFileDoc): JourneyFile {
    return { fileId: f._id, fileName: f.fileName, mimeType: f.mimeType, sizeBytes: f.sizeBytes };
  }

  async used(o: Owner): Promise<number> {
    const [r] = await this.col(o)
      .aggregate<{ n: number }>([
        { $match: { userId: o.userId } },
        { $group: { _id: null, n: { $sum: '$sizeBytes' } } },
      ])
      .toArray();
    return r?.n ?? 0;
  }

  async upload(
    ctx: TenantContext,
    o: Owner,
    body: Buffer,
    name: string,
    type: string,
    maxMb: number,
  ): Promise<JourneyFile> {
    await this.rateLimit.consume('journey_file', `${o.tenantId}:${o.userId}`);
    const mimeType = type.split(';')[0]!.trim().toLowerCase();
    const ext = TYPES[mimeType];
    if (!ext)
      throw new AppError(
        'VALIDATION_FAILED',
        'Choose a picture, PDF, Word, Excel, PowerPoint or text file',
      );
    if (!body.length || body.length > JOURNEY_FILE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Each file must be 10 MB or smaller');
    if ((await this.used(o)) + body.length > maxMb * 1024 * 1024)
      throw new AppError(
        'VALIDATION_FAILED',
        `My Journey holds up to ${maxMb} MB of pictures and files. Remove some first.`,
      );
    const fileName =
      name
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 200) || `file.${ext}`;
    await this.safety.check(ctx, {
      surface: 'file',
      texts: [],
      files: [{ name: fileName, type: mimeType, size: body.length }],
    });
    const doc = await this.col(o).insertOne({
      userId: o.userId,
      ref: null,
      fileName,
      mimeType,
      sizeBytes: body.length,
      storageKey: null,
      createdAt: new Date(),
    });
    const key =
      this.storage.primary === 'disk'
        ? `fs:${o.tenantId}/My Journey/${doc._id}`
        : `${o.tenantId}/journey/${doc._id}`;
    await this.storage.put(key, Readable.from(body), {
      tenantId: o.tenantId,
      contentType: mimeType,
    });
    await this.col(o).updateOne({ _id: doc._id }, { $set: { storageKey: key } });
    return this.out(doc);
  }

  /** `ref` uses exactly these files of the person's; ones it no longer uses are deleted. */
  async attach(o: Owner, ref: string, ids: readonly (string | null)[]): Promise<void> {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (want.length) {
      const ok = await this.col(o).countDocuments({
        _id: { $in: want },
        userId: o.userId,
        storageKey: { $ne: null },
        ref: { $in: [null, ref] },
      });
      if (ok !== want.length)
        throw new AppError('VALIDATION_FAILED', 'A file is no longer there. Add it again.');
      await this.col(o).updateMany({ _id: { $in: want }, userId: o.userId }, { $set: { ref } });
    }
    await this.erase({ tenantId: o.tenantId, userId: o.userId, ref, _id: { $nin: want } });
  }

  async list(o: Owner, ref: string): Promise<JourneyFile[]> {
    return (await this.col(o).find({ userId: o.userId, ref }).sort({ createdAt: 1 }).toArray()).map(
      (f) => this.out(f),
    );
  }
  async find(fileId: string): Promise<JourneyFileDoc> {
    const f = await this.db.journeyDue.files.findOne({ _id: fileId });
    if (!f?.storageKey) throw notFound('File');
    return f;
  }
  stream(f: JourneyFileDoc) {
    return this.storage.get(f.storageKey!);
  }

  /** Everything of one person, when they delete their journey or their account. */
  async forget(tenantId: string, userId: string): Promise<void> {
    while (await this.erase({ tenantId, userId }));
  }
  /** Uploaded and never used. */
  sweep(now: Date) {
    return this.erase({ ref: null, createdAt: { $lt: new Date(now.getTime() - DAY) } });
  }

  private async erase(filter: object): Promise<number> {
    const rows = await this.db.journeyDue.files.find(filter).limit(500).toArray();
    for (const f of rows) {
      if (f.storageKey)
        await this.storage
          .delete(f.storageKey)
          .catch((e) => this.log.warn(`file ${f._id}: ${(e as Error).message}`));
      await this.db.journeyDue.files.deleteOne({ _id: f._id });
    }
    return rows.length;
  }
}
