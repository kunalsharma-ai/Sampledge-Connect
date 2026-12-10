'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Clapperboard,
  Grid3X3,
  Hash,
  Newspaper,
  PenSquare,
  Plus,
  Rows3,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  POST_FORMATS,
  POST_FORMAT_LABEL,
  compactCount,
  type FeedPage,
  type NetworkLinkStatus,
  type NetworkPerson,
  type Post,
  type PostFormat,
  type ProfilePostsPage,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, StateView, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { POSTS, feedItemsOf, usePostPages } from '@/lib/posts';
import { ScreenHeader, Tabs } from '../network/ui';
import { FORMAT_ICON, PostStudio, type StudioSeed } from './composer';
import { PostThumb } from './media';
import { ProfilePostsGrid } from './profile-posts';
import { ReelsPlayer } from './reels';
import { PostCard, type PostCardHandlers } from './post-card';
import { useProfileViewer } from '../profile/profile-viewer';

/** Work space: posts belong to the linked SampConnect Network profile; offer to join first. */
export function PostsGate({
  workSpace,
  title,
  children,
}: {
  workSpace: boolean;
  title: string;
  children: React.ReactNode;
}) {
  const auth = useAuth();
  const link = useNet<NetworkLinkStatus>(workSpace ? '/v1/network/link' : null, ['profile']);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!workSpace || link.data?.linked) return <>{children}</>;
  return (
    <main className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-lg">
        <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent2 text-accent-fg shadow-md">
          <Newspaper className="size-7" aria-hidden />
        </span>
        <h1 className="font-display text-h3 text-text">{title}</h1>
        {!link.data ? (
          <p className="mt-2 text-body text-text-subtle">
            {link.loading
              ? 'Checking your account…'
              : 'Couldn’t check your account. Try again when you’re online.'}
          </p>
        ) : !link.data.allowed ? (
          <p className="mt-2 text-body text-text-subtle">
            {link.data.reason ?? 'SampConnect Network is turned off for your organization.'}
          </p>
        ) : (
          <>
            <p className="mt-2 text-body text-text-subtle">
              Posts, reels and your content live on your SampConnect Network profile, so the same
              posts show in your work and personal spaces. Join the network to start posting.
            </p>
            {error ? <p className="mt-3 text-meta text-danger">{error}</p> : null}
            <Button
              className="mt-5"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await auth.enterNetwork();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Joining…' : 'Join SampConnect Network'}
            </Button>
          </>
        )}
      </div>
    </main>
  );
}

/** Studio + person + single post dialogs shared by the feed and My Content. */
export interface OpenPostProps {
  /** Open this post on arrival (from a notification or a link). */
  openPostId?: string | null;
  onPostOpened?: () => void;
}

export function usePostsUi({ openPostId, onPostOpened }: OpenPostProps = {}) {
  const { data: me } = useNet<NetworkPerson>(`${POSTS}/me`, ['profile']);
  const [studio, setStudio] = React.useState<StudioSeed | null>(null);
  const [person, setPerson] = React.useState<string | null>(null);
  const [tag, setTag] = React.useState<string | null>(null);
  // A tap on someone's photo or name opens their full profile (posts are a tab there), like
  // Instagram, Facebook and X. Without the profile viewer it falls back to their posts.
  const viewer = useProfileViewer();
  const openProfile = viewer.available ? viewer.openProfile : setPerson;
  const handlers: PostCardHandlers = React.useMemo(
    () => ({
      onEdit: (p) => setStudio({ edit: p }),
      onQuote: (p) => setStudio({ quote: p }),
      onPerson: (id) => openProfile(id),
      onTag: (t) => {
        setPerson(null);
        setTag(t);
      },
    }),
    [openProfile],
  );
  const dialogs = (
    <>
      <PostStudio open={!!studio} seed={studio} onClose={() => setStudio(null)} me={me ?? null} />
      {person ? (
        <PersonPostsDialog userId={person} onClose={() => setPerson(null)} handlers={handlers} />
      ) : null}
      {openPostId ? (
        <PostByIdDialog postId={openPostId} onClose={() => onPostOpened?.()} handlers={handlers} />
      ) : null}
    </>
  );
  return { me, studio, setStudio, handlers, tag, setTag, dialogs };
}

/** "Start a post" bar with quick formats. */
export function StartPost({
  me,
  onStart,
}: {
  me: NetworkPerson | undefined;
  onStart: (f?: PostFormat) => void;
}) {
  const quick: PostFormat[] = ['photo', 'video', 'reel', 'carousel', 'article', 'poll', 'event'];
  return (
    <div className="rounded-xl border border-border bg-surface p-3 shadow-sm">
      <div className="flex items-center gap-3">
        <Avatar
          name={me?.displayName ?? 'You'}
          src={me?.avatarUrl ? toApiUrl(me.avatarUrl) : null}
          size="md"
        />
        <button
          onClick={() => onStart()}
          className="h-11 flex-1 rounded-full border border-border px-4 text-left text-label font-normal text-text-subtle transition-colors hover:bg-surface-raised"
        >
          Start a post, share a reel or ask a question…
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {quick.map((f) => {
          const Icon = FORMAT_ICON[f];
          return (
            <button
              key={f}
              onClick={() => onStart(f)}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-meta font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
            >
              <Icon className="size-4 text-accent" /> {POST_FORMAT_LABEL[f].one}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FeedScreen({
  workSpace = false,
  ...open
}: { workSpace?: boolean } & OpenPostProps) {
  return (
    <PostsGate workSpace={workSpace} title="Feed">
      <Feed {...open} />
    </PostsGate>
  );
}

function Feed(open: OpenPostProps) {
  const ui = usePostsUi(open);
  const [tab, setTab] = React.useState<'following' | 'discover'>('following');
  const [format, setFormat] = React.useState<PostFormat | 'all'>('all');
  const [layout, setLayout] = React.useState<'list' | 'grid' | 'reels'>('list');
  const [opened, setOpened] = React.useState<Post | null>(null);
  const q = layout === 'reels' ? '?tab=videos' : format === 'all' ? '' : `?format=${format}`;
  const path = ui.tag
    ? `${POSTS}/tags/${encodeURIComponent(ui.tag)}${q}`
    : `${POSTS}/${tab === 'following' ? 'feed' : 'discover'}${q}`;
  const list = usePostPages<FeedPage>(path, feedItemsOf);
  const { data: trending } = useNet<{ tag: string; posts: number }[]>(`${POSTS}/trending`, [
    'posts',
  ]);

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <ScreenHeader title="Feed" subtitle="Posts, reels and articles from people you follow">
        <Button onClick={() => ui.setStudio({})}>
          <PenSquare className="size-4" /> Create
        </Button>
      </ScreenHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-5xl gap-5 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex min-w-0 flex-col gap-3">
            {ui.tag ? (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-gradient-to-r from-accent-soft to-surface p-3">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Back to feed"
                  onClick={() => ui.setTag(null)}
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <Hash className="size-5 text-accent" />
                <h2 className="font-display text-h3 text-text">{ui.tag}</h2>
              </div>
            ) : (
              <>
                <StartPost me={ui.me} onStart={(f) => ui.setStudio(f ? { format: f } : {})} />
                <div className="flex flex-wrap items-center gap-2">
                  <Tabs
                    value={tab}
                    onChange={setTab}
                    items={[
                      { id: 'following', label: 'Following' },
                      { id: 'discover', label: 'Discover' },
                    ]}
                  />
                  <div
                    className="ml-auto flex rounded-md border border-border p-0.5"
                    role="group"
                    aria-label="Layout"
                  >
                    {(
                      [
                        { id: 'list', label: 'List', icon: Rows3 },
                        { id: 'grid', label: 'Grid', icon: Grid3X3 },
                        { id: 'reels', label: 'Reels', icon: Clapperboard },
                      ] as const
                    ).map((l) => (
                      <button
                        key={l.id}
                        aria-pressed={layout === l.id}
                        onClick={() => setLayout(l.id)}
                        className={cn(
                          'flex items-center gap-1 rounded-sm px-2 py-1 text-meta',
                          layout === l.id
                            ? 'bg-accent-soft text-text'
                            : 'text-text-muted hover:text-text',
                        )}
                      >
                        <l.icon className="size-3.5" /> {l.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className={cn('flex gap-1 overflow-x-auto pb-1', layout === 'reels' && 'hidden')}>
              {(['all', ...POST_FORMATS] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={cn(
                    'shrink-0 rounded-full border px-3 py-1 text-meta transition-colors',
                    format === f
                      ? 'border-accent bg-accent text-accent-fg'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {f === 'all' ? 'All' : POST_FORMAT_LABEL[f].many}
                </button>
              ))}
            </div>
            {list.loading && !list.items.length ? (
              <StateView state="loading" title="Loading posts" />
            ) : !list.items.length ? (
              <StateView
                state="empty"
                title={
                  ui.tag
                    ? `No posts with #${ui.tag} yet`
                    : tab === 'following'
                      ? 'Your feed is quiet'
                      : 'Nothing to discover yet'
                }
                description={
                  tab === 'following' && !ui.tag
                    ? 'Follow people and connect to see their posts here, or share the first one.'
                    : undefined
                }
                action={
                  <Button onClick={() => ui.setStudio({})}>
                    <Plus className="size-4" /> Create a post
                  </Button>
                }
              />
            ) : layout === 'reels' ? (
              <ReelsPlayer
                items={list.items}
                hasMore={list.hasMore}
                onMore={() => void list.loadMore()}
                onComments={setOpened}
                onPerson={(id) => ui.handlers.onPerson?.(id)}
              />
            ) : layout === 'grid' ? (
              <div className="grid grid-cols-3 gap-1">
                {list.items.map((it, i) => (
                  <motion.button
                    key={it.key}
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{
                      opacity: 1,
                      scale: 1,
                      transition: { delay: Math.min(i, 9) * 0.025 },
                    }}
                    onClick={() => setOpened(it.post)}
                    className="group relative overflow-hidden rounded-md"
                  >
                    <PostThumb post={it.post} className="aspect-square" />
                    <span className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent p-1.5 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100">
                      {it.post.author.displayName}
                    </span>
                  </motion.button>
                ))}
              </div>
            ) : (
              list.items.map((it, i) => (
                <motion.div
                  key={it.key}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.04 } }}
                >
                  <PostCard item={it} handlers={ui.handlers} />
                </motion.div>
              ))
            )}
            {opened ? (
              <PostDialog post={opened} onClose={() => setOpened(null)} handlers={ui.handlers} />
            ) : null}
            {list.hasMore && layout !== 'reels' ? (
              <Button
                variant="secondary"
                disabled={list.loadingMore}
                onClick={() => void list.loadMore()}
              >
                {list.loadingMore ? 'Loading…' : 'Show more posts'}
              </Button>
            ) : null}
          </div>
          <aside className="hidden flex-col gap-3 lg:flex">
            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <h3 className="mb-2 flex items-center gap-2 text-label text-text">
                <TrendingUp className="size-4 text-accent" /> Trending hashtags
              </h3>
              {trending?.length ? (
                <ol className="flex flex-col gap-1">
                  {trending.slice(0, 10).map((t, i) => (
                    <li key={t.tag}>
                      <button
                        onClick={() => ui.setTag(t.tag)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-surface-raised"
                      >
                        <span className="w-4 text-meta text-text-subtle">{i + 1}</span>
                        <span className="flex-1 truncate text-label text-text">#{t.tag}</span>
                        <span className="text-meta text-text-subtle">{compactCount(t.posts)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-meta text-text-subtle">
                  Hashtags people use this fortnight show here.
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border bg-gradient-to-br from-accent-soft to-surface p-4">
              <Sparkles className="mb-1 size-5 text-accent" />
              <p className="text-label text-text">Plan ahead</p>
              <p className="text-meta text-text-muted">
                Schedule posts, keep drafts and see everything you’ve shared in My content.
              </p>
            </div>
          </aside>
        </div>
      </div>
      {ui.dialogs}
    </main>
  );
}

/** A person's posts, Instagram-style grid with tabs (pinned first). */
export function PersonPostsDialog({
  userId,
  onClose,
  handlers,
}: {
  userId: string;
  onClose: () => void;
  handlers: PostCardHandlers;
}) {
  const [open, setOpen] = React.useState<Post | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Posts" className="w-[min(860px,calc(100vw-1.5rem))]">
        <ProfilePostsGrid
          userId={userId}
          onOpen={setOpen}
          header={(page) => (
            <div className="flex items-center gap-3">
              <Avatar
                name={page.person.displayName}
                src={page.person.avatarUrl ? toApiUrl(page.person.avatarUrl) : null}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-h3 text-text">{page.person.displayName}</p>
                <p className="text-label text-text-muted">@{page.person.handle}</p>
                <p className="text-meta text-text-subtle">{page.person.headline}</p>
              </div>
              <div className="ml-auto text-center">
                <p className="font-display text-h2 text-text">{compactCount(page.counts.all)}</p>
                <p className="text-meta text-text-subtle">posts</p>
              </div>
            </div>
          )}
        />
        {open ? <PostDialog post={open} onClose={() => setOpen(null)} handlers={handlers} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** A profile's Posts section (personal space profiles): the grid, with posts opening in place. */
export function ProfilePostsSection({ userId }: { userId: string }) {
  const ui = usePostsUi();
  const [open, setOpen] = React.useState<Post | null>(null);
  return (
    <section className="flex flex-col gap-2">
      <ProfilePostsGrid userId={userId} onOpen={setOpen} />
      {open ? (
        <PostDialog post={open} onClose={() => setOpen(null)} handlers={ui.handlers} />
      ) : null}
      {ui.dialogs}
    </section>
  );
}

/** One post with its comments open, refreshed live. */
export function PostDialog({
  post,
  onClose,
  handlers,
}: {
  post: Post;
  onClose: () => void;
  handlers: PostCardHandlers;
}) {
  const { data } = useNet<Post>(`${POSTS}/${post.postId}`, ['posts']);
  const p = data ?? post;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`${p.author.displayName}’s post`}
        className="w-[min(680px,calc(100vw-1.5rem))] p-3 pt-12"
        bodyClassName="mt-0"
      >
        <PostCard
          item={{ key: p.postId, post: p, repostedBy: null, repostedAt: null }}
          handlers={handlers}
          defaultComments
          className="border-0 shadow-none hover:shadow-none"
        />
      </DialogContent>
    </Dialog>
  );
}

/** A post opened by id (from a notification): loads, or says it's gone. */
export function PostByIdDialog({
  postId,
  onClose,
  handlers,
}: {
  postId: string;
  onClose: () => void;
  handlers: PostCardHandlers;
}) {
  const { data, loading } = useNet<Post>(`${POSTS}/${postId}`, ['posts']);
  if (data) return <PostDialog post={data} onClose={onClose} handlers={handlers} />;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Post">
        <StateView
          state={loading ? 'loading' : 'empty'}
          title={loading ? 'Loading the post' : 'This post isn’t available'}
          description={loading ? undefined : 'It was deleted, or you can no longer see it.'}
        />
      </DialogContent>
    </Dialog>
  );
}
