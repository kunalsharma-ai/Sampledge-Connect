import { compareInbox, isHiddenChat, type Conversation } from '@sampledge/contracts';

/**
 * Switching chats (docs/unified-app.md → Switching chats). Both accounts are loaded; a chat of
 * the other account opens there. These rules keep the chat you picked on screen: nothing else
 * (MySpace, My Personal Space, an older pick) may take its place on its own.
 */

/** What a queued target opens, so the account can show it before it comes on screen. */
export function preOpenOf(
  target: Record<string, unknown>,
): { module: string; conversationId: string | null } | null {
  if (
    target.type === 'message' &&
    typeof target.conversationId === 'string' &&
    target.conversationId
  )
    return { module: 'messages', conversationId: target.conversationId };
  if (target.type === 'module' && typeof target.module === 'string' && target.module)
    return { module: target.module, conversationId: null };
  return null;
}

/**
 * The work account holding 'home' while both accounts are loaded: MySpace lives in the network
 * account, so 'home' is handed over there, but only when this account is on screen and nothing
 * the person chose for it is waiting. Hidden, or with a pick waiting, it rests on Messages.
 */
export function homeHandover(o: {
  module: string;
  dual: boolean;
  visible: boolean;
  pending: boolean;
}): 'keep' | 'messages' | 'network-home' {
  if (o.module !== 'home' || !o.dual) return 'keep';
  if (!o.visible || o.pending) return 'messages';
  return 'network-home';
}

/**
 * The chat to open on a wide screen when none is open: the top row of the inbox. Never My
 * Personal Space (its own row above the list), an archived, hidden or deleted chat. A chat you
 * marked unread is skipped when another will do, so opening the app doesn't clear the mark.
 */
export function defaultChatOf(conversations: readonly Conversation[]): string | null {
  const rows = conversations
    .filter(
      (c) =>
        c.kind !== 'personal' &&
        !c.myDeletedAt &&
        !c.myArchivedAt &&
        c.myRole !== null &&
        !isHiddenChat(c),
    )
    .sort(compareInbox);
  return (rows.find((c) => !c.myMarkedUnreadAt) ?? rows[0])?.conversationId ?? null;
}

/** A chat Teams & Channels may keep open: a channel you are in that you haven't deleted. */
const openableChannel = (c: Conversation) =>
  c.kind.startsWith('channel') && !c.myDeletedAt && !c.myArchivedAt && c.myRole !== null;

/**
 * The chat Teams & Channels shows. It keeps the open chat when that is a channel it may show,
 * otherwise the most recent such channel (on wide screens), or none.
 *
 * Never a channel you deleted: "Delete chat" closes a deleted chat, so picking it here again
 * made the two fight forever and the address bar flickered between ?c=<id> and no chat.
 */
export function channelToShow(
  conversations: readonly Conversation[],
  activeId: string | null,
  wide: boolean,
): string | null {
  const open = conversations.find((c) => c.conversationId === activeId);
  if (open && openableChannel(open)) return open.conversationId;
  if (!wide) return null;
  const first = conversations
    .filter(openableChannel)
    .sort((a, b) =>
      (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt),
    )[0];
  return first?.conversationId ?? null;
}
