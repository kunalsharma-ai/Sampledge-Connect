/**
 * Reply threads (docs/messaging.md → Threads): pure helpers shared by web and phone.
 * A thread is every message whose reply chain leads back to its first message. Apps name
 * the reply link differently, so `parentOf` reads it (default: `replyToMessageId`).
 */

type ParentOf<T> = (m: T) => string | null | undefined;
const replyParent = (m: unknown) =>
  (m as { replyToMessageId?: string | null }).replyToMessageId ?? null;

/** Every message whose reply chain leads back to `rootId`, in the order given. */
export function threadReplies<T extends { messageId?: string | null }>(
  messages: T[],
  rootId: string,
  parentOf: ParentOf<T> = replyParent,
): T[] {
  const parent = new Map<string, string | null>();
  for (const m of messages) if (m.messageId) parent.set(m.messageId, parentOf(m) ?? null);
  const inThread = (m: T) => {
    let p = parentOf(m) ?? null;
    for (let hops = 0; p && hops < 100; hops++) {
      if (p === rootId) return true;
      p = parent.get(p) ?? null;
    }
    return false;
  };
  return messages.filter(inThread);
}

export interface ThreadSummary {
  count: number;
  /** Who replied, most recent first. */
  people: string[];
  /** When the newest reply was sent (ISO). */
  lastAt: string;
}

/** Per root (and every reply with replies): count, repliers newest first, newest reply time. */
export function threadSummaries<
  T extends {
    messageId?: string | null;
    deletedAt?: string | null;
    senderId: string;
    createdAt: string;
  },
>(messages: T[], parentOf: ParentOf<T> = replyParent): Map<string, ThreadSummary> {
  const parent = new Map<string, string | null>();
  for (const m of messages) if (m.messageId) parent.set(m.messageId, parentOf(m) ?? null);
  const out = new Map<string, ThreadSummary>();
  for (const m of messages) {
    if (m.deletedAt) continue;
    const seen = new Set<string>(m.messageId ? [m.messageId] : []);
    let p = parentOf(m) ?? null;
    for (let hops = 0; p && hops < 100 && !seen.has(p); hops++) {
      seen.add(p);
      const s = out.get(p) ?? { count: 0, people: [], lastAt: '' };
      s.count++;
      if (m.createdAt >= s.lastAt) {
        s.lastAt = m.createdAt;
        s.people = [m.senderId, ...s.people.filter((x) => x !== m.senderId)];
      } else if (!s.people.includes(m.senderId)) s.people.push(m.senderId);
      out.set(p, s);
      p = parent.get(p) ?? null;
    }
  }
  return out;
}

/** Live reply counts keyed by every ancestor (direct or nested). */
export function threadCounts<T extends { messageId?: string | null; deletedAt?: string | null }>(
  messages: T[],
  parentOf: ParentOf<T> = replyParent,
): Map<string, number> {
  const parent = new Map<string, string | null>();
  for (const m of messages) if (m.messageId) parent.set(m.messageId, parentOf(m) ?? null);
  const out = new Map<string, number>();
  for (const m of messages) {
    if (m.deletedAt) continue;
    const seen = new Set<string>(m.messageId ? [m.messageId] : []);
    let p = parentOf(m) ?? null;
    for (let hops = 0; p && hops < 100 && !seen.has(p); hops++) {
      seen.add(p);
      out.set(p, (out.get(p) ?? 0) + 1);
      p = parent.get(p) ?? null;
    }
  }
  return out;
}
