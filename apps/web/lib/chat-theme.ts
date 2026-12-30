'use client';
import * as React from 'react';
import {
  ChatThemePolicySchema,
  PANEL_MAX_FILE_BYTES,
  DEFAULT_CHAT_THEME_POLICY,
  applyChatThemeChange,
  chatThemeChangeRequest,
  chatThemeImagePath,
  customImagesAllowed,
  isMyChatTheme,
  myChatTheme,
  resolveChatThemeChoice,
  mineWithShared,
  type SharedChatTheme,
  type ChatBackgroundAdjust,
  type ChatThemeChange,
  type ChatThemeChoice,
  type ChatThemeImageUpload,
  type ChatThemePolicy,
  type ChatThemeState,
  type CustomChatTheme,
  type Trinity,
} from '@sampledge/contracts';
import {
  chatThemeStyle,
  customChatThemeStyle,
  type ChatThemeStyle,
  type ResolvedZone,
} from '@sampledge/design-tokens';
import { useActiveZone, useTheme } from '@sampledge/ui';
import { shrinkTo } from './shrink-image';
import { isConnect } from './connect-mode';
import { API_URL, toApiUrl } from './config';
import { apiRequest, ApiFailure } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const KEY = 'chatTheme';
export interface ChatThemeCopy {
  themeId: ChatThemeChoice | null;
  policy: ChatThemePolicy;
  perChat: Record<string, ChatThemeChoice>;
  mine: CustomChatTheme[];
  favourites: ChatThemeChoice[];
}
const EMPTY: ChatThemeCopy = {
  themeId: null,
  policy: DEFAULT_CHAT_THEME_POLICY,
  perChat: {},
  mine: [],
  favourites: [],
};

/** One store per page, so every timeline, the details panel and Settings agree. */
type Listener = (s: ChatThemeCopy) => void;
/**
 * One copy per account (keyed by the account's local database): Work and SampConnect Network
 * run side by side in the unified app (docs/unified-app.md), each with its own rules.
 */
const slots = new Map<string, { listeners: Set<Listener>; current: ChatThemeCopy }>();
function slot(key: string) {
  let s = slots.get(key);
  if (!s) slots.set(key, (s = { listeners: new Set(), current: EMPTY }));
  return s;
}
const cur = (key: string): ChatThemeCopy => slot(key).current;
function publish(key: string, next: Partial<ChatThemeCopy>) {
  // Copies cached before a field existed get its default.
  const policy = ChatThemePolicySchema.safeParse(next.policy ?? {});
  slot(key).current = {
    ...EMPTY,
    ...next,
    policy: policy.success ? policy.data : DEFAULT_CHAT_THEME_POLICY,
  };
  slot(key).listeners.forEach((l) => l(slot(key).current));
}

/** Turns a queued call back into the change it carries (to replay it over a fresh copy). */
function changeOf(a: { key: string; method: string; body?: unknown }): ChatThemeChange | null {
  const b = (a.body ?? {}) as Record<string, unknown>;
  if (a.key === 'my-chat-theme') return { op: 'all', themeId: (b.themeId as never) ?? null };
  if (a.key === 'my-chat-theme:reset-chats') return { op: 'resetChats' };
  if (a.key === 'my-chat-theme:favourites')
    return { op: 'favourites', favourites: (b.favourites as never) ?? [] };
  if (a.key.startsWith('my-chat-theme:chat:'))
    return {
      op: 'chat',
      conversationId: a.key.slice('my-chat-theme:chat:'.length),
      themeId: a.method === 'DELETE' ? null : ((b.themeId as never) ?? null),
    };
  if (a.key.startsWith('my-chat-theme:mine:')) {
    const id = a.key.slice('my-chat-theme:mine:'.length);
    if (a.method === 'DELETE') return { op: 'deleteMine', id };
    const now = new Date().toISOString();
    return {
      op: 'saveMine',
      theme: { ...(b as never as CustomChatTheme), id, createdAt: now, updatedAt: now },
    };
  }
  return null;
}

/**
 * Your chat themes: for all chats, for single conversations, your own themes and favourites,
 * plus the organization's rules. All personal: saved on this device first and queued, so a
 * change shows at once, works offline and reaches your other devices (`chat-theme:changed`);
 * nobody else in a chat sees your choice. Organization rules come live through
 * `tenant:updated` (area `chat_themes`).
 */
export function useChatTheme() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const [s, setS] = React.useState<ChatThemeCopy>(cur(db.name));

  React.useEffect(() => {
    slot(db.name).listeners.add(setS);
    return () => void slot(db.name).listeners.delete(setS);
  }, []);

  const store = React.useCallback(
    (next: ChatThemeCopy) => {
      publish(db.name, next);
      void db.meta.put({ key: KEY, value: cur(db.name) });
    },
    [db],
  );

  const refresh = React.useCallback(async () => {
    try {
      const r = await apiRequest<ChatThemeState>('GET', '/v1/me/chat-theme', {
        token: await getAccessToken(),
      });
      let next: ChatThemeCopy = {
        themeId: r.themeId,
        policy: r.policy,
        perChat: r.perChat ?? {},
        mine: r.mine ?? [],
        favourites: r.favourites ?? [],
      };
      // Changes still waiting in the queue win over the server's older copy.
      for (const a of await engine.listActions()) {
        if (!a.key.startsWith('my-chat-theme') || a.state !== 'queued') continue;
        const c = changeOf(a);
        if (c) next = applyChatThemeChange(next, c);
      }
      store(next);
    } catch {
      /* offline: keep the cached copy */
    }
  }, [engine, getAccessToken, store]);

  React.useEffect(() => {
    void db.meta.get(KEY).then((row) => {
      if (row && cur(db.name) === EMPTY) publish(db.name, row.value as ChatThemeCopy);
    });
  }, [db]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['chatTheme', 'tenant', 'reconnected'], (e) => {
    if (e.type === 'chatTheme' && !e.refetch)
      store({ ...cur(db.name), themeId: e.themeId as ChatThemeChoice | null });
    else if (e.type === 'tenant' && e.area !== 'chat_themes') return;
    else void refresh();
  });

  const change = React.useCallback(
    async (c: ChatThemeChange) => {
      store(applyChatThemeChange(cur(db.name), c));
      if (c.op === 'resetChats')
        // Older per-chat changes would otherwise be sent after the reset and undo it.
        for (const a of await engine.listActions())
          if (a.key.startsWith('my-chat-theme:chat:') && a.state === 'queued')
            await db.actions.delete(a.key);
      const r = chatThemeChangeRequest(c);
      await engine.queueAction({
        key: r.key,
        method: r.method,
        path: r.path,
        body: r.body,
        label: LABEL[c.op],
      });
    },
    [db, engine, store],
  );

  const choose = React.useCallback(
    (themeId: ChatThemeChoice | null) => change({ op: 'all', themeId }),
    [change],
  );
  const chooseForChat = React.useCallback(
    (conversationId: string, themeId: ChatThemeChoice | null) =>
      change({ op: 'chat', conversationId, themeId }),
    [change],
  );
  const resetChats = React.useCallback(() => change({ op: 'resetChats' }), [change]);
  const saveMine = React.useCallback(
    (theme: CustomChatTheme) => change({ op: 'saveMine', theme }),
    [change],
  );
  const deleteMine = React.useCallback((id: string) => change({ op: 'deleteMine', id }), [change]);
  const toggleFavourite = React.useCallback(
    (choice: ChatThemeChoice) =>
      change({
        op: 'favourites',
        favourites: cur(db.name).favourites.includes(choice)
          ? cur(db.name).favourites.filter((f) => f !== choice)
          : [choice, ...cur(db.name).favourites],
      }),
    [change],
  );

  /** Uploads a prepared picture for My themes (needs a connection). */
  const uploadImage = React.useCallback(
    async (picture: Blob): Promise<ChatThemeImageUpload> => {
      // In the panels no upload is over 1 MB (docs/panel-network.md → Files).
      const image = isConnect() ? await shrinkTo(picture, PANEL_MAX_FILE_BYTES) : picture;
      let res: Response;
      try {
        res = await fetch(`${API_URL}/v1/me/chat-theme-images`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await getAccessToken()}`,
            'content-type': image.type || 'image/jpeg',
          },
          body: image,
        });
      } catch {
        throw new Error('Saving a picture needs a connection. Try again when you’re online.');
      }
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
      } & Partial<ChatThemeImageUpload>;
      if (!res.ok)
        throw new ApiFailure(res.status, {
          code: 'VALIDATION_FAILED',
          message: json.message ?? 'Couldn’t save the picture',
        } as never);
      return json as ChatThemeImageUpload;
    },
    [getAccessToken],
  );

  /** Owners and admins, online only (an organization-wide change). */
  const savePolicy = React.useCallback(
    async (policy: ChatThemePolicy) => {
      const r = await apiRequest<ChatThemeState>('PUT', '/v1/admin/chat-themes', {
        token: await getAccessToken(),
        body: policy,
      });
      store({ ...cur(db.name), policy: r.policy });
    },
    [getAccessToken, store],
  );

  return {
    ...s,
    /** Your theme for all chats, as it shows (falls back when no longer allowed). */
    effective: resolveChatThemeChoice(s),
    /** What a conversation shows. */
    forChat: (conversationId: string | null | undefined, shared?: SharedChatTheme | null) =>
      resolveChatThemeChoice(s, conversationId, shared),
    choose,
    chooseForChat,
    resetChats,
    saveMine,
    deleteMine,
    toggleFavourite,
    uploadImage,
    savePolicy,
    online,
  };
}

const LABEL: Record<ChatThemeChange['op'], string> = {
  all: 'Change chat theme',
  chat: 'Change this chat’s theme',
  resetChats: 'Reset chat themes',
  saveMine: 'Save your chat theme',
  deleteMine: 'Delete your chat theme',
  favourites: 'Change favourite themes',
};

/** A picture in a theme of your own, ready to draw. */
export interface ThemePicture {
  url: string;
  adjust: ChatBackgroundAdjust;
}

export interface ChatLook {
  choice: ChatThemeChoice;
  style: ChatThemeStyle;
  css: React.CSSProperties;
  picture: ThemePicture | null;
}

/** The look of a theme choice over the app theme in use. */
export function resolveLook(
  choice: ChatThemeChoice,
  mine: readonly CustomChatTheme[],
  policy: ChatThemePolicy,
  theme: ReturnType<typeof useTheme>['theme'],
  tenantId: string | null | undefined,
): ChatLook {
  const custom = isMyChatTheme(choice) ? myChatTheme(mine, choice) : null;
  const style = custom
    ? customChatThemeStyle(custom, theme.colors, theme.mode)
    : chatThemeStyle(choice, theme.colors, theme.mode);
  const picture =
    custom?.background.kind === 'image' && tenantId && customImagesAllowed(policy)
      ? {
          url: toApiUrl(chatThemeImagePath(tenantId, custom.background.imageId)),
          adjust: custom.background.adjust,
        }
      : null;
  return { choice, style, css: chatStyleCss(style), picture };
}

/** CSS variables and background for a conversation area. */
export function chatStyleCss(s: ChatThemeStyle): React.CSSProperties {
  return {
    background: s.background,
    ...(s.animated ? { backgroundSize: s.animated === 'shift' ? '400% 400%' : undefined } : {}),
    // The theme's plain colour, under and over a picture.
    ['--sc-chat-base' as string]: s.base,
    ['--sc-chat-halo' as string]: s.halo,
    // Tailwind's bubble and accent utilities read these.
    ['--sc-color-bubble-own' as string]: s.bubbleOwn,
    ['--sc-color-bubble-own-fg' as string]: s.bubbleOwnFg,
    ['--sc-color-bubble-other' as string]: s.bubbleOther,
    ['--sc-color-bubble-other-fg' as string]: s.bubbleOtherFg,
    ['--color-bubble-own' as string]: s.bubbleOwn,
    ['--color-bubble-own-fg' as string]: s.bubbleOwnFg,
    ['--color-bubble-other' as string]: s.bubbleOther,
    ['--color-bubble-other-fg' as string]: s.bubbleOtherFg,
    ['--sc-chat-accent' as string]: s.accent,
  };
}

/**
 * The right panel's own look, when it draws the chat too (docs/trinity-themes.md): it takes the
 * place of your theme for all chats, unless you asked to keep that one. A theme picked for one
 * chat, by you or for both, still shows in that chat.
 */
export function useZoneChat(
  conversationId: string | null | undefined,
  shared: SharedChatTheme | null | undefined,
  perChat: ChatThemeCopy['perChat'],
): ResolvedZone | null {
  const active = useActiveZone();
  const { appearance } = useTheme();
  const keep = (appearance as { trinity?: Trinity | null }).trinity?.chatTheme === true;
  if (!conversationId || active?.zone !== 'main' || keep) return null;
  return perChat[conversationId] || shared ? null : active.look;
}

function zoneChatLook(z: ResolvedZone): ChatLook {
  const c = z.theme.colors;
  const style: ChatThemeStyle = {
    ...chatThemeStyle('default', c, z.theme.mode),
    background: 'transparent',
    base: c.bg,
    animated: undefined,
    rich: false,
  };
  return { choice: 'default' as ChatThemeChoice, style, css: chatStyleCss(style), picture: null };
}

/** The look of one conversation (or of all chats when no id is given). */
export function useChatLook(
  conversationId?: string | null,
  /** The chat's shared theme ("Apply for both"), shown unless you set your own for it. */
  shared?: SharedChatTheme | null,
): ChatLook {
  const t = useChatTheme();
  const { theme } = useTheme();
  const tenantId = useAuth().session?.tenant.tenantId;
  const choice = t.forChat(conversationId, shared);
  const mine = React.useMemo(() => mineWithShared(t.mine, shared), [t.mine, shared]);
  const zone = useZoneChat(conversationId, shared, t.perChat);
  return React.useMemo(
    () => (zone ? zoneChatLook(zone) : resolveLook(choice, mine, t.policy, theme, tenantId)),
    [choice, mine, t.policy, theme, tenantId, zone],
  );
}

/** A look for any choice (previews and tiles). */
export function useLookFor(choice: ChatThemeChoice, mineOverride?: CustomChatTheme | null) {
  const t = useChatTheme();
  const { theme } = useTheme();
  const tenantId = useAuth().session?.tenant.tenantId;
  return React.useMemo(
    () =>
      resolveLook(
        mineOverride ? (`my:${mineOverride.id}` as ChatThemeChoice) : choice,
        mineOverride ? [mineOverride, ...t.mine] : t.mine,
        t.policy,
        theme,
        tenantId,
      ),
    [choice, mineOverride, t.mine, t.policy, theme, tenantId],
  );
}

/** Kept for older callers: the CSS of a library theme. */
export function chatThemeCss(
  id: string,
  theme: ReturnType<typeof useTheme>['theme'],
): React.CSSProperties {
  return chatStyleCss(chatThemeStyle(id, theme.colors, theme.mode));
}
export function useChatThemeStyle(id: string): React.CSSProperties {
  const { theme } = useTheme();
  return React.useMemo(() => chatThemeCss(id, theme), [id, theme]);
}

export const isOfflineError = (e: unknown) => e instanceof ApiFailure && e.status === 0;
