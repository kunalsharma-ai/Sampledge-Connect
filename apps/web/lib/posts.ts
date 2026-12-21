'use client';
import * as React from 'react';
import {
  DEFAULT_CONTENT_POLICY,
  type PostingRules,
  uuidv7,
  type FeedItem,
  type FeedPage,
  type Post,
  type PostReaction,
  type PostUpload,
  type UploadTicket,
  type Attachment,
  type AvatarStickerMessage,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { newActionId, useNet, useNetwork } from './network';
import { imageSize, putBytes } from './uploads';

/**
 * Posts on the web. Lists are cached through the Network cache (shown offline, refreshed on
 * `network:changed {scope:'posts'}` for every device, and after a reconnect). Actions go
 * through the durable outbox with idempotency keys, so a replay never doubles anything.
 */

export const POSTS = '/v1/network/posts';

/**
 * The Content Studio rules that apply to you (admin controls, docs/posts.md): formats,
 * limits, file types, lengths, scheduling, stories. Defaults until loaded; live on change.
 */
export function usePostingRules(): PostingRules {
  const { data } = useNet<PostingRules>(`${POSTS}/policy`, ['posts']);
  return data ?? { policy: DEFAULT_CONTENT_POLICY, canPost: true, reason: null };
}

/** A paged list: the first page is cached; "Load more" pages are fetched on demand. */
export function usePostPages<P extends { nextBefore: string | null }>(
  path: string | null,
  itemsOf: (p: P) => FeedItem[],
) {
  const { getAccessToken } = useAuth();
  const first = useNet<P>(path, ['posts', 'blocks']);
  const [more, setMore] = React.useState<{ items: FeedItem[]; next: string | null } | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setMore(null), [path]);
  const items = React.useMemo(() => {
    const seen = new Set<string>();
    const out: FeedItem[] = [];
    for (const i of [...(first.data ? itemsOf(first.data) : []), ...(more?.items ?? [])])
      if (!seen.has(i.key)) {
        seen.add(i.key);
        out.push(i);
      }
    return out;
    // itemsOf is a stable accessor per call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.data, more]);
  const next = more ? more.next : (first.data?.nextBefore ?? null);
  const loadMore = React.useCallback(async () => {
    if (!path || !next || busy) return;
    setBusy(true);
    try {
      const sep = path.includes('?') ? '&' : '?';
      const page = await apiRequest<P>('GET', `${path}${sep}before=${encodeURIComponent(next)}`, {
        token: await getAccessToken(),
      });
      setMore((m) => ({ items: [...(m?.items ?? []), ...itemsOf(page)], next: page.nextBefore }));
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, next, busy, getAccessToken]);
  return {
    page: first.data,
    items,
    loading: first.loading,
    hasMore: !!next,
    loadingMore: busy,
    loadMore,
    reload: first.reload,
  };
}

export const feedItemsOf = (p: FeedPage) => p.items;

/** Every action on a post, through the outbox. Each returns the server result or null if queued. */
export function usePostActions() {
  const net = useNetwork();
  return React.useMemo(() => {
    const go = <T = unknown>(
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
    ) => net.act<T>({ method, path: `${POSTS}${path}`, body, label, scopes: ['posts'] });
    return {
      create: (body: Record<string, unknown>) =>
        go<Post>('POST', '', 'Post', { clientPostId: uuidv7(), ...body }),
      edit: (id: string, body: Record<string, unknown>, label = 'Edit post') =>
        go<Post>('PATCH', `/${id}`, label, body),
      remove: (id: string) => go('DELETE', `/${id}`, 'Delete post'),
      duplicate: (id: string) => go<Post>('POST', `/${id}/duplicate`, 'Duplicate post'),
      bulk: (postIds: string[], action: string) =>
        go<{ done: number }>('POST', '/bulk', 'Update posts', { postIds, action }),
      react: (id: string, reaction: PostReaction) =>
        go('PUT', `/${id}/reaction`, 'React to a post', { reaction }),
      unreact: (id: string) => go('DELETE', `/${id}/reaction`, 'Remove reaction'),
      repost: (id: string) => go('PUT', `/${id}/repost`, 'Repost'),
      unrepost: (id: string) => go('DELETE', `/${id}/repost`, 'Undo repost'),
      save: (id: string, on: boolean) =>
        go(on ? 'PUT' : 'DELETE', `/${id}/save`, on ? 'Save post' : 'Unsave post'),
      vote: (id: string, options: number[]) =>
        go('PUT', `/${id}/vote`, 'Vote in a poll', { options }),
      unvote: (id: string) => go('DELETE', `/${id}/vote`, 'Take back vote'),
      shared: (id: string, to: string) => go('POST', `/${id}/share`, 'Share post', { to }),
      pinComment: (id: string, commentId: string | null) =>
        go('PUT', `/${id}/pinned-comment`, 'Pin comment', { commentId }),
      comment: (
        id: string,
        text: string,
        parentId: string | null = null,
        avatarSticker?: AvatarStickerMessage,
      ) =>
        go('POST', `/${id}/comments`, parentId ? 'Reply' : 'Comment', {
          clientCommentId: newActionId(),
          text,
          parentId,
          ...(avatarSticker ? { avatarSticker } : {}),
        }),
      editComment: (commentId: string, text: string) =>
        go('PATCH', `/comments/${commentId}`, 'Edit comment', { text }),
      deleteComment: (commentId: string) =>
        go('DELETE', `/comments/${commentId}`, 'Delete comment'),
      likeComment: (commentId: string, on: boolean) =>
        go(on ? 'PUT' : 'DELETE', `/comments/${commentId}/like`, 'Like comment'),
    };
  }, [net]);
}

export type PostActions = ReturnType<typeof usePostActions>;

/** Video and audio length in ms, read in the browser (so reels over 90 s are caught early). */
export function mediaDuration(file: File): Promise<number | undefined> {
  if (!/^(video|audio)\//.test(file.type)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    const done = (v?: number) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () =>
      done(Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : undefined);
    el.onerror = () => done(undefined);
    el.src = url;
  });
}

/** Ticket, bytes, complete: through the posts routes so a work session can post too. */
export async function uploadPostFile(
  file: File,
  getToken: () => Promise<string | null>,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Attachment> {
  const token = await getToken();
  if (!token) throw new ApiFailure(401, { code: 'UNAUTHENTICATED', message: 'Sign in again' });
  const durationMs = await mediaDuration(file);
  const body: PostUpload = {
    fileName: file.name || 'file',
    mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
    sizeBytes: file.size,
    ...(await imageSize(file)),
    ...(durationMs ? { durationMs } : {}),
  };
  const ticket = await apiRequest<UploadTicket>('POST', `${POSTS}/uploads`, { token, body });
  await putBytes(ticket.uploadUrl, file, token, onProgress, signal);
  return apiRequest<Attachment>('POST', `${POSTS}/uploads/${ticket.uploadId}/complete`, {
    token: (await getToken()) ?? token,
  });
}

/** "2h", "3d", "Mar 4" — social-style relative time. */
export function shortAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** A web link to a post (opens the post in SampConnect). */
export const postLink = (postId: string) =>
  typeof window === 'undefined'
    ? `/app?post=${postId}`
    : `${window.location.origin}/app?post=${postId}`;
