import {
  uuidv7,
  type AvatarStickerMessage,
  type FeedItem,
  type Post,
  type PostFormat,
  type PostReaction,
} from '@sampledge/contracts';
import type { PostMediaLocal } from '../db/work';
import type { PendingNet } from './network';

/**
 * Posts on the phone (docs/posts.md). Lists are cached like every SampConnect Network list
 * (offline too) and refresh on `network:changed {scope:'posts'}`, in the work space as well.
 * Every action is queued (`net.act`) so it works offline and is sent once, in order; files are
 * kept on the device until then.
 */

export const POSTS = '/v1/network/posts';

const idIn = (path: string, re: RegExp) => re.exec(path)?.[1] ?? null;

/** A post as it will look once your waiting changes land (reaction, save, repost, delete). */
export function withPendingPost(post: Post, pending: readonly PendingNet[]): Post | null {
  let p = post;
  for (const a of pending) {
    if (!a.path.startsWith(`${POSTS}/${post.postId}`)) continue;
    const rest = a.path.slice(`${POSTS}/${post.postId}`.length);
    if (rest === '' && a.method === 'DELETE') return null;
    if (rest === '/reaction') {
      const was = p.myReaction;
      const now = a.method === 'PUT' ? (a.body as { reaction: PostReaction }).reaction : null;
      const delta = (now ? 1 : 0) - (was ? 1 : 0);
      p = {
        ...p,
        myReaction: now,
        counts: {
          ...p.counts,
          reactions: p.counts.reactions === null ? null : Math.max(0, p.counts.reactions + delta),
        },
      };
    }
    if (rest === '/save') p = { ...p, savedByMe: a.method === 'PUT' };
    if (rest === '/repost') p = { ...p, repostedByMe: a.method === 'PUT' };
    if (rest === '' && a.method === 'PATCH') {
      const b = a.body as Partial<Pick<Post, 'text' | 'title' | 'pinned'>>;
      p = {
        ...p,
        ...('text' in b ? { text: b.text! } : {}),
        ...('pinned' in b ? { pinned: !!b.pinned } : {}),
      };
    }
  }
  return p;
}

export function withPendingItems(items: readonly FeedItem[], pending: readonly PendingNet[]) {
  const out: FeedItem[] = [];
  for (const it of items) {
    const p = withPendingPost(it.post, pending);
    if (p) out.push({ ...it, post: p });
  }
  return out;
}

/** Posts made on this device that haven't been sent yet (shown at the top as "Posting…"). */
export function pendingPosts(pending: readonly PendingNet[]): PendingNet[] {
  return pending.filter((a) => a.method === 'POST' && a.path === POSTS);
}

/** Is a comment on this post waiting to be sent? */
export const pendingComments = (postId: string, pending: readonly PendingNet[]) =>
  pending.filter((a) => a.method === 'POST' && a.path === `${POSTS}/${postId}/comments`);

export const commentIdOf = (path: string) => idIn(path, /\/comments\/([^/]+)/);

type Act = (input: {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  label: string;
  scopes: ['posts'];
  postMedia?: PostMediaLocal[];
  postCover?: PostMediaLocal;
}) => Promise<void>;

/** Every post action, queued through the engine (works offline). */
export function postActions(act: Act) {
  const go = (
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    label: string,
    body?: unknown,
  ) =>
    act({ method, path: `${POSTS}${path}`, label, scopes: ['posts'], ...(body ? { body } : {}) });
  return {
    create: (
      body: Record<string, unknown>,
      files: { media?: PostMediaLocal[]; cover?: PostMediaLocal } = {},
    ) =>
      act({
        method: 'POST',
        path: POSTS,
        body: { clientPostId: uuidv7(), ...body },
        label:
          body.publish && (body.publish as { mode: string }).mode === 'schedule'
            ? 'Schedule post'
            : 'New post',
        scopes: ['posts'],
        ...(files.media?.length ? { postMedia: files.media } : {}),
        ...(files.cover ? { postCover: files.cover } : {}),
      }),
    edit: (
      id: string,
      body: Record<string, unknown>,
      label = 'Edit post',
      files: { media?: PostMediaLocal[] } = {},
    ) =>
      act({
        method: 'PATCH',
        path: `${POSTS}/${id}`,
        body,
        label,
        scopes: ['posts'],
        ...(files.media?.length ? { postMedia: files.media } : {}),
      }),
    remove: (id: string) => go('DELETE', `/${id}`, 'Delete post'),
    duplicate: (id: string) => go('POST', `/${id}/duplicate`, 'Duplicate post'),
    bulk: (postIds: string[], action: string) =>
      go('POST', '/bulk', 'Update posts', { postIds, action }),
    react: (id: string, reaction: PostReaction | null) =>
      reaction
        ? go('PUT', `/${id}/reaction`, 'React to a post', { reaction })
        : go('DELETE', `/${id}/reaction`, 'Remove reaction'),
    repost: (id: string, on: boolean) =>
      go(on ? 'PUT' : 'DELETE', `/${id}/repost`, on ? 'Repost' : 'Undo repost'),
    save: (id: string, on: boolean) =>
      go(on ? 'PUT' : 'DELETE', `/${id}/save`, on ? 'Save post' : 'Unsave post'),
    vote: (id: string, options: number[]) => go('PUT', `/${id}/vote`, 'Vote', { options }),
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
        clientCommentId: uuidv7(),
        text,
        parentId,
        ...(avatarSticker ? { avatarSticker } : {}),
      }),
    deleteComment: (commentId: string) => go('DELETE', `/comments/${commentId}`, 'Delete comment'),
    likeComment: (commentId: string, on: boolean) =>
      go(on ? 'PUT' : 'DELETE', `/comments/${commentId}/like`, 'Like comment'),
  };
}

/** "now", "5m", "2h", "3d", "Mar 4". */
export function shortAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Entries for the app's Create menu (the mobile redesign's CREATE_ACTIONS reads these).
 * `quick` ones also show as Home's chips.
 */
export const POST_CREATE_ACTIONS: {
  key: string;
  label: string;
  icon: string;
  format: PostFormat;
  href: string;
  quick: boolean;
}[] = (
  [
    ['photo', 'Photo', 'image-outline', true],
    ['video', 'Video', 'videocam-outline', true],
    ['reel', 'Reel', 'film-outline', false],
    ['carousel', 'Carousel', 'albums-outline', false],
    ['text', 'Write', 'create-outline', true],
    ['article', 'Article', 'newspaper-outline', false],
    ['poll', 'Poll', 'stats-chart-outline', true],
    ['event', 'Event', 'calendar-outline', false],
    ['celebration', 'Achievement', 'trophy-outline', true],
    ['document', 'Document', 'document-text-outline', false],
    ['audio', 'Audio', 'mic-outline', false],
    ['link', 'Link', 'link-outline', false],
  ] as const
).map(([format, label, icon, quick]) => ({
  key: `post.${format}`,
  label,
  icon,
  format,
  href: `/posts/new?format=${format}`,
  quick,
}));
