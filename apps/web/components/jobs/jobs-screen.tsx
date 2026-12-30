'use client';
import * as React from 'react';
import { BriefcaseBusiness, FolderHeart, Plus, type LucideIcon } from 'lucide-react';
import type { Job } from '@sampledge/contracts';
import { Skeleton, StateView, cn } from '@sampledge/ui';
import { NO_JOB_SEARCH, useJobSetup, type JobFocus, type JobSearch } from '@/lib/jobs';
import { JobForm } from './job-form';
import { JobChips, JobFilterButton, JobResults, JobSearchBox } from './job-list';
import { JobView } from './job-view';
import { ApplicationView, Applications, MyJobs } from './my-jobs';

type Tab = 'jobs' | 'post' | 'mine';
type Page =
  | { at: 'tab' }
  | { at: 'job'; jobId: string }
  | { at: 'edit'; job: Job }
  | { at: 'applications'; jobId: string }
  | { at: 'application'; id: string };
/**
 * Jobs (docs/jobs.md): the list, the form and "My jobs", and nothing else. The same screen in
 * SampConnect's own app and in the panels.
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
  const [tab, setTab] = React.useState<Tab>('jobs');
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
  const page: Page = stack.at(-1) ?? { at: 'tab' };
  const top = React.useRef<HTMLDivElement>(null);
  const place = React.useRef(0);
  const go = (p: Page) => {
    if (!stack.length) place.current = top.current?.scrollTop ?? 0;
    setStack([...stack, p]);
    top.current?.scrollTo({ top: 0 });
  };
  const back = () => {
    const left = stack.slice(0, -1);
    setStack(left);
    // The list is still where it was.
    if (!left.length) requestAnimationFrame(() => top.current?.scrollTo({ top: place.current }));
  };
  const show = (t: Tab) => {
    setStack([]);
    setTab(t);
    top.current?.scrollTo({ top: 0 });
  };
  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = [
    { id: 'jobs', label: 'Jobs', icon: BriefcaseBusiness },
    ...(setup?.posting ? [{ id: 'post' as const, label: 'Post a job', icon: Plus }] : []),
    { id: 'mine', label: 'My jobs', icon: FolderHeart },
  ];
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
  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="jobs-screen">
      <header className="shrink-0 border-b border-border px-2 sm:px-4">
        <h1 className="sr-only">Jobs</h1>
        <div
          role="tablist"
          aria-label="Jobs"
          className="mx-auto flex max-w-[1240px] gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => show(t.id)}
              data-testid={`jobs-tab-${t.id}`}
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
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-3 py-4 sm:p-5">
          {!setup ? <Skeleton className="h-64 rounded-2xl" /> : null}
          {setup && page.at === 'job' ? (
            <div className="mx-auto w-full max-w-4xl" key={page.jobId}>
              <JobView
                jobId={page.jobId}
                setup={setup}
                onBack={back}
                onEdit={(job) => go({ at: 'edit', job })}
                onApplications={(j) => go({ at: 'applications', jobId: j.jobId })}
              />
            </div>
          ) : null}
          {setup && page.at === 'edit' ? (
            <JobForm job={page.job} setup={setup} onCancel={back} onDone={back} />
          ) : null}
          {page.at === 'applications' ? (
            <Applications
              jobId={page.jobId}
              onBack={back}
              onOpen={(id) => go({ at: 'application', id })}
            />
          ) : null}
          {page.at === 'application' ? (
            <ApplicationView
              key={page.id}
              applicationId={page.id}
              onBack={back}
              onOpenJob={(jobId) => go({ at: 'job', jobId })}
            />
          ) : null}
          {setup && tab === 'jobs' ? (
            <div className={cn('flex flex-col gap-3', page.at !== 'tab' && 'hidden')}>
              <div className="flex items-center gap-2">
                <JobSearchBox
                  value={query.text}
                  onChange={(text) =>
                    setQuery({ ...query, text, sort: text ? query.sort : 'best' })
                  }
                />
                <JobFilterButton value={query} onChange={setQuery} />
              </div>
              <JobChips value={query} onChange={setQuery} />
              <JobResults
                query={query}
                onQuery={setQuery}
                onOpen={(jobId) => go({ at: 'job', jobId })}
                onPost={setup.posting ? () => show('post') : null}
              />
            </div>
          ) : null}
          {setup?.posting && tab === 'post' && page.at === 'tab' ? (
            <JobForm
              job={null}
              setup={setup}
              onDone={(j) => {
                setTab('mine');
                setStack([{ at: 'job', jobId: j.jobId }]);
                top.current?.scrollTo({ top: 0 });
              }}
            />
          ) : null}
          {setup && tab === 'mine' && page.at === 'tab' ? (
            <MyJobs
              onOpenJob={(jobId) => go({ at: 'job', jobId })}
              onApplications={(jobId) => go({ at: 'applications', jobId })}
              onApplication={(id) => go({ at: 'application', id })}
              onPost={setup.posting ? () => show('post') : null}
              onJobs={() => show('jobs')}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}
