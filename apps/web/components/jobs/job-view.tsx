'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Bookmark,
  CircleAlert,
  CircleCheckBig,
  Flag as FlagIcon,
  Pencil,
  Send,
  Share2,
  UsersRound,
} from 'lucide-react';
import { type Job, type JobCompany } from '@sampledge/contracts';
import { Avatar, Skeleton, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useJobSave, useJobsChanged, useJobsData } from '@/lib/jobs';
import { ReportDialog } from '../network/report-dialog';
import { useProfileViewer } from '../profile/profile-viewer';
import { Comments } from './comments';
import { JobCard } from './job-card';
import { CompanyBox, FeeWarning, JobBody, JobHead, postedText } from './job-details';
import { Shelf } from './discover';
import { StatePill, StatusPill, card, sideBtn, whiteBtn } from './looks';
import { useJobActions } from './my-jobs';
import { openShareJob } from './share-job';

export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="job-back"
      className="-ms-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-full px-3 text-[15px] font-semibold text-[color:var(--jm-ink)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="size-[18px] rtl:rotate-180" aria-hidden /> {label}
    </button>
  );
}
const roundWhite =
  'grid size-11 place-items-center rounded-full bg-white text-[#16213f] transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1d3a9e] [&_svg]:size-[18px]';

/** One job on its own page: what it is, with whom, Apply, and the comments. */
export function JobView({
  jobId,
  onBack,
  onOpen,
  onApply,
  onApplication,
  onEdit,
  onCopy,
  onApplicants,
  onCompany,
}: {
  jobId: string;
  onBack: () => void;
  onOpen: (jobId: string) => void;
  onApply: (job: Job) => void;
  /** To one's own application for this job. */
  onApplication: (jobId: string) => void;
  onEdit: (j: Job) => void;
  onCopy: (j: Job) => void;
  onApplicants: (j: Job) => void;
  onCompany: (c: JobCompany) => void;
}) {
  const { data: job, error, reload } = useJobsData<Job>(`/${jobId}`);
  const { openProfile } = useProfileViewer();
  const [report, setReport] = React.useState(false);
  const actions = useJobActions();
  useJobsChanged(() => void reload());
  if (error && !job)
    return (
      <>
        <BackButton onClick={onBack} />
        <StateView state="empty" title="This job is not here any more" description={error} />
      </>
    );
  if (!job)
    return (
      <>
        <BackButton onClick={onBack} />
        <Skeleton className="h-52 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </>
    );
  const applied = job.applied && job.applied !== 'withdrawn' ? job.applied : null;
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="job-page">
      <BackButton onClick={onBack} />
      <JobHead job={job}>
        {job.mine ? (
          <>
            <button
              type="button"
              className={whiteBtn}
              onClick={() => onApplicants(job)}
              data-testid="job-applications"
            >
              <UsersRound aria-hidden /> Applicants ({job.applicants})
            </button>
            {job.status === 'removed' ? null : (
              <button
                type="button"
                className={whiteBtn}
                onClick={() => onEdit(job)}
                data-testid="job-edit"
              >
                <Pencil aria-hidden /> Edit
              </button>
            )}
          </>
        ) : job.canApply && !applied ? (
          <button
            type="button"
            className={cn(whiteBtn, 'px-7')}
            onClick={() => onApply(job)}
            data-testid="job-apply-open"
          >
            <Send aria-hidden /> Apply now
          </button>
        ) : null}
        {job.mine ? null : <SaveRound job={job} />}
        <button
          type="button"
          aria-label="Share this job"
          title="Share"
          className={roundWhite}
          onClick={() => openShareJob(job)}
          data-testid="job-share"
        >
          <Share2 aria-hidden />
        </button>
      </JobHead>
      {applied ? (
        <div
          className={cn(card, 'flex flex-wrap items-center gap-3 px-5 py-4')}
          data-testid="job-applied"
        >
          <CircleCheckBig className="size-6 shrink-0 text-success" aria-hidden />
          <p className="min-w-0 flex-1 basis-40 text-[16px] font-semibold text-text">You applied</p>
          <StatusPill status={applied} own />
          <button type="button" className={sideBtn} onClick={() => onApplication(job.jobId)}>
            See my application
          </button>
        </div>
      ) : null}
      {job.status !== 'open' ? (
        <div className={cn(card, 'flex flex-wrap items-center gap-3 px-5 py-4')}>
          <CircleAlert className="size-6 shrink-0 text-warning" aria-hidden />
          <p className="min-w-0 flex-1 basis-56 text-[15.5px] text-text">
            {job.reason ??
              (job.status === 'review'
                ? 'Our team looks at this job before others see it.'
                : 'Nobody can apply right now.')}
          </p>
          <StatePill state={job.status} />
        </div>
      ) : null}
      {job.mine ? (
        <div className="flex flex-wrap items-center gap-2">
          {actions.buttons(job, {
            onCopy: () => onCopy(job),
            onGone: onBack,
          })}
          {job.views !== null ? (
            <span className="px-2 text-[14.5px] text-text-muted">
              Opened by {job.views === 1 ? '1 person' : `${job.views.toLocaleString()} people`}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="grid min-w-0 items-start gap-4 @min-[900px]/jb:grid-cols-[minmax(0,1fr)_330px]">
        <div className="flex min-w-0 flex-col gap-4">
          <JobBody job={job} />
          {job.commentsOn ? <Comments job={job} /> : null}
        </div>
        <aside className="flex min-w-0 flex-col gap-4">
          {job.companyInfo ? (
            <CompanyBox
              company={job.companyInfo}
              onJobs={job.companyInfo ? () => onCompany(job.companyInfo!) : null}
            />
          ) : null}
          <section className={cn(card, 'p-5')} aria-label="Posted by">
            <button
              type="button"
              onClick={() => openProfile(job.by.userId)}
              className="flex w-full min-w-0 items-center gap-3 rounded-2xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar
                name={job.by.displayName}
                src={job.by.avatarUrl ? toApiUrl(job.by.avatarUrl) : null}
                profile={false}
                userId={job.by.userId}
              />
              <span className="min-w-0">
                <span className="block break-words text-[16px] font-bold text-text">
                  {job.by.displayName}
                </span>
                <span className="block text-[14px] text-text-muted">{postedText(job)}</span>
              </span>
            </button>
            <p className="mt-3 border-t border-border pt-3 text-[14.5px] text-text-muted">
              {job.applicants === 1 ? '1 person' : `${job.applicants.toLocaleString()} people`}{' '}
              applied
            </p>
          </section>
          <div className="flex flex-col gap-1">
            <FeeWarning />
            {job.mine ? null : (
              <button
                type="button"
                onClick={() => setReport(true)}
                className="inline-flex min-h-11 items-center gap-2 self-start rounded-full px-4 text-[14.5px] font-semibold text-text-muted hover:text-text"
                data-testid="job-report"
              >
                <FlagIcon className="size-4" aria-hidden /> Report this job
              </button>
            )}
          </div>
        </aside>
      </div>
      {job.similar.length ? (
        <Shelf title="Similar jobs">
          {job.similar.map((j, i) => (
            <li key={j.jobId} className="w-[min(318px,84cqi)] shrink-0 snap-start">
              <JobCard job={j} index={i} onOpen={() => onOpen(j.jobId)} />
            </li>
          ))}
        </Shelf>
      ) : null}
      <ReportDialog
        open={report}
        onOpenChange={setReport}
        targetType="job"
        targetId={jobId}
        name="this job"
      />
      {actions.dialog}
    </div>
  );
}
function SaveRound({ job }: { job: Job }) {
  const [saved, flip] = useJobSave(job);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? 'Take this job out of your saved jobs' : 'Save this job'}
      title={saved ? 'Saved' : 'Save'}
      className={roundWhite}
      onClick={flip}
    >
      <Bookmark className={cn(saved && 'jb-pop fill-current')} aria-hidden />
    </button>
  );
}
