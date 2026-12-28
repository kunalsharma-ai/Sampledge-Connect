'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Bookmark,
  Building2,
  CalendarClock,
  CalendarDays,
  Compass,
  FileText,
  Flag,
  FolderKanban,
  Hash,
  House,
  Megaphone,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  PencilLine,
  Plus,
  Search,
  Settings,
  Share2,
  Target,
  TrendingUp,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import {
  type CommunitySectionId,
  type CommunitySide,
  type HubFeedView,
  type HubHome,
  type HubMenuEntry,
  type HubPost,
  type HubSectionGroup,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useHubRead, useSeenPosts, type HubFocus } from '@/lib/community-hub';
import { useEngineChange } from '@/lib/engine';
import { AnnouncementsSection, WaitingBanner } from './hub-announcements';
import { BrandPage } from './hub-brand';
import { CampaignPage, CampaignsSection, RunningCampaigns } from './hub-campaigns';
import { ChannelList, ChannelPage } from './hub-channels';
import { CreateChannel } from './hub-channel-form';
import { HubComposer, type Compose } from './hub-composer';
import { EventsSection, HubEventsProvider, NextEvents } from './hub-events';
import { FeedTabs, HubFeed, StartPost, type HubFrame } from './hub-feed';
import { HubInsightsSection } from './hub-insights';
import { LeaderboardSection } from './hub-leaderboard';
import { HubLibrary } from './hub-library';
import { HubModeration, HubSettingsForm } from './hub-manage';
import { LimitNotice } from './hub-moderate';
import { HubPostCard } from './hub-post-card';
import { HubSearchPage } from './hub-search';
import { HubSocial } from './hub-social';
import { CARD, ChannelIcon, FollowButton, HubInfo, count } from './hub-ui';

const ICONS: Record<CommunitySectionId, LucideIcon> = {
  home: House,
  channels: Hash,
  discover: Compass,
  announcements: Megaphone,
  events: CalendarDays,
  company: Building2,
  department: Users,
  project: FolderKanban,
  saved: Bookmark,
  mine: PencilLine,
  scheduled: CalendarClock,
  drafts: FileText,
  moderation: Flag,
  insights: BarChart3,
  settings: Settings,
  brand: BadgeCheck,
  social: Share2,
  campaigns: Target,
  leaderboard: Trophy,
  library: BookOpen,
};
const GROUPS: [HubSectionGroup, string][] = [
  ['community', 'Community'],
  ['channels', 'Channels'],
  ['mine', 'Mine'],
  ['manage', 'Manage'],
];
const LISTS = {
  saved: {
    title: 'Saved posts',
    empty: { title: 'Nothing saved', text: 'Save a post to find it again here. Only you see it.' },
  },
  mine: {
    title: 'My posts',
    empty: { title: 'You haven’t posted yet', text: 'What you share in channels shows here.' },
  },
  scheduled: {
    title: 'Scheduled posts',
    empty: {
      title: 'Nothing scheduled',
      text: 'Choose a day and time when you write a post, and it goes out by itself.',
    },
  },
  drafts: {
    title: 'Drafts',
    empty: { title: 'No drafts', text: 'Save a post for later, and it waits here for you.' },
  },
} as const;

/** Teams & Channels: the company's community hub (docs/community-hub.md). */
export function HubScreen({
  focus,
  onFocus,
  onOpenChat,
  onChats,
  onOpenIntegrations,
  onOpenRecording,
}: {
  focus: HubFocus;
  onFocus: (f: HubFocus) => void;
  onOpenChat: (id: string) => void;
  /** The channels' chats, as a list. */
  onChats: () => void;
  /** Where platform app keys are kept, for people who may change them. */
  onOpenIntegrations?: () => void;
  onOpenRecording?: (recordId: string) => void;
}) {
  const {
    data: home,
    error,
    refresh,
  } = useHubRead<HubHome>('', ['channel', 'settings', 'reports', 'limits', 'list']);
  // A company post was sent for approval, or a manager answered one.
  useEngineChange(['social'], (e) => {
    if (e.type === 'social' && e.company && e.scope === 'posts') void refresh();
  });
  const [composing, setComposing] = React.useState<Compose | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [saved, setSaved] = React.useState(0);
  const [sort, setSort] = React.useState<HubFeedView>('foryou');
  const [side, setSide] = React.useState(true);
  React.useEffect(() => setSide(localStorage.getItem('sc:hub-side') !== '0'), []);
  const scroll = React.useRef<HTMLDivElement>(null);
  const place = `${focus.view}|${focus.channelId}|${focus.postId}|${focus.tag}|${focus.campaignId}|${focus.q ?? ''}`;
  const tabs = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    scroll.current?.scrollTo({ top: 0 });
    const on = tabs.current?.querySelector<HTMLElement>('[aria-current]');
    if (on) tabs.current!.scrollTo({ left: on.offsetLeft - 48, behavior: 'smooth' });
  }, [place]);

  const info = React.useMemo(
    () => ({
      rules: home?.settings.rules ?? [],
      manager: !!home?.manager,
      channels: home?.channels ?? [],
      library: !!home?.menu.some((m) => m.id === 'library'),
    }),
    [home],
  );

  if (!home)
    return (
      <main className="min-w-0 flex-1 overflow-y-auto p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t open Teams & Channels' : 'Loading'}
          description={error?.message}
          action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
        />
      </main>
    );
  const frame: HubFrame = {
    home,
    go: onFocus,
    compose: setComposing,
    saved,
    openChat: onOpenChat,
    openRecording: onOpenRecording,
  };
  const entry = home.menu.find((m) => m.id === focus.view);
  // A section that was hidden meanwhile falls back to the feed.
  const view =
    entry || ['channel', 'post', 'tag', 'search', 'campaign'].includes(focus.view)
      ? focus.view
      : 'home';
  // Limited everywhere, not just in one channel.
  const limited = home.channels.every((c) => c.me.limited || c.archived)
    ? home.channels.find((c) => !c.archived)?.me.limited
    : null;
  const canCreate = home.create.types.length > 0;
  const createButton = canCreate ? (
    <Button onClick={() => setCreating(true)}>
      <Plus /> Create channel
    </Button>
  ) : null;
  const mine = home.channels
    .filter((c) => !c.archived && (c.me.role || c.me.following))
    .sort(
      (a, b) => b.me.unseen - a.me.unseen || (b.lastPostAt ?? '').localeCompare(a.lastPostAt ?? ''),
    );

  const wide = view === 'social' || view === 'insights';
  const main =
    view === 'channel' && focus.channelId ? (
      <ChannelPage key={focus.channelId} id={focus.channelId} frame={frame} />
    ) : view === 'post' && focus.postId ? (
      <PostPage key={focus.postId} focus={focus} frame={frame} />
    ) : view === 'campaign' && focus.campaignId ? (
      <CampaignPage key={focus.campaignId} id={focus.campaignId} frame={frame} />
    ) : view === 'campaigns' ? (
      <CampaignsSection frame={frame} title={entry!.label} />
    ) : view === 'leaderboard' ? (
      <LeaderboardSection frame={frame} title={entry!.label} onSaved={() => void refresh()} />
    ) : view === 'library' ? (
      <HubLibrary frame={frame} title={entry!.label} />
    ) : view === 'tag' && focus.tag ? (
      <section className="space-y-4">
        <BackTitle title={`#${focus.tag}`} onBack={() => onFocus({ view: 'home' })} />
        <HubFeed
          frame={frame}
          query={{ view: 'latest', tag: focus.tag }}
          empty={{
            title: 'No posts',
            text: `Nobody has used #${focus.tag} in a post you can see.`,
          }}
        />
      </section>
    ) : view === 'search' ? (
      <HubSearchPage frame={frame} start={focus.q ?? ''} />
    ) : view === 'discover' ? (
      <ChannelList
        frame={frame}
        title={entry!.label}
        text="Find channels to follow or join."
        create={createButton && <span className="lg:hidden">{createButton}</span>}
      />
    ) : view === 'channels' ? (
      <ChannelList
        mine
        frame={frame}
        title={entry!.label}
        text="The channels you are in or follow."
        create={createButton && <span className="lg:hidden">{createButton}</span>}
      />
    ) : view === 'company' || view === 'department' || view === 'project' ? (
      <ChannelList
        key={view}
        frame={frame}
        title={entry!.label}
        type={view}
        text={
          view === 'company'
            ? 'News and updates for everyone.'
            : view === 'department'
              ? 'Each team’s own place.'
              : 'Updates and files, project by project.'
        }
        create={createButton && <span className="lg:hidden">{createButton}</span>}
      />
    ) : view === 'announcements' ? (
      <AnnouncementsSection frame={frame} title={entry!.label} />
    ) : view === 'brand' ? (
      <BrandPage frame={frame} />
    ) : view === 'social' ? (
      <HubSocial
        frame={frame}
        title={entry!.label}
        focus={focus}
        onOpenIntegrations={onOpenIntegrations}
      />
    ) : view === 'events' ? (
      <EventsSection title={entry!.label} />
    ) : view === 'saved' || view === 'mine' || view === 'drafts' || view === 'scheduled' ? (
      <section className="space-y-4">
        <h2 className="text-h2 text-text">{entry?.label ?? LISTS[view].title}</h2>
        <HubFeed key={view} frame={frame} query={{ view }} empty={LISTS[view].empty} />
      </section>
    ) : view === 'moderation' ? (
      <HubModeration frame={frame} title={entry!.label} onSaved={() => void refresh()} />
    ) : view === 'insights' ? (
      <HubInsightsSection frame={frame} title={entry!.label} />
    ) : view === 'settings' ? (
      <HubSettingsForm frame={frame} onSaved={() => void refresh()} />
    ) : (
      <div className="space-y-4">
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#312E81] via-[#4F46E5] to-[#7C3AED] p-5 text-white shadow-md sm:p-6">
          <span
            aria-hidden
            className="absolute -right-12 -top-20 size-64 rounded-full bg-white/10"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-h1">{home.company.name}</h2>
              <p className="mt-0.5 text-label font-normal text-white/85">
                News, ideas and people from every channel you follow.
              </p>
            </div>
            {canCreate ? (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white lg:hidden px-4 text-label text-[#312E81] shadow transition-transform hover:scale-[1.03]"
              >
                <Plus className="size-4" aria-hidden /> Create channel
              </button>
            ) : null}
          </div>
        </section>
        {limited ? <LimitNotice limited={limited} where="in every channel" /> : null}
        <WaitingBanner frame={frame} />
        <StartPost frame={frame} />
        <FeedTabs value={sort} onChange={setSort} />
        <HubFeed
          key={sort}
          frame={frame}
          query={{ view: sort }}
          empty={{
            title: sort === 'important' ? 'Nothing important right now' : 'It’s quiet here',
            text:
              sort === 'important'
                ? 'Important announcements and pinned posts show here.'
                : 'Follow a few channels, or share the first post yourself.',
            action: (
              <Button variant="outline" onClick={() => onFocus({ view: 'discover' })}>
                <Compass /> Find channels
              </Button>
            ),
          }}
        />
      </div>
    );

  const badge = (m: HubMenuEntry) =>
    m.id === 'moderation'
      ? home.reported
      : m.id === 'announcements'
        ? home.waiting
        : m.id === 'social'
          ? home.toApprove
          : 0;
  return (
    <HubInfo.Provider value={info}>
      <HubEventsProvider frame={frame}>
        <div className="flex min-h-0 min-w-0 flex-1" data-testid="hub">
          <nav
            aria-label="Teams & Channels"
            className="hidden w-60 shrink-0 overflow-y-auto border-r border-border bg-surface p-3 lg:block"
          >
            {createButton ? <div className="mb-3 [&>button]:w-full">{createButton}</div> : null}
            <NavItem
              icon={Search}
              label="Search"
              on={view === 'search'}
              onClick={() => onFocus({ view: 'search' })}
            />
            <hr className="my-2 border-border" />
            {GROUPS.map(([g, label]) => {
              const list = home.menu.filter((m) => m.group === g);
              return list.length ? (
                <div key={g} className="mb-3">
                  <p className="px-3 pb-1 text-overline text-text-subtle">{label}</p>
                  {list.map((m) => (
                    <NavItem
                      key={m.id}
                      icon={ICONS[m.id]}
                      label={m.label}
                      badge={badge(m)}
                      on={view === m.id}
                      onClick={() => onFocus({ view: m.id })}
                    />
                  ))}
                  {g === 'community' ? (
                    <NavItem icon={MessageSquare} label="Channel chats" onClick={onChats} />
                  ) : null}
                </div>
              ) : null;
            })}
            {mine.length ? (
              <div className="mb-3">
                <p className="px-3 pb-1 text-overline text-text-subtle">You follow</p>
                {mine.slice(0, 12).map((c) => (
                  <button
                    key={c.channelId}
                    type="button"
                    aria-current={
                      view === 'channel' && focus.channelId === c.channelId ? 'page' : undefined
                    }
                    onClick={() => onFocus({ view: 'channel', channelId: c.channelId })}
                    className={cn(
                      'flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-label font-normal',
                      view === 'channel' && focus.channelId === c.channelId
                        ? 'bg-accent-soft text-text [&_svg]:text-accent'
                        : 'text-text hover:bg-surface-raised',
                    )}
                  >
                    <ChannelIcon channel={c} size={24} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    {c.me.unseen && c.me.level !== 'muted' ? <Badge n={c.me.unseen} /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <div
              ref={tabs}
              role="navigation"
              aria-label="Teams & Channels"
              className="scroll-fade-x flex shrink-0 gap-1.5 overflow-x-auto border-b border-border bg-surface px-3 py-2 lg:hidden"
            >
              <button
                type="button"
                aria-current={view === 'search' ? 'page' : undefined}
                onClick={() => onFocus({ view: 'search' })}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-label',
                  view === 'search'
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-raised text-text-muted',
                )}
              >
                <Search className="size-4" aria-hidden /> Search
              </button>
              {home.menu.map((m) => {
                const Icon = ICONS[m.id];
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-current={view === m.id ? 'page' : undefined}
                    onClick={() => onFocus({ view: m.id })}
                    className={cn(
                      'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-label',
                      view === m.id
                        ? 'bg-accent text-accent-fg'
                        : 'bg-surface-raised text-text-muted',
                    )}
                  >
                    <Icon className="size-4" aria-hidden /> {m.label}
                    {badge(m) ? <Badge n={badge(m)} /> : null}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={onChats}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface-raised px-3 text-label text-text-muted"
              >
                <MessageSquare className="size-4" aria-hidden /> Channel chats
              </button>
            </div>
            <main
              ref={scroll}
              className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken pb-24 md:pb-8"
            >
              <div
                className={cn(
                  'mx-auto w-full px-3 py-4 sm:px-5 sm:py-5',
                  wide
                    ? 'max-w-6xl'
                    : [
                          'discover',
                          'channels',
                          'events',
                          'campaigns',
                          'company',
                          'department',
                          'project',
                        ].includes(view)
                      ? 'max-w-5xl'
                      : 'max-w-[720px]',
                )}
              >
                {main}
              </div>
            </main>
          </div>

          <div
            className={cn(
              'hidden shrink-0 flex-col border-l border-border bg-surface',
              // The calendar, the composer and the charts need the room.
              !wide && 'xl:flex',
            )}
          >
            <button
              type="button"
              aria-expanded={side}
              aria-label={side ? 'Hide the side panel' : 'Show the side panel'}
              onClick={() => {
                localStorage.setItem('sc:hub-side', side ? '0' : '1');
                setSide(!side);
              }}
              className="m-2 self-end rounded-md p-2 text-text-subtle hover:bg-surface-raised hover:text-text"
            >
              {side ? (
                <PanelRightClose className="size-4" />
              ) : (
                <PanelRightOpen className="size-4" />
              )}
            </button>
            {side ? <SidePanel frame={frame} /> : null}
          </div>

          {composing ? (
            <HubComposer
              start={composing}
              channels={home.channels.filter((c) => !c.archived)}
              guidelines={home.settings.guidelines}
              departments={home.departments}
              onClose={() => setComposing(null)}
              onDone={() => {
                setSaved((n) => n + 1);
                void refresh();
              }}
            />
          ) : null}
          {creating ? (
            <CreateChannel
              home={home}
              onClose={() => setCreating(false)}
              onDone={(channelId) => {
                setCreating(false);
                void refresh();
                onFocus({ view: 'channel', channelId });
              }}
            />
          ) : null}
        </div>
      </HubEventsProvider>
    </HubInfo.Provider>
  );
}

function Badge({ n }: { n: number }) {
  return (
    <span className="ml-auto min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
      {n > 99 ? '99+' : n}
    </span>
  );
}

function NavItem({
  icon: Icon,
  label,
  on,
  badge,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  on?: boolean;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={on ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-label transition-colors',
        on
          ? 'bg-accent-soft text-text [&_svg]:text-accent'
          : 'text-text-muted hover:bg-surface-raised hover:text-text',
      )}
    >
      <Icon className="size-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{label}</span>
      {badge ? <Badge n={badge} /> : null}
    </button>
  );
}

function BackTitle({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button size="icon" variant="ghost" aria-label="Back" onClick={onBack}>
        <ArrowLeft />
      </Button>
      <h2 className="min-w-0 truncate text-h2 text-text">{title}</h2>
    </div>
  );
}

function PostPage({ focus, frame }: { focus: HubFocus; frame: HubFrame }) {
  const {
    data: post,
    error,
    set,
    refresh,
  } = useHubRead<HubPost>(`/posts/${focus.postId}`, ['post']);
  const onSeen = useSeenPosts();
  const [gone, setGone] = React.useState(false);
  React.useEffect(() => void (frame.saved && refresh()), [frame.saved, refresh]);
  return (
    <section className="space-y-4">
      <BackTitle title="Post" onBack={() => frame.go({ view: 'home' })} />
      {gone || (!post && error) ? (
        <StateView
          state="error"
          title="This post isn’t available"
          description="It was deleted, or it is in a channel you can’t see."
        />
      ) : !post ? (
        <StateView state="loading" title="Loading the post" />
      ) : (
        <HubPostCard
          post={post}
          openComments
          commentId={focus.commentId}
          handlers={{
            go: frame.go,
            onSeen,
            onChange: (_, p) => (p ? set(p) : setGone(true)),
            onEdit: (edit) => frame.compose({ edit }),
            onRepost: (repost) => frame.compose({ repost }),
          }}
        />
      )}
    </section>
  );
}

function SidePanel({ frame }: { frame: HubFrame }) {
  const { data } = useHubRead<CommunitySide>('/side', ['channel', 'list', 'campaigns']);
  if (!data) return null;
  const channels = (title: string, list: CommunitySide['recommended']) =>
    list.length ? (
      <section className={cn(CARD, 'p-3')}>
        <h3 className="mb-2 px-1 text-label font-semibold text-text">{title}</h3>
        <ul className="space-y-1">
          {list.map((c) => (
            <li key={c.channelId} className="flex items-center gap-2.5 rounded-lg px-1 py-1.5">
              <ChannelIcon channel={c} size={36} />
              <span className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => frame.go({ view: 'channel', channelId: c.channelId })}
                  className="block w-full truncate text-left text-label text-text hover:underline"
                >
                  {c.name}
                </button>
                <span className="block text-meta text-text-subtle">
                  {count(c.followers, 'follower')}
                </span>
              </span>
              {c.me.following ? null : <FollowButton channel={c} />}
            </li>
          ))}
        </ul>
      </section>
    ) : null;
  return (
    <aside
      aria-label="Trending"
      className="min-h-0 w-[300px] flex-1 space-y-4 overflow-y-auto px-3 pb-6"
    >
      <RunningCampaigns items={data.campaigns} frame={frame} />
      <NextEvents items={data.events} onAll={() => frame.go({ view: 'events' })} />
      {channels('Trending channels', data.trendingChannels)}
      {data.hashtags.length ? (
        <section className={cn(CARD, 'p-3')}>
          <h3 className="mb-2 flex items-center gap-1.5 px-1 text-label font-semibold text-text">
            <TrendingUp className="size-4 text-accent" aria-hidden /> Topics
          </h3>
          <div className="flex flex-wrap gap-1.5 px-1">
            {data.hashtags.map((h) => (
              <button
                key={h.tag}
                type="button"
                onClick={() => frame.go({ view: 'tag', tag: h.tag })}
                className="rounded-full bg-accent-soft px-2.5 py-1 text-meta text-text"
                title={count(h.posts, 'post')}
              >
                #{h.tag}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {channels('Suggested for you', data.recommended)}
      {!data.campaigns.length &&
      !data.events.length &&
      !data.trendingChannels.length &&
      !data.hashtags.length &&
      !data.recommended.length ? (
        <p className="px-2 text-label font-normal text-text-subtle">
          Popular channels and topics show here once people start posting.
        </p>
      ) : null}
    </aside>
  );
}
