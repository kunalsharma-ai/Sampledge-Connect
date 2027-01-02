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
  Search,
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
  type ProfilePeopleList,
  type ProfilePostsPage,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  PersonLink,
  LogoLoader,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet, useNetwork } from '@/lib/network';
import { POSTS, feedItemsOf, usePostPages } from '@/lib/posts';
import { ScreenHeader, Tabs } from '../network/ui';
import { FORMAT_ICON, PostStudio, type StudioSeed } from './composer';
import { PostThumb } from './media';
import { ProfilePostsGrid } from './profile-posts';
import { ReelsPlayer } from './reels';
import { PostCard, type PostCardHandlers } from './post-card';
import { useProfileViewer } from '../profile/profile-viewer';
import { SectionIcon } from '../section/section-identity';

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
        <SectionIcon section="feed" icon={Newspaper} size={56} className="mx-auto mb-4" />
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
    <div className="rounded-2xl border border-border bg-surface p-3 shadow-sm sm:p-4">
      <div className="flex items-start gap-3">
        <Avatar
          name={me?.displayName ?? 'You'}
          who={me?.userId}
          src={me?.avatarUrl ? toApiUrl(me.avatarUrl) : null}
          size="md"
        />
        <button
          onClick={() => onStart()}
          data-shortcut="app.newHere"
          className="sc-start-say min-h-12 flex-1 px-4 py-2.5 text-start text-label font-medium text-text"
        >
          Start a post, share a reel or ask a question…
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {quick.map((f) => {
          const Icon = FORMAT_ICON[f];
          return (
            <button
              key={f}
              onClick={() => onStart(f)}
              className="sc-start-kind group flex items-center gap-2 rounded-full border border-border bg-surface py-1 pe-3.5 ps-1 text-meta font-semibold text-text"
            >
              <span
                className="grid size-8 place-items-center rounded-full text-white transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"
                style={{ background: KIND_COLOR[f] }}
              >
                <Icon className="size-4" />
              </span>
              {POST_FORMAT_LABEL[f].one}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One colour each, so a kind is found by its colour. White icons stay readable on all. */
const KIND_COLOR: Partial<Record<PostFormat, string>> = {
  photo: '#0b7a54',
  video: '#c93a2b',
  reel: '#b04a08',
  carousel: '#0f766e',
  article: '#4d7c0f',
  poll: '#a16207',
  event: '#be3455',
};

export function FeedScreen({
  workSpace = false,
  openTag,
  onTagOpened,
  ...open
}: {
  workSpace?: boolean;
  /** Open on a hashtag (MySpace → Trending topics). */
  openTag?: string | null;
  onTagOpened?: () => void;
} & OpenPostProps) {
  return (
    <PostsGate workSpace={workSpace} title="Feed">
      <Feed {...open} openTag={openTag} onTagOpened={onTagOpened} />
    </PostsGate>
  );
}

function Feed({
  openTag,
  onTagOpened,
  ...open
}: OpenPostProps & { openTag?: string | null; onTagOpened?: () => void }) {
  const ui = usePostsUi(open);
  const { setTag } = ui;
  React.useEffect(() => {
    if (!openTag) return;
    setTag(openTag);
    onTagOpened?.();
  }, [openTag, onTagOpened, setTag]);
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
      <ScreenHeader
        section="feed"
        icon={Newspaper}
        title="Feed"
        subtitle="Posts, reels and articles from people you follow"
      >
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
            <div
              className={cn(
                'flex gap-1 scroll-fade-x overflow-x-auto pb-1',
                layout === 'reels' && 'hidden',
              )}
            >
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
                      <PersonLink
                        userId={it.post.author.userId}
                        name={it.post.author.displayName}
                      />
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
            <FollowPanel />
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

/**
 * Your Followers and Following beside the feed (issue #199): tabs with counts, search, and a
 * tap on anyone opens their profile. Follow back right here in your personal space.
 */
function FollowPanel() {
  const [kind, setKind] = React.useState<'followers' | 'following'>('followers');
  const [q, setQ] = React.useState('');
  const [all, setAll] = React.useState(false);
  const auth = useAuth();
  const net = useNetwork();
  const { openProfile } = useProfileViewer();
  const query = q.trim();
  const followers = useNet<ProfilePeopleList>(`${POSTS}/my-people?kind=followers`, [
    'follows',
    'connections',
    'blocks',
  ]);
  const following = useNet<ProfilePeopleList>(`${POSTS}/my-people?kind=following`, [
    'follows',
    'connections',
    'blocks',
  ]);
  const searched = useNet<ProfilePeopleList>(
    query ? `${POSTS}/my-people?kind=${kind}&q=${encodeURIComponent(query)}` : null,
    ['follows'],
  );
  const list = query ? searched : kind === 'followers' ? followers : following;
  const items = list.data?.items ?? [];
  const shown = all ? items : items.slice(0, 6);
  const count = (d: ProfilePeopleList | undefined) => (d ? compactCount(d.total) : '–');
  return (
    <section
      className="rounded-xl border border-border bg-surface p-3 shadow-sm"
      aria-label="Followers and following"
      data-testid="feed-follow-panel"
    >
      <div role="tablist" className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-surface-raised p-1">
        {(
          [
            { id: 'followers', label: 'Followers', data: followers.data },
            { id: 'following', label: 'Following', data: following.data },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={kind === t.id}
            onClick={() => {
              setKind(t.id);
              setAll(false);
            }}
            className={cn(
              'flex flex-col items-center rounded-md px-2 py-1.5 transition-colors',
              kind === t.id ? 'bg-surface text-text shadow-sm' : 'text-text-muted hover:text-text',
            )}
          >
            <span className="font-display text-h4 leading-tight">{count(t.data)}</span>
            <span className="text-meta">{t.label}</span>
          </button>
        ))}
      </div>
      <label className="mb-1 flex items-center gap-2 rounded-md border border-border px-2 py-1.5 focus-within:border-accent">
        <Search className="size-3.5 shrink-0 text-text-subtle" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={kind === 'followers' ? 'Search followers' : 'Search following'}
          aria-label={kind === 'followers' ? 'Search followers' : 'Search following'}
          className="min-w-0 flex-1 bg-transparent text-meta text-text outline-none placeholder:text-text-subtle"
        />
      </label>
      {list.loading && !list.data ? (
        <LogoLoader label="Loading…" size="sm" row className="px-1" />
      ) : items.length === 0 ? (
        <p className="px-1 py-4 text-center text-meta text-text-subtle">
          {query
            ? 'Nobody matches'
            : kind === 'followers'
              ? 'No followers yet. Share a post to get noticed.'
              : 'You don’t follow anyone yet. Follow people to fill your feed.'}
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((it) => {
            const p = it.person;
            const r = it.relationship;
            return (
              <li
                key={p.userId}
                className="flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-surface-raised"
              >
                <button
                  type="button"
                  onClick={() => openProfile(p.userId)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Avatar
                    name={p.displayName}
                    src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                    size="sm"
                    userId={p.userId}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-label text-text">
                      <PersonLink userId={p.userId} name={p.displayName} />
                    </span>
                    <span className="block truncate text-meta text-text-subtle">
                      {kind === 'followers' && r.following
                        ? 'You follow each other'
                        : kind === 'following' && r.followsYou
                          ? 'Follows you'
                          : `@${p.handle}`}
                    </span>
                  </span>
                </button>
                {auth.space === 'network' &&
                kind === 'followers' &&
                !it.isSelf &&
                r.canFollow &&
                !r.following &&
                !r.followRequested ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void net.act({
                        method: 'PUT',
                        path: `/v1/network/follows/user/${p.userId}`,
                        label: `Follow ${p.displayName}`,
                        scopes: ['follows'],
                      })
                    }
                  >
                    Follow back
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 6 ? (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="mt-1 w-full rounded-md px-2 py-1.5 text-meta font-medium text-accent hover:bg-surface-raised"
        >
          {all ? 'Show less' : `See all ${list.data?.total ?? items.length}`}
        </button>
      ) : null}
    </section>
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
                who={page.person.userId}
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
