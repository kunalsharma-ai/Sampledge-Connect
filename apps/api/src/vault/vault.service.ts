import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CopyVaultFolderSchema,
  CreateVaultFolderSchema,
  DeleteVaultFilesSchema,
  FILE_KINDS,
  FavouriteVaultFilesSchema,
  PlaceVaultFilesSchema,
  UpdateVaultFileSchema,
  UpdateVaultFolderSchema,
  VAULT_EXPIRY_NOTICE_DAYS,
  VAULT_MAX_DEPTH,
  VAULT_MAX_FOLDERS,
  VAULT_VIEWS,
  VaultFileIdsSchema,
  VaultFilesQuerySchema,
  VaultPrefsSchema,
  VaultUploadSchema,
  fileKindOf,
  fileRejectReason,
  vaultPath,
  vaultScope,
  type Attachment,
  type Conversation,
  type FileKind,
  type UploadTicket,
  type VaultAction,
  type VaultBackup,
  type VaultBackupLinks,
  type VaultDeleteResult,
  type VaultDuplicates,
  type VaultFile,
  type VaultFileDetails,
  type VaultFilePage,
  type VaultFolder,
  type VaultOverview,
  type VaultView,
  matchRanges,
  type FileType,
  type VaultHit,
} from '@sampledge/contracts';
import { AttachmentsService, toAttachment } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { AttachmentDoc, VaultFolderDoc, VaultMarkDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { FileSharingService } from '../files/file-sharing.service.js';
import { FilesService, KIND_FILTER, escapeRe } from '../files/files.controller.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StorageService } from '../storage/storage.service.js';
import { MAX_TIME_MS, allTerms, ofFileType } from '../search/terms.js';

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** Most files one backup takes in; far above real use, it only bounds memory. */
const BACKUP_MAX_FILES = 100_000;
const COPY_MAX_FILES = 1000;

type F = Filter<AttachmentDoc>;

/** What the caller can reach right now, read once per request. */
interface Scope {
  /** Chats the caller is in (Received and Sent), or [] when collecting is off. */
  joined: string[];
  /** Those plus public channels (All). */
  readable: string[];
  convs: Map<string, Conversation>;
  folders: VaultFolderDoc[];
  live: Set<string>;
  hidden: string[];
}

/**
 * Vault (docs/vault.md). A person's uploads are attachments with the scope `vault:<userId>`;
 * chat files are listed from the chats they can open right now, so leaving a chat takes its
 * files away and nothing is stored twice. `vault_marks` holds what the person did with a file
 * (folder, favourite, tags, Trash). Every query is limited to the caller: there is no admin
 * path to anyone's Vault. Nothing here deletes a file unless the person empties their Trash.
 */
@Injectable()
export class VaultService {
  constructor(
    private readonly db: TenantDb,
    private readonly attachments: AttachmentsService,
    private readonly conversations: ConversationsService,
    private readonly storage: StorageService,
    private readonly sharing: FileSharingService,
    private readonly holds: LegalHoldsService,
    private readonly entitlements: EntitlementsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
  ) {}

  private t(ctx: TenantContext) {
    return this.db.for(ctx.tenantId);
  }
  private changed(ctx: TenantContext, scope: 'files' | 'folders' | 'prefs' = 'files') {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'vault:changed', { scope });
  }
  private canWrite(ctx: TenantContext) {
    return this.entitlements.check(ctx, 'vault.hub');
  }
  /** Is a feature on for this person? (`check` throws when it is not.) */
  private async on(ctx: TenantContext, key: string): Promise<boolean> {
    try {
      await this.entitlements.check(ctx, key);
      return true;
    } catch (e) {
      if (e instanceof AppError && e.code === 'FORBIDDEN') return false;
      throw e;
    }
  }

  // ─── what the caller can see ─────────────────────────────────────────────

  private async scope(ctx: TenantContext): Promise<Scope> {
    const [convs, folders, hidden, collect] = await Promise.all([
      this.conversations.listReadable(ctx),
      this.t(ctx)
        .vault_folders.find({ userId: ctx.userId }, { sort: { name: 1 } })
        .toArray(),
      this.t(ctx)
        .vault_marks.find(
          { userId: ctx.userId, trashedAt: { $ne: null } },
          { projection: { attachmentId: 1 } },
        )
        .toArray(),
      this.on(ctx, 'vault.collect'),
    ]);
    return {
      convs: new Map(convs.map((c) => [c.conversationId, c])),
      readable: collect ? convs.map((c) => c.conversationId) : [],
      joined: collect ? convs.filter((c) => c.myRole !== null).map((c) => c.conversationId) : [],
      folders,
      live: new Set(folders.filter((f) => !f.trashedAt).map((f) => f._id)),
      hidden: hidden.map((m) => m.attachmentId),
    };
  }

  /** Find: the caller's own uploads (files from chats are found in their chats). */
  async search(
    ctx: TenantContext,
    terms: string[],
    type: FileType | null,
    dated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ): Promise<{ items: VaultHit[]; more: boolean }> {
    const trashed = await this.markIds(ctx, { trashedAt: { $ne: null } });
    const rows = await this.t(ctx)
      .attachments.find(
        {
          $and: [
            this.base(ctx, { conversationId: vaultScope(ctx.userId) }),
            { _id: { $nin: trashed } },
            allTerms<AttachmentDoc>(terms, ['fileName'], type ? [ofFileType(type)] : []),
            dated ? { createdAt: dated } : {},
          ],
        } as F,
        {
          sort: { createdAt: -1 },
          skip: page.offset,
          limit: page.limit + 1,
          maxTimeMS: MAX_TIME_MS,
        },
      )
      .toArray();
    return {
      more: rows.length > page.limit,
      items: rows.slice(0, page.limit).map((a) => ({
        attachmentId: a._id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.storedBytes ?? a.sizeBytes,
        matches: matchRanges(a.fileName, terms),
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  private base(ctx: TenantContext, conversations: F): F {
    return {
      $and: [
        conversations,
        {
          status: 'ready',
          deletedAt: null,
          // Temporary message files never show outside their viewer (docs/temporary-messages.md).
          temporary: { $ne: true },
          recording: null,
        },
        // A draft that was never sent isn't a chat file yet.
        { $or: [{ conversationId: vaultScope(ctx.userId) }, { messageId: { $ne: null } }] },
      ],
    } as F;
  }

  /** Every file the caller may act on, whatever the view. */
  private reach(ctx: TenantContext, s: Scope): F {
    return this.base(ctx, {
      conversationId: { $in: [vaultScope(ctx.userId), ...s.readable] },
    });
  }

  private async markIds(ctx: TenantContext, filter: Filter<VaultMarkDoc>): Promise<string[]> {
    const rows = await this.t(ctx)
      .vault_marks.find({ userId: ctx.userId, ...filter } as Filter<VaultMarkDoc>, {
        projection: { attachmentId: 1 },
      })
      .toArray();
    return rows.map((r) => r.attachmentId);
  }

  private async viewFilter(ctx: TenantContext, s: Scope, view: VaultView): Promise<F> {
    const mine = vaultScope(ctx.userId);
    if (view === 'trash')
      return {
        $and: [
          this.reach(ctx, s),
          {
            _id: {
              $in: await this.markIds(ctx, { trashedAt: { $ne: null }, removed: { $ne: true } }),
            },
          },
        ],
      } as F;
    const shown: F = { _id: { $nin: s.hidden } };
    switch (view) {
      case 'mine':
        return { $and: [this.base(ctx, { conversationId: mine }), shown] } as F;
      case 'received':
        return {
          $and: [
            this.base(ctx, { conversationId: { $in: s.joined }, uploaderId: { $ne: ctx.userId } }),
            shown,
          ],
        } as F;
      case 'sent':
        return {
          $and: [
            this.base(ctx, { conversationId: { $in: s.joined }, uploaderId: ctx.userId }),
            shown,
          ],
        } as F;
      case 'favourites':
        return {
          $and: [
            this.reach(ctx, s),
            shown,
            { _id: { $in: await this.markIds(ctx, { favourite: true }) } },
          ],
        } as F;
      case 'recent':
        return {
          $and: [
            this.reach(ctx, s),
            shown,
            { _id: { $in: await this.markIds(ctx, { openedAt: { $ne: null } }) } },
          ],
        } as F;
      default:
        return { $and: [this.reach(ctx, s), shown] } as F;
    }
  }

  private async toFiles(ctx: TenantContext, s: Scope, rows: AttachmentDoc[]): Promise<VaultFile[]> {
    if (!rows.length) return [];
    const mine = vaultScope(ctx.userId);
    const [marks, users, titles, thumbs, scopes] = await Promise.all([
      this.t(ctx)
        .vault_marks.find({ userId: ctx.userId, attachmentId: { $in: rows.map((r) => r._id) } })
        .toArray(),
      this.t(ctx)
        .users.find(
          { _id: { $in: [...new Set(rows.map((r) => r.uploaderId))] } },
          { projection: { displayName: 1 } },
        )
        .toArray(),
      this.storage.chatTitles(ctx, [...new Set(rows.map((r) => r.conversationId))]),
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        rows.filter((r) => r.mimeType.startsWith('image/')).map((r) => r._id),
      ),
      // If holds can't be read, fail rather than offer to delete something that is held.
      this.holds.activeScopes(ctx.tenantId),
    ]);
    const markOf = new Map(marks.map((m) => [m.attachmentId, m]));
    const nameOf = new Map(users.map((u) => [u._id, u.displayName]));
    return rows.map((a): VaultFile => {
      const m = markOf.get(a._id);
      const own = a.conversationId === mine;
      return {
        ...toAttachment(a),
        sizeBytes: a.storedBytes ?? a.sizeBytes,
        messageId: a.messageId,
        kind: fileKindOf(a.mimeType, a.fileName),
        storage: a.storage?.backend === 'nextcloud' ? 'nextcloud' : 'connect',
        // For chat files: may the caller delete it for everyone in the chat?
        canDelete: own || FilesService.canDelete(ctx, s.convs.get(a.conversationId), a),
        held: LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        }),
        source: own ? 'vault' : a.uploaderId === ctx.userId ? 'sent' : 'received',
        senderName: nameOf.get(a.uploaderId) ?? 'Former member',
        chatTitle: own ? null : titles(a.conversationId).title,
        folderId: m?.folderId && s.live.has(m.folderId) ? m.folderId : null,
        favourite: m?.favourite ?? false,
        tags: m?.tags ?? [],
        expiresOn: m?.expiresOn ?? null,
        openedAt: m?.openedAt?.toISOString() ?? null,
        trashedAt: m?.trashedAt?.toISOString() ?? null,
        thumbUrl: thumbs.get(a._id)?.url ?? null,
      };
    });
  }

  private toFolder(f: VaultFolderDoc, files = 0): VaultFolder {
    return {
      folderId: f._id,
      parentId: f.parentId,
      name: f.name,
      color: f.color,
      files,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
      trashedAt: f.trashedAt?.toISOString() ?? null,
    };
  }

  async overview(ctx: TenantContext): Promise<VaultOverview> {
    const s = await this.scope(ctx);
    const t = this.t(ctx);
    const all = await this.viewFilter(ctx, s, 'all');
    const soon = isoDay(new Date(Date.now() + VAULT_EXPIRY_NOTICE_DAYS * DAY));
    const [counts, kinds, filed, recentMarks, expiringMarks, tags, backup] = await Promise.all([
      Promise.all(
        VAULT_VIEWS.map(
          async (v) =>
            [v, await t.attachments.countDocuments(await this.viewFilter(ctx, s, v))] as const,
        ),
      ),
      Promise.all(
        FILE_KINDS.map(
          async (k) =>
            [k, await t.attachments.countDocuments({ $and: [all, KIND_FILTER[k]] } as F)] as const,
        ),
      ),
      t.vault_marks
        .find(
          { userId: ctx.userId, trashedAt: null, folderId: { $ne: null } },
          { projection: { attachmentId: 1, folderId: 1 } },
        )
        .toArray(),
      t.vault_marks
        .find(
          { userId: ctx.userId, trashedAt: null, openedAt: { $ne: null } },
          { sort: { openedAt: -1 }, limit: 24, projection: { attachmentId: 1 } },
        )
        .toArray(),
      t.vault_marks
        .find(
          {
            userId: ctx.userId,
            trashedAt: null,
            expiresOn: { $type: 'string', $lte: soon },
          } as never,
          { sort: { expiresOn: 1 }, limit: 20 },
        )
        .toArray(),
      this.tags(ctx),
      this.backupState(ctx),
    ]);
    // Count only files that still exist and that the person can still open.
    const reachable = async (ids: string[]) =>
      ids.length
        ? t.attachments.find({ $and: [all, { _id: { $in: ids } }] } as F).toArray()
        : ([] as AttachmentDoc[]);
    const [filedRows, recentRows, expiringRows] = await Promise.all([
      reachable(filed.map((m) => m.attachmentId)),
      reachable(recentMarks.map((m) => m.attachmentId)),
      reachable(expiringMarks.map((m) => m.attachmentId)),
    ]);
    const exists = new Set(filedRows.map((r) => r._id));
    const inFolder = new Map<string, number>();
    for (const m of filed)
      if (exists.has(m.attachmentId))
        inFolder.set(m.folderId!, (inFolder.get(m.folderId!) ?? 0) + 1);
    const inOrder = (rows: AttachmentDoc[], ids: string[]) => {
      const byId = new Map(rows.map((r) => [r._id, r]));
      return ids.map((id) => byId.get(id)).filter((r): r is AttachmentDoc => !!r);
    };
    const [recent, expiring] = await Promise.all([
      this.toFiles(
        ctx,
        s,
        inOrder(
          recentRows,
          recentMarks.map((m) => m.attachmentId),
        ).slice(0, 8),
      ),
      this.toFiles(
        ctx,
        s,
        inOrder(
          expiringRows,
          expiringMarks.map((m) => m.attachmentId),
        ),
      ),
    ]);
    const byId = new Map(s.folders.map((f) => [f._id, f]));
    return {
      counts: Object.fromEntries(counts) as Record<VaultView, number>,
      byKind: Object.fromEntries(kinds) as Record<FileKind, number>,
      folders: s.folders
        .filter((f) => !f.trashedAt)
        .map((f) => this.toFolder(f, inFolder.get(f._id) ?? 0)),
      trashedFolders: s.folders
        .filter((f) => f.trashedAt && byId.get(f.parentId ?? '')?.trashBatch !== f.trashBatch)
        .map((f) => this.toFolder(f)),
      recent,
      expiring,
      tags,
      backup,
    };
  }

  private async tags(ctx: TenantContext): Promise<string[]> {
    const rows = await this.t(ctx)
      .vault_marks.find(
        { userId: ctx.userId, trashedAt: null, 'tags.0': { $exists: true } } as never,
        { projection: { tags: 1 } },
      )
      .toArray();
    return [...new Set(rows.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
  }

  async files(ctx: TenantContext, query: unknown): Promise<VaultFilePage> {
    const q = parse(VaultFilesQuerySchema, query);
    const s = await this.scope(ctx);
    const and: F[] = [await this.viewFilter(ctx, s, q.view)];
    if (q.folder === 'none')
      and.push({
        _id: { $nin: await this.markIds(ctx, { folderId: { $in: [...s.live] } }) },
      } as F);
    else if (q.folder) {
      if (!s.live.has(q.folder)) throw notFound('Folder');
      and.push({ _id: { $in: await this.markIds(ctx, { folderId: q.folder }) } } as F);
    }
    if (q.tag) and.push({ _id: { $in: await this.markIds(ctx, { tags: q.tag }) } } as F);
    if (q.kind) and.push(KIND_FILTER[q.kind]);
    if (q.from) and.push({ uploaderId: q.from });
    if (q.in) and.push({ conversationId: q.in });
    // `tzOffset` is minutes behind UTC (JS getTimezoneOffset), so local midnight = UTC + offset.
    const local = (day: string) => Date.parse(`${day}T00:00:00Z`) + q.tzOffset * 60_000;
    if (q.since) and.push({ createdAt: { $gte: new Date(local(q.since)) } });
    if (q.until) and.push({ createdAt: { $lt: new Date(local(q.until) + DAY) } });
    if (q.q) and.push(await this.textFilter(ctx, q.q));
    const filter = { $and: and } as F;
    const t = this.t(ctx);
    let rows: AttachmentDoc[];
    const total = await t.attachments.countDocuments(filter);
    if (q.view === 'recent') {
      // Ordered by when the person opened them, which the marks know.
      const order = await t.vault_marks
        .find(
          { userId: ctx.userId, openedAt: { $ne: null } },
          { sort: { openedAt: -1 }, projection: { attachmentId: 1 } },
        )
        .toArray();
      const found = await t.attachments.find(filter, { projection: { _id: 1 } }).toArray();
      const ok = new Set(found.map((r) => r._id));
      const ids = order
        .map((m) => m.attachmentId)
        .filter((id) => ok.has(id))
        .slice(q.offset, q.offset + q.limit);
      const page = await t.attachments.find({ _id: { $in: ids } }).toArray();
      const byId = new Map(page.map((r) => [r._id, r]));
      rows = ids.map((id) => byId.get(id)).filter((r): r is AttachmentDoc => !!r);
    } else {
      const sort: Record<string, 1 | -1> =
        q.sort === 'oldest'
          ? { createdAt: 1, _id: 1 }
          : q.sort === 'name'
            ? { fileName: 1, _id: 1 }
            : q.sort === 'largest'
              ? { sizeBytes: -1, _id: 1 }
              : { createdAt: -1, _id: -1 };
      rows = await t.attachments
        .find(filter, {
          sort,
          skip: q.offset,
          limit: q.limit,
          ...(q.sort === 'name' ? { collation: { locale: 'en', numericOrdering: true } } : {}),
        })
        .toArray();
    }
    return {
      items: await this.toFiles(ctx, s, rows),
      next: q.offset + rows.length < total ? q.offset + rows.length : null,
      total,
    };
  }

  /** Every word has to match the file's name, its sender or one of your tags. */
  private async textFilter(ctx: TenantContext, text: string): Promise<F> {
    const t = this.t(ctx);
    const words = text.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    const each = await Promise.all(
      words.map(async (w) => {
        const re = new RegExp(escapeRe(w), 'i');
        const [people, tagged] = await Promise.all([
          t.users.find({ displayName: re }, { projection: { _id: 1 }, limit: 200 }).toArray(),
          this.markIds(ctx, { tags: re } as never),
        ]);
        return {
          $or: [
            { fileName: re },
            { uploaderId: { $in: people.map((p) => p._id) } },
            { _id: { $in: tagged } },
          ],
        } as F;
      }),
    );
    return { $and: each } as F;
  }

  /** Files the caller may act on, in the order asked; anything else is "not found". */
  private async pick(ctx: TenantContext, s: Scope, ids: string[]): Promise<AttachmentDoc[]> {
    const want = [...new Set(ids)];
    const rows = await this.t(ctx)
      .attachments.find({ $and: [this.reach(ctx, s), { _id: { $in: want } }] } as F)
      .toArray();
    if (rows.length !== want.length) throw notFound(want.length === 1 ? 'File' : 'Some files');
    const byId = new Map(rows.map((r) => [r._id, r]));
    return want.map((id) => byId.get(id)!);
  }

  async details(ctx: TenantContext, id: string): Promise<VaultFileDetails> {
    const s = await this.scope(ctx);
    const [a] = await this.pick(ctx, s, [id]);
    const [[file], activity, same] = await Promise.all([
      this.toFiles(ctx, s, [a!]),
      this.t(ctx)
        .vault_activity.find(
          { userId: ctx.userId, attachmentId: id },
          { sort: { createdAt: -1 }, limit: 30 },
        )
        .toArray(),
      a!.sha256
        ? this.t(ctx)
            .attachments.find(
              {
                $and: [
                  await this.viewFilter(ctx, s, 'all'),
                  { sha256: a!.sha256, _id: { $ne: id } },
                ],
              } as F,
              { limit: 10, sort: { createdAt: -1 } },
            )
            .toArray()
        : Promise.resolve([] as AttachmentDoc[]),
    ]);
    return {
      ...file!,
      activity: activity.map((x) => ({
        action: x.action,
        at: x.createdAt.toISOString(),
        detail: x.detail,
      })),
      duplicates: same.map((d) => ({
        attachmentId: d._id,
        fileName: d.fileName,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  /** Files the person pays space for that are byte-for-byte the same. */
  async duplicates(ctx: TenantContext): Promise<VaultDuplicates> {
    const s = await this.scope(ctx);
    const groups = await this.t(ctx)
      .attachments.aggregate<{ _id: string; ids: string[]; size: number; n: number }>([
        {
          $match: {
            $and: [
              await this.viewFilter(ctx, s, 'all'),
              { uploaderId: ctx.userId, sha256: { $type: 'string' } },
              { $or: [{ copyOf: null }, { copyOf: { $exists: false } }] },
            ],
          },
        },
        { $sort: { createdAt: 1 } },
        {
          $group: {
            _id: '$sha256',
            ids: { $push: '$_id' },
            size: { $first: '$sizeBytes' },
            n: { $sum: 1 },
          },
        },
        { $match: { n: { $gt: 1 } } },
        { $sort: { size: -1 } },
        { $limit: 50 },
      ])
      .toArray();
    const out: VaultDuplicates = { groups: [], wastedBytes: 0 };
    for (const g of groups) {
      const rows = await this.pick(ctx, s, g.ids.slice(0, 20));
      out.groups.push({ sizeBytes: g.size, files: await this.toFiles(ctx, s, rows) });
      out.wastedBytes += g.size * (g.n - 1);
    }
    return out;
  }

  // ─── marks ───────────────────────────────────────────────────────────────

  private async mark(ctx: TenantContext, ids: string[], set: Partial<VaultMarkDoc>) {
    if (!ids.length) return;
    const defaults = {
      folderId: null,
      favourite: false,
      tags: [] as string[],
      openedAt: null,
      expiresOn: null,
      trashedAt: null,
      trashBatch: null,
    };
    const onInsert = Object.fromEntries(Object.entries(defaults).filter(([k]) => !(k in set)));
    const col = this.t(ctx).vault_marks;
    await Promise.all(
      ids.map((attachmentId) =>
        col.updateOne(
          { userId: ctx.userId, attachmentId },
          { $set: { ...set, updatedAt: new Date() }, $setOnInsert: onInsert as never },
          { upsert: true },
        ),
      ),
    );
  }

  private async log(
    ctx: TenantContext,
    ids: string[],
    action: VaultAction,
    detail: string | null = null,
  ) {
    const now = new Date();
    for (const attachmentId of ids)
      await this.t(ctx).vault_activity.insertOne({
        userId: ctx.userId,
        attachmentId,
        action,
        detail,
        createdAt: now,
      });
  }

  // ─── files ───────────────────────────────────────────────────────────────

  async uploadTicket(ctx: TenantContext, body: unknown): Promise<UploadTicket> {
    await this.canWrite(ctx);
    const req = parse(VaultUploadSchema, body);
    if (req.folderId) await this.liveFolder(ctx, req.folderId);
    const refused = fileRejectReason(
      { name: req.fileName, size: req.sizeBytes, type: req.mimeType, recording: false },
      await this.sharing.policy(ctx.tenantId),
    );
    if (refused) throw new AppError('VALIDATION_FAILED', refused, { reason: 'file-rules' });
    const ticket = await this.attachments.createScopedUpload(ctx, vaultScope(ctx.userId), req);
    if (req.folderId) await this.mark(ctx, [ticket.uploadId], { folderId: req.folderId });
    return ticket;
  }

  async completeUpload(ctx: TenantContext, uploadId: string): Promise<VaultFile> {
    const pending = await this.t(ctx).attachments.findOne({ _id: uploadId });
    if (
      !pending ||
      pending.uploaderId !== ctx.userId ||
      pending.conversationId !== vaultScope(ctx.userId)
    )
      throw notFound('Upload');
    await this.attachments.complete(ctx, uploadId);
    if (pending.status !== 'ready') {
      await this.log(ctx, [uploadId], 'uploaded');
      await this.ensurePrefs(ctx);
      this.changed(ctx);
    }
    const s = await this.scope(ctx);
    return (await this.toFiles(ctx, s, await this.pick(ctx, s, [uploadId])))[0]!;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<VaultFile> {
    await this.canWrite(ctx);
    const req = parse(UpdateVaultFileSchema, body);
    const s = await this.scope(ctx);
    const [a] = await this.pick(ctx, s, [id]);
    if (req.fileName !== undefined && req.fileName !== a!.fileName) {
      if (a!.conversationId !== vaultScope(ctx.userId))
        throw new AppError(
          'FORBIDDEN',
          'Only files you uploaded to Vault can be renamed. Copy this one to your Vault first.',
        );
      await this.t(ctx).attachments.updateOne({ _id: id }, { $set: { fileName: req.fileName } });
      await this.log(ctx, [id], 'renamed', `${a!.fileName} → ${req.fileName}`);
    }
    const set: Partial<VaultMarkDoc> = {};
    if (req.favourite !== undefined) set.favourite = req.favourite;
    if (req.tags) {
      const seen = new Set<string>();
      set.tags = req.tags.filter((x) => {
        const k = x.toLowerCase();
        return !seen.has(k) && !!seen.add(k);
      });
    }
    if (req.expiresOn !== undefined) {
      set.expiresOn = req.expiresOn;
      set.expiryNotice = null;
      await this.log(ctx, [id], 'expiry', req.expiresOn);
    }
    if (Object.keys(set).length) await this.mark(ctx, [id], set);
    this.changed(ctx);
    return (await this.toFiles(ctx, s, await this.pick(ctx, s, [id])))[0]!;
  }

  async favourite(ctx: TenantContext, body: unknown) {
    await this.canWrite(ctx);
    const req = parse(FavouriteVaultFilesSchema, body);
    const s = await this.scope(ctx);
    const rows = await this.pick(ctx, s, req.attachmentIds);
    await this.mark(
      ctx,
      rows.map((r) => r._id),
      { favourite: req.favourite },
    );
    this.changed(ctx);
    return { ok: true };
  }

  /** The person opened a preview or downloaded the file. Not a change: no other gate. */
  async opened(ctx: TenantContext, id: string) {
    const s = await this.scope(ctx);
    await this.pick(ctx, s, [id]);
    await this.mark(ctx, [id], { openedAt: new Date() });
    this.changed(ctx);
    return { ok: true };
  }

  async move(ctx: TenantContext, body: unknown) {
    await this.canWrite(ctx);
    const req = parse(PlaceVaultFilesSchema, body);
    const folder = req.folderId ? await this.liveFolder(ctx, req.folderId) : null;
    const s = await this.scope(ctx);
    const ids = (await this.pick(ctx, s, req.attachmentIds)).map((r) => r._id);
    await this.mark(ctx, ids, { folderId: folder?._id ?? null });
    await this.log(ctx, ids, 'moved', folder?.name ?? 'No folder');
    this.changed(ctx);
    return { ok: true };
  }

  /** Copies share the original's bytes, so they take no space (like a forward). */
  private async copyRows(ctx: TenantContext, rows: AttachmentDoc[], folderId: string | null) {
    const mine = vaultScope(ctx.userId);
    // Check every source chat before making anything.
    for (const from of new Set(rows.map((r) => r.conversationId)))
      await this.attachments.assertCanCopyFrom(ctx, from, mine);
    const made: string[] = [];
    for (const src of rows) {
      const now = new Date();
      const copy = await this.t(ctx).attachments.insertOne({
        ...src,
        _id: newId(),
        conversationId: mine,
        uploaderId: ctx.userId,
        messageId: null,
        createdAt: now,
        completedAt: now,
        copyOf: src.copyOf ?? src._id,
        callId: null,
        callRecordId: null,
      });
      made.push(copy._id);
    }
    if (folderId) await this.mark(ctx, made, { folderId });
    await this.log(ctx, made, 'copied');
    return made;
  }

  async copy(ctx: TenantContext, body: unknown): Promise<{ attachmentIds: string[] }> {
    await this.canWrite(ctx);
    const req = parse(PlaceVaultFilesSchema, body);
    if (req.folderId) await this.liveFolder(ctx, req.folderId);
    const s = await this.scope(ctx);
    const rows = await this.pick(ctx, s, req.attachmentIds);
    const attachmentIds = await this.copyRows(ctx, rows, req.folderId);
    this.changed(ctx);
    return { attachmentIds };
  }

  /** A copy that waits in the chat's message box until the person sends it. */
  async share(ctx: TenantContext, id: string, body: unknown): Promise<Attachment> {
    await this.canWrite(ctx);
    await this.entitlements.check(ctx, 'vault.sharing');
    const copy = await this.attachments.share(ctx, id, body, { fromVault: true });
    await this.log(ctx, [id], 'shared');
    return copy;
  }

  // ─── Trash ───────────────────────────────────────────────────────────────

  /** Always allowed, even with Vault switched off: people can always clear up and recover. */
  async trash(ctx: TenantContext, body: unknown) {
    const req = parse(VaultFileIdsSchema, body);
    const s = await this.scope(ctx);
    const ids = (await this.pick(ctx, s, req.attachmentIds)).map((r) => r._id);
    await this.mark(ctx, ids, { trashedAt: new Date(), trashBatch: null });
    await this.log(ctx, ids, 'trashed');
    this.changed(ctx);
    return { ok: true };
  }

  async restore(ctx: TenantContext, body: unknown) {
    const req = parse(VaultFileIdsSchema, body);
    const s = await this.scope(ctx);
    const ids = (await this.pick(ctx, s, req.attachmentIds)).map((r) => r._id);
    await this.mark(ctx, ids, { trashedAt: null, trashBatch: null, removed: false });
    await this.log(ctx, ids, 'restored');
    this.changed(ctx);
    return { ok: true };
  }

  /**
   * Deletes for good, only from Trash and only when the person asks. Vault uploads are erased
   * and their space comes back; chat files only leave the Vault, their chat keeps them. Files a
   * legal hold covers stay in Trash.
   */
  async remove(ctx: TenantContext, body: unknown): Promise<VaultDeleteResult> {
    const req = parse(DeleteVaultFilesSchema, body ?? {});
    const s = await this.scope(ctx);
    const filter = await this.viewFilter(ctx, s, 'trash');
    const rows = await this.t(ctx)
      .attachments.find(
        req.attachmentIds ? ({ $and: [filter, { _id: { $in: req.attachmentIds } }] } as F) : filter,
      )
      .toArray();
    const scopes = await this.holds.activeScopes(ctx.tenantId);
    const mine = vaultScope(ctx.userId);
    const own = rows.filter((a) => a.conversationId === mine);
    const isHeld = (a: AttachmentDoc) =>
      LegalHoldsService.covers(scopes, {
        conversationId: a.conversationId,
        occurredAt: a.createdAt,
        kind: 'message',
      });
    const go = own.filter((a) => !isHeld(a));
    const chats = rows.filter((a) => a.conversationId !== mine);
    const result: VaultDeleteResult = {
      files: go.length,
      bytes: go.reduce((n, a) => n + (a.copyOf ? 0 : a.sizeBytes), 0),
      held: own.length - go.length,
      inChats: chats.length,
      dryRun: req.dryRun,
    };
    if (req.dryRun) return result;
    for (const a of go) await this.storage.eraseFile(ctx.tenantId, a, ctx.userId);
    const gone = go.map((a) => a._id);
    const t = this.t(ctx);
    if (gone.length) {
      await t.vault_marks.deleteMany({ userId: ctx.userId, attachmentId: { $in: gone } });
      await t.vault_activity.deleteMany({ userId: ctx.userId, attachmentId: { $in: gone } });
    }
    await this.mark(
      ctx,
      chats.map((a) => a._id),
      { removed: true, folderId: null },
    );
    if (!req.attachmentIds) {
      const dead = s.folders.filter((f) => f.trashedAt).map((f) => f._id);
      if (dead.length) {
        await t.vault_marks.updateMany(
          { userId: ctx.userId, folderId: { $in: dead } },
          { $set: { folderId: null } },
        );
        await t.vault_folders.deleteMany({ userId: ctx.userId, _id: { $in: dead } });
      }
    }
    if (gone.length)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'files.deleted',
        target: { type: 'user', id: ctx.userId },
        metadata: { files: gone.length, bytes: result.bytes, held: result.held, vault: true },
      });
    this.changed(ctx, 'folders');
    return result;
  }

  // ─── folders ─────────────────────────────────────────────────────────────

  private async liveFolder(ctx: TenantContext, id: string): Promise<VaultFolderDoc> {
    const f = await this.t(ctx).vault_folders.findOne({ _id: id, userId: ctx.userId });
    if (!f || f.trashedAt) throw notFound('Folder');
    return f;
  }

  private async liveFolders(ctx: TenantContext) {
    return this.t(ctx).vault_folders.find({ userId: ctx.userId, trashedAt: null }).toArray();
  }

  /** A folder and everything below it. */
  private static subtree(id: string, all: VaultFolderDoc[]): VaultFolderDoc[] {
    const root = all.find((f) => f._id === id);
    if (!root) return [];
    const out = [root];
    for (let i = 0; i < out.length; i++)
      out.push(...all.filter((f) => f.parentId === out[i]!._id && !out.includes(f)));
    return out;
  }

  private static depth(id: string | null, all: VaultFolderDoc[]): number {
    return vaultPath(
      id,
      all.map((f) => ({ folderId: f._id, parentId: f.parentId, name: f.name })),
    ).length;
  }

  private static height(id: string, all: VaultFolderDoc[]): number {
    const kids = all.filter((f) => f.parentId === id);
    return 1 + Math.max(0, ...kids.map((k) => VaultService.height(k._id, all)));
  }

  /** Two folders side by side can't share a name (they would merge in a backup). */
  private static assertFree(
    all: VaultFolderDoc[],
    parentId: string | null,
    name: string,
    except?: string,
  ) {
    const same = all.some(
      (f) =>
        f._id !== except && f.parentId === parentId && f.name.toLowerCase() === name.toLowerCase(),
    );
    if (same) throw new AppError('CONFLICT', `There is already a folder called “${name}” here`);
  }

  private static freeName(all: VaultFolderDoc[], parentId: string | null, name: string): string {
    const taken = new Set(
      all.filter((f) => f.parentId === parentId).map((f) => f.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const next = `${name.slice(0, 110)} (${n})`;
      if (!taken.has(next.toLowerCase())) return next;
    }
  }

  private static assertDepth(depth: number) {
    if (depth > VAULT_MAX_DEPTH)
      throw new AppError('VALIDATION_FAILED', `Folders can go ${VAULT_MAX_DEPTH} levels deep`);
  }

  async createFolder(ctx: TenantContext, body: unknown): Promise<VaultFolder> {
    await this.canWrite(ctx);
    const req = parse(CreateVaultFolderSchema, body);
    if (req.parentId) await this.liveFolder(ctx, req.parentId);
    const all = await this.liveFolders(ctx);
    if (all.length >= VAULT_MAX_FOLDERS)
      throw new AppError('CONFLICT', `You can have up to ${VAULT_MAX_FOLDERS} folders`);
    VaultService.assertDepth(VaultService.depth(req.parentId, all) + 1);
    VaultService.assertFree(all, req.parentId, req.name);
    const now = new Date();
    const f = await this.t(ctx).vault_folders.insertOne({
      userId: ctx.userId,
      parentId: req.parentId,
      name: req.name,
      color: req.color,
      trashedAt: null,
      trashBatch: null,
      createdAt: now,
      updatedAt: now,
    });
    this.changed(ctx, 'folders');
    return this.toFolder(f);
  }

  async updateFolder(ctx: TenantContext, id: string, body: unknown): Promise<VaultFolder> {
    await this.canWrite(ctx);
    const req = parse(UpdateVaultFolderSchema, body);
    const f = await this.liveFolder(ctx, id);
    const all = await this.liveFolders(ctx);
    const parentId = req.parentId === undefined ? f.parentId : req.parentId;
    if (parentId !== f.parentId && parentId) {
      await this.liveFolder(ctx, parentId);
      if (VaultService.subtree(id, all).some((x) => x._id === parentId))
        throw new AppError('VALIDATION_FAILED', 'A folder can’t go inside itself');
      VaultService.assertDepth(VaultService.depth(parentId, all) + VaultService.height(id, all));
    }
    const name = req.name ?? f.name;
    VaultService.assertFree(all, parentId, name, id);
    const next = await this.t(ctx).vault_folders.findOneAndUpdate(
      { _id: id, userId: ctx.userId },
      { $set: { name, parentId, color: req.color ?? f.color, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    this.changed(ctx, 'folders');
    return this.toFolder(next!);
  }

  async copyFolder(ctx: TenantContext, id: string, body: unknown): Promise<VaultFolder> {
    await this.canWrite(ctx);
    const { parentId } = parse(CopyVaultFolderSchema, body);
    await this.liveFolder(ctx, id);
    if (parentId) await this.liveFolder(ctx, parentId);
    const all = await this.liveFolders(ctx);
    // Taken before anything is made, so copying a folder into itself can't go on forever.
    const tree = VaultService.subtree(id, all);
    if (all.length + tree.length > VAULT_MAX_FOLDERS)
      throw new AppError('CONFLICT', `You can have up to ${VAULT_MAX_FOLDERS} folders`);
    VaultService.assertDepth(VaultService.depth(parentId, all) + VaultService.height(id, all));
    const s = await this.scope(ctx);
    const marks = await this.t(ctx)
      .vault_marks.find({
        userId: ctx.userId,
        trashedAt: null,
        folderId: { $in: tree.map((f) => f._id) },
      })
      .toArray();
    if (marks.length > COPY_MAX_FILES)
      throw new AppError(
        'VALIDATION_FAILED',
        `A folder with more than ${COPY_MAX_FILES} files can’t be copied in one go`,
      );
    const rows = marks.length
      ? await this.t(ctx)
          .attachments.find({
            $and: [this.reach(ctx, s), { _id: { $in: marks.map((m) => m.attachmentId) } }],
          } as F)
          .toArray()
      : [];
    for (const from of new Set(rows.map((r) => r.conversationId)))
      await this.attachments.assertCanCopyFrom(ctx, from, vaultScope(ctx.userId));
    const byId = new Map(rows.map((r) => [r._id, r]));
    const newOf = new Map<string, string>();
    let root: VaultFolderDoc | null = null;
    const now = new Date();
    for (const f of tree) {
      const made: VaultFolderDoc = await this.t(ctx).vault_folders.insertOne({
        userId: ctx.userId,
        parentId: f._id === id ? parentId : newOf.get(f.parentId!)!,
        name: f._id === id ? VaultService.freeName(all, parentId, f.name) : f.name,
        color: f.color,
        trashedAt: null,
        trashBatch: null,
        createdAt: now,
        updatedAt: now,
      });
      newOf.set(f._id, made._id);
      root ??= made;
      const inside = marks
        .filter((m) => m.folderId === f._id)
        .map((m) => byId.get(m.attachmentId))
        .filter((r): r is AttachmentDoc => !!r);
      if (inside.length) await this.copyRows(ctx, inside, made._id);
    }
    this.changed(ctx, 'folders');
    return this.toFolder(root!);
  }

  /**
   * To Trash with its subfolders and the Vault uploads in them. Chat files filed there go back
   * to "no folder" while it is in Trash, and return to it if it is restored.
   */
  async trashFolder(ctx: TenantContext, id: string) {
    await this.liveFolder(ctx, id);
    const ids = VaultService.subtree(id, await this.liveFolders(ctx)).map((f) => f._id);
    const batch = newId();
    const now = new Date();
    const t = this.t(ctx);
    const marks = await t.vault_marks
      .find({ userId: ctx.userId, trashedAt: null, folderId: { $in: ids } })
      .toArray();
    const own = marks.length
      ? await t.attachments
          .find(
            {
              _id: { $in: marks.map((m) => m.attachmentId) },
              conversationId: vaultScope(ctx.userId),
            },
            { projection: { _id: 1 } },
          )
          .toArray()
      : [];
    await this.mark(
      ctx,
      own.map((a) => a._id),
      { trashedAt: now, trashBatch: batch },
    );
    await t.vault_folders.updateMany(
      { userId: ctx.userId, _id: { $in: ids } },
      { $set: { trashedAt: now, trashBatch: batch } },
    );
    this.changed(ctx, 'folders');
    return { files: own.length };
  }

  async restoreFolder(ctx: TenantContext, id: string): Promise<VaultFolder> {
    const t = this.t(ctx);
    const f = await t.vault_folders.findOne({ _id: id, userId: ctx.userId });
    if (!f?.trashedAt) throw notFound('Folder');
    const live = await this.liveFolders(ctx);
    const parentId = f.parentId && live.some((x) => x._id === f.parentId) ? f.parentId : null;
    const back = { trashedAt: null, trashBatch: null };
    await t.vault_folders.updateMany(
      { userId: ctx.userId, trashBatch: f.trashBatch },
      { $set: back },
    );
    await t.vault_folders.updateOne(
      { _id: id, userId: ctx.userId },
      { $set: { parentId, name: VaultService.freeName(live, parentId, f.name) } },
    );
    await t.vault_marks.updateMany(
      { userId: ctx.userId, trashBatch: f.trashBatch },
      { $set: back },
    );
    this.changed(ctx, 'folders');
    return this.toFolder((await t.vault_folders.findOne({ _id: id }))!);
  }

  // ─── backup ──────────────────────────────────────────────────────────────

  private async ensurePrefs(ctx: TenantContext) {
    await this.t(ctx).vault_prefs.updateOne(
      { userId: ctx.userId },
      // The reminder starts with the first upload; anyone can change or stop it.
      { $setOnInsert: { everyDays: 30, createdAt: new Date() } },
      { upsert: true },
    );
  }

  async backupState(ctx: TenantContext): Promise<VaultBackup> {
    const p = await this.t(ctx).vault_prefs.findOne({ userId: ctx.userId });
    const everyDays = p?.everyDays ?? 0;
    const since = p ? (p.lastBackupAt ?? p.createdAt).getTime() : Date.now();
    return {
      everyDays,
      lastAt: p?.lastBackupAt?.toISOString() ?? null,
      due: everyDays > 0 && Date.now() - since >= everyDays * DAY,
    };
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<VaultBackup> {
    const req = parse(VaultPrefsSchema, body);
    await this.t(ctx).vault_prefs.updateOne(
      { userId: ctx.userId },
      { $set: { everyDays: req.everyDays }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
    this.changed(ctx, 'prefs');
    return this.backupState(ctx);
  }

  /** Everything in All, in the person's folders; unfiled chat files go under their chat's name. */
  async backup(ctx: TenantContext): Promise<VaultBackupLinks> {
    const s = await this.scope(ctx);
    const rows = await this.t(ctx)
      .attachments.find(await this.viewFilter(ctx, s, 'all'), {
        sort: { createdAt: 1 },
        limit: BACKUP_MAX_FILES + 1,
        projection: { sizeBytes: 1, conversationId: 1 },
      })
      .toArray();
    if (!rows.length) throw new AppError('NOT_FOUND', 'Your Vault is empty');
    if (rows.length > BACKUP_MAX_FILES)
      throw new AppError(
        'VALIDATION_FAILED',
        'There are too many files for one backup. Download them folder by folder.',
      );
    const marks = await this.t(ctx)
      .vault_marks.find(
        { userId: ctx.userId, folderId: { $ne: null } },
        { projection: { attachmentId: 1, folderId: 1 } },
      )
      .toArray();
    const folderOf = new Map(marks.map((m) => [m.attachmentId, m.folderId!]));
    const folders = s.folders
      .filter((f) => !f.trashedAt)
      .map((f) => ({ folderId: f._id, parentId: f.parentId, name: f.name }));
    const titles = await this.storage.chatTitles(ctx, [
      ...new Set(rows.map((r) => r.conversationId)),
    ]);
    const safe = (n: string) =>
      n
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
        .replace(/^\.+/, '_')
        .slice(0, 80) || 'Chat';
    return this.storage.backupLinks(
      ctx,
      rows.map((r) => {
        const id = folderOf.get(r._id);
        const path = id && s.live.has(id) ? vaultPath(id, folders).map(safe).join('/') : null;
        return {
          attachmentId: r._id,
          sizeBytes: r.sizeBytes,
          folder:
            path ??
            (r.conversationId === vaultScope(ctx.userId)
              ? 'My files'
              : `From chats/${safe(titles(r.conversationId).title)}`),
        };
      }),
    );
  }
}
