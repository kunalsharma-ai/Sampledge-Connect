import {
  REACTION_USER_IDS_LIMIT,
  type Message,
  type Poll,
  type Receipt,
  publicGame,
  publicLoop,
} from '@sampledge/contracts';
import type { MessageDoc, PollDoc, ReceiptDoc } from '../database/documents.js';

/** A file that did not pass the safety check keeps its name to itself (docs/safety.md). */
export const shownFileName = (a: { fileName: string; screen?: string | null }) =>
  a.screen ? 'File' : a.fileName;

export function toMessage(m: MessageDoc): Message {
  // Temporary messages are sealed everywhere they are listed (docs/temporary-messages.md): the
  // content comes only from POST /v1/messages/:id/view, which enforces the limits.
  if (m.metadata?.temporary && !m.deletedAt) return sealed(m);
  return {
    messageId: m._id,
    clientMessageId: m.clientMessageId,
    tenantId: m.tenantId,
    conversationId: m.conversationId,
    senderId: m.senderId,
    messageType: m.messageType,
    content: m.content,
    attachmentIds: m.attachmentIds,
    attachments: (m.attachments ?? []).map((a) => ({
      screen: a.screen ?? null,
      attachmentId: a.attachmentId,
      conversationId: m.conversationId,
      uploaderId: m.senderId,
      fileName: shownFileName(a),
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      width: a.width,
      height: a.height,
      status: 'ready' as const,
      createdAt: a.createdAt.toISOString(),
      recording: a.recording ?? null,
      durationMs: a.durationMs ?? null,
      deletedAt: a.deletedAt?.toISOString() ?? null,
    })),
    replyToMessageId: m.replyToMessageId,
    serverSequence: m.serverSequence,
    changeSequence: m.changeSequence,
    createdAt: m.createdAt.toISOString(),
    editedAt: m.editedAt?.toISOString() ?? null,
    deletedAt: m.deletedAt?.toISOString() ?? null,
    // Games share only their public view (the record keeps secrets such as the hidden word).
    // Loop components share theirs too (anonymous votes and private answers stay here).
    metadata:
      m.game && !m.deletedAt
        ? { ...m.metadata, game: publicGame(m.game) }
        : m.loop && !m.deletedAt
          ? { ...m.metadata, loop: publicLoop(m.loop) }
          : m.metadata,
    reactions: (m.reactions ?? [])
      .filter((r) => r.userIds.length > 0)
      .map((r) => ({
        emoji: r.emoji,
        userIds: r.userIds.slice(0, REACTION_USER_IDS_LIMIT),
        count: r.userIds.length,
      })),
    pinned: m.pinned
      ? { pinnedBy: m.pinned.pinnedBy, pinnedAt: m.pinned.pinnedAt.toISOString() }
      : null,
    ...(m.poll && !m.deletedAt ? { poll: toPoll(m.poll) } : {}),
  };
}

function sealed(m: MessageDoc): Message {
  const open = toMessage({ ...m, metadata: {} });
  return {
    ...open,
    content: { text: '', mentions: [] },
    attachmentIds: [],
    attachments: [],
    metadata: m.metadata,
  };
}

/** A poll past its closesAt counts as closed even before anyone touches it. */
export function pollClosedAt(p: PollDoc, now = new Date()): Date | null {
  if (p.closedAt) return p.closedAt;
  return p.closesAt && p.closesAt <= now ? p.closesAt : null;
}

export function toPoll(p: PollDoc): Poll {
  const closedAt = pollClosedAt(p);
  return {
    question: p.question,
    options: p.options.map((o) => {
      const voters = p.votes.filter((v) => v.optionIds.includes(o.optionId)).map((v) => v.userId);
      return {
        optionId: o.optionId,
        text: o.text,
        count: voters.length,
        voterIds: p.anonymous ? [] : voters,
      };
    }),
    multiple: p.multiple,
    anonymous: p.anonymous,
    totalVoters: p.votes.length,
    closesAt: p.closesAt?.toISOString() ?? null,
    closedAt: closedAt?.toISOString() ?? null,
    closedBy: p.closedAt ? p.closedBy : null,
  };
}

export function toReceipt(r: ReceiptDoc): Receipt {
  return {
    conversationId: r.conversationId,
    userId: r.userId,
    deliveredUpTo: r.deliveredUpTo,
    readUpTo: r.readUpTo,
    updatedAt: r.updatedAt.toISOString(),
  };
}
