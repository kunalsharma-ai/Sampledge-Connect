import { Injectable } from '@nestjs/common';
import { SyncRequestSchema, type SyncResponse } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { ReceiptDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { toMessage, toReceipt } from '../messages/message.mapper.js';
import { receiptsOffAmong, restrictedBy } from '../messages/receipt-privacy.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { receiptForViewer } from '@sampledge/contracts';
import { hiddenFor, toHiddenMessage } from '../messages/visibility.js';

/** Window used for conversations the client has never synced. */
const INITIAL_WINDOW = 50;

@Injectable()
export class SyncService {
  constructor(
    private readonly db: TenantDb,
    private readonly conversations: ConversationsService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /**
   * Cursor sync (docs/offline-sync-protocol.md). For every readable conversation,
   * return changes with changeSequence > cursor, ascending, up to the limit.
   */
  async sync(ctx: TenantContext, input: unknown): Promise<SyncResponse> {
    const req = parse(SyncRequestSchema, input);
    const t = this.db.for(ctx.tenantId);
    const readable = await this.conversations.listReadable(ctx);
    const readableIds = new Set(readable.map((c) => c.conversationId));
    const cursorBy = new Map(req.cursors.map((c) => [c.conversationId, c.afterChangeSequence]));
    const revokedConversationIds = req.cursors
      .map((c) => c.conversationId)
      .filter((id) => !readableIds.has(id));

    const from = (c: { conversationId: string; lastChangeSequence: number }) =>
      cursorBy.get(c.conversationId) ?? Math.max(0, c.lastChangeSequence - INITIAL_WINDOW);
    const behind = readable.filter((c) => from(c) < c.lastChangeSequence);
    const pages = new Map(
      await Promise.all(
        behind.map(async (c) => {
          const docs = await t.messages
            .find(
              { conversationId: c.conversationId, changeSequence: { $gt: from(c) } },
              { sort: { changeSequence: 1 }, limit: req.limitPerConversation + 1 },
            )
            .toArray();
          const hasMore = docs.length > req.limitPerConversation;
          return [
            c.conversationId,
            { hasMore, page: hasMore ? docs.slice(0, req.limitPerConversation) : docs },
          ] as const;
        }),
      ),
    );
    // Receipts, hidden messages and read-receipt settings for all of them at once: asking per
    // chat made a first sync hundreds of queries, which held up everyone else's requests.
    const [allReceipts, hidden]: [ReceiptDoc[], Set<string>] = await Promise.all([
      behind.length
        ? t.message_receipts
            .find({ conversationId: { $in: behind.map((c) => c.conversationId) } })
            .toArray()
        : [],
      hiddenFor(
        t,
        ctx.userId,
        [...pages.values()].flatMap((p) => p.page),
      ),
    ]);
    const receiptsBy = new Map<string, typeof allReceipts>();
    for (const r of allReceipts) {
      const list = receiptsBy.get(r.conversationId);
      if (list) list.push(r);
      else receiptsBy.set(r.conversationId, [r]);
    }
    const off = await receiptsOffAmong(
      this.db,
      ctx.tenantId,
      [ctx.userId, ...allReceipts.map((r) => r.userId)],
      this.entitlements,
    );
    const others = allReceipts.map((r) => r.userId);
    for (const id of await restrictedBy(this.db, ctx.tenantId, ctx.userId, others)) off.add(id);
    const results = readable.map((c) => {
      const got = pages.get(c.conversationId);
      return {
        conversationId: c.conversationId,
        // Deleted for me (or in a chat I deleted): sent as a flag so my devices drop it.
        changes: (got?.page ?? []).map((m) =>
          hidden.has(m._id) ? toHiddenMessage(m) : toMessage(m),
        ),
        // Never jump to lastChangeSequence: that counter is incremented before the insert,
        // so a message can be in flight at that number. Cursors only advance to what was returned.
        nextCursor: got?.page.at(-1)?.changeSequence ?? from(c),
        hasMore: got?.hasMore ?? false,
        receipts: (receiptsBy.get(c.conversationId) ?? []).map((r) =>
          receiptForViewer(toReceipt(r), ctx.userId, off),
        ),
      };
    });

    await t.sync_checkpoints.updateOne(
      { userId: ctx.userId, deviceId: ctx.deviceId },
      {
        $set: { lastSyncAt: new Date() },
        $setOnInsert: { userId: ctx.userId, deviceId: ctx.deviceId },
      } as never,
      { upsert: true },
    );

    return {
      conversations: readable,
      results: results.filter(
        (r) => r.changes.length > 0 || r.receipts.length > 0 || !cursorBy.has(r.conversationId),
      ),
      revokedConversationIds,
      serverTime: new Date().toISOString(),
    };
  }
}
