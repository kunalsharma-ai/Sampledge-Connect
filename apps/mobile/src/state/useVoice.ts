import {
  uuidv7,
  type CreateVoiceRequest,
  type ModerateIdeaRequest,
  type UpdateMyVoiceRequest,
  type UpdateVoiceRequest,
  type VoiceIdeaMe,
  type VoicePage,
  type VoicePrefs,
  type VoiceRatingRequest,
  type VoiceReplyRequest,
  type VoiceReportReason,
  type VoiceRoute,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PendingVoice } from '../db/work';
import { deleteLocalFile } from '../lib/localFiles';
import { useWorkspace } from './AppProvider';

/**
 * Your Voice on the phone (docs/your-voice.md). The same routes as the web: the copy seen last
 * shows at once (offline too), then the server's, and open screens follow live changes. What
 * people send goes through the phone's queue; the desk's changes are asked directly.
 */
export type VoiceBase = '/v1/voice' | '/v1/voice-desk';

export function useVoice<T>(path: string | null) {
  const { engine } = useWorkspace();
  const [got, setGot] = useState<{ path: string; data: T } | null>(null);
  const [missing, setMissing] = useState(false);
  const now = useRef(path);
  now.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    const v = await engine.supportLoad<T>(path);
    if (now.current !== path) return;
    if (v !== undefined) setGot({ path, data: v });
    setMissing(v === undefined);
  }, [engine, path]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setMissing(false);
    void engine.supportCached<T>(path).then((v) => {
      if (live && v !== undefined) setGot((cur) => (cur?.path === path ? cur : { path, data: v }));
      void reload();
    });
    const off = engine.events.on('support', () => void reload());
    return () => {
      live = false;
      off();
    };
  }, [engine, path, reload]);
  return { data: got && got.path === path ? got.data : null, missing, reload };
}

/** A list with "Show more". A live change reloads the first page and keeps what is after it. */
export function useVoiceList<T, P extends VoicePage<T> = VoicePage<T>>(
  path: string | null,
  idOf: (item: T) => string,
) {
  const { engine } = useWorkspace();
  const first = useVoice<P>(path);
  const [more, setMore] = useState<{ path: string; items: T[]; next: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more && more.path === path ? more : null;
  const next = extra ? extra.next : (first.data?.next ?? null);
  const seen = new Set(first.data?.items.map(idOf));
  const items = first.data
    ? [...first.data.items, ...(extra?.items ?? []).filter((i) => !seen.has(idOf(i)))]
    : null;
  const loadMore = async () => {
    if (!path || !next || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await engine.voiceNow<P>(
        'GET',
        `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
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
export function useVoicePending(): PendingVoice[] {
  const { engine } = useWorkspace();
  const [pending, setPending] = useState<PendingVoice[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void engine.supportPending().then((p) => live && setPending(p));
    read();
    const off = engine.events.on('support', read);
    const offWork = engine.store.work.events.on('changed', (e) => e.kind === 'support' && read());
    return () => {
      live = false;
      off();
      offWork();
    };
  }, [engine]);
  return pending;
}

export function useVoiceActions(base: VoiceBase = '/v1/voice') {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const sub = (id: string) => `${base}/submissions/${id}`;
    const idea = (id: string) => `${base}/ideas/${id}`;
    const queue = (method: 'POST' | 'PUT' | 'PATCH', path: string, label: string, body: unknown) =>
      engine.supportAct({ method, path, body, label });
    return {
      send: (b: Omit<CreateVoiceRequest, 'clientId'>, clientId: string) =>
        queue('POST', '/v1/voice/submissions', `Send “${b.title}”`, { ...b, clientId }),
      reply: (id: string, title: string, b: Omit<VoiceReplyRequest, 'clientId'>) =>
        queue('POST', `${sub(id)}/replies`, `Reply to “${title}”`, { ...b, clientId: uuidv7() }),
      read: (id: string) => engine.voiceNow('POST', `${sub(id)}/read`, {}).catch(() => undefined),
      updateMine: (id: string, title: string, b: UpdateMyVoiceRequest) =>
        queue('PATCH', sub(id), `Update “${title}”`, b),
      rate: (id: string, title: string, b: VoiceRatingRequest) =>
        queue('PUT', `${sub(id)}/rating`, `Rate “${title}”`, b),
      helpful: (id: string, replyId: string, helpful: boolean | null) =>
        queue('PUT', `${sub(id)}/replies/${replyId}/helpful`, 'Mark an answer', { helpful }),
      prefs: (p: VoicePrefs) => queue('PUT', '/v1/voice/me/prefs', 'Your Voice email choice', p),
      engage: (id: string, b: VoiceIdeaMe) => queue('PUT', `${idea(id)}/me`, 'Support an idea', b),
      comment: (id: string, text: string) =>
        queue('POST', `${idea(id)}/comments`, 'Comment', { clientId: uuidv7(), text }),
      report: (id: string, reason: VoiceReportReason, commentId: string | null) =>
        queue('POST', `${idea(id)}/report`, 'Report', { reason, commentId }),
      removeComment: (id: string, commentId: string) =>
        engine.voiceNow('DELETE', `${idea(id)}/comments/${commentId}`),
      // The team
      update: (id: string, b: UpdateVoiceRequest) => engine.voiceNow('PATCH', sub(id), b),
      note: (id: string, text: string) =>
        engine.voiceNow('POST', `${sub(id)}/notes`, { clientId: uuidv7(), text }),
      merge: <T>(id: string, intoRef: string) =>
        engine.voiceNow<T>('POST', `${sub(id)}/merge`, { intoRef }),
      moderate: (id: string, b: ModerateIdeaRequest) => engine.voiceNow('PATCH', idea(id), b),
      /** A refused change the person gave up on. */
      discard: async (id: string) => {
        await engine.store.work.discardAction(id);
        engine.refreshSupport();
      },
    };
  }, [engine, base]);
}

export interface VoiceUploadItem {
  key: string;
  name: string;
  type: string;
  size: number;
  uri: string;
  id: string | null;
  error: string | null;
}

/** Files being added to a submission or reply: uploaded right away, sent by id. */
export function useVoiceFiles(base: VoiceBase, route: VoiceRoute) {
  const { engine } = useWorkspace();
  const [items, setItems] = useState<VoiceUploadItem[]>([]);
  const gone = useRef(new Set<string>());
  const forget = (id: string) =>
    void engine.voiceNow('DELETE', `${base}/uploads/${id}`).catch(() => undefined);
  /** `uri` is a copy in the app's own folder (keepPickedFile). */
  const add = async (f: { uri: string; name: string; type: string; size: number }) => {
    const key = uuidv7();
    setItems((l) => [...l, { ...f, key, id: null, error: null }]);
    const patch = (p: Partial<VoiceUploadItem>) =>
      setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
    try {
      const id = await engine.voiceUpload(base, {
        uri: f.uri,
        fileName: f.name,
        mimeType: f.type,
        sizeBytes: f.size,
        route,
      });
      if (gone.current.has(key)) forget(id);
      else patch({ id });
    } catch (e) {
      patch({ error: (e as Error).message });
    }
  };
  const remove = (item: VoiceUploadItem) => {
    gone.current.add(item.key);
    setItems((l) => l.filter((i) => i.key !== item.key));
    if (item.id) forget(item.id);
    deleteLocalFile(item.uri);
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
