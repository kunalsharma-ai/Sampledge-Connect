import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  DeleteFilesSchema,
  ListFilesQuerySchema,
  conversationCan,
  fileKindOf,
  type Conversation,
  type DeleteFilesResult,
  type FileKind,
  type FileList,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import type { AttachmentDoc } from '../database/documents.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { toAttachment } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { StorageService } from '../storage/storage.service.js';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DOC_MIME =
  /^(application\/pdf|text\/|.*(word|excel|spreadsheet|presentation|powerpoint|opendocument))/i;
const DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|md|odt|ods|odp|rtf)$/i;
export const KIND_FILTER: Record<FileKind, Filter<AttachmentDoc>> = {
  images: { mimeType: /^image\//i },
  media: { mimeType: /^(audio|video)\//i },
  documents: {
    mimeType: { $not: /^(image|audio|video)\//i },
    $or: [{ mimeType: DOC_MIME }, { fileName: DOC_EXT }],
  },
  other: {
    $nor: [{ mimeType: /^(image|audio|video)\//i }, { mimeType: DOC_MIME }, { fileName: DOC_EXT }],
  },
};

/**
 * The Files screen: every file shared in conversations the caller can open (members, plus public
 * channels in their workspace), wherever the bytes live (Connect storage or Nextcloud).
 * Downloads go through the usual signed URL, GET /v1/attachments/:id/url.
 */
@Injectable()
export class FilesService {
  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly holds: LegalHoldsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Same rule as deleting the message it came in: your own file (message.delete.own), or anyone's
   * when you moderate the chat (message.delete.any: group admins, channel moderators, workspace
   * owner/admins who are in it). In a DM only the sender's own. Archived chats are read-only.
   */
  static canDelete(
    ctx: TenantContext,
    conv: Conversation | undefined,
    a: Pick<AttachmentDoc, 'uploaderId'>,
  ): boolean {
    if (!conv) return false;
    // Both people own a DM; there, like WhatsApp, only the sender can delete a file.
    if (conv.kind === 'dm' && a.uploaderId !== ctx.userId) return false;
    const access = {
      conversationRole: conv.myRole,
      tenantRole: ctx.role,
      archived: !!conv.archivedAt,
      isPublicChannel: conv.kind === 'channel_public',
    };
    return conversationCan(
      access,
      a.uploaderId === ctx.userId ? 'message.delete.own' : 'message.delete.any',
    );
  }

  async list(ctx: TenantContext, input: unknown): Promise<FileList> {
    const q = parse(ListFilesQuerySchema, input);
    const readable = await this.conversations.listReadable(ctx);
    const ids = readable.map((c) => c.conversationId).filter((id) => !q.in || id === q.in);
    if (!ids.length) return { items: [], nextBefore: null };
    const and: Filter<AttachmentDoc>[] = [
      { conversationId: { $in: ids } },
      { status: 'ready', messageId: { $ne: null }, deletedAt: null },
      // Temporary message files never show in Files (docs/temporary-messages.md).
      { temporary: { $ne: true } },
    ];
    if (!q.recordings) and.push({ recording: null });
    if (q.kind) and.push(KIND_FILTER[q.kind]);
    if (q.from) and.push({ uploaderId: q.from });
    if (q.before) and.push({ createdAt: { $lt: new Date(q.before) } });
    for (const term of (q.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8))
      and.push({ fileName: new RegExp(escapeRe(term), 'i') });
    // Files the safety check holds back are listed for their sender only.
    and.push({ $or: [{ screen: null }, { uploaderId: ctx.userId }] });
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find({ $and: and } as Filter<AttachmentDoc>, {
        sort: { createdAt: -1 },
        limit: q.limit + 1,
        maxTimeMS: 2500,
      })
      .toArray();
    const page = rows.slice(0, q.limit);
    const byId = new Map(readable.map((c) => [c.conversationId, c]));
    const scopes = await this.holds.activeScopes(ctx.tenantId).catch(() => []);
    return {
      items: page.map((a) => ({
        ...toAttachment(a),
        sizeBytes: a.storedBytes ?? a.sizeBytes,
        messageId: a.messageId,
        kind: fileKindOf(a.mimeType, a.fileName),
        storage: a.storage?.backend === 'nextcloud' ? 'nextcloud' : 'connect',
        canDelete: FilesService.canDelete(ctx, byId.get(a.conversationId), a),
        held: LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        }),
      })),
      nextBefore: rows.length > q.limit ? page[page.length - 1]!.createdAt.toISOString() : null,
    };
  }

  /**
   * Deletes files from the Files screen, for everyone in the chat. Uses Manage storage's erase
   * (bytes removed, quota freed, "This file was deleted" in the message on every device).
   * Files a legal hold covers stay, and so do files the caller may not delete.
   */
  async remove(ctx: TenantContext, body: unknown): Promise<DeleteFilesResult> {
    const req = parse(DeleteFilesSchema, body);
    const ids = [...new Set(req.attachmentIds)];
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find({ _id: { $in: ids }, status: 'ready', deletedAt: null })
      .toArray();
    const readable = await this.conversations.listReadable(ctx);
    const byId = new Map(readable.map((c) => [c.conversationId, c]));
    const scopes = await this.holds.activeScopes(ctx.tenantId).catch(() => []);
    const found = new Set(rows.map((r) => r._id));
    const result: DeleteFilesResult = {
      deleted: [],
      bytes: 0,
      held: [],
      denied: ids.filter((id) => !found.has(id)),
      dryRun: req.dryRun,
    };
    const go: AttachmentDoc[] = [];
    for (const a of rows) {
      if (!FilesService.canDelete(ctx, byId.get(a.conversationId), a)) {
        result.denied.push(a._id);
      } else if (
        LegalHoldsService.covers(scopes, {
          conversationId: a.conversationId,
          occurredAt: a.createdAt,
          kind: 'message',
        })
      ) {
        result.held.push(a._id);
      } else {
        go.push(a);
        result.deleted.push(a._id);
        result.bytes += a.sizeBytes;
      }
    }
    if (!req.dryRun && go.length) {
      for (const a of go) await this.storage.eraseFile(ctx.tenantId, a, ctx.userId);
      const others = go.filter((a) => a.uploaderId !== ctx.userId);
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'files.deleted',
        target: { type: 'user', id: ctx.userId },
        metadata: {
          files: go.length,
          bytes: result.bytes,
          held: result.held.length,
          othersFiles: others.length,
          ...(others.length ? { attachmentIds: others.map((a) => a._id).slice(0, 200) } : {}),
        },
      });
    }
    return result;
  }
}

@Controller('v1')
@UseGuards(AuthGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get('files')
  list(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.files.list(ctx, query);
  }

  @Post('files/delete')
  @HttpCode(200)
  remove(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.files.remove(ctx, body);
  }
}
