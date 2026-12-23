import { useCallback, useEffect, useRef, useState } from 'react';
import { newKhId, type KhItemSummary, type KhKind } from '@sampledge/contracts';
import { useApp, useWorkspace } from './AppProvider';

/**
 * A Knowledge Hub path on the phone (docs/knowledge-hub.md): the copy cached on this phone shows
 * at once (and offline), then the server's copy replaces it. Changes made here, on your other
 * devices or after a reconnect re-read it.
 */
export function useKh<T>(path: string | null, itemId?: string) {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [data, setData] = useState<T | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const v = await engine.khLoad<T>(path);
      if (pathRef.current === path) setData(v);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [engine, path]);

  useEffect(() => {
    if (!path) return setData(undefined);
    let gone = false;
    void engine.khCached<T>(path).then((v) => {
      if (!gone && v !== undefined) setData(v);
    });
    void reload();
    return () => {
      gone = true;
    };
  }, [engine, path, reload, engineState?.networkUp]);

  // `refreshKnowledge` re-reads the cached paths first, so the cache is fresh when this fires.
  useEffect(
    () =>
      engine.events.on('knowledge', (e) => {
        if (!path) return;
        if (itemId && e.itemIds && !e.itemIds.includes(itemId)) return;
        void engine.khCached<T>(path).then((v) => {
          if (v !== undefined && pathRef.current === path) setData(v);
        });
      }),
    [engine, path, itemId],
  );

  return { data, loading, error, reload, setData };
}

/** Text written here that the server refused (docs/knowledge-hub.md → "Nothing gets lost"). */
export function useKhRefused(itemId?: string) {
  const { engine } = useWorkspace();
  const [list, setList] = useState<Awaited<ReturnType<typeof engine.khRefused>>>([]);
  useEffect(() => {
    const read = () => void engine.khRefused().then(setList);
    read();
    return engine.events.on('knowledge', read);
  }, [engine]);
  return itemId ? list.filter((x) => x.input.itemId === itemId) : list;
}

/** Text being written, kept on this phone until it is added (a call or a restart can't lose it). */
export function useKhDraft(key: string) {
  const { engine } = useWorkspace();
  const [text, setText] = useState('');
  const typed = useRef(false);
  const path = `draft|${key}`;
  useEffect(() => {
    typed.current = false;
    void engine.khCached<string>(path).then((v) => {
      if (v && !typed.current) setText(v);
    });
  }, [engine, path]);
  const set = useCallback(
    (v: string) => {
      typed.current = true;
      setText(v);
      void engine.khSetCached(path, v);
    },
    [engine, path],
  );
  return [text, set] as const;
}

/** Changes made on this phone and not on the server yet (they send in order, offline too). */
export function useKhPending() {
  const { engine } = useWorkspace();
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [created, setCreated] = useState<KhItemSummary[]>([]);
  useEffect(() => {
    const read = () =>
      void engine.khPending().then((list) => {
        setIds(new Set(list.flatMap((a) => (a.itemId ? [a.itemId] : []))));
        setCreated(
          list.flatMap((a) => {
            const b = a.body as (Partial<KhItemSummary> & { create?: true }) | undefined;
            if (a.method !== 'PUT' || !b?.create || !a.itemId) return [];
            return [
              { ...pendingSummary(a.itemId, b.kind ?? 'note', b.title ?? 'Untitled'), ...pick(b) },
            ];
          }),
        );
      });
    read();
    return engine.events.on('knowledge', read);
  }, [engine]);
  return { ids, created };
}

const pick = (b: Partial<KhItemSummary>) => ({
  notebookId: b.notebookId ?? null,
  sectionId: b.sectionId ?? null,
  parentId: b.parentId ?? null,
  icon: b.icon ?? null,
  color: b.color ?? null,
  order: b.order ?? Date.now(),
});

function pendingSummary(itemId: string, kind: KhKind, title: string): KhItemSummary {
  const now = new Date().toISOString();
  return {
    itemId,
    kind,
    title,
    icon: null,
    color: null,
    notebookId: null,
    sectionId: null,
    parentId: null,
    order: 0,
    tags: [],
    excerpt: '',
    words: 0,
    chars: 0,
    locked: false,
    private: true,
    pinned: false,
    favorite: false,
    archivedAt: null,
    deletedAt: null,
    rev: 0,
    createdAt: now,
    updatedAt: now,
    viewedAt: null,
    fileCount: 0,
    ownerId: '',
    ownerName: 'You',
    role: 'owner',
    shared: false,
    createdByName: '',
    updatedByName: '',
    updatedById: '',
  };
}

/** The changes the phone makes; each one is queued and sends when it can. */
export function useKhActions() {
  const { engine } = useWorkspace();
  return {
    create: async (
      kind: KhKind,
      fields: Record<string, unknown> & { title: string },
    ): Promise<string> => {
      const id = newKhId();
      await engine.khAct({
        method: 'PUT',
        path: `/v1/knowledge/items/${id}`,
        // `create` is for this phone's own list only; the server ignores unknown fields.
        body: { kind, ...fields, create: true },
        label: `New ${kind === 'note' ? 'note' : kind}: ${fields.title}`,
        itemId: id,
      });
      return id;
    },
    save: (id: string, kind: KhKind, fields: Record<string, unknown>, label = 'Saving') =>
      engine.khAct({
        method: 'PUT',
        path: `/v1/knowledge/items/${id}`,
        body: { kind, ...fields },
        label,
        itemId: id,
      }),
    mark: (id: string, m: { pinned?: boolean; favorite?: boolean }) =>
      engine.khAct({
        method: 'PUT',
        path: `/v1/knowledge/items/${id}/mark`,
        body: m,
        label: m.pinned !== undefined ? 'Pin' : 'Favourite',
        itemId: id,
      }),
    archive: (id: string, archived: boolean) =>
      engine.khAct({
        method: 'PUT',
        path: `/v1/knowledge/items/${id}/archive`,
        body: { archived },
        label: archived ? 'Archive' : 'Unarchive',
        itemId: id,
      }),
    remove: (id: string) =>
      engine.khAct({
        method: 'DELETE',
        path: `/v1/knowledge/items/${id}`,
        label: 'Move to Recently deleted',
        itemId: id,
      }),
    restore: (id: string) =>
      engine.khAct({
        method: 'POST',
        path: `/v1/knowledge/items/${id}/restore`,
        label: 'Restore',
        itemId: id,
      }),
    erase: (id: string) =>
      engine.khAct({
        method: 'DELETE',
        path: `/v1/knowledge/items/${id}/permanent`,
        label: 'Delete for good',
        itemId: id,
      }),
  };
}

export const KH_KIND_LABEL: Record<KhKind, string> = {
  notebook: 'Notebook',
  section: 'Section',
  page: 'Page',
  note: 'Note',
};
