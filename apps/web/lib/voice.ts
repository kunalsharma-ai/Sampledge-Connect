'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  uuidv7,
  type CreateVoiceRequest,
  type ModerateIdeaRequest,
  type UpdateMyVoiceRequest,
  type UpdateVoiceRequest,
  type UploadTicket,
  type VoiceIdeaMe,
  type VoicePage,
  type VoicePrefs,
  type VoiceRatingRequest,
  type VoiceReplyRequest,
  type VoiceReportReason,
  type VoiceRoute,
  type VoiceSettings,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { putBytes } from './uploads';

/**
 * Your Voice on the web (docs/your-voice.md). Reads show the last copy at once (offline too), then
 * the server's, and follow `support:changed` (submissions) and `voice:changed` (ideas, settings).
 * Writes go through the device's action queue, so they work offline and send in order.
 */

/** Whose routes a screen talks to: your own, your workspace's desk or the console's. */
export const VOICE_DESK_PATH: Record<VoiceRoute, string> = {
  org: '/v1/voice-desk',
  platform: '/v1/platform/voice',
};
const KEY = 'voice|';

function useCached<T>(path: string | null, live: ('support' | 'voice')[]) {
  const { getAccessToken } = useAuth();
  const { db } = useEngine();
  const [got, setGot] = React.useState<{ path: string; data: T } | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const now = React.useRef(path);
  now.current = path;

  const refresh = React.useCallback(async () => {
    if (!path) return;
    try {
      const data = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      if (now.current !== path) return;
      setGot({ path, data });
      setError(null);
      void db.meta.put({ key: `voice:${path}`, value: data });
    } catch (e) {
      if (now.current === path) setError(e as Error);
    }
  }, [path, getAccessToken, db]);

  React.useEffect(() => {
    if (!path) return;
    let on = true;
    setError(null);
    void db.meta.get(`voice:${path}`).then((row) => {
      if (on && row?.value)
        setGot((cur) => (cur?.path === path ? cur : { path, data: row.value as T }));
    });
    void refresh();
    return () => {
      on = false;
    };
  }, [path, db, refresh]);
  useEngineChange(live, () => void refresh());

  const data = got && got.path === path ? got.data : null;
  const set = React.useCallback(
    (next: T) => {
      if (path) setGot({ path, data: next });
    },
    [path],
  );
  return { data, error, refresh, set };
}

export function useVoice<T>(path: string | null, live: ('support' | 'voice')[] = ['support']) {
  return useCached<T>(path, live);
}

/** A list with "Show more". A live change reloads the first page and keeps what is after it. */
export function useVoiceList<T, P extends VoicePage<T> = VoicePage<T>>(
  path: string | null,
  idOf: (item: T) => string,
  live: ('support' | 'voice')[] = ['support'],
) {
  const { getAccessToken } = useAuth();
  const first = useCached<P>(path, live);
  const [more, setMore] = React.useState<{ path: string; items: T[]; next: string | null } | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = React.useState(false);
  const extra = more && more.path === path ? more : null;
  const next = extra ? extra.next : (first.data?.next ?? null);
  const items = React.useMemo(() => {
    if (!first.data) return null;
    const seen = new Set(first.data.items.map(idOf));
    return [...first.data.items, ...(extra?.items ?? []).filter((i) => !seen.has(idOf(i)))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.data, extra]);
  const loadMore = async () => {
    if (!path || !next || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await apiRequest<P>(
        'GET',
        `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
        { token: await getAccessToken() },
      );
      setMore({ path, items: [...(extra?.items ?? []), ...r.items], next: r.next });
    } catch {
      // The button stays; tapping it tries again.
    } finally {
      setLoadingMore(false);
    }
  };
  return { ...first, items, next, loadMore, loadingMore };
}

/** Changes made here that have not reached the server yet. */
export function usePendingVoice() {
  const { db } = useEngine();
  return useLiveQuery(() => db.actions.filter((a) => a.key.startsWith(KEY)).toArray(), [db]) ?? [];
}

export type VoiceSide = 'mine' | VoiceRoute;

export function useVoiceActions(side: VoiceSide = 'mine') {
  const { engine } = useEngine();
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const base = side === 'mine' ? '/v1/voice' : VOICE_DESK_PATH[side];
    const sub = (id: string) => `${base}/submissions/${id}`;
    const idea = (id: string) => `${base}/ideas/${id}`;
    const queue = (
      key: string,
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
    ) => engine.queueAction({ key: `${KEY}${key}`, method, path, body, label });
    const now = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      now,
      /** Queued: returns the client id the submission can be found by. */
      send: async (b: Omit<CreateVoiceRequest, 'clientId'>, clientId = uuidv7()) => {
        await queue(`new|${clientId}`, 'POST', '/v1/voice/submissions', `Send “${b.title}”`, {
          ...b,
          clientId,
        });
        return clientId;
      },
      reply: (id: string, title: string, b: Omit<VoiceReplyRequest, 'clientId'>) => {
        const clientId = uuidv7();
        return queue(
          `reply|${id}|${clientId}`,
          'POST',
          `${sub(id)}/replies`,
          `Reply to “${title}”`,
          { ...b, clientId },
        );
      },
      read: (id: string) => now('POST', `${sub(id)}/read`, {}).catch(() => undefined),
      updateMine: (id: string, title: string, b: UpdateMyVoiceRequest) =>
        queue(`mine|${id}|${Object.keys(b).join()}`, 'PATCH', sub(id), `Update “${title}”`, b),
      rate: (id: string, title: string, b: VoiceRatingRequest) =>
        queue(`rate|${id}`, 'PUT', `${sub(id)}/rating`, `Rate “${title}”`, b),
      helpful: (id: string, replyId: string, helpful: boolean | null) =>
        queue(
          `helpful|${replyId}`,
          'PUT',
          `${sub(id)}/replies/${replyId}/helpful`,
          'Mark an answer',
          { helpful },
        ),
      prefs: (p: VoicePrefs) =>
        queue('prefs', 'PUT', '/v1/voice/me/prefs', 'Your Voice email choice', p),

      // Ideas
      engage: (id: string, b: VoiceIdeaMe) =>
        queue(`idea|${id}|${Object.keys(b).join()}`, 'PUT', `${idea(id)}/me`, 'Support an idea', b),
      comment: (id: string, text: string) => {
        const clientId = uuidv7();
        return queue(`comment|${id}|${clientId}`, 'POST', `${idea(id)}/comments`, 'Comment', {
          clientId,
          text,
        });
      },
      removeComment: (id: string, commentId: string) =>
        now('DELETE', `${idea(id)}/comments/${commentId}`),
      report: (id: string, reason: VoiceReportReason, commentId: string | null) =>
        queue(`report|${id}|${commentId}`, 'POST', `${idea(id)}/report`, 'Report', {
          reason,
          commentId,
        }),

      // The team. Asked directly: the answer (or refusal) matters right away.
      update: <T>(id: string, b: UpdateVoiceRequest) => now<T>('PATCH', sub(id), b),
      note: <T>(id: string, text: string) =>
        now<T>('POST', `${sub(id)}/notes`, { clientId: uuidv7(), text }),
      merge: <T>(id: string, intoRef: string) => now<T>('POST', `${sub(id)}/merge`, { intoRef }),
      moderate: <T>(id: string, b: ModerateIdeaRequest) => now<T>('PATCH', idea(id), b),
      saveSettings: (s: VoiceSettings) => now<VoiceSettings>('PUT', `${base}/settings`, s),
    };
  }, [engine, getAccessToken, side]);
}

export interface VoiceUploadItem {
  key: string;
  name: string;
  type: string;
  size: number;
  /** A preview made on this device. */
  preview: string | null;
  progress: number;
  id: string | null;
  error: string | null;
}

/** Files being added to a submission or reply: uploaded right away, sent by id. */
export function useVoiceFiles(side: VoiceSide, route: VoiceRoute) {
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<VoiceUploadItem[]>([]);
  const aborts = React.useRef(new Map<string, AbortController>());
  const previews = React.useRef<string[]>([]);
  React.useEffect(
    () => () => {
      for (const p of previews.current) URL.revokeObjectURL(p);
      for (const a of aborts.current.values()) a.abort();
    },
    [],
  );
  const base = side === 'mine' ? '/v1/voice' : VOICE_DESK_PATH[side];
  const patch = (key: string, p: Partial<VoiceUploadItem>) =>
    setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const add = async (file: File) => {
    const key = uuidv7();
    const type = (file.type || 'application/octet-stream').split(';')[0]!.trim();
    const preview = /^(image|video)\//.test(type) ? URL.createObjectURL(file) : null;
    if (preview) previews.current.push(preview);
    setItems((l) => [
      ...l,
      { key, name: file.name, type, size: file.size, preview, progress: 0, id: null, error: null },
    ]);
    const ctrl = new AbortController();
    aborts.current.set(key, ctrl);
    try {
      const token = await getAccessToken();
      const t = await apiRequest<UploadTicket>('POST', `${base}/uploads`, {
        token,
        body: { route, fileName: file.name, mimeType: type, sizeBytes: file.size },
      });
      await putBytes(
        t.uploadUrl,
        file,
        token ?? '',
        (progress) => patch(key, { progress }),
        ctrl.signal,
      );
      await apiRequest('POST', `/v1/uploads/${t.uploadId}/complete`, {
        token: await getAccessToken(),
      });
      patch(key, { id: t.attachment.attachmentId, progress: 1 });
    } catch (e) {
      if (!ctrl.signal.aborted) patch(key, { error: (e as Error).message });
    } finally {
      aborts.current.delete(key);
    }
  };
  const remove = (key: string) => {
    aborts.current.get(key)?.abort();
    const id = items.find((i) => i.key === key)?.id;
    setItems((l) => l.filter((i) => i.key !== key));
    if (id)
      void getAccessToken()
        .then((token) => apiRequest('DELETE', `${base}/uploads/${id}`, { token }))
        .catch(() => undefined);
  };
  return {
    items,
    add,
    remove,
    clear: () => setItems([]),
    ids: items.flatMap((i) => (i.id ? [i.id] : [])),
    busy: items.some((i) => !i.id && !i.error),
  };
}
export type VoiceFiles = ReturnType<typeof useVoiceFiles>;

/** Opens the small feedback form from anywhere (the header button, the command palette). */
const OPEN = 'sampconnect:open-voice';
export const openVoiceShortcut = () => window.dispatchEvent(new CustomEvent(OPEN));
export function useOpenVoiceShortcut(fn: () => void) {
  const ref = React.useRef(fn);
  ref.current = fn;
  React.useEffect(() => {
    const on = () => ref.current();
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
}
