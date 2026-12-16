'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { Film, Grid3X3, Heart, MessageCircle, Pin } from 'lucide-react';
import {
  POST_TABS,
  POST_TAB_IDS,
  compactCount,
  tabFormats,
  type Post,
  type PostTab,
  type ProfilePostsPage,
} from '@sampledge/contracts';
import { StateView, cn } from '@sampledge/ui';
import { useNet } from '@/lib/network';
import { POSTS } from '@/lib/posts';
import { PostThumb } from './media';

/** How many of a person's posts each tab holds (from the per-format counts). */
export function tabCount(page: ProfilePostsPage, tab: PostTab): number {
  const f = tabFormats(tab);
  return f ? f.reduce((n, x) => n + (page.counts[x] ?? 0), 0) : page.counts.all;
}

/**
 * A person's posts as an Instagram-style grid with tabs (Posts, Photos, Videos, Reels,
 * Articles, Events), pinned first. Tabs with nothing in them are hidden.
 */
export function ProfilePostsGrid({
  userId,
  onOpen,
  header,
}: {
  userId: string;
  onOpen: (p: Post) => void;
  header?: (page: ProfilePostsPage) => React.ReactNode;
}) {
  const [tab, setTab] = React.useState<PostTab>('posts');
  const { data, loading } = useNet<ProfilePostsPage>(
    `${POSTS}/by/${userId}${tab === 'posts' ? '' : `?tab=${tab}`}`,
    ['posts', 'follows', 'connections', 'blocks'],
  );
  // Counts come with every page; keep the last ones so tabs don't flicker while loading.
  const [counts, setCounts] = React.useState<ProfilePostsPage | null>(null);
  React.useEffect(() => {
    if (data) setCounts(data);
  }, [data]);
  const page = data ?? counts;
  if (!page) return <StateView state={loading ? 'loading' : 'empty'} title="Loading posts" />;
  const tabs = POST_TAB_IDS.filter((t) => t === 'posts' || tabCount(page, t) > 0);
  const reels = tab === 'reels';
  return (
    <div className="flex flex-col gap-3">
      {header?.(page)}
      {!page.canSee ? (
        <StateView
          state="permission-denied"
          title="This account is private"
          description="Follow them and wait for them to accept to see their posts."
        />
      ) : (
        <>
          <div
            className="flex gap-1 overflow-x-auto border-b border-border scroll-fade-x"
            role="tablist"
          >
            {tabs.map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'relative flex shrink-0 items-center gap-1.5 px-3 pb-2 pt-1 text-label transition-colors',
                  tab === t ? 'text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {t === 'posts' ? (
                  <Grid3X3 className="size-3.5" />
                ) : t === 'reels' ? (
                  <Film className="size-3.5" />
                ) : null}
                {POST_TABS[t].label}
                <span className="text-meta text-text-subtle">
                  {compactCount(tabCount(page, t))}
                </span>
                {tab === t ? (
                  <motion.span
                    layoutId={`ptab-${userId}`}
                    className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-accent"
                  />
                ) : null}
              </button>
            ))}
          </div>
          {data && data.items.length ? (
            <div className={cn('grid gap-1', reels ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-3')}>
              {data.items.map((post, i) => (
                <motion.button
                  key={post.postId}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1, transition: { delay: Math.min(i, 9) * 0.025 } }}
                  onClick={() => onOpen(post)}
                  className="group relative overflow-hidden rounded-sm"
                >
                  <PostThumb
                    post={post}
                    className={cn(reels ? 'aspect-[9/16]' : 'aspect-square')}
                  />
                  <span className="absolute inset-0 flex items-center justify-center gap-3 bg-black/50 text-label text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {post.counts.reactions !== null ? (
                      <span className="flex items-center gap-1">
                        <Heart className="size-4 fill-white" />{' '}
                        {compactCount(post.counts.reactions)}
                      </span>
                    ) : null}
                    <span className="flex items-center gap-1">
                      <MessageCircle className="size-4 fill-white" />{' '}
                      {compactCount(post.counts.comments)}
                    </span>
                  </span>
                  {post.pinned ? (
                    <Pin className="absolute left-1.5 top-1.5 size-3.5 fill-white text-white drop-shadow" />
                  ) : null}
                </motion.button>
              ))}
            </div>
          ) : data ? (
            <StateView
              state="empty"
              title={
                tab === 'posts' ? 'No posts yet' : `No ${POST_TABS[tab].label.toLowerCase()} yet`
              }
            />
          ) : (
            <StateView state="loading" title="Loading posts" />
          )}
        </>
      )}
    </div>
  );
}
