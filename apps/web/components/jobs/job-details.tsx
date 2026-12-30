'use client';
import * as React from 'react';
import {
  Award,
  BriefcaseBusiness,
  Building2,
  CircleCheck,
  Clock3,
  ExternalLink,
  Globe,
  House,
  Mail,
  MapPin,
  ShieldAlert,
  Star,
  UsersRound,
} from 'lucide-react';
import {
  JOB_BENEFITS,
  JOB_CATEGORIES,
  JOB_COMPANY_SIZES,
  JOB_EDUCATION,
  JOB_LEVELS,
  JOB_SECTIONS,
  JOB_TYPES,
  PAY_PARTS,
  WORK_MODES,
  experienceText,
  jobTextPlain,
  type Job,
  type JobCompany,
  type JobSection,
  type PayPart,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { dayText, jobPlace, sinceText, timeLeft } from '@/lib/jobs';
import { CompanyName, Tag, jobWith, payText } from './job-card';
import { JobWords } from './job-text';
import { CompanyLogo, Rings, card, catStyle } from './looks';

/** The top of a job: what it is, with whom, where and for how much. */
export function JobHead({ job, children }: { job: Job; children?: React.ReactNode }) {
  const left = timeLeft(job);
  const facts = [
    { icon: job.mode === 'remote' ? House : MapPin, text: jobPlace(job) },
    { icon: BriefcaseBusiness, text: `${JOB_TYPES[job.type]}, ${WORK_MODES[job.mode].toLowerCase()}` }, // prettier-ignore
    { icon: Star, text: experienceText(job) },
    { icon: UsersRound, text: job.openings === 1 ? '1 opening' : `${job.openings} openings` },
    ...(job.status === 'open' ? [{ icon: Clock3, text: left.text }] : []),
  ];
  return (
    <div style={catStyle(job.category)} className="jb-field rounded-3xl p-5 @min-[700px]/jb:p-7">
      <Rings faint />
      <div className="flex items-start gap-4">
        <CompanyLogo
          brand={job.brand}
          name={jobWith(job)}
          className="max-[480px]:size-11 @min-[700px]/jb:size-[78px] @min-[700px]/jb:text-[26px]"
        />
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-display text-[23px] font-black leading-tight @min-[700px]/jb:text-[36px]">
            {job.title}
          </h2>
          <CompanyName job={job} className="mt-1.5 text-[16px] font-semibold" />
        </div>
      </div>
      <p className="mt-4 break-words text-[24px] font-black leading-tight @min-[700px]/jb:text-[30px]">
        {payText(job)}
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
        {facts.map((f) => (
          <li key={f.text} className="inline-flex min-w-0 max-w-full items-center gap-2">
            <f.icon className="size-[18px] shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{f.text}</span>
          </li>
        ))}
      </ul>
      {children ? <div className="mt-5 flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5 border-t border-border py-5 first:border-0 first:pt-0 last:pb-0">
      <h3 className="jb-ink font-display text-[19px] font-extrabold">{title}</h3>
      {children}
    </section>
  );
}
const Rows = ({ rows }: { rows: [string, string][] }) =>
  rows.length ? (
    <dl className="grid gap-x-6 gap-y-3 @min-[560px]/jb:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[13.5px] text-text-muted">{k}</dt>
          <dd className="break-words text-[15px] font-semibold text-text">{v}</dd>
        </div>
      ))}
    </dl>
  ) : null;
const some = (rows: [string, string | null | undefined | false][]) =>
  rows.filter((r): r is [string, string] => !!r[1]);

/** Everything the job says. Only what was written stands here; an empty line is left out. */
export function JobBody({ job }: { job: Job }) {
  const said = (Object.keys(JOB_SECTIONS) as JobSection[]).filter((k) =>
    jobTextPlain(job.sections[k] ?? []),
  );
  const pay = Object.entries(job.payParts) as [PayPart, string][];
  const benefits = [...job.benefits.map((b) => JOB_BENEFITS[b])];
  const learn = some([
    ['Lowest qualification', job.education !== 'any' && JOB_EDUCATION[job.education]],
    ['Welcome too', job.educationWanted],
    ['Specialisation', job.specialization],
    ['Degree', job.degree],
    ['Certificates', job.certifications],
    ['Relevant experience', job.relevantExp],
    ['Background', job.background],
  ]);
  const facts = some([
    ['Category', JOB_CATEGORIES[job.category]],
    ['Kind of work', job.jobFunction],
    ['Level', job.level && JOB_LEVELS[job.level]],
    ['Department', job.department],
    ['Reports to', job.reportsTo],
    ['Area', job.area],
    ['Address', job.address],
    ['Also in', job.places.join(', ')],
    ['Can work from', job.remoteFrom],
    ['Start', job.immediate && 'At once'],
    ['Last day to apply', dayText(job.deadline)],
  ]);
  return (
    <div style={catStyle(job.category)} className={cn(card, 'p-5 @min-[560px]/jb:p-6')}>
      {said.map((k) => (
        <Part key={k} title={JOB_SECTIONS[k]}>
          <JobWords text={job.sections[k]!} />
        </Part>
      ))}
      {job.skills.length || job.skillsWanted.length ? (
        <Part title="Skills">
          {job.skills.length ? (
            <div className="flex flex-wrap gap-2">
              {job.skills.map((s) => (
                <Tag key={s} icon={CircleCheck}>
                  {s}
                </Tag>
              ))}
            </div>
          ) : null}
          {job.skillsWanted.length ? (
            <>
              <p className="text-[14px] text-text-muted">Good to have</p>
              <div className="flex flex-wrap gap-2">
                {job.skillsWanted.map((s) => (
                  <Tag key={s}>{s}</Tag>
                ))}
              </div>
            </>
          ) : null}
        </Part>
      ) : null}
      {learn.length ? (
        <Part title="Education and background">
          <Rows rows={learn} />
        </Part>
      ) : null}
      {pay.length || benefits.length || job.otherBenefits ? (
        <Part title="Pay and benefits">
          <Rows rows={pay.map(([k, v]) => [PAY_PARTS[k], v])} />
          {benefits.length ? (
            <ul className="grid gap-2 @min-[560px]/jb:grid-cols-2">
              {benefits.map((b) => (
                <li key={b} className="flex items-center gap-2 text-[15px] text-text">
                  <Award className="size-[18px] shrink-0 text-success" aria-hidden /> {b}
                </li>
              ))}
            </ul>
          ) : null}
          {job.otherBenefits ? (
            <p className="whitespace-pre-wrap break-words text-[15px] text-text">
              {job.otherBenefits}
            </p>
          ) : null}
        </Part>
      ) : null}
      <Part title="At a glance">
        <Rows rows={facts} />
      </Part>
    </div>
  );
}

export function CompanyBox({
  company: c,
  onJobs,
}: {
  company: JobCompany;
  onJobs?: (() => void) | null;
}) {
  const link = 'inline-flex min-h-9 min-w-0 max-w-full items-center gap-2 text-[15px] text-text';
  return (
    <section className={cn(card, 'flex flex-col gap-3 p-5')} aria-label="The company">
      <div className="flex items-center gap-3">
        <CompanyLogo brand={c} name={c.name} />
        <div className="min-w-0">
          <h3 className="break-words font-display text-[18px] font-extrabold leading-snug text-text">
            {c.name}
          </h3>
          <p className="text-[14px] text-text-muted">{c.industry}</p>
        </div>
      </div>
      {c.about ? (
        <p className="line-clamp-[8] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-text">
          {c.about}
        </p>
      ) : null}
      <div className="flex flex-col">
        <span className={link}>
          <MapPin className="size-[18px] shrink-0 text-text-muted" aria-hidden /> {c.location}
        </span>
        {c.size ? (
          <span className={link}>
            <Building2 className="size-[18px] shrink-0 text-text-muted" aria-hidden />
            {JOB_COMPANY_SIZES[c.size]} people
          </span>
        ) : null}
        {c.website ? (
          <a
            className={cn(link, 'underline underline-offset-4')}
            href={c.website}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            <Globe className="size-[18px] shrink-0 text-text-muted" aria-hidden />
            <span className="truncate">
              {c.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </span>
          </a>
        ) : null}
        {c.linkedin ? (
          <a
            className={cn(link, 'underline underline-offset-4')}
            href={c.linkedin}
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            <ExternalLink className="size-[18px] shrink-0 text-text-muted" aria-hidden /> LinkedIn
          </a>
        ) : null}
        {c.email ? (
          <a className={cn(link, 'underline underline-offset-4')} href={`mailto:${c.email}`}>
            <Mail className="size-[18px] shrink-0 text-text-muted" aria-hidden />
            <span className="truncate">{c.email}</span>
          </a>
        ) : null}
      </div>
      {onJobs && c.openJobs > 1 ? (
        <button
          type="button"
          onClick={onJobs}
          className="self-start text-[15px] font-bold text-[color:var(--jm-ink)] underline-offset-4 hover:underline"
        >
          All {c.openJobs} jobs of this company
        </button>
      ) : null}
    </section>
  );
}

/** Always the same words, for every job. */
export function FeeWarning() {
  return (
    <p className="flex items-start gap-3 rounded-3xl border border-warning/40 bg-warning/10 p-4 text-[14.5px] leading-relaxed text-text">
      <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span>
        <strong>Never pay for a job.</strong> Nobody here may ask you for a fee, a deposit, bank
        details, passwords or identity papers. If they do, report the job.
      </span>
    </p>
  );
}
export const postedText = (job: Job) => `Posted ${sinceText(job.postedAt).toLowerCase()}`;
