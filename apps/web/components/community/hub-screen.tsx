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
  MoreHorizontal,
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
  SOCIAL_PLATFORM_BY_ID,
  hubCover,
  type CommunitySectionId,
  type CommunitySide,
  type HubBrand,
  type HubFeedView,
  type HubHome,
  type HubMenuEntry,
  type HubPost,
  type HubSectionGroup,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useHubRead, useSeenPosts, type HubFocus } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { useEngineChange } from '@/lib/engine';
import { MenuItem, PopMenu } from '../posts/bits';
import { PlatformMark } from '../publishing/platform-ui';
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
/** Always in the tab row when they are switched on; everything else is under More. */
const TABS: CommunitySectionId[] = [
  'home',
  'announcements',
  'channels',
  'events',
  'campaigns',
  'brand',
  'social',
];
/** These need the whole width: a calendar, charts, or rows of cards. */
const WIDE = [
  'social',
  'insights',
  'discover',
  'channels',
  'events',
  'campaigns',
  'company',
  'department',
  'project',
  'moderation',
  'library',
  'leaderboard',
  'brand',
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

/** Community Hub: the company's community hub (docs/community-hub.md). */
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
          title={error ? 'Couldn’t open Community Hub' : 'Loading'}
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
        create={createButton}
      />
    ) : view === 'channels' ? (
      <ChannelList
        mine
        frame={frame}
        title={entry!.label}
        text="The channels you are in or follow."
        create={createButton}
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
        create={createButton}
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
        <HomeHero frame={frame} />
        <MyChannels channels={mine} frame={frame} strip />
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
  const tabbed = home.menu.filter((m) => TABS.includes(m.id) || m.id === view);
  const others = home.menu.filter((m) => !tabbed.includes(m));
  const waiting = others.reduce((n, m) => n + badge(m), 0);
  return (
    <HubInfo.Provider value={info}>
      <HubEventsProvider frame={frame}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="hub">
          <header className="relative z-20 shrink-0 border-b border-border bg-surface">
            <div className="mx-auto flex w-full max-w-[1180px] items-center gap-1 px-2 sm:px-4">
              <nav
                ref={tabs}
                aria-label="Community Hub"
                className="scroll-fade-x flex min-w-0 flex-1 overflow-x-auto"
              >
                {tabbed.map((m) => {
                  const Icon = ICONS[m.id];
                  const on = view === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-current={on ? 'page' : undefined}
                      onClick={() => onFocus({ view: m.id })}
                      className={cn(
                        'relative inline-flex h-12 shrink-0 items-center gap-1.5 px-2.5 text-label transition-colors',
                        on ? 'text-text' : 'text-text-muted hover:text-text',
                      )}
                    >
                      <Icon
                        className={cn('size-[18px] shrink-0', on && 'text-accent')}
                        aria-hidden
                      />
                      {m.label}
                      {badge(m) ? <Badge n={badge(m)} /> : null}
                      {on ? (
                        <span
                          aria-hidden
                          className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-accent"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </nav>
              <PopMenu
                className="max-h-[min(70dvh,560px)] w-60 overflow-y-auto"
                trigger={({ open, toggle }) => (
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={open}
                    onClick={toggle}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-label text-text-muted hover:bg-surface-raised hover:text-text"
                  >
                    <MoreHorizontal className="size-[18px]" aria-hidden />
                    <span className="max-sm:sr-only">More</span>
                    {waiting ? <Badge n={waiting} /> : null}
                  </button>
                )}
              >
                {(close) => (
                  <>
                    {GROUPS.map(([g, label]) => {
                      const list = others.filter((m) => m.group === g);
                      return list.length || g === 'channels' ? (
                        <div key={g} role="group" aria-label={label} className="mb-1.5">
                          <p className="px-2.5 pb-0.5 pt-1.5 text-overline text-text-subtle">
                            {label}
                          </p>
                          {list.map((m) => (
                            <MenuItem
                              key={m.id}
                              icon={ICONS[m.id]}
                              onClick={() => {
                                close();
                                onFocus({ view: m.id });
                              }}
                            >
                              <span className="flex items-center gap-2">
                                {m.label}
                                {badge(m) ? <Badge n={badge(m)} /> : null}
                              </span>
                            </MenuItem>
                          ))}
                          {g === 'channels' ? (
                            <MenuItem
                              icon={MessageSquare}
                              onClick={() => {
                                close();
                                onChats();
                              }}
                            >
                              Channel chats
                            </MenuItem>
                          ) : null}
                        </div>
                      ) : null;
                    })}
                  </>
                )}
              </PopMenu>
              <Button
                size="icon"
                variant={view === 'search' ? 'secondary' : 'ghost'}
                aria-label="Search Community Hub"
                aria-current={view === 'search' ? 'page' : undefined}
                onClick={() => onFocus({ view: 'search' })}
              >
                <Search />
              </Button>
              {canCreate ? (
                <Button
                  size="sm"
                  aria-label="Create channel"
                  className="max-sm:hidden"
                  onClick={() => setCreating(true)}
                >
                  <Plus /> Channel
                </Button>
              ) : null}
            </div>
          </header>
          <main
            ref={scroll}
            className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken pb-24 [container-type:size] md:pb-8"
          >
            <div
              className={cn(
                'mx-auto w-full max-w-[1180px] px-3 py-4 sm:px-5 sm:py-5',
                WIDE.includes(view) ? '' : 'xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-6',
              )}
            >
              <div
                className={cn('min-w-0', !WIDE.includes(view) && 'mx-auto w-full max-w-[780px]')}
              >
                {main}
              </div>
              {WIDE.includes(view) ? null : (
                <SidePanel frame={frame}>
                  <MyChannels channels={mine} frame={frame} />
                </SidePanel>
              )}
            </div>
          </main>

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
    <span className="min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
      {n > 99 ? '99+' : n}
    </span>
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

/** Who we are: the company's own cover, logo, line and accounts, from the Company page. */
function HomeHero({ frame }: { frame: HubFrame }) {
  const { home, go } = frame;
  const page = home.menu.some((m) => m.id === 'brand');
  const { data: b } = useHubRead<HubBrand>(page ? '/brand' : null, ['brand']);
  const c = hubCover(b?.cover);
  const links = b?.links.filter((l) => l.url) ?? [];
  return (
    <section
      className="relative isolate overflow-hidden rounded-2xl p-5 text-white shadow-md sm:p-6"
      style={{ background: `linear-gradient(120deg, ${c.from}, ${c.via} 55%, ${c.to})` }}
      data-testid="hub-hero"
    >
      {b?.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={toApiUrl(b.coverUrl)}
          alt=""
          className="absolute inset-0 -z-10 h-full w-full object-cover"
        />
      ) : null}
      {/* Keeps the words readable on any cover. */}
      <span
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-r from-black/65 via-black/45 to-black/25"
      />
      <div className="flex items-center gap-4">
        {b?.logoUrl ? (
          <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={toApiUrl(b.logoUrl)} alt="" className="size-full object-contain p-1.5" />
          </span>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-label text-white/90">Community Hub</h1>
          <h2 className="break-words text-h1">{home.company.name}</h2>
          <p className="mt-0.5 text-label font-normal text-white/90">
            {b?.tagline || 'News, ideas and people from every channel you follow.'}
          </p>
        </div>
      </div>
      {page ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => go({ view: 'brand' })}
            className="h-9 rounded-full bg-white px-4 text-label text-[#1E1B4B] shadow-sm hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
          >
            Company page
          </button>
          {links.slice(0, 8).map((l) => (
            <a
              key={l.platform + (l.handle ?? l.name)}
              href={l.url!}
              target="_blank"
              rel="noreferrer"
              title={`${l.name} on ${SOCIAL_PLATFORM_BY_ID[l.platform].name}`}
              aria-label={`${l.name} on ${SOCIAL_PLATFORM_BY_ID[l.platform].name}, opens in a new tab`}
              className="sc-hub-lift rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <PlatformMark platform={l.platform} />
            </a>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** The channels I follow, the ones with something new first: a card, or a row to swipe. */
function MyChannels({
  channels,
  frame,
  strip,
}: {
  channels: HubHome['channels'];
  frame: HubFrame;
  strip?: boolean;
}) {
  if (!channels.length) return null;
  const open = (channelId: string) => frame.go({ view: 'channel', channelId });
  const fresh = (c: (typeof channels)[number]) => (c.me.level === 'muted' ? 0 : c.me.unseen);
  if (strip)
    return (
      <ul
        aria-label="You follow"
        className="scroll-fade-x flex gap-2 overflow-x-auto pb-1 xl:hidden"
      >
        {channels.slice(0, 12).map((c) => (
          <li key={c.channelId} className="shrink-0">
            <button
              type="button"
              onClick={() => open(c.channelId)}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface pl-1.5 pr-3 text-label text-text"
            >
              <ChannelIcon channel={c} size={26} />
              <span className="max-w-36 truncate">{c.name}</span>
              {fresh(c) ? <Badge n={fresh(c)} /> : null}
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    <section className={cn(CARD, 'p-3')}>
      <h3 className="mb-1 px-1 text-label font-semibold text-text">You follow</h3>
      <ul>
        {channels.slice(0, 7).map((c) => (
          <li key={c.channelId}>
            <button
              type="button"
              onClick={() => open(c.channelId)}
              className="flex h-10 w-full items-center gap-2.5 rounded-lg px-1 text-left text-label font-normal text-text hover:bg-surface-raised"
            >
              <ChannelIcon channel={c} size={26} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {fresh(c) ? <Badge n={fresh(c)} /> : null}
            </button>
          </li>
        ))}
      </ul>
      {channels.length > 7 && frame.home.menu.some((m) => m.id === 'channels') ? (
        <button
          type="button"
          onClick={() => frame.go({ view: 'channels' })}
          className="mt-1 px-1 text-meta text-accent hover:underline"
        >
          See all {channels.length}
        </button>
      ) : null}
    </section>
  );
}

/** What is going on, beside the feed and in the same scroll. */
function SidePanel({ frame, children }: { frame: HubFrame; children: React.ReactNode }) {
  const { data } = useHubRead<CommunitySide>('/side', ['channel', 'list', 'campaigns']);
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
      // Taller than the window it follows the feed until its last card, then stays.
      className="sticky bottom-0 hidden min-h-[calc(100cqh-1.25rem)] space-y-4 self-end xl:block"
    >
      {children}
      {data ? (
        <>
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
        </>
      ) : null}
    </aside>
  );
}
