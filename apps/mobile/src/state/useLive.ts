import {
  LIVE_REACT_BURST,
  mergeLiveComments,
  uuidv7,
  type LiveComment,
  type LiveCommentPage,
  type LiveReaction,
  type LiveReactionCounts,
  type LiveView,
} from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { netErrorText } from '../components/NetworkBits';
import { useWorkspace } from './AppProvider';

/** VibeLive on the phone (docs/vibelive.md): the same routes and live updates as the web. */

/** Something the server has; read again when who is live changes and every `every` ms. */
export function useLiveData<T>(path: string, every = 0) {
  const { engine } = useWorkspace();
  const [got, setGot] = useState<{ path: string; data: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useRef(path);
  now.current = path;
  const reload = useCallback(async () => {
    try {
      const data = await engine.live<T>('GET', path);
      if (now.current !== path) return;
      setGot({ path, data });
      setError(null);
    } catch (e) {
      if (now.current === path) setError(netErrorText(e));
    }
  }, [engine, path]);
  useEffect(() => {
    void reload();
    const off = engine.events.on('live', (e) => {
      if (!e || e.what === 'feed') void reload();
    });
    const t = every
      ? setInterval(() => AppState.currentState === 'active' && void reload(), every)
      : null;
    return () => {
      off();
      if (t) clearInterval(t);
    };
  }, [engine, reload, every]);
  return { data: got?.path === path ? got.data : null, error, reload };
}

export function useLivePicture(live: {
  liveId: string;
  thumbAt?: string | null;
  hasCover: boolean;
}) {
  const { engine } = useWorkspace();
  const [source, setSource] = useState<{ uri: string; headers: Record<string, string> } | null>(
    null,
  );
  const { liveId, thumbAt, hasCover } = live;
  useEffect(() => {
    let on = true;
    const path = thumbAt
      ? `/${liveId}/thumb?v=${encodeURIComponent(thumbAt)}`
      : hasCover
        ? `/${liveId}/cover`
        : null;
    if (!path) setSource(null);
    else
      void engine.livePicture(path).then(
        (s) => on && setSource(s),
        () => undefined,
      );
    return () => {
      on = false;
    };
  }, [engine, liveId, thumbAt, hasCover]);
  return source;
}

/** Seconds since then, ticking. */
export function useSince(iso: string | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(t);
  }, [iso]);
  return iso ? Math.max(0, (now - Date.parse(iso)) / 1000) : 0;
}

export interface LiveRoom {
  live: LiveView | null;
  comments: LiveComment[];
  more: boolean;
  loadMore(): Promise<void>;
  error: string | null;
  removed: boolean;
  setLive(v: LiveView): void;
  say(text: string, replyTo: LiveComment | null): Promise<void>;
  unsay(commentId: string): Promise<void>;
  hide(userId: string): void;
  react(kind: LiveReaction): void;
  onReactions(fn: (c: LiveReactionCounts) => void): () => void;
}

/** One broadcast while its screen is open: status, viewers, comments and reactions. */
export function useLiveRoom(liveId: string | null): LiveRoom {
  const { engine } = useWorkspace();
  const [live, setLive] = useState<LiveView | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [older, setOlder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const hidden = useRef(new Set<string>());
  const reactors = useRef(new Set<(c: LiveReactionCounts) => void>());
  /** Own taps float at once; the server's total comes a moment later without them. */
  const mine = useRef<LiveReactionCounts>({});
  const waiting = useRef<LiveReactionCounts>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const add = useCallback(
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

  useEffect(() => {
    setLive(null);
    setComments([]);
    setOlder(null);
    setRemoved(false);
    setError(null);
    if (!liveId) return;
    let on = true;
    const enter = async () => {
      try {
        const v =
          (await engine.enterLive(liveId).catch(() => null)) ??
          (await engine.live<LiveView>('GET', `/${liveId}`));
        if (!on) return;
        hidden.current = new Set([...hidden.current, ...v.hiddenUserIds]);
        setLive(v);
        setError(null);
        const page = await engine.live<LiveCommentPage>('GET', `/${liveId}/comments`);
        if (!on) return;
        add(page.comments);
        setOlder((o) => o ?? page.next);
      } catch (e) {
        if (on) setError(netErrorText(e));
      }
    };
    void enter();
    const off = engine.events.on('live', (e) => {
      if (!e) return void enter();
      if (e.liveId !== liveId) return;
      switch (e.what) {
        case 'status':
          return setLive((v) => (v ? { ...v, ...e.status } : v));
        case 'viewers':
          return setLive((v) => (v ? { ...v, viewers: e.viewers } : v));
        case 'comments':
          return add(e.comments);
        case 'removed':
          return setComments((have) => have.filter((c) => !e.commentIds.includes(c.commentId)));
        case 'you':
          if (e.you.what === 'removed') return setRemoved(true);
          return setLive((v) => (v ? { ...v, mutedUntil: e.you.mutedUntil } : v));
        case 'reactions': {
          const counts = { ...e.counts };
          for (const [k, n] of Object.entries(mine.current) as [LiveReaction, number][]) {
            const own = Math.min(n, counts[k] ?? 0);
            counts[k] = (counts[k] ?? 0) - own;
            mine.current[k] = n - own;
          }
          for (const fn of reactors.current) fn(counts);
        }
      }
    });
    return () => {
      on = false;
      off();
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      engine.leaveLive(liveId);
    };
  }, [engine, liveId, add]);

  return {
    live,
    comments,
    more: !!older,
    loadMore: async () => {
      if (!older || !liveId) return;
      const page = await engine.live<LiveCommentPage>('GET', `/${liveId}/comments?before=${older}`);
      add(page.comments, comments.length + page.comments.length);
      setOlder(page.next);
    },
    error,
    removed,
    setLive,
    say: async (text, replyTo) => {
      const c = await engine.live<LiveComment>('POST', `/${liveId}/comments`, {
        clientCommentId: uuidv7(),
        text,
        replyTo: replyTo?.commentId ?? null,
      });
      add([c]);
    },
    unsay: async (commentId) => {
      await engine.live('DELETE', `/${liveId}/comments/${commentId}`);
      setComments((have) => have.filter((c) => c.commentId !== commentId));
    },
    hide: (userId) => {
      hidden.current.add(userId);
      setComments((have) => have.filter((c) => c.author.userId !== userId));
    },
    react: useCallback(
      (kind) => {
        if (!liveId) return;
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
    ),
    onReactions: useCallback((fn) => {
      reactors.current.add(fn);
      return () => void reactors.current.delete(fn);
    }, []),
  };
}
