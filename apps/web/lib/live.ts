'use client';
import * as React from 'react';
import {
  LIVE_KEPT,
  LIVE_REACT_BURST,
  LiveCommentOutbox,
  liveKept,
  liveKeptKey,
  liveLinkPath,
  liveReactionOf,
  mergeLiveComments,
  type LiveComment,
  type LiveCommentMedia,
  type LiveCommentPage,
  type LiveListName,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveView,
  type LiveYouEvent,
  type WaitingComment,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest, apiUpload } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { useNetwork, useNetworkOptional, useNetworkOutbox, type NetworkAction } from './network';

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

/** The server wasn't reached, or was too busy: worth trying again, unlike its no. */
export const liveOutOfReach = (e: unknown): boolean => !(e instanceof ApiFailure) || e.transient;

/**
 * A change that can wait for a connection: kept on this device and sent in order when there is
 * one. Resolves with the server's answer, or null while it waits. Refusals are thrown.
 */
export function useLiveLater() {
  const net = useNetwork();
  return React.useCallback(
    async <T>(method: NetworkAction['method'], path: string, label: string, body?: unknown) => {
      const got = await net.act<T>({ method, path: LIVE_PATH + path, body, label, scopes: [] });
      window.dispatchEvent(new Event(CHANGED));
      return got;
    },
    [net],
  );
}

/** VibeLive changes made here that the server doesn't have; lists are read again once it does. */
export function useLiveQueued(): NetworkAction[] {
  const all = useNetworkOutbox();
  return React.useMemo(() => all.filter((a) => a.path.startsWith(LIVE_PATH)), [all]);
}
/** The same for the section itself, which also keeps them moving. */
export function useLiveWaiting(): NetworkAction[] {
  const net = useNetwork();
  const waiting = useLiveQueued();
  const had = React.useRef(0);
  React.useEffect(() => {
    if (waiting.length < had.current) window.dispatchEvent(new Event(CHANGED));
    had.current = waiting.length;
  }, [waiting.length]);
  // A request that failed on a connection that never broke isn't sent again by a reconnect.
  const next = net.online ? waiting.find((a) => a.state === 'queued')?.id : undefined;
  React.useEffect(() => {
    if (!next) return;
    const t = setInterval(() => void net.retry(next), 10_000);
    return () => clearInterval(t);
  }, [net, next]);
  return waiting;
}

export const liveError = (e: unknown): string =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

/**
 * Something the server has, fetched again when `live:feed` says so, on reconnect and every `every`
 * ms. `list`: a list of one broadcast, read again when it changes, at most every two seconds, so
 * a rush of votes doesn't become a rush of requests. Plans, rooms and your own numbers are kept
 * on this device, so they open without a connection too.
 */
export function useLiveData<T>(
  path: string | null,
  every = 0,
  list?: { liveId: string; of: LiveListName },
) {
  const later = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => clearTimeout(later.current ?? undefined), []);
  const read = React.useRef(0);
  const api = useLiveApi();
  const cache = useNetworkOptional()?.db.cache;
  const [got, setGot] = React.useState<{ path: string; data: T } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const now = React.useRef(path);
  now.current = path;
  const reload = React.useCallback(async () => {
    if (path === null) return;
    read.current = Date.now();
    const kept = LIVE_KEPT.test(path) ? cache : undefined;
    try {
      const data = await api.req<T>('GET', path);
      const at = Date.now();
      void kept
        ?.bulkPut(liveKept(path, data).map(([p, value]) => ({ key: liveKeptKey(p), value, at })))
        .catch(() => undefined);
      if (now.current !== path) return;
      setGot({ path, data });
      setError(null);
    } catch (e) {
      if (!liveOutOfReach(e)) void kept?.delete(liveKeptKey(path)).catch(() => undefined);
      if (now.current === path) setError(liveError(e));
    }
  }, [api, cache, path]);
  React.useEffect(() => {
    if (!path || !cache || !LIVE_KEPT.test(path)) return;
    void cache.get(liveKeptKey(path)).then(
      (row) => {
        if (row && now.current === path)
          setGot((have) => (have?.path === path ? have : { path, data: row.value as T }));
      },
      () => undefined,
    );
  }, [cache, path]);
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

/** A picture in a comment. */
export function useCommentPicture(liveId: string, pictureId: string) {
  const { getAccessToken } = useAuth();
  const [got, setGot] = React.useState<{ url: string | null; failed: boolean }>({
    url: null,
    failed: false,
  });
  React.useEffect(() => {
    let on = true;
    let made: string | null = null;
    void (async () => {
      const r = await fetch(`${API_URL}${LIVE_PATH}/${liveId}/pictures/${pictureId}`, {
        headers: { authorization: `Bearer ${await getAccessToken()}` },
      }).catch(() => null);
      const blob = r?.ok ? await r.blob().catch(() => null) : null;
      if (!on) return;
      if (blob) made = URL.createObjectURL(blob);
      setGot({ url: made, failed: !blob });
    })();
    return () => {
      on = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [liveId, pictureId, getAccessToken]);
  return got;
}

export interface LiveRoom {
  live: LiveView | null;
  comments: LiveComment[];
  /** Older ones are waiting on the server. */
  more: boolean;
  loadMore(): Promise<void>;
  /** The broadcast can't be opened: not found, private, removed. */
  error: string | null;
  /** Not opened yet because there is no connection; it opens by itself. */
  away: boolean;
  /** The host put you out. */
  removed: boolean;
  setLive(v: LiveView): void;
  say(text: string, replyTo: LiveComment | null, media?: LiveCommentMedia | null): Promise<void>;
  /** Your emoji under a comment; the same one again takes it back. */
  reactTo(c: LiveComment, kind: LiveReaction): Promise<void>;
  /** Written here, not on the server yet. */
  waiting: readonly WaitingComment[];
  unwait(clientCommentId: string): void;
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
  const [away, setAway] = React.useState(false);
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
      setAway(false);
      const page = await api.req<LiveCommentPage>('GET', `/${liveId}/comments`);
      add(page.comments);
      setOlder((o) => o ?? page.next);
    } catch (e) {
      // Out of reach is not "can't be opened": what is on screen stays, and it is tried again.
      if (liveOutOfReach(e)) setAway(true);
      else setError(liveError(e));
    }
  }, [api, engine, liveId, add]);
  React.useEffect(() => {
    if (!away) return;
    const t = setInterval(() => void enter(), 4_000);
    return () => clearInterval(t);
  }, [away, enter]);

  const [unsent, setUnsent] = React.useState<readonly WaitingComment[]>([]);
  const outbox = React.useRef<LiveCommentOutbox | null>(null);
  React.useEffect(() => {
    const box = new LiveCommentOutbox({
      send: (c) =>
        api.req<LiveComment>('POST', `/${liveId}/comments`, {
          clientCommentId: c.clientCommentId,
          text: c.text,
          media: c.media,
          replyTo: c.replyTo?.commentId ?? null,
        }),
      sent: (c) => add([c]),
      changed: setUnsent,
      refusal: (e, asked) =>
        liveOutOfReach(e) && !(asked && e instanceof ApiFailure && e.status === 429)
          ? null
          : liveError(e),
    });
    outbox.current = box;
    setUnsent([]);
    return () => box.close();
  }, [api, liveId, add]);

  React.useEffect(() => {
    setLive(null);
    setComments([]);
    setOlder(null);
    setRemoved(false);
    void enter();
    return () => engine.leaveLive(liveId);
  }, [enter, engine, liveId]);

  useEngineChange(['live'], (e) => {
    if (e.type === 'reconnected') {
      void outbox.current?.flush();
      return void enter();
    }
    if (e.type !== 'live' || e.liveId !== liveId) return;
    if (e.what === 'status') setLive((v) => (v ? { ...v, ...e.status } : v));
    else if (e.what === 'viewers') setLive((v) => (v ? { ...v, viewers: e.viewers } : v));
    else if (e.what === 'comments') add(e.comments);
    else if (e.what === 'reacts')
      setComments((have) =>
        have.map((c) => {
          const now = e.reacts.find((x) => x.commentId === c.commentId);
          return now ? { ...c, reacts: now.counts } : c;
        }),
      );
    else if (e.what === 'removed')
      setComments((have) => have.filter((c) => !e.commentIds.includes(c.commentId)));
    else if (e.what === 'reactions') {
      const counts = { ...e.counts };
      for (const [k, n] of Object.entries(mine.current)) {
        const own = Math.min(n, counts[k] ?? 0);
        counts[k] = (counts[k] ?? 0) - own;
        mine.current[k] = n - own;
      }
      for (const fn of reactors.current) fn(counts);
    } else if (e.what === 'you') {
      if (e.you.what === 'let_in') void enter();
      else if (e.you.what === 'declined') return;
      else if (e.you.what === 'removed') setRemoved(true);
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
    (picked: LiveReaction) => {
      const kind = liveReactionOf(picked);
      const w = waiting.current;
      if (Object.values(w).reduce((a, b) => a + b, 0) >= LIVE_REACT_BURST) return;
      w[kind] = (w[kind] ?? 0) + 1;
      mine.current[kind] = (mine.current[kind] ?? 0) + 1;
      for (const fn of reactors.current) fn({ [kind]: 1 });
      timer.current ??= setTimeout(() => {
        timer.current = null;
        for (const [k, n] of Object.entries(waiting.current)) engine.reactLive(liveId, k, n);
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
    away,
    removed,
    setLive,
    say: (text, replyTo, media) => outbox.current!.say(text, replyTo, media ?? null),
    reactTo: async (c, picked) => {
      const kind = c.myReact === liveReactionOf(picked) ? null : liveReactionOf(picked);
      const set = (from: string | null, to: string | null) =>
        setComments((have) =>
          have.map((x) => {
            if (x.commentId !== c.commentId) return x;
            const reacts = { ...x.reacts };
            if (from && reacts[from]) reacts[from] -= 1;
            if (from && !reacts[from]) delete reacts[from];
            if (to) reacts[to] = (reacts[to] ?? 0) + 1;
            return { ...x, reacts, myReact: to };
          }),
        );
      const had = c.myReact ?? null;
      set(had, kind);
      try {
        await api.req('PUT', `/${liveId}/comments/${c.commentId}/react`, { kind });
      } catch (e) {
        set(kind, had);
        throw e;
      }
    },
    waiting: unsent,
    unwait: (id) => outbox.current?.drop(id),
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
