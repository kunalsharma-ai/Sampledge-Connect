import { Readable } from 'node:stream';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { BOOKING_FILE_TYPES, CALENDY_FILE_MAX_BYTES, type CalendyFile } from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AppError, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CalendarFileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { SafetyService } from '../safety/safety.service.js';

const DAY = 86_400_000;

/**
 * Documents on calendar events, personal and shared (docs/global-calendar.md → Files). They are
 * uploaded first and belong to nobody's event until it is saved. Whoever opens one is checked
 * against the event by the caller; this service only stores.
 */
@Injectable()
export class CalendarFilesService {
  private readonly log = new Logger('CalendarFiles');

  constructor(
    private readonly db: TenantDb,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly screener: MediaScreener,
  ) {}

  private get all() {
    return this.db.raw.collection<CalendarFileDoc>('calendar_files');
  }

  private out(f: CalendarFileDoc): CalendyFile {
    return { fileId: f._id, fileName: f.fileName, mimeType: f.mimeType, sizeBytes: f.sizeBytes };
  }

  async upload(ctx: TenantContext, body: Buffer, name: string, type: string): Promise<CalendyFile> {
    await this.rateLimit.consume('calendar_publish', `file:${ctx.userId}`);
    const mimeType = type.split(';')[0]!.trim().toLowerCase();
    const ext = BOOKING_FILE_TYPES[mimeType];
    if (!ext)
      throw new AppError(
        'VALIDATION_FAILED',
        'Attach a PDF, Word, Excel, PowerPoint, text or image file',
      );
    if (!body.length || body.length > CALENDY_FILE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Each document must be 10 MB or smaller');
    const fileName =
      name
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 200) || `document.${ext}`;
    await this.safety.check(ctx, {
      surface: 'file',
      texts: [],
      files: [{ name: fileName, type: mimeType, size: body.length }],
    });
    await this.screener.refuseBad(ctx.tenantId, fileName, mimeType, body);
    const col = this.db.for(ctx.tenantId).calendar_files;
    const doc = await col.insertOne({
      userId: ctx.userId,
      eventId: null,
      fileName,
      mimeType,
      sizeBytes: body.length,
      storageKey: null,
      createdAt: new Date(),
    });
    const key =
      this.storage.primary === 'disk'
        ? `fs:${ctx.tenantId}/Calendar files/${doc._id}`
        : `${ctx.tenantId}/calendar/${doc._id}`;
    await this.storage.put(key, Readable.from(body), {
      tenantId: ctx.tenantId,
      contentType: mimeType,
    });
    await col.updateOne({ _id: doc._id }, { $set: { storageKey: key } });
    return this.out(doc);
  }

  /** The event has exactly these files; ones taken off it are deleted. */
  async attach(ctx: TenantContext, eventId: string, fileIds: string[]): Promise<string[]> {
    const ok = await this.all
      .find({
        _id: { $in: fileIds },
        storageKey: { $ne: null },
        $or: [{ eventId }, { eventId: null, userId: ctx.userId }],
      })
      .toArray();
    if (ok.length !== fileIds.length)
      throw new AppError('VALIDATION_FAILED', 'A file is no longer there. Attach it again.');
    await this.all.updateMany({ _id: { $in: fileIds } }, { $set: { eventId } });
    await this.erase({ eventId, _id: { $nin: fileIds } });
    return fileIds;
  }

  /** Files of these events, by event. */
  async of(eventIds: string[]): Promise<Map<string, CalendyFile[]>> {
    const out = new Map<string, CalendyFile[]>();
    if (!eventIds.length) return out;
    for (const f of await this.all
      .find({ eventId: { $in: eventIds } })
      .sort({ createdAt: 1 })
      .toArray())
      out.set(f.eventId!, [...(out.get(f.eventId!) ?? []), this.out(f)]);
    return out;
  }

  async find(fileId: string): Promise<CalendarFileDoc> {
    const f = await this.all.findOne({ _id: fileId });
    if (!f?.storageKey) throw notFound('File');
    return f;
  }
  stream(f: CalendarFileDoc) {
    return this.storage.get(f.storageKey!);
  }

  removeAll(eventId: string) {
    return this.erase({ eventId });
  }
  /** Uploaded for an event that was never saved. */
  sweep(now: Date) {
    return this.erase({ eventId: null, createdAt: { $lt: new Date(now.getTime() - DAY) } });
  }

  private async erase(filter: object) {
    for (const f of await this.all.find(filter).limit(500).toArray()) {
      if (f.storageKey)
        await this.storage
          .delete(f.storageKey)
          .catch((e) => this.log.warn(`file ${f._id}: ${(e as Error).message}`));
      await this.all.deleteOne({ _id: f._id });
    }
  }
}
