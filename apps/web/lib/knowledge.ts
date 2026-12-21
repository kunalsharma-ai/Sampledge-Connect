'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  newKhId,
  type KhDoc,
  type KhFile,
  type KhItem,
  type KhItemSummary,
  type KhKind,
  type KhPolicy,
  type KhSearchHit,
  type KhVersion,
  type KhVersionSummary,
  type MoveKhItemRequest,
  type SaveKhItemRequest,
  type SaveKhItemResult,
  type UploadTicket,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';
import { putBytes } from './uploads';

/**
 * Knowledge Hub on the web (docs/knowledge-hub.md).
 *
 * Reads are cached in this identity's IndexedDB (`db.meta`), so notebooks and pages open at once
 * and offline. Every change goes through the engine's durable action queue: saved on this device
 * first, sent in order when connected, coalesced per item (typing for a minute offline sends one
 * save). Ids are made here, so creating works offline too. Other devices hear `knowledge:changed`
 * and refetch.
 */

export const KH_KEY = 'kh|';
const cacheKey = (path: string) => `knowledge:${path}`;

/** Live data for one Knowledge Hub GET path. */
export function useKh<T>(
  path: string | null,
  opts: { itemId?: string } = {},
): { data: T | undefined; loading: boolean; error: string | null; reload(): Promise<void> } {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const row = useLiveQuery(() => (path ? db.meta.get(cacheKey(path)) : undefined), [db, path]);
  const [loading, setLoading] = React.useState(!!path);
  const [error, setError] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    if (!path) return;
    try {
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      await db.meta.put({ key: cacheKey(path), value: v });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [db, path, getAccessToken]);
  React.useEffect(() => {
    if (path && online) void reload();
    else if (!online) setLoading(false);
  }, [path, online, reload]);
  const itemId = opts.itemId;
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (
          e.type === 'reconnected' ||
          (e.type === 'tenant' && e.area === 'knowledge') ||
          (e.type === 'action' &&
            e.key.startsWith(KH_KEY) &&
            !e.key.startsWith(`${KH_KEY}save|`)) ||
          (e.type === 'knowledge' && (!itemId || !e.itemIds || e.itemIds.includes(itemId)))
        )
          void reload();
      }),
    [engine, reload, itemId],
  );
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
      /** Content and fields. Coalesced per item: only the latest queued save is sent. */
      save: (id: string, body: SaveKhItemRequest, label = 'Save page') =>
        queue(`save|${id}`, 'PUT', item(id), label, body),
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
      attach: async (
        id: string,
        file: File,
        onProgress: (f: number) => void = () => undefined,
        signal: AbortSignal = new AbortController().signal,
      ): Promise<KhFile> => {
        const t = await req<UploadTicket>('POST', `${item(id)}/files/upload`, {
          fileName: file.name,
          mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
          sizeBytes: file.size,
        });
        await putBytes(t.uploadUrl, file, (await getAccessToken()) ?? '', onProgress, signal);
        await req('POST', `/v1/uploads/${t.uploadId}/complete`);
        return req<KhFile>('POST', `${item(id)}/files`, { fileId: t.uploadId });
      },
      removeFile: (id: string, fileId: string) =>
        req<void>('DELETE', `${item(id)}/files/${fileId}`),
    };
  }, [engine, getAccessToken]);
}

export type KhApi = ReturnType<typeof useKhApi>;

/** Whether this device still has unsent changes for an item (shown as "Saved on this device"). */
export function useKhPending(itemId: string | null): boolean {
  const { db } = useEngine();
  return (
    useLiveQuery(
      async () =>
        itemId
          ? (await db.actions
              .filter((a) => a.key.startsWith(KH_KEY) && a.key.includes(itemId))
              .count()) > 0
          : false,
      [db, itemId],
    ) ?? false
  );
}

/** Answers to this device's queued saves (new revision, conflicts, refusals). */
export function useKhSaveResults(
  itemId: string | null,
  fn: (r: {
    ok: boolean;
    result?: SaveKhItemResult;
    error?: { code: string; message: string };
  }) => void,
) {
  const { engine } = useEngine();
  const ref = React.useRef(fn);
  ref.current = fn;
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (
          itemId &&
          e.type === 'action' &&
          (e.key === `${KH_KEY}save|${itemId}` || e.key === `${KH_KEY}create|${itemId}`)
        )
          ref.current({
            ok: e.ok,
            result: e.result as SaveKhItemResult | undefined,
            error: e.error,
          });
      }),
    [engine, itemId],
  );
}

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
