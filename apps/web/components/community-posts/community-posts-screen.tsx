'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Bookmark,
  Clapperboard,
  Megaphone,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { CpMyCommunity, CpPage, CpPost, CpSetup } from '@sampledge/contracts';
import { Button, Input, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import { useCpApi, useCpSetup } from '@/lib/community-posts';
import { CommunityIcon, cpGradient } from './community-icon';
import { PostCard } from './post-card';
import { ReelsView } from './reels';

type Tab = 'all' | 'reels' | 'saved';
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'all', label: 'Posts', icon: Megaphone },
  { id: 'reels', label: 'Reels', icon: Clapperboard },
  { id: 'saved', label: 'Saved', icon: Bookmark },
];

/**
 * Community Posts (docs/community-posts.md). MADP writes; there is nothing here to post with. The
 * same screen in SampConnect's own app and in the panels.
 */
export function CommunityPostsScreen({
  focus,
  onFocused,
}: {
  focus?: string | null;
  /** The focus was used: the menu opens the list next time. */
  onFocused?: () => void;
}) {
  const focused = React.useRef(onFocused);
  React.useEffect(() => focused.current?.(), []);
  const { setup, setSetup, error, reload } = useCpSetup();
  const [one, setOne] = React.useState<string | null>(focus ?? null);
  const [tab, setTab] = React.useState<Tab>('all');
  const [community, setCommunity] = React.useState<string | null>(null);
  const [words, setWords] = React.useState('');
  const [q, setQ] = React.useState('');
  const top = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const t = setTimeout(() => setQ(words.trim()), 300);
    return () => clearTimeout(t);
  }, [words]);
  const chosen = setup?.communities.find((c) => c.communityId === community) ?? null;
  const go = (t: Tab) => {
    setOne(null);
    setTab(t);
    top.current?.scrollTo({ top: 0 });
  };
  if (setup && !setup.enabled)
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center p-6">
        <StateView
          state="empty"
          title="Community Posts are switched off"
          description="Come back later. What you saved is not lost."
        />
      </main>
    );
  const feed = new URLSearchParams(
    tab === 'all'
      ? { ...(chosen ? { community: chosen.communityId } : {}), ...(q ? { q } : {}) }
      : { view: tab },
  ).toString();
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      data-testid="community-posts-screen"
    >
      <header className="shrink-0 border-b border-border px-2 sm:px-4">
        <h1 className="sr-only">Community Posts</h1>
        <div
          role="tablist"
          aria-label="Community Posts"
          className="mx-auto flex max-w-[1080px] gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => go(t.id)}
              data-testid={`cp-tab-${t.id}`}
              className={cn(
                'relative flex h-12 shrink-0 items-center gap-1.5 px-3 text-label transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-full after:transition-colors',
                tab === t.id
                  ? 'font-semibold text-text after:bg-accent'
                  : 'font-normal text-text-muted after:bg-transparent hover:text-text',
              )}
            >
              <t.icon className="size-4" aria-hidden />
              {t.label}
            </button>
          ))}
        </div>
      </header>
      <div ref={top} className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken/40">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-4 px-3 py-4 sm:p-5">
          {!setup ? (
            error ? (
              <Failed text={error} onRetry={() => void reload()} />
            ) : (
              <Skeleton className="mx-auto h-64 w-full max-w-[640px] rounded-3xl" />
            )
          ) : one ? (
            <div className="mx-auto flex w-full max-w-[640px] flex-col gap-3">
              <Button variant="ghost" className="self-start rounded-full" onClick={() => go('all')}>
                <ArrowLeft /> All posts
              </Button>
              <OnePost key={one} postId={one} setup={setup} />
            </div>
          ) : (
            <>
              {tab === 'all' ? (
                <CommunityBar
                  list={setup.communities}
                  value={chosen?.communityId ?? null}
                  onChange={(id) => {
                    setCommunity(id);
                    top.current?.scrollTo({ top: 0 });
                  }}
                />
              ) : null}
              <div
                className={cn(
                  tab === 'all' &&
                    'grid items-start gap-5 lg:grid-cols-[minmax(0,640px)_minmax(280px,340px)] lg:justify-center',
                )}
              >
                <div
                  className={cn(
                    'flex w-full min-w-0 flex-col gap-4',
                    tab !== 'all' && 'mx-auto max-w-[640px]',
                  )}
                >
                  {tab === 'all' ? (
                    <>
                      {chosen ? (
                        <CommunityHead c={chosen} alerts={setup.alerts} onSetup={setSetup} />
                      ) : null}
                      <SearchBox value={words} onChange={setWords} />
                    </>
                  ) : null}
                  <Feed key={feed} query={feed} tab={tab} setup={setup} searching={!!q} />
                </div>
                {tab === 'all' ? (
                  <aside className="sticky top-0 hidden lg:block">
                    <FollowList setup={setup} onSetup={setSetup} />
                  </aside>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

const Failed = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <StateView
    state="error"
    title="This didn’t load"
    description={text}
    action={
      <Button variant="secondary" className="rounded-full" onClick={onRetry}>
        Try again
      </Button>
    }
  />
);

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
        aria-hidden
      />
      <Input
        value={value}
        maxLength={80}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Search posts"
        placeholder="Search posts"
        className="h-11 rounded-full bg-surface pe-11 ps-11"
        data-testid="cp-search"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => onChange('')}
          className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

function CommunityBar({
  list,
  value,
  onChange,
}: {
  list: CpMyCommunity[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const all: (CpMyCommunity | null)[] = [null, ...list];
  return (
    <div
      role="group"
      aria-label="Communities"
      className="-mx-3 flex gap-2 overflow-x-auto px-3 py-1 [scrollbar-width:none] sm:-mx-5 sm:px-5 [&::-webkit-scrollbar]:hidden"
      data-testid="cp-communities"
    >
      {all.map((c) => {
        const on = (c?.communityId ?? null) === value;
        return (
          <button
            key={c?.communityId ?? 'all'}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(c?.communityId ?? null)}
            className={cn(
              'flex h-14 shrink-0 items-center gap-2.5 rounded-2xl border bg-surface pe-4 ps-2 text-label transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:hover:translate-y-0',
              on
                ? 'border-accent font-semibold text-text shadow-sm ring-1 ring-accent'
                : 'border-border font-medium text-text-muted hover:text-text',
            )}
          >
            <CommunityIcon community={c} className="size-10 rounded-xl" />
            {c?.name ?? 'All posts'}
          </button>
        );
      })}
    </div>
  );
}

function useFollow(onSetup: (s: CpSetup) => void) {
  const call = useCpApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const follow = async (c: CpMyCommunity) => {
    setBusy(c.communityId);
    try {
      onSetup(
        await call<CpSetup>('PUT', `/communities/${c.communityId}/follow`, { on: !c.following }),
      );
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  return { busy, follow };
}

function CommunityHead({
  c,
  alerts,
  onSetup,
}: {
  c: CpMyCommunity;
  alerts: boolean;
  onSetup: (s: CpSetup) => void;
}) {
  const { busy, follow } = useFollow(onSetup);
  return (
    <section
      aria-label={c.name}
      className="flex flex-wrap items-center gap-4 rounded-3xl p-5 text-white shadow-md"
      style={{ background: cpGradient(c.color) }}
      data-testid="cp-community-head"
    >
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="break-words text-h2 font-extrabold">{c.name}</h2>
        {c.description ? <p className="mt-0.5 text-label font-normal">{c.description}</p> : null}
        <p className="mt-1.5 flex items-center gap-1.5 text-[12px]">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
          Nobody sees which communities you follow.
        </p>
      </div>
      {alerts ? (
        <button
          type="button"
          aria-pressed={c.following}
          disabled={busy === c.communityId}
          onClick={() => void follow(c)}
          data-testid="cp-follow"
          className={cn(
            'flex h-10 items-center gap-2 rounded-full px-4 text-label font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-60',
            c.following ? 'bg-black/30 text-white hover:bg-black/40' : 'bg-white text-black',
          )}
        >
          {c.following ? <BellRing className="size-4" /> : <Bell className="size-4" />}
          {c.following ? 'Following' : 'Follow'}
        </button>
      ) : null}
    </section>
  );
}

function FollowList({ setup, onSetup }: { setup: CpSetup; onSetup: (s: CpSetup) => void }) {
  const { busy, follow } = useFollow(onSetup);
  if (!setup.alerts || !setup.communities.length) return null;
  return (
    <section
      aria-label="Follow communities"
      className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-5 shadow-sm"
    >
      <div>
        <h2 className="text-label font-semibold text-text">Follow communities</h2>
        <p className="mt-0.5 text-meta text-text-muted">
          You read every post anyway. Follow one to hear about its new posts. Only you see this.
        </p>
      </div>
      <ul className="flex flex-col gap-2.5">
        {setup.communities.map((c) => (
          <li key={c.communityId} className="flex min-w-0 items-center gap-2">
            <CommunityIcon community={c} className="size-8 rounded-xl" />
            <span className="min-w-0 flex-1 break-words text-label leading-tight text-text">
              {c.name}
            </span>
            <Button
              size="sm"
              variant={c.following ? 'secondary' : 'outline'}
              className="shrink-0 rounded-full"
              aria-pressed={c.following}
              aria-label={`${c.following ? 'Following' : 'Follow'} ${c.name}`}
              disabled={busy === c.communityId}
              onClick={() => void follow(c)}
            >
              {c.following ? 'Following' : 'Follow'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Feed({
  query,
  tab,
  setup,
  searching,
}: {
  query: string;
  tab: Tab;
  setup: CpSetup;
  searching: boolean;
}) {
  const call = useCpApi();
  const [posts, setPosts] = React.useState<CpPost[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const busy = React.useRef(false);
  const load = React.useCallback(
    async (cursor?: string) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const p = await call<CpPage>('GET', `?${query}${cursor ? `&cursor=${cursor}` : ''}`);
        setPosts((old) => {
          const kept = cursor ? (old ?? []) : [];
          const have = new Set(kept.map((x) => x.postId));
          return [...kept, ...p.items.filter((x) => !have.has(x.postId))];
        });
        setNext(p.next);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        busy.current = false;
      }
    },
    [call, query],
  );
  React.useEffect(() => void load(), [load]);
  const more = React.useCallback(() => {
    if (next) void load(next);
  }, [next, load]);
  const end = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = end.current;
    if (!el || !next || tab === 'reels') return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && more(), {
      rootMargin: '600px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [next, more, tab]);
  const change = React.useCallback(
    (p: CpPost) => setPosts((old) => old?.map((x) => (x.postId === p.postId ? p : x)) ?? null),
    [],
  );
  if (error && !posts) return <Failed text={error} onRetry={() => void load()} />;
  if (!posts)
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-56 rounded-3xl" />
      </div>
    );
  if (tab === 'reels')
    return <ReelsView reels={posts} reactions={setup.reactions} onChange={change} onEnd={more} />;
  if (!posts.length)
    return (
      <StateView
        state="empty"
        title={searching ? 'Nothing found' : tab === 'saved' ? 'Nothing saved yet' : 'No posts yet'}
        description={
          searching
            ? 'Try another word.'
            : tab === 'saved'
              ? 'Select Save under a post to find it here again.'
              : 'News from our team shows here.'
        }
      />
    );
  return (
    <>
      {posts.map((p) => (
        <PostCard key={p.postId} post={p} reactions={setup.reactions} onChange={change} />
      ))}
      <div ref={end} />
      {next ? (
        <Button variant="secondary" className="self-center rounded-full" onClick={more}>
          More posts
        </Button>
      ) : null}
    </>
  );
}

function OnePost({ postId, setup }: { postId: string; setup: CpSetup }) {
  const call = useCpApi();
  const [post, setPost] = React.useState<CpPost | null>(null);
  const [gone, setGone] = React.useState(false);
  React.useEffect(() => {
    call<CpPost>('GET', `/${postId}`).then(setPost, () => setGone(true));
  }, [call, postId]);
  if (gone)
    return (
      <StateView
        state="empty"
        title="This post is no longer here"
        description="It was taken away. The newest posts are in the list."
      />
    );
  if (!post) return <Skeleton className="h-72 rounded-3xl" />;
  return <PostCard whole post={post} reactions={setup.reactions} onChange={setPost} />;
}
