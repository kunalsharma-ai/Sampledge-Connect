'use client';
import * as React from 'react';
import {
  personalReadCursor,
  unreadDivider,
  type Receipt,
  type UnreadMessageLike,
} from '@sampledge/contracts';

/**
 * The "N unread messages" line inside an open chat (docs/read-unread.md). Where your unread part
 * started is taken once, when the chat opens, before reading it moves your receipt on, so the
 * line stays put while you read (WhatsApp). "Mark as unread" on a message moves it there.
 */
export function useUnreadDivider({
  conversationId,
  messages,
  receipts,
  unreadFrom,
  me,
}: {
  conversationId: string | null;
  messages: readonly (UnreadMessageLike & { conversationId: string })[] | undefined;
  /** undefined while loading: the line waits for your receipt. */
  receipts: readonly Receipt[] | undefined;
  unreadFrom: number | null | undefined;
  me: string;
}) {
  const [snap, setSnap] = React.useState<{ id: string; cursor: number } | null>(null);
  const ready =
    !!conversationId &&
    messages !== undefined &&
    receipts !== undefined &&
    (messages.length === 0 || messages[0]!.conversationId === conversationId);
  const readUpTo =
    receipts?.find((r) => r.userId === me && r.conversationId === conversationId)?.readUpTo ?? 0;
  // Take it once per chat (set during render so the first paint already has it).
  if (ready && snap?.id !== conversationId)
    setSnap({ id: conversationId, cursor: personalReadCursor(readUpTo, unreadFrom) });

  // A new "Mark as unread" while the chat is open moves the line to that message.
  const seen = React.useRef({ id: conversationId, from: unreadFrom });
  React.useEffect(() => {
    const prev = seen.current;
    seen.current = { id: conversationId, from: unreadFrom };
    if (!conversationId || prev.id !== conversationId) return; // a different chat opened
    if (!unreadFrom || unreadFrom === prev.from) return;
    setSnap({ id: conversationId, cursor: unreadFrom - 1 });
  }, [unreadFrom, conversationId]);

  const divider = React.useMemo(
    () =>
      snap && snap.id === conversationId && messages
        ? unreadDivider(messages, me, snap.cursor)
        : null,
    [snap, conversationId, messages, me],
  );
  const setCursor = React.useCallback(
    (cursor: number) => conversationId && setSnap({ id: conversationId, cursor }),
    [conversationId],
  );
  return { divider, cursor: snap?.id === conversationId ? snap.cursor : null, setCursor };
}
