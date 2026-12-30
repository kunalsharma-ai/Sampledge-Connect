'use client';

import * as React from 'react';
import { Palette, RotateCcw, User, Users } from 'lucide-react';
import {
  type ChatThemeChoice,
  type Conversation,
  type SetSharedChatTheme,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Button, Dialog, DialogContent, useToast } from '@sampledge/ui';
import { useChatLook, useChatTheme } from '@/lib/chat-theme';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { useRecentlyDeletedApi } from '@/lib/message-lifecycle';
import { ChatSurface } from './controls';

/** Whether you may change what everyone in this chat sees (either person in a one-to-one chat). */
export function canShareTheme(c: Conversation | null | undefined): boolean {
  if (!c) return false;
  if (c.kind === 'dm' || c.kind === 'personal') return true;
  return c.myRole === 'owner' || c.myRole === 'moderator';
}

/**
 * Applies a theme to one chat: just for me (personal, as before) or for everyone in it. Sharing
 * clears your own theme for that chat, so you see what they see.
 */
export function useApplyChatTheme() {
  const t = useT();
  const themes = useChatTheme();
  const api = useRecentlyDeletedApi();
  const { toast } = useToast();
  return React.useCallback(
    async (
      conversationId: string,
      choice: ChatThemeChoice,
      scope: 'me' | 'both',
      theme?: SetSharedChatTheme['theme'],
    ) => {
      if (scope === 'me') {
        await themes.chooseForChat(conversationId, choice);
        return true;
      }
      if (!theme) return false;
      try {
        await api.setSharedTheme(conversationId, theme);
      } catch (e) {
        toast({
          title: t('Couldn’t share the theme'),
          description: (e as Error).message,
          tone: 'danger',
        });
        return false;
      }
      if (themes.perChat[conversationId]) await themes.chooseForChat(conversationId, null);
      return true;
    },
    [themes, api, toast, t],
  );
}

/** "Apply only for me / Apply for both / Cancel", shown before a chat's theme changes. */
export function ShareThemeDialog({
  open,
  onOpenChange,
  conversation,
  title,
  themeName,
  ownPicture = false,
  onChoose,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversation: Conversation | null;
  /** The chat's name. */
  title: string;
  themeName: string;
  /** A picture of one's own on the Connect side: for oneself only, "for both" would send it. */
  ownPicture?: boolean;
  onChoose: (scope: 'me' | 'both') => void;
}) {
  const t = useT();
  const group = !!conversation && conversation.kind !== 'dm';
  const allowed = canShareTheme(conversation) && !ownPicture;
  const pick = (scope: 'me' | 'both') => {
    onOpenChange(false);
    onChoose(scope);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('Share “{theme}” with {name}?', { theme: themeName, name: title })}
        description={t('Would you like to share this chat theme with the other participant?')}
      >
        <div className="mt-4 flex flex-col gap-2" data-testid="share-theme-options">
          <button
            type="button"
            data-testid="apply-only-me"
            onClick={() => pick('me')}
            className="flex items-start gap-3 rounded-lg border border-border px-3.5 py-3 text-left transition hover:border-border-strong hover:bg-surface-raised"
          >
            <User className="mt-0.5 size-4 shrink-0 text-text-muted" />
            <span>
              <span className="block text-label text-text">{t('Apply only for me')}</span>
              <span className="block text-meta text-text-subtle">
                {t('Only you see it. Nobody is told.')}
              </span>
            </span>
          </button>
          <button
            type="button"
            data-testid="apply-for-both"
            disabled={!allowed}
            onClick={() => pick('both')}
            className="flex items-start gap-3 rounded-lg border border-accent/50 px-3.5 py-3 text-left transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:border-border disabled:opacity-60 disabled:hover:bg-transparent"
          >
            <Users className="mt-0.5 size-4 shrink-0 text-accent" />
            <span>
              <span className="block text-label text-text">
                {group ? t('Apply for everyone') : t('Apply for both')}
              </span>
              <span className="block text-meta text-text-subtle">
                {ownPicture
                  ? t('Your own photo stays with you. Colours, gradients and emoji can be shared.')
                  : !allowed
                    ? t('Only group admins can change the theme for everyone.')
                    : group
                      ? t(
                          'Everyone here sees it on all their devices and gets a notice. Anyone with their own theme for this chat keeps it.',
                        )
                      : t(
                          '{name} sees it on all their devices and gets a notice. If they picked their own theme for this chat, they keep it.',
                          { name: title },
                        )}
              </span>
            </span>
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** "Shared theme" in a chat's details: what everyone sees, who set it, change or reset. */
export function SharedThemeCard({
  conversation,
  onChange,
}: {
  conversation: Conversation;
  onChange: () => void;
}) {
  const t = useT();
  const { directory } = useEngine();
  const me = useAuth().session?.user.userId;
  const look = useChatLook(conversation.conversationId, conversation.sharedTheme);
  const themes = useChatTheme();
  const api = useRecentlyDeletedApi();
  const { toast } = useToast();
  const shared = conversation.sharedTheme ?? null;
  const allowed = canShareTheme(conversation);
  const [busy, setBusy] = React.useState(false);
  const ownOverride = !!themes.perChat[conversation.conversationId];
  const by = shared
    ? shared.setBy === me
      ? t('you')
      : (directory.get(shared.setBy)?.displayName ?? t('someone'))
    : '';
  const reset = async () => {
    setBusy(true);
    try {
      await api.setSharedTheme(conversation.conversationId, null);
      toast({ title: t('Shared theme removed'), tone: 'success' });
    } catch (e) {
      toast({
        title: t('Couldn’t remove the shared theme'),
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="rounded-xl border border-border p-3" data-testid="shared-chat-theme">
      <div className="flex items-start gap-3">
        <ChatSurface look={look} className="h-12 w-[72px] shrink-0 rounded-lg" scale={0.1}>
          <span className="m-1.5 block h-2 w-8 rounded-full bg-bubble-other" />
          <span className="ml-auto mr-1.5 block h-2 w-7 rounded-full bg-bubble-own" />
        </ChatSurface>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-label font-semibold text-text">
            <Palette className="size-3.5 text-accent" aria-hidden />
            {conversation.kind === 'dm' ? t('Theme for both') : t('Theme for everyone')}
          </p>
          <p className="text-meta text-text-muted">
            {shared
              ? t('“{name}”, set by {by}.', { name: shared.name, by })
              : t('None. Each person sees their own theme.')}
            {shared && ownOverride ? ` ${t('You see your own theme for this chat instead.')}` : ''}
          </p>
        </div>
      </div>
      {allowed ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={onChange}
            data-testid="change-shared-theme"
          >
            {t('Change')}
          </Button>
          {shared ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void reset()}
              data-testid="reset-shared-theme"
            >
              <RotateCcw className="size-4" aria-hidden />
              {t('Reset shared theme')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
