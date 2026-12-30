'use client';
import * as React from 'react';
import { sectionState } from '@sampledge/contracts';
import { useMyEntitlements } from '../plans/usage';
import { JourneyWidget } from '../journey/widget';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Eye,
  EyeOff,
  MessagesSquare,
  Pin,
  PinOff,
  Search,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useMotionPreference } from '../preferences';
import {
  MYSPACE_FEED_TABS,
  MYSPACE_PINNED_MAX,
  MYSPACE_TAGLINE,
  MYSPACE_WIDGETS,
  moveMySpaceWidget,
  mySpaceOrder,
  type Conversation,
  type MyNetworkProfile,
  type MySpaceFeedTab,
  type MySpaceSlot,
  type MySpaceWidgetId,
  type Notification,
  type PostFormat,
  type StatusFeed,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useNet, useStatusFeed } from '@/lib/network';
import type { NotificationsApi } from '@/lib/notifications';
import { useMySpacePrefs, useMySpaceSummary } from '@/lib/myspace';
import type { ModuleId } from '../workspace/modules';
import { useProfileViewer } from '../profile/profile-viewer';
import { HeroButton, MoodHero, moodVars, useHomeLook } from '../home/mood-hero';
import { useHomeSummary, type PeopleListKind } from '../home/social-overview';
import { StatusComposer, StatusViewer, onOpenStatus } from '../network/status';
import { MyStatusDialog } from '../network/status-duration';
import { StatusGroupsDialog } from '../network/status-extras';
import { usePostsUi } from '../posts/feed-screen';
import { FeatureHelp } from '../feature-help';
import { gradientOf } from './parts';
import {
  AchievementsWidget,
  ActionsWidget,
  AvatarWidget,
  CirclesWidget,
  CommunitiesWidget,
  DiscoverWidget,
  EventsWidget,
  FeedWidget,
  ForYouWidget,
  FriendsWidget,
  GamesWidget,
  InsightsWidget,
  MemoriesWidget,
  MessagesWidget,
  MissionWidget,
  StoriesWidget,
  StreaksWidget,
  type MySpaceEnv,
} from './widgets';
import { ActivityRadar } from './radar';
import { RankCard } from '../rankings/rank-card';

export interface MySpaceProps {
  me: string;
  /** Signed in with the SampConnect Network identity (full MySpace). */
  network: boolean;
  conversations: Conversation[];
  unread: Map<string, number>;
  directory: Map<string, DirectoryEntry>;
  notifications: NotificationsApi | null;
  onOpenModule(id: ModuleId): void;
  onOpenList(kind: PeopleListKind): void;
  onMessage(userId: string): void;
  onOpenConversation(id: string): void;
  onNewConversation(): void;
  onOpenBirthday(userId: string): void;
  onOpenNotification(n: Notification): void;
  onOpenGame(gameId: string | null, daily?: boolean): void;
  onOpenPost(postId: string): void;
  onOpenTag(tag: string): void;
  onSearch(): void;
  /** Joins SampConnect Network (work accounts that haven't yet). */
  onJoinNetwork?(): void;
}

/**
 * MySpace (docs/home.md → MySpace): the Connect side's social dashboard. "Your People. Your
 * Moments. Your World." Stories, quick actions, the feed, friends, messages, games, streaks,
 * avatar, communities, discover, achievements, insights, circles, memories and the social
 * calendar, every one backed by the real module it shows. No work items (tasks, approvals,
 * meetings, admin) here: those live on the Work side. Customise MySpace saves the layout to
 * the account (synced to every device).
 */
/** MySpace widgets that belong to a menu section. */
const SLOT_SECTION: Record<string, string> = {
  feed: 'feed',
  games: 'games',
  streaks: 'streaks',
  journey: 'journey',
  avatar: 'avatar',
  communities: 'communities',
  insights: 'insights',
  friends: 'people',
};

export function MySpaceScreen(p: MySpaceProps) {
  const look = useHomeLook();
  const prefs = useMySpacePrefs(look);
  const { data: summary } = useHomeSummary(p.network);
  const linked = p.network && (summary?.linked ?? true);
  const extras = useMySpaceSummary(linked);
  const viewer = useProfileViewer();
  const [customise, setCustomise] = React.useState(false);
  const [feedTab, setFeedTab] = React.useState<MySpaceFeedTab>(prefs.prefs.feedTab ?? 'for-you');
  React.useEffect(() => {
    if (prefs.prefs.feedTab) setFeedTab(prefs.prefs.feedTab);
  }, [prefs.prefs.feedTab]);
  const dialogs = React.useRef<NetworkDialogsApi | null>(null);
  const compact = prefs.prefs.density === 'compact';
  const animations = prefs.prefs.animations !== false;
  const motionPref = useMotionPreference();

  const unreadTotal = p.conversations.reduce(
    (n, c) => n + (p.unread.get(c.conversationId) ?? 0),
    0,
  );
  const bell = (p.notifications?.items ?? []).filter((n) => !n.readAt).length;
  const { data: me } = useNet<MyNetworkProfile>(linked ? '/v1/network/me' : null, ['profile']);

  const mine = useMyEntitlements({ skipUsage: true });
  const canOpen = (section: string) =>
    !mine || sectionState(section, mine.features, mine.sections[section]) !== 'hidden';
  const env: MySpaceEnv = {
    me: p.me,
    canOpen,
    linked,
    summary,
    extras: extras.data,
    extrasLoading: extras.loading,
    look,
    prefs,
    compact,
    conversations: p.conversations,
    unread: p.unread,
    directory: p.directory,
    notifications: p.notifications,
    postHandlers: dialogs.current?.postHandlers ?? {},
    go: p.onOpenModule,
    openList: p.onOpenList,
    openProfile: (id) => (viewer.available ? viewer.openProfile(id) : p.onMessage(id)),
    openConversation: p.onOpenConversation,
    newConversation: p.onNewConversation,
    openBirthday: p.onOpenBirthday,
    openNotification: p.onOpenNotification,
    openGame: p.onOpenGame,
    openPost: p.onOpenPost,
    openTag: p.onOpenTag,
    createPost: (f) => dialogs.current?.createPost(f),
    createStatus: () => dialogs.current?.createStatus(),
    viewStatus: (id) => dialogs.current?.viewStatus(id),
    manageCircles: (seed) => dialogs.current?.manageCircles(seed),
    showFeed: (tab) => {
      setFeedTab(tab);
      requestAnimationFrame(() =>
        document
          .getElementById('myspace-feed')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
    },
  };

  const render = (slot: MySpaceSlot) => {
    // Widgets for sections the console hid, or whose features are off, leave MySpace too.
    const section = SLOT_SECTION[slot.id];
    if (section && !canOpen(section)) return null;
    switch (slot.id) {
      case 'stories':
        return <StoriesWidget env={env} />;
      case 'actions':
        return <ActionsWidget env={env} />;
      case 'for-you':
        return <ForYouWidget env={env} />;
      case 'mission':
        return <MissionWidget env={env} />;
      case 'feed':
        return <FeedWidget env={env} tab={feedTab} onTab={setFeedTab} />;
      case 'radar':
        return linked ? (
          <ActivityRadar
            name={look.profile.data?.displayName ?? me?.displayName ?? 'You'}
            avatar={look.profile.data?.avatarUrl ?? me?.avatarUrl ?? null}
            radar={extras.data?.radar}
            loading={extras.loading}
            rows={compact ? 3 : 5}
            onOpenProfile={env.openProfile}
            onOpenStatus={env.viewStatus}
            onMessage={p.onMessage}
            onOpenCommunities={() => p.onOpenModule('communities')}
          />
        ) : null;
      case 'friends':
        return <FriendsWidget env={env} />;
      case 'messages':
        return <MessagesWidget env={env} />;
      case 'games':
        return <GamesWidget env={env} />;
      case 'streaks':
        return <StreaksWidget env={env} />;
      case 'journey':
        return <JourneyWidget env={env} />;
      case 'avatar':
        return <AvatarWidget env={env} />;
      case 'communities':
        return <CommunitiesWidget env={env} />;
      case 'discover':
        return <DiscoverWidget env={env} />;
      case 'achievements':
        return <AchievementsWidget env={env} />;
      case 'insights':
        return <InsightsWidget env={env} />;
      case 'circles':
        return <CirclesWidget env={env} />;
      case 'memories':
        return <MemoriesWidget env={env} />;
      case 'events':
        return <EventsWidget env={env} />;
    }
  };
  const wrap = (slot: MySpaceSlot) => (
    <div
      key={slot.id}
      className="min-w-0"
      data-widget={slot.id}
      data-pinned={slot.pinned || undefined}
    >
      {render(slot)}
    </div>
  );
  const pinned = prefs.layout.filter((s) => s.pinned);
  const rest = prefs.layout.filter((s) => !s.pinned);
  const col = (c: MySpaceSlot['column']) => rest.filter((s) => s.column === c);

  const chips = [
    unreadTotal
      ? { label: `💬 ${unreadTotal} unread`, onClick: () => p.onOpenModule('messages') }
      : null,
    summary?.updates?.statuses.unseen
      ? {
          label: `⭕ ${summary.updates.statuses.unseen} new stories`,
          onClick: () => env.showFeed(feedTab),
        }
      : null,
    summary?.updates?.requests.count
      ? {
          label: `🤝 ${summary.updates.requests.count} requests`,
          onClick: () => p.onOpenList('requests'),
        }
      : null,
  ].filter((x): x is { label: string; onClick: () => void } => !!x);

  const gap = compact ? 'gap-3' : 'gap-4 sm:gap-5';
  return (
    <MotionConfig reducedMotion={animations ? motionPref : 'always'}>
      <main
        className={cn(
          'min-w-0 flex-1 overflow-y-auto pb-20 md:pb-0',
          !animations && 'sc-myspace-still',
        )}
        data-testid="myspace"
        data-density={compact ? 'compact' : 'expanded'}
        style={moodVars(look.theme)}
      >
        <div
          className={cn(
            'mx-auto flex w-full max-w-[1500px] flex-col px-3 py-4 sm:px-6 sm:py-6 lg:px-8',
            gap,
          )}
        >
          <MoodHero
            look={look}
            name={look.profile.data?.displayName ?? me?.displayName ?? 'there'}
            avatarSrc={look.profile.data?.avatarUrl ?? me?.avatarUrl ?? summary?.profile?.avatarUrl}
            context={`MySpace${me ? ` · @${me.handle}` : ''}`}
            summary={chips}
            offline={false}
            help={<FeatureHelp id="network" />}
            onOpenProfile={() => p.onOpenModule('profile')}
            actions={
              <>
                <span
                  className="inline-flex h-8 shrink-0 items-center rounded-full px-3 text-meta font-semibold text-white"
                  style={{ backgroundImage: gradientOf('actions', 90) }}
                  data-testid="myspace-tagline"
                >
                  {MYSPACE_TAGLINE}
                </span>
                <HeroButton onClick={p.onSearch} aria-label="Search">
                  <Search /> Search
                </HeroButton>
                <HeroButton
                  onClick={() => p.onOpenModule('notifications')}
                  aria-label={`Notifications${bell ? `, ${bell} unread` : ''}`}
                >
                  <Bell /> Notifications{bell ? ` · ${bell > 99 ? '99+' : bell}` : ''}
                </HeroButton>
                <HeroButton
                  onClick={() => p.onOpenModule('messages')}
                  aria-label={`Messages${unreadTotal ? `, ${unreadTotal} unread` : ''}`}
                >
                  <MessagesSquare /> Messages
                  {unreadTotal ? ` · ${unreadTotal > 99 ? '99+' : unreadTotal}` : ''}
                </HeroButton>
                <HeroButton onClick={() => setCustomise(true)} data-testid="myspace-customise">
                  <SlidersHorizontal /> Customise MySpace
                </HeroButton>
              </>
            }
          />

          <RankCard board="overall" />

          {!linked ? <JoinCard onJoin={p.onJoinNetwork} /> : null}

          {pinned.length ? (
            <div className={cn('grid lg:grid-cols-2', gap)}>{pinned.map(wrap)}</div>
          ) : null}

          {/* Phones and tablets: one column in the saved order. */}
          <div className={cn('flex flex-col lg:hidden', gap)}>{rest.map(wrap)}</div>
          {/* Laptops: feed in the middle, people and play on the right. */}
          <div
            className={cn(
              'hidden lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] 2xl:hidden',
              gap,
            )}
          >
            <div className={cn('flex min-w-0 flex-col', gap)}>{col('main').map(wrap)}</div>
            <div className={cn('flex min-w-0 flex-col', gap)}>
              {[...col('left'), ...col('side')].map(wrap)}
            </div>
          </div>
          {/* Wide screens: circles, memories and calendar on the left too. */}
          <div className={cn('hidden 2xl:grid 2xl:grid-cols-[300px_minmax(0,1fr)_360px]', gap)}>
            <div className={cn('flex min-w-0 flex-col', gap)}>{col('left').map(wrap)}</div>
            <div className={cn('flex min-w-0 flex-col', gap)}>{col('main').map(wrap)}</div>
            <div className={cn('flex min-w-0 flex-col', gap)}>{col('side').map(wrap)}</div>
          </div>
        </div>
        {linked ? (
          <NetworkDialogs
            apiRef={dialogs}
            onMessage={p.onMessage}
            onOpenTag={p.onOpenTag}
            onOpenProfile={env.openProfile}
          />
        ) : null}
        <CustomiseDialog open={customise} onOpenChange={setCustomise} prefs={prefs} />
      </main>
    </MotionConfig>
  );
}

// ─── Network dialogs (stories, posts, circles) ──────────────────────────────────────────

interface NetworkDialogsApi {
  createPost(format?: PostFormat): void;
  createStatus(): void;
  viewStatus(userId: string): void;
  manageCircles(seed?: { name: string; emoji: string }): void;
  postHandlers: MySpaceEnv['postHandlers'];
}

/** Only mounted with a network identity: these call /v1/network endpoints. */
function NetworkDialogs({
  apiRef,
  onMessage,
  onOpenTag,
  onOpenProfile,
}: {
  apiRef: React.MutableRefObject<NetworkDialogsApi | null>;
  onMessage(userId: string): void;
  onOpenTag(tag: string): void;
  onOpenProfile(userId: string): void;
}) {
  const ui = usePostsUi();
  const [composing, setComposing] = React.useState(false);
  const [viewing, setViewing] = React.useState<string | null>(null);
  const [myStatus, setMyStatus] = React.useState(false);
  const [circles, setCircles] = React.useState<{
    open: boolean;
    seed: { name: string; emoji: string } | null;
  }>({
    open: false,
    seed: null,
  });
  const [, rerender] = React.useReducer((n: number) => n + 1, 0);
  // A status notification (bell, pop-up) or a ring elsewhere opens the viewer here.
  const feedRef = React.useRef<StatusFeed | undefined>(undefined);
  const { data: feed } = useStatusFeed(['statuses']);
  feedRef.current = feed;
  React.useEffect(
    () =>
      onOpenStatus(({ authorId, statusId, manage }) => {
        // A status reminder (or the timer on your ring) opens My status.
        if (manage) return setMyStatus(true);
        const f = feedRef.current;
        const owner = statusId
          ? f?.mine.some((x) => x.statusId === statusId)
            ? f.mine[0]!.author.userId
            : f?.people.find((x) => x.statuses.some((s) => s.statusId === statusId))?.person.userId
          : undefined;
        setViewing(owner ?? authorId);
      }),
    [],
  );
  const handlers = React.useMemo(
    () => ({ ...ui.handlers, onPerson: onOpenProfile, onTag: onOpenTag }),
    [ui.handlers, onOpenProfile, onOpenTag],
  );
  const first = apiRef.current === null;
  apiRef.current = {
    createPost: (f) => ui.setStudio(f ? { format: f } : {}),
    createStatus: () => setComposing(true),
    viewStatus: (id) => setViewing(id),
    manageCircles: (seed) => setCircles({ open: true, seed: seed ?? null }),
    postHandlers: handlers,
  };
  // The page reads the handlers on its next render: nudge it once after mounting.
  React.useEffect(() => {
    if (first) rerender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      {ui.dialogs}
      <StatusComposer open={composing} onOpenChange={setComposing} />
      <StatusViewer authorId={viewing} onClose={() => setViewing(null)} onReplied={onMessage} />
      <MyStatusDialog
        open={myStatus}
        onOpenChange={setMyStatus}
        onView={() => setViewing(feed?.mine[0]?.author.userId ?? null)}
        onCompose={() => setComposing(true)}
      />
      <StatusGroupsDialog
        open={circles.open}
        seed={circles.seed}
        onOpenChange={(o) => setCircles((c) => ({ open: o, seed: o ? c.seed : null }))}
      />
    </>
  );
}

// ─── Join card (work accounts without a SampConnect Network profile) ────────────────────

function JoinCard({ onJoin }: { onJoin?: () => void }) {
  return (
    <section
      className="relative overflow-hidden rounded-2xl p-5 text-white shadow-md"
      style={{ backgroundImage: gradientOf('friends') }}
      data-testid="myspace-join"
    >
      <h2 className="font-display text-h3 font-semibold">Bring your people into MySpace</h2>
      <p className="mt-1 max-w-xl text-label text-white/85">
        Join SampConnect Network to see stories, your feed, friends, communities and memories here.
        Games, streaks, your avatar and messages already work.
      </p>
      {onJoin ? (
        <Button className="mt-3 bg-white text-[#DB2777] hover:bg-white/90" onClick={onJoin}>
          <UserPlus /> Join SampConnect Network
        </Button>
      ) : null}
    </section>
  );
}

// ─── Customise MySpace ──────────────────────────────────────────────────────────────────

function CustomiseDialog({
  open,
  onOpenChange,
  prefs,
}: {
  open: boolean;
  onOpenChange(o: boolean): void;
  prefs: ReturnType<typeof useMySpacePrefs>;
}) {
  const { toast } = useToast();
  const p = prefs.prefs;
  const hidden = new Set(p.hidden ?? []);
  const pinned = p.pinned ?? [];
  const order = mySpaceOrder(p);
  const info = (id: MySpaceWidgetId) => MYSPACE_WIDGETS.find((w) => w.id === id)!;
  const toggle = (id: MySpaceWidgetId) =>
    prefs.set({
      hidden: hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id],
      pinned: pinned.filter((x) => x !== id || hidden.has(id)),
    });
  const pin = (id: MySpaceWidgetId) => {
    if (pinned.includes(id)) return prefs.set({ pinned: pinned.filter((x) => x !== id) });
    if (pinned.length >= MYSPACE_PINNED_MAX)
      return toast({ title: `Pin up to ${MYSPACE_PINNED_MAX}`, description: 'Unpin one first.' });
    prefs.set({ pinned: [...pinned, id], hidden: [...hidden].filter((x) => x !== id) });
  };
  const choice = <T extends string>(
    label: string,
    value: T,
    items: { id: T; label: string }[],
    set: (v: T) => void,
  ) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-meta font-semibold text-text-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {items.map((it) => (
          <button
            key={it.id}
            role="radio"
            aria-checked={value === it.id}
            onClick={() => set(it.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta font-medium transition-colors',
              value === it.id
                ? 'border-transparent bg-accent text-accent-fg'
                : 'border-border text-text-muted hover:bg-surface-raised',
            )}
          >
            {it.label}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Customise MySpace"
        description="Arrange it your way. Saved to your account and every device."
        className="max-w-xl"
      >
        <div
          className="flex max-h-[70vh] flex-col gap-5 overflow-y-auto pe-1"
          data-testid="myspace-customise-dialog"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {choice(
              'Layout',
              p.density ?? 'expanded',
              [
                { id: 'expanded', label: 'Expanded' },
                { id: 'compact', label: 'Compact' },
              ],
              (v) => prefs.set({ density: v }),
            )}
            {choice(
              'Animations',
              p.animations === false ? 'off' : 'on',
              [
                { id: 'on', label: 'On' },
                { id: 'off', label: 'Off' },
              ],
              (v) => prefs.set({ animations: v === 'on' }),
            )}
            {choice(
              'Feed opens on',
              p.feedTab ?? 'for-you',
              MYSPACE_FEED_TABS.map((t) => ({ id: t.id, label: t.label })),
              (v) => prefs.set({ feedTab: v }),
            )}
            <div className="flex flex-col gap-1.5">
              <span className="text-meta font-semibold text-text-muted">
                Colours and notifications
              </span>
              <p className="text-meta text-text-subtle">
                Tap your mood chip at the top of MySpace for 12 colour looks. Pop-ups, sounds and
                quiet hours are in Settings → Notifications.
              </p>
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-label font-semibold text-text">Sections</h3>
            <ul className="flex flex-col gap-1" data-testid="myspace-widget-list">
              {order.map((id, i) => {
                const w = info(id);
                const off = hidden.has(id);
                const isPinned = pinned.includes(id);
                return (
                  <li
                    key={id}
                    className={cn(
                      'flex items-center gap-2 rounded-xl border border-border px-2.5 py-2',
                      off && 'opacity-60',
                    )}
                    data-widget-row={id}
                  >
                    <span className="text-lg" aria-hidden>
                      {w.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">{w.title}</span>
                      <span className="block truncate text-[11px] text-text-subtle">{w.hint}</span>
                    </span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Move ${w.title} up`}
                      disabled={i === 0}
                      onClick={() => prefs.set({ order: moveMySpaceWidget(p, id, -1) })}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Move ${w.title} down`}
                      disabled={i === order.length - 1}
                      onClick={() => prefs.set({ order: moveMySpaceWidget(p, id, 1) })}
                    >
                      <ArrowDown />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={isPinned ? `Unpin ${w.title}` : `Pin ${w.title}`}
                      aria-pressed={isPinned}
                      onClick={() => pin(id)}
                    >
                      {isPinned ? <PinOff /> : <Pin />}
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={off ? `Show ${w.title}` : `Hide ${w.title}`}
                      aria-pressed={!off}
                      onClick={() => toggle(id)}
                    >
                      {off ? <EyeOff /> : <Eye />}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => prefs.set(null)}>
              Reset to default
            </Button>
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
