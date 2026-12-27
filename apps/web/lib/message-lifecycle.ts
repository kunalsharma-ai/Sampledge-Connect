'use client';
import * as React from 'react';
import type {
  AppChatSide,
  ChatMode,
  Conversation,
  DeleteScope,
  RecentlyDeletedActionResult,
  RecentlyDeletedList,
  SetSharedChatTheme,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { t } from '@sampledge/i18n';
import { useToast } from '@sampledge/ui';
import { apiRequest, ApiFailure } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';
import { useMessageEditing } from './message-editing';

/**
 * Delete for me / for everyone, Undo, Delete chat, Recently Deleted and disappearing messages
 * (docs/messaging.md). Deletes queue on this device first, so they work offline and show at
 * once; Undo asks the server, which alone decides whether the delete can still be reversed.
 */

type Item = { id: string; type: 'message' | 'chat' };

export function useRecentlyDeletedApi() {
  const { getAccessToken } = useAuth();
  const { engine } = useEngine();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      list: () => call<RecentlyDeletedList>('GET', '/v1/recently-deleted'),
      async restore(items: Item[]) {
        const r = await call<RecentlyDeletedActionResult>('POST', '/v1/recently-deleted/restore', {
          items,
        });
        // Restored messages come back through sync (their changeSequence moved).
        void engine.syncNow();
        return r;
      },
      purge: (items: Item[]) =>
        call<RecentlyDeletedActionResult>('POST', '/v1/recently-deleted/purge', { items }),
      setDisappearing: (conversationId: string, seconds: number | null) =>
        call<Conversation>('PUT', `/v1/conversations/${conversationId}/disappearing`, {
          seconds,
        }),
      /** "Apply for both": a theme everyone in the chat sees; null removes it. */
      setSharedTheme: (conversationId: string, theme: SetSharedChatTheme['theme']) =>
        call<Conversation>('PUT', `/v1/conversations/${conversationId}/theme`, { theme }),
    };
  }, [engine, getAccessToken]);
}

/** Delete messages for me or for everyone, with an Undo toast. */
export function useDeleteMessages() {
  const { engine, db } = useEngine();
  const { toast } = useToast();
  const rules = useMessageEditing();
  const api = useRecentlyDeletedApi();

  return React.useCallback(
    (messages: LocalMessage[], scope: DeleteScope) => {
      const ids = messages.map((m) => m.messageId).filter((x): x is string => !!x);
      if (!ids.length) return;
      for (const m of messages) {
        if (!m.messageId) continue;
        void engine.queueAction({
          key: `delete|${m.messageId}`,
          method: 'DELETE',
          path: `/v1/messages/${m.messageId}?scope=${scope}`,
          label: scope === 'me' ? t('Delete message for me') : t('Delete message for everyone'),
          conversationId: m.conversationId,
          messageId: m.messageId,
          intent: scope === 'me' ? { kind: 'hide' } : { kind: 'delete' },
        });
      }
      const undo = async () => {
        // Still waiting on this device: just take it back.
        const queued: string[] = [];
        for (const id of ids) {
          const a = await db.actions.get(`delete|${id}`);
          if (a?.state === 'queued' && a.attempts === 0) {
            await engine.discardAction(a.key);
            queued.push(id);
          }
        }
        const rest = ids.filter((id) => !queued.includes(id));
        if (!rest.length) {
          toast({ title: t('Restored'), tone: 'success', durationMs: 2500 });
          return;
        }
        const items = rest.map((id) => ({ id, type: 'message' as const }));
        try {
          let r = await api.restore(items);
          // A delete still on its way: give it a moment to land, then try once more.
          if (r.failed.length && r.done.length === 0) {
            await new Promise((res) => setTimeout(res, 900));
            r = await api.restore(items);
          }
          if (r.failed.length)
            toast({
              title: t('Too late to undo'),
              description: r.failed[0]!.reason,
              tone: 'danger',
            });
          else toast({ title: t('Restored'), tone: 'success', durationMs: 2500 });
        } catch (e) {
          toast({
            title: t('Couldn’t undo'),
            description: e instanceof ApiFailure ? e.message : undefined,
            tone: 'danger',
          });
        }
      };
      const n = ids.length;
      toast({
        title:
          scope === 'me'
            ? t('{n, plural, one {Message deleted for you} other {# messages deleted for you}}', {
                n,
              })
            : t(
                '{n, plural, one {Message deleted for everyone} other {# messages deleted for everyone}}',
                { n },
              ),
        description:
          scope === 'me'
            ? t('Find it in Recently Deleted for {days} days.', {
                days: rules.policy.recentlyDeletedDays,
              })
            : undefined,
        tone: 'success',
        durationMs: rules.policy.undoSeconds * 1000,
        action: { label: t('Undo'), onClick: () => void undo() },
      });
    },
    [engine, db, toast, rules.policy.recentlyDeletedDays, rules.policy.undoSeconds, api],
  );
}

// ---------- opening the dialogs from anywhere ----------

export const LIFECYCLE_EVENT = 'sc:message-lifecycle';
export interface LifecycleSide {
  /** What it is called in the dialog: work, social, or one app's chat (docs/app-chats.md). */
  mode: ChatMode | AppChatSide;
  clear: () => Promise<unknown>;
  remove: () => Promise<unknown>;
  /** Set when it is a chat of the account on screen (Undo is offered). */
  ownId?: string;
}
export type LifecycleRequest =
  | { kind: 'recently-deleted' }
  | {
      kind: 'delete-chat' | 'clear-chat';
      conversation: Conversation;
      name: string;
      /** The chat, and its Social side when it has one: each is cleared or deleted on its own. */
      sides: LifecycleSide[];
    }
  | { kind: 'disappearing'; conversation: Conversation };

export function openLifecycle(req: LifecycleRequest) {
  window.dispatchEvent(new CustomEvent<LifecycleRequest>(LIFECYCLE_EVENT, { detail: req }));
}
