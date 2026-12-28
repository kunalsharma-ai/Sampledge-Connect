import { uuidv7 } from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteLocalFile } from '../lib/localFiles';
import type { UploadFile } from '../sync/transport';

/** Where a section's screens read from (Your Voice, Teams & Channels). Keep it stable (useMemo). */
export interface RemoteSource {
  /** The copy kept on this phone. */
  cached<T>(path: string): Promise<T | undefined>;
  /** The server's copy, or this phone's when offline. */
  load<T>(path: string): Promise<T | undefined>;
  /** The server, for a next page. */
  get<T>(path: string): Promise<T>;
  /** Calls back when what is on screen may be out of date; answers how to stop. */
  follow(reload: () => void): () => void;
}

/** The copy seen last shows at once (offline too), then the server's, and live changes follow. */
export function useRemote<T>(source: RemoteSource, path: string | null) {
  const [got, setGot] = useState<{ path: string; data: T } | null>(null);
  const [missing, setMissing] = useState(false);
  const now = useRef(path);
  now.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    const v = await source.load<T>(path);
    if (now.current !== path) return;
    if (v !== undefined) setGot({ path, data: v });
    setMissing(v === undefined);
  }, [source, path]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setMissing(false);
    void source.cached<T>(path).then((v) => {
      if (live && v !== undefined) setGot((cur) => (cur?.path === path ? cur : { path, data: v }));
      void reload();
    });
    const off = source.follow(() => void reload());
    return () => {
      live = false;
      off();
    };
  }, [source, path, reload]);
  const set = useCallback(
    (next: (cur: T) => T) =>
      setGot((cur) => (cur && cur.path === path ? { path, data: next(cur.data) } : cur)),
    [path],
  );
  return { data: got && got.path === path ? got.data : null, missing, reload, set };
}

/** A list with "Show more". A live change reloads the first page and keeps what is after it. */
export function useRemoteList<T, P extends { items: T[]; next: string | null }>(
  source: RemoteSource,
  path: string | null,
  idOf: (item: T) => string,
) {
  const first = useRemote<P>(source, path);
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
      const r = await source.get<P>(
        `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
      );
      setMore({ path, items: [...(extra?.items ?? []), ...r.items], next: r.next });
    } catch {
      // The button stays; tapping it tries again.
    } finally {
      setLoadingMore(false);
    }
  };
  /** Swaps one item in place (null takes it out), wherever in the list it is. */
  const put = (id: string, item: T | null) => {
    const swap = (l: T[]) => l.flatMap((x) => (idOf(x) !== id ? [x] : item === null ? [] : [item]));
    first.set((p) => ({ ...p, items: swap(p.items) }));
    setMore((m) => m && { ...m, items: swap(m.items) });
  };
  return { ...first, items, next, loadMore, loadingMore, put };
}

export interface UploadItem {
  key: string;
  name: string;
  type: string;
  size: number;
  uri: string;
  id: string | null;
  error: string | null;
}

/** Files being added to something you write: uploaded right away, sent by id. */
export function useUploads(
  upload: (file: UploadFile) => Promise<string>,
  /** Tells the server a file isn't wanted after all; without it unused files go by themselves. */
  forget: (id: string) => void = () => undefined,
  start: UploadItem[] = [],
) {
  const [items, setItems] = useState<UploadItem[]>(start);
  const gone = useRef(new Set<string>());
  /** `uri` is a copy in the app's own folder (keepPickedFile). */
  const add = async (f: { uri: string; name: string; type: string; size: number }) => {
    const key = uuidv7();
    setItems((l) => [...l, { ...f, key, id: null, error: null }]);
    const patch = (p: Partial<UploadItem>) =>
      setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
    try {
      const id = await upload({
        uri: f.uri,
        fileName: f.name,
        mimeType: f.type,
        sizeBytes: f.size,
      });
      if (gone.current.has(key)) forget(id);
      else patch({ id });
    } catch (e) {
      patch({ error: (e as Error).message });
    }
  };
  const remove = (item: UploadItem) => {
    gone.current.add(item.key);
    setItems((l) => l.filter((i) => i.key !== item.key));
    if (item.id) forget(item.id);
    if (item.uri.startsWith('file:')) deleteLocalFile(item.uri);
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
export type Uploads = ReturnType<typeof useUploads>;
