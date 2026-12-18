'use client';
import * as React from 'react';
import type {
  Conversation,
  DeleteChatsResult,
  DeleteForEveryonePreview,
  DeletedConversationList,
  PurgeConversationsResult,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * Delete controls for chats, groups and channels (docs/delete-controls.md). Every call is
 * checked by the server against your role; changes reach your other devices and every member
 * live (conversation:revoked / conversation:upsert), and the next sync confirms them.
 */
export function useDeleteControlsApi() {
  const { getAccessToken } = useAuth();
  const { engine } = useEngine();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      /** Several chats, for you only (they wait in Recently Deleted). */
      async deleteChats(conversationIds: string[]) {
        const r = await call<DeleteChatsResult>('POST', '/v1/conversations/delete-for-me', {
          conversationIds,
        });
        void engine.syncNow();
        return r;
      },
      preview: (id: string) =>
        call<DeleteForEveryonePreview>('POST', `/v1/conversations/${id}/delete-for-everyone`, {
          dryRun: true,
        }),
      async deleteForEveryone(id: string) {
        const r = await call<DeleteForEveryonePreview>(
          'POST',
          `/v1/conversations/${id}/delete-for-everyone`,
          {},
        );
        void engine.syncNow();
        return r;
      },
      listDeleted: () => call<DeletedConversationList>('GET', '/v1/conversations/deleted'),
      async restore(id: string) {
        const c = await call<Conversation>('POST', `/v1/conversations/deleted/${id}/restore`);
        void engine.syncNow();
        return c;
      },
      purge: (conversationIds: string[]) =>
        call<PurgeConversationsResult>('POST', '/v1/conversations/deleted/purge', {
          conversationIds,
        }),
    };
  }, [engine, getAccessToken]);
}
