'use client';
import * as React from 'react';
import {
  Ban,
  Compass,
  Inbox,
  Orbit,
  Send,
  Settings2,
  Sparkles,
  UserRoundSearch,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { NETWORK_TOPICS, completionPercent, type NetworkProfile } from '@sampledge/contracts';
import { Avatar, Badge, StateView, cn } from '@sampledge/ui';
import { BlueTick } from '../profile/blue-tick';
import { toApiUrl } from '@/lib/config';
import { isConnect } from '@/lib/connect-mode';
import { useNet, useNetworkConfig } from '@/lib/network';
import { useNetworkSection } from '@/lib/network-section';
import { useMyProfile } from '@/lib/profile';
import { Statuses } from '../connect/home';
import { useCompletion } from '../profile/completion';
import { SideSwitch, type Side } from '../profile/identity-toggle';
import { FramedImage, bannerGradient } from '../profile/profile-cover';
import { useProfileViewer } from '../profile/profile-viewer';
import { AllowanceMeter } from './connect';
import { DiscoverPeople, InviteHub, ToInviteList } from './discover';
import { Everyone } from './everyone';
import { Invite } from './invite';
import {
  Blocked,
  ConnectionsView,
  FollowsView,
  Pills,
  RequestsView,
  type Requests,
} from './my-network';
import { PeopleSearchBar } from './people-search';
import { ProfilePrivacy } from './profile-privacy';
import { PeopleYouMayKnow, RecentlyActive, SuggestedPage } from './suggestions';

/** The older names of the tabs stay valid: links and notifications use them. */
export type PeopleTab =
  | 'everyone'
  | 'find'
  | 'requests'
  | 'connections'
  | 'follows'
  | 'following'
  | 'invite'
  | 'toinvite'
  | 'profile'
  | 'blocked';
type Page =
  | 'discover'
  | 'suggested'
  | 'requests'
  | 'connections'
  | 'follows'
  | 'invite'
  | 'blocked'
  | 'privacy';
const PAGE_OF: Record<PeopleTab, Page> = {
  everyone: 'discover',
  find: 'discover',
  requests: 'requests',
  connections: 'connections',
  follows: 'follows',
  following: 'follows',
  invite: 'invite',
  toinvite: 'invite',
  profile: 'privacy',
  blocked: 'blocked',
};

type NetworkSide = 'space' | 'sphere';
const SPHERE: readonly Page[] = ['discover', 'suggested', 'invite'];
const sideOf = (p: Page): NetworkSide => (SPHERE.includes(p) ? 'sphere' : 'space');
/** Your own people on one side, everybody else on the other. */
const SIDES: Side<NetworkSide>[] = [
  {
    id: 'space',
    title: 'Social Space',
    text: 'Your people, their news and requests',
    icon: UsersRound,
    background: 'linear-gradient(120deg, #be185d, #db2777 55%, #c2410c)',
    ink: '#ffffff',
    testId: 'side-space',
  },
  {
    id: 'sphere',
    title: 'Social Sphere',
    text: 'Discover new people by interest',
    icon: Orbit,
    background: 'linear-gradient(120deg, #3730a3, #1d4ed8 55%, #0e7490)',
    ink: '#ffffff',
    testId: 'side-sphere',
  },
];

/**
 * The Network section (docs/network.md): discover people, look after who you know, and decide
 * what others see of you. The Console names it and switches its parts. The panels show the same
 * page without what they don't have (`isConnect`).
 */
export function PeopleScreen({
  onMessage,
  initialTab = 'everyone',
}: {
  /** Null while messages are switched off. */
  onMessage: ((userId: string) => void) | null;
  initialTab?: PeopleTab;
}) {
  const panel = isConnect();
  const { name } = useNetworkSection();
  const { editProfile } = useProfileViewer();
  const config = useNetworkConfig();
  const [page, setPage] = React.useState<Page>(PAGE_OF[initialTab]);
  const requests = useNet<Requests>('/v1/network/requests', ['requests']);
  const me = useNet<NetworkProfile>('/v1/network/me', ['profile', 'connections', 'follows']);
  const parts = config?.parts;
  const counts = me.data?.counts;
  const waiting = requests.data?.incoming.length ?? 0;
  const top = React.useRef<HTMLDivElement>(null);
  const open = (p: Page) => {
    setPage(p);
    top.current?.scrollTo({ top: 0 });
  };
  const nav: { id: Page; label: string; icon: LucideIcon; count?: number | null; hot?: boolean }[] =
    [
      { id: 'discover', label: 'Discover', icon: Compass },
      ...(parts?.suggestions
        ? [{ id: 'suggested' as const, label: 'Suggested', icon: Sparkles }]
        : []),
      { id: 'requests', label: 'Requests', icon: Inbox, count: waiting || null, hot: true },
      { id: 'connections', label: 'Connections', icon: UsersRound, count: counts?.connections },
      ...(parts?.follow && !panel
        ? [
            {
              id: 'follows' as const,
              label: 'Followers & following',
              icon: UserRoundSearch,
              count: counts ? (counts.followers ?? 0) + (counts.following ?? 0) : null,
            },
          ]
        : []),
      ...(parts?.invites && !panel
        ? [{ id: 'invite' as const, label: 'Invite people', icon: Send }]
        : []),
      // In a panel these two are in Settings, and only there.
      ...(panel
        ? []
        : [
            { id: 'blocked' as const, label: 'Blocked', icon: Ban },
            { id: 'privacy' as const, label: 'Privacy & visibility', icon: Settings2 },
          ]),
    ];
  const side = sideOf(page);
  const pages = nav.filter((n) => sideOf(n.id) === side);
  // Each side opens where it was left.
  const last = React.useRef<Record<NetworkSide, Page>>({
    space: 'connections',
    sphere: 'discover',
  });
  React.useEffect(() => {
    last.current[side] = page;
  }, [side, page]);
  if (config && !config.enabled)
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center p-6">
        <StateView
          state="empty"
          title={`${name} is switched off`}
          description="Your connections and chats are still there. You can write to people from Messages."
        />
      </main>
    );
  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="network-screen">
      <header className="@container shrink-0 border-b border-border px-3 py-2.5 sm:px-5">
        <h1 className="sr-only">{name}</h1>
        <SideSwitch
          id="network"
          label={name}
          testId="network-sides"
          value={side}
          onChange={(to) =>
            // Somebody asks to connect: that comes first.
            open(to === 'space' && waiting ? 'requests' : last.current[to])
          }
          className="mx-auto max-w-[860px]"
          sides={SIDES.map((x) => ({ ...x, badge: x.id === 'space' ? waiting : 0 }))}
        />
      </header>
      <div
        role="tablist"
        aria-label={name}
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 lg:hidden"
      >
        {pages.map((n) => (
          <button
            key={n.id}
            type="button"
            role="tab"
            aria-selected={page === n.id}
            onClick={() => open(n.id)}
            data-testid={`network-nav-${n.id}`}
            className={cn(
              'flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-meta transition-colors',
              page === n.id ? 'bg-accent-soft font-semibold text-text' : 'text-text-muted',
            )}
          >
            <n.icon className="size-4" aria-hidden />
            {n.label}
            {n.hot && n.count ? <Badge tone="accent">{n.count}</Badge> : null}
          </button>
        ))}
      </div>
      <div ref={top} className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken/40">
        <div className="flex items-start gap-5 px-3 py-4 sm:p-5">
          <aside className="sticky top-5 hidden w-60 shrink-0 flex-col gap-3 lg:flex">
            <MeCard me={me.data} />
            <nav
              aria-label={name}
              className="rounded-2xl border border-border bg-surface p-1.5 shadow-sm"
            >
              {pages.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  aria-current={page === n.id ? 'page' : undefined}
                  onClick={() => open(n.id)}
                  data-testid={`network-nav-${n.id}`}
                  className={cn(
                    'flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-start text-label font-normal transition-colors',
                    page === n.id
                      ? 'bg-accent-soft font-medium text-text'
                      : 'text-text-muted hover:bg-surface-raised hover:text-text',
                  )}
                >
                  <n.icon className="size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{n.label}</span>
                  {n.count ? (
                    n.hot ? (
                      <Badge tone="accent">{n.count}</Badge>
                    ) : (
                      <span className="text-meta tabular-nums text-text-subtle">{n.count}</span>
                    )
                  ) : null}
                </button>
              ))}
            </nav>
            <AllowanceMeter
              config={config}
              className="rounded-2xl border border-border bg-surface p-3.5 shadow-sm"
            />
          </aside>
          <div className="flex min-w-0 flex-1 flex-col gap-5" key={page}>
            {page === 'discover' ? (
              <Discover onMessage={onMessage} panel={panel} onSuggested={() => open('suggested')} />
            ) : page === 'suggested' ? (
              <SuggestedPage
                onMessage={onMessage}
                onProfile={() => editProfile('more')}
                onDiscover={() => open('discover')}
              />
            ) : page === 'requests' ? (
              <>
                <AllowanceMeter config={config} className="px-1 lg:hidden" />
                <RequestsView data={requests.data} follows={!panel} />
              </>
            ) : page === 'connections' ? (
              <>
                <Statuses onMessage={onMessage} />
                <ConnectionsView onMessage={onMessage} onDiscover={() => open('discover')} />
              </>
            ) : page === 'follows' ? (
              <FollowsView
                onMessage={onMessage}
                initial={initialTab === 'following' ? 'following' : 'followers'}
              />
            ) : page === 'invite' ? (
              <InviteView
                onMessage={onMessage ?? (() => undefined)}
                initial={initialTab === 'toinvite' ? 'later' : 'link'}
              />
            ) : page === 'blocked' ? (
              <Blocked />
            ) : (
              <ProfilePrivacy />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function Discover({
  onMessage,
  panel,
  onSuggested,
}: {
  onMessage: ((id: string) => void) | null;
  panel: boolean;
  onSuggested: () => void;
}) {
  const parts = useNetworkConfig()?.parts;
  const [typed, setTyped] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [topic, setTopic] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const home = !query && !topic && !searching;
  if (parts && !parts.discovery)
    return parts.suggestions ? (
      <PeopleYouMayKnow onMessage={onMessage} split />
    ) : (
      <StateView
        state="empty"
        title="Discovering people is switched off"
        description="Your connections and requests are still here."
      />
    );
  return (
    <>
      {panel ? null : (
        <PeopleSearchBar
          value={typed}
          onChange={(v) => {
            setTyped(v);
            if (!v) setQuery('');
          }}
          onSubmit={(q) => {
            setTopic('');
            setQuery(q);
          }}
        />
      )}
      {query ? (
        <DiscoverPeople
          onMessage={onMessage ?? (() => undefined)}
          q={query}
          onClearQuery={() => {
            setQuery('');
            setTyped('');
          }}
        />
      ) : (
        <>
          <Topics value={topic} onChange={setTopic} />
          {home ? (
            <>
              {parts?.recentlyActive ? <RecentlyActive /> : null}
              {parts?.suggestions ? (
                <PeopleYouMayKnow onMessage={onMessage} onMore={onSuggested} split />
              ) : null}
            </>
          ) : null}
          <Everyone
            onMessage={onMessage}
            search={panel}
            topic={topic}
            onSearching={panel ? setSearching : undefined}
          />
        </>
      )}
    </>
  );
}

/** What to browse by. For members of a panel it is one list: their account has no work side. */
function Topics({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const groups: [string, readonly string[]][] = isConnect()
    ? [['Interests', [...NETWORK_TOPICS.Social, ...NETWORK_TOPICS.Professional]]]
    : Object.entries(NETWORK_TOPICS);
  return (
    <div role="group" aria-label="Browse by topic" className="flex flex-col gap-2">
      {groups.map(([group, topics]) => (
        <div key={group} className="flex items-center gap-2">
          <span className="w-[5.25rem] shrink-0 text-meta text-text-subtle">{group}</span>
          <div className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {topics.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={value === t}
                onClick={() => onChange(value === t ? '' : t)}
                className={cn(
                  'h-7 shrink-0 rounded-full border px-3 text-meta transition-colors',
                  value === t
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** You, small: how others see you first, and how complete your profile is (only you see that). */
function MeCard({ me }: { me: NetworkProfile | undefined }) {
  const mine = useMyProfile();
  const { openProfile, completeProfile } = useProfileViewer();
  const { data: completion } = useCompletion();
  if (!me) return null;
  const p = mine.data;
  const cover = p?.bannerUrl ? toApiUrl(p.bannerUrl) : null;
  const percent = completion?.parts.length ? completionPercent(completion.parts) : 100;
  const open = completion?.parts.flatMap((x) => x.missing)[0];
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      <div
        className="relative aspect-[4.2] overflow-hidden"
        style={{ background: bannerGradient(me.displayName + me.userId) }}
        aria-hidden
      >
        {cover && p?.bannerFraming ? (
          <FramedImage src={cover} framing={p.bannerFraming} size={p.bannerFraming} aspect={4.2} />
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => openProfile(me.userId)}
        className="-mt-6 flex w-full flex-col items-center px-3 pb-3 text-center"
      >
        <span className="rounded-full bg-surface p-[3px]">
          <Avatar
            name={me.displayName}
            src={me.avatarUrl ? toApiUrl(me.avatarUrl) : null}
            size="lg"
            className="[&>span:first-child]:size-12 [&>span:first-child]:text-label"
          />
        </span>
        <span className="mt-1 max-w-full truncate text-label font-semibold text-text">
          {me.displayName}
          <BlueTick userId={me.userId} />
        </span>
        <span className="line-clamp-2 text-[12.5px] leading-4 text-text-muted">
          {me.headline || `@${me.handle}`}
        </span>
      </button>
      {percent < 100 ? (
        <button
          type="button"
          onClick={() => completeProfile()}
          className="w-full border-t border-border px-3.5 py-2.5 text-start hover:bg-surface-raised"
          data-testid="network-completion"
        >
          <span className="flex justify-between text-[12px] text-text-muted">
            <span>Profile {percent}% complete</span>
          </span>
          <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-sunken">
            <span
              className="block h-full rounded-full bg-accent"
              style={{ width: `${percent}%` }}
            />
          </span>
          {open ? (
            <span className="mt-1.5 block truncate text-[12px] text-accent">{open.label}</span>
          ) : null}
        </button>
      ) : null}
    </div>
  );
}

function InviteView({
  onMessage,
  initial,
}: {
  onMessage: (id: string) => void;
  initial: 'link' | 'later';
}) {
  const [tab, setTab] = React.useState<'link' | 'person' | 'later'>(initial);
  return (
    <>
      <Pills
        label="Invite"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'link', label: 'Your link' },
          { id: 'person', label: 'Email or text' },
          { id: 'later', label: 'To invite' },
        ]}
      />
      {tab === 'link' ? (
        <InviteHub />
      ) : tab === 'person' ? (
        <Invite />
      ) : (
        <ToInviteList onMessage={onMessage} />
      )}
    </>
  );
}
