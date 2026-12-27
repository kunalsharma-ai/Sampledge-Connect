'use client';
import * as React from 'react';
import {
  CHAT_BACKGROUND_MAX_EDGE,
  ChatBackgroundAdjustSchema,
  DEFAULT_CHAT_BACKGROUND_ADJUST,
  customImagesAllowed,
  isSharedChatThemeChoice,
  newMyChatThemeId,
  type ChatBackgroundAdjust,
  type Conversation,
} from '@sampledge/contracts';
import { useEngine } from './engine';
import { useChatLook, useChatTheme, useZoneChat } from './chat-theme';
import { useAuth } from './auth';
import { apiRequest } from './api';
import { attachmentUrl, uploadFile } from './uploads';

/**
 * Personal chat background pictures. They never leave this device: the picture and its edits
 * are kept in this browser's offline database, one for all chats and optionally one per
 * conversation (which wins). Nothing is uploaded, so there is nothing to set up.
 */
export type ChatBackgroundSlot = 'all' | { conversationId: string };

export interface StoredChatBackground {
  image: Blob;
  adjust: ChatBackgroundAdjust;
  updatedAt: number;
}

export interface LoadedChatBackground extends StoredChatBackground {
  /** An object URL for the picture, valid while the page is open. */
  url: string;
}

const keyOf = (slot: ChatBackgroundSlot) =>
  slot === 'all' ? 'chatBackground:all' : `chatBackground:c:${slot.conversationId}`;

/** One cache per page, so the timeline, Settings and the details panel agree. */
const cache = new Map<string, LoadedChatBackground | null>();
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function put(key: string, v: StoredChatBackground | null) {
  const old = cache.get(key);
  if (old) URL.revokeObjectURL(old.url);
  cache.set(key, v ? { ...v, url: URL.createObjectURL(v.image) } : null);
  notify();
}

function parseStored(value: unknown): StoredChatBackground | null {
  const v = value as Partial<StoredChatBackground> | undefined;
  if (!v || !(v.image instanceof Blob)) return null;
  const adjust = ChatBackgroundAdjustSchema.safeParse(v.adjust ?? {});
  return {
    image: v.image,
    adjust: adjust.success ? adjust.data : DEFAULT_CHAT_BACKGROUND_ADJUST,
    updatedAt: v.updatedAt ?? 0,
  };
}

function useSubscribe() {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(force);
    return () => void listeners.delete(force);
  }, []);
}

/** Read and change one slot (all chats, or one conversation). */
export function useChatBackgroundSlot(slot: ChatBackgroundSlot | null) {
  const { db } = useEngine();
  useSubscribe();
  const key = slot ? keyOf(slot) : null;

  React.useEffect(() => {
    if (!key || cache.has(key) || loading.has(key)) return;
    const p = db.meta
      .get(key)
      .then((row) => put(key, parseStored(row?.value)))
      .catch(() => put(key, null))
      .finally(() => loading.delete(key));
    loading.set(key, p);
  }, [db, key]);

  const save = React.useCallback(
    async (image: Blob, adjust: ChatBackgroundAdjust) => {
      if (!key) return;
      const v: StoredChatBackground = { image, adjust, updatedAt: Date.now() };
      await db.meta.put({ key, value: v });
      put(key, v);
    },
    [db, key],
  );
  const remove = React.useCallback(async () => {
    if (!key) return;
    await db.meta.delete(key);
    put(key, null);
  }, [db, key]);

  return {
    background: key ? (cache.get(key) ?? null) : null,
    loaded: key ? cache.has(key) : true,
    save,
    remove,
  };
}

/**
 * A conversation's shared picture (issue #142): set from the chat's details, uploaded to the
 * conversation, and shown to everyone in it on every device. The picture's bytes are kept in
 * this browser's offline database once downloaded, so it still shows offline.
 */
const sharedKey = (attachmentId: string) => `chatBackground:shared:${attachmentId}`;

export function useSharedChatBackground(conversation: Conversation | null) {
  const { db } = useEngine();
  const { getAccessToken } = useAuth();
  useSubscribe();
  const conversationId = conversation?.conversationId ?? null;
  const bg = conversation?.background ?? null;
  const key = bg ? sharedKey(bg.attachmentId) : null;

  React.useEffect(() => {
    if (!bg || !key || cache.has(key) || loading.has(key)) return;
    const p = (async () => {
      const row = await db.meta.get(key).catch(() => undefined);
      const stored = parseStored(row?.value);
      if (stored) return put(key, stored);
      const url = await attachmentUrl(bg.attachmentId, getAccessToken);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const v: StoredChatBackground = {
        image: await res.blob(),
        adjust: DEFAULT_CHAT_BACKGROUND_ADJUST,
        updatedAt: Date.now(),
      };
      await db.meta.put({ key, value: v }).catch(() => undefined);
      put(key, v);
    })()
      .catch(() => undefined)
      .finally(() => loading.delete(key));
    loading.set(key, p);
  }, [db, key, bg, getAccessToken]);

  const save = React.useCallback(
    async (image: Blob, adjust: ChatBackgroundAdjust) => {
      if (!conversationId) return;
      const current = key ? cache.get(key) : null;
      let attachmentId = bg?.attachmentId;
      // A new picture is uploaded; only edits to the same picture just update the settings.
      if (!attachmentId || current?.image !== image) {
        const file = new File([image], 'chat-background.jpg', { type: 'image/jpeg' });
        const a = await uploadFile(
          file,
          conversationId,
          getAccessToken,
          () => undefined,
          new AbortController().signal,
        );
        attachmentId = a.attachmentId;
        const v: StoredChatBackground = { image, adjust, updatedAt: Date.now() };
        await db.meta.put({ key: sharedKey(attachmentId), value: v }).catch(() => undefined);
        put(sharedKey(attachmentId), v);
      }
      await apiRequest<Conversation>('PUT', `/v1/conversations/${conversationId}/background`, {
        token: await getAccessToken(),
        body: { attachmentId, adjust },
      });
    },
    [conversationId, bg, key, db, getAccessToken],
  );
  const remove = React.useCallback(async () => {
    if (!conversationId) return;
    await apiRequest<Conversation>('DELETE', `/v1/conversations/${conversationId}/background`, {
      token: await getAccessToken(),
    });
  }, [conversationId, getAccessToken]);

  const loaded = key ? cache.get(key) : null;
  return {
    background: bg && loaded ? { ...loaded, adjust: bg.adjust } : null,
    /** Who set it, for "Set by …". */
    setBy: bg?.setBy ?? null,
    loaded: key ? cache.has(key) : true,
    save,
    remove,
  };
}

/**
 * The picture to show behind a conversation, from your choices first:
 * 1. a theme of your own you set for this chat (a picture, or none when it isn't one),
 * 2. the chat's shared picture someone set for everyone,
 * 3. a picture kept on this device for this chat (before pictures synced),
 * 4. your theme for all chats when it is a picture,
 * 5. a picture kept on this device for all chats.
 * None when the organization has switched pictures off (they stay saved).
 */
export function useChatBackground(conversation: Conversation | null) {
  const themes = useChatTheme();
  const look = useChatLook(conversation?.conversationId ?? null, conversation?.sharedTheme);
  const all = useChatBackgroundSlot('all');
  const local = useChatBackgroundSlot(
    conversation ? { conversationId: conversation.conversationId } : null,
  );
  const shared = useSharedChatBackground(conversation);
  const inZone = !!useZoneChat(
    conversation?.conversationId,
    conversation?.sharedTheme,
    themes.perChat,
  );
  if (!customImagesAllowed(themes.policy)) return null;
  const own = conversation ? themes.perChat[conversation.conversationId] : undefined;
  if (own && look.choice === own) return look.picture;
  // A theme someone applied for everyone here, when it is a picture.
  if (isSharedChatThemeChoice(look.choice) && look.picture) return look.picture;
  if (shared.background) return shared.background;
  if (local.background) return local.background;
  if (look.picture) return look.picture;
  // A panel with a look of its own takes the place of what you chose for all chats.
  return inZone ? null : all.background;
}

/**
 * Turns a picked file into a background picture: decoded on the device, shrunk to at most
 * 2560 px on the long edge, optionally rotated or flipped, and saved as JPEG (which also drops
 * location and camera metadata).
 */
export async function prepareChatBackground(
  file: Blob,
  opts: { rotate?: 0 | 90 | 180 | 270; flipX?: boolean } = {},
): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This picture can’t be opened here. Try a JPEG, PNG or WebP picture.');
  }
  const rotate = opts.rotate ?? 0;
  const s = Math.min(1, CHAT_BACKGROUND_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * s);
  const h = Math.round(bitmap.height * s);
  const sideways = rotate === 90 || rotate === 270;
  const canvas = document.createElement('canvas');
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t prepare pictures.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  if (opts.flipX) ctx.scale(-1, 1);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Couldn’t prepare the picture.'))),
      'image/jpeg',
      0.88,
    ),
  );
}

/**
 * Pictures people chose before chat pictures synced lived only on one device. Once online,
 * each one is uploaded once as a theme in My themes and chosen where it was used (all chats or
 * that chat), so it follows the person to every device; then the device copy is removed.
 */
export function useMoveDevicePicturesToAccount() {
  const { db, state } = useEngine();
  const themes = useChatTheme();
  const online = state.online;
  const running = React.useRef(false);
  React.useEffect(() => {
    if (!online || running.current || !customImagesAllowed(themes.policy)) return;
    running.current = true;
    void (async () => {
      try {
        const rows = (await db.meta.toArray()).filter(
          (r) => r.key === 'chatBackground:all' || r.key.startsWith('chatBackground:c:'),
        );
        for (const row of rows) {
          const stored = parseStored(row.value);
          if (!stored) continue;
          const { imageId } = await themes.uploadImage(stored.image);
          const id = newMyChatThemeId();
          const now = new Date().toISOString();
          const forChat = row.key.startsWith('chatBackground:c:')
            ? row.key.slice('chatBackground:c:'.length)
            : null;
          await themes.saveMine({
            id,
            name: forChat ? 'Chat picture' : 'My picture',
            background: { kind: 'image', imageId, adjust: stored.adjust },
            bubbles: {},
            createdAt: now,
            updatedAt: now,
          });
          if (forChat) await themes.chooseForChat(forChat, `my:${id}`);
          else await themes.choose(`my:${id}`);
          await db.meta.delete(row.key);
          put(row.key, null);
        }
      } catch {
        // Try again next time the app is online.
        running.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, themes.policy]);
}
