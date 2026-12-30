'use client';
import * as React from 'react';
import {
  BadgeCheck,
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  Send,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  JOB_CATEGORIES,
  JOB_TYPES,
  WORK_MODES,
  experienceText,
  type JobCard as JobCardData,
  type JobCategory,
  type JobCompanyCard,
  type JobHome,
  type JobPage,
  type JobWishes,
  type JobWishesState,
  type JobYes,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import {
  NO_JOB_SEARCH,
  jobPlace,
  jobsChanged,
  reasonText,
  timeLeft,
  useJobsApi,
  useJobsChanged,
  useJobsData,
  type JobSearch,
} from '@/lib/jobs';
import { JobCard, jobWith, payText } from './job-card';
import { CardsLoading, JobGrid } from './job-list';
import {
  CATEGORY_LOOK,
  Chips,
  CompanyLogo,
  Line,
  Nothing,
  PageHead,
  Rings,
  Tags,
  card,
  catStyle,
  field,
  mainBtn,
  sideBtn,
  whiteBtn,
  wire,
} from './looks';

/** What kind of work: one tap, as a row of pills. */
export function CategoryRow({
  value: q,
  onChange,
  counts,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
  /** The busiest first; what has no job is left out until everything is loaded. */
  counts: JobHome['categories'] | null;
}) {
  const list = counts?.length
    ? counts.map((c) => c.category)
    : (Object.keys(JOB_CATEGORIES) as JobCategory[]);
  // What is chosen stays in the row.
  const all = [...q.categories.filter((c) => !list.includes(c)), ...list];
  const pill = (on: boolean) =>
    cn(
      'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[14.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[17px]',
      on
        ? 'border-transparent font-semibold'
        : 'border-border bg-surface font-medium text-text hover:border-[var(--c,var(--jm))]',
    );
  return (
    <div
      role="group"
      aria-label="Categories"
      className="scroll-fade-x -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        aria-pressed={!q.categories.length}
        onClick={() => onChange({ ...q, categories: [] })}
        className={cn(pill(!q.categories.length), !q.categories.length && 'jb-main')}
      >
        <BriefcaseBusiness aria-hidden /> All
      </button>
      {all.map((c) => {
        const Icon = CATEGORY_LOOK[c].icon;
        const on = q.categories.includes(c);
        return (
          <button
            key={c}
            type="button"
            aria-pressed={on}
            style={catStyle(c)}
            data-testid={`job-category-${c}`}
            onClick={() =>
              onChange({
                ...q,
                categories: on ? q.categories.filter((x) => x !== c) : [...q.categories, c],
              })
            }
            className={cn(pill(on), on && 'jb-cat')}
          >
            <Icon className={on ? undefined : 'jb-ink'} aria-hidden /> {JOB_CATEGORIES[c]}
          </button>
        );
      })}
    </div>
  );
}

/** One job at a time, large, with the next one in reach. */
export function Spotlight({
  jobs,
  title,
  onOpen,
  onApply,
}: {
  jobs: JobCardData[];
  title: string;
  onOpen: (jobId: string) => void;
  onApply: (jobId: string) => void;
}) {
  const [at, setAt] = React.useState(0);
  const job = jobs[at % jobs.length]!;
  const next = jobs.length > 1 ? jobs[(at + 1) % jobs.length]! : null;
  const easy = job.easyApply && !job.mine && !job.applied;
  return (
    <section
      aria-label={title}
      style={catStyle(job.category)}
      className="jb-field grid min-w-0 items-center gap-6 rounded-[28px] p-5 @min-[900px]/jb:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)] @min-[900px]/jb:p-10"
      data-testid="job-spotlight"
    >
      <Rings faint />
      <div key={job.jobId} className="jb-side flex min-w-0 flex-col items-start gap-2.5">
        <p className="text-[15px] font-medium">
          {job.why[0] ? `${title}: ${lowerFirst(reasonText(job.why[0]))}` : title}
        </p>
        <h2 className="max-w-full break-words font-display text-[clamp(30px,5cqi,50px)] font-black leading-[1.07]">
          {job.title}
        </h2>
        <p className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 text-[17px]">
          <span className="min-w-0 break-words">{jobWith(job)}</span>
          {job.brand?.verified ? (
            <span className="inline-flex items-center gap-1 text-[14px] font-semibold">
              <BadgeCheck className="size-[18px]" aria-hidden /> Verified
            </span>
          ) : null}
        </p>
        <p className="font-display text-[24px] font-extrabold leading-tight">{payText(job)}</p>
        <ul className="flex flex-wrap gap-2">
          {[
            jobPlace(job),
            WORK_MODES[job.mode],
            JOB_TYPES[job.type],
            ...job.skills.slice(0, 3),
          ].map((x) => (
            <li
              key={x}
              className="max-w-full break-words rounded-full bg-white/15 px-3.5 py-1 text-[14px] font-medium"
            >
              {x}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2.5">
          {easy ? (
            <button type="button" className={whiteBtn} onClick={() => onApply(job.jobId)}>
              <Send aria-hidden /> Easy apply
            </button>
          ) : null}
          <button
            type="button"
            className={
              easy
                ? 'inline-flex min-h-11 items-center rounded-full border border-white/30 bg-white/15 px-5 text-[15px] font-semibold transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white'
                : whiteBtn
            }
            onClick={() => onOpen(job.jobId)}
          >
            View job
          </button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-3.5">
        <div
          key={job.jobId}
          className="jb-side hidden w-full max-w-[310px] flex-col items-center gap-3 rounded-[26px] bg-surface px-5 pb-4 pt-6 text-center text-text shadow-lg @min-[900px]/jb:flex"
        >
          <CompanyLogo brand={job.brand} name={jobWith(job)} className="size-[88px] text-[30px]" />
          <p className="max-w-full break-words text-[17px] font-bold leading-snug">
            {jobWith(job)}
          </p>
          <dl className="grid w-full grid-cols-2 gap-3 border-t-2 border-dashed border-border pt-3.5">
            <div className="min-w-0">
              <dt className="text-[13.5px] text-text-muted">Experience</dt>
              <dd className="break-words text-[15px] font-bold">{experienceText(job)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[13.5px] text-text-muted">Apply</dt>
              <dd className="break-words text-[15px] font-bold">{timeLeft(job).text}</dd>
            </div>
          </dl>
        </div>
        {next ? (
          <button
            type="button"
            onClick={() => setAt((at + 1) % jobs.length)}
            style={catStyle(next.category)}
            data-testid="job-next"
            className="group flex w-full items-center gap-3 rounded-full bg-surface p-2 text-start text-text shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white @min-[900px]/jb:max-w-[310px]"
          >
            <CompanyLogo
              brand={next.brand}
              name={jobWith(next)}
              className="size-11 rounded-full text-[14px]"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-text-muted">
                Next, {((at + 1) % jobs.length) + 1} of {jobs.length}
              </span>
              <span className="block truncate text-[15px] font-bold leading-tight">
                {next.title}
              </span>
            </span>
            <span className="jb-cat grid size-10 shrink-0 place-items-center rounded-full transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none rtl:rotate-180">
              <ChevronRight className="size-5" aria-hidden />
            </span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

const roundBtn =
  'grid size-11 place-items-center rounded-full border border-border bg-surface text-text transition-colors hover:border-[var(--jm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&_svg]:size-5';
/** A row of cards to slide through; with a way to see all of it. */
export function Shelf({
  title,
  onAll,
  children,
}: {
  title: string;
  onAll?: () => void;
  children: React.ReactNode;
}) {
  const row = React.useRef<HTMLUListElement>(null);
  const [ends, setEnds] = React.useState({ start: true, end: true });
  const look = React.useCallback(() => {
    const el = row.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft);
    setEnds({ start: x < 4, end: x + el.clientWidth >= el.scrollWidth - 4 });
  }, []);
  React.useEffect(() => {
    look();
    const o = new ResizeObserver(look);
    if (row.current) o.observe(row.current);
    return () => o.disconnect();
  }, [look, children]);
  const go = (by: 1 | -1) => {
    const el = row.current!;
    const way = getComputedStyle(el).direction === 'rtl' ? -by : by;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: way * el.clientWidth * 0.85, behavior: calm ? 'auto' : 'smooth' });
  };
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-3 flex min-h-11 items-center gap-2">
        <h2 className="min-w-0 flex-1 break-words font-display text-[20px] font-extrabold leading-tight text-[color:var(--jm-ink)]">
          {title}
        </h2>
        {onAll ? (
          <button
            type="button"
            onClick={onAll}
            className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-[color:var(--jm-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            See all
          </button>
        ) : null}
        {ends.start && ends.end ? null : (
          <span className="hidden gap-2 @min-[700px]/jb:flex">
            <button
              type="button"
              aria-label={`${title}: back`}
              className={roundBtn}
              disabled={ends.start}
              onClick={() => go(-1)}
            >
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`${title}: more`}
              className={roundBtn}
              disabled={ends.end}
              onClick={() => go(1)}
            >
              <ChevronRight className="rtl:rotate-180" aria-hidden />
            </button>
          </span>
        )}
      </div>
      <ul
        ref={row}
        onScroll={look}
        className="-mx-3 flex snap-x scroll-px-3 gap-4 overflow-x-auto px-3 pb-3 [scrollbar-width:none] sm:-mx-5 sm:scroll-px-5 sm:px-5 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
    </section>
  );
}
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const inShelf = 'w-[min(318px,84cqi)] shrink-0 snap-start';

function CompanyTile({ c, onOpen }: { c: JobCompanyCard; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        card,
        'flex h-full w-[212px] flex-col items-center gap-2 px-4 py-5 text-center transition-colors hover:border-[var(--jm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <CompanyLogo brand={c} name={c.name} className="size-16" />
      <span className="line-clamp-2 max-w-full break-words text-[16px] font-bold leading-snug text-text">
        {c.name}
      </span>
      {c.verified ? (
        <span className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-success">
          <BadgeCheck className="size-4" aria-hidden /> Verified
        </span>
      ) : null}
      <span className="mt-auto text-[14px] text-text-muted">
        {c.openJobs === 1 ? '1 open job' : `${c.openJobs} open jobs`}
      </span>
    </button>
  );
}

/** What the section opens with. A list with nothing in it is left out. */
export function DiscoverHome({
  home,
  error,
  reload,
  onSearch,
  onOpen,
  onApply,
  onPost,
}: {
  home: JobHome | null;
  error: string | null;
  reload: () => void;
  onSearch: (q: JobSearch) => void;
  onOpen: (jobId: string) => void;
  onApply: (jobId: string) => void;
  onPost: (() => void) | null;
}) {
  if (!home)
    return error ? (
      <StateView
        state="error"
        title="This could not load"
        description={error}
        action={<Button onClick={reload}>Try again</Button>}
      />
    ) : (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-[340px] rounded-[28px]" />
        <CardsLoading />
      </div>
    );
  if (!home.open)
    return (
      <Nothing
        icon={BriefcaseBusiness}
        title="No jobs yet"
        text="Be the first: tell people who you are looking for."
      >
        {onPost ? (
          <button type="button" className={mainBtn} onClick={onPost}>
            Post a job
          </button>
        ) : null}
      </Nothing>
    );
  const best = home.recommended.length
    ? { title: 'Picked for you', jobs: home.recommended }
    : home.featured.length
      ? { title: 'Featured', jobs: home.featured }
      : { title: 'New on SampConnect', jobs: home.recent.slice(0, 6) };
  const only = (yes: JobYes) => () => onSearch({ ...NO_JOB_SEARCH, yes: [yes] });
  // With a handful of jobs every list would show the same ones again.
  const small = home.open <= 6;
  const shelves: { title: string; jobs: JobCardData[]; all?: () => void }[] = small
    ? []
    : [
        { title: 'Match your skills', jobs: home.skills },
        ...(best.title === 'Featured'
          ? []
          : [{ title: 'Featured', jobs: home.featured, all: only('featured') }]),
        { title: `Near ${home.near.place || 'you'}`, jobs: home.near.items },
        { title: 'Urgently hiring', jobs: home.urgent, all: only('urgent') },
        {
          title: 'Work from home',
          jobs: home.remote,
          all: () => onSearch({ ...NO_JOB_SEARCH, modes: ['remote'] }),
        },
        { title: 'For freshers', jobs: home.fresher, all: only('fresher') },
      ];
  // A row with one or two cards only looks empty; those jobs are in the list below.
  const full = shelves.filter((s) => s.jobs.length > 2);
  const shelf = (s: (typeof shelves)[number]) =>
    s.jobs.length ? (
      <Shelf key={s.title} title={s.title} onAll={s.all}>
        {s.jobs.map((j, i) => (
          <li key={j.jobId} className={inShelf}>
            <JobCard
              job={j}
              index={i}
              onOpen={() => onOpen(j.jobId)}
              onApply={() => onApply(j.jobId)}
            />
          </li>
        ))}
      </Shelf>
    ) : null;
  return (
    <div className="flex min-w-0 flex-col gap-8" data-testid="jobs-home">
      <Spotlight
        key={best.title}
        jobs={best.jobs}
        title={best.title}
        onOpen={onOpen}
        onApply={onApply}
      />
      {full.slice(0, 2).map(shelf)}
      <section aria-label="Recently posted">
        <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
          <h2 className="font-display text-[20px] font-extrabold text-[color:var(--jm-ink)]">
            Recently posted
          </h2>
          {home.open > home.recent.length ? (
            <button
              type="button"
              onClick={() => onSearch({ ...NO_JOB_SEARCH, sort: 'newest' })}
              className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-[color:var(--jm-ink)] hover:underline"
              data-testid="jobs-all"
            >
              All {home.open.toLocaleString()} jobs
            </button>
          ) : null}
        </div>
        <JobGrid jobs={home.recent} onOpen={onOpen} onApply={onApply} />
      </section>
      {home.companies.length ? (
        <Shelf title="Companies that hire">
          {home.companies.map((c) => (
            <li key={c.companyId} className="shrink-0 snap-start">
              <CompanyTile
                c={c}
                onOpen={() =>
                  onSearch({ ...NO_JOB_SEARCH, company: { companyId: c.companyId, name: c.name } })
                }
              />
            </li>
          ))}
        </Shelf>
      ) : null}
      {full.slice(2).map(shelf)}
      {home.categories.length > 2 ? (
        <section aria-label="Categories people hire in most">
          <h2 className="mb-3 font-display text-[20px] font-extrabold text-[color:var(--jm-ink)]">
            Where most jobs are
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-3">
            {home.categories.slice(0, 8).map((c) => {
              const Icon = CATEGORY_LOOK[c.category].icon;
              return (
                <li key={c.category}>
                  <button
                    type="button"
                    style={catStyle(c.category)}
                    onClick={() => onSearch({ ...NO_JOB_SEARCH, categories: [c.category] })}
                    className={cn(
                      card,
                      'flex w-full items-center gap-3 rounded-[22px] p-3 text-start transition-colors hover:border-[var(--c)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    )}
                  >
                    <span className="jb-soft grid size-12 shrink-0 place-items-center rounded-full">
                      <Icon className="size-[22px]" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words text-[15.5px] font-bold leading-tight text-text">
                        {JOB_CATEGORIES[c.category]}
                      </span>
                      <span className="text-[14px] text-text-muted">
                        {c.open === 1 ? '1 job' : `${c.open.toLocaleString()} jobs`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {shelf({ title: 'You looked at', jobs: home.viewed })}
    </div>
  );
}

/** Suggestions with their reason, and what somebody looks for. */
export function ForYou({
  onOpen,
  onApply,
  onDiscover,
}: {
  onOpen: (jobId: string) => void;
  onApply: (jobId: string) => void;
  onDiscover: () => void;
}) {
  const { data, error, reload } = useJobsData<JobPage>('/recommended');
  const [wish, setWish] = React.useState(false);
  useJobsChanged(() => void reload());
  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="jobs-for-you">
      <PageHead title="For you" text="Each job says why it is here.">
        <button
          type="button"
          className={sideBtn}
          onClick={() => setWish(true)}
          data-testid="job-wishes"
        >
          <SlidersHorizontal aria-hidden /> What I look for
        </button>
      </PageHead>
      {error && !data ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : !data ? (
        <CardsLoading />
      ) : data.items.length ? (
        <JobGrid jobs={data.items} onOpen={onOpen} onApply={onApply} />
      ) : (
        <Nothing
          icon={Sparkles}
          title="Nothing fits yet"
          text="Tell us what you look for, and jobs that fit come here."
        >
          <button type="button" className={mainBtn} onClick={() => setWish(true)}>
            What I look for
          </button>
          <button type="button" className={sideBtn} onClick={onDiscover}>
            See all jobs
          </button>
        </Nothing>
      )}
      {wish ? (
        <WishesDialog
          onClose={() => setWish(false)}
          onSaved={() => {
            setWish(false);
            jobsChanged();
          }}
        />
      ) : null}
    </div>
  );
}

function WishesDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const { data, error } = useJobsData<JobWishesState>('/wishes');
  const [w, setW] = React.useState<JobWishes | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (data) setW(data.wishes);
  }, [data]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await call('PUT', '/wishes', w);
      toast({ title: 'Saved', tone: 'success', durationMs: 2500 });
      onSaved();
    } catch (x) {
      toast({ title: 'That didn’t work', description: (x as Error).message, tone: 'danger' });
      setBusy(false);
    }
  };
  const head = 'mb-2 text-[14.5px] font-bold text-text';
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title="What I look for"
        description="Only you see this. It changes what is suggested to you."
        className="w-[min(640px,calc(100vw-1.5rem))] p-4 sm:p-6"
      >
        {!w ? (
          error ? (
            <p role="alert">{error}</p>
          ) : (
            <Skeleton className="h-64 rounded-3xl" />
          )
        ) : (
          <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
            <div>
              <p className={head}>Work</p>
              <Chips
                label="Work"
                from={JOB_CATEGORIES}
                value={w.categories}
                onChange={(categories) => setW({ ...w, categories })}
              />
            </div>
            <Line id="wish-skills" label="Skills" hint="Enter or a comma adds one">
              <Tags
                id="wish-skills"
                value={w.skills}
                max={20}
                onChange={(skills) => setW({ ...w, skills })}
                placeholder="Excel"
              />
            </Line>
            <div>
              <p className={head}>Employment</p>
              <Chips
                label="Employment"
                from={JOB_TYPES}
                value={w.types}
                onChange={(types) => setW({ ...w, types })}
              />
            </div>
            <div>
              <p className={head}>Office or home</p>
              <Chips
                label="Office or home"
                from={WORK_MODES}
                value={w.modes}
                onChange={(modes) => setW({ ...w, modes })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Line id="wish-city" label="City">
                <input
                  {...wire('wish-city')}
                  value={w.city}
                  maxLength={80}
                  placeholder={data?.profile.place || 'Pune'}
                  onChange={(e) => setW({ ...w, city: e.target.value })}
                  className={field}
                />
              </Line>
              <Line id="wish-years" label="Years of work">
                <input
                  {...wire('wish-years')}
                  inputMode="numeric"
                  value={w.years ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, '').slice(0, 2);
                    setW({ ...w, years: v ? Math.min(50, Number(v)) : null });
                  }}
                  className={field}
                />
              </Line>
            </div>
            {data?.profile.words.length ? (
              <p className="text-[14px] text-text-muted">
                From your profile we also use: {data.profile.words.slice(0, 8).join(', ')}.
              </p>
            ) : null}
            <button type="submit" className={cn(mainBtn, 'self-end')} disabled={busy}>
              Save
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
