'use client';
import { NonRedeemable } from '../rewards/policy';
import * as React from 'react';
import {
  BarChart3,
  CalendarHeart,
  Clapperboard,
  Compass,
  Flame,
  Gamepad2,
  Hash,
  Heart,
  History,
  ImagePlus,
  Lock,
  MessageSquarePlus,
  MessagesSquare,
  Newspaper,
  Palette,
  PenSquare,
  Plus,
  Radar,
  Rocket,
  Share2,
  Smile,
  Sparkles,
  Swords,
  Trophy,
  UserPlus,
  Users,
  Vote,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  MYSPACE_FEED_TABS,
  compactCount,
  mySpaceFeedPath,
  profileStrength,
  MYSPACE_CIRCLE_TEMPLATES,
  type Community,
  type Conversation,
  type DailyMission,
  type FeedPage,
  type HomeSummary,
  type MySpaceFeedTab,
  type MySpaceSummary,
  RADAR_REL_COLORS,
  RADAR_REL_LABELS,
  radarPlacement,
  radarPrimaryRel,
  type RadarPerson,
  type RadarRelation,
  type Notification,
  type PostFormat,
  type StatusList,
  type SuggestedPerson,
} from '@sampledge/contracts';
import {
  AvatarStack,
  Avatar,
  Button,
  Dialog,
  DialogContent,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import type { DirectoryEntry } from '@/lib/engine';
import { useGamesHub } from '@/lib/games-hub';
import { useAvatarStudio, AvatarImage } from '@/lib/avatar';
import { useStreaks, useStreaksApi } from '@/lib/streaks';
import { newActionId, useNet, useNetwork } from '@/lib/network';
import { POSTS, feedItemsOf, usePostPages } from '@/lib/posts';
import type { NotificationsApi } from '@/lib/notifications';
import { useNearScreen, type MySpacePrefsApi } from '@/lib/myspace';
import type { ModuleId } from '../workspace/modules';
import { conversationTitle } from '../workspace/helpers';
import { CountUp } from '../home/dashboard';
import type { HomeLook } from '../home/mood-hero';
import type { PeopleListKind } from '../home/social-overview';
import {
  AttentionCard,
  notificationItems,
  requestItems,
  useBirthdayItems,
} from '../home/home-dashboard';
import { StatusRail } from '../network/status';
import { PostCard } from '../posts/post-card';
import type { PostCardHandlers } from '../posts/post-card';
import {
  CardEmpty,
  CardError,
  CardLoading,
  Chips,
  Meter,
  MyCard,
  ToneIcon,
  ago,
  gradientOf,
  type MySpaceTone,
} from './parts';

/** Everything a widget may read or open. Built once by the MySpace screen. */
/** Quick actions that open a menu section (they leave MySpace when it is hidden). */
const ACTION_SECTION: Record<string, string> = {
  friends: 'people',
  community: 'communities',
  games: 'games',
  challenge: 'games',
  streak: 'streaks',
  poll: 'feed',
  avatar: 'avatar',
};

export interface MySpaceEnv {
  me: string;
  /**
   * Is this menu section open to this person (Sections & menus: not hidden by the console and
   * its features not all off)? Shortcuts and widgets for hidden sections leave MySpace.
   */
  canOpen: (section: string) => boolean;
  /** The SampConnect Network side is available (stories, feed, friends, communities). */
  linked: boolean;
  summary: HomeSummary | undefined;
  extras: MySpaceSummary | undefined;
  extrasLoading: boolean;
  look: HomeLook;
  prefs: MySpacePrefsApi;
  compact: boolean;
  conversations: Conversation[];
  unread: Map<string, number>;
  directory: Map<string, DirectoryEntry>;
  notifications: NotificationsApi | null;
  postHandlers: PostCardHandlers;
  go(id: ModuleId): void;
  openList(kind: PeopleListKind): void;
  openProfile(userId: string): void;
  openConversation(id: string): void;
  newConversation(): void;
  openBirthday(userId: string): void;
  openNotification(n: Notification): void;
  openGame(gameId: string | null, daily?: boolean): void;
  openPost(postId: string): void;
  openTag(tag: string): void;
  createPost(format?: PostFormat): void;
  createStatus(): void;
  viewStatus(userId: string): void;
  manageCircles(seed?: { name: string; emoji: string }): void;
  /** Feed tab chosen in Discover ("Trending posts"): scrolls the feed into view. */
  showFeed(tab: MySpaceFeedTab): void;
}

type WidgetProps = { env: MySpaceEnv };

// ─── Stories ───────────────────────────────────────────────────────────────────────────

export function StoriesWidget({ env }: WidgetProps) {
  if (!env.linked) return null;
  return (
    <MyCard
      tone="stories"
      icon={Sparkles}
      title="Stories"
      subtitle="Photos, videos, polls and moments that last 24 hours"
      action={{ label: 'New story', run: env.createStatus }}
      testId="myspace-stories"
    >
      <StatusRail onOpen={env.viewStatus} onCompose={env.createStatus} />
    </MyCard>
  );
}

// ─── Quick social actions ───────────────────────────────────────────────────────────────

interface QuickTile {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: MySpaceTone;
  run: () => void;
  needsNetwork?: boolean;
}

export function ActionsWidget({ env }: WidgetProps) {
  const { share, busy } = useShareFlame();
  const tiles: QuickTile[] = [
    {
      id: 'post',
      label: 'Create post',
      icon: PenSquare,
      tone: 'feed',
      run: () => env.createPost(),
      needsNetwork: true,
    },
    {
      id: 'story',
      label: 'Upload story',
      icon: ImagePlus,
      tone: 'stories',
      run: env.createStatus,
      needsNetwork: true,
    },
    {
      id: 'message',
      label: 'Send message',
      icon: MessageSquarePlus,
      tone: 'messages',
      run: env.newConversation,
    },
    {
      id: 'friends',
      label: 'Find friends',
      icon: UserPlus,
      tone: 'friends',
      run: () => env.go('people'),
      needsNetwork: true,
    },
    {
      id: 'community',
      label: 'Join community',
      icon: Users,
      tone: 'communities',
      run: () => env.go('communities'),
      needsNetwork: true,
    },
    {
      id: 'games',
      label: 'Play games',
      icon: Gamepad2,
      tone: 'games',
      run: () => env.openGame(null),
    },
    {
      id: 'challenge',
      label: 'Start challenge',
      icon: Swords,
      tone: 'mission',
      run: () => env.openGame(null, true),
    },
    {
      id: 'streak',
      label: busy ? 'Sharing…' : 'Share streak',
      icon: Flame,
      tone: 'streaks',
      run: () => void share(),
      needsNetwork: true,
    },
    {
      id: 'poll',
      label: 'Create poll',
      icon: Vote,
      tone: 'discover',
      run: () => env.createPost('poll'),
      needsNetwork: true,
    },
    {
      id: 'avatar',
      label: '3D Avatar Studio',
      icon: Smile,
      tone: 'avatar',
      run: () => env.go('avatar'),
    },
  ];
  const shown = tiles.filter(
    (t) =>
      (env.linked || !t.needsNetwork) &&
      (!ACTION_SECTION[t.id] || env.canOpen(ACTION_SECTION[t.id]!)),
  );
  return (
    <nav aria-label="Quick social actions" data-testid="myspace-actions">
      <div
        className={cn(
          'grid gap-2',
          env.compact ? 'grid-cols-5 sm:grid-cols-10' : 'grid-cols-3 sm:grid-cols-5',
        )}
      >
        {shown.map((t, i) => (
          <motion.button
            key={t.id}
            type="button"
            onClick={t.run}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.03, type: 'spring', stiffness: 300, damping: 24 }}
            className={cn(
              'group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-border bg-surface px-1.5 text-center shadow-sm transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97]',
              env.compact ? 'py-2' : 'py-3',
            )}
            data-testid={`myspace-action-${t.id}`}
          >
            <span className="transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
              <ToneIcon tone={t.tone} icon={t.icon} size={env.compact ? 'sm' : 'md'} />
            </span>
            <span
              className={cn(
                'w-full truncate font-medium text-text',
                env.compact ? 'text-[10px]' : 'text-meta',
              )}
            >
              {t.label}
            </span>
          </motion.button>
        ))}
      </div>
    </nav>
  );
}

function useShareFlame() {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const share = async () => {
    setBusy(true);
    try {
      await api.share({ what: 'flame' });
      toast({
        tone: 'success',
        title: 'Streak shared to your story',
        description: 'Your connections see it for 24 hours.',
      });
    } catch (e) {
      toast({
        tone: 'danger',
        title: 'Couldn’t share your streak',
        description: (e as Error).message,
      });
    } finally {
      setBusy(false);
    }
  };
  return { share, busy };
}

// ─── For you now (social "Needs you") ───────────────────────────────────────────────────

const WORK_KINDS = /^(task|approval|meeting|project|calendar|booking)/;

export function ForYouWidget({ env }: WidgetProps) {
  const birthdays = useBirthdayItems({
    me: env.me,
    look: env.look,
    notifications: env.notifications,
    onOpenBirthday: env.openBirthday,
  });
  // Social only: work notifications (tasks, approvals, meetings) live on the Work side.
  const social = env.notifications
    ? {
        ...env.notifications,
        items: (env.notifications.items ?? []).filter((n) => !WORK_KINDS.test(n.kind)),
      }
    : null;
  const items = [
    ...birthdays.items,
    ...(env.linked ? requestItems(env.summary, env.openList) : []),
    ...notificationItems(social, {
      me: env.me,
      nameOf: (n) => ({
        name: n.actorName ?? env.directory.get(n.actorId)?.displayName ?? 'Someone',
        src: n.actorAvatarUrl,
      }),
      onOpen: env.openNotification,
    }),
  ];
  return (
    <div data-testid="myspace-for-you" id="home-attention">
      <AttentionCard items={items} loading={birthdays.loading && !env.summary} />
    </div>
  );
}

// ─── Today's Social Mission ─────────────────────────────────────────────────────────────

export function MissionWidget({ env }: WidgetProps) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  return <div ref={ref}>{near ? <MissionBody env={env} /> : <MissionShell />}</div>;
}

function MissionShell() {
  return (
    <MyCard tone="mission" icon={Rocket} title="Today’s Social Mission">
      <CardLoading rows={2} />
    </MyCard>
  );
}

function MissionBody({ env }: WidgetProps) {
  const { data, error, reload } = useStreaks();
  const missions = data?.missions ?? [];
  const done = missions.filter((m) => m.done).length;
  const open = (m: DailyMission) => {
    switch (m.open) {
      case 'status':
        return env.linked ? env.createStatus() : env.go('streaks');
      case 'compose':
        return env.linked ? env.createPost() : env.go('streaks');
      case 'feed':
        return env.showFeed('for-you');
      case 'games':
        return env.openGame(null);
      case 'daily':
        return env.openGame(null, true);
      case 'communities':
        return env.go('communities');
      case 'messages':
        return env.go('messages');
    }
  };
  return (
    <MyCard
      tone="mission"
      icon={Rocket}
      title="Today’s Social Mission"
      subtitle={
        missions.length ? `${done} of ${missions.length} done · optional, just for fun` : undefined
      }
      action={{ label: 'Rewards', run: () => env.go('streaks') }}
      testId="myspace-mission"
    >
      {error && !data ? (
        <CardError text="Missions didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading rows={2} />
      ) : !missions.length ? (
        <CardEmpty emoji="🌤️" text="No missions today. Enjoy your day!" />
      ) : (
        <>
          <Meter
            value={missions.length ? done / missions.length : 0}
            tone="mission"
            label="Missions done"
          />
          <ul className={cn('mt-3 grid gap-2', !env.compact && 'sm:grid-cols-2')}>
            {missions.map((m) => (
              <li key={m.id}>
                <button
                  onClick={() => open(m)}
                  disabled={m.done}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-start transition-[transform,background-color]',
                    m.done
                      ? 'border-success/30 bg-success/10'
                      : 'border-border hover:-translate-y-0.5 hover:bg-surface-raised',
                  )}
                >
                  <span className="text-xl" aria-hidden>
                    {m.done ? '✅' : m.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-label',
                        m.done ? 'text-text-muted line-through' : 'text-text',
                      )}
                    >
                      {m.title}
                    </span>
                    <span className="block text-meta text-text-subtle">
                      {Math.min(m.progress, m.goal)}/{m.goal} · +{m.xp} XP
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </MyCard>
  );
}

// ─── Social feed ────────────────────────────────────────────────────────────────────────

export function FeedWidget({
  env,
  tab,
  onTab,
}: WidgetProps & { tab: MySpaceFeedTab; onTab: (t: MySpaceFeedTab) => void }) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  if (!env.linked) return null;
  return (
    <div ref={ref} id="myspace-feed">
      <MyCard
        tone="feed"
        icon={Newspaper}
        title="Your feed"
        action={{ label: 'Open Feed', run: () => env.go('feed') }}
        testId="myspace-feed"
      >
        <Chips value={tab} onChange={onTab} items={MYSPACE_FEED_TABS} label="Feed" />
        <div className="mt-3">
          {near ? <FeedList env={env} tab={tab} /> : <CardLoading rows={3} />}
        </div>
      </MyCard>
    </div>
  );
}

function FeedList({ env, tab }: WidgetProps & { tab: MySpaceFeedTab }) {
  const list = usePostPages<FeedPage>(mySpaceFeedPath(POSTS, tab), feedItemsOf);
  const [limit, setLimit] = React.useState(env.compact ? 3 : 5);
  React.useEffect(() => setLimit(env.compact ? 3 : 5), [tab, env.compact]);
  if (list.loading && !list.items.length) return <CardLoading rows={3} />;
  if (!list.items.length)
    return (
      <CardEmpty
        emoji={tab === 'trending' ? '📈' : tab === 'friends' ? '🤝' : '✨'}
        text={
          tab === 'friends'
            ? 'Your friends haven’t posted yet. Say hi or share something first.'
            : tab === 'trending'
              ? 'Nothing is trending this week yet.'
              : 'Nothing here yet. Follow people or share the first post.'
        }
        action={{ label: 'Create a post', run: () => env.createPost() }}
      />
    );
  const shown = list.items.slice(0, limit);
  const more = list.items.length > limit || list.hasMore;
  return (
    <div className="flex flex-col gap-3">
      {shown.map((item) => (
        <PostCard key={item.key} item={item} handlers={env.postHandlers} />
      ))}
      {more ? (
        <Button
          variant="secondary"
          loading={list.loadingMore}
          onClick={() => {
            if (list.items.length <= limit + 5 && list.hasMore) void list.loadMore();
            setLimit((n) => n + 5);
          }}
        >
          Show more posts
        </Button>
      ) : null}
    </div>
  );
}

// ─── Social Activity Radar ──────────────────────────────────────────────────────────────

const RADAR_WHAT = {
  status: 'shared a story',
  post: 'posted',
  follow: 'followed you',
  connect: 'connected with you',
} as const;
const RADAR_SIZE = 248;
const RADAR_RADIUS = { 1: 48, 2: 82, 3: 114 } as const;
type RadarFilter = 'all' | 'active' | RadarRelation;

/**
 * Everyone around you (friends, colleagues, following, followers). People active in the last
 * 24 hours glow and pulse in their colour; quiet people stay dim. Each ring holds a set
 * number of dots; "+N" and "See everyone" open the full list with search and filters.
 */
export function RadarWidget({ env }: WidgetProps) {
  const reduce = useReducedMotion();
  const [listOpen, setListOpen] = React.useState<RadarFilter | null>(null);
  if (!env.linked) return null;
  const radar = env.extras?.radar;
  const blips = radar?.blips ?? [];
  const communities = radar?.communities ?? [];
  const people = radar?.people ?? [];
  const totals = radar?.totals;
  const animate = !reduce && env.prefs.prefs.animations !== false;
  const c = RADAR_SIZE / 2;
  const { placed, more } = radarPlacement(people);
  const open = (p: RadarPerson) =>
    p.active?.what === 'status'
      ? env.viewStatus(p.person.userId)
      : env.openProfile(p.person.userId);
  return (
    <MyCard
      tone="radar"
      icon={Radar}
      title="Social Activity Radar"
      subtitle={
        totals?.all
          ? `${totals.all} ${totals.all === 1 ? 'person' : 'people'} · ${totals.active} active today`
          : 'Everyone around you, and who’s active in the last 24 hours'
      }
      action={people.length ? { label: 'See everyone', run: () => setListOpen('all') } : null}
      testId="myspace-radar"
    >
      {env.extrasLoading && !env.extras ? (
        <CardLoading rows={3} />
      ) : !people.length && !blips.length && !communities.length ? (
        <CardEmpty
          emoji="📡"
          text="No one here yet. Connect with friends, follow people or invite colleagues and they show up on your radar."
        />
      ) : (
        <>
          {people.length ? (
            <div
              className="relative mx-auto"
              style={{ width: RADAR_SIZE, height: RADAR_SIZE }}
              data-testid="myspace-radar-map"
            >
              <svg
                viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
                className="absolute inset-0"
                aria-hidden
              >
                {[RADAR_RADIUS[3], RADAR_RADIUS[2], RADAR_RADIUS[1]].map((r) => (
                  <circle
                    key={r}
                    cx={c}
                    cy={c}
                    r={r}
                    fill="none"
                    stroke="currentColor"
                    className="text-border"
                    strokeDasharray="3 4"
                  />
                ))}
                <circle cx={c} cy={c} r={6} className="fill-[#059669]" />
              </svg>
              {animate ? (
                <span
                  aria-hidden
                  className="sc-myspace-sweep absolute inset-0 rounded-full"
                  style={{
                    background: 'conic-gradient(from 0deg, rgba(6,182,212,0.28), transparent 25%)',
                  }}
                />
              ) : null}
              {placed.map(({ p, angle }) => {
                const r = RADAR_RADIUS[p.ring];
                const color = RADAR_REL_COLORS[radarPrimaryRel(p.rels)];
                const label = p.active
                  ? `${p.person.displayName} ${RADAR_WHAT[p.active.what]} · ${ago(p.active.at)}`
                  : `${p.person.displayName} · ${p.rels.map((x) => RADAR_REL_LABELS[x]).join(', ')}`;
                return (
                  <button
                    key={p.person.userId}
                    onClick={() => open(p)}
                    className={cn(
                      'absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition hover:z-10 hover:scale-125 hover:opacity-100',
                      p.active ? 'z-[1]' : 'opacity-45 ring-2 ring-surface saturate-50',
                    )}
                    style={{
                      left: c + r * Math.cos(angle),
                      top: c + r * Math.sin(angle),
                      boxShadow: p.active ? `0 0 0 2px ${color}` : undefined,
                    }}
                    title={label}
                    aria-label={label}
                    data-active={p.active ? 'true' : undefined}
                  >
                    {p.active && animate ? (
                      <span
                        aria-hidden
                        className="sc-radar-pulse absolute inset-0 rounded-full"
                        style={{ color }}
                      />
                    ) : null}
                    <Avatar
                      name={p.person.displayName}
                      src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                      size={p.ring === 3 ? 'xs' : 'sm'}
                    />
                  </button>
                );
              })}
              {more > 0 ? (
                <button
                  onClick={() => setListOpen('all')}
                  className="absolute bottom-0 end-0 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-text shadow-sm hover:bg-surface"
                  aria-label={`See ${more} more people`}
                >
                  +{compactCount(more)}
                </button>
              ) : null}
            </div>
          ) : null}
          <ul className="mt-3 flex flex-col gap-1">
            {blips.slice(0, env.compact ? 3 : 5).map((b) => (
              <li key={b.person.userId}>
                <button
                  onClick={() =>
                    b.what === 'status'
                      ? env.viewStatus(b.person.userId)
                      : env.openProfile(b.person.userId)
                  }
                  className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start hover:bg-surface-raised"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      background:
                        RADAR_REL_COLORS[
                          radarPrimaryRel(
                            people.find((p) => p.person.userId === b.person.userId)?.rels ?? [
                              b.ring === 1 ? 'friend' : b.ring === 2 ? 'following' : 'follower',
                            ],
                          )
                        ],
                    }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-meta text-text">
                    <b className="font-semibold">
                      <PersonLink userId={b.person.userId} name={b.person.displayName} />
                    </b>{' '}
                    {RADAR_WHAT[b.what]}
                  </span>
                  <span className="text-[11px] text-text-subtle">{ago(b.at)}</span>
                </button>
              </li>
            ))}
            {communities.slice(0, 3).map((cm) => (
              <li key={cm.communityId}>
                <button
                  onClick={() => env.go('communities')}
                  className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-start hover:bg-surface-raised"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: cm.avatarColor }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-meta text-text">
                    <b className="font-semibold">{cm.name}</b> is buzzing · {cm.activeGroups} active
                    group
                    {cm.activeGroups === 1 ? '' : 's'}
                  </span>
                  <span className="text-[11px] text-text-subtle">{ago(cm.lastAt)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-subtle">
            {RADAR_RELATIONS.map((rel) => (
              <button
                key={rel}
                onClick={() => setListOpen(rel)}
                disabled={!totals?.[rel]}
                className="inline-flex items-center gap-1 rounded hover:text-text disabled:cursor-default disabled:hover:text-text-subtle"
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: RADAR_REL_COLORS[rel] }}
                />
                {RADAR_REL_LABELS[rel]}
                {totals ? (
                  <b className="font-semibold text-text-muted">{compactCount(totals[rel])}</b>
                ) : null}
              </button>
            ))}
          </p>
        </>
      )}
      <RadarPeopleDialog
        filter={listOpen}
        onFilter={setListOpen}
        people={people}
        totals={totals}
        onOpen={(p) => {
          setListOpen(null);
          open(p);
        }}
      />
    </MyCard>
  );
}

const RADAR_RELATIONS = ['friend', 'colleague', 'following', 'follower'] as const;

/** The radar as a list: everyone, active first, with search and relation filters. */
function RadarPeopleDialog({
  filter,
  onFilter,
  people,
  totals,
  onOpen,
}: {
  filter: RadarFilter | null;
  onFilter(f: RadarFilter | null): void;
  people: RadarPerson[];
  totals: MySpaceSummary['radar']['totals'] | undefined;
  onOpen(p: RadarPerson): void;
}) {
  const [q, setQ] = React.useState('');
  const needle = q.trim().toLowerCase();
  const shown = people.filter(
    (p) =>
      (filter === 'all' || filter === null
        ? true
        : filter === 'active'
          ? !!p.active
          : p.rels.includes(filter)) &&
      (!needle ||
        p.person.displayName.toLowerCase().includes(needle) ||
        p.person.handle.toLowerCase().includes(needle)),
  );
  const chips: { id: RadarFilter; label: string; n: number | undefined }[] = [
    { id: 'all', label: 'All', n: totals?.all },
    { id: 'active', label: 'Active today', n: totals?.active },
    ...RADAR_RELATIONS.map((r) => ({ id: r, label: RADAR_REL_LABELS[r], n: totals?.[r] })),
  ];
  return (
    <Dialog open={filter !== null} onOpenChange={(o) => !o && onFilter(null)}>
      <DialogContent
        title="Everyone on your radar"
        description="Active people first. Blocked people never show."
        className="max-w-lg"
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name or @ID"
          aria-label="Search people on your radar"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-text-subtle"
        />
        <div className="scroll-fade-x mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {chips.map((ch) => (
            <button
              key={ch.id}
              onClick={() => onFilter(ch.id)}
              className={cn(
                'shrink-0 rounded-full border px-2.5 py-1 text-meta',
                filter === ch.id
                  ? 'border-transparent bg-accent text-accent-fg'
                  : 'border-border text-text-muted hover:bg-surface-raised',
              )}
              aria-pressed={filter === ch.id}
            >
              {ch.label}
              {ch.n !== undefined ? ` ${compactCount(ch.n)}` : ''}
            </button>
          ))}
        </div>
        <ul
          className="mt-2 flex max-h-[55vh] flex-col gap-0.5 overflow-y-auto"
          data-testid="radar-people-list"
        >
          {shown.map((p) => (
            <li key={p.person.userId}>
              <button
                onClick={() => onOpen(p)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start hover:bg-surface-raised"
              >
                <span className={cn('relative rounded-full', !p.active && 'opacity-60')}>
                  <Avatar
                    name={p.person.displayName}
                    src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                    size="sm"
                  />
                  {p.active ? (
                    <span
                      className="absolute -bottom-0.5 -end-0.5 size-2.5 rounded-full ring-2 ring-surface"
                      style={{ background: RADAR_REL_COLORS[radarPrimaryRel(p.rels)] }}
                      aria-hidden
                    />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    <PersonLink userId={p.person.userId} name={p.person.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">
                    {p.active
                      ? `${RADAR_WHAT[p.active.what]} · ${ago(p.active.at)}`
                      : `@${p.person.handle}`}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  {p.rels.map((r) => (
                    <span
                      key={r}
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        color: RADAR_REL_COLORS[r],
                        background: `${RADAR_REL_COLORS[r]}22`,
                      }}
                    >
                      {RADAR_REL_LABELS[r].replace(/s$/, '')}
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
          {!shown.length ? (
            <li className="px-2 py-6 text-center text-meta text-text-subtle">No one matches.</li>
          ) : null}
        </ul>
        {totals && totals.all > people.length ? (
          <p className="mt-2 text-[11px] text-text-subtle">
            Showing the {people.length} most recent of {totals.all}. Search People to find anyone
            else.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

// ─── Friends & connections ──────────────────────────────────────────────────────────────

export function FriendsWidget({ env }: WidgetProps) {
  const net = useNetwork();
  const { toast } = useToast();
  const { data: suggestions } = useNet<SuggestedPerson[]>(
    env.linked ? '/v1/network/suggestions' : null,
    ['connections', 'requests', 'follows'],
  );
  if (!env.linked) return null;
  const counts = env.summary?.counts;
  const u = env.summary?.updates;
  const tiles: { k: PeopleListKind; label: string; value: number }[] = [
    { k: 'connections', label: 'Friends', value: counts?.connections ?? 0 },
    { k: 'followers', label: 'Followers', value: counts?.followers ?? 0 },
    { k: 'following', label: 'Following', value: counts?.following ?? 0 },
  ];
  const act = async (label: string, run: () => Promise<unknown>) => {
    try {
      const r = await run();
      toast({ tone: 'success', title: r === null ? `${label} queued` : `${label} sent` });
    } catch (e) {
      toast({
        tone: 'danger',
        title: `Couldn’t ${label.toLowerCase()}`,
        description: (e as Error).message,
      });
    }
  };
  const requests = u?.requests.count ?? 0;
  return (
    <MyCard
      tone="friends"
      icon={Heart}
      title="Friends & connections"
      count={requests || null}
      action={{ label: 'People', run: () => env.go('people') }}
      testId="myspace-friends"
    >
      <div className="grid grid-cols-3 gap-2">
        {tiles.map((t) => (
          <button
            key={t.k}
            onClick={() => env.openList(t.k)}
            className="rounded-xl bg-surface-sunken/50 px-2 py-2.5 text-center transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-surface-raised"
          >
            <span className="block font-display text-h3 font-semibold text-text">
              <CountUp value={t.value} />
            </span>
            <span className="block truncate text-[11px] text-text-subtle">{t.label}</span>
          </button>
        ))}
      </div>
      {requests ? (
        <button
          onClick={() => env.openList('requests')}
          className="mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-white shadow-sm transition-transform hover:-translate-y-0.5"
          style={{ backgroundImage: gradientOf('friends', 90) }}
        >
          <PeopleStack people={u!.requests.people} />
          <span className="min-w-0 flex-1 truncate text-label font-semibold">
            {requests} pending request{requests === 1 ? '' : 's'}
          </span>
          <span className="text-meta font-semibold">Review</span>
        </button>
      ) : null}
      {u?.newFollowers.count || u?.newConnections.count ? (
        <div className="mt-3 flex flex-col gap-1.5">
          {u.newConnections.count ? (
            <PeopleLine
              label={`${u.newConnections.count} new friend${u.newConnections.count === 1 ? '' : 's'} this week`}
              people={u.newConnections.people}
              onClick={() => env.openList('connections')}
            />
          ) : null}
          {u.newFollowers.count ? (
            <PeopleLine
              label={`${u.newFollowers.count} new follower${u.newFollowers.count === 1 ? '' : 's'} this week`}
              people={u.newFollowers.people}
              onClick={() => env.openList('followers')}
            />
          ) : null}
        </div>
      ) : null}
      {suggestions?.length ? (
        <div className="mt-4">
          <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-subtle">
            Suggested for you
          </h3>
          <ul className="flex flex-col gap-2">
            {suggestions.slice(0, env.compact ? 2 : 3).map((s) => (
              <li key={s.person.userId} className="flex items-center gap-2.5">
                <button
                  onClick={() => env.openProfile(s.person.userId)}
                  className="shrink-0 rounded-full"
                >
                  <Avatar
                    name={s.person.displayName}
                    src={s.person.avatarUrl ? toApiUrl(s.person.avatarUrl) : null}
                    size="md"
                    userId={s.person.userId}
                  />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-medium text-text">
                    <PersonLink userId={s.person.userId} name={s.person.displayName} />
                  </span>
                  <span className="block truncate text-meta text-text-subtle">{s.reason}</span>
                </span>
                {s.relationship.canRequest ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void act('Request', () =>
                        net.act({
                          method: 'POST',
                          path: '/v1/network/requests',
                          body: {
                            clientActionId: newActionId(),
                            toUserId: s.person.userId,
                            circle: 'friends',
                            message: '',
                          },
                          label: `Connect with ${s.person.displayName}`,
                          scopes: ['requests', 'connections'],
                        }),
                      )
                    }
                  >
                    <UserPlus /> Add
                  </Button>
                ) : s.relationship.canFollow &&
                  !s.relationship.following &&
                  !s.relationship.followRequested ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void act('Follow', () =>
                        net.act({
                          method: 'PUT',
                          path: `/v1/network/follows/user/${s.person.userId}`,
                          label: `Follow ${s.person.displayName}`,
                          scopes: ['follows'],
                        }),
                      )
                    }
                  >
                    Follow
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </MyCard>
  );
}

function PeopleStack({
  people,
}: {
  people: { userId: string; displayName: string; avatarUrl?: string | null }[];
}) {
  return (
    <AvatarStack
      people={people.map((p) => ({
        id: p.userId,
        name: p.displayName,
        src: p.avatarUrl ? toApiUrl(p.avatarUrl) : null,
      }))}
    />
  );
}

function PeopleLine({
  label,
  people,
  onClick,
}: {
  label: string;
  people: { userId: string; displayName: string; avatarUrl: string | null }[];
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-1 py-1 text-start hover:bg-surface-raised"
    >
      <PeopleStack people={people} />
      <span className="truncate text-meta text-text-muted">{label}</span>
    </button>
  );
}

// ─── Messages preview ───────────────────────────────────────────────────────────────────

export function MessagesWidget({ env }: WidgetProps) {
  const [filter, setFilter] = React.useState<'recent' | 'unread' | 'groups'>('recent');
  const chats = env.conversations
    .filter((c) => !c.kind.startsWith('channel') && !c.archivedAt)
    .filter((c) =>
      filter === 'unread'
        ? (env.unread.get(c.conversationId) ?? 0) > 0
        : filter === 'groups'
          ? c.kind === 'group'
          : true,
    )
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''))
    .slice(0, env.compact ? 4 : 6);
  const unreadTotal = env.conversations.reduce(
    (n, c) => n + (env.unread.get(c.conversationId) ?? 0),
    0,
  );
  return (
    <MyCard
      tone="messages"
      icon={MessagesSquare}
      title="Messages"
      count={unreadTotal || null}
      action={{ label: 'All chats', run: () => env.go('messages') }}
      testId="myspace-messages"
    >
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Chips
            value={filter}
            onChange={setFilter}
            label="Chats"
            items={[
              { id: 'recent', label: 'Recent' },
              { id: 'unread', label: 'Unread' },
              { id: 'groups', label: 'Groups' },
            ]}
          />
        </div>
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label="New conversation"
          onClick={env.newConversation}
        >
          <Plus />
        </Button>
      </div>
      {!chats.length ? (
        <div className="mt-3">
          <CardEmpty
            emoji="💬"
            text={filter === 'unread' ? 'You’re all caught up.' : 'No conversations yet.'}
            action={{ label: 'Start a chat', run: env.newConversation }}
          />
        </div>
      ) : (
        <ul className="mt-2 flex flex-col">
          {chats.map((c) => {
            const n = env.unread.get(c.conversationId) ?? 0;
            const other = c.kind === 'dm' ? c.memberIds.find((id) => id !== env.me) : undefined;
            const title = conversationTitle(c, env.me, env.directory);
            const photo = other ? env.directory.get(other)?.avatarUrl : null;
            return (
              <li key={c.conversationId}>
                <button
                  onClick={() => env.openConversation(c.conversationId)}
                  className="flex w-full items-center gap-3 rounded-xl px-1.5 py-2 text-start transition-colors hover:bg-surface-raised"
                >
                  <Avatar
                    name={title}
                    src={photo ? toApiUrl(photo) : null}
                    size="md"
                    userId={other}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-label',
                        n ? 'font-semibold text-text' : 'text-text',
                      )}
                    >
                      {title}
                    </span>
                    <span className="flex items-center gap-1 truncate text-meta text-text-subtle">
                      {c.kind === 'group' ? (
                        <Users className="size-3" aria-hidden />
                      ) : c.kind === 'dm' ? null : (
                        <Lock className="size-3" aria-hidden />
                      )}
                      {c.kind === 'group' ? `${c.memberIds.length} members` : null}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <span className="text-[11px] text-text-subtle">{ago(c.lastMessageAt)}</span>
                    {n ? (
                      <span
                        className="grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-bold text-white"
                        style={{ backgroundImage: gradientOf('messages', 90) }}
                      >
                        {n > 99 ? '99+' : n}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </MyCard>
  );
}

// ─── Games & challenges ─────────────────────────────────────────────────────────────────

export function GamesWidget({ env }: WidgetProps) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  return (
    <div ref={ref}>
      {near ? (
        <GamesBody env={env} />
      ) : (
        <MyCard tone="games" icon={Gamepad2} title="Games & challenges">
          <CardLoading rows={3} />
        </MyCard>
      )}
    </div>
  );
}

function GamesBody({ env }: WidgetProps) {
  const { hub, error, reload } = useGamesHub();
  const byId = new Map((hub?.games ?? []).map((g) => [g.id, g]));
  const waiting = (hub?.rooms ?? []).filter((r) => r.status === 'lobby' || r.status === 'active');
  return (
    <MyCard
      tone="games"
      icon={Gamepad2}
      title="Games & challenges"
      count={waiting.length || null}
      action={{ label: 'Games', run: () => env.openGame(null) }}
      testId="myspace-games"
    >
      {error && !hub ? (
        <CardError text="Games didn’t load." retry={() => void reload()} />
      ) : !hub ? (
        <CardLoading rows={3} />
      ) : !hub.settings.enabled ? (
        <CardEmpty emoji="🎮" text="Games are switched off for your workspace." />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Points this week" value={hub.me.pointsThisWeek} />
            <Stat
              label="Your rank"
              value={hub.me.rankThisWeek ?? 0}
              prefix={hub.me.rankThisWeek ? '#' : ''}
              empty="–"
            />
            <Stat label="Wins" value={hub.me.wins} />
          </div>
          <NonRedeemable className="mt-2" />
          <h3 className="mb-2 mt-4 flex items-center gap-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
            Daily challenges{' '}
            {hub.daily.streak ? (
              <span className="normal-case">· 🔥 {hub.daily.streak} day streak</span>
            ) : null}
          </h3>
          <ul className="grid grid-cols-1 gap-2">
            {hub.daily.games.slice(0, env.compact ? 2 : 3).map((d) => {
              const g = byId.get(d.game);
              if (!g) return null;
              return (
                <li key={d.game}>
                  <button
                    onClick={() => env.openGame(g.id, !d.done)}
                    className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2 text-start transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-surface-raised"
                  >
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-xl text-lg shadow-sm"
                      style={{
                        background: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})`,
                      }}
                      aria-hidden
                    >
                      {g.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-medium text-text">
                        {g.title}
                      </span>
                      <span className="block truncate text-meta text-text-subtle">
                        {d.done
                          ? `Done · ${d.score ?? 0} points${d.rank ? ` · #${d.rank} of ${d.players}` : ''}`
                          : `${d.players} played today`}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-1 text-meta font-semibold',
                        d.done ? 'bg-success/15 text-success' : 'bg-accent text-accent-fg',
                      )}
                    >
                      {d.done ? 'Done' : 'Play'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {waiting.length ? (
            <button
              onClick={() => env.openGame(null)}
              className="mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-white"
              style={{ backgroundImage: gradientOf('games', 90) }}
            >
              <Swords className="size-4" />
              <span className="flex-1 text-label font-semibold">
                {waiting.length} game room{waiting.length === 1 ? '' : 's'} waiting for you
              </span>
            </button>
          ) : null}
          {hub.top.length ? (
            <div className="mt-3">
              <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wide text-text-subtle">
                Leaderboard this week
              </h3>
              <ol className="flex flex-col gap-1">
                {hub.top.slice(0, 3).map((r, i) => (
                  <li key={r.id} className="flex items-center gap-2 text-meta">
                    <span aria-hidden>{['🥇', '🥈', '🥉'][i]}</span>
                    <span className="min-w-0 flex-1 truncate text-text">{r.name ?? 'Player'}</span>
                    <span className="tabular-nums text-text-muted">{compactCount(r.points)}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

function Stat({
  label,
  value,
  prefix = '',
  empty,
}: {
  label: string;
  value: number;
  prefix?: string;
  empty?: string;
}) {
  return (
    <div className="rounded-xl bg-surface-sunken/50 px-1 py-2">
      <span className="block font-display text-h3 font-semibold text-text">
        {empty && !value ? (
          empty
        ) : (
          <>
            {prefix}
            <CountUp value={value} />
          </>
        )}
      </span>
      <span className="block truncate text-[11px] text-text-subtle">{label}</span>
    </div>
  );
}

// ─── Streak Centre ──────────────────────────────────────────────────────────────────────

export function StreaksWidget({ env }: WidgetProps) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  return (
    <div ref={ref}>
      {near ? (
        <StreaksBody env={env} />
      ) : (
        <MyCard tone="streaks" icon={Flame} title="Streak Centre">
          <CardLoading rows={2} />
        </MyCard>
      )}
    </div>
  );
}

function StreaksBody({ env }: WidgetProps) {
  const { data, error, reload } = useStreaks();
  const { share, busy } = useShareFlame();
  const reduce = useReducedMotion();
  const animate = !reduce && env.prefs.prefs.animations !== false;
  return (
    <MyCard
      tone="streaks"
      icon={Flame}
      title="Streak Centre"
      action={{ label: 'Manage', run: () => env.go('streaks') }}
      testId="myspace-streaks"
    >
      {error && !data ? (
        <CardError text="Streaks didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading rows={2} />
      ) : (
        <>
          <div
            className="relative flex items-center gap-3 overflow-hidden rounded-2xl px-4 py-3 text-white"
            style={{ backgroundImage: gradientOf('streaks') }}
          >
            <motion.span
              className="text-4xl"
              aria-hidden
              animate={
                animate && data.flame > 0 ? { scale: [1, 1.12, 1], rotate: [0, -4, 0] } : undefined
              }
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            >
              🔥
            </motion.span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-2xl font-bold leading-none">
                <CountUp value={data.flame} />
              </p>
              <p className="text-meta text-white/85">
                Level {data.xp.level} {data.xp.tier.emoji} {data.xp.tier.title} ·{' '}
                {compactCount(data.xp.total)} XP
              </p>
            </div>
            {data.flame > 0 && env.linked ? (
              <button
                onClick={() => void share()}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1.5 text-meta font-semibold transition hover:bg-white/30 disabled:opacity-60"
              >
                <Share2 className="size-3.5" /> Share
              </button>
            ) : null}
          </div>
          {data.xp.nextLevel ? (
            <div className="mt-3">
              <Meter
                value={
                  (data.xp.total - data.xp.levelStart) /
                  Math.max(1, data.xp.nextLevel - data.xp.levelStart)
                }
                tone="streaks"
                label="Progress to the next level"
              />
              <p className="mt-1 text-[11px] text-text-subtle">
                {compactCount(data.xp.nextLevel - data.xp.total)} XP to level {data.xp.level + 1}
              </p>
            </div>
          ) : null}
          <NonRedeemable about="all" className="mt-2" />
          <ul className={cn('mt-3 grid gap-2', env.compact ? 'grid-cols-3' : 'grid-cols-2')}>
            {data.streaks.map((s) => (
              <li key={s.kind}>
                <button
                  onClick={() => env.go('streaks')}
                  className="flex w-full items-center gap-2 rounded-xl border border-border px-2.5 py-2 text-start transition-colors hover:bg-surface-raised"
                  title={s.rule}
                >
                  <span className="text-lg" aria-hidden>
                    {s.emoji}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-meta text-text-muted">{s.title}</span>
                    <span className="block text-label font-semibold text-text">
                      {s.current} day{s.current === 1 ? '' : 's'}
                      {s.status === 'at_risk' ? (
                        <span className="ms-1 text-warning">· today!</span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {data.friends.length ? (
            <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
              <Heart className="size-3.5 text-[#EF4444]" /> Friendship streaks:{' '}
              {data.friends
                .slice(0, 3)
                .map((f) => `${f.name.split(' ')[0]} ${f.current}🔥`)
                .join(' · ')}
            </p>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Avatar Studio ──────────────────────────────────────────────────────────────────────

export function AvatarWidget({ env }: WidgetProps) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  return (
    <div ref={ref}>
      {near ? (
        <AvatarBody env={env} />
      ) : (
        <MyCard tone="avatar" icon={Smile} title="3D Avatar Studio">
          <CardLoading rows={2} />
        </MyCard>
      )}
    </div>
  );
}

function AvatarBody({ env }: WidgetProps) {
  const { data, error, reload } = useAvatarStudio();
  return (
    <MyCard
      tone="avatar"
      icon={Smile}
      title="3D Avatar Studio"
      action={{ label: 'Open studio', run: () => env.go('avatar') }}
      testId="myspace-avatar"
    >
      {error && !data ? (
        <CardError text="Your avatar didn’t load." retry={() => void reload()} />
      ) : !data ? (
        <CardLoading rows={2} />
      ) : data.avatar ? (
        <div className="flex items-center gap-4">
          <div
            className="shrink-0 rounded-3xl p-1"
            style={{ backgroundImage: gradientOf('avatar') }}
          >
            <AvatarImage
              spec={data.avatar}
              size={env.compact ? 72 : 96}
              alt="Your avatar"
              className="rounded-[20px] bg-white"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-label font-semibold text-text">Your avatar</p>
            <p className="text-meta text-text-subtle">
              {data.looks.length} saved look{data.looks.length === 1 ? '' : 's'}
              {data.usedAsPhoto ? ' · your profile picture' : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => env.go('avatar')}>
                <Palette /> Change outfit
              </Button>
              <Button size="sm" variant="secondary" onClick={() => env.go('messages')}>
                Send a sticker
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <CardEmpty
          emoji="🧑‍🎨"
          text="Make your own avatar: face, hair, outfits, accessories and 16 chat stickers."
          action={{ label: 'Create my avatar', run: () => env.go('avatar') }}
        />
      )}
    </MyCard>
  );
}

// ─── Communities ────────────────────────────────────────────────────────────────────────

export function CommunitiesWidget({ env }: WidgetProps) {
  const net = useNetwork();
  const { toast } = useToast();
  const { data: mine, loading } = useNet<Community[]>(
    env.linked ? '/v1/network/communities' : null,
    ['communities'],
  );
  if (!env.linked) return null;
  const busy = new Map((env.extras?.radar.communities ?? []).map((c) => [c.communityId, c]));
  const joined = (mine ?? []).filter((c) => c.myStatus === 'member');
  const ordered = [...joined].sort((a, b) =>
    (busy.get(b.communityId)?.lastAt ?? '').localeCompare(busy.get(a.communityId)?.lastAt ?? ''),
  );
  const suggested = (env.extras?.communities ?? []).filter(
    (c) => !joined.some((j) => j.communityId === c.communityId),
  );
  const join = async (id: string, name: string) => {
    try {
      await net.act({
        method: 'POST',
        path: `/v1/network/communities/${id}/join`,
        label: `Join ${name}`,
        scopes: ['communities'],
      });
      toast({ tone: 'success', title: `You asked to join ${name}` });
    } catch (e) {
      toast({ tone: 'danger', title: `Couldn’t join ${name}`, description: (e as Error).message });
    }
  };
  return (
    <MyCard
      tone="communities"
      icon={Users}
      title="Communities"
      action={{ label: 'All', run: () => env.go('communities') }}
      testId="myspace-communities"
    >
      {loading && !mine ? (
        <CardLoading rows={2} />
      ) : (
        <>
          {ordered.length ? (
            <ul className="flex flex-col gap-1">
              {ordered.slice(0, env.compact ? 3 : 4).map((c) => {
                const b = busy.get(c.communityId);
                return (
                  <li key={c.communityId}>
                    <button
                      onClick={() => env.go('communities')}
                      className="flex w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-raised"
                    >
                      <span
                        className="grid size-9 shrink-0 place-items-center rounded-xl text-label font-bold text-white"
                        style={{ background: c.avatarColor }}
                        aria-hidden
                      >
                        {c.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label font-medium text-text">
                          {c.name}
                        </span>
                        <span className="block truncate text-meta text-text-subtle">
                          {compactCount(c.memberCount)} members
                          {b ? ` · ${b.activeGroups} active now` : ''}
                        </span>
                      </span>
                      {b ? (
                        <span
                          className="size-2 rounded-full bg-success"
                          role="img"
                          aria-label="Active now"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <CardEmpty
              emoji="👥"
              text="You haven’t joined a community yet."
              action={{ label: 'Find communities', run: () => env.go('communities') }}
            />
          )}
          {suggested.length ? (
            <div className="mt-3">
              <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-subtle">
                Popular communities
              </h3>
              <ul className="flex flex-col gap-2">
                {suggested.slice(0, env.compact ? 2 : 3).map((c) => (
                  <li key={c.communityId} className="flex items-center gap-3">
                    <span
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-meta font-bold text-white"
                      style={{ background: c.avatarColor }}
                      aria-hidden
                    >
                      {c.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">{c.name}</span>
                      <span className="block truncate text-meta text-text-subtle">
                        {compactCount(c.memberCount)} members
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void join(c.communityId, c.name)}
                    >
                      Join
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Discover & explore ─────────────────────────────────────────────────────────────────

export function DiscoverWidget({ env }: WidgetProps) {
  if (!env.linked) return null;
  const tags = env.extras?.trending ?? [];
  const shortcuts: { label: string; icon: LucideIcon; tone: MySpaceTone; run: () => void }[] = [
    { label: 'Trending posts', icon: Zap, tone: 'discover', run: () => env.showFeed('trending') },
    {
      label: 'Popular videos',
      icon: Clapperboard,
      tone: 'feed',
      run: () => env.showFeed('videos'),
    },
    {
      label: 'Discussions',
      icon: MessagesSquare,
      tone: 'messages',
      run: () => env.showFeed('discussions'),
    },
    { label: 'New people', icon: Compass, tone: 'friends', run: () => env.go('people') },
    { label: 'New challenges', icon: Swords, tone: 'games', run: () => env.openGame(null) },
    {
      label: 'Celebrations',
      icon: CalendarHeart,
      tone: 'events',
      run: () => env.go('celebrations'),
    },
  ];
  return (
    <MyCard tone="discover" icon={Compass} title="Discover" testId="myspace-discover">
      <div className="grid grid-cols-2 gap-2">
        {shortcuts.map((s) => (
          <button
            key={s.label}
            onClick={s.run}
            className="flex items-center gap-2 rounded-xl border border-border px-2.5 py-2 text-start transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-surface-raised"
          >
            <ToneIcon tone={s.tone} icon={s.icon} size="sm" />
            <span className="truncate text-meta font-medium text-text">{s.label}</span>
          </button>
        ))}
      </div>
      {tags.length ? (
        <div className="mt-3">
          <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-subtle">
            Trending topics
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tags.slice(0, env.compact ? 5 : 8).map((t, i) => (
              <button
                key={t.tag}
                onClick={() => env.openTag(t.tag)}
                className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-meta text-text transition-colors hover:bg-surface-raised"
              >
                {i < 3 ? <span aria-hidden>🔥</span> : <Hash className="size-3 text-text-subtle" />}
                {t.tag}
                <span className="text-text-subtle">· {t.posts}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </MyCard>
  );
}

// ─── Achievements & rewards ─────────────────────────────────────────────────────────────

export function AchievementsWidget({ env }: WidgetProps) {
  const { ref, near } = useNearScreen<HTMLDivElement>();
  return <div ref={ref}>{near ? <AchievementsBody env={env} /> : null}</div>;
}

function AchievementsBody({ env }: WidgetProps) {
  const { data } = useStreaks();
  const profile = env.look.profile.data;
  const strength = profile ? profileStrength(profile) : null;
  const badges = [...(data?.badges ?? [])].sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  return (
    <MyCard
      tone="achievements"
      icon={Trophy}
      title="Achievements & rewards"
      count={badges.length || null}
      action={{ label: 'Rewards', run: () => env.go('streaks') }}
      testId="myspace-achievements"
    >
      {strength ? (
        <button
          onClick={() => env.go('profile')}
          className="mb-3 flex w-full items-center gap-3 rounded-xl bg-surface-sunken/50 px-3 py-2 text-start hover:bg-surface-raised"
        >
          <span className="text-xl" aria-hidden>
            {strength.score >= 100 ? '🏅' : '🧩'}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-label font-medium text-text">
              Profile {strength.score}% complete
            </span>
            <span className="mt-1 block">
              <Meter value={strength.score / 100} tone="achievements" label="Profile completion" />
            </span>
            {strength.missing[0] ? (
              <span className="mt-1 block truncate text-[11px] text-text-subtle">
                Next: {strength.missing[0].label}
              </span>
            ) : null}
          </span>
        </button>
      ) : null}
      {!data ? (
        <CardLoading rows={1} />
      ) : badges.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {badges.slice(0, env.compact ? 3 : 6).map((b) => (
            <li
              key={b.id}
              className="flex flex-col items-center gap-1 rounded-xl border border-border px-1 py-2 text-center"
              title={b.description}
            >
              <span
                className="grid size-10 place-items-center rounded-full text-xl shadow-sm"
                style={{ background: `${b.color}26` }}
                aria-hidden
              >
                {b.emoji}
              </span>
              <span className="line-clamp-2 text-[11px] font-medium text-text">{b.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <CardEmpty
          emoji="🏆"
          text="Badges appear as you keep streaks, play games and share. Your first one is close!"
        />
      )}
      {data ? (
        <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
          <Sparkles className="size-3.5 text-[#D97706]" /> Level {data.xp.level}{' '}
          {data.xp.tier.title} ·{' '}
          {data.bestWinRun ? `best win run ${data.bestWinRun}` : 'keep going'}
        </p>
      ) : null}
    </MyCard>
  );
}

// ─── Social Insights (owner only: it is always your own) ────────────────────────────────

export function InsightsWidget({ env }: WidgetProps) {
  const reduce = useReducedMotion();
  if (!env.linked) return null;
  const g = env.summary?.growth;
  const c = env.summary?.counts;
  const max = Math.max(1, ...(g?.daily ?? [0]));
  const trend = (now: number, before: number) =>
    before ? Math.round(((now - before) / before) * 100) : now ? 100 : 0;
  const rows = g
    ? [
        {
          label: 'New followers',
          value: g.followersGained,
          delta: trend(g.followersGained, g.followersGainedBefore),
        },
        {
          label: 'Profile visits',
          value: g.profileViews,
          delta: trend(g.profileViews, g.profileViewsBefore),
        },
        {
          label: 'Likes, comments, shares',
          value: g.engagements,
          delta: trend(g.engagements, g.engagementsBefore),
        },
      ]
    : [];
  return (
    <MyCard
      tone="insights"
      icon={BarChart3}
      title="Social Insights"
      subtitle="Only you can see this"
      action={{ label: 'Full report', run: () => env.go('insights') }}
      testId="myspace-insights"
    >
      {!g ? (
        <CardEmpty
          emoji="📈"
          text={
            c
              ? `${c.postsThisWeek} posts this week. Numbers appear once people react to what you share.`
              : 'Share a post or story to start seeing your numbers.'
          }
          action={{ label: 'Open Insights', run: () => env.go('insights') }}
        />
      ) : (
        <>
          <div
            className="flex h-16 items-end gap-1.5"
            aria-label="New followers, last 7 days"
            role="img"
          >
            {g.daily.map((v, i) => (
              <motion.span
                key={i}
                className="flex-1 rounded-t-md"
                style={{ backgroundImage: gradientOf('insights', 0) }}
                initial={reduce ? false : { height: 0 }}
                animate={{ height: `${Math.max(6, (v / max) * 100)}%` }}
                transition={{ delay: i * 0.05, duration: 0.5 }}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-col gap-1.5">
            {rows.map((r) => (
              <li key={r.label} className="flex items-center gap-2 text-meta">
                <span className="min-w-0 flex-1 truncate text-text-muted">{r.label}</span>
                <span className="font-semibold tabular-nums text-text">
                  {compactCount(r.value)}
                </span>
                <span
                  className={cn(
                    'w-12 text-end tabular-nums',
                    r.delta >= 0 ? 'text-success' : 'text-danger',
                  )}
                >
                  {r.delta >= 0 ? '▲' : '▼'} {Math.abs(r.delta)}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </MyCard>
  );
}

// ─── Social Circles (your story groups) ─────────────────────────────────────────────────

export function CirclesWidget({ env }: WidgetProps) {
  const { data: lists, loading } = useNet<StatusList[]>(
    env.linked ? '/v1/network/status-lists' : null,
    ['statusLists'],
  );
  if (!env.linked) return null;
  const have = new Set((lists ?? []).map((l) => l.name.toLowerCase()));
  const templates = MYSPACE_CIRCLE_TEMPLATES.filter((t) => !have.has(t.name.toLowerCase()));
  return (
    <MyCard
      tone="circles"
      icon={Heart}
      title="Social Circles"
      subtitle="Private groups for your stories and people"
      action={{ label: 'Manage', run: () => env.manageCircles() }}
      testId="myspace-circles"
    >
      {loading && !lists ? (
        <CardLoading rows={2} />
      ) : (
        <>
          {(lists ?? []).length ? (
            <ul className="flex flex-col gap-1.5">
              {lists!.map((l) => (
                <li key={l.listId}>
                  <button
                    onClick={() => env.manageCircles()}
                    className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-raised"
                  >
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-sunken text-lg"
                      aria-hidden
                    >
                      {l.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-medium text-text">
                        {l.name}
                      </span>
                      <span className="block text-meta text-text-subtle">
                        {l.members.length} {l.members.length === 1 ? 'person' : 'people'}
                      </span>
                    </span>
                    <PeopleStack people={l.members} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-1 text-meta text-text-muted">
              Group your people, then share a story with just them. Circles are private to you.
            </p>
          )}
          {templates.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {templates.map((t) => (
                <button
                  key={t.name}
                  onClick={() => env.manageCircles(t)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-1 text-meta text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
                >
                  <Plus className="size-3" /> {t.emoji} {t.name}
                </button>
              ))}
            </div>
          ) : null}
        </>
      )}
    </MyCard>
  );
}

// ─── Memory Lane ────────────────────────────────────────────────────────────────────────

export function MemoriesWidget({ env }: WidgetProps) {
  if (!env.linked) return null;
  const items = env.extras?.memories ?? [];
  return (
    <MyCard
      tone="memories"
      icon={History}
      title="Memory Lane"
      subtitle="On this day"
      testId="myspace-memories"
    >
      {env.extrasLoading && !env.extras ? (
        <CardLoading rows={2} />
      ) : !items.length ? (
        <CardEmpty
          emoji="🕰️"
          text="No memories from this day yet. What you share today comes back here next year."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.slice(0, env.compact ? 3 : 5).map((m) => (
            <li key={m.key}>
              <button
                onClick={() =>
                  m.kind === 'post'
                    ? env.openPost(m.refId)
                    : m.kind === 'connection'
                      ? env.openProfile(m.refId)
                      : env.go('communities')
                }
                className="flex w-full items-center gap-3 rounded-xl p-2 text-start transition-colors hover:bg-surface-raised"
                style={{
                  backgroundImage: 'linear-gradient(90deg, rgba(147,51,234,0.08), transparent)',
                }}
              >
                {m.person ? (
                  <Avatar
                    profileId={m.person.userId}
                    name={m.person.displayName}
                    src={m.person.avatarUrl ? toApiUrl(m.person.avatarUrl) : null}
                    size="md"
                  />
                ) : (
                  <span
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-sunken text-lg"
                    aria-hidden
                  >
                    {m.kind === 'post' ? '📝' : '👥'}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#9333EA]">
                    {m.when}
                  </span>
                  <span className="block truncate text-label text-text">{m.title}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </MyCard>
  );
}

// ─── Social Calendar: birthdays and events ──────────────────────────────────────────────

export function EventsWidget({ env }: WidgetProps) {
  const birthdays = useBirthdayItems({
    me: env.me,
    look: env.look,
    notifications: env.notifications,
    onOpenBirthday: env.openBirthday,
  });
  type Row = {
    key: string;
    at: number;
    emoji: string;
    title: string;
    when: string;
    run: () => void;
  };
  const day = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
  const rows: Row[] = [
    ...birthdays.soon.map((b) => ({
      key: `b:${b.userId}`,
      at: Date.now() + b.daysUntil * 86_400_000,
      emoji: '🎂',
      title: `${b.displayName}’s birthday`,
      when: day(b.daysUntil),
      run: () => env.openBirthday(b.userId),
    })),
    ...(env.extras?.events ?? []).map((e) => ({
      key: e.key,
      at: Date.parse(e.startsAt),
      emoji: '🎉',
      title: e.title,
      when: `${new Date(e.startsAt).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${new Date(e.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${e.where ? ` · ${e.where}` : ''}`,
      run: () => env.openPost(e.postId),
    })),
  ].sort((a, b) => a.at - b.at);
  return (
    <MyCard
      tone="events"
      icon={CalendarHeart}
      title="Social Calendar"
      subtitle="Birthdays and events from your people"
      action={{ label: 'All', run: () => env.go('celebrations') }}
      testId="myspace-events"
    >
      {birthdays.loading && env.extrasLoading ? (
        <CardLoading rows={2} />
      ) : !rows.length ? (
        <CardEmpty
          emoji="📅"
          text="Nothing coming up. Post an event and your people will see it here."
          action={
            env.linked
              ? { label: 'Create an event', run: () => env.createPost('event') }
              : undefined
          }
        />
      ) : (
        <ul className="flex flex-col gap-1.5">
          {rows.slice(0, env.compact ? 4 : 6).map((r) => (
            <li key={r.key}>
              <button
                onClick={r.run}
                className="flex w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-start hover:bg-surface-raised"
              >
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-sunken text-lg"
                  aria-hidden
                >
                  {r.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{r.title}</span>
                  <span className="block truncate text-meta text-text-subtle">{r.when}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </MyCard>
  );
}
