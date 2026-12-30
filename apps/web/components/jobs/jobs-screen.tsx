'use client';
import * as React from 'react';
import {
  Bookmark,
  BriefcaseBusiness,
  LayoutGrid,
  Plus,
  Search,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { Job, JobApplication, JobHome, MyJobs as MyJobsData } from '@sampledge/contracts';
import { Skeleton, StateView, cn } from '@sampledge/ui';
import {
  NO_JOB_SEARCH,
  jobAsked,
  useJobSetup,
  useJobsChanged,
  useJobsData,
  type JobFocus,
  type JobSearch,
} from '@/lib/jobs';
import { ApplyToJob } from './apply';
import { Applicants } from './applicants';
import { CategoryRow, DiscoverHome, ForYou } from './discover';
import { JobChips, JobResults, JobSearchBar } from './job-list';
import { BackButton, JobView } from './job-view';
import { PageHead } from './looks';
import { ApplicationView, MyApplications } from './my-applications';
import { MyJobs } from './my-jobs';
import { PostJob, type PostStart } from './post/post-job';
import { ShareJobWindow } from './share-job';

type Side = 'find' | 'hire';
type Tab = 'discover' | 'for-you' | 'saved' | 'applications' | 'my-jobs' | 'post' | 'applicants';
type Page =
  | { at: 'job'; jobId: string }
  | { at: 'apply'; jobId: string }
  | { at: 'application'; id: string }
  | { at: 'edit'; start: PostStart };
const SIDE_OF: Record<Tab, Side> = {
  discover: 'find',
  'for-you': 'find',
  saved: 'find',
  applications: 'find',
  'my-jobs': 'hire',
  post: 'hire',
  applicants: 'hire',
};
const SAVED: JobSearch = { ...NO_JOB_SEARCH, yes: ['saved'], sort: 'newest' };

/**
 * Jobs (docs/jobs.md): finding a job and hiring, two views of one section and of one account. The same
 * screen in SampConnect's own app and in the panels.
 */
export function JobsScreen({
  focus,
  onFocused,
}: {
  focus?: JobFocus | null;
  /** The focus was used: the menu opens the list next time. */
  onFocused?: () => void;
}) {
  const focused = React.useRef(onFocused);
  React.useEffect(() => focused.current?.(), []);
  const setup = useJobSetup();
  const [tab, setTab] = React.useState<Tab>('discover');
  const [query, setQuery] = React.useState<JobSearch>(() => ({
    ...NO_JOB_SEARCH,
    by: focus?.by ?? null,
  }));
  /** Each page remembers where it was opened from. */
  const [stack, setStack] = React.useState<Page[]>(() =>
    focus?.applicationId
      ? [{ at: 'application', id: focus.applicationId }]
      : focus?.jobId
        ? [{ at: 'job', jobId: focus.jobId }]
        : [],
  );
  const [start, setStart] = React.useState<{ n: number; at: PostStart }>({
    n: 0,
    at: { kind: 'new' },
  });
  /** Whose applications are read, and which one of them is open. */
  const [who, setWho] = React.useState<{ jobId: string | null; open: string | null }>({
    jobId: null,
    open: null,
  });
  const mine = useJobsData<MyJobsData>(setup?.enabled ? '/mine' : null);
  const home = useJobsData<JobHome>(setup?.enabled && setup.discovery ? '/home' : null);
  useJobsChanged(() => {
    void mine.reload();
    void home.reload();
  });
  const page = stack.at(-1) ?? null;
  const side: Side = page?.at === 'edit' ? 'hire' : page?.at === 'apply' ? 'find' : SIDE_OF[tab];
  const top = React.useRef<HTMLDivElement>(null);
  const place = React.useRef(0);
  const up = () => top.current?.scrollTo({ top: 0 });
  const go = (p: Page) => {
    if (!stack.length) place.current = top.current?.scrollTop ?? 0;
    setStack([...stack, p]);
    up();
  };
  const back = () => {
    const left = stack.slice(0, -1);
    setStack(left);
    // The list is still where it was.
    if (!left.length) requestAnimationFrame(() => top.current?.scrollTo({ top: place.current }));
    else up();
  };
  const show = (t: Tab) => {
    setStack([]);
    setTab(t);
    up();
  };
  const post = (at: PostStart = { kind: 'new' }) => {
    setStart((s) => ({ n: s.n + 1, at }));
    show('post');
  };
  const search = (q: JobSearch) => {
    setQuery(q);
    show('discover');
  };
  const read = (jobId: string | null) => {
    setWho({ jobId, open: null });
    show('applicants');
  };
  const open = (jobId: string) => go({ at: 'job', jobId });
  const apply = (jobId: string) => go({ at: 'apply', jobId });

  if (setup && !setup.enabled)
    return (
      <main className="flex min-w-0 flex-1 items-center justify-center p-6">
        <StateView
          state="empty"
          title="Jobs are switched off"
          description="Come back later. Nothing you posted or sent is lost."
        />
      </main>
    );
  const waiting = mine.data?.posted.reduce((n, j) => n + j.waiting, 0) ?? 0;
  const sent = mine.data?.applied.filter((a) => a.status !== 'withdrawn').length ?? 0;
  const tabs: { id: Tab; label: string; icon: LucideIcon; n?: number }[] =
    side === 'find'
      ? [
          { id: 'discover', label: 'Discover', icon: Search },
          { id: 'for-you', label: 'For you', icon: Sparkles },
          { id: 'saved', label: 'Saved', icon: Bookmark },
          { id: 'applications', label: 'My applications', icon: BriefcaseBusiness, n: sent },
        ]
      : [
          { id: 'my-jobs', label: 'My jobs', icon: LayoutGrid },
          ...(setup?.posting ? [{ id: 'post' as const, label: 'Post a job', icon: Plus }] : []),
          { id: 'applicants', label: 'Applicants', icon: UsersRound, n: waiting },
        ];
  const onTab = !page;
  const asked = jobAsked(query) || query.sort === 'newest';
  const newJob = setup?.posting ? () => post() : null;
  return (
    <main
      className="jb flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      data-side={side}
      data-testid="jobs-screen"
    >
      <h1 className="sr-only">Jobs</h1>
      <div className="jb-room flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-border bg-surface/80 px-3 sm:px-5">
          <div className="mx-auto flex max-w-[1280px] flex-col @min-[760px]/jb:flex-row @min-[760px]/jb:items-center @min-[760px]/jb:gap-4">
            <TabRow
              tabs={tabs}
              at={tab}
              onShow={(t) => {
                // Pressed again, it is the front page again.
                if (t === 'discover' && tab === t && !page) setQuery(NO_JOB_SEARCH);
                if (t === 'post') post();
                else show(t);
              }}
            />
            <div
              role="group"
              aria-label="What are you here for?"
              className="mb-2 grid shrink-0 grid-cols-2 rounded-full bg-surface-sunken p-1 @min-[760px]/jb:mb-0"
            >
              {(
                [
                  ['find', 'Find a job', Search, 'discover'],
                  ['hire', 'I am hiring', UsersRound, 'my-jobs'],
                ] as const
              ).map(([id, label, Icon, first]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={side === id}
                  onClick={() => side !== id && show(first)}
                  data-testid={`jobs-side-${id}`}
                  className={cn(
                    'inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-[14.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4',
                    side === id ? 'jb-main' : 'text-text-muted hover:text-text',
                  )}
                >
                  <Icon aria-hidden /> {label}
                </button>
              ))}
            </div>
          </div>
        </header>
        <div ref={top} className="jb-wash min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-3 py-4 sm:px-5 sm:py-6">
            {!setup ? <Skeleton className="h-64 rounded-3xl" /> : null}
            {setup && page?.at === 'job' ? (
              <JobView
                key={page.jobId}
                jobId={page.jobId}
                onBack={back}
                onOpen={open}
                onApply={(j) => apply(j.jobId)}
                onApplication={(jobId) => {
                  const a = mine.data?.applied.find((x) => x.job.jobId === jobId);
                  if (a) go({ at: 'application', id: a.applicationId });
                  else show('applications');
                }}
                onEdit={(job) => go({ at: 'edit', start: { kind: 'edit', job } })}
                onCopy={(job) => post({ kind: 'copy', job })}
                onApplicants={(j) => read(j.jobId)}
                onCompany={(c) =>
                  search({ ...NO_JOB_SEARCH, company: { companyId: c.companyId, name: c.name } })
                }
              />
            ) : null}
            {setup && page?.at === 'apply' ? (
              <Applying
                key={page.jobId}
                jobId={page.jobId}
                onLeave={back}
                onSent={() => show('applications')}
              />
            ) : null}
            {setup && page?.at === 'edit' ? (
              <PostJob
                start={page.start}
                setup={setup}
                onLeave={back}
                onOpen={(jobId) => {
                  setStack([{ at: 'job', jobId }]);
                  up();
                }}
                onAgain={() => post()}
              />
            ) : null}
            {page?.at === 'application' ? (
              <Application
                key={page.id}
                id={page.id}
                onBack={back}
                onOpenJob={open}
                onMine={(a) => {
                  setWho({ jobId: a.job.jobId, open: a.applicationId });
                  show('applicants');
                }}
              />
            ) : null}
            {setup && tab === 'discover' ? (
              <div className={cn('flex min-w-0 flex-col gap-4', !onTab && 'hidden')}>
                {setup.discovery ? (
                  <>
                    <JobSearchBar value={query} onChange={setQuery} />
                    {asked ? <JobChips value={query} onChange={setQuery} /> : null}
                    <CategoryRow
                      value={query}
                      onChange={setQuery}
                      counts={home.data?.categories ?? null}
                    />
                    {asked ? (
                      <JobResults
                        query={query}
                        onQuery={setQuery}
                        onOpen={open}
                        onApply={apply}
                        onPost={newJob}
                      />
                    ) : (
                      <DiscoverHome
                        home={home.data}
                        error={home.error}
                        reload={() => void home.reload()}
                        onSearch={search}
                        onOpen={open}
                        onApply={apply}
                        onPost={newJob}
                      />
                    )}
                  </>
                ) : (
                  <StateView
                    state="empty"
                    title="Looking for jobs is switched off"
                    description="Your applications and your own jobs are still here."
                  />
                )}
              </div>
            ) : null}
            {setup && onTab && tab === 'for-you' ? (
              <ForYou onOpen={open} onApply={apply} onDiscover={() => show('discover')} />
            ) : null}
            {setup && onTab && tab === 'saved' ? (
              <>
                <PageHead title="Saved" text="Jobs you want to come back to." />
                <JobResults
                  query={SAVED}
                  onQuery={search}
                  onOpen={open}
                  onApply={apply}
                  onPost={null}
                />
              </>
            ) : null}
            {setup && onTab && tab === 'applications' ? (
              <MyApplications
                onOpenJob={open}
                onOpen={(id) => go({ at: 'application', id })}
                onDiscover={() => show('discover')}
              />
            ) : null}
            {setup && onTab && tab === 'my-jobs' ? (
              <MyJobs
                onOpen={open}
                onApplicants={read}
                onEdit={(job) => go({ at: 'edit', start: { kind: 'edit', job } })}
                onCopy={(job) => post({ kind: 'copy', job })}
                onDraft={(draft) => post({ kind: 'draft', draft })}
                onPost={newJob}
              />
            ) : null}
            {setup?.posting && onTab && tab === 'post' ? (
              <PostJob
                key={start.n}
                start={start.at}
                setup={setup}
                onLeave={() => show('my-jobs')}
                onOpen={(jobId) => {
                  setTab('my-jobs');
                  setStack([{ at: 'job', jobId }]);
                  up();
                }}
                onAgain={() => post()}
              />
            ) : null}
            {setup && onTab && tab === 'applicants' ? (
              <Applicants
                jobId={who.jobId}
                open={who.open}
                onJob={(jobId) => setWho({ jobId, open: null })}
                onOpen={(o) => setWho((w) => ({ ...w, open: o }))}
                onMyJobs={() => show('my-jobs')}
              />
            ) : null}
          </div>
        </div>
      </div>
      <ShareJobWindow />
    </main>
  );
}

function TabRow({
  tabs,
  at,
  onShow,
}: {
  tabs: { id: Tab; label: string; icon: LucideIcon; n?: number }[];
  at: Tab;
  onShow: (t: Tab) => void;
}) {
  const row = React.useRef<HTMLElement>(null);
  // The one that is open stays in sight on a phone.
  React.useEffect(() => {
    const el = row.current;
    const now = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && now) el.scrollLeft = now.offsetLeft - (el.clientWidth - now.clientWidth) / 2;
  }, [at, tabs.length]);
  return (
    <nav
      ref={row}
      aria-label="Jobs"
      className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => {
        const on = at === t.id;
        return (
          <button
            key={t.id}
            type="button"
            aria-current={on ? 'page' : undefined}
            onClick={() => onShow(t.id)}
            data-testid={`jobs-tab-${t.id}`}
            className={cn(
              'relative inline-flex min-h-[52px] shrink-0 items-center gap-2 rounded-lg px-3 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-[17px]',
              on ? 'font-bold text-text' : 'font-medium text-text-muted hover:text-text',
            )}
          >
            <t.icon aria-hidden /> {t.label}
            {t.n ? (
              <span className="rounded-full bg-[color-mix(in_srgb,var(--jm)_13%,transparent)] px-2 py-0.5 text-[13px] font-bold text-[color:var(--jm-ink)]">
                {t.n}
              </span>
            ) : null}
            {on ? (
              <span
                aria-hidden
                className="jb-main jb-grow absolute inset-x-2.5 bottom-0 h-[3px] rounded-t-full"
              />
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}

/** The whole job is read first: a card doesn't say what is asked. */
function Applying({
  jobId,
  onLeave,
  onSent,
}: {
  jobId: string;
  onLeave: () => void;
  onSent: () => void;
}) {
  const { data: job, error } = useJobsData<Job>(`/${jobId}`);
  if (error && !job)
    return (
      <>
        <BackButton onClick={onLeave} />
        <StateView state="empty" title="This job is not here any more" description={error} />
      </>
    );
  if (!job) return <Skeleton className="h-96 rounded-3xl" />;
  return <ApplyToJob job={job} onLeave={onLeave} onSent={onSent} />;
}

/** From a notice: one's own application here, somebody else's among the applicants. */
function Application({
  id,
  onBack,
  onOpenJob,
  onMine,
}: {
  id: string;
  onBack: () => void;
  onOpenJob: (jobId: string) => void;
  onMine: (a: JobApplication) => void;
}) {
  const { data: a, setData, error } = useJobsData<JobApplication>(`/applications/${id}`);
  const mine = React.useRef(onMine);
  mine.current = onMine;
  React.useEffect(() => {
    if (a?.poster) mine.current(a);
  }, [a]);
  if (error && !a)
    return (
      <>
        <BackButton onClick={onBack} />
        <StateView state="empty" title="This application is gone" description={error} />
      </>
    );
  if (!a || a.poster) return <Skeleton className="h-96 rounded-3xl" />;
  return <ApplicationView a={a} onChange={setData} onBack={onBack} onOpenJob={onOpenJob} />;
}
