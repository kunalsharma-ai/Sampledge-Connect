import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  AI_TRANSCRIPTION_INTEGRATION_ID,
  isVaultScope,
  type SafetyMedia,
  type SafetyScreen,
} from '@sampledge/contracts';
import { SttClient, sttSettingsFromValues } from '../../ai/transcription.js';
import { FILE_STORAGE, type FileStorage } from '../../attachments/file-storage.js';
import { AppError, notFound } from '../../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { AttachmentDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { IntegrationSettingsService } from '../../integration-settings/integration-settings.service.js';
import { REDIS } from '../../redis/redis.module.js';
import { SafetyService } from '../safety.service.js';
import type { SafetyCaseDoc } from '../store.js';
import { limiter, mediaTools } from './tools.js';
import { mediaKind, printDistance, readMedia, type MediaFindings } from './read.js';

/** How long an upload waits for its check before it goes on, hidden from others until checked. */
const WAIT_MS = 25_000;
const STUCK_MS = 10 * 60_000;
const MAX_BYTES = 1024 * 1024 * 1024;
/** Fingerprints this close are the same picture, resized or saved again. */
const SAME_PICTURE = 5;

type File = Pick<
  AttachmentDoc,
  '_id' | 'tenantId' | 'uploaderId' | 'fileName' | 'mimeType' | 'sizeBytes' | 'conversationId'
> &
  Partial<Pick<AttachmentDoc, 'storageKey' | 'sha256' | 'screen'>>;

/** Told when a file that was already shared turns out fine, held or blocked. */
export type ScreenListener = (
  a: AttachmentDoc,
  screen: SafetyScreen | null,
) => Promise<unknown> | void;

/**
 * Pictures, videos, sound and documents (docs/safety.md → Pictures and videos). Everything runs
 * on this server. It reads words out of the file and checks them like any text, recognises copies
 * of files a reviewer blocked, and holds what it can't decide for a person. It does not
 * understand what a picture shows, and never says so.
 */
@Injectable()
export class MediaScreener implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MediaScreener');
  private readonly turn = limiter(2);
  private readonly listeners: ScreenListener[] = [];
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly safety: SafetyService,
    private readonly integrations: IntegrationSettingsService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.safety.onMediaDecision((c, allow) => this.decided(c, allow));
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('safety.media', () => this.sweep()), 120_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  onScreen(fn: ScreenListener) {
    this.listeners.push(fn);
  }

  private async on(): Promise<SafetyMedia | null> {
    const { settings: s } = await this.safety.settings();
    return s.enabled && s.surfaces.media !== false && s.media.enabled ? s.media : null;
  }

  /** Must this file be checked? Private places (Vault, Personal Space) are checked when shared. */
  async needed(a: File): Promise<boolean> {
    if (mediaKind(a.fileName, a.mimeType) === 'other' || !(await this.on())) return false;
    if (isVaultScope(a.conversationId)) return false;
    // Proof sent with a complaint shows what someone else did.
    if (a.conversationId.startsWith('voice')) return false;
    if (a.conversationId.includes(':')) return true;
    const c = await this.db
      .for(a.tenantId)
      .conversations.findOne({ _id: a.conversationId }, { projection: { kind: 1 } });
    return c?.kind !== 'personal';
  }

  /**
   * Checks a stored file. Resolves with its state after at most 25 seconds; a longer check goes
   * on in the background. Throws the same error as blocked text when the file is not allowed.
   */
  async screen(a: File): Promise<SafetyScreen | null> {
    let settled = false;
    const job = this.inspect(a);
    const done = job.then(
      (state) => ((settled = true), state),
      (e: unknown) => {
        settled = true;
        throw e;
      },
    );
    let timer: NodeJS.Timeout;
    const late = new Promise<'checking'>((resolve) => {
      timer = setTimeout(() => resolve('checking'), WAIT_MS);
    });
    try {
      return await Promise.race([done, late]);
    } finally {
      clearTimeout(timer!);
      if (!settled) void done.catch((e: unknown) => this.endedBadly(a, e));
    }
  }

  /** The same without waiting: the sender hears about it when it ends. */
  later(a: File) {
    void this.screen(a).catch((e: unknown) => this.endedBadly(a, e));
  }

  private endedBadly(a: File, e: unknown) {
    if (e instanceof AppError && e.code === 'CONTENT_BLOCKED')
      this.safety.tellBlocked(a.tenantId, a.uploaderId, e);
    else this.log.warn(`Checking file ${a._id} failed: ${(e as Error).message}`);
  }

  /**
   * Files that are not chat or library files (documents on calendar events and bookings, also
   * from people without an account): refused when something serious is in them, nothing counted.
   */
  async refuseBad(tenantId: string, fileName: string, mimeType: string, body: Buffer) {
    const media = await this.on();
    if (!media || mediaKind(fileName, mimeType) === 'other') return;
    const found = await this.turn(() =>
      this.read(
        { tenantId, _id: 'upload', fileName, mimeType, sizeBytes: body.length },
        media,
        body,
      ),
    );
    const sha256 = createHash('sha256').update(body).digest('hex');
    const serious = await this.safety.serious(tenantId);
    if ((await this.knownBad(sha256, found.prints)) || found.parts.some((p) => serious(p.text)))
      throw new AppError(
        'VALIDATION_FAILED',
        'This file can’t be attached: something in it may go against SampConnect’s rules.',
        { reason: 'screen' },
      );
  }

  private inspect(a: File): Promise<SafetyScreen | null> {
    return this.turn(async () => {
      const media = await this.on();
      if (!media) return this.save(a, null);
      const { version } = await this.safety.settings();
      // The same bytes were fine a moment ago (forwarded, or sent to several chats).
      const fine = a.sha256 ? `safety-media-ok:${version}:${a.sha256}` : null;
      if (fine && (await this.redis.get(fine))) return this.save(a, null);
      const found = await this.read(a, media);
      if (found.unchecked.length)
        this.log.warn(`File ${a._id} was not fully checked: ${found.unchecked.join('; ')}`);
      const banned = await this.knownBad(a.sha256 ?? null, found.prints);
      try {
        const r = await this.safety.checkMedia(
          { tenantId: a.tenantId, userId: a.uploaderId },
          { attachmentId: a._id, fileName: a.fileName, mimeType: a.mimeType, size: a.sizeBytes },
          {
            parts: found.parts,
            banned,
            skin: media.skinHold && found.skin >= media.skinPercent ? found.skin : null,
            unchecked: media.holdUnchecked ? found.unchecked : [],
          },
        );
        if (r.caseNo) return await this.save(a, 'held', r.caseNo);
        if (fine && !found.unchecked.length) await this.redis.set(fine, '1', 'EX', 86_400);
        return await this.save(a, null);
      } catch (e) {
        if (e instanceof AppError && e.code === 'CONTENT_BLOCKED') {
          const d = (e.details as { safety?: { caseNo?: string | null } } | undefined)?.safety;
          await this.save(a, 'blocked', d?.caseNo ?? null);
        }
        throw e;
      }
    });
  }

  private async read(
    a: Pick<File, '_id' | 'tenantId' | 'fileName' | 'mimeType' | 'sizeBytes' | 'storageKey'>,
    media: SafetyMedia,
    body?: Buffer,
  ): Promise<MediaFindings> {
    const empty = (why: string): MediaFindings => ({
      parts: [],
      skin: 0,
      prints: [],
      unchecked: [why],
    });
    if (a.sizeBytes > MAX_BYTES) return empty('The file is larger than 1 GB');
    const dir = await mkdtemp(join(tmpdir(), 'sc-media-'));
    try {
      const file = join(dir, 'file');
      if (body) await writeFile(file, body);
      else await pipeline(this.storage.get(a.storageKey!), createWriteStream(file));
      const stt = media.speech
        ? await this.integrations
            .get(a.tenantId, AI_TRANSCRIPTION_INTEGRATION_ID)
            .then((r) => (r?.enabled ? sttSettingsFromValues(r.values) : null))
            .catch(() => null)
        : null;
      return await readMedia(file, dir, a, {
        media,
        tools: await mediaTools(),
        transcribe: stt
          ? async (wav) =>
              (await new SttClient(stt).transcribe(wav, 'speech.wav', 'audio/wav')).text
          : null,
        suspicious: await this.safety.suspicious(),
      });
    } catch (e) {
      return empty((e as Error).message.slice(0, 200));
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async knownBad(sha256: string | null, prints: string[]) {
    if (sha256) {
      const same = await this.safety.collections.media.findOne({ _id: sha256 });
      if (same) return same;
    }
    if (!prints.length) return null;
    for await (const m of this.safety.collections.media.find({ 'prints.0': { $exists: true } }))
      if (m.prints.some((p) => prints.some((q) => printDistance(p, q) <= SAME_PICTURE))) return m;
    return null;
  }

  private async save(a: File, status: SafetyScreen | null, caseNo: string | null = null) {
    const t = this.db.for(a.tenantId);
    const row = await t.attachments.findOneAndUpdate(
      { _id: a._id },
      status
        ? { $set: { screen: { status, at: new Date(), caseNo } } }
        : { $set: { screen: null } },
      { returnDocument: 'after' },
    );
    if (row) await this.announce(row, status);
    return status;
  }

  /** Chats show the file's new state. The security gate says so too (docs/security.md). */
  async announce(row: AttachmentDoc, status: SafetyScreen | null) {
    for (const fn of this.listeners)
      await Promise.resolve(fn(row, status)).catch((e: unknown) =>
        this.log.warn(
          `Updating a message after its file was checked failed: ${(e as Error).message}`,
        ),
      );
  }

  // ─── the Console ──────────────────────────────────────────────────────────

  private async ofCase(c: SafetyCaseDoc): Promise<AttachmentDoc> {
    const a = c.media
      ? await this.db.for(c.media.tenantId).attachments.findOne({ _id: c.media.attachmentId })
      : null;
    if (!a) throw notFound('File');
    return a;
  }

  /** The file behind a case, for a reviewer. */
  async open(c: SafetyCaseDoc): Promise<{ file: AttachmentDoc; body: Readable }> {
    const a = await this.ofCase(c);
    const key = a.storageKey ?? a.screen?.key;
    if (!key || (this.storage.exists && !(await this.storage.exists(key)))) throw notFound('File');
    return { file: a, body: this.storage.get(key) };
  }

  /** A reviewer allowed or blocked the file. A blocked one is recognised when it comes back. */
  private async decided(c: SafetyCaseDoc, allow: boolean) {
    const a = await this.ofCase(c);
    if (!allow) {
      const key = a.storageKey ?? a.screen?.key;
      const media = await this.on();
      const found =
        key && media
          ? await this.read(
              { ...a, storageKey: key },
              { ...media, readText: false, speech: false, documents: false },
            )
          : null;
      await this.safety.collections.media.updateOne(
        { _id: a.sha256 ?? a._id },
        {
          $set: {
            prints: found?.prints ?? [],
            category: c.category,
            severity: c.severity,
            caseNo: c.caseNo,
            at: new Date(),
          },
        },
        { upsert: true },
      );
    }
    await this.save(a, allow ? null : 'blocked', allow ? null : c.caseNo);
    // Every forwarded copy of it goes the same way.
    if (a.sha256)
      for (const copy of await this.db
        .for(a.tenantId)
        .attachments.find({ sha256: a.sha256, _id: { $ne: a._id }, deletedAt: null })
        .toArray())
        if (!allow || copy.screen) await this.save(copy, allow ? null : 'blocked', c.caseNo);
  }

  /** Checks a restart interrupted, and kept evidence whose time is over. */
  async sweep(now = Date.now()) {
    const raw = this.db.raw.collection<AttachmentDoc & { _id: string }>('attachments');
    const stuck = await raw
      .find({
        'screen.status': 'checking',
        'screen.at': { $lt: new Date(now - STUCK_MS) },
      } as never)
      .limit(20)
      .toArray();
    for (const a of stuck) {
      const tries = (a.screen?.tries ?? 0) + 1;
      if (tries > 3 || !a.storageKey) {
        // It never finished: a person decides.
        const caseNo = await this.safety.holdFile(a, 'The check did not finish');
        await this.save(a, 'held', caseNo);
        continue;
      }
      await this.db
        .for(a.tenantId)
        .attachments.updateOne(
          { _id: a._id },
          { $set: { 'screen.at': new Date(now), 'screen.tries': tries } },
        );
      this.later(a);
    }
    const kept = await raw
      .find({ 'screen.key': { $type: 'string' } } as never)
      .limit(100)
      .toArray();
    for (const a of kept) {
      if (await this.safety.evidenceNeeded(a.screen!.caseNo)) continue;
      const key = a.screen!.key!;
      if (!(await raw.countDocuments({ storageKey: key, deletedAt: null } as never)))
        await this.storage.delete(key).catch(() => undefined);
      await raw.updateOne({ _id: a._id } as never, { $set: { 'screen.key': null } } as never);
    }
  }
}
