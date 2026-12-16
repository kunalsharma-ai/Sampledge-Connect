'use client';
import * as React from 'react';
import {
  DEFAULT_MESSAGE_EDITING_STATE,
  MessageEditingPolicySchema,
  type MessageEditHistory,
  type MessageEditingPolicy,
  type MessageEditingState,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const KEY = 'messageEditing';

/** One copy per page, so every timeline and the admin card agree. */
type Listener = (s: MessageEditingState) => void;
/**
 * One copy per account (keyed by the account's local database): Work and SampConnect Network
 * run side by side in the unified app (docs/unified-app.md), each with its own rules.
 */
const slots = new Map<string, { listeners: Set<Listener>; current: MessageEditingState }>();
function slot(key: string) {
  let s = slots.get(key);
  if (!s) slots.set(key, (s = { listeners: new Set(), current: DEFAULT_MESSAGE_EDITING_STATE }));
  return s;
}
const cur = (key: string): MessageEditingState => slot(key).current;
function publish(key: string, next: MessageEditingState) {
  const p = MessageEditingPolicySchema.safeParse(next.policy ?? {});
  slot(key).current = {
    ...next,
    policy: p.success ? p.data : DEFAULT_MESSAGE_EDITING_STATE.policy,
  };
  slot(key).listeners.forEach((l) => l(slot(key).current));
}

/**
 * The organization's message editing rules (docs/editing.md), cached on this device so Edit
 * shows or hides correctly offline too. Changes arrive live through `tenant:updated` (area
 * `messages`); the server checks the same rules again when a queued edit is sent.
 */
export function useMessageEditing() {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.connectivity === 'online';
  const [s, setS] = React.useState<MessageEditingState>(cur(db.name));

  React.useEffect(() => {
    slot(db.name).listeners.add(setS);
    return () => void slot(db.name).listeners.delete(setS);
  }, []);

  const store = React.useCallback(
    (next: MessageEditingState) => {
      publish(db.name, next);
      void db.meta.put({ key: KEY, value: next });
    },
    [db],
  );

  const refresh = React.useCallback(async () => {
    try {
      store(
        await apiRequest<MessageEditingState>('GET', '/v1/message-editing', {
          token: await getAccessToken(),
        }),
      );
    } catch {
      /* offline: keep the cached copy */
    }
  }, [getAccessToken, store]);

  React.useEffect(() => {
    void db.meta.get(KEY).then((row) => {
      if (row) publish(db.name, row.value as MessageEditingState);
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['tenant', 'reconnected'], (e) => {
    if (e.type === 'tenant' && e.area !== 'messages') return;
    void refresh();
  });

  /** Owners and admins, online only (an organization-wide change). */
  const savePolicy = React.useCallback(
    async (policy: MessageEditingPolicy) => {
      store(
        await apiRequest<MessageEditingState>('PUT', '/v1/admin/message-editing', {
          token: await getAccessToken(),
          body: policy,
        }),
      );
    },
    [getAccessToken, store],
  );

  const history = React.useCallback(
    async (messageId: string) =>
      apiRequest<MessageEditHistory>('GET', `/v1/messages/${messageId}/edits`, {
        token: await getAccessToken(),
      }),
    [getAccessToken],
  );

  return { ...s, online, savePolicy, history, refresh };
}
