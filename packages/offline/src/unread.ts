import { Dexie, liveQuery, type Subscription } from 'dexie';
import { isUnreadMessage, personalReadCursor } from '@sampledge/contracts';
import type { ConnectDb } from './db.js';

/** A single change shows almost at once... */
const REPORT_AFTER_MS = 25;
/** ...but a stream of them (a long sync) is reported at most this often. */
const REPORT_EVERY_MS = 300;

/**
 * Unread messages per chat, kept up to date (docs/offline-sync-protocol.md → Unread counts).
 *
 * Each chat is watched on its own, and only from your read position on, so a new message costs
 * one small lookup in its own chat. Counting by reading every saved message got slower with
 * every message kept on the device and froze the app for a moment on each new one.
 *
 * Unread = confirmed messages from others above your read watermark, or above the message you
 * marked as unread (docs/read-unread.md). Chats with nothing unread are left out.
 */
export function watchUnreadCounts(
  db: ConnectDb,
  me: string,
  onCounts: (counts: Map<string, number>) => void,
  onError: (e: unknown) => void = () => undefined,
): () => void {
  const watched = new Map<string, { cursor: number; count: number | null; sub: Subscription }>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let last = 0;

  const report = () => {
    if (timer || stopped) return;
    const wait = Math.max(REPORT_AFTER_MS, last + REPORT_EVERY_MS - Date.now());
    timer = setTimeout(() => {
      timer = null;
      // The first answer waits for every chat, so badges don't count up on screen.
      if ([...watched.values()].some((w) => w.count === null)) return;
      last = Date.now();
      const out = new Map<string, number>();
      for (const [id, w] of watched) if (w.count) out.set(id, w.count);
      onCounts(out);
    }, wait);
  };

  const watch = (id: string, cursor: number) => {
    const old = watched.get(id);
    if (old?.cursor === cursor) return;
    old?.sub.unsubscribe();
    const entry = { cursor, count: old?.count ?? null } as {
      cursor: number;
      count: number | null;
      sub: Subscription;
    };
    watched.set(id, entry);
    entry.sub = liveQuery(async () => {
      const above = await db.messages
        .where('[conversationId+serverSequence]')
        .between([id, cursor], [id, Dexie.maxKey], false, true)
        .toArray();
      return above.filter((m) => isUnreadMessage(m, me, cursor)).length;
    }).subscribe({
      next: (n) => {
        entry.count = n;
        report();
      },
      error: onError,
    });
  };

  const positions = liveQuery(async () => {
    const chats = await db.conversations.toArray();
    const mine = await db.receipts.bulkGet(
      chats.map((c) => [c.conversationId, me] as [string, string]),
    );
    return chats.map(
      (c, i) =>
        [c.conversationId, personalReadCursor(mine[i]?.readUpTo ?? 0, c.myUnreadFrom)] as const,
    );
  }).subscribe({
    next: (list) => {
      const ids = new Set(list.map(([id]) => id));
      for (const [id, w] of watched)
        if (!ids.has(id)) {
          w.sub.unsubscribe();
          watched.delete(id);
        }
      for (const [id, cursor] of list) watch(id, cursor);
      report();
    },
    error: onError,
  });

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    positions.unsubscribe();
    for (const w of watched.values()) w.sub.unsubscribe();
    watched.clear();
  };
}
