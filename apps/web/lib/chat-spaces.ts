'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DEFAULT_CHAT_PREFS,
  normalizeLabels,
  uuidv7,
  type ChatPrefs,
  type SetMyChatViewRequest,
  type Conversation,
  type Message,
  type PersonalFilter,
  type Reminder,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Archived Chats and My Personal Space on the web (docs/chat-spaces.md). Every change is saved
 * on this device first and goes through the engine's action queue, so it works offline and
 * reaches all of your devices; lists come from REST, cached for offline use.
 */

// ---------- Archived Chats ----------

/** Archive or restore conversations in your own list. Works offline; private to you. */
export function useArchive() {
  const { db, engine } = useEngine();
  return React.useCallback(
    async (ids: string[], archived: boolean) => {
      const at = archived ? new Date().toISOString() : null;
      for (const id of ids) {
        await db.conversations.update(id, { myArchivedAt: at });
        // One queued change per conversation: toggling it again offline replaces the first.
        await engine.queueAction({
          key: `myarchive|${id}`,
          method: 'POST',
          path: '/v1/conversations/my-archive',
          body: { conversationIds: [id], archived },
          label: archived ? 'Archive chat' : 'Restore chat',
          conversationId: id,
        });
      }
    },
    [db, engine],
  );
}

/** Mark or unmark chats as favourites. Works offline; private to you. */
export function useFavourite() {
  const { db, engine } = useEngine();
  return React.useCallback(
    async (ids: string[], favourite: boolean) => {
      const at = favourite ? new Date().toISOString() : null;
      for (const id of ids) {
        await db.conversations.update(id, { myFavouriteAt: at });
        await engine.queueAction({
          key: `myfavourite|${id}`,
          method: 'POST',
          path: '/v1/conversations/my-favourites',
          body: { conversationIds: [id], favourite },
          label: favourite ? 'Add to favourites' : 'Remove from favourites',
          conversationId: id,
        });
      }
    },
    [db, engine],
  );
}

const VIEW_LABEL: Record<keyof SetMyChatViewRequest, string> = {
  markedUnread: 'Mark chat unread',
  unreadFrom: 'Mark messages unread',
  hidden: 'Hide chat',
  nickname: 'Rename chat for me',
  section: 'Move chat to a section',
};

type EngineLike = Pick<ReturnType<typeof useEngine>, 'db' | 'engine'>;

/**
 * Archive, favourite and pin for a chat of either account (the unified inbox shows both;
 * docs/unified-app.md). Pass the other account's `{ db, engine }` for its chats.
 */
export function chatActionsFor({ db, engine }: EngineLike) {
  const queue = async (
    id: string,
    patch: Partial<Conversation>,
    key: string,
    path: string,
    body: unknown,
    label: string,
  ) => {
    await db.conversations.update(id, patch);
    await engine.queueAction({ key, method: 'POST', path, body, label, conversationId: id });
  };
  return {
    archive: (id: string, archived: boolean) =>
      queue(
        id,
        { myArchivedAt: archived ? new Date().toISOString() : null },
        `myarchive|${id}`,
        '/v1/conversations/my-archive',
        { conversationIds: [id], archived },
        archived ? 'Archive chat' : 'Restore chat',
      ),
    favourite: (id: string, favourite: boolean) =>
      queue(
        id,
        { myFavouriteAt: favourite ? new Date().toISOString() : null },
        `myfavourite|${id}`,
        '/v1/conversations/my-favourites',
        { conversationIds: [id], favourite },
        favourite ? 'Add to favourites' : 'Remove from favourites',
      ),
    /**
     * Your private view of the chat (mark unread, hide, rename for me, section). Each field is
     * queued on its own, so a later change to one never drops another.
     */
    view: async (id: string, input: SetMyChatViewRequest) => {
      // Mark as read clears a "Mark as unread" on a message too (docs/read-unread.md).
      const patch: SetMyChatViewRequest =
        input.markedUnread === false && input.unreadFrom === undefined
          ? { ...input, unreadFrom: null }
          : input;
      // Mark as read also reads what's new, like opening the chat.
      if (patch.markedUnread === false) {
        const c = await db.conversations.get(id);
        if (c?.lastChangeSequence) await engine.markRead(id, c.lastChangeSequence);
      }
      const now = new Date().toISOString();
      const local: Partial<Conversation> = {};
      if (patch.markedUnread !== undefined)
        local.myMarkedUnreadAt = patch.markedUnread ? now : null;
      if (patch.unreadFrom !== undefined) local.myUnreadFrom = patch.unreadFrom || null;
      if (patch.hidden !== undefined) local.myHiddenAt = patch.hidden ? now : null;
      if (patch.nickname !== undefined) local.myNickname = patch.nickname?.trim() || null;
      if (patch.section !== undefined) local.mySection = patch.section?.trim() || null;
      await db.conversations.update(id, local);
      for (const [field, value] of Object.entries(patch)) {
        if (value === undefined) continue;
        await engine.queueAction({
          key: `myview|${field}|${id}`,
          method: 'PUT',
          path: `/v1/conversations/${id}/my-view`,
          body: { [field]: value },
          label: VIEW_LABEL[field as keyof SetMyChatViewRequest],
          conversationId: id,
        });
      }
    },
    /** Delete chat, for me only. Also used for the other account's chats in the one inbox. */
    deleteChat: (id: string) =>
      queue(
        id,
        { myDeletedAt: new Date().toISOString() },
        `mydelete|${id}`,
        `/v1/conversations/${id}/delete-for-me`,
        {},
        'Delete chat',
      ),
    /**
     * Clear chat, for me only: its messages so far leave this device now and the others with the
     * next sync; the chat stays in the list. Newer messages than you had here are kept.
     */
    clearChat: async (id: string) => {
      const c = await db.conversations.get(id);
      if (!c) return;
      const rows = await db.messages.where('conversationId').equals(id).toArray();
      const newest = rows.reduce((n, m) => Math.max(n, m.serverSequence ?? 0), 0);
      const through = Math.max(newest || c.lastChangeSequence, c.myClearedThrough ?? 0);
      await db.messages.bulkDelete(
        rows
          .filter((m) => m.serverSequence != null && m.serverSequence <= through)
          .map((m) => m.clientMessageId),
      );
      await queue(
        id,
        { myClearedThrough: through },
        `myclear|${id}`,
        `/v1/conversations/${id}/clear`,
        { through },
        'Clear chat',
      );
    },
    pin: (id: string, pinned: boolean) =>
      queue(
        id,
        { myPinnedAt: pinned ? new Date().toISOString() : null },
        `mypin|${id}`,
        '/v1/conversations/my-pins',
        { conversationIds: [id], pinned },
        pinned ? 'Pin chat' : 'Unpin chat',
      ),
  };
}

/** Your chat settings (archive, filter chips), cached on this device and synced to the others. */
export function useChatPrefs(): { prefs: ChatPrefs; set(next: ChatPrefs): Promise<void> } {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const row = useLiveQuery(() => db.meta.get('chat-prefs'), [db]);
  const prefs = { ...DEFAULT_CHAT_PREFS, ...(row?.value as ChatPrefs | undefined) };
  const online = state.online;
  const refresh = React.useCallback(async () => {
    try {
      const pending = await db.actions.get('chat-prefs');
      if (pending?.state === 'queued') return; // ours wins until it is sent
      const p = await apiRequest<ChatPrefs>('GET', '/v1/me/chat-prefs', {
        token: await getAccessToken(),
      });
      await db.meta.put({ key: 'chat-prefs', value: p });
    } catch {
      /* offline: keep the cached value */
    }
  }, [db, getAccessToken]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['chatPrefs', 'reconnected'], (e) => {
    if (e.type === 'chatPrefs')
      void db.meta.put({
        key: 'chat-prefs',
        value: { keepArchived: e.keepArchived, showFilters: e.showFilters ?? false },
      });
    else void refresh();
  });
  const set = React.useCallback(
    async (next: ChatPrefs) => {
      await db.meta.put({ key: 'chat-prefs', value: next });
      await engine.queueAction({
        key: 'chat-prefs',
        method: 'PUT',
        path: '/v1/me/chat-prefs',
        body: next,
        label: 'Change chat settings',
      });
    },
    [db, engine],
  );
  return { prefs, set };
}

export const isArchivedForMe = (c: Conversation) => !!c.myArchivedAt;

// ---------- My Personal Space ----------

export function personalSpaceOf(conversations: Conversation[] | undefined) {
  return conversations?.find((c) => c.kind === 'personal') ?? null;
}

/** Replace the labels on a Personal Space message. Works offline. */
export function useSetLabels() {
  const { db, engine } = useEngine();
  return React.useCallback(
    async (m: Message, labels: string[]) => {
      const next = normalizeLabels(labels);
      const metadata = { ...m.metadata };
      if (next.length) metadata.labels = next;
      else delete metadata.labels;
      // Shown right away; the server's `message:updated` confirms it.
      await db.messages.update(m.clientMessageId, { metadata } as never);
      await engine.queueAction({
        key: `labels|${m.messageId}`,
        method: 'PUT',
        path: `/v1/messages/${m.messageId}/labels`,
        body: { labels: next },
        label: 'Label message',
        conversationId: m.conversationId,
        messageId: m.messageId,
      });
    },
    [db, engine],
  );
}

export interface PersonalItems {
  items: Message[];
  labels: { label: string; count: number }[];
  nextCursor: number | null;
}

/** Filtered, searched items of your Personal Space (server-side, so all history is covered). */
export function usePersonalItems(
  opts: { filter: PersonalFilter; q: string; label: string | null; order: 'newest' | 'oldest' },
  enabled: boolean,
) {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [data, setData] = React.useState<PersonalItems | null>(null);
  const [loading, setLoading] = React.useState(false);
  const online = state.online;
  const key = `personal-items|${opts.filter}|${opts.q}|${opts.label ?? ''}|${opts.order}`;
  const load = React.useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ filter: opts.filter, order: opts.order, limit: '100' });
      if (opts.q) qs.set('q', opts.q);
      if (opts.label) qs.set('label', opts.label);
      const r = await apiRequest<PersonalItems>('GET', `/v1/personal-space/items?${qs}`, {
        token: await getAccessToken(),
      });
      setData(r);
      void db.meta.put({ key, value: r });
    } catch {
      const cached = await db.meta.get(key);
      if (cached) setData(cached.value as PersonalItems);
    } finally {
      setLoading(false);
    }
  }, [enabled, opts.filter, opts.q, opts.label, opts.order, getAccessToken, db, key]);
  React.useEffect(() => {
    const t = setTimeout(() => void load(), opts.q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, online, opts.q]);
  // Anything you add, label, pin or delete there refreshes the list.
  useEngineChange(['action', 'reconnected', 'reminder'], () => void load());
  return { data, loading, reload: load };
}

// ---------- Reminders ----------

export function useReminders() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<Reminder[] | null>(null);
  const online = state.online;
  const pending = useLiveQuery(
    () =>
      db.actions
        .where('key')
        .startsWith('reminder|')
        .filter((a) => a.state === 'queued')
        .toArray(),
    [db],
  );
  const store = React.useCallback(
    (next: Reminder[]) => {
      setItems(next);
      void db.meta.put({ key: 'reminders', value: next });
    },
    [db],
  );
  const refresh = React.useCallback(async () => {
    try {
      const r = await apiRequest<{ items: Reminder[] }>('GET', '/v1/reminders?status=all', {
        token: await getAccessToken(),
      });
      store(r.items);
    } catch {
      /* offline: keep the cached list */
    }
  }, [getAccessToken, store]);
  React.useEffect(() => {
    void db.meta.get('reminders').then((row) => {
      if (row) setItems((s) => s ?? (row.value as Reminder[]));
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['reminder', 'reconnected', 'action'], (e) => {
    if (e.type === 'reminder') {
      setItems((prev) => {
        const rest = (prev ?? []).filter((r) => r.reminderId !== e.reminder.reminderId);
        const next = e.reminder.status === 'cancelled' ? rest : [...rest, e.reminder];
        void db.meta.put({ key: 'reminders', value: next });
        return next;
      });
    } else if (e.type !== 'action' || e.key.startsWith('reminder|')) void refresh();
  });

  /** Set one on any message. Idempotent (the id is made here), so it can wait offline. */
  const create = React.useCallback(
    async (m: Message, remindAt: Date, note: string | null) => {
      const clientReminderId = uuidv7();
      const now = new Date().toISOString();
      const draft: Reminder = {
        reminderId: `local-${clientReminderId}`,
        clientReminderId,
        messageId: m.messageId,
        conversationId: m.conversationId,
        remindAt: remindAt.toISOString(),
        note,
        preview: m.content.text || `${m.attachments.length} attachment(s)`,
        status: 'scheduled',
        firedAt: null,
        cardMessageId: null,
        createdAt: now,
        updatedAt: now,
      };
      setItems((prev) => [...(prev ?? []), draft]);
      await engine.queueAction({
        key: `reminder|${clientReminderId}`,
        method: 'POST',
        path: '/v1/reminders',
        body: { clientReminderId, messageId: m.messageId, remindAt: draft.remindAt, note },
        label: 'Set reminder',
        conversationId: m.conversationId,
        messageId: m.messageId,
      });
    },
    [engine],
  );
  const cancel = React.useCallback(
    async (r: Reminder) => {
      setItems((prev) => (prev ?? []).filter((x) => x.reminderId !== r.reminderId));
      if (r.reminderId.startsWith('local-')) {
        await engine.discardAction(`reminder|${r.clientReminderId}`);
        return;
      }
      await engine.queueAction({
        key: `reminder|${r.reminderId}`,
        method: 'DELETE',
        path: `/v1/reminders/${r.reminderId}`,
        label: 'Cancel reminder',
      });
    },
    [db, engine],
  );
  const snooze = React.useCallback(
    async (r: Reminder, at: Date) => {
      setItems((prev) =>
        (prev ?? []).map((x) =>
          x.reminderId === r.reminderId
            ? { ...x, remindAt: at.toISOString(), status: 'scheduled' as const }
            : x,
        ),
      );
      await engine.queueAction({
        key: `reminder|${r.reminderId}`,
        method: 'PATCH',
        path: `/v1/reminders/${r.reminderId}`,
        body: { remindAt: at.toISOString() },
        label: 'Move reminder',
      });
    },
    [engine],
  );
  const byMessage = React.useMemo(() => {
    const out = new Map<string, Reminder>();
    for (const r of items ?? []) if (r.status === 'scheduled') out.set(r.messageId, r);
    for (const a of pending ?? [])
      if (a.method === 'POST' && a.messageId && !out.has(a.messageId))
        out.set(a.messageId, {
          reminderId: `local-${a.key}`,
          remindAt: (a.body as { remindAt: string }).remindAt,
        } as Reminder);
    return out;
  }, [items, pending]);
  return { items, byMessage, create, cancel, snooze, refresh };
}
