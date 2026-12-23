'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ConnectDb, SyncEngine } from '@sampledge/offline';
import {
  KH_PRESENCE_REFRESH_MS,
  newKhId,
  type KhComment,
  type KhCursorEvent,
  type KhDoc,
  type KhExportFormat,
  type KhFile,
  type KhItem,
  type KhItemSummary,
  type KhKind,
  type KhPolicy,
  type KhMyTemplate,
  type KhPresent,
  type KhSearchHit,
  type KhShareTarget,
  type KhShares,
  type KhTemplateLibrary,
  type KhVersion,
  type KhVersionSummary,
  type MoveKhItemRequest,
  type SaveKhItemRequest,
  type SaveKhItemResult,
  type SaveKhTemplateRequest,
  type SetKhSharesRequest,
  type UploadTicket,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';
import { beforeSignOut, useEngine } from './engine';
import { KhSaver, type KhSaveState } from './knowledge-saver';
import { putBytes } from './uploads';

/**
 * Knowledge Hub on the web (docs/knowledge-hub.md).
 *
 * Reads are cached in this identity's IndexedDB (`db.meta`), so notebooks and pages open at once
 * and offline. Text, titles and layout are saved by KhSaver (knowledge-saver.ts): a draft on this
 * device until the server confirms it, tried again for as long as it takes. The other changes
 * (pin, move, archive...) go through the engine's durable action queue. Ids are made here, so
 * creating works offline too. Other devices and people hear `knowledge:changed` and refetch.
 */

export const KH_KEY = 'kh|';
const cacheKey = (path: string) => `knowledge:${path}`;

/** Live data for one Knowledge Hub GET path. */
export function useKh<T>(
  path: string | null,
  opts: {
    itemId?: string;
    /** Leave out reloads for text someone is writing. */
    quiet?: boolean;
    /** Follows comments or templates instead of items. */
    scope?: 'comments' | 'templates';
  } = {},
): { data: T | undefined; loading: boolean; error: string | null; reload(): Promise<void> } {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const row = useLiveQuery(() => (path ? db.meta.get(cacheKey(path)) : undefined), [db, path]);
  const [loading, setLoading] = React.useState(!!path);
  const [error, setError] = React.useState<string | null>(null);
  const oneItem = opts.itemId;
  const reload = React.useCallback(async () => {
    if (!path) return;
    try {
      // Made on this device a moment ago: the server doesn't have it yet.
      if (oneItem && (await db.actions.get(`${KH_KEY}create|${oneItem}`))) return;
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      await db.meta.put({ key: cacheKey(path), value: v });
      setError(null);
    } catch (e) {
      // Deleted, or no longer shared with you: don't go on showing this device's copy.
      if (e instanceof ApiFailure && (e.status === 404 || e.status === 403))
        await db.meta.delete(cacheKey(path));
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [db, path, oneItem, getAccessToken]);
  React.useEffect(() => {
    if (path && online) void reload();
    else if (!online) setLoading(false);
  }, [path, online, reload]);
  const itemId = opts.itemId;
  const quiet = opts.quiet;
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = (ms: number) => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void reload();
      }, ms);
    };
    const off = engine.onChange((e) => {
      if (
        e.type === 'reconnected' ||
        (e.type === 'tenant' && e.area === 'knowledge') ||
        (e.type === 'action' && e.key.startsWith(KH_KEY))
      )
        return soon(0);
      if (e.type !== 'knowledge') return;
      if (e.scope === 'comments' || e.scope === 'templates') {
        if (opts.scope === e.scope) soon(0);
        return;
      }
      if (opts.scope || (itemId && e.itemIds && !e.itemIds.includes(itemId))) return;
      // Text someone is writing changes every second or so: lists follow at an easier pace.
      if (e.what === 'content') {
        if (!quiet) soon(itemId ? 0 : 3000);
        return;
      }
      soon(150);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [engine, reload, itemId, quiet, opts.scope]);
  return { data: row?.value as T | undefined, loading: loading && !row, error, reload };
}

/** Writes a value into a cached path (shows a change at once, before the server answers). */
export function useKhCache() {
  const { db } = useEngine();
  return React.useCallback(
    async <T>(path: string, fn: (prev: T | undefined) => T | undefined) => {
      const prev = (await db.meta.get(cacheKey(path)))?.value as T | undefined;
      const next = fn(prev);
      if (next !== undefined) await db.meta.put({ key: cacheKey(path), value: next });
    },
    [db],
  );
}

/** Knowledge Hub changes and requests. */
export function useKhApi() {
  const { engine } = useEngine();
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const queue = (
      key: string,
      method: 'POST' | 'PUT' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
    ) => engine.queueAction({ key: `${KH_KEY}${key}`, method, path, body, label });
    const item = (id: string) => `/v1/knowledge/items/${id}`;
    const attachNow = async (
      id: string,
      picked: File,
      onProgress: (f: number) => void = () => undefined,
      signal: AbortSignal = new AbortController().signal,
    ): Promise<KhFile> => {
      const file = await printablePicture(picked);
      const t = await req<UploadTicket>('POST', `${item(id)}/files/upload`, {
        fileName: file.name,
        mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
        sizeBytes: file.size,
      });
      await putBytes(t.uploadUrl, file, (await getAccessToken()) ?? '', onProgress, signal);
      await req('POST', `/v1/uploads/${t.uploadId}/complete`);
      return req<KhFile>('POST', `${item(id)}/files`, { fileId: t.uploadId });
    };
    return {
      /** Creates an item (queued, works offline). Returns its id at once. */
      create: async (body: SaveKhItemRequest & { kind: KhKind }): Promise<string> => {
        const id = newKhId();
        await queue(`create|${id}`, 'PUT', item(id), `New ${body.kind}`, body);
        return id;
      },
      /** Saves now when online (uploads need the item on the server first). */
      createNow: (body: SaveKhItemRequest & { kind: KhKind }) =>
        req<SaveKhItemResult>('PUT', item(newKhId()), body),
      /** Changes an item that was just made and isn't open anywhere. */
      putNow: (id: string, body: SaveKhItemRequest) => req<SaveKhItemResult>('PUT', item(id), body),
      update: (id: string, kind: KhKind, patch: Omit<SaveKhItemRequest, 'kind'>, what: string) =>
        queue(`edit|${id}|${Object.keys(patch).sort().join(',')}`, 'PUT', item(id), what, {
          kind,
          ...patch,
        }),
      mark: (id: string, m: { pinned?: boolean; favorite?: boolean }) =>
        queue(
          `mark|${id}|${Object.keys(m).join(',')}`,
          'PUT',
          `${item(id)}/mark`,
          m.pinned !== undefined
            ? m.pinned
              ? 'Pin'
              : 'Unpin'
            : m.favorite
              ? 'Favourite'
              : 'Unfavourite',
          m,
        ),
      archive: (id: string, archived: boolean) =>
        queue(`archive|${id}`, 'PUT', `${item(id)}/archive`, archived ? 'Archive' : 'Unarchive', {
          archived,
        }),
      move: (id: string, body: MoveKhItemRequest) =>
        queue(`move|${id}`, 'POST', `${item(id)}/move`, 'Move', body),
      /** Waits for the answer (a note becomes a page, which changes where it is opened). */
      moveNow: (id: string, body: MoveKhItemRequest) =>
        req<KhItemSummary>('POST', `${item(id)}/move`, body),
      remove: (id: string) => queue(`delete|${id}`, 'DELETE', item(id), 'Move to Recently deleted'),
      restore: (id: string) => queue(`restore|${id}`, 'POST', `${item(id)}/restore`, 'Restore'),
      erase: (id: string) =>
        queue(`erase|${id}`, 'DELETE', `${item(id)}/permanent`, 'Delete for good'),
      emptyTrash: () => req<{ erased: number }>('DELETE', '/v1/knowledge/trash'),
      duplicate: (id: string) => req<KhItem>('POST', `${item(id)}/duplicate`, { newId: newKhId() }),
      get: (id: string) => req<KhItem>('GET', item(id)),
      files: (id: string) => req<KhFile[]>('GET', `${item(id)}/files`),
      versions: (id: string) => req<KhVersionSummary[]>('GET', `${item(id)}/versions`),
      version: (id: string, v: string) => req<KhVersion>('GET', `${item(id)}/versions/${v}`),
      restoreVersion: (id: string, v: string) =>
        req<KhItem>('POST', `${item(id)}/versions/${v}/restore`),
      search: (q: string, kind?: KhKind) =>
        req<KhSearchHit[]>(
          'GET',
          `/v1/knowledge/search?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ''}`,
        ),
      policy: () => req<KhPolicy>('GET', '/v1/knowledge/policy'),
      setPolicy: (p: Partial<KhPolicy>) => req<KhPolicy>('PUT', '/v1/knowledge/policy', p),
      /** Uploads a file into a page or note (needs a connection). */
      attach: attachNow,
      removeFile: (id: string, fileId: string) =>
        req<void>('DELETE', `${item(id)}/files/${fileId}`),
      shares: (id: string) => req<KhShares>('GET', `${item(id)}/shares`),
      setShares: (id: string, b: SetKhSharesRequest) =>
        req<KhShares>('PUT', `${item(id)}/shares`, b),
      leave: (id: string) => req<void>('DELETE', `${item(id)}/shares/me`),
      shareTargets: (q: string) =>
        req<KhShareTarget[]>('GET', `/v1/knowledge/share-targets?q=${encodeURIComponent(q)}`),
      comments: (id: string) => req<KhComment[]>('GET', `${item(id)}/comments`),
      comment: (id: string, b: { text: string; quote?: string | null; parentId?: string | null }) =>
        req<KhComment>('POST', `${item(id)}/comments`, b),
      editComment: (id: string, c: string, b: { text?: string; resolved?: boolean }) =>
        req<KhComment>('PUT', `${item(id)}/comments/${c}`, b),
      removeComment: (id: string, c: string) => req<void>('DELETE', `${item(id)}/comments/${c}`),
      templates: () => req<KhTemplateLibrary>('GET', '/v1/knowledge/templates'),
      saveTemplate: (b: SaveKhTemplateRequest, id: string = newKhId()) =>
        req<KhMyTemplate>('PUT', `/v1/knowledge/templates/${id}`, b),
      removeTemplate: (id: string) => req<void>('DELETE', `/v1/knowledge/templates/${id}`),
      favoriteTemplate: (id: string, favorite: boolean) =>
        req<unknown>('PUT', `/v1/knowledge/templates/${id}/favorite`, { favorite }),
      useTemplate: (id: string, b: { itemId?: string; notebookId?: string; sectionId?: string }) =>
        req<KhItem>('POST', `/v1/knowledge/templates/${id}/use`, b),
      /** A download made by the server. */
      export: async (id: string, format: KhExportFormat): Promise<Blob> => {
        const res = await fetch(`${API_URL}${item(id)}/export?format=${format}`, {
          headers: { authorization: `Bearer ${(await getAccessToken()) ?? ''}` },
        }).catch(() => {
          throw new Error("Can't reach SampConnect. Check your connection.");
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(j?.error?.message ?? 'The download could not be made.');
        }
        return res.blob();
      },
    };
  }, [engine, getAccessToken]);
}

export type KhApi = ReturnType<typeof useKhApi>;

/** Pictures Word, PDF readers and older phones can't show are turned into PNG first. */
async function printablePicture(f: File): Promise<File> {
  if (!/^image\/(webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/.test(f.type)) return f;
  try {
    const bmp = await createImageBitmap(f);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    return blob
      ? new File([blob], `${f.name.replace(/\.[^.]+$/, '')}.png`, { type: 'image/png' })
      : f;
  } catch {
    return f;
  }
}

// ── Saving ──

const TAB = typeof crypto === 'undefined' ? 'ssr' : crypto.randomUUID().slice(0, 13);
let tabHeld = false;
/** Other tabs can tell this one is open (its drafts are its own) for as long as it holds this. */
function holdTab() {
  if (tabHeld || !navigator.locks) return;
  tabHeld = true;
  void navigator.locks.request(`kh-tab|${TAB}`, () => new Promise(() => undefined));
}
async function tabOpen(tab: string): Promise<boolean> {
  if (!navigator.locks) return false;
  const { held } = await navigator.locks.query();
  return !!held?.some((l) => l.name === `kh-tab|${tab}`);
}

const savers = new WeakMap<ConnectDb, KhSaver>();

/** The one saver of this account in this tab. */
function saverFor(
  db: ConnectDb,
  engine: SyncEngine,
  getToken: () => Promise<string | null>,
): KhSaver {
  let s = savers.get(db);
  if (s) return s;
  const path = (id: string) => `/v1/knowledge/items/${id}`;
  holdTab();
  s = new KhSaver({
    tab: TAB,
    tabOpen,
    mirror: typeof localStorage === 'undefined' ? undefined : localStorage,
    mirrorPrefix: db.name,
    store: {
      put: (key, value) => db.meta.put({ key, value }),
      get: async (key) => (await db.meta.get(key))?.value,
      delete: (keys) => db.meta.bulkDelete(keys),
      keys: async (prefix) =>
        (await db.meta.where('key').startsWith(prefix).primaryKeys()) as string[],
    },
    online: () => engine.getState().online,
    load: async (id) => apiRequest<KhItem>('GET', path(id), { token: await getToken() }),
    // A long note on a slow line takes longer than other requests.
    send: async (id, body) =>
      apiRequest<SaveKhItemResult>('PUT', path(id), {
        token: await getToken(),
        body,
        timeoutMs: 120_000,
      }),
    before: async (id) => {
      const key = `${KH_KEY}create|${id}`;
      const a = await db.actions.get(key);
      if (!a) return;
      // The note itself has to exist first; a creation that gave up is tried again.
      if (a.state === 'failed') await engine.retryAction(key);
      await new Promise<void>((done, no) => {
        const end = (e?: Error) => {
          off();
          clearTimeout(t);
          if (e) no(e);
          else done();
        };
        const off = engine.onChange((e) => {
          if (e.type === 'action' && e.key === key)
            end(e.ok ? undefined : new Error(e.error?.message));
        });
        const t = setTimeout(() => end(new Error('Still creating the note.')), 15_000);
        void db.actions.get(key).then((x) => !x && end());
      });
    },
    saved: (id, item, content) => {
      const key = cacheKey(path(id));
      void db.transaction('rw', db.meta, async () => {
        const prev = (await db.meta.get(key))?.value as KhItem | undefined;
        if (prev && prev.rev > item.rev) return;
        await db.meta.put({
          key,
          value: { ...item, content: content ?? item.content ?? prev?.content ?? null },
        });
      });
    },
  });
  savers.set(db, s);
  return s;
}

export function useKhSaver(): KhSaver {
  const { db, engine } = useEngine();
  const { getAccessToken } = useAuth();
  const token = React.useRef(getAccessToken);
  token.current = getAccessToken;
  return React.useMemo(() => saverFor(db, engine, () => token.current()), [db, engine]);
}
export function useKhSaveState(id: string): KhSaveState | null {
  const saver = useKhSaver();
  return React.useSyncExternalStore(
    saver.subscribe,
    () => saver.state(id),
    () => null,
  );
}
const NONE: ReturnType<KhSaver['unsent']> = [];
/** Notes with changes the server doesn't have yet. */
export function useKhUnsent() {
  const saver = useKhSaver();
  return React.useSyncExternalStore(saver.subscribe, saver.unsent, () => NONE);
}

/**
 * Keeps saving going whatever screen is open: sends drafts a closed or crashed tab left behind,
 * and everything again when the connection returns. Mounted once per account.
 */
export function useKhDraftSync() {
  const { db, engine, state } = useEngine();
  const saver = useKhSaver();
  const online = state.online;
  React.useEffect(() => {
    let off = false;
    const adopt = async () => {
      // Saves earlier versions of the app left in the general queue.
      const old = await db.actions.where('key').startsWith(`${KH_KEY}save|`).toArray();
      for (const a of old) {
        const b = a.body as SaveKhItemRequest;
        const id = a.key.slice(`${KH_KEY}save|`.length);
        if (off) return;
        const ok = saver.take(
          {
            itemId: id,
            kind: b.kind,
            content: (b.content as KhDoc) ?? null,
            baseRev: b.baseRev ?? 0,
            changedAt: 0,
          },
          null,
        );
        if (ok) await engine.discardAction(a.key);
      }
      if (!off) await saver.adopt();
    };
    void adopt().catch(() => undefined);
    const t = setInterval(() => void saver.adopt().catch(() => undefined), 60_000);
    const closing = () => saver.closing();
    const hidden = () => {
      if (document.visibilityState !== 'hidden') return;
      saver.closing();
      void saver.flushAll(0);
    };
    window.addEventListener('pagehide', closing);
    window.addEventListener('beforeunload', closing);
    document.addEventListener('visibilitychange', hidden);
    const flush = (ms: number) => saver.flushAll(ms);
    beforeSignOut.add(flush);
    return () => {
      off = true;
      clearInterval(t);
      window.removeEventListener('pagehide', closing);
      window.removeEventListener('beforeunload', closing);
      document.removeEventListener('visibilitychange', hidden);
      beforeSignOut.delete(flush);
    };
  }, [db, engine, saver]);
  React.useEffect(() => {
    if (online) saver.resume();
  }, [online, saver]);
}

// ── Working together ──

/** Who else has a note open, their carets, and a way to share yours. */
export function useKhPresence(
  itemId: string,
  editing: boolean,
): {
  people: KhPresent[];
  onCursor(fn: (e: KhCursorEvent) => void): () => void;
  me: string | null;
} {
  const { engine, state } = useEngine();
  const saver = useKhSaver();
  const [people, setPeople] = React.useState<KhPresent[]>([]);
  const [me, setMe] = React.useState<string | null>(null);
  const online = state.online;
  React.useEffect(() => {
    if (!online) return setPeople([]);
    let off = false;
    let again: ReturnType<typeof setTimeout> | null = null;
    const say = async () => {
      if (again) clearTimeout(again);
      again = null;
      try {
        // A note made a moment ago has to reach the server first.
        await saver.ready(itemId);
        if (off) return;
        const r = await engine.openNote(itemId, editing);
        if (off || !r) return;
        setMe(r.key);
        setPeople(r.people);
      } catch {
        if (!off) again ??= setTimeout(() => void say(), 5000);
      }
    };
    void say();
    const t = setInterval(() => void say(), KH_PRESENCE_REFRESH_MS);
    const un = engine.onChange((e) => {
      if (e.type === 'knowledgePresence' && e.itemId === itemId) setPeople(e.people);
      if (e.type === 'reconnected') void say();
      // Who may open it may have changed: the server then waits for everyone to ask again.
      if (e.type === 'knowledge' && e.what !== 'content' && (!e.scope || e.scope === 'items')) {
        if (again) clearTimeout(again);
        again = setTimeout(() => void say(), 200);
      }
    });
    return () => {
      off = true;
      if (again) clearTimeout(again);
      clearInterval(t);
      un();
    };
  }, [engine, saver, itemId, editing, online]);
  React.useEffect(() => () => engine.closeNote(itemId), [engine, itemId]);
  const onCursor = React.useCallback(
    (fn: (e: KhCursorEvent) => void) =>
      engine.onChange((e) => {
        if (e.type === 'knowledgeCursor' && e.itemId === itemId) fn(e);
      }),
    [engine, itemId],
  );
  // Until the server said which one is this window, nobody else is known to be here.
  return { people: me ? people : NOBODY, onCursor, me };
}
const NOBODY: KhPresent[] = [];

export const KH_KIND_LABEL: Record<KhKind, string> = {
  notebook: 'Notebook',
  section: 'Section',
  page: 'Page',
  note: 'Note',
};

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  const s = Math.round((now - d) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export type { KhDoc, KhItemSummary };
