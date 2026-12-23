import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Filter } from 'mongodb';
import {
  ClearStorageSchema,
  DOWNLOAD_URL_TTL_SECONDS,
  SetMemberStorageSchema,
  SetWorkspaceCapacitySchema,
  STORAGE_FILE_SORTS,
  STORAGE_KINDS,
  STORAGE_KIND_INFO,
  StorageExportSchema,
  StoragePolicySchema,
  StorageKindSchema,
  StorageSelectionSchema,
  isVaultScope,
  storageKindOf,
  storageLevel,
  tenantCan,
  type AdminStorage,
  type ChatUsage,
  type ClearStorageResult,
  type KindUsage,
  type MyStorage,
  type StorageExportLink,
  type StorageFile,
  type StorageFilePage,
  type StorageFileSort,
  type StorageKind,
  type StorageMemberRow,
  type StorageSelection,
  type VaultBackupLinks,
  type WorkspaceCapacity,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AttachmentDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { MinutesService } from '../minutes/minutes.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StorageQuotaService } from './storage-quota.service.js';

const DAY = 86_400_000;
/** Most files one Delete or Download handles (the screen asks again for the rest). */
const MAX_BATCH = 2000;
/** One backup ZIP: ZIPs past 4 GB need an extension many tools lack. */
const BACKUP_PART_BYTES = 2 * 1024 ** 3;
const BACKUP_PART_FILES = 1000;
const EXPORT_TTL_S = DOWNLOAD_URL_TTL_SECONDS;
const exportKey = (token: string) => `storage:export:${token}`;

/** Original files a person uploaded that still exist (forwarded copies are free). */
function chargedTo(userId: string): Filter<AttachmentDoc> {
  return {
    uploaderId: userId,
    status: 'ready',
    deletedAt: null,
    $or: [{ copyOf: null }, { copyOf: { $exists: false } }],
  } as Filter<AttachmentDoc>;
}

/** A Mongo condition matching one Manage storage group (same rules as storageKindOf). */
function kindMatch(kind: StorageKind): Filter<AttachmentDoc> {
  const plain = {
    conversationId: { $not: /^(status|post):/ },
    $or: [{ recording: null }, { recording: { $exists: false } }],
  };
  switch (kind) {
    case 'status':
      return { conversationId: /^status:/ } as Filter<AttachmentDoc>;
    case 'posts':
      return { conversationId: /^post:/ } as Filter<AttachmentDoc>;
    case 'voice':
      return { conversationId: { $not: /^(status|post):/ }, recording: 'voice' } as never;
    case 'recordings':
      return {
        conversationId: { $not: /^(status|post):/ },
        recording: { $in: ['video', 'screen', 'call'] },
      } as never;
    case 'photos':
      return { ...plain, mimeType: /^image\// } as never;
    case 'videos':
      return { ...plain, mimeType: /^video\// } as never;
    case 'audio':
      return { ...plain, mimeType: /^audio\// } as never;
    case 'documents':
    case 'other': {
      const media = { mimeType: { $not: /^(image|video|audio)\// } };
      return { ...plain, ...media } as never;
    }
  }
}

interface ExportJob {
  tenantId: string;
  userId: string;
  ids: string[];
  /** chat.txt (or similar) put first in the ZIP. */
  text: { fileName: string; body: string } | null;
  zipName: string;
  /** Vault backups: each file's folder inside the ZIP. */
  folders?: Record<string, string>;
  /** Vault backups: one ZIP of a set. The backup counts once every ZIP has been sent in full. */
  backup?: { id: string; part: number; parts: number };
}

/**
 * Manage storage (docs/storage-quotas.md): what uses a person's space, their biggest files,
 * downloading files or a chat export as a ZIP, and deleting files to free space; the owner's
 * shares and retention; the console's capacity per workspace and defaults.
 */
@Injectable()
export class StorageService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly quota: StorageQuotaService,
    private readonly attachments: AttachmentsService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly minutes: MinutesService,
    private readonly holds: LegalHoldsService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  // ─── Manage storage (everyone) ───────────────────────────────────────────

  async me(ctx: TenantContext): Promise<MyStorage> {
    const policy = await this.quota.policy(ctx.tenantId);
    const [me, ws, tenant, groups] = await Promise.all([
      this.quota.quota(ctx.tenantId, ctx.userId, policy),
      policy.personal ? null : this.quota.workspaceUsage(ctx.tenantId),
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }),
      this.db
        .for(ctx.tenantId)
        .attachments.aggregate<{
          _id: { c: string; m: string; r: string | null };
          bytes: number;
          files: number;
        }>([
          { $match: chargedTo(ctx.userId) },
          {
            $group: {
              _id: { c: '$conversationId', m: '$mimeType', r: '$recording' },
              bytes: { $sum: '$sizeBytes' },
              files: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);
    const kinds = new Map<StorageKind, KindUsage>();
    const chats = new Map<string, { bytes: number; files: number }>();
    for (const g of groups) {
      const kind = storageKindOf({
        mimeType: g._id.m,
        recording: (g._id.r ?? null) as never,
        conversationId: g._id.c,
      });
      const k = kinds.get(kind) ?? { kind, bytes: 0, files: 0 };
      k.bytes += g.bytes;
      k.files += g.files;
      kinds.set(kind, k);
      const chatId = g._id.c.startsWith('status:')
        ? 'status:'
        : g._id.c.startsWith('post:')
          ? 'post:'
          : g._id.c;
      const c = chats.get(chatId) ?? { bytes: 0, files: 0 };
      c.bytes += g.bytes;
      c.files += g.files;
      chats.set(chatId, c);
    }
    const titles = await this.chatTitles(ctx, [...chats.keys()]);
    const byChat: ChatUsage[] = [...chats.entries()]
      .map(([id, v]) => ({ conversationId: id, ...titles(id), ...v }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 100);
    const wsLevel = ws ? storageLevel(ws.bytes, policy.capacityBytes) : 'ok';
    return {
      account: policy.personal ? 'personal' : 'workspace',
      me,
      workspace: ws
        ? {
            name: tenant?.name ?? 'Workspace',
            capacityBytes: policy.capacityBytes,
            usedBytes: ws.bytes,
            level: wsLevel,
          }
        : null,
      blockedBy: me.level === 'full' ? 'me' : wsLevel === 'full' ? 'workspace' : null,
      byKind: STORAGE_KINDS.map((k) => kinds.get(k)).filter((k): k is KindUsage => !!k?.files),
      byChat,
      retention: policy.retention.enabled ? policy.retention : null,
      store: this.storage.primary === 'gridfs' ? 'database' : 'disk',
    };
  }

  /** Names for chats in Manage storage: group names, the other person in a DM, "Status". */
  async chatTitles(ctx: TenantContext, ids: string[]) {
    const t = this.db.for(ctx.tenantId);
    const real = ids.filter((i) => !i.includes(':'));
    const convs = real.length
      ? await t.conversations
          .find({ _id: { $in: real } }, { projection: { kind: 1, name: 1, dmKey: 1 } })
          .toArray()
      : [];
    const other = (dmKey?: string) => dmKey?.split(':').find((u) => u !== ctx.userId) ?? null;
    const people = convs.map((c) => (c.kind === 'dm' ? other(c.dmKey) : null)).filter(Boolean);
    const users = people.length
      ? await t.users
          .find({ _id: { $in: people as string[] } }, { projection: { displayName: 1 } })
          .toArray()
      : [];
    const names = new Map(users.map((u) => [u._id, u.displayName]));
    const byId = new Map(convs.map((c) => [c._id, c]));
    return (id: string): Pick<ChatUsage, 'title' | 'kind'> => {
      if (id.startsWith('status:')) return { title: 'Status updates', kind: 'status' };
      if (id.startsWith('post:')) return { title: 'Posts', kind: 'posts' };
      if (isVaultScope(id)) return { title: 'Vault', kind: 'other' };
      if (id.startsWith('kh:')) return { title: 'Knowledge Hub', kind: 'other' };
      const c = byId.get(id);
      if (!c) return { title: 'Other files', kind: 'other' };
      if (c.kind === 'dm')
        return { title: names.get(other(c.dmKey) ?? '') ?? 'Direct message', kind: 'dm' };
      if (c.kind === 'personal') return { title: 'Notes to self', kind: 'dm' };
      const channel = c.kind !== 'group';
      return {
        title: c.name ?? (channel ? 'Channel' : 'Group'),
        kind: channel ? 'channel' : 'group',
      };
    };
  }

  private selectionFilter(
    userId: string,
    sel: StorageSelection | undefined,
  ): Filter<AttachmentDoc> {
    const and: Filter<AttachmentDoc>[] = [chargedTo(userId)];
    if (!sel) return and[0]!;
    if (sel.attachmentIds?.length) and.push({ _id: { $in: sel.attachmentIds } });
    if (sel.conversationId) {
      if (sel.conversationId === 'status:') and.push({ conversationId: /^status:/ } as never);
      else if (sel.conversationId === 'post:') and.push({ conversationId: /^post:/ } as never);
      else and.push({ conversationId: sel.conversationId });
    }
    if (sel.kinds?.length) and.push({ $or: sel.kinds.map(kindMatch) } as never);
    if (sel.olderThanDays !== undefined)
      and.push({ createdAt: { $lte: new Date(Date.now() - sel.olderThanDays * DAY) } });
    if (sel.minBytes !== undefined) and.push({ sizeBytes: { $gte: sel.minBytes } });
    return { $and: and } as Filter<AttachmentDoc>;
  }

  /** Matching rows, filtered by kind in code too (documents vs other share a Mongo match). */
  private async select(
    ctx: TenantContext,
    sel: StorageSelection | undefined,
    opts: { sort?: StorageFileSort; skip?: number; limit?: number } = {},
  ): Promise<AttachmentDoc[]> {
    const sort: Record<string, 1 | -1> =
      opts.sort === 'oldest'
        ? { createdAt: 1 }
        : opts.sort === 'newest'
          ? { createdAt: -1 }
          : { sizeBytes: -1, createdAt: 1 };
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find(this.selectionFilter(ctx.userId, sel), {
        sort,
        skip: opts.skip ?? 0,
        limit: opts.limit ?? MAX_BATCH,
      })
      .toArray();
    const kinds = sel?.kinds?.length ? new Set(sel.kinds) : null;
    return kinds ? rows.filter((r) => kinds.has(storageKindOf(r))) : rows;
  }

  async files(ctx: TenantContext, q: Record<string, string | undefined>): Promise<StorageFilePage> {
    const kind = q.kind ? parse(StorageKindSchema, q.kind) : undefined;
    const sort = (STORAGE_FILE_SORTS as readonly string[]).includes(q.sort ?? '')
      ? (q.sort as StorageFileSort)
      : 'largest';
    const offset = Math.max(0, Math.floor(Number(q.offset) || 0));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(q.limit) || 50)));
    const sel: StorageSelection = {
      ...(q.conversationId ? { conversationId: q.conversationId } : {}),
      ...(kind ? { kinds: [kind] } : {}),
      ...(q.minBytes ? { minBytes: Math.max(0, Math.floor(Number(q.minBytes) || 0)) } : {}),
      ...(q.olderThanDays
        ? { olderThanDays: Math.max(0, Math.floor(Number(q.olderThanDays) || 0)) }
        : {}),
    };
    const filter = this.selectionFilter(ctx.userId, Object.keys(sel).length ? sel : undefined);
    const t = this.db.for(ctx.tenantId);
    // Documents and Other share a Mongo match; split them in code (pages stay correct enough
    // for the list, and totals below are exact).
    const page = await this.select(ctx, Object.keys(sel).length ? sel : undefined, {
      sort,
      skip: offset,
      limit: limit + 1,
    });
    const [tot] = await t.attachments
      .aggregate<{ n: number; bytes: number }>([
        { $match: filter },
        { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$sizeBytes' } } },
      ])
      .toArray();
    const more = page.length > limit;
    const items = page.slice(0, limit);
    const titles = await this.chatTitles(ctx, [
      ...new Set(
        items.map((i) =>
          i.conversationId.startsWith('status:')
            ? 'status:'
            : i.conversationId.startsWith('post:')
              ? 'post:'
              : i.conversationId,
        ),
      ),
    ]);
    const scopes = await this.holds.activeScopes(ctx.tenantId).catch(() => []);
    const thumbs = await this.attachments.stableSignedUrls(
      ctx.tenantId,
      items.filter((i) => i.mimeType.startsWith('image/')).map((i) => i._id),
    );
    return {
      items: items.map((a): StorageFile => ({
        attachmentId: a._id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        kind: storageKindOf(a),
        sizeBytes: a.sizeBytes,
        createdAt: a.createdAt.toISOString(),
        conversationId: a.conversationId,
        chatTitle: titles(
          a.conversationId.startsWith('status:')
            ? 'status:'
            : a.conversationId.startsWith('post:')
              ? 'post:'
              : a.conversationId,
        ).title,
        held: LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        }),
        thumbUrl: thumbs.get(a._id)?.url ?? null,
      })),
      next: more ? offset + limit : null,
      total: tot?.n ?? 0,
      totalBytes: tot?.bytes ?? 0,
    };
  }

  /**
   * Deletes the person's own files (for everyone in the chat, like Teams). Files under a legal
   * hold stay (docs/compliance.md). `dryRun` only counts, for the confirmation.
   */
  async clear(ctx: TenantContext, body: unknown): Promise<ClearStorageResult> {
    const req = parse(ClearStorageSchema, body);
    const rows = await this.select(ctx, req.selection, { sort: 'oldest' });
    const scopes = await this.holds.activeScopes(ctx.tenantId).catch(() => []);
    const held = (a: AttachmentDoc) =>
      LegalHoldsService.covers(scopes, {
        conversationId: a.conversationId,
        occurredAt: a.createdAt,
        kind: 'message',
      });
    const go = rows.filter((r) => !held(r));
    const result = {
      files: go.length,
      bytes: go.reduce((n, r) => n + r.sizeBytes, 0),
      held: rows.length - go.length,
      dryRun: req.dryRun,
    };
    if (!req.dryRun && go.length) {
      for (const a of go) await this.eraseFile(ctx.tenantId, a, ctx.userId);
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'storage.files_deleted',
        target: { type: 'user', id: ctx.userId },
        metadata: { files: result.files, bytes: result.bytes, held: result.held },
      });
    }
    return { ...result, me: await this.quota.quota(ctx.tenantId, ctx.userId) };
  }

  /** Removes bytes and shows "file deleted" in the message on every device. */
  async eraseFile(tenantId: string, a: AttachmentDoc, by: string | null) {
    if (!(await this.attachments.erase(tenantId, a, by))) return;
    if (a.messageId)
      await this.messages
        .markAttachmentDeleted(tenantId, a.messageId, a._id, new Date())
        .catch(() => undefined);
    if (a.recording)
      this.realtime.toConversation(tenantId, a.conversationId, 'recording:changed', {
        recordingId: a._id,
        conversationId: a.conversationId,
        deleted: true,
      });
  }

  /** One link that downloads the chosen files, or a chat with its messages, as a ZIP. */
  async export(ctx: TenantContext, body: unknown): Promise<StorageExportLink> {
    const req = parse(StorageExportSchema, body ?? {});
    let job: ExportJob;
    if (req.chatId) {
      const loaded = await this.conversations.authorize(ctx, req.chatId, 'conversation.read');
      const access = await this.minutes.exportAccess(ctx, req.chatId);
      if (!access.allowed) throw forbidden(access.reason ?? 'You can’t export this chat');
      const text = await this.minutes.exportChat(ctx, req.chatId, {
        format: 'txt',
        includeSystem: false,
        ...(req.tz ? { tz: req.tz } : {}),
      });
      const media = req.includeMedia
        ? await this.db
            .for(ctx.tenantId)
            .attachments.find(
              { conversationId: req.chatId, status: 'ready', deletedAt: null },
              { sort: { createdAt: 1 }, limit: MAX_BATCH, projection: { _id: 1 } },
            )
            .toArray()
        : [];
      const titles = await this.chatTitles(ctx, [req.chatId]);
      const name = titles(req.chatId).title || loaded.conversation.name || 'Chat';
      job = {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        ids: media.map((m) => m._id),
        text: { fileName: 'chat.txt', body: text.body.toString('utf8') },
        zipName: `SampConnect chat - ${name}`,
      };
    } else {
      const sel = req.selection ? parse(StorageSelectionSchema, req.selection) : undefined;
      const rows = await this.select(ctx, sel, { sort: 'oldest' });
      if (!rows.length) throw new AppError('NOT_FOUND', 'No files to download');
      job = {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        ids: rows.map((r) => r._id),
        text: null,
        zipName: 'SampConnect files',
      };
    }
    const rows = job.ids.length
      ? await this.db
          .for(ctx.tenantId)
          .attachments.find({ _id: { $in: job.ids } }, { projection: { sizeBytes: 1 } })
          .toArray()
      : [];
    const token = randomBytes(24).toString('base64url');
    await this.redis.set(exportKey(token), JSON.stringify(job), 'EX', EXPORT_TTL_S);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'storage.exported',
      target: req.chatId
        ? { type: 'conversation', id: req.chatId }
        : { type: 'user', id: ctx.userId },
      metadata: { files: job.ids.length, chat: !!req.chatId },
    });
    return {
      url: `${this.cfg.PUBLIC_API_URL ?? ''}/v1/storage-exports/${token}`,
      expiresAt: new Date(Date.now() + EXPORT_TTL_S * 1000).toISOString(),
      files: job.ids.length,
      bytes: rows.reduce((n, r) => n + r.sizeBytes, 0),
      fileName: `${job.zipName.replace(/[^\w .-]+/g, '').slice(0, 80) || 'SampConnect'}.zip`,
    };
  }

  /**
   * A Vault backup as ZIP links (docs/vault.md → Backup). The ZIPs stay under 2 GB each: bigger
   * ones can't be opened everywhere. `folder` is where the file goes inside the ZIP.
   */
  async backupLinks(
    ctx: TenantContext,
    files: { attachmentId: string; sizeBytes: number; folder: string }[],
  ): Promise<VaultBackupLinks> {
    const groups: (typeof files)[] = [];
    let size = 0;
    for (const f of files) {
      const cur = groups[groups.length - 1];
      if (!cur || cur.length >= BACKUP_PART_FILES || size + f.sizeBytes > BACKUP_PART_BYTES) {
        groups.push([f]);
        size = f.sizeBytes;
      } else {
        cur.push(f);
        size += f.sizeBytes;
      }
    }
    const id = randomBytes(12).toString('hex');
    const day = new Date().toISOString().slice(0, 10);
    const parts: VaultBackupLinks['parts'] = [];
    for (const [i, g] of groups.entries()) {
      const token = randomBytes(24).toString('base64url');
      const zipName = `SampConnect Vault ${day}${groups.length > 1 ? ` part ${i + 1} of ${groups.length}` : ''}`;
      const job: ExportJob = {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        ids: g.map((f) => f.attachmentId),
        text: null,
        zipName,
        folders: Object.fromEntries(g.map((f) => [f.attachmentId, f.folder])),
        backup: { id, part: i + 1, parts: groups.length },
      };
      await this.redis.set(exportKey(token), JSON.stringify(job), 'EX', EXPORT_TTL_S);
      parts.push({
        url: `${this.cfg.PUBLIC_API_URL ?? ''}/v1/storage-exports/${token}`,
        fileName: `${zipName}.zip`,
        files: g.length,
        bytes: g.reduce((n, f) => n + f.sizeBytes, 0),
      });
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'storage.exported',
      target: { type: 'user', id: ctx.userId },
      metadata: { files: files.length, chat: false, vault: true },
    });
    return { parts, files: files.length, bytes: files.reduce((n, f) => n + f.sizeBytes, 0) };
  }

  /** A ZIP was sent to the end. A backup is only recorded once all of its ZIPs were. */
  private async exported(job: ExportJob): Promise<void> {
    if (!job.backup) return;
    const key = `storage:backup:${job.backup.id}`;
    await this.redis.sadd(key, String(job.backup.part));
    await this.redis.expire(key, 86_400);
    if ((await this.redis.scard(key)) < job.backup.parts) return;
    await this.db
      .for(job.tenantId)
      .vault_prefs.updateOne(
        { userId: job.userId },
        { $set: { lastBackupAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
    this.realtime.toUser(job.tenantId, job.userId, 'vault:changed', { scope: 'prefs' });
  }

  /** Opens an export link: the text entry and the files, in order. No bearer: the token is the capability. */
  async openExport(token: string) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw notFound('Download');
    const raw = await this.redis.get(exportKey(token));
    if (!raw)
      throw new AppError('FORBIDDEN', 'This download link has expired. Start the download again.');
    const job = JSON.parse(raw) as ExportJob;
    const rows = job.ids.length
      ? await this.db
          .for(job.tenantId)
          .attachments.find({ _id: { $in: job.ids } })
          .toArray()
      : [];
    const byId = new Map(rows.map((r) => [r._id, r]));
    const files = job.ids
      .map((id) => byId.get(id))
      .filter(
        (a): a is AttachmentDoc => !!a && a.status === 'ready' && !!a.storageKey && !a.deletedAt,
      )
      .map((a) => ({
        fileName: a.fileName,
        folder: job.folders?.[a._id] ?? STORAGE_KIND_FOLDER(a),
        exists: async () => (await this.storage.exists?.(a.storageKey!)) !== false,
        open: () => this.storage.get(a.storageKey!),
      }));
    return {
      zipName: `${job.zipName.replace(/[^\w .-]+/g, '').slice(0, 80) || 'SampConnect'}.zip`,
      text: job.text,
      files,
      done: () => this.exported(job),
    };
  }

  // ─── workspace owner ─────────────────────────────────────────────────────

  private assertManage(ctx: TenantContext) {
    if (!tenantCan(ctx, 'storage.manage'))
      throw forbidden(
        'Only the workspace owner, or a super admin they allowed, can manage storage.',
      );
  }

  async capacity(tenantId: string): Promise<WorkspaceCapacity> {
    const t = this.db.for(tenantId);
    const [policy, used, allocated, members] = await Promise.all([
      this.quota.policy(tenantId),
      this.quota.workspaceUsage(tenantId),
      this.allocatedBytes(tenantId),
      t.users.countDocuments({ status: 'active' }),
    ]);
    return {
      capacityBytes: policy.capacityBytes,
      source: policy.capacitySource,
      usedBytes: used.bytes,
      files: used.files,
      allocatedBytes: allocated,
      members,
    };
  }

  /** Own shares plus the default share for everyone without one. */
  private async allocatedBytes(
    tenantId: string,
    change?: { userId: string; bytes: number | null },
    memberDefault?: number | null,
  ) {
    const t = this.db.for(tenantId);
    const policy = await this.quota.policy(tenantId);
    const def = memberDefault === undefined ? policy.memberDefaultBytes : memberDefault;
    const [allocs, active] = await Promise.all([
      t.storage_allocations.find({}).toArray(),
      t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray(),
    ]);
    const own = new Map(allocs.map((a) => [a.userId, a.bytes]));
    if (change) {
      if (change.bytes === null) own.delete(change.userId);
      else own.set(change.userId, change.bytes);
    }
    let sum = 0;
    for (const u of active) sum += own.get(u._id) ?? def ?? 0;
    return sum;
  }

  async admin(ctx: TenantContext): Promise<AdminStorage> {
    this.assertManage(ctx);
    const t = this.db.for(ctx.tenantId);
    const [capacity, policy, users, memberships, usage, allocs, hold, kinds] = await Promise.all([
      this.capacity(ctx.tenantId),
      this.quota.policy(ctx.tenantId),
      t.users
        .find(
          {},
          { projection: { displayName: 1, email: 1, status: 1, avatarKey: 1, linkedAvatarUrl: 1 } },
        )
        .toArray(),
      t.memberships.find({}, { projection: { userId: 1, role: 1 } }).toArray(),
      t.storage_usage.find({}).toArray(),
      t.storage_allocations.find({}).toArray(),
      this.holds.hasActiveHold(ctx.tenantId).catch(() => false),
      t.attachments
        .aggregate<{
          _id: { c: string; m: string; r: string | null };
          bytes: number;
          files: number;
        }>([
          {
            $match: {
              status: 'ready',
              deletedAt: null,
              $or: [{ copyOf: null }, { copyOf: { $exists: false } }],
            },
          },
          {
            $group: {
              _id: { c: { $substrCP: ['$conversationId', 0, 7] }, m: '$mimeType', r: '$recording' },
              bytes: { $sum: '$sizeBytes' },
              files: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);
    const role = new Map(memberships.map((m) => [m.userId, m.role]));
    const used = new Map(usage.map((u) => [u.userId, u]));
    const own = new Map(allocs.map((a) => [a.userId, a.bytes]));
    const members: StorageMemberRow[] = users
      .filter((u) => role.has(u._id))
      .map((u) => {
        const allocation = own.get(u._id) ?? null;
        const limit = allocation ?? policy.memberDefaultBytes;
        const usedBytes = Math.max(0, used.get(u._id)?.bytes ?? 0);
        return {
          userId: u._id,
          displayName: u.displayName,
          email: u.email,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
          role: role.get(u._id) ?? 'member',
          status: (u.status === 'deactivated' ? 'deactivated' : 'active') as
            'active' | 'deactivated',
          usedBytes,
          files: Math.max(0, used.get(u._id)?.files ?? 0),
          allocationBytes: allocation,
          limitBytes: limit,
          level: storageLevel(usedBytes, limit),
        };
      })
      .sort((a, b) => b.usedBytes - a.usedBytes);
    const byKind = new Map<StorageKind, KindUsage>();
    for (const g of kinds) {
      const kind = storageKindOf({
        mimeType: g._id.m,
        recording: (g._id.r ?? null) as never,
        conversationId: g._id.c,
      });
      const k = byKind.get(kind) ?? { kind, bytes: 0, files: 0 };
      k.bytes += g.bytes;
      k.files += g.files;
      byKind.set(kind, k);
    }
    return {
      capacity,
      memberDefaultBytes: policy.memberDefaultBytes,
      retention: policy.retention,
      unallocatedBytes:
        capacity.capacityBytes === null ? null : capacity.capacityBytes - capacity.allocatedBytes,
      byKind: STORAGE_KINDS.map((k) => byKind.get(k)).filter((k): k is KindUsage => !!k?.files),
      members,
      holdActive: hold,
    };
  }

  private assertFits(capacity: number | null, allocated: number) {
    if (capacity !== null && allocated > capacity)
      throw new AppError(
        'CONFLICT',
        `That gives out ${fmt(allocated)}, but the workspace has ${fmt(capacity)}. Lower some shares, or ask SampConnect for more storage.`,
        { reason: 'storage_overallocated', capacityBytes: capacity, allocatedBytes: allocated },
      );
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<AdminStorage> {
    this.assertManage(ctx);
    const req = parse(StoragePolicySchema, body);
    const policy = await this.quota.policy(ctx.tenantId);
    this.assertFits(
      policy.capacityBytes,
      await this.allocatedBytes(ctx.tenantId, undefined, req.memberDefaultBytes),
    );
    await this.db.for(ctx.tenantId).storage_policies.updateOne(
      {},
      {
        $set: {
          memberDefaultBytes: req.memberDefaultBytes,
          retention: req.retention,
          updatedAt: new Date(),
          updatedBy: ctx.userId,
        },
      },
      { upsert: true },
    );
    await this.changed(ctx.tenantId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'storage.policy_changed',
      metadata: {
        memberDefaultBytes: req.memberDefaultBytes,
        retention: req.retention.enabled ? `${req.retention.days} days` : 'off',
      },
    });
    return this.admin(ctx);
  }

  async setMember(ctx: TenantContext, userId: string, body: unknown): Promise<AdminStorage> {
    this.assertManage(ctx);
    const req = parse(SetMemberStorageSchema, body);
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    if (!u) throw notFound('Member');
    const policy = await this.quota.policy(ctx.tenantId);
    this.assertFits(
      policy.capacityBytes,
      await this.allocatedBytes(ctx.tenantId, { userId, bytes: req.bytes }),
    );
    if (req.bytes === null) await t.storage_allocations.deleteMany({ userId });
    else
      await t.storage_allocations.updateOne(
        { userId },
        { $set: { bytes: req.bytes, updatedAt: new Date(), updatedBy: ctx.userId } },
        { upsert: true },
      );
    await this.changed(ctx.tenantId);
    await this.quota.announce(ctx.tenantId, userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'storage.member_changed',
      target: { type: 'user', id: userId },
      metadata: { name: u.displayName, bytes: req.bytes },
    });
    return this.admin(ctx);
  }

  /** Shares what is not given out yet equally between everyone without their own share. */
  async splitEvenly(ctx: TenantContext): Promise<AdminStorage> {
    this.assertManage(ctx);
    const t = this.db.for(ctx.tenantId);
    const policy = await this.quota.policy(ctx.tenantId);
    if (policy.capacityBytes === null)
      throw new AppError('CONFLICT', 'This workspace has no storage limit to share out.');
    const [allocs, active] = await Promise.all([
      t.storage_allocations.find({}).toArray(),
      t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray(),
    ]);
    const own = new Map(allocs.map((a) => [a.userId, a.bytes]));
    const live = active.filter((u) => own.has(u._id));
    const rest = active.length - live.length;
    const given = live.reduce((n, u) => n + (own.get(u._id) ?? 0), 0);
    const share = rest ? Math.floor(Math.max(0, policy.capacityBytes - given) / rest) : 0;
    return this.setPolicy(ctx, { memberDefaultBytes: share, retention: policy.retention });
  }

  private async changed(tenantId: string) {
    await this.quota.invalidate(tenantId);
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'storage' });
  }

  // ─── console ─────────────────────────────────────────────────────────────

  async setCapacity(tenantId: string, body: unknown, by: string): Promise<WorkspaceCapacity> {
    const req = parse(SetWorkspaceCapacitySchema, body);
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!t) throw notFound('Organization');
    if (req.useDefault)
      await this.db
        .for(tenantId)
        .storage_policies.updateOne(
          {},
          { $unset: { capacityBytes: '' }, $set: { updatedAt: new Date(), updatedBy: by } },
        );
    else
      await this.db.for(tenantId).storage_policies.updateOne(
        {},
        {
          $set: { capacityBytes: req.capacityBytes, updatedAt: new Date(), updatedBy: by },
          $setOnInsert: {
            memberDefaultBytes: null,
            retention: { enabled: false, days: 365, kinds: [] },
          },
        },
        { upsert: true },
      );
    await this.changed(tenantId);
    return this.capacity(tenantId);
  }
}

const fmt = (n: number) =>
  n >= 1024 ** 3
    ? `${(n / 1024 ** 3).toFixed(1).replace(/\.0$/, '')} GB`
    : `${Math.round(n / 1024 ** 2)} MB`;

function STORAGE_KIND_FOLDER(a: AttachmentDoc): string {
  return STORAGE_KIND_INFO[storageKindOf(a)].folder;
}
