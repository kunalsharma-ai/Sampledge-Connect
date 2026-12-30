'use client';
import * as React from 'react';
import {
  Banknote,
  BriefcaseBusiness,
  Clock3,
  MapPin,
  MessageSquareText,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  APPLICATION_STATUS,
  JOB_EXPERIENCE,
  JOB_TYPES,
  WORK_MODES,
  salaryText,
  type JobCard as JobCardData,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { STATE_TEXT, isNewJob, jobPlace, sinceText, timeLeft } from '@/lib/jobs';
import { Flag } from '../auth/country';
import { bannerGradient } from '../profile/profile-cover';

/** The tile of a job: the first letters of who it is with, in their own colours. */
export function JobMark({ job, className }: { job: JobCardData; className?: string }) {
  const name = job.company || job.title;
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl text-label font-bold text-white shadow-sm',
        className,
      )}
      style={{ background: bannerGradient(name) }}
    >
      <span className="absolute inset-0 bg-black/35" />
      <span className="relative">
        {name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w.charAt(0).toUpperCase())
          .join('')}
      </span>
    </span>
  );
}

export function JobTag({
  icon: Icon,
  children,
  tone = 'plain',
}: {
  icon?: typeof MapPin;
  children: React.ReactNode;
  tone?: 'plain' | 'accent' | 'warn';
}) {
  return (
    <span
      className={cn(
        'inline-flex h-7 max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px]',
        tone === 'accent'
          ? 'bg-accent-soft font-semibold text-text'
          : tone === 'warn'
            ? 'bg-warning/15 font-semibold text-text'
            : 'bg-surface-sunken text-text-muted',
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function JobPlace({ job, className }: { job: JobCardData; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5 text-meta text-text-muted', className)}>
      <Flag code={job.country} className="h-3 w-[18px]" />
      <span className="truncate">{jobPlace(job)}</span>
    </span>
  );
}

export function JobTags({ job, all }: { job: JobCardData; all?: boolean }) {
  const pay = salaryText(job.salary);
  const left = timeLeft(job);
  return (
    <span className="flex flex-wrap gap-1.5">
      {pay || all ? (
        <JobTag icon={Banknote} tone={pay ? 'accent' : 'plain'}>
          {pay ?? 'Pay not disclosed'}
        </JobTag>
      ) : null}
      <JobTag icon={BriefcaseBusiness}>{JOB_TYPES[job.type]}</JobTag>
      <JobTag icon={MapPin}>{WORK_MODES[job.mode]}</JobTag>
      <JobTag icon={Star}>{JOB_EXPERIENCE[job.experience]}</JobTag>
      {job.status === 'open' && (left.soon || all) ? (
        <JobTag icon={Clock3} tone={left.soon ? 'warn' : 'plain'}>
          {left.text}
        </JobTag>
      ) : null}
    </span>
  );
}

/** One job in a list. The whole card opens it. */
export function JobCard({ job, onOpen }: { job: JobCardData; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="job-card"
      className="group flex h-full w-full min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-start shadow-sm transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-accent/60 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:hover:translate-y-0"
    >
      <span className="flex w-full min-w-0 items-start gap-3">
        <JobMark job={job} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-body font-semibold leading-snug text-text group-hover:text-accent">
            {job.title}
          </span>
          <span className="mt-0.5 block truncate text-meta text-text">
            {job.company || job.by.displayName}
          </span>
        </span>
        {job.status !== 'open' ? (
          <JobTag>{STATE_TEXT[job.status]}</JobTag>
        ) : isNewJob(job) ? (
          <JobTag icon={Sparkles} tone="accent">
            New
          </JobTag>
        ) : null}
      </span>
      <JobPlace job={job} />
      <JobTags job={job} />
      <span className="mt-auto flex w-full min-w-0 items-center gap-2 border-t border-border pt-3 text-[12px] text-text-muted">
        <Avatar
          name={job.by.displayName}
          who={job.by.userId}
          src={job.by.avatarUrl ? toApiUrl(job.by.avatarUrl) : null}
          size="xs"
        />
        <span className="min-w-0 flex-1 truncate">
          {job.mine ? 'You' : job.by.displayName} · {sinceText(job.postedAt)}
        </span>
        {job.comments ? (
          <span className="flex shrink-0 items-center gap-1" title="Comments">
            <MessageSquareText className="size-3.5" aria-hidden />
            <span className="sr-only">Comments:</span> {job.comments}
          </span>
        ) : null}
        <span
          className={cn(
            'shrink-0 rounded-full px-3 py-1 font-semibold',
            job.mine || (job.applied && job.applied !== 'withdrawn')
              ? 'bg-surface-sunken text-text'
              : 'bg-accent text-accent-fg',
          )}
        >
          {job.mine
            ? 'Your job'
            : job.applied && job.applied !== 'withdrawn'
              ? APPLICATION_STATUS[job.applied]
              : 'View & apply'}
        </span>
      </span>
    </button>
  );
}
