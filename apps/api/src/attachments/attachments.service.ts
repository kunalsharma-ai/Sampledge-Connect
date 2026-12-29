import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readdir, rm, stat, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Redis } from 'ioredis';
import {
  CreateUploadRequestSchema,
  DOWNLOAD_URL_TTL_SECONDS,
  RESUMABLE_UPLOAD_TTL_SECONDS,
  ServerIdSchema,
  UPLOAD_CHUNK_BYTES,
  UPLOAD_TICKET_TTL_SECONDS,
  fileRejectReason,
  type Attachment,
  type AttachmentUrl,
  type SafetyScreen,
  type SecurityBlockDetails,
  type UploadProgress,
  type UploadTicket,
  isSecurityBlock,
  isVaultScope,
  vaultScope,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AttachmentDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { FILE_STORAGE, type FileStorage } from './file-storage.js';
import { StorageQuotaService } from '../storage/storage-quota.service.js';
import { FileSharingService } from '../files/file-sharing.service.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { SecurityGate } from '../security/security-gate.service.js';
import { filesDir } from './disk-storage.js';

export function toAttachment(a: AttachmentDoc): Attachment {
  return {
    attachmentId: a._id,
    conversationId: a.conversationId,
    uploaderId: a.uploaderId,
    fileName: a.fileName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    width: a.width,
    height: a.height,
    status: a.status,
    createdAt: a.createdAt.toISOString(),
    recording: a.recording ?? null,
    durationMs: a.durationMs ?? null,
    deletedAt: a.deletedAt?.toISOString() ?? null,
    screen: a.security ? 'blocked' : (a.screen?.status ?? null),
  };
}

/** Being checked, held or blocked (docs/safety.md): only its sender can open it, a blocked one nobody. */
const hiddenFrom = (
  a: Pick<AttachmentDoc, 'screen' | 'security' | 'uploaderId'>,
  userId: string | null,
) => !!a.security || (!!a.screen && (a.screen.status === 'blocked' || a.uploaderId !== userId));
const hiddenError = (a: Pick<AttachmentDoc, 'screen' | 'security'>) =>
  new AppError(
    'FORBIDDEN',
    a.security
      ? `This file was blocked because it is dangerous (${a.security.ref})`
      : a.screen?.status === 'blocked'
        ? 'This file was blocked because it goes against SampConnect’s rules'
        : 'This file is still being checked',
    { reason: 'screen', screen: a.security ? 'blocked' : a.screen?.status },
  );

/** Step that stable signed links round their expiry up to (seconds). */
export const STABLE_LINK_STEP_SECONDS = 5 * 60;
/** An expiry at least DOWNLOAD_URL_TTL_SECONDS away, the same for every call in one step. */
export function stableExpiry(nowMs: number): number {
  const min = Math.floor(nowMs / 1000) + DOWNLOAD_URL_TTL_SECONDS;
  return Math.ceil(min / STABLE_LINK_STEP_SECONDS) * STABLE_LINK_STEP_SECONDS;
}

/** `{ attachmentIds: string[] }`, 1 to 200 distinct ids. */
function attachmentIdList(body: unknown): string[] {
  const raw = (body as { attachmentIds?: unknown } | null)?.attachmentIds;
  if (!Array.isArray(raw) || !raw.length || raw.length > 200)
    throw new AppError('VALIDATION_FAILED', 'Send 1 to 200 attachmentIds');
  const ids = [
    ...new Set(
      raw.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)),
    ),
  ];
  if (!ids.length) throw new AppError('VALIDATION_FAILED', 'Send 1 to 200 attachmentIds');
  return ids;
}

/** Types a browser may render inline; everything else downloads as a file. */
const INLINE_TYPES =
  /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|text\/plain|audio\/(webm|ogg|mpeg|mp4|aac|x-m4a|m4a|wav)|video\/(webm|mp4|quicktime))$/;

/** A recorded clip must be audio (voice) or video (video message, screen recording). */
const CLIP_TYPES = { voice: /^audio\//, video: /^video\//, screen: /^video\// } as const;

@Injectable()
export class AttachmentsService {
  private readonly secret: Buffer;
  private readonly log = new Logger('Attachments');

  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly rateLimit: RateLimitService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly quota: StorageQuotaService,
    private readonly sharing: FileSharingService,
    private readonly security: SecurityGate,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly screener: MediaScreener,
  ) {
    // Dev/test: a per-process key (signed URLs simply expire on restart).
    this.secret = cfg.FILES_URL_SECRET ? Buffer.from(cfg.FILES_URL_SECRET) : randomBytes(32);
  }

  async createUpload(ctx: TenantContext, input: unknown): Promise<UploadTicket> {
    const req = parse(CreateUploadRequestSchema, input);
    const { conversation } = await this.conversations.authorize(
      ctx,
      req.conversationId,
      'message.send',
    );
    await this.conversations.assertTextOnly(ctx, true);
    if (req.recording && !CLIP_TYPES[req.recording].test(req.mimeType.toLowerCase())) {
      throw new AppError(
        'VALIDATION_FAILED',
        req.recording === 'voice'
          ? 'A voice message must be an audio file'
          : 'A video or screen recording must be a video file',
      );
    }
    // File sharing rules (docs/file-sharing.md): size, kinds of files, blocked extensions.
    const refused = fileRejectReason(
      { name: req.fileName, size: req.sizeBytes, type: req.mimeType, recording: !!req.recording },
      await this.sharing.policy(ctx),
    );
    if (refused) throw new AppError('VALIDATION_FAILED', refused, { reason: 'file-rules' });
    await this.sharing.assertFits(ctx, req.sizeBytes);
    await this.rateLimit.consume('upload', `${ctx.tenantId}:${ctx.userId}`);
    // Storage quotas (docs/storage-quotas.md): refused before a byte is sent.
    await this.quota.assertCanStore(ctx.tenantId, ctx.userId, req.sizeBytes);
    const doc = await this.db.for(ctx.tenantId).attachments.insertOne({
      conversationId: req.conversationId,
      uploaderId: ctx.userId,
      fileName: req.fileName,
      mimeType: req.mimeType.toLowerCase(),
      sizeBytes: req.sizeBytes,
      storedBytes: null,
      sha256: req.sha256 ?? null,
      width: req.width ?? null,
      height: req.height ?? null,
      status: 'pending',
      storageKey: null,
      messageId: null,
      createdAt: new Date(),
      completedAt: null,
      recording: req.recording ?? null,
      durationMs: req.durationMs ?? null,
      callId: null,
      deletedAt: null,
      deletedBy: null,
    });
    return {
      uploadId: doc._id,
      uploadUrl: `/v1/uploads/${doc._id}/content`,
      expiresAt: new Date(doc.createdAt.getTime() + UPLOAD_TICKET_TTL_SECONDS * 1000).toISOString(),
      attachment: toAttachment(doc),
    };
  }

  private async ownPending(ctx: TenantContext, uploadId: string): Promise<AttachmentDoc> {
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: uploadId });
    if (!a || a.uploaderId !== ctx.userId) throw notFound('Upload');
    if (a.status !== 'pending') throw new AppError('CONFLICT', 'Upload already completed');
    // A resumable upload stays open for a day after its last piece (pause, lost connection).
    const expired = a.lastChunkAt
      ? Date.now() - a.lastChunkAt.getTime() > RESUMABLE_UPLOAD_TTL_SECONDS * 1000
      : Date.now() - a.createdAt.getTime() > UPLOAD_TICKET_TTL_SECONDS * 1000;
    if (expired) throw new AppError('CONFLICT', 'Upload ticket expired; request a new one');
    return a;
  }

  /** GET /v1/uploads/:id: how much of the file the server has, so a client can resume. */
  async progress(ctx: TenantContext, uploadId: string): Promise<UploadProgress> {
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: uploadId });
    if (!a || a.uploaderId !== ctx.userId) throw notFound('Upload');
    const received = a.status === 'ready' || a.storageKey ? a.sizeBytes : (a.receivedBytes ?? 0);
    return { uploadId: a._id, received, sizeBytes: a.sizeBytes, status: a.status };
  }

  private spoolPath(tenantId: string, uploadId: string): string {
    if (!ServerIdSchema.safeParse(tenantId).success || !ServerIdSchema.safeParse(uploadId).success)
      throw notFound('Upload');
    return join(filesDir(this.cfg), '.upload-spool', tenantId, `${uploadId}.part`);
  }

  /**
   * Resumable upload (docs/file-sharing.md): `PUT /v1/uploads/:id/content` with
   * `Content-Range: bytes <start>-<end>/<total>`. Pieces must arrive in order; `start` must be
   * what the server already has (GET /v1/uploads/:id). A piece the server already has is
   * acknowledged without writing. The last piece moves the file into storage.
   */
  async putChunk(
    ctx: TenantContext,
    uploadId: string,
    body: Readable & { headers?: Record<string, string | string[] | undefined> },
    range: string,
  ): Promise<UploadProgress> {
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range.trim());
    if (!m) {
      body.resume();
      throw new AppError('VALIDATION_FAILED', 'Content-Range must be "bytes start-end/total"');
    }
    const [start, end, total] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const a = await this.ownPending(ctx, uploadId).catch((e) => {
      body.resume();
      throw e;
    });
    const received = a.receivedBytes ?? 0;
    const length = end - start + 1;
    const fail = (msg: string, details?: unknown): never => {
      body.resume();
      throw new AppError('VALIDATION_FAILED', msg, details);
    };
    if (a.storageKey) {
      body.resume();
      return { uploadId, received: a.sizeBytes, sizeBytes: a.sizeBytes, status: a.status };
    }
    if (total !== a.sizeBytes) fail('File size does not match the declared size');
    if (end < start || end >= total) fail('Invalid range');
    if (length > UPLOAD_CHUNK_BYTES * 2) fail('Pieces can be up to 16 MB');
    if (end < received) {
      body.resume(); // a retry of a piece we already have
      return { uploadId, received, sizeBytes: a.sizeBytes, status: 'pending' };
    }
    if (start !== received) {
      body.resume();
      throw new AppError('CONFLICT', 'Send the file from where the server stopped', { received });
    }
    const declared = Number(body.headers?.['content-length']);
    if (Number.isFinite(declared) && declared !== length)
      fail('Piece size does not match its range');
    const lock = `lock:upload-chunk:${ctx.tenantId}:${uploadId}`;
    if ((await this.redis.set(lock, '1', 'PX', 120_000, 'NX')) !== 'OK') {
      body.resume();
      throw new AppError('RATE_LIMITED', 'A piece is still being stored', undefined, 1000);
    }
    const path = this.spoolPath(ctx.tenantId, uploadId);
    try {
      if (received === 0) {
        await mkdir(join(path, '..'), { recursive: true });
        await (await open(path, 'w')).close();
      } else {
        // Anything after the last acknowledged piece is a half-written retry: cut it off.
        await truncate(path, received);
      }
      let written = 0;
      const limit = new Transform({
        transform(chunk: Buffer, _e, cb) {
          written += chunk.length;
          if (written > length)
            cb(new AppError('VALIDATION_FAILED', 'Piece is larger than its range'));
          else cb(null, chunk);
        },
      });
      try {
        await pipeline(body, limit, createWriteStream(path, { flags: 'r+', start: received }));
      } catch (e) {
        await truncate(path, received).catch(() => undefined);
        if (e instanceof AppError) throw e;
        throw new AppError('VALIDATION_FAILED', 'Upload interrupted');
      }
      if (written !== length) {
        await truncate(path, received).catch(() => undefined);
        throw new AppError('VALIDATION_FAILED', 'Piece was cut short');
      }
      const now = received + written;
      await this.db
        .for(ctx.tenantId)
        .attachments.updateOne(
          { _id: a._id, status: 'pending' },
          { $set: { receivedBytes: now, lastChunkAt: new Date() } },
        );
      if (now < a.sizeBytes)
        return { uploadId, received: now, sizeBytes: a.sizeBytes, status: 'pending' };
      // The whole file is here: store it the same way a one-piece upload is stored.
      try {
        await this.putContent(ctx, uploadId, createReadStream(path), { skipLengthHeader: true });
      } catch (e) {
        // A bad file (checksum mismatch): start again from the first byte.
        await this.db
          .for(ctx.tenantId)
          .attachments.updateOne({ _id: a._id, status: 'pending' }, { $set: { receivedBytes: 0 } });
        throw e;
      } finally {
        await rm(path, { force: true });
      }
      return { uploadId, received: now, sizeBytes: a.sizeBytes, status: 'pending' };
    } finally {
      await this.redis.del(lock).catch(() => undefined);
    }
  }

  /** Removes pieces of resumable uploads nobody came back for (runs with the storage jobs). */
  async sweepSpool(now = Date.now()): Promise<number> {
    const root = join(filesDir(this.cfg), '.upload-spool');
    let removed = 0;
    for (const tenant of await readdir(root).catch(() => [] as string[])) {
      const dir = join(root, tenant);
      for (const f of await readdir(dir).catch(() => [] as string[])) {
        const p = join(dir, f);
        const s = await stat(p).catch(() => null);
        if (s && now - s.mtimeMs > RESUMABLE_UPLOAD_TTL_SECONDS * 1000) {
          await rm(p, { force: true });
          removed++;
        }
      }
    }
    return removed;
  }

  /** Streams the body to storage, enforcing the declared size and optional SHA-256. */
  async putContent(
    ctx: TenantContext,
    uploadId: string,
    body: Readable,
    opts: { skipLengthHeader?: boolean } = {},
  ): Promise<Attachment> {
    const a = await this.ownPending(ctx, uploadId);
    const hash = createHash('sha256');
    const declared = opts.skipLengthHeader
      ? NaN
      : Number(
          (body as Readable & { headers?: Record<string, string> }).headers?.['content-length'],
        );
    if (Number.isFinite(declared) && declared !== a.sizeBytes) {
      body.resume(); // drain and discard
      throw new AppError('VALIDATION_FAILED', 'File size does not match the declared size');
    }
    let bytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        bytes += chunk.length;
        if (bytes > a.sizeBytes) {
          // Chunked body larger than declared: stop reading. The source error ends the pipeline.
          body.destroy(new AppError('VALIDATION_FAILED', 'File is larger than declared'));
          return cb();
        }
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    const key = this.keyFor(ctx.tenantId, a);
    try {
      await this.storage.put(key, body.pipe(meter), {
        tenantId: ctx.tenantId,
        contentType: a.mimeType,
      });
    } catch (e) {
      await this.storage.delete(key).catch(() => undefined);
      if (e instanceof AppError) throw e;
      throw new AppError('VALIDATION_FAILED', 'Upload interrupted');
    }
    const digest = hash.digest('hex');
    if (bytes !== a.sizeBytes || (a.sha256 && a.sha256 !== digest)) {
      await this.storage.delete(key);
      throw new AppError(
        'VALIDATION_FAILED',
        bytes !== a.sizeBytes ? 'File size does not match the declared size' : 'Checksum mismatch',
      );
    }
    const updated = await this.db
      .for(ctx.tenantId)
      .attachments.findOneAndUpdate(
        { _id: a._id, status: 'pending' },
        { $set: { storageKey: key, storedBytes: bytes, sha256: digest } },
        { returnDocument: 'after' },
      );
    return toAttachment(updated!);
  }

  async complete(ctx: TenantContext, uploadId: string): Promise<Attachment> {
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: uploadId });
    if (!a || a.uploaderId !== ctx.userId) throw notFound('Upload');
    if (a.status === 'ready') return toAttachment(a); // idempotent
    if (!a.storageKey || a.storedBytes !== a.sizeBytes) {
      throw new AppError('CONFLICT', 'Upload the file content before completing');
    }
    // The security gate (docs/security.md). While a scan isn't finished the row stays, so asking
    // again goes on; after a warning too, so "Send anyway" doesn't upload the file twice. What is
    // held or blocked is in quarantine by now, and this copy goes.
    const key = a.storageKey;
    try {
      await this.security.stored(ctx, a, { surface: 'file', conversationId: a.conversationId });
    } catch (e) {
      const level = isSecurityBlock((e as AppError).details)
        ? ((e as AppError).details as SecurityBlockDetails).security.level
        : 'pending';
      if (level !== 'pending' && level !== 'low') {
        await this.storage.delete(key).catch(() => undefined);
        await this.db.for(ctx.tenantId).attachments.deleteMany({ _id: a._id, status: 'pending' });
      }
      throw e;
    }
    const { fields, saved } = await this.place(ctx.tenantId, a._id, a.storageKey, a.sizeBytes);
    const check = await this.screener.needed(a);
    const updated = await this.db.for(ctx.tenantId).attachments.findOneAndUpdate(
      { _id: a._id, status: 'pending' },
      {
        $set: {
          status: 'ready',
          completedAt: new Date(),
          ...fields,
          ...(check ? { screen: { status: 'checking', at: new Date() } } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      // Another request completed it first.
      const now = await this.db.for(ctx.tenantId).attachments.findOne({ _id: a._id });
      return toAttachment(now!);
    }
    saved();
    await this.quota.added(ctx.tenantId, a.uploaderId, a.sizeBytes);
    if (!check) return toAttachment(updated);
    return { ...toAttachment(updated), screen: await this.screener.screen(updated) };
  }

  /**
   * Drag a file from one chat (or the Vault) onto another chat (docs/file-sharing.md):
   * a copy of the file for the target chat that shares the original's bytes, like a forward.
   * It waits in the composer until it is sent (`attachmentIds`).
   */
  async share(
    ctx: TenantContext,
    attachmentId: string,
    body: unknown,
    opts: { fromVault?: boolean } = {},
  ): Promise<Attachment> {
    const target = ServerIdSchema.safeParse(
      (body as { conversationId?: unknown } | null)?.conversationId,
    );
    if (!target.success) throw new AppError('VALIDATION_FAILED', 'Choose a conversation');
    const t = this.db.for(ctx.tenantId);
    const src = await t.attachments.findOne({ _id: attachmentId });
    if (!src || src.status !== 'ready' || src.deletedAt || !src.storageKey)
      throw notFound('Attachment');
    if (src.temporary) throw notFound('Attachment');
    if (src.security) throw hiddenError(src);
    await this.assertCanCopyFrom(ctx, src.conversationId, target.data);
    // Vault sharing can be switched off in the console (docs/vault.md), so it has its own route.
    if (isVaultScope(src.conversationId) && !opts.fromVault)
      throw forbidden('Share this file from your Vault');
    await this.conversations.authorize(ctx, target.data, 'message.send');
    await this.conversations.assertTextOnly(ctx, true);
    // A file stored before the security gate existed is checked now; others are known already.
    await this.security.stored(ctx, src, { surface: 'file', conversationId: target.data });
    const now = new Date();
    const copy = await t.attachments.insertOne({
      ...src,
      _id: newId(),
      conversationId: target.data,
      uploaderId: ctx.userId,
      messageId: null,
      createdAt: now,
      completedAt: now,
      copyOf: src.copyOf ?? src._id,
      callId: null,
      callRecordId: null,
      screen: null,
    });
    return { ...toAttachment(copy), screen: await this.screenCopy(copy) };
  }

  /** Files from a private place (Vault, Personal Space) are checked when they are shared. */
  async screenCopy(copy: AttachmentDoc): Promise<SafetyScreen | null> {
    if (!(await this.screener.needed(copy))) return null;
    const screen = { status: 'checking' as const, at: new Date() };
    await this.db.for(copy.tenantId).attachments.updateOne({ _id: copy._id }, { $set: { screen } });
    return this.screener.screen({ ...copy, screen });
  }

  /**
   * Takes a dangerous file back everywhere (docs/security.md → Recall): nobody can open or
   * download it any more, whoever has it. The bytes stay out of reach for the security admins.
   */
  async recall(sha256: string, ref: string, tenantId: string | null): Promise<number> {
    if (!sha256) return 0;
    const col = this.db.raw.collection<AttachmentDoc>('attachments');
    const hit = { sha256, deletedAt: null, ...(tenantId ? { tenantId } : {}) };
    const security = { status: 'blocked' as const, ref, at: new Date() };
    const { modifiedCount } = await col.updateMany(hit, { $set: { security } });
    for await (const row of col.find({ ...hit, messageId: { $ne: null } }))
      await this.screener.announce(row, 'blocked');
    return modifiedCount;
  }

  /** Your own Vault (docs/vault.md), or a conversation you can open. Nobody else's Vault. */
  private async authorizeRead(ctx: TenantContext, scope: string): Promise<void> {
    if (scope === vaultScope(ctx.userId)) return;
    await this.conversations.authorize(ctx, scope, 'conversation.read');
  }

  /** May this person copy a file out of `from` (into another chat, or their Vault)? */
  async assertCanCopyFrom(ctx: TenantContext, from: string, to: string): Promise<void> {
    if (from === vaultScope(ctx.userId)) return;
    const { conversation } = await this.conversations.authorize(ctx, from, 'conversation.read');
    if (conversation.allowForwarding === false && from !== to)
      throw forbidden('Sharing files is turned off in that conversation');
  }

  async get(ctx: TenantContext, attachmentId: string): Promise<AttachmentDoc> {
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: attachmentId });
    if (!a) throw notFound('Attachment');
    await this.authorizeRead(ctx, a.conversationId);
    if (a.status !== 'ready') {
      if (a.uploaderId !== ctx.userId) throw notFound('Attachment');
    }
    // Files of temporary messages come only from POST /v1/messages/:id/view.
    if (a.temporary && a.uploaderId !== ctx.userId) throw notFound('Attachment');
    if (hiddenFrom(a, ctx.userId)) throw hiddenError(a);
    return a;
  }

  private sign(tenantId: string, id: string, exp: number) {
    return this.signPayload(`${tenantId}.${id}.${exp}`);
  }

  /** HMAC for other signed links (e.g. recording exports), with the same key as file links. */
  signPayload(payload: string): string {
    return createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  verifyPayload(payload: string, sig: string): boolean {
    const expected = Buffer.from(this.signPayload(payload));
    const given = Buffer.from(String(sig));
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /**
   * Stores a file the server produced (a call recording) as a ready attachment. The caller
   * links it to a message. Hash and size are taken from the bytes actually stored.
   */
  async ingest(
    tenantId: string,
    meta: Pick<AttachmentDoc, 'conversationId' | 'uploaderId' | 'fileName' | 'mimeType'> & {
      recording: AttachmentDoc['recording'];
      durationMs: number | null;
      callId: string | null;
    },
    body: Readable,
  ): Promise<AttachmentDoc> {
    const t = this.db.for(tenantId);
    const now = new Date();
    const _id = newId();
    const key = this.keyFor(tenantId, { ...meta, _id });
    const hash = createHash('sha256');
    let bytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        bytes += chunk.length;
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    await this.storage.put(key, body, { tenantId, contentType: meta.mimeType }, [meter]);
    if (bytes === 0) {
      await this.storage.delete(key);
      throw new AppError('VALIDATION_FAILED', 'Recording file is empty');
    }
    const { fields, saved } = await this.place(tenantId, _id, key, bytes);
    const doc = await t.attachments.insertOne({
      _id,
      ...meta,
      sizeBytes: bytes,
      storedBytes: bytes,
      sha256: hash.digest('hex'),
      width: null,
      height: null,
      status: 'ready',
      messageId: null,
      createdAt: now,
      completedAt: now,
      deletedAt: null,
      deletedBy: null,
      ...fields,
    });
    saved();
    await this.quota.added(tenantId, meta.uploaderId, bytes);
    return doc;
  }

  /** Where a new file goes: the person's folder in the folder store (docs/storage-quotas.md). */
  private keyFor(
    tenantId: string,
    a: Pick<AttachmentDoc, '_id' | 'uploaderId' | 'mimeType' | 'conversationId'> & {
      recording?: AttachmentDoc['recording'];
    },
  ): string {
    return (
      this.storage.keyFor?.({
        tenantId,
        userId: a.uploaderId,
        attachmentId: a._id,
        mimeType: a.mimeType,
        recording: a.recording ?? null,
        conversationId: a.conversationId,
      }) ?? `${tenantId}/${a._id}`
    );
  }

  /**
   * Hands a verified file to the storage router (Nextcloud test or live mode, see
   * RoutingStorage). Returns the fields to save; a background copy records its outcome later.
   */
  private async place(
    tenantId: string,
    id: string,
    key: string,
    size: number,
  ): Promise<{ fields: Pick<AttachmentDoc, 'storageKey' | 'storage'>; saved: () => void }> {
    if (!this.storage.commit) return { fields: { storageKey: key }, saved: () => {} };
    const c = await this.storage.commit(key, { tenantId, size });
    const at = new Date();
    return {
      fields: {
        storageKey: c.key,
        storage: {
          backend: c.backend,
          mirror: c.mirror
            ? { status: 'copying', at, error: null }
            : c.fallbackError
              ? { status: 'failed', at, error: c.fallbackError }
              : null,
        },
      },
      // Called after the row is written, so a fast copy cannot finish before it exists.
      saved: () => {
        void c.mirror
          ?.then((r) =>
            this.db.for(tenantId).attachments.updateOne(
              { _id: id },
              {
                $set: {
                  'storage.mirror': {
                    status: r.ok ? 'copied' : 'failed',
                    at: new Date(),
                    error: r.error,
                  },
                },
              },
            ),
          )
          .catch(() => undefined);
      },
    };
  }

  /** Opens stored bytes by attachment (for exports), optionally an inclusive byte range. */
  openStored(a: AttachmentDoc, range?: { start: number; end: number }): Readable {
    if (!a.storageKey) throw notFound('Attachment');
    return this.storage.get(a.storageKey, range);
  }

  /**
   * A signed link with its own lifetime, for a file whose access the caller checked (social
   * publishing: Instagram and Threads download media from it while they process the post).
   */
  signedUrlFor(tenantId: string, attachmentId: string, ttlSeconds: number): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const path = `/v1/files/${tenantId}/${attachmentId}?exp=${exp}&sig=${this.sign(tenantId, attachmentId, exp)}`;
    return (this.cfg.PUBLIC_API_URL ?? '') + path;
  }

  /** Removes the bytes and tombstones the row. Returns false if it was already deleted. */
  async erase(tenantId: string, a: AttachmentDoc, by: string | null): Promise<boolean> {
    const at = new Date();
    // Held and blocked files stay for the reviewer (docs/safety.md); everyone else lost them.
    const evidence = !!a.screen?.caseNo && a.screen.status !== 'checking';
    const res = await this.db.for(tenantId).attachments.findOneAndUpdate(
      { _id: a._id, deletedAt: null },
      {
        $set: {
          deletedAt: at,
          deletedBy: by,
          storageKey: null,
          ...(evidence ? { 'screen.key': a.storageKey } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (!res) return false;
    if (a.status === 'ready' && !a.copyOf)
      await this.quota.removed(tenantId, a.uploaderId, a.sizeBytes);
    // Forwarded copies share bytes: delete them only when no live row still points at them.
    if (a.storageKey && !evidence) {
      const shared = await this.db
        .for(tenantId)
        .attachments.countDocuments({ storageKey: a.storageKey, deletedAt: null });
      if (!shared) await this.storage.delete(a.storageKey).catch(() => undefined);
    }
    return true;
  }

  /**
   * A link to a temporary message's file, bound to one viewing session
   * (docs/temporary-messages.md): it stops working when the session closes or ends, and
   * `download` links exist only when the sender allowed downloads. Never cached.
   */
  sessionUrl(
    tenantId: string,
    attachmentId: string,
    sessionId: string,
    ttlSeconds: number,
    download: boolean,
  ): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = this.signPayload(
      `${tenantId}.${attachmentId}.${exp}.${sessionId}.${download ? 1 : 0}`,
    );
    const path = `/v1/files/${tenantId}/${attachmentId}?exp=${exp}&v=${sessionId}&sig=${sig}${download ? '&download=1' : ''}`;
    return (this.cfg.PUBLIC_API_URL ?? '') + path;
  }

  async signedUrl(ctx: TenantContext, attachmentId: string): Promise<AttachmentUrl> {
    const a = await this.get(ctx, attachmentId);
    if (a.temporary) throw notFound('Attachment');
    if (a.status !== 'ready') throw new AppError('CONFLICT', 'Attachment is not ready');
    if (a.deletedAt) throw new AppError('NOT_FOUND', 'This file was deleted');
    // The same link for 5 minutes at a time, so the browser and phone caches keep the bytes
    // across chat switches and refreshes instead of downloading them again.
    const exp = stableExpiry(Date.now());
    const path = `/v1/files/${ctx.tenantId}/${a._id}?exp=${exp}&sig=${this.sign(ctx.tenantId, a._id, exp)}`;
    return {
      url: (this.cfg.PUBLIC_API_URL ?? '') + path,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  /**
   * Signed links for many chat files in one request (a chat full of photos used to ask once
   * per file). Files the caller can't read, or that aren't ready, are left out.
   */
  async signedUrls(
    ctx: TenantContext,
    body: unknown,
  ): Promise<{ items: (AttachmentUrl & { attachmentId: string })[] }> {
    const ids = attachmentIdList(body);
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find({ _id: { $in: ids } })
      .toArray();
    const allowed = new Set<string>();
    for (const conversationId of new Set(rows.map((r) => r.conversationId))) {
      try {
        await this.authorizeRead(ctx, conversationId);
        allowed.add(conversationId);
      } catch {
        /* not a member: leave its files out */
      }
    }
    const exp = stableExpiry(Date.now());
    const items = rows
      .filter(
        (a) =>
          allowed.has(a.conversationId) &&
          a.status === 'ready' &&
          !a.deletedAt &&
          !a.temporary &&
          !hiddenFrom(a, ctx.userId),
      )
      .map((a) => ({
        attachmentId: a._id,
        url:
          (this.cfg.PUBLIC_API_URL ?? '') +
          `/v1/files/${ctx.tenantId}/${a._id}?exp=${exp}&sig=${this.sign(ctx.tenantId, a._id, exp)}`,
        expiresAt: new Date(exp * 1000).toISOString(),
      }));
    return { items };
  }

  /**
   * One signed link that downloads several files as a single ZIP ("Download all").
   * Access is checked now; the link is the capability, like a file link.
   */
  async bundleUrl(ctx: TenantContext, body: unknown): Promise<AttachmentUrl & { count: number }> {
    const ids = attachmentIdList(body);
    const { items } = await this.signedUrls(ctx, { attachmentIds: ids });
    if (!items.length) throw new AppError('NOT_FOUND', 'None of these files can be downloaded');
    const list = items.map((i) => i.attachmentId).join(',');
    const exp = Math.floor(Date.now() / 1000) + DOWNLOAD_URL_TTL_SECONDS;
    const sig = this.signPayload(`bundle.${ctx.tenantId}.${list}.${exp}`);
    return {
      url:
        (this.cfg.PUBLIC_API_URL ?? '') +
        `/v1/file-bundles/${ctx.tenantId}?ids=${list}&exp=${exp}&sig=${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
      count: items.length,
    };
  }

  /** Verifies a bundle link and returns the files to put in the ZIP, in order. */
  async openBundle(tenantId: string, ids: string, exp: string, sig: string) {
    const e = Number(exp);
    if (!Number.isInteger(e) || e < Date.now() / 1000)
      throw new AppError('FORBIDDEN', 'Link expired');
    if (!this.verifyPayload(`bundle.${tenantId}.${ids}.${e}`, String(sig)))
      throw new AppError('FORBIDDEN', 'Invalid link');
    const list = String(ids).split(',');
    const rows = await this.db
      .for(tenantId)
      .attachments.find({ _id: { $in: list } })
      .toArray();
    const byId = new Map(rows.map((r) => [r._id, r]));
    return list
      .map((id) => byId.get(id))
      .filter(
        (a): a is AttachmentDoc =>
          !!a && a.status === 'ready' && !!a.storageKey && !a.deletedAt && !a.screen && !a.security,
      )
      .map((a) => ({
        fileName: a.fileName,
        size: a.sizeBytes,
        open: () => this.storage.get(a.storageKey!),
      }));
  }

  /**
   * A signed link for a file whose access the caller already checked itself (Sampledge
   * Network status media, which has no conversation).
   */
  async signedUrlUnchecked(tenantId: string, attachmentId: string): Promise<AttachmentUrl | null> {
    const a = await this.db.for(tenantId).attachments.findOne({ _id: attachmentId });
    if (!a || a.status !== 'ready' || a.deletedAt || a.temporary || a.screen || a.security)
      return null;
    const exp = Math.floor(Date.now() / 1000) + DOWNLOAD_URL_TTL_SECONDS;
    const path = `/v1/files/${tenantId}/${a._id}?exp=${exp}&sig=${this.sign(tenantId, a._id, exp)}`;
    return {
      url: (this.cfg.PUBLIC_API_URL ?? '') + path,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  /**
   * Signed links for many status files at once (one query). The expiry is rounded up to a
   * 5-minute step, so every fetch of the feed within that step hands out the same link: the
   * browser and phone caches keep the bytes, and a player that is already showing a file
   * isn't reloaded because its link changed. A link still lasts at least the usual TTL.
   */
  async stableSignedUrls(
    tenantId: string,
    attachmentIds: string[],
    /** `held`: for a moderator, also what waits for a decision. */
    opts: { held?: boolean } = {},
  ): Promise<Map<string, AttachmentUrl & { mimeType: string }>> {
    const out = new Map<string, AttachmentUrl & { mimeType: string }>();
    if (!attachmentIds.length) return out;
    const rows = await this.db
      .for(tenantId)
      .attachments.find(
        { _id: { $in: [...new Set(attachmentIds)] } },
        {
          projection: {
            _id: 1,
            status: 1,
            deletedAt: 1,
            mimeType: 1,
            temporary: 1,
            screen: 1,
            security: 1,
          },
        },
      )
      .toArray();
    const exp = stableExpiry(Date.now());
    for (const a of rows) {
      if (a.status !== 'ready' || a.deletedAt || a.temporary || a.security) continue;
      if (a.screen && !(opts.held && a.screen.status === 'held')) continue;
      const path = `/v1/files/${tenantId}/${a._id}?exp=${exp}&sig=${this.sign(tenantId, a._id, exp)}`;
      out.set(a._id, {
        url: (this.cfg.PUBLIC_API_URL ?? '') + path,
        expiresAt: new Date(exp * 1000).toISOString(),
        mimeType: a.mimeType,
      });
    }
    return out;
  }

  /** Upload ticket for status media: not tied to a conversation (`status:<userId>`). */
  async createStatusUpload(
    ctx: TenantContext,
    req: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      width?: number;
      height?: number;
      durationMs?: number;
    },
  ): Promise<UploadTicket> {
    return this.createScopedUpload(ctx, `status:${ctx.userId}`, req);
  }

  /**
   * Upload ticket for media that belongs to no conversation, tagged with a scope such as
   * `status:<userId>` or `post:<userId>` that the owning feature checks before using it.
   */
  async createScopedUpload(
    ctx: TenantContext,
    scope: string,
    req: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      width?: number;
      height?: number;
      durationMs?: number;
    },
  ): Promise<UploadTicket> {
    await this.rateLimit.consume('upload', `${ctx.tenantId}:${ctx.userId}`);
    await this.quota.assertCanStore(ctx.tenantId, ctx.userId, req.sizeBytes);
    const doc = await this.db.for(ctx.tenantId).attachments.insertOne({
      conversationId: scope,
      uploaderId: ctx.userId,
      fileName: req.fileName,
      // "audio/webm;codecs=opus" from a recorder is stored as "audio/webm", so it plays inline.
      mimeType: req.mimeType.toLowerCase().split(';')[0]!.trim(),
      sizeBytes: req.sizeBytes,
      storedBytes: null,
      sha256: null,
      width: req.width ?? null,
      height: req.height ?? null,
      status: 'pending',
      storageKey: null,
      messageId: null,
      createdAt: new Date(),
      completedAt: null,
      recording: null,
      durationMs: req.durationMs ?? null,
      callId: null,
      deletedAt: null,
      deletedBy: null,
    });
    return {
      uploadId: doc._id,
      uploadUrl: `/v1/uploads/${doc._id}/content`,
      expiresAt: new Date(doc.createdAt.getTime() + UPLOAD_TICKET_TTL_SECONDS * 1000).toISOString(),
      attachment: toAttachment(doc),
    };
  }

  /** Verifies a signed URL and returns what to stream. No bearer token: the signature is the capability. */
  async openSigned(
    tenantId: string,
    id: string,
    exp: string,
    sig: string,
    session?: { id?: string; download: boolean },
  ) {
    const e = Number(exp);
    if (!Number.isInteger(e) || e < Date.now() / 1000)
      throw new AppError('FORBIDDEN', 'Link expired');
    const sessionId = session?.id ? String(session.id) : null;
    const expected = Buffer.from(
      sessionId
        ? this.signPayload(`${tenantId}.${id}.${e}.${sessionId}.${session?.download ? 1 : 0}`)
        : this.sign(tenantId, id, e),
    );
    const given = Buffer.from(String(sig));
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new AppError('FORBIDDEN', 'Invalid link');
    }
    const a = await this.db.for(tenantId).attachments.findOne({ _id: id });
    if (!a || a.status !== 'ready' || !a.storageKey || a.deletedAt) throw notFound('Attachment');
    if (a.security || a.screen?.status === 'blocked') throw hiddenError(a);
    // Temporary message files (docs/temporary-messages.md): only session links, and only while
    // that viewing session is open. Ordinary links (even old ones) are refused.
    if (a.temporary || sessionId) {
      if (!a.temporary || !sessionId || !(await this.sessionOpen(tenantId, a, sessionId)))
        throw notFound('Attachment');
    }
    // Status media: the link only works while its status is still up. Links are handed out
    // only to people allowed to see the status, and last minutes, not the status's lifetime.
    if (a.conversationId.startsWith('status:')) {
      const live = await this.db
        .for(tenantId)
        .network_statuses.findOne(
          { attachmentId: a._id, expiresAt: { $gt: new Date() } },
          { projection: { _id: 1 } },
        );
      if (!live) throw notFound('Attachment');
    }
    const key = a.storageKey;
    // The row is there but the bytes are not (for example the files folder was not on a
    // persistent volume and the container was recreated). Answer 404 before any header is
    // sent, instead of a 200 that breaks mid-stream and leaves players black.
    if (this.storage.exists && !(await this.storage.exists(key))) {
      this.log.warn(`File ${a._id} (workspace ${tenantId}) is missing from storage (${key})`);
      throw notFound('File');
    }
    return {
      /** Opens the bytes, optionally an inclusive byte range. */
      open: (range?: { start: number; end: number }) => this.storage.get(key, range),
      fileName: a.fileName,
      mimeType: a.mimeType,
      size: a.sizeBytes,
      inline: INLINE_TYPES.test(a.mimeType),
      /** Temporary message file: never cached. */
      temporary: !!a.temporary,
    };
  }

  /** Is this viewing session of the file's temporary message still open? */
  private async sessionOpen(tenantId: string, a: AttachmentDoc, sessionId: string) {
    if (!a.messageId) return false;
    const m = await this.db
      .for(tenantId)
      .messages.findOne(
        { _id: a.messageId, deletedAt: null },
        { projection: { viewSessions: 1, metadata: 1 } },
      );
    if (!m) return false;
    const due = m.metadata?.expiresAt;
    if (typeof due === 'string' && Date.parse(due) <= Date.now()) return false;
    const now = new Date();
    return (m.viewSessions ?? []).some((s) => s.id === sessionId && !s.closedAt && s.endsAt > now);
  }
}
