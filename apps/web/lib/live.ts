'use client';
import * as React from 'react';
import {
  LIVE_REACT_BURST,
  liveLinkPath,
  mergeLiveComments,
  uuidv7,
  type LiveComment,
  type LiveCommentPage,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveView,
  type LiveYouEvent,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest, apiUpload } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/** VibeLive on the web (docs/vibelive.md): requests, and what a screen follows while it is open. */

export const LIVE_PATH = '/v1/network/live';

export interface LiveApi {
  req<T>(method: string, path?: string, body?: unknown): Promise<T>;
  upload<T>(path: string, blob: Blob): Promise<T>;
}

/** Plans, rooms and recordings stand in several lists; a change you make shows in all of them. */
const LISTED = /^\/(events|rooms|replays|explore|creators)\b/;
const CHANGED = 'sc-live-changed';

export function useLiveApi(): LiveApi {
  const { getAccessToken } = useAuth();
  return React.useMemo(
    () => ({
      req: async <T>(method: string, path = '', body?: unknown) => {
        const got = await apiRequest<T>(method, LIVE_PATH + path, {
          token: await getAccessToken(),
          body,
        });
        if (method !== 'GET' && LISTED.test(path)) window.dispatchEvent(new Event(CHANGED));
        return got;
      },
      upload: async (path, blob) =>
        apiUpload('PUT', LIVE_PATH + path, blob, await getAccessToken()),
    }),
    [getAccessToken],
  );
}

export const liveError = (e: unknown): string =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

/**
 * Something the server has, fetched again when `live:feed` says so, on reconnect and every `every`
 * ms. `list`: a list of one broadcast, read again when it changes, at most every two seconds, so
 * a rush of votes doesn't become a rush of requests.
 */
export function useLiveData<T>(
  path: string | null,
  every = 0,
  list?: { liveId: string; of: 'questions' | 'guests' },
) {
  const later = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => clearTimeout(later.current ?? undefined), []);
  const read = React.useRef(0);
  const api = useLiveApi();
  const [got, setGot] = React.useState<{ path: string; data: T } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const now = React.useRef(path);
  now.current = path;
  const reload = React.useCallback(async () => {
    if (path === null) return;
    read.current = Date.now();
    try {
      const data = await api.req<T>('GET', path);
      if (now.current !== path) return;
      setGot({ path, data });
      setError(null);
    } catch (e) {
      if (now.current === path) setError(liveError(e));
    }
  }, [api, path]);
  React.useEffect(() => {
    setError(null);
    void reload();
    if (!every) return;
    const t = setInterval(() => {
      if (!document.hidden) void reload();
    }, every);
    return () => clearInterval(t);
  }, [reload, every]);
  React.useEffect(() => {
    if (!path || !LISTED.test(path)) return;
    const again = () => void reload();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [path, reload]);
  useEngineChange(['live'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'live' && e.what === 'feed')) void reload();
    else if (e.type === 'live' && e.what === 'lists' && list)
      if (e.liveId === list.liveId && e.list === list.of && !later.current)
        later.current = setTimeout(
          () => {
            later.current = null;
            void reload();
          },
          Math.max(0, read.current + 2_000 - Date.now()),
        );
  });
  return { data: got?.path === path ? got.data : null, error, reload };
}

/**
 * The picture of a broadcast, or of a plan or replay (`path`, e.g. `/events/<id>`). The address
 * needs the person's sign-in, so it is fetched, not linked.
 */
export function useLivePicture(live: {
  liveId?: string;
  path?: string;
  thumbAt?: string | null;
  hasCover: boolean;
}): string | null {
  const { getAccessToken } = useAuth();
  const [url, setUrl] = React.useState<string | null>(null);
  const { thumbAt, hasCover } = live;
  const path = live.path ?? `/${live.liveId}`;
  React.useEffect(() => {
    let on = true;
    let made: string | null = null;
    void (async () => {
      const wanted = [
        ...(thumbAt ? [`thumb?v=${encodeURIComponent(thumbAt)}`] : []),
        ...(hasCover ? ['cover'] : []),
      ];
      if (wanted.length) {
        const headers = { authorization: `Bearer ${await getAccessToken()}` };
        for (const what of wanted) {
          const r = await fetch(`${API_URL}${LIVE_PATH}${path}/${what}`, { headers }).catch(
            () => null,
          );
          if (!r?.ok) continue;
          const blob = await r.blob();
          if (!on) return;
          made = URL.createObjectURL(blob);
          setUrl(made);
          return;
        }
      }
      if (on) setUrl(null);
    })();
    return () => {
      on = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [path, thumbAt, hasCover, getAccessToken]);
  return url;
}

export interface LiveRoom {
  live: LiveView | null;
  comments: LiveComment[];
  /** Older ones are waiting on the server. */
  more: boolean;
  loadMore(): Promise<void>;
  /** The broadcast can't be opened: not found, private, removed. */
  error: string | null;
  /** The host put you out. */
  removed: boolean;
  setLive(v: LiveView): void;
  say(text: string, replyTo: LiveComment | null): Promise<void>;
  unsay(commentId: string): Promise<void>;
  /** Hide somebody here at once after blocking them. */
  hide(userId: string): void;
  react(kind: LiveReaction): void;
  /** Reactions to show floating, others' and your own. */
  onReactions(fn: (counts: LiveReactionCounts) => void): () => void;
}

/** Comments, numbers and status of one broadcast, live. The host and viewers use the same. */
export function useLiveRoom(liveId: string): LiveRoom {
  const api = useLiveApi();
  const { engine } = useEngine();
  const [live, setLive] = React.useState<LiveView | null>(null);
  const [comments, setComments] = React.useState<LiveComment[]>([]);
  const [older, setOlder] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [removed, setRemoved] = React.useState(false);
  const hidden = React.useRef(new Set<string>());
  const reactors = React.useRef(new Set<(c: LiveReactionCounts) => void>());
  const add = React.useCallback(
    (list: LiveComment[], max?: number) =>
      setComments((have) =>
        mergeLiveComments(
          have,
          list.filter((c) => !hidden.current.has(c.author.userId)),
          max,
        ),
      ),
    [],
  );

  const enter = React.useCallback(async () => {
    try {
      const v =
        (await engine.enterLive(liveId).catch(() => null)) ??
        (await api.req<LiveView>('GET', `/${liveId}`));
      hidden.current = new Set([...hidden.current, ...v.hiddenUserIds]);
      setLive(v);
      setError(null);
      const page = await api.req<LiveCommentPage>('GET', `/${liveId}/comments`);
      add(page.comments);
      setOlder((o) => o ?? page.next);
    } catch (e) {
      setError(liveError(e));
    }
  }, [api, engine, liveId, add]);

  React.useEffect(() => {
    setLive(null);
    setComments([]);
    setOlder(null);
    setRemoved(false);
    void enter();
    return () => engine.leaveLive(liveId);
  }, [enter, engine, liveId]);

  useEngineChange(['live'], (e) => {
    if (e.type === 'reconnected') return void enter();
    if (e.type !== 'live' || e.liveId !== liveId) return;
    if (e.what === 'status') setLive((v) => (v ? { ...v, ...e.status } : v));
    else if (e.what === 'viewers') setLive((v) => (v ? { ...v, viewers: e.viewers } : v));
    else if (e.what === 'comments') add(e.comments);
    else if (e.what === 'removed')
      setComments((have) => have.filter((c) => !e.commentIds.includes(c.commentId)));
    else if (e.what === 'reactions') {
      const counts = { ...e.counts };
      for (const [k, n] of Object.entries(mine.current) as [LiveReaction, number][]) {
        const own = Math.min(n, counts[k] ?? 0);
        counts[k] = (counts[k] ?? 0) - own;
        mine.current[k] = n - own;
      }
      for (const fn of reactors.current) fn(counts);
    } else if (e.what === 'you') {
      if (e.you.what === 'removed') setRemoved(true);
      else {
        const you: LiveYouEvent = e.you;
        setLive((v) =>
          v ? { ...v, mutedUntil: you.mutedUntil, ...(you.me ? { me: you.me } : {}) } : v,
        );
      }
    }
  });

  // Own taps float at once; the server's total comes a moment later without them.
  const mine = React.useRef<LiveReactionCounts>({});
  const waiting = React.useRef<LiveReactionCounts>({});
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => clearTimeout(timer.current ?? undefined), []);
  const react = React.useCallback(
    (kind: LiveReaction) => {
      const w = waiting.current;
      if (Object.values(w).reduce((a, b) => a + (b ?? 0), 0) >= LIVE_REACT_BURST) return;
      w[kind] = (w[kind] ?? 0) + 1;
      mine.current[kind] = (mine.current[kind] ?? 0) + 1;
      for (const fn of reactors.current) fn({ [kind]: 1 });
      timer.current ??= setTimeout(() => {
        timer.current = null;
        for (const [k, n] of Object.entries(waiting.current) as [LiveReaction, number][])
          engine.reactLive(liveId, k, n);
        waiting.current = {};
      }, 1_000);
    },
    [engine, liveId],
  );

  return {
    live,
    comments,
    more: !!older,
    loadMore: async () => {
      if (!older) return;
      const page = await api.req<LiveCommentPage>('GET', `/${liveId}/comments?before=${older}`);
      add(page.comments, comments.length + page.comments.length);
      setOlder(page.next);
    },
    error,
    removed,
    setLive,
    say: async (text, replyTo) => {
      const c = await api.req<LiveComment>('POST', `/${liveId}/comments`, {
        clientCommentId: uuidv7(),
        text,
        replyTo: replyTo?.commentId ?? null,
      });
      add([c]);
    },
    unsay: async (commentId) => {
      await api.req('DELETE', `/${liveId}/comments/${commentId}`);
      setComments((have) => have.filter((c) => c.commentId !== commentId));
    },
    hide: (userId) => {
      hidden.current.add(userId);
      setComments((have) => have.filter((c) => c.author.userId !== userId));
    },
    react,
    onReactions: React.useCallback((fn) => {
      reactors.current.add(fn);
      return () => reactors.current.delete(fn);
    }, []),
  };
}

/** Seconds since `iso`, ticking. */
export function useSince(iso: string | null): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, (now - Date.parse(iso)) / 1000) : 0;
}

export const liveLink = (id: string) => window.location.origin + liveLinkPath(id);
