import {
  DEFAULT_CONTENT_POLICY,
  type FeedItem,
  type FeedPage,
  type NetworkPerson,
  type Post,
  type PostingRules,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { POSTS, postActions, withPendingItems, withPendingPost } from '../lib/posts';
import { useWorkspace } from './AppProvider';
import { useNet, useNetPending } from './useNetwork';

/**
 * A paged list of posts (feed, discover, a hashtag, My content): the first page is cached and
 * live; "more" pages load on demand. Your waiting reactions, saves and deletes are laid over.
 */
export function usePostFeed<P extends { nextBefore: string | null } = FeedPage>(
  path: string | null,
  itemsOf: (p: P) => FeedItem[] = (p) => (p as unknown as FeedPage).items,
) {
  const { engine } = useWorkspace();
  const first = useNet<P>(path);
  const pending = useNetPending();
  const [more, setMore] = useState<{ items: FeedItem[]; next: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setMore(null), [path]);
  const next = more ? more.next : (first.data?.nextBefore ?? null);
  const items = useMemo(() => {
    const seen = new Set<string>();
    const all = [...(first.data ? itemsOf(first.data) : []), ...(more?.items ?? [])].filter(
      (i) => !seen.has(i.key) && !!seen.add(i.key),
    );
    return withPendingItems(all, pending);
    // itemsOf is a stable accessor per call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.data, more, pending]);
  const loadMore = useCallback(async () => {
    if (!path || !next || busy) return;
    setBusy(true);
    try {
      const page = await engine.netLoad<P>(
        `${path}${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(next)}`,
      );
      if (page)
        setMore((m) => ({ items: [...(m?.items ?? []), ...itemsOf(page)], next: page.nextBefore }));
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, path, next, busy]);
  return {
    page: first.data,
    items,
    loading: first.loading,
    hasMore: !!next,
    loadingMore: busy,
    loadMore,
    reload: first.reload,
    pending,
  };
}

/** One post, live, with your waiting changes. Null once deleted (or not visible). */
export function usePost(postId: string | null) {
  const { data, loading, reload } = useNet<Post>(postId ? `${POSTS}/${postId}` : null);
  const pending = useNetPending();
  const post = useMemo(() => (data ? withPendingPost(data, pending) : null), [data, pending]);
  return { post, loading, reload };
}

/** Post actions bound to this workspace (queued, offline-safe). */
export function usePostActions() {
  const { engine } = useWorkspace();
  return useMemo(() => postActions((a) => engine.netAct(a)), [engine]);
}

/** Your posting identity (the SampConnect Network profile, also from a work account). */
export function usePostingMe(): NetworkPerson | undefined {
  return useNet<NetworkPerson>(`${POSTS}/me`).data;
}

/**
 * The Content Studio rules that apply to you (admin controls, docs/posts.md): formats,
 * limits, file types, lengths, scheduling and stories. Defaults until loaded.
 */
export function usePostingRules(): PostingRules {
  const { data } = useNet<PostingRules>(`${POSTS}/policy`);
  return data ?? { policy: DEFAULT_CONTENT_POLICY, canPost: true, reason: null };
}
