import type { Message } from '@sampledge/contracts';
import type { MessageDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { toMessage } from './message.mapper.js';

/**
 * Which of these messages one person must not see (docs/messaging.md): ones they deleted for
 * themselves, and ones before the point where they deleted the whole chat.
 */
export async function hiddenFor(
  t: ScopedDb,
  userId: string,
  docs: Pick<MessageDoc, '_id' | 'conversationId' | 'serverSequence'>[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!docs.length) return out;
  const convIds = [...new Set(docs.map((d) => d.conversationId))];
  const [members, hides] = await Promise.all([
    t.conversation_members
      .find(
        { userId, conversationId: { $in: convIds }, clearedThrough: { $gt: 0 } },
        { projection: { conversationId: 1, clearedThrough: 1 } },
      )
      .toArray(),
    t.message_hides
      .find(
        { userId, messageId: { $in: docs.map((d) => d._id) } },
        { projection: { messageId: 1 } },
      )
      .toArray(),
  ]);
  const cleared = new Map(members.map((m) => [m.conversationId, m.clearedThrough ?? 0]));
  for (const h of hides) out.add(h.messageId);
  for (const d of docs)
    if (d.serverSequence <= (cleared.get(d.conversationId) ?? 0)) out.add(d._id);
  return out;
}

/** What a hidden message looks like to the person who hid it: an id and a flag, nothing else. */
export function toHiddenMessage(m: MessageDoc): Message {
  const { poll: _poll, ...dto } = toMessage(m);
  return {
    ...dto,
    content: { text: '', mentions: [] },
    attachmentIds: [],
    attachments: [],
    reactions: [],
    pinned: null,
    metadata: {},
    hiddenForMe: true,
  };
}

/** True when a disappearing message's time is up, even before the sweeper reaches it. */
export function isDue(m: Pick<MessageDoc, 'metadata'>, now = Date.now()): boolean {
  // Temporary messages stay listed (sealed) until the server ends them as "Expired".
  if (m.metadata?.temporary) return false;
  const at = m.metadata?.expiresAt;
  return typeof at === 'string' && Date.parse(at) <= now;
}
