import {
  mineWithShared,
  resolveChatThemeChoice,
  type ChatThemeState,
  type SharedChatTheme,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { chatLook, type ChatLook, type LookContext } from '../lib/chatTheme';
import { useTheme } from '../theme/ThemeProvider';
import { useWorkspace } from './AppProvider';

/**
 * Your chat themes (kept on the phone, synced) and how a conversation looks over the current
 * app theme: your theme for that chat, else your theme for all chats. Personal: nobody else
 * sees it. Without a conversation id, the all-chats look.
 */
export function useChatTheme(
  conversationId?: string | null,
  /** The chat's shared theme ("Apply for both"); your own theme for the chat still wins. */
  shared?: SharedChatTheme | null,
): {
  state: ChatThemeState | null;
  look: ChatLook | null;
  /** Look for any choice (tiles and previews), with your own themes resolved. */
  lookFor: (choice: string) => ChatLook;
  ctx: LookContext;
} {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const [state, setState] = useState<ChatThemeState | null>(null);
  useEffect(() => {
    let live = true;
    void engine.getChatTheme().then((s) => live && s && setState(s));
    const off = engine.events.on('chatTheme', setState);
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  const ctx = useMemo<LookContext>(
    () => ({
      mine: mineWithShared(state?.mine ?? [], shared),
      imageUrl: (id) => engine.chatThemeImageUrl(id),
    }),
    [state?.mine, shared, engine],
  );
  const choice = state
    ? resolveChatThemeChoice(
        { ...state, perChat: state.perChat ?? {}, mine: state.mine ?? [] },
        conversationId,
        shared,
      )
    : 'default';
  const look = useMemo(
    () => (choice === 'default' ? null : chatLook(choice, theme.colors, theme.dark, ctx)),
    [choice, theme, ctx],
  );
  const lookFor = useCallback(
    (c: string) => chatLook(c as never, theme.colors, theme.dark, ctx),
    [theme, ctx],
  );
  return { state, look, lookFor, ctx };
}
