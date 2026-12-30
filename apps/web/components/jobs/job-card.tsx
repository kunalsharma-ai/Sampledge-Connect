'use client';
import * as React from 'react';
import {
  BadgeCheck,
  Bookmark,
  BriefcaseBusiness,
  Clock3,
  House,
  MapPin,
  Share2,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  JOB_TYPES,
  WORK_MODES,
  experienceText,
  salaryText,
  type JobCard as JobCardData,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { isNewJob, jobPlace, reasonText, sinceText, timeLeft, useJobSave } from '@/lib/jobs';
import { CompanyLogo, Rings, StatusPill, catStyle } from './looks';
import { openShareJob } from './share-job';

export const jobWith = (j: JobCardData) =>
  j.company || (j.companyHidden ? 'Company not named' : j.by.displayName);

export function CompanyName({ job, className }: { job: JobCardData; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5', className)}>
      <span className="min-w-0 truncate">{jobWith(job)}</span>
      {job.brand?.verified ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold">
          <BadgeCheck className="size-[17px]" aria-hidden /> Verified
        </span>
      ) : null}
    </span>
  );
}

export function Tag({ icon: Icon, children }: { icon?: typeof MapPin; children: React.ReactNode }) {
  return (
    <span className="jb-soft inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium">
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}
export const payText = (job: JobCardData) =>
  salaryText(job.salary) ?? (job.unpaid ? 'Unpaid' : 'Pay not disclosed');

const Fact = ({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) => (
  <li className="inline-flex min-w-0 max-w-full items-center gap-1.5">
    <Icon className="jb-ink size-4 shrink-0" aria-hidden />
    <span className="min-w-0 break-words">{children}</span>
  </li>
);

const small =
  'relative z-10 grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-text transition-colors hover:border-[var(--c)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-transparent aria-pressed:bg-[color-mix(in_srgb,var(--c2)_16%,var(--sc-color-surface))] [&_svg]:size-[18px]';
export function SaveButton({ job, className }: { job: JobCardData; className?: string }) {
  const [saved, flip] = useJobSave(job);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Take ${job.title} out of your saved jobs` : `Save ${job.title}`}
      title={saved ? 'Saved' : 'Save'}
      onClick={flip}
      data-testid="job-save"
      className={cn(small, className)}
    >
      <Bookmark className={cn(saved && 'jb-pop fill-current')} aria-hidden />
    </button>
  );
}

/**
 * One job in a list. The whole card opens it; the buttons on it do their own thing. `preview`: how it
 * will look, with nothing to press.
 */
export function JobCard({
  job,
  onOpen,
  onApply,
  index,
  preview,
}: {
  job: JobCardData;
  onOpen?: () => void;
  onApply?: () => void;
  index?: number;
  preview?: boolean;
}) {
  const left = timeLeft(job);
  const applied = job.applied && job.applied !== 'withdrawn' ? job.applied : null;
  const skills = job.skills.slice(0, 3);
  const easy = job.easyApply && !job.mine && !!onApply;
  const own = !!job.company;
  const mark = job.urgent ? 'Urgently hiring' : job.featured ? 'Featured' : isNewJob(job) && !preview ? 'New' : null; // prettier-ignore
  return (
    <article
      style={catStyle(job.category, index)}
      data-testid="job-card"
      onClick={
        preview
          ? undefined
          : (e) => {
              if (!(e.target as HTMLElement).closest('button')) onOpen?.();
            }
      }
      className={cn(
        'jb-card flex h-full min-w-0 flex-col rounded-3xl border border-border bg-surface p-1.5',
        !preview && 'jb-lift jb-up cursor-pointer',
      )}
    >
      <div className="jb-field flex h-16 items-start justify-end rounded-[18px] p-2.5">
        <Rings />
        {mark ? (
          <span className="rounded-full bg-white/95 px-3 py-0.5 text-[13px] font-bold text-[#9b1c1c]">
            {mark}
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 px-3 pb-3">
        <div className="relative -mt-7 flex items-end gap-2">
          <CompanyLogo
            brand={job.brand}
            name={jobWith(job)}
            className="me-auto size-14 outline outline-4 outline-surface"
          />
          {preview ? null : (
            <span className="flex translate-y-3 gap-2">
              <button
                type="button"
                aria-label={`Share ${job.title}`}
                title="Share"
                onClick={() => openShareJob(job)}
                className={small}
              >
                <Share2 aria-hidden />
              </button>
              <SaveButton job={job} />
            </span>
          )}
        </div>
        <div className="min-w-0">
          <h3 className="jb-ink line-clamp-3 break-words font-display text-[19px] font-extrabold leading-snug">
            {preview ? (
              job.title
            ) : (
              <button
                type="button"
                onClick={onOpen}
                className="text-start hover:underline focus-visible:underline focus-visible:outline-none"
              >
                {job.title}
              </button>
            )}
          </h3>
          <CompanyName job={job} className="mt-0.5 text-[15px] text-text" />
        </div>
        <p className="break-words font-display text-[19px] font-extrabold leading-tight text-text">
          {payText(job)}
        </p>
        <ul className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[14px] text-text">
          {jobPlace(job) ? (
            <Fact icon={job.mode === 'remote' ? House : MapPin}>{jobPlace(job)}</Fact>
          ) : null}
          <Fact icon={BriefcaseBusiness}>{JOB_TYPES[job.type]}</Fact>
          <Fact icon={Star}>{experienceText(job)}</Fact>
          <Fact icon={Clock3}>{left.text}</Fact>
        </ul>
        <p className="flex min-w-0 flex-wrap gap-1.5">
          <Tag>{WORK_MODES[job.mode]}</Tag>
          {skills.map((s) => (
            <Tag key={s}>{s}</Tag>
          ))}
          {job.skills.length > 3 ? <Tag>+{job.skills.length - 3}</Tag> : null}
        </p>
        {job.why[0] ? (
          <p className="jb-ink flex min-w-0 items-center gap-1.5 text-[14px] font-semibold">
            <Sparkles className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{reasonText(job.why[0])}</span>
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3">
          <p className="min-w-0 flex-1 basis-28 break-words text-[13.5px] text-text-muted">
            {preview ? '0 applied' : `${job.applicants.toLocaleString()} applied`} ·{' '}
            {sinceText(job.postedAt).toLowerCase()}
            {own ? `, by ${job.by.displayName}` : ''}
          </p>
          {preview ? null : applied ? (
            <StatusPill status={applied} own />
          ) : (
            <button
              type="button"
              onClick={easy ? onApply : onOpen}
              data-testid={easy ? 'job-apply' : 'job-view'}
              className="jb-cat inline-flex min-h-11 items-center justify-center rounded-full px-4 text-[14.5px] font-semibold transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              {easy ? 'Easy apply' : 'View job'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
