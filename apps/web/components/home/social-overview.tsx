'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Eye,
  Globe,
  Heart,
  MessagesSquare,
  Newspaper,
  Phone,
  QrCode,
  Radar,
  Settings,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react';
import { changePct, compactCount, type FeedPage, type HomeSummary } from '@sampledge/contracts';
import { Button, Skeleton, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { POSTS, feedItemsOf, usePostPages } from '@/lib/posts';
import { Sparkline } from '../insights/charts';
import { PostCard } from '../posts/post-card';
import { CountUp, Rise } from './dashboard';

/**
 * Home's social overview: connection/follower stat cards that open the right lists, a short
 * growth teaser (the full report is Analytics & Insights), the newest posts with Explore Feed,
 * and shortcuts to every part of the app. Numbers come from GET /v1/network/home and refresh
 * live on `network:changed`. See docs/home.md.
 */

export type PeopleListKind = 'connections' | 'followers' | 'following' | 'requests';

export function useHomeSummary(enabled = true) {
  return useNet<HomeSummary>(enabled ? '/v1/network/home' : null, [
    'profile',
    'requests',
    'connections',
    'follows',
    'blocks',
    'insights',
    'posts',
    'statuses',
  ]);
}

/** A glossy 3D-style icon tile in its own gradient. */
export function Icon3D({
  icon: Icon,
  from,
  to,
  size = 'md',
}: {
  icon: LucideIcon;
  from: string;
  to: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'sc-home-icon3d relative grid shrink-0 place-items-center overflow-hidden text-white',
        size === 'lg'
          ? 'size-12 rounded-2xl'
          : size === 'md'
            ? 'size-10 rounded-xl'
            : 'size-8 rounded-lg',
      )}
      style={{
        backgroundImage: `linear-gradient(145deg, ${from}, ${to})`,
        ['--icon-shadow' as string]: `${from}99`,
      }}
    >
      <span className="absolute inset-x-1 top-0.5 h-1/2 rounded-t-[inherit] bg-gradient-to-b from-white/40 to-transparent" />
      <Icon
        className={cn(
          'relative drop-shadow',
          size === 'lg' ? 'size-6' : size === 'md' ? 'size-5' : 'size-4',
        )}
      />
    </span>
  );
}

const STAT_STYLE = {
  connections: { from: '#2563EB', to: '#06B6D4', icon: Users },
  followers: { from: '#DB2777', to: '#F97316', icon: Heart },
  following: { from: '#7C3AED', to: '#C026D3', icon: UserCheck },
  requests: { from: '#D97706', to: '#F59E0B', icon: UserPlus },
  newFollowers: { from: '#059669', to: '#22C55E', icon: Sparkles },
  views: { from: '#0EA5E9', to: '#6366F1', icon: Eye },
} as const;

/** Six compact cards: connections, followers, following, pending, new followers, profile views. */
export function SocialStats({
  summary,
  onOpenList,
  onOpenInsights,
}: {
  summary: HomeSummary | undefined;
  onOpenList: (kind: PeopleListKind) => void;
  onOpenInsights: () => void;
}) {
  const c = summary?.counts ?? null;
  const pending = c ? c.pendingConnections + c.pendingFollows : null;
  const tiles: {
    key: keyof typeof STAT_STYLE;
    label: string;
    value: number | null;
    sub: string;
    open: () => void;
    testId: string;
  }[] = [
    {
      key: 'connections',
      label: 'Connections',
      value: c?.connections ?? null,
      sub: 'See all',
      open: () => onOpenList('connections'),
      testId: 'home-stat-connections',
    },
    {
      key: 'followers',
      label: 'Followers',
      value: c?.followers ?? null,
      sub: 'People who follow you',
      open: () => onOpenList('followers'),
      testId: 'home-stat-followers',
    },
    {
      key: 'following',
      label: 'Following',
      value: c?.following ?? null,
      sub: 'People you follow',
      open: () => onOpenList('following'),
      testId: 'home-stat-following',
    },
    {
      key: 'requests',
      label: 'Pending requests',
      value: pending,
      sub: c
        ? c.pendingFollows
          ? `${c.pendingConnections} connect · ${c.pendingFollows} follow`
          : pending
            ? 'Waiting for you'
            : 'All answered'
        : '',
      open: () => onOpenList('requests'),
      testId: 'home-stat-requests',
    },
    {
      key: 'newFollowers',
      label: 'New followers',
      value: c?.newFollowers ?? null,
      sub: 'Last 7 days',
      open: () => onOpenList('followers'),
      testId: 'home-stat-new-followers',
    },
    {
      key: 'views',
      label: 'Profile views',
      value: c?.profileViews ?? null,
      sub: 'Last 7 days · only you see this',
      open: onOpenInsights,
      testId: 'home-stat-views',
    },
  ];
  return (
    <div
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-6 scroll-fade-x"
      data-testid="home-social-stats"
    >
      {tiles.map((t) => {
        const s = STAT_STYLE[t.key];
        return (
          <Rise key={t.key} className="min-w-[9.5rem] shrink-0 sm:min-w-0">
            <button
              onClick={t.open}
              data-testid={t.testId}
              title={t.sub || undefined}
              className="sc-home-tile group relative flex h-full w-full items-center gap-3 overflow-hidden rounded-xl border border-border bg-surface px-3 py-2.5 text-left shadow-sm hover:border-[color:var(--tile)] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{ ['--tile' as string]: s.from }}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-8 -top-8 size-20 rounded-full opacity-15 blur-2xl transition-opacity duration-300 group-hover:opacity-35"
                style={{ background: `linear-gradient(135deg, ${s.from}, ${s.to})` }}
              />
              <Icon3D icon={s.icon} from={s.from} to={s.to} size="sm" />
              <span className="relative min-w-0">
                {t.value === null ? (
                  <Skeleton className="h-5 w-10" />
                ) : (
                  <CountUp
                    value={t.value}
                    className="block font-display text-lg font-semibold leading-tight text-text"
                  />
                )}
                <span className="block truncate text-meta text-text-subtle">{t.label}</span>
              </span>
            </button>
          </Rise>
        );
      })}
    </div>
  );
}

/** Seven days at a glance, with the way into Analytics & Insights. */
export function GrowthTeaser({
  summary,
  onOpenInsights,
}: {
  summary: HomeSummary | undefined;
  onOpenInsights: () => void;
}) {
  const g = summary?.growth ?? null;
  const stats = g
    ? [
        { label: 'New followers', now: g.followersGained, before: g.followersGainedBefore },
        { label: 'Profile views', now: g.profileViews, before: g.profileViewsBefore },
        { label: 'Engagements', now: g.engagements, before: g.engagementsBefore },
      ]
    : [];
  return (
    <Rise>
      <section
        className="relative overflow-hidden rounded-3xl border border-border bg-surface p-5 shadow-sm"
        data-testid="home-growth"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-16 -right-12 size-48 rounded-full opacity-20 blur-3xl"
          style={{ background: 'var(--mood-accent, var(--sc-color-accent))' }}
        />
        <div className="relative flex items-center gap-3">
          <Icon3D icon={TrendingUp} from="#0EA5E9" to="#22C55E" />
          <div className="min-w-0 flex-1">
            <h2 className="text-label text-text">Your growth this week</h2>
            <p className="text-meta text-text-subtle">Last 7 days against the 7 before</p>
          </div>
          {g ? (
            <Sparkline values={g.daily} color="var(--mood-accent, var(--sc-color-accent))" />
          ) : null}
        </div>
        {!summary ? (
          <Skeleton className="relative mt-4 h-14" />
        ) : g ? (
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {stats.map((s) => {
              const pct = changePct(s.now, s.before);
              return (
                <div key={s.label} className="rounded-xl bg-surface-sunken/70 px-3 py-2">
                  <CountUp value={s.now} className="block font-display text-h3 text-text" />
                  <p className="truncate text-meta text-text-subtle">{s.label}</p>
                  {pct !== null ? (
                    <p
                      className={cn(
                        'text-meta font-medium',
                        pct >= 0 ? 'text-success' : 'text-danger',
                      )}
                    >
                      {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}%
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="relative mt-4 text-label font-normal text-text-subtle">
            Your numbers show here as people visit your profile, follow you and react to what you
            share.
          </p>
        )}
        <Button className="relative mt-4 w-full" variant="secondary" onClick={onOpenInsights}>
          <TrendingUp /> View My Growth & Insights <ArrowRight className="ms-auto" />
        </Button>
      </section>
    </Rise>
  );
}

const SEEN_KEY = 'sampconnect.home.feedSeen';
const postTime = (i: FeedPage['items'][number]) =>
  i.repostedAt ?? i.post.publishAt ?? i.post.createdAt;

/** Newest posts from people you follow and your connections, with Explore Feed. */
export function FeedSection({
  onExplore,
  meId,
}: {
  onExplore: () => void;
  /** Your network id (posts you wrote never count as new). */
  meId?: string | null;
}) {
  const { session } = useAuth();
  const list = usePostPages<FeedPage>(`${POSTS}/feed`, feedItemsOf);
  const reduce = useReducedMotion();
  const [seen] = React.useState(() => {
    try {
      return localStorage.getItem(`${SEEN_KEY}:${session?.user.userId}`) ?? '';
    } catch {
      return '';
    }
  });
  const fresh = list.items.filter(
    (i) => postTime(i) > seen && i.post.author.userId !== (meId ?? session?.user.userId),
  ).length;
  const explore = () => {
    try {
      localStorage.setItem(`${SEEN_KEY}:${session?.user.userId}`, new Date().toISOString());
    } catch {
      /* private mode */
    }
    onExplore();
  };
  const people = [
    ...new Map(list.items.map((i) => [i.post.author.userId, i.post.author])).values(),
  ].slice(0, 5);

  return (
    <Rise>
      <section
        className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm"
        data-testid="home-feed"
      >
        <button
          onClick={explore}
          className="group relative flex w-full items-center gap-4 overflow-hidden p-5 text-left text-white"
          style={{ backgroundImage: 'var(--mood-scene)' }}
          data-testid="home-explore-feed"
        >
          <span
            aria-hidden
            className="sc-home-glow -right-10 -top-16 size-44 opacity-40"
            style={{ background: 'var(--mood-accent)' }}
          />
          <span className="sc-home-glass relative grid size-12 shrink-0 place-items-center rounded-2xl">
            <Newspaper className="size-6" aria-hidden />
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block font-display text-h3">Explore Feed</span>
            <span className="block truncate text-label font-normal text-white/85">
              {list.loading && !list.items.length
                ? 'Loading what’s new…'
                : fresh
                  ? `${fresh}${list.hasMore && fresh >= list.items.length ? '+' : ''} new post${fresh === 1 ? '' : 's'} since your last visit`
                  : 'Posts, reels and updates from your people'}
            </span>
          </span>
          {people.length ? (
            <span className="relative hidden -space-x-2 sm:flex" aria-hidden>
              {people.map((p) => (
                <span
                  key={p.userId}
                  className="grid size-8 place-items-center overflow-hidden rounded-full border-2 border-white/80 text-[11px] font-semibold"
                  style={{ background: p.avatarColor }}
                >
                  {p.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={toApiUrl(p.avatarUrl)} alt="" className="size-full object-cover" />
                  ) : (
                    p.displayName.slice(0, 1)
                  )}
                </span>
              ))}
            </span>
          ) : null}
          {fresh ? (
            <motion.span
              className="relative rounded-full bg-white px-2.5 py-1 text-meta font-bold text-black"
              animate={reduce ? undefined : { scale: [1, 1.08, 1] }}
              transition={{ duration: 1.8, repeat: Infinity }}
            >
              {compactCount(fresh)} new
            </motion.span>
          ) : null}
          <ArrowRight className="relative size-5 transition-transform group-hover:translate-x-1" />
        </button>
        <div className="flex flex-col gap-3 p-3 sm:p-4">
          {list.loading && !list.items.length ? (
            <>
              <Skeleton className="h-40" />
              <Skeleton className="h-40" />
            </>
          ) : list.items.length === 0 ? (
            <p className="flex items-center gap-2 px-2 py-6 text-label font-normal text-text-subtle">
              <Sparkles className="size-4 text-success" aria-hidden />
              Nothing here yet. Follow people or connect to see their posts.
            </p>
          ) : (
            list.items
              .slice(0, 3)
              .map((i) => <PostCard key={i.key} item={i} className="shadow-none" />)
          )}
          {list.items.length > 3 ? (
            <Button variant="ghost" onClick={explore} className="self-center">
              See more in the Feed <ArrowRight />
            </Button>
          ) : null}
        </div>
      </section>
    </Rise>
  );
}

export type QuickTarget =
  | 'feed'
  | 'profile'
  | 'connections'
  | 'followers'
  | 'following'
  | 'messages'
  | 'calls'
  | 'team-status'
  | 'notifications'
  | 'scan-profile'
  | 'meetings'
  | 'insights'
  | 'settings'
  | 'network';

const QUICK: { id: QuickTarget; label: string; icon: LucideIcon; from: string; to: string }[] = [
  { id: 'feed', label: 'Feed', icon: Newspaper, from: '#DB2777', to: '#F97316' },
  { id: 'profile', label: 'My Profile', icon: UserRound, from: '#0F6B4F', to: '#12A37A' },
  { id: 'connections', label: 'Connections', icon: Users, from: '#2563EB', to: '#06B6D4' },
  { id: 'followers', label: 'Followers', icon: Heart, from: '#E11D48', to: '#F472B6' },
  { id: 'following', label: 'Following', icon: UserCheck, from: '#7C3AED', to: '#C026D3' },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, from: '#2563EB', to: '#0891B2' },
  { id: 'calls', label: 'Calls', icon: Phone, from: '#16A34A', to: '#22C55E' },
  { id: 'team-status', label: 'Team status', icon: Radar, from: '#059669', to: '#0EA5E9' },
  { id: 'notifications', label: 'Notifications', icon: Bell, from: '#E11D48', to: '#F43F5E' },
  { id: 'scan-profile', label: 'Scan Profile', icon: QrCode, from: '#0D9488', to: '#14B8A6' },
  { id: 'meetings', label: 'Calendar', icon: CalendarClock, from: '#7C3AED', to: '#A855F7' },
  { id: 'insights', label: 'Insights', icon: TrendingUp, from: '#0EA5E9', to: '#6366F1' },
  { id: 'network', label: 'Communities', icon: UsersRound, from: '#C026D3', to: '#F59E0B' },
  { id: 'settings', label: 'Settings', icon: Settings, from: '#475569', to: '#64748B' },
];

/** Shortcuts to every part of the app, with live counts where it helps. */
export function QuickNav({
  onGo,
  counts = {},
  hide = [],
}: {
  onGo: (t: QuickTarget) => void;
  counts?: Partial<Record<QuickTarget, number>>;
  hide?: QuickTarget[];
}) {
  return (
    <Rise>
      <section
        className="rounded-3xl border border-border bg-surface p-4 shadow-sm"
        data-testid="home-quick-nav"
      >
        <h2 className="mb-3 flex items-center gap-2 px-1 text-label text-text">
          <Globe className="size-4 text-text-subtle" aria-hidden /> Go to
        </h2>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-4">
          {QUICK.filter((q) => !hide.includes(q.id)).map((q) => (
            <button
              key={q.id}
              onClick={() => onGo(q.id)}
              className="group relative flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 transition-colors hover:bg-surface-raised"
            >
              <span className="relative transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110">
                <Icon3D icon={q.icon} from={q.from} to={q.to} />
                {counts[q.id] ? (
                  <span
                    className={cn(
                      'absolute -right-1.5 -top-1.5 min-w-5 rounded-full px-1 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-surface',
                      q.id === 'team-status' ? 'bg-success' : 'bg-danger',
                    )}
                  >
                    {compactCount(counts[q.id]!)}
                  </span>
                ) : null}
              </span>
              <span className="w-full truncate text-center text-meta text-text-muted group-hover:text-text">
                {q.label}
              </span>
            </button>
          ))}
        </div>
      </section>
    </Rise>
  );
}

/** Work account not linked to SampConnect Network yet: join to see your social overview. */
export function JoinNetworkCard({ allowed }: { allowed: boolean }) {
  const auth = useAuth();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Rise>
      <section
        className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-3xl border border-border p-5 text-white shadow-sm"
        style={{ backgroundImage: 'var(--mood-scene)' }}
        data-testid="home-join-network"
      >
        <span className="sc-home-glass grid size-12 place-items-center rounded-2xl">
          <Globe className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h3">Your connections, followers and feed</h2>
          <p className="text-label font-normal text-white/85">
            {allowed
              ? 'Join SampConnect Network to see your connections, followers, following, feed and growth right here, in this account and your personal one.'
              : 'Your organization turned off SampConnect Network, so the social overview is hidden.'}
          </p>
          {error ? <p className="mt-1 text-meta text-amber-200">{error}</p> : null}
        </div>
        {allowed ? (
          <Button
            variant="secondary"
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
        ) : null}
      </section>
    </Rise>
  );
}
