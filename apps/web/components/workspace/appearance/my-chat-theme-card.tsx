'use client';

import type * as React from 'react';
import {
  CHAT_THEMES,
  isMyChatTheme,
  isSharedChatThemeChoice,
  myChatTheme,
  type ChatThemeChoice,
  type SharedChatTheme,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { useChatLook, useChatTheme } from '@/lib/chat-theme';
import { ChatSurface } from './controls';

function themeName(
  choice: ChatThemeChoice,
  t: ReturnType<typeof useChatTheme>,
  shared?: SharedChatTheme | null,
) {
  if (shared && isSharedChatThemeChoice(choice)) return shared.name;
  if (isMyChatTheme(choice)) return myChatTheme(t.mine, choice)?.name ?? 'Your theme';
  return CHAT_THEMES.find((x) => x.id === choice)?.name ?? 'App theme';
}

/** "My chat theme" in a conversation's details: personal, never changes anyone else's view. */
export function MyChatThemeCard({
  conversationId,
  shared,
  onOpen,
  Icon,
}: {
  conversationId: string;
  /** The chat's theme for everyone, if someone shared one. */
  shared?: SharedChatTheme | null;
  onOpen: () => void;
  Icon: React.ComponentType<{ className?: string }>;
}) {
  const t = useChatTheme();
  const look = useChatLook(conversationId, shared);
  const own = t.perChat[conversationId] ?? null;
  return (
    <section className="rounded-xl border border-border p-3" data-testid="my-chat-theme">
      <div className="flex items-start gap-3">
        <ChatSurface look={look} className="h-12 w-[72px] shrink-0 rounded-lg" scale={0.1}>
          <span className="m-1.5 block h-2 w-8 rounded-full bg-bubble-other" />
          <span className="ml-auto mr-1.5 block h-2 w-7 rounded-full bg-bubble-own" />
        </ChatSurface>
        <div className="min-w-0 flex-1">
          <p className="text-label font-semibold text-text">My chat theme</p>
          <p className="text-meta text-text-muted">
            {own
              ? `${themeName(own, t)}, just for this chat. Only you see it.`
              : isSharedChatThemeChoice(look.choice)
                ? `${themeName(look.choice, t, shared)}, shared with everyone in this chat.`
                : `${themeName(t.effective, t)} (your theme for all chats). Only you see it.`}
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={onOpen} data-testid="open-my-chat-theme">
          <Icon className="size-4" aria-hidden />
          Change
        </Button>
        {own ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => t.chooseForChat(conversationId, null)}
            data-testid="reset-my-chat-theme"
          >
            {shared ? 'Use the shared theme' : 'Use my all-chats theme'}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
