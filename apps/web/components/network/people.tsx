'use client';
import * as React from 'react';
import {
  Ban,
  Compass,
  Inbox,
  Send,
  Settings2,
  SlidersHorizontal,
  UserRoundCog,
  UserRoundSearch,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  readSearch,
  type JobPage,
  type NetworkProfile,
  type PeopleGroup,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { isConnect } from '@/lib/connect-mode';
import { useNet, useNetworkConfig } from '@/lib/network';
import { useNetworkSection } from '@/lib/network-section';
import { useConnect } from '@/lib/connect';
import {
  NO_JOB_SEARCH,
  jobAsked,
  openJobs,
  useJobSetup,
  useJobsData,
  type JobSearch,
} from '@/lib/jobs';
import { JobCard } from '../jobs/job-card';
import { JobChips, JobFilterButton, JobResults } from '../jobs/job-list';
import { Statuses } from '../connect/home';
import { useProfileViewer } from '../profile/profile-viewer';
import { AllowanceMeter } from './connect';
import { DiscoverPeople, InviteHub, ToInviteList } from './discover';
import { Everyone } from './everyone';
import { NO_QUERY, PeopleToolbar, isAsked, useNetworkLook, type PeopleQuery } from './filters';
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
import { NetworkPreferences, useSetPrivacy } from './preferences';
import { ProfilePrivacy } from './profile-privacy';
import { DiscoverSections, PeopleYouMayKnow, RecentlyActive, SuggestedPage } from './suggestions';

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
      { id: 'requests', label: 'Requests', icon: Inbox, count: waiting || null, hot: true },
      { id: 'connections', label: 'Connections', icon: UsersRound, count: counts?.connections },
      ...(parts?.follow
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
      <header className="shrink-0 border-b border-border px-2 sm:px-4">
        <h1 className="sr-only">{name}</h1>
        <div
          role="tablist"
          aria-label={name}
          className="mx-auto flex max-w-[1240px] gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {nav.map((n) => {
            const on = page === n.id || (n.id === 'discover' && page === 'suggested');
            return (
              <button
                key={n.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => open(n.id)}
                data-testid={`network-nav-${n.id}`}
                className={cn(
                  'relative flex h-12 shrink-0 items-center gap-1.5 px-3 text-label font-normal transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-full after:transition-colors',
                  on
                    ? 'font-semibold text-text after:bg-accent'
                    : 'text-text-muted after:bg-transparent hover:text-text',
                )}
              >
                <n.icon className="hidden size-4 sm:block" aria-hidden />
                {n.label}
                {n.count ? (
                  n.hot ? (
                    <Badge tone="accent">{n.count}</Badge>
                  ) : (
                    <span className="text-meta tabular-nums text-text-subtle">{n.count}</span>
                  )
                ) : null}
              </button>
            );
          })}
        </div>
      </header>
      <div ref={top} className="min-h-0 flex-1 overflow-y-auto bg-surface-sunken/40">
        <div className="mx-auto max-w-[1240px] px-3 py-4 sm:p-5">
          <div className="flex min-w-0 flex-1 flex-col gap-5" key={page}>
            {page === 'discover' ? (
              <Discover
                onMessage={onMessage}
                panel={panel}
                requests={requests.data}
                onRequests={() => open('requests')}
                onSuggested={() => open('suggested')}
              />
            ) : page === 'suggested' ? (
              <SuggestedPage
                onMessage={onMessage}
                onProfile={() => editProfile('more')}
                onDiscover={() => open('discover')}
              />
            ) : page === 'requests' ? (
              <>
                <AllowanceMeter config={config} className="max-w-sm px-1" />
                <RequestsView data={requests.data} follows />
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

/** Somebody asks to connect: one line above everything else, until it is answered. */
function Waiting({ requests, onOpen }: { requests: Requests | undefined; onOpen: () => void }) {
  const list = requests?.incoming ?? [];
  if (!list.length) return null;
  const names = list.slice(0, 2).map((r) => r.person.displayName);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="requests-waiting"
      className="flex w-full items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft p-2.5 pe-4 text-start shadow-sm transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
    >
      <span className="flex shrink-0 -space-x-3 rtl:space-x-reverse">
        {list.slice(0, 3).map((r) => (
          <span key={r.requestId} className="rounded-full bg-surface p-[2px]">
            <Avatar
              name={r.person.displayName}
              src={r.person.avatarUrl ? toApiUrl(r.person.avatarUrl) : null}
              size="md"
            />
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">
          {names.join(', ')}
          {list.length > 2 ? ` +${list.length - 2}` : ''}
        </span>
        <span className="block text-meta text-text-muted">
          {list.length === 1 ? 'Wants to connect with you' : 'Want to connect with you'}
        </span>
      </span>
      <span className="shrink-0 text-meta font-semibold text-accent">Answer</span>
    </button>
  );
}

/** What a search shows. The words stay when the tab changes. */
type Results = 'all' | 'people' | 'jobs' | 'hiring' | 'freelance';
const RESULT_TABS: { id: Results; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'hiring', label: 'Hiring' },
  { id: 'freelance', label: 'Services & Freelancers' },
];
function ResultTabs({
  value,
  onChange,
  jobs,
}: {
  value: Results;
  onChange: (v: Results) => void;
  jobs: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label="Results"
      className="scroll-fade-x -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {RESULT_TABS.filter((t) => jobs || t.id !== 'jobs').map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          data-testid={`results-${t.id}`}
          className={cn(
            'relative h-10 shrink-0 px-2.5 text-label transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t-full',
            value === t.id
              ? 'font-semibold text-text after:bg-accent'
              : 'font-normal text-text-muted hover:text-text',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** The first jobs for the words, above the people. */
function JobsForWords({ text, onAll }: { text: string; onAll: () => void }) {
  const [words, setWords] = React.useState(text);
  React.useEffect(() => {
    const id = setTimeout(() => setWords(text), 300);
    return () => clearTimeout(id);
  }, [text]);
  const { data } = useJobsData<JobPage>(`?limit=3&q=${encodeURIComponent(words)}`);
  if (!data?.items.length) return null;
  const n = data.total ?? data.items.length;
  return (
    <section aria-label="Jobs" data-testid="jobs-for-words">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h2 className="min-w-0 truncate text-label font-semibold text-text">
          {words} –{' '}
          <span className="font-normal text-text-subtle">
            {n.toLocaleString()} {n === 1 ? 'job' : 'jobs'} found
          </span>
        </h2>
        <Button size="sm" variant="ghost" className="rounded-full" onClick={onAll}>
          See all
        </Button>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))] gap-3">
        {data.items.map((j) => (
          <li key={j.jobId} className="min-w-0">
            <JobCard job={j} onOpen={() => openJobs({ jobId: j.jobId })} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Discover({
  onMessage,
  panel,
  requests,
  onRequests,
  onSuggested,
}: {
  onMessage: ((id: string) => void) | null;
  panel: boolean;
  requests: Requests | undefined;
  onRequests: () => void;
  onSuggested: () => void;
}) {
  const parts = useNetworkConfig()?.parts;
  const { me, view, setView } = useNetworkLook();
  const setPrivacy = useSetPrivacy();
  const [query, setQuery] = React.useState<PeopleQuery>(NO_QUERY);
  const [settings, setSettings] = React.useState(false);
  /** The search with degrees, open to work and saved leads (SampConnect's own app). */
  const [full, setFull] = React.useState(false);
  const group = (g: PeopleGroup) => setQuery({ ...NO_QUERY, sort: query.sort, groups: [g] });
  const text = (v: string) => setQuery({ ...query, text: v });
  const connect = useConnect();
  const jobSetup = useJobSetup(!connect || connect.has('jobs'));
  const jobs = !!jobSetup?.enabled;
  const [chosen, setChosen] = React.useState<Results | null>(null);
  const [jobQuery, setJobQuery] = React.useState<JobSearch>(NO_JOB_SEARCH);
  const words = query.text.trim();
  React.useEffect(() => {
    if (!words) setChosen(null);
  }, [words]);
  // "sales jobs in india" already says which tab.
  const results: Results = chosen ?? (jobs && words && readSearch(words).jobs ? 'jobs' : 'all');
  const showJobs = !!words && jobs && results === 'jobs';
  const status = results === 'hiring' ? 'hiring' : results === 'freelance' ? 'freelance' : null;
  const asked: PeopleQuery =
    words && status ? { ...query, picks: { ...query.picks, status: [status] } } : query;
  const look: JobSearch = { ...jobQuery, text: query.text };
  if (parts && !parts.discovery)
    return parts.suggestions ? (
      <PeopleYouMayKnow onMessage={onMessage} />
    ) : (
      <StateView
        state="empty"
        title="Discovering people is switched off"
        description="Your connections and requests are still here."
      />
    );
  return (
    <>
      <PeopleToolbar
        value={query}
        onChange={(q) => {
          setFull(false);
          setQuery(q);
        }}
        onNearby={me && !me.privacy.nearby ? () => setSettings(true) : undefined}
        search={
          panel ? undefined : <PeopleSearchBar value={query.text} onChange={text} onSubmit={text} />
        }
        tabs={words ? <ResultTabs value={results} onChange={setChosen} jobs={jobs} /> : undefined}
        other={
          showJobs
            ? {
                filters: <JobFilterButton value={look} onChange={setJobQuery} />,
                chips: <JobChips value={look} onChange={setJobQuery} />,
              }
            : undefined
        }
        end={
          <Button
            variant="secondary"
            aria-label="Your Network, your way"
            title="Your Network, your way"
            className="h-11 w-11 shrink-0 rounded-full p-0"
            onClick={() => setSettings(true)}
            data-testid="network-settings"
          >
            <UserRoundCog />
          </Button>
        }
      >
        {panel
          ? undefined
          : (close) => (
              <Button
                type="button"
                variant="ghost"
                className="justify-start rounded-full"
                onClick={() => {
                  close();
                  setFull(true);
                }}
                data-testid="full-search"
              >
                <SlidersHorizontal /> Search by connection, open to work and more
              </Button>
            )}
      </PeopleToolbar>
      {showJobs ? (
        <JobResults
          query={look}
          onQuery={(q) => {
            setJobQuery(q);
            if (!jobAsked(q)) text('');
          }}
          onOpen={(jobId) => openJobs({ jobId })}
          onPost={null}
        />
      ) : full ? (
        <DiscoverPeople
          onMessage={onMessage ?? (() => undefined)}
          q={query.text}
          onClearQuery={() => text('')}
        />
      ) : (
        <>
          {isAsked(query) ? null : (
            <>
              <Waiting requests={requests} onOpen={onRequests} />
              {parts?.recentlyActive ? <RecentlyActive /> : null}
              {parts?.suggestions ? (
                <PeopleYouMayKnow onMessage={onMessage} onMore={onSuggested} />
              ) : null}
              <DiscoverSections
                onMessage={onMessage}
                onGroup={group}
                onTopic={(t) =>
                  setQuery({ ...NO_QUERY, sort: query.sort, fields: { interest: t } })
                }
                onNearby={() => void setPrivacy({ nearby: !me?.privacy.nearby })}
              />
            </>
          )}
          {words && jobs && results === 'all' ? (
            <JobsForWords text={words} onAll={() => setChosen('jobs')} />
          ) : null}
          <Everyone
            onMessage={onMessage}
            query={asked}
            onQuery={setQuery}
            view={view}
            onView={setView}
          />
        </>
      )}
      {settings ? <NetworkPreferences onClose={() => setSettings(false)} /> : null}
    </>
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
