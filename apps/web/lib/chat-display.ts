'use client';
import * as React from 'react';
import { chatDisplayOf, type ChatDisplay } from '@sampledge/contracts';
import { useTheme } from '@sampledge/ui';
import { useAppearance } from './appearance';

/**
 * Your chat display settings (Wrap text, snippet Auto-detect language, message language
 * labels), as applied on this device. Cheap: reads the theme context, no request.
 */
export function useChatDisplay(): Required<ChatDisplay> {
  const { appearance } = useTheme();
  return chatDisplayOf(appearance.chat);
}

/**
 * Changes the chat display settings. They are part of your appearance, so they are synced to
 * the account, queue offline and follow you live to your other devices (docs/chat-display.md).
 * Use it only in the controls that change them (useAppearance asks the server once per mount).
 */
export function useSetChatDisplay() {
  const { appearance, choose } = useAppearance();
  const current = React.useRef(appearance.chat);
  current.current = appearance.chat;
  return React.useCallback(
    (patch: ChatDisplay) => choose({ chat: { ...chatDisplayOf(current.current), ...patch } }),
    [choose],
  );
}
