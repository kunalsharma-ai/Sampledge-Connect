'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type {
  Attachment,
  CreateVaultFolderRequest,
  FileKind,
  UpdateVaultFileRequest,
  UpdateVaultFolderRequest,
  VaultBackup,
  VaultBackupLinks,
  VaultDeleteResult,
  VaultFile,
  VaultFileDetails,
  VaultFilePage,
  VaultFolder,
  VaultSort,
  VaultView,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { startUpload, type UploadHandle, type UploadPhase } from './uploads';

/**
 * Vault on the web (docs/vault.md). Reads are kept in this account's IndexedDB, so the last
 * lists open offline; every change is made on the server, and `vault:changed` (or a message with
 * files arriving) refetches what is on screen here and on the person's other devices.
 */
const cacheKey = (path: string) => `vault:${path}`;

/** Changes whenever a message with files lands on, or leaves, this device. */
function useChatFilesSignal(): string {
  const { db } = useEngine();
  return (
    useLiveQuery(async () => {
      const rows = await db.messages.filter((m) => (m.attachments?.length ?? 0) > 0).toArray();
      let live = 0;
      let last = '';
      for (const m of rows) {
        live += m.attachments!.filter((a) => !a.deletedAt).length;
        if (m.createdAt > last) last = m.createdAt;
      }
      return `${live}|${last}`;
    }, [db]) ?? ''
  );
}

export function useVault<T>(path: string | null, opts: { delay?: number } = {}) {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const signal = useChatFilesSignal();
  const [got, setGot] = React.useState<{ path: string; data: T } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const seq = React.useRef(0);
  const delay = opts.delay ?? 0;

  const reload = React.useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    try {
      const data = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      if (my !== seq.current) return;
      setGot({ path, data });
      setError(null);
      void db.meta.put({ key: cacheKey(path), value: data });
    } catch (e) {
      if (my === seq.current)
        setError(e instanceof Error ? e.message : 'Could not load your Vault');
    }
  }, [db, path, getAccessToken]);

  React.useEffect(() => {
    if (!path) return;
    let live = true;
    // What this device saw last shows at once, and is all there is offline.
    void db.meta.get(cacheKey(path)).then((row) => {
      if (live && row) setGot((g) => (g?.path === path ? g : { path, data: row.value as T }));
    });
    return () => {
      live = false;
    };
  }, [db, path]);
  React.useEffect(() => {
    if (!path || !online) return;
    const t = setTimeout(() => void reload(), delay);
    return () => clearTimeout(t);
  }, [path, online, reload, signal, delay]);
  useEngineChange(['vault', 'storage', 'reconnected'], () => void reload());

  const data = got && got.path === path ? got.data : undefined;
  return { data, error: data ? null : error, online, reload };
}

export interface VaultFilters {
  view: VaultView;
  folder: string | null;
  q: string;
  kind: FileKind | null;
  from: string | null;
  in: string | null;
  tag: string | null;
  since: string;
  until: string;
  sort: VaultSort;
}

export function vaultQuery(f: VaultFilters, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams({ view: f.view, sort: f.sort, ...extra });
  if (f.folder) p.set('folder', f.folder);
  if (f.q.trim()) p.set('q', f.q.trim());
  for (const k of ['kind', 'from', 'in', 'tag'] as const) if (f[k]) p.set(k, f[k]);
  if (f.since) p.set('since', f.since);
  if (f.until) p.set('until', f.until);
  if (f.since || f.until) p.set('tzOffset', String(new Date().getTimezoneOffset()));
  return p.toString();
}

const PAGE = 48;
/** The file list. "Load more" makes the window larger, so a live refetch never loses pages. */
export function useVaultFiles(filters: VaultFilters) {
  const query = vaultQuery(filters);
  const [pages, setPages] = React.useState({ query, n: 1 });
  const n = pages.query === query ? pages.n : 1;
  const { getAccessToken } = useAuth();
  const first = useVault<VaultFilePage>(`/v1/vault/files?${query}&limit=${PAGE}`, {
    delay: filters.q ? 200 : 0,
  });
  const [more, setMore] = React.useState<{ query: string; items: VaultFile[] }>({
    query,
    items: [],
  });
  const stamp = first.data;
  React.useEffect(() => {
    if (n < 2 || !stamp) return;
    let live = true;
    void (async () => {
      const token = await getAccessToken();
      const items: VaultFile[] = [];
      for (let i = 1; i < n; i++) {
        const r = await apiRequest<VaultFilePage>(
          'GET',
          `/v1/vault/files?${query}&limit=${PAGE}&offset=${i * PAGE}`,
          { token },
        );
        items.push(...r.items);
        if (r.next === null) break;
      }
      if (live) setMore({ query, items });
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [n, query, stamp, getAccessToken]);

  const items = React.useMemo(() => {
    if (!stamp) return undefined;
    if (n < 2 || more.query !== query) return stamp.items;
    const seen = new Set(stamp.items.map((f) => f.attachmentId));
    return [...stamp.items, ...more.items.filter((f) => !seen.has(f.attachmentId))];
  }, [stamp, more, n, query]);
  return {
    items,
    total: stamp?.total ?? 0,
    error: first.error,
    online: first.online,
    hasMore: !!stamp && n * PAGE < stamp.total,
    loadingMore: n > 1 && !!items && items.length < Math.min(n * PAGE, stamp?.total ?? 0),
    loadMore: () => setPages({ query, n: n + 1 }),
    reload: first.reload,
  };
}

export function useVaultApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/vault${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      details: (id: string) => req<VaultFileDetails>('GET', `/files/${enc(id)}`),
      update: (id: string, body: UpdateVaultFileRequest) =>
        req<VaultFile>('PATCH', `/files/${enc(id)}`, body),
      opened: (id: string) => req('POST', `/files/${enc(id)}/opened`),
      share: (id: string, conversationId: string) =>
        req<Attachment>('POST', `/files/${enc(id)}/share`, { conversationId }),
      move: (attachmentIds: string[], folderId: string | null) =>
        req('POST', '/files/move', { attachmentIds, folderId }),
      copy: (attachmentIds: string[], folderId: string | null) =>
        req('POST', '/files/copy', { attachmentIds, folderId }),
      favourite: (attachmentIds: string[], favourite: boolean) =>
        req('POST', '/files/favourite', { attachmentIds, favourite }),
      trash: (attachmentIds: string[]) => req('POST', '/files/trash', { attachmentIds }),
      restore: (attachmentIds: string[]) => req('POST', '/files/restore', { attachmentIds }),
      /** For good, from Trash. Without ids: everything in Trash. */
      remove: (attachmentIds: string[] | undefined, dryRun: boolean) =>
        req<VaultDeleteResult>('POST', '/files/delete', {
          ...(attachmentIds ? { attachmentIds } : {}),
          dryRun,
        }),
      createFolder: (body: CreateVaultFolderRequest) => req<VaultFolder>('POST', '/folders', body),
      updateFolder: (id: string, body: UpdateVaultFolderRequest) =>
        req<VaultFolder>('PATCH', `/folders/${enc(id)}`, body),
      copyFolder: (id: string, parentId: string | null) =>
        req<VaultFolder>('POST', `/folders/${enc(id)}/copy`, { parentId }),
      trashFolder: (id: string) => req('DELETE', `/folders/${enc(id)}`),
      restoreFolder: (id: string) => req('POST', `/folders/${enc(id)}/restore`),
      backup: () => req<VaultBackupLinks>('POST', '/backup'),
      setBackup: (everyDays: number) => req<VaultBackup>('PUT', '/backup', { everyDays }),
    };
  }, [getAccessToken]);
}
export type VaultApi = ReturnType<typeof useVaultApi>;

export interface VaultUploadItem {
  id: string;
  file: File;
  folderId: string | null;
  sent: number;
  phase: UploadPhase | 'waiting' | 'failed';
  error: string | null;
}

/** Uploads into the Vault: three at a time, resumable, with cancel and retry. */
export function useVaultUploads(onDone: (n: number) => void) {
  const { getAccessToken } = useAuth();
  const [items, setItems] = React.useState<VaultUploadItem[]>([]);
  const ref = React.useRef<VaultUploadItem[]>([]);
  const handles = React.useRef(new Map<string, UploadHandle>());
  const tickets = React.useRef(new Map<string, string>());
  const finished = React.useRef(0);
  const done = React.useRef(onDone);
  done.current = onDone;
  const set = (next: VaultUploadItem[]) => {
    ref.current = next;
    setItems(next);
  };
  const patch = (id: string, p: Partial<VaultUploadItem>) =>
    set(ref.current.map((u) => (u.id === id ? { ...u, ...p } : u)));

  const pump = React.useCallback(() => {
    for (const u of ref.current) {
      if (handles.current.size >= 3) return;
      if (u.phase !== 'waiting' || handles.current.has(u.id)) continue;
      const handle = startUpload(u.file, '', getAccessToken, {
        vault: { folderId: u.folderId },
        resumeUploadId: tickets.current.get(u.id) ?? null,
        onTicket: (t) => tickets.current.set(u.id, t),
        onProgress: (sent) => patch(u.id, { sent }),
        onPhase: (phase) => patch(u.id, { phase }),
      });
      handles.current.set(u.id, handle);
      handle.promise
        .then(() => {
          finished.current++;
          set(ref.current.filter((x) => x.id !== u.id));
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError')
            return set(ref.current.filter((x) => x.id !== u.id));
          patch(u.id, {
            phase: 'failed',
            error: e instanceof ApiFailure || e instanceof Error ? e.message : 'Upload failed',
          });
        })
        .finally(() => {
          handles.current.delete(u.id);
          pump();
          if (!handles.current.size && finished.current) {
            const n = finished.current;
            finished.current = 0;
            done.current(n);
          }
        });
    }
  }, [getAccessToken]);

  const add = React.useCallback(
    (files: File[], folderId: string | null) => {
      const now = Date.now();
      set([
        ...ref.current,
        ...files.map((file, i) => ({
          id: `${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          folderId,
          sent: 0,
          phase: 'waiting' as const,
          error: null,
        })),
      ]);
      pump();
    },
    [pump],
  );
  return {
    items,
    add,
    cancel: (id: string) => {
      const h = handles.current.get(id);
      if (h) h.cancel();
      else set(ref.current.filter((u) => u.id !== id));
    },
    retry: (id: string) => {
      patch(id, { phase: 'waiting', error: null });
      pump();
    },
  };
}
