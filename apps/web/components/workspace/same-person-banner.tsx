'use client';
import * as React from 'react';
import { Building2, History } from 'lucide-react';
import { colleagueKey, type Conversation } from '@sampledge/contracts';
import { useAccountEntry } from '@/lib/accounts';

/**
 * One chat per person (docs/unified-app.md). A colleague can also have reached you from their
 * SampConnect Network identity; that chat is folded into your work chat with them in the inbox.
 *  - In the work chat: a line links to those earlier Network messages, so no history is lost.
 *  - In the Network chat: a line says you work together and continues in the work chat
 *    (new messages there are turned away by the server).
 */
export function SamePersonBanner({
  conversation,
  space,
  me,
  dual,
  onOpen,
}: {
  conversation: Conversation;
  space: 'work' | 'network';
  me: string;
  dual: boolean;
  onOpen: (target: Record<string, unknown>) => void;
}) {
  const network = useAccountEntry(dual ? 'network' : null);
  const colleagues = network?.colleagues;
  const peer = conversation.memberIds.find((id) => id !== me);
  const twin = React.useMemo(() => {
    if (!dual || space !== 'work' || conversation.kind !== 'dm' || !peer || !network) return null;
    return (
      network.conversations.find(
        (c) =>
          c.lastMessageAt &&
          colleagueKey(
            {
              space: 'network',
              conversationId: c.conversationId,
              kind: c.kind,
              memberIds: c.memberIds,
              me: network.me,
            },
            network.colleagues,
          ) === peer,
      ) ?? null
    );
  }, [dual, space, conversation.kind, peer, network]);

  if (space === 'work') {
    if (!twin || !network) return null;
    const unread = network.unread.get(twin.conversationId) ?? 0;
    return (
      <button
        data-testid="same-person-history"
        onClick={() =>
          onOpen({ space: 'network', type: 'message', conversationId: twin.conversationId })
        }
        className="flex items-center gap-2 border-b border-border bg-surface-raised/60 px-6 py-2 text-left text-meta text-text-muted hover:text-text"
      >
        <History className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          Messages you exchanged through SampConnect Network are part of this chat.
        </span>
        <span className="shrink-0 font-medium text-accent">
          {unread > 0 ? `${unread} new · ` : ''}See earlier messages
        </span>
      </button>
    );
  }

  const workId =
    dual && conversation.kind === 'dm' && peer ? (colleagues?.get(peer) ?? null) : null;
  if (!workId) return null;
  return (
    <button
      data-testid="same-person-continue"
      onClick={() => onOpen({ space: 'work', type: 'person', userId: workId })}
      className="flex items-center gap-2 border-b border-border bg-accent/10 px-6 py-2 text-left text-meta text-text"
    >
      <Building2 className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        You work together, so you have one chat: these are earlier messages.
      </span>
      <span className="shrink-0 font-medium text-accent">Continue in your chat</span>
    </button>
  );
}
