import type { Redis } from 'ioredis';

/** Redis set of `tenantId:conversationId` the compliance archive should catch up on. */
export const ARCHIVE_DIRTY_KEY = 'compliance:archive:dirty';

/**
 * Tells the compliance archive a conversation changed (docs/compliance.md). Fire and forget:
 * it never slows down or fails the message itself; a periodic reconcile catches any miss.
 */
export function nudgeArchive(redis: Redis, tenantId: string, conversationId: string) {
  void redis.sadd(ARCHIVE_DIRTY_KEY, `${tenantId}:${conversationId}`).catch(() => undefined);
}

type Flusher = (tenantId: string, conversationId: string) => Promise<unknown>;
let flusher: Flusher | null = null;

/** The archive registers itself here at startup (no import cycle with messaging). */
export function registerArchiveFlusher(fn: Flusher | null) {
  flusher = fn;
}

/**
 * Before a message is deleted or rewritten, make sure the archive already holds its current
 * version, so a message deleted seconds after it was sent is still preserved. Waits at most
 * `timeoutMs`; never throws (the periodic reconcile still runs).
 */
export async function flushArchive(tenantId: string, conversationId: string, timeoutMs = 3000) {
  if (!flusher) return;
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    flusher(tenantId, conversationId).catch(() => undefined),
    new Promise((r) => {
      timer = setTimeout(r, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
}
