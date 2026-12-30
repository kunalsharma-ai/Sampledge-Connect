'use client';
import * as React from 'react';
import {
  Archive,
  BriefcaseBusiness,
  CalendarClock,
  CirclePause,
  Copy,
  Eye,
  Inbox,
  Lock,
  Pause,
  Pencil,
  PencilLine,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  type ApplicationStatus,
  type Job,
  type JobCard,
  type JobDraft,
  type JobState,
  type MyJob,
  type MyJobs as MyJobsData,
} from '@sampledge/contracts';
import { Button, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import {
  dayText,
  jobPlace,
  jobsChanged,
  sinceText,
  timeLeft,
  useJobsApi,
  useJobsChanged,
  useJobsData,
} from '@/lib/jobs';
import { ConfirmDialog } from '../games/confirm-dialog';
import { jobWith } from './job-card';
import {
  CompanyLogo,
  Nothing,
  NumberTile,
  PageHead,
  STATUS_COLOR,
  StatePill,
  TILES,
  card,
  catStyle,
  field,
  mainBtn,
  sideBtn,
} from './looks';

type Ask = { job: Pick<JobCard, 'jobId' | 'title' | 'applicants'>; what: 'closed' | 'delete' };
const quiet =
  'inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[15px] font-semibold text-text-muted transition-colors hover:bg-surface-sunken hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 [&_svg]:size-[18px]';

/** Pause, open again, close, archive, delete: the same on the dashboard and on the job. */
export function useJobActions() {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const [ask, setAsk] = React.useState<(Ask & { gone?: () => void }) | null>(null);
  const [busy, setBusy] = React.useState(false);
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
  const to = async (id: string, state: 'open' | 'paused' | 'closed' | 'archived', done: string) => {
    setBusy(true);
    try {
      await call('POST', `/${id}/state`, { to: state });
      toast({ title: done, tone: 'success', durationMs: 2500 });
      jobsChanged();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const buttons = (
    j: Pick<JobCard, 'jobId' | 'title' | 'applicants' | 'status'>,
    on: { onCopy: () => void; onGone?: () => void },
  ) => {
    const b = (label: string, Icon: LucideIcon, run: () => void, id?: string) => (
      <button
        key={label}
        type="button"
        className={quiet}
        disabled={busy}
        onClick={run}
        data-testid={id}
      >
        <Icon aria-hidden /> {label}
      </button>
    );
    const s = j.status;
    return (
      <>
        {s === 'open'
          ? b('Pause', Pause, () => void to(j.jobId, 'paused', 'The job is paused'), 'job-pause')
          : null}
        {s === 'paused' || s === 'closed' || s === 'archived'
          ? b(
              'Open again',
              Play,
              () => void to(j.jobId, 'open', 'The job is open again'),
              'job-reopen',
            )
          : null}
        {b('Duplicate', Copy, on.onCopy, 'job-copy')}
        {s === 'open' || s === 'paused' || s === 'expired'
          ? b('Close', Lock, () => setAsk({ job: j, what: 'closed' }), 'job-close')
          : null}
        {s === 'closed'
          ? b('Archive', Archive, () => void to(j.jobId, 'archived', 'The job is archived'))
          : null}
        {s === 'archived' && j.applicants
          ? null
          : b(
              'Delete',
              Trash2,
              () => setAsk({ job: j, what: 'delete', gone: on.onGone }),
              'job-delete',
            )}
      </>
    );
  };
  const kept = !!ask?.job.applicants;
  return {
    buttons,
    busy,
    dialog: (
      <ConfirmDialog
        open={!!ask}
        title={
          ask?.what === 'closed'
            ? 'Close this job?'
            : kept
              ? 'Take this job off your list?'
              : 'Delete this job?'
        }
        description={
          ask?.what === 'closed'
            ? 'Nobody finds it or applies any more. The applications stay, and you can open it again.'
            : kept
              ? 'People applied, so it goes to your archive with their applications. Nobody else sees it.'
              : 'The job and its comments are gone for good.'
        }
        confirm={ask?.what === 'closed' ? 'Close it' : kept ? 'Move to archive' : 'Delete'}
        tone={ask?.what === 'delete' && !kept ? 'danger' : 'primary'}
        onClose={() => setAsk(null)}
        onConfirm={async () => {
          const a = ask!;
          if (a.what === 'closed') await to(a.job.jobId, 'closed', 'The job is closed');
          else
            try {
              const r = await call<{ deleted: boolean }>('DELETE', `/${a.job.jobId}`);
              toast({
                title: r.deleted ? 'The job is deleted' : 'The job is in your archive',
                tone: 'success',
              });
              a.gone?.();
              jobsChanged();
            } catch (e) {
              fail(e);
            }
          setAsk(null);
        }}
      />
    ),
  };
}

const STAGES: { label: string; of: ApplicationStatus[]; color: string }[] = [
  { label: 'New', of: ['new'], color: STATUS_COLOR.new },
  { label: 'In review', of: ['viewed', 'review'], color: STATUS_COLOR.review },
  { label: 'Shortlisted', of: ['shortlisted', 'assessment'], color: STATUS_COLOR.shortlisted },
  { label: 'Interview', of: ['interview', 'interviewed'], color: STATUS_COLOR.interview },
  { label: 'Selected', of: ['selected'], color: STATUS_COLOR.selected },
  { label: 'Not selected', of: ['rejected'], color: '#94a0b8' },
];
const sum = (j: MyJob, of: ApplicationStatus[]) => of.reduce((n, s) => n + (j.counts[s] ?? 0), 0);
/** How many stand where, as one slim bar and in words. */
function Pipeline({ job }: { job: MyJob }) {
  const list = STAGES.map((s) => ({ ...s, n: sum(job, s.of) })).filter((s) => s.n);
  if (!list.length) return null;
  return (
    <div>
      <div className="flex h-2 gap-[3px] overflow-hidden rounded-full" aria-hidden>
        {list.map((s, i) => (
          <span
            key={s.label}
            className="jb-grow min-w-2"
            style={{ flex: s.n, background: s.color, '--n': i } as React.CSSProperties}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-text-muted">
        {list.map((s) => (
          <li key={s.label} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: s.color }} aria-hidden />
            <strong className="text-text">{s.n}</strong> {s.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

const VIEWS: { id: string; label: string; of: JobState[] | null }[] = [
  { id: 'all', label: 'All', of: ['open', 'review', 'paused', 'closed', 'expired', 'removed'] },
  { id: 'open', label: 'Active', of: ['open', 'review'] },
  { id: 'paused', label: 'Paused', of: ['paused'] },
  { id: 'closed', label: 'Closed', of: ['closed', 'expired', 'removed'] },
  { id: 'archived', label: 'Archive', of: ['archived'] },
  { id: 'draft', label: 'Drafts', of: null },
];
const SORTS = {
  newest: 'Newest',
  applied: 'Most applicants',
  waiting: 'Most new',
  deadline: 'Closing soon',
};

/** Everything somebody hires for. */
export function MyJobs({
  onOpen,
  onApplicants,
  onEdit,
  onCopy,
  onDraft,
  onPost,
}: {
  onOpen: (jobId: string) => void;
  onApplicants: (jobId: string) => void;
  onEdit: (job: Job) => void;
  onCopy: (job: Job) => void;
  onDraft: (d: JobDraft) => void;
  onPost: (() => void) | null;
}) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const { data, error, reload } = useJobsData<MyJobsData>('/mine');
  const drafts = useJobsData<JobDraft[]>('/drafts');
  const [view, setView] = React.useState('all');
  const [find, setFind] = React.useState('');
  const [sort, setSort] = React.useState<keyof typeof SORTS>('newest');
  const [drop, setDrop] = React.useState<JobDraft | null>(null);
  const actions = useJobActions();
  useJobsChanged(() => {
    void reload();
    void drafts.reload();
  });
  const whole = async (id: string, run: (j: Job) => void) => {
    try {
      run(await call<Job>('GET', `/${id}`));
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };
  if (error && !data)
    return (
      <StateView
        state="error"
        title="This could not load"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    );
  const head = (
    <PageHead title="Your jobs" text="Who applied, and what to do next.">
      {onPost && (data?.posted.length || drafts.data?.length) ? (
        <button type="button" className={mainBtn} onClick={onPost} data-testid="my-jobs-post">
          <Plus aria-hidden /> Post a job
        </button>
      ) : null}
    </PageHead>
  );
  if (!data || !drafts.data)
    return (
      <div className="flex flex-col gap-5">
        {head}
        <Skeleton className="h-20 rounded-[22px]" />
        <Skeleton className="h-52 rounded-3xl" />
      </div>
    );
  const jobs = data.posted;
  const n = (of: JobState[]) => jobs.filter((j) => of.includes(j.status)).length;
  const all = (of: ApplicationStatus[]) => jobs.reduce((t, j) => t + sum(j, of), 0);
  const now = VIEWS.find((v) => v.id === view)!;
  const seek = find.trim().toLowerCase();
  const list = jobs
    .filter((j) => now.of?.includes(j.status))
    .filter((j) => !seek || `${j.title} ${j.company}`.toLowerCase().includes(seek))
    .sort((a, b) =>
      sort === 'applied'
        ? b.applicants - a.applicants
        : sort === 'waiting'
          ? b.waiting - a.waiting
          : sort === 'deadline'
            ? a.deadline.localeCompare(b.deadline)
            : b.postedAt.localeCompare(a.postedAt),
    );
  const shownDrafts =
    view === 'draft' || view === 'all'
      ? drafts.data.filter((d) => !seek || draftTitle(d).toLowerCase().includes(seek))
      : [];
  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="my-jobs">
      {head}
      {!jobs.length && !drafts.data.length ? (
        <Nothing
          icon={BriefcaseBusiness}
          title="You have not posted a job yet"
          text="Seven short steps, and people who fit hear about it."
        >
          {onPost ? (
            <button type="button" className={mainBtn} onClick={onPost} data-testid="my-jobs-post">
              <Plus aria-hidden /> Post a job
            </button>
          ) : null}
        </Nothing>
      ) : (
        <>
          <div className={TILES}>
            <NumberTile
              n={n(['open', 'review'])}
              label="Active"
              color="#047857"
              icon={BriefcaseBusiness}
              on={view === 'open'}
              onClick={() => setView(view === 'open' ? 'all' : 'open')}
            />
            <NumberTile
              n={drafts.data.length}
              label="Drafts"
              color="#526077"
              icon={PencilLine}
              on={view === 'draft'}
              onClick={() => setView(view === 'draft' ? 'all' : 'draft')}
            />
            <NumberTile
              n={n(['paused'])}
              label="Paused"
              color="#b45309"
              icon={CirclePause}
              on={view === 'paused'}
              onClick={() => setView(view === 'paused' ? 'all' : 'paused')}
            />
            <NumberTile
              n={jobs.reduce((t, j) => t + j.applicants, 0)}
              label="Applications"
              color="#1d4ed8"
              icon={UsersRound}
            />
            <NumberTile
              n={jobs.reduce((t, j) => t + j.waiting, 0)}
              label="New to read"
              color="#be185d"
              icon={Inbox}
            />
            <NumberTile
              n={all(['shortlisted', 'assessment'])}
              label="Shortlisted"
              color="#0f766e"
              icon={Star}
            />
            <NumberTile
              n={all(['interview', 'interviewed'])}
              label="Interviews"
              color="#7c3aed"
              icon={CalendarClock}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div role="group" aria-label="Which jobs" className="flex min-w-0 flex-wrap gap-2">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => setView(v.id)}
                  className={cn(
                    'min-h-10 rounded-full border px-4 text-[14.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    view === v.id
                      ? 'jb-main border-transparent font-semibold'
                      : 'border-border bg-surface font-medium text-text hover:border-[var(--jm)]',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
            {jobs.length > 3 ? (
              <div className="ms-auto flex min-w-0 flex-1 basis-64 justify-end gap-2">
                <label className="relative min-w-0 max-w-64 flex-1">
                  <Search
                    className="pointer-events-none absolute start-3.5 top-1/2 size-[17px] -translate-y-1/2 text-text-muted"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                    aria-label="Search your jobs"
                    placeholder="Search"
                    className={cn(field, 'min-h-11 rounded-full ps-10')}
                  />
                </label>
                <select
                  aria-label="Order"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}
                  className="min-h-11 cursor-pointer rounded-full border border-border bg-surface px-3.5 text-[14.5px] text-text"
                >
                  {Object.entries(SORTS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          <ul className="flex flex-col gap-4">
            {shownDrafts.map((d, i) => (
              <li
                key={d.draftId}
                className={cn(
                  card,
                  'jb-up flex min-w-0 flex-wrap items-center gap-x-3 gap-y-3 border-dashed p-4 sm:p-5',
                )}
                style={{ '--n': i } as React.CSSProperties}
                data-testid="my-draft"
              >
                <span className="grid size-[52px] shrink-0 place-items-center rounded-[26%] bg-surface-sunken text-text-muted">
                  <PencilLine className="size-6" aria-hidden />
                </span>
                <div className="min-w-0 flex-1 basis-44">
                  <h3 className="break-words font-display text-[18px] font-extrabold leading-snug text-text">
                    {draftTitle(d)}
                  </h3>
                  <p className="text-[14.5px] text-text-muted">
                    Draft, step {d.step + 1} of 7, {sinceText(d.updatedAt).toLowerCase()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={mainBtn}
                    onClick={() => onDraft(d)}
                    data-testid="draft-open"
                  >
                    <Pencil aria-hidden /> Go on
                  </button>
                  <button type="button" className={quiet} onClick={() => setDrop(d)}>
                    <Trash2 aria-hidden /> Delete
                  </button>
                </div>
              </li>
            ))}
            {list.map((j, i) => (
              <li
                key={j.jobId}
                style={catStyle(j.category, i)}
                className={cn(card, 'jb-up flex min-w-0 flex-col gap-4 p-4 sm:p-5')}
                data-testid="my-posted"
              >
                <div className="flex min-w-0 flex-wrap items-start gap-3">
                  <CompanyLogo brand={j.brand} name={jobWith(j)} />
                  <div className="min-w-0 flex-1 basis-44">
                    <h3 className="break-words font-display text-[18px] font-extrabold leading-snug">
                      <button
                        type="button"
                        onClick={() => onOpen(j.jobId)}
                        className="jb-ink text-start hover:underline focus-visible:underline focus-visible:outline-none"
                      >
                        {j.title}
                      </button>
                    </h3>
                    <p className="break-words text-[14.5px] text-text-muted">
                      {jobPlace(j)}. Posted {dayText(j.postedAt)}.{' '}
                      {j.status === 'open' ? `${timeLeft(j).text}.` : ''}
                    </p>
                  </div>
                  <StatePill state={j.status} />
                </div>
                {j.reason ? (
                  <p className="rounded-2xl bg-warning/10 px-4 py-2.5 text-[14.5px] text-text">
                    {j.reason}
                  </p>
                ) : null}
                <p className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-text">
                  <span>
                    <strong>{j.applicants.toLocaleString()}</strong> applied
                  </span>
                  <span>
                    <strong>{j.waiting}</strong> new
                  </span>
                  <span>
                    <strong>{j.views.toLocaleString()}</strong> looked at it
                  </span>
                  <span>
                    <strong>{j.openings}</strong> {j.openings === 1 ? 'opening' : 'openings'}
                  </span>
                </p>
                <Pipeline job={j} />
                <div className="flex flex-wrap items-center gap-2 @max-[560px]/jb:[&>*]:flex-1 @max-[560px]/jb:[&>*]:px-3 @max-[560px]/jb:[&>:first-child]:basis-full">
                  <button
                    type="button"
                    className={mainBtn}
                    onClick={() => onApplicants(j.jobId)}
                    data-testid="job-applicants"
                  >
                    <UsersRound aria-hidden /> Applicants
                  </button>
                  <button type="button" className={sideBtn} onClick={() => onOpen(j.jobId)}>
                    <Eye aria-hidden /> View
                  </button>
                  {j.status === 'removed' ? null : (
                    <button
                      type="button"
                      className={sideBtn}
                      onClick={() => void whole(j.jobId, onEdit)}
                      data-testid="my-job-edit"
                    >
                      <Pencil aria-hidden /> Edit
                    </button>
                  )}
                  {actions.buttons(j, { onCopy: () => void whole(j.jobId, onCopy) })}
                </div>
              </li>
            ))}
          </ul>
          {!list.length && !shownDrafts.length ? (
            <p className="px-1 py-6 text-center text-[16px] text-text-muted">
              Nothing here right now.
            </p>
          ) : null}
        </>
      )}
      {actions.dialog}
      <ConfirmDialog
        open={!!drop}
        title="Delete this draft?"
        description="What you wrote is gone."
        confirm="Delete"
        tone="danger"
        onClose={() => setDrop(null)}
        onConfirm={async () => {
          try {
            await call('DELETE', `/drafts/${drop!.draftId}`);
            await drafts.reload();
          } catch (e) {
            toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
          }
          setDrop(null);
        }}
      />
    </div>
  );
}
const draftTitle = (d: JobDraft) =>
  (typeof d.values.title === 'string' && d.values.title.trim()) || 'Job without a title';
