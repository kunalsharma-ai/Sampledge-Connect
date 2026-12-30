'use client';
import * as React from 'react';
import { ArrowLeft, Check, ChevronRight, Send, ThumbsDown, UsersRound } from 'lucide-react';
import {
  APPLICATION_STATUS,
  type ApplicationStatus,
  type JobApplication,
  type MyJobs as MyJobsData,
} from '@sampledge/contracts';
import { Avatar, Button, Skeleton, StateView, Textarea, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import {
  STATE_TEXT,
  jobsChanged,
  sinceText,
  timeLeft,
  useJobsApi,
  useJobsChanged,
  useJobsData,
} from '@/lib/jobs';
import { useProfileViewer } from '../profile/profile-viewer';
import { FileViewer } from './file-viewer';
import { JobMark } from './job-card';
import { FileRow } from './job-view';

const TONE: Record<ApplicationStatus, string> = {
  sent: 'bg-surface-sunken text-text',
  seen: 'bg-surface-sunken text-text',
  shortlisted: 'bg-accent-soft text-text',
  selected: 'bg-success/15 text-text',
  not_selected: 'bg-surface-sunken text-text-muted',
  withdrawn: 'bg-surface-sunken text-text-muted',
};
export function StatusPill({ status }: { status: ApplicationStatus }) {
  return (
    <span
      className={cn('shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold', TONE[status])}
      data-testid="application-status"
    >
      {APPLICATION_STATUS[status]}
    </span>
  );
}

/** Yours: the jobs you posted with who applied, and where you applied. */
export function MyJobs({
  onOpenJob,
  onApplications,
  onApplication,
  onPost,
  onJobs,
}: {
  onOpenJob: (jobId: string) => void;
  onApplications: (jobId: string) => void;
  onApplication: (applicationId: string) => void;
  onPost: (() => void) | null;
  onJobs: () => void;
}) {
  const { data, error, reload } = useJobsData<MyJobsData>('/mine');
  useJobsChanged(() => void reload());
  if (error && !data)
    return (
      <StateView
        state="error"
        title="This could not load"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    );
  if (!data) return <Skeleton className="h-64 rounded-2xl" />;
  const row =
    'flex w-full min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-start shadow-sm transition-colors hover:border-accent/60';
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2" data-testid="my-jobs">
      <section aria-label="Jobs you posted" className="flex min-w-0 flex-col gap-2">
        <h2 className="px-1 text-label font-semibold text-text">
          Jobs you posted{' '}
          <span className="font-normal text-text-subtle">{data.posted.length || ''}</span>
        </h2>
        {data.posted.length ? (
          data.posted.map((j) => (
            <div key={j.jobId} className={cn(row, 'flex-wrap')} data-testid="my-posted">
              <button
                type="button"
                onClick={() => onOpenJob(j.jobId)}
                className="flex min-w-0 flex-1 basis-52 items-center gap-3 rounded-xl text-start"
              >
                <JobMark job={j} className="size-11" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    {j.title}
                  </span>
                  <span className="block truncate text-meta text-text-muted">
                    {j.status === 'open' ? timeLeft(j).text : STATE_TEXT[j.status]}
                  </span>
                </span>
              </button>
              <Button
                size="sm"
                variant={j.waiting ? 'primary' : 'secondary'}
                className="rounded-full"
                onClick={() => onApplications(j.jobId)}
              >
                <UsersRound /> {j.applications} applied
                {j.waiting ? (
                  <span className="rounded-full bg-white/25 px-1.5 text-[11px]">
                    {j.waiting} new
                  </span>
                ) : null}
              </Button>
            </div>
          ))
        ) : (
          <Empty
            text="You have not posted a job yet."
            action={
              onPost ? (
                <Button className="rounded-full" onClick={onPost}>
                  Post a job
                </Button>
              ) : null
            }
          />
        )}
      </section>
      <section aria-label="Where you applied" className="flex min-w-0 flex-col gap-2">
        <h2 className="px-1 text-label font-semibold text-text">
          Where you applied{' '}
          <span className="font-normal text-text-subtle">{data.applied.length || ''}</span>
        </h2>
        {data.applied.length ? (
          data.applied.map((a) => (
            <button
              key={a.applicationId}
              type="button"
              onClick={() => onApplication(a.applicationId)}
              className={row}
              data-testid="my-applied"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label font-semibold text-text">
                  {a.job.title}
                </span>
                <span className="block truncate text-meta text-text-muted">
                  {a.job.company || a.person.displayName} · {sinceText(a.at)}
                </span>
              </span>
              <StatusPill status={a.status} />
              <ChevronRight
                className="size-4 shrink-0 text-text-subtle rtl:rotate-180"
                aria-hidden
              />
            </button>
          ))
        ) : (
          <Empty
            text="Jobs you apply for appear here."
            action={
              <Button variant="secondary" className="rounded-full" onClick={onJobs}>
                Look at jobs
              </Button>
            }
          />
        )}
      </section>
    </div>
  );
}
const Empty = ({ text, action }: { text: string; action: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong px-4 py-8 text-center text-meta text-text-muted">
    {text}
    {action}
  </div>
);

/** Who applied for one job. */
export function Applications({
  jobId,
  onBack,
  onOpen,
}: {
  jobId: string;
  onBack: () => void;
  onOpen: (applicationId: string) => void;
}) {
  const { data, error, reload } = useJobsData<JobApplication[]>(`/${jobId}/applications`);
  useJobsChanged(() => void reload());
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3" data-testid="job-applicants">
      <Back onClick={onBack} />
      <h2 className="px-1 text-h2 text-text">
        Who applied
        {data?.[0] ? <span className="text-text-muted"> for {data[0].job.title}</span> : null}
      </h2>
      {error ? (
        <StateView state="error" title="This could not load" description={error} />
      ) : !data ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : data.length ? (
        <ul className="flex flex-col gap-2">
          {data.map((a) => (
            <li key={a.applicationId}>
              <button
                type="button"
                onClick={() => onOpen(a.applicationId)}
                data-testid="applicant"
                className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-start shadow-sm transition-colors hover:border-accent/60"
              >
                <Avatar
                  name={a.person.displayName}
                  who={a.person.userId}
                  src={a.person.avatarUrl ? toApiUrl(a.person.avatarUrl) : null}
                  size="md"
                  profile={false}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    {a.person.displayName}
                  </span>
                  <span className="line-clamp-1 text-meta text-text-muted">
                    {a.note || (a.cv ? 'Sent a CV' : '')}
                  </span>
                </span>
                {a.status === 'sent' ? (
                  <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-[12px] font-semibold text-accent-fg">
                    New
                  </span>
                ) : (
                  <StatusPill status={a.status} />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title="Nobody applied yet"
          description="You get a notification when somebody does."
        />
      )}
    </div>
  );
}
const Back = ({ onClick }: { onClick: () => void }) => (
  <Button
    variant="ghost"
    className="-ms-2 self-start rounded-full"
    onClick={onClick}
    data-testid="job-back"
  >
    <ArrowLeft className="rtl:rotate-180" /> Back
  </Button>
);

/** One application, for the two people it is about. Their words here open no chat. */
export function ApplicationView({
  applicationId,
  onBack,
  onOpenJob,
}: {
  applicationId: string;
  onBack: () => void;
  onOpenJob: (jobId: string) => void;
}) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const path = `/applications/${applicationId}`;
  const { data: a, setData, error } = useJobsData<JobApplication>(path);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [cv, setCv] = React.useState(false);
  const run = async (what: () => Promise<JobApplication>) => {
    setBusy(true);
    try {
      setData(await what());
      jobsChanged();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (error && !a)
    return (
      <>
        <Back onClick={onBack} />
        <StateView
          state="empty"
          title="This application is not here any more"
          description={error}
        />
      </>
    );
  if (!a)
    return (
      <>
        <Back onClick={onBack} />
        <Skeleton className="h-64 rounded-2xl" />
      </>
    );
  const canWrite = a.poster || a.messages.some((m) => m.from === 'poster');
  const mine = a.poster ? 'poster' : 'applicant';
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3" data-testid="application">
      <Back onClick={onBack} />
      <article className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => openProfile(a.person.userId)}
            className="flex min-w-0 flex-1 basis-52 items-center gap-3 rounded-xl text-start"
          >
            <Avatar
              name={a.person.displayName}
              who={a.person.userId}
              src={a.person.avatarUrl ? toApiUrl(a.person.avatarUrl) : null}
              size="lg"
              profile={false}
            />
            <span className="min-w-0">
              <span className="block break-words text-body font-semibold text-text">
                {a.person.displayName}
              </span>
              <span className="block text-meta text-text-muted">
                {a.poster ? `Applied ${sinceText(a.at).toLowerCase()}` : 'Posted this job'}
              </span>
            </span>
          </button>
          <StatusPill status={a.status} />
        </div>
        <button
          type="button"
          onClick={() => onOpenJob(a.job.jobId)}
          className="self-start text-start text-label font-semibold text-accent underline-offset-4 hover:underline"
        >
          {a.job.title}
          {a.job.company ? ` · ${a.job.company}` : ''}
        </button>
        {a.note ? (
          <p className="whitespace-pre-wrap break-words rounded-2xl bg-surface-sunken px-4 py-3 text-label font-normal text-text">
            {a.note}
          </p>
        ) : null}
        {a.cv ? (
          <div className="max-w-md">
            <FileRow file={a.cv} onOpen={() => setCv(true)} />
          </div>
        ) : null}
        {a.poster ? (
          <div
            className="flex flex-wrap gap-2 border-t border-border pt-4"
            role="group"
            aria-label="Your decision"
          >
            {(
              [
                ['shortlisted', 'Shortlist', Check],
                ['selected', 'Select', Check],
                ['not_selected', 'Not this time', ThumbsDown],
              ] as const
            ).map(([s, label, Icon]) => (
              <Button
                key={s}
                size="sm"
                variant={a.status === s ? 'primary' : 'secondary'}
                aria-pressed={a.status === s}
                disabled={busy}
                className="rounded-full"
                onClick={() => void run(() => call<JobApplication>('PATCH', path, { status: s }))}
                data-testid={`answer-${s}`}
              >
                <Icon /> {label}
              </Button>
            ))}
          </div>
        ) : null}
      </article>
      <section
        aria-label="Messages about this application"
        className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-sm sm:p-6"
      >
        <h3 className="text-label font-semibold text-text">Messages</h3>
        {a.messages.length ? (
          <ul className="flex flex-col gap-2">
            {a.messages.map((m, i) => (
              <li
                key={i}
                className={cn(
                  'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-label font-normal text-text',
                  m.from === mine ? 'self-end bg-accent-soft' : 'self-start bg-surface-sunken',
                )}
              >
                {m.text}
                <span className="mt-0.5 block text-[11px] text-text-muted">{sinceText(m.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-meta text-text-muted">
            {a.poster
              ? 'Ask something, or say what comes next. Only the two of you read it.'
              : `You can write here as soon as ${a.person.displayName} answers.`}
          </p>
        )}
        {canWrite && a.status !== 'withdrawn' ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const words = text.trim();
              if (!words) return;
              void run(() =>
                call<JobApplication>('POST', `${path}/messages`, { text: words }),
              ).then((ok) => ok && setText(''));
            }}
          >
            <Textarea
              rows={2}
              value={text}
              maxLength={1000}
              aria-label="Your message"
              placeholder="Your message"
              onChange={(e) => setText(e.target.value)}
              className="min-w-0 flex-1 rounded-2xl text-label font-normal"
              data-testid="application-text"
            />
            <Button
              type="submit"
              aria-label="Send"
              loading={busy}
              disabled={!text.trim()}
              className="size-11 shrink-0 rounded-full p-0"
              data-testid="application-send"
            >
              {busy ? null : <Send />}
            </Button>
          </form>
        ) : null}
      </section>
      {cv && a.cv ? (
        <FileViewer file={a.cv} path={`${path}/cv`} onClose={() => setCv(false)} />
      ) : null}
    </div>
  );
}
