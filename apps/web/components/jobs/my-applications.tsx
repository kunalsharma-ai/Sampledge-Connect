'use client';
import * as React from 'react';
import {
  BadgeCheck,
  CalendarClock,
  CircleX,
  Eye,
  LayoutGrid,
  MessageCircle,
  Search,
  Send,
  Star,
  Undo2,
} from 'lucide-react';
import {
  APPLICATION_STATUS,
  type ApplicationStatus,
  type JobApplication,
  type MyJobs,
} from '@sampledge/contracts';
import { Button, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import { dayText, jobsChanged, useJobsApi, useJobsChanged, useJobsData } from '@/lib/jobs';
import { ConfirmDialog } from '../games/confirm-dialog';
import { Answers, InterviewBox, Messages, Road } from './application';
import { BackButton } from './job-view';
import {
  CompanyLogo,
  Nothing,
  NumberTile,
  PageHead,
  StatusPill,
  TILES,
  card,
  catStyle,
  mainBtn,
  sideBtn,
} from './looks';

const GROUPS: { id: string; label: string; icon: typeof Eye; color: string; of: ApplicationStatus[] }[] = [
  { id: 'new', label: 'Submitted', icon: Send, color: '#1d4ed8', of: ['new'] },
  { id: 'viewed', label: 'Seen', icon: Eye, color: '#0e6f94', of: ['viewed', 'review'] },
  { id: 'short', label: 'Shortlisted', icon: Star, color: '#0f766e', of: ['shortlisted', 'assessment'] },
  { id: 'talk', label: 'Interview', icon: CalendarClock, color: '#7c3aed', of: ['interview', 'interviewed'] },
  { id: 'yes', label: 'Selected', icon: BadgeCheck, color: '#047857', of: ['selected'] },
  { id: 'over', label: 'Not selected', icon: CircleX, color: '#526077', of: ['rejected', 'withdrawn'] },
]; // prettier-ignore

function Head({ a, big }: { a: JobApplication; big?: boolean }) {
  const name = a.job.company || a.person.displayName;
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-3">
      <CompanyLogo brand={a.job.brand} name={name} />
      <div className="min-w-0 flex-1 basis-44">
        <h3
          className={cn(
            'jb-ink break-words font-display font-extrabold leading-snug',
            big ? 'text-[24px]' : 'text-[18px]',
          )}
        >
          {a.job.title}
        </h3>
        <p className="break-words text-[14.5px] text-text-muted">
          {name}, sent {dayText(a.at)}
        </p>
      </div>
      <StatusPill status={a.status} own />
    </div>
  );
}

/** Everywhere somebody applied, and where each one stands. */
export function MyApplications({
  onOpenJob,
  onOpen,
  onDiscover,
}: {
  onOpenJob: (jobId: string) => void;
  onOpen: (applicationId: string) => void;
  onDiscover: () => void;
}) {
  const { data, setData, error, reload } = useJobsData<MyJobs>('/mine');
  const [group, setGroup] = React.useState<string | null>(null);
  useJobsChanged(() => void reload());
  const back = useWithdraw();
  if (error && !data)
    return (
      <StateView
        state="error"
        title="This could not load"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    );
  const all = data?.applied;
  const of = GROUPS.find((g) => g.id === group);
  const list = all?.filter((a) => !of || of.of.includes(a.status));
  const change = (a: JobApplication) =>
    setData((d) =>
      d
        ? { ...d, applied: d.applied.map((x) => (x.applicationId === a.applicationId ? a : x)) }
        : d,
    );
  return (
    <div className="flex min-w-0 flex-col gap-5" data-testid="my-applications">
      <PageHead title="My applications" text="Where each one stands today." />
      {!all || !list ? (
        <>
          <Skeleton className="h-20 rounded-[22px]" />
          <Skeleton className="h-52 rounded-3xl" />
        </>
      ) : !all.length ? (
        <Nothing
          icon={Send}
          title="You have not applied yet"
          text="When you apply for a job, you follow every step of it here."
        >
          <button type="button" className={mainBtn} onClick={onDiscover}>
            <Search aria-hidden /> Find a job
          </button>
        </Nothing>
      ) : (
        <>
          <div className={TILES}>
            <NumberTile
              n={all.length}
              label="All"
              color="#1d4ed8"
              icon={LayoutGrid}
              on={!group}
              onClick={() => setGroup(null)}
            />
            {GROUPS.map((g) => (
              <NumberTile
                key={g.id}
                n={all.filter((a) => g.of.includes(a.status)).length}
                label={g.label}
                color={g.color}
                icon={g.icon}
                on={group === g.id}
                onClick={() => setGroup(group === g.id ? null : g.id)}
              />
            ))}
          </div>
          {list.length ? (
            <ul className="flex flex-col gap-4">
              {list.map((a, i) => (
                <li
                  key={a.applicationId}
                  style={catStyle(a.job.category, i)}
                  className={cn(card, 'jb-up flex min-w-0 flex-col gap-4 p-4 sm:p-5')}
                  data-testid="my-application"
                >
                  <Head a={a} />
                  {a.status === 'withdrawn' ? null : <Road a={a} />}
                  {a.interviews.some(
                    (x) => x.state !== 'cancelled' && Date.parse(x.at) > Date.now(),
                  ) ? (
                    <InterviewBox a={a} onChange={change} />
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={sideBtn}
                      onClick={() => onOpen(a.applicationId)}
                      data-testid="application-open"
                    >
                      <Eye aria-hidden /> Details
                    </button>
                    {a.status === 'withdrawn' ? null : (
                      <button
                        type="button"
                        className={sideBtn}
                        onClick={() => onOpen(a.applicationId)}
                      >
                        <MessageCircle aria-hidden /> Message
                        {a.messages.length ? ` (${a.messages.length})` : ''}
                      </button>
                    )}
                    <button
                      type="button"
                      className={sideBtn}
                      onClick={() => onOpenJob(a.job.jobId)}
                    >
                      View job
                    </button>
                    {OPEN(a.status) ? (
                      <button
                        type="button"
                        className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-danger hover:underline"
                        onClick={() => back.ask(a)}
                      >
                        Withdraw
                      </button>
                    ) : null}
                    <span className="ms-auto text-[13.5px] text-text-muted">{a.ref}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-1 py-6 text-center text-[16px] text-text-muted">
              Nothing here right now.
            </p>
          )}
        </>
      )}
      {back.dialog}
    </div>
  );
}
const OPEN = (s: ApplicationStatus) => !['selected', 'rejected', 'withdrawn'].includes(s);

function useWithdraw() {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const [a, ask] = React.useState<JobApplication | null>(null);
  return {
    ask,
    dialog: (
      <ConfirmDialog
        open={!!a}
        title="Withdraw your application?"
        description="Your answers and messages are deleted, and they cannot read them any more. You can apply again."
        confirm="Withdraw"
        tone="danger"
        onClose={() => ask(null)}
        onConfirm={async () => {
          try {
            await call('DELETE', `/${a!.job.jobId}/apply`);
            toast({ title: 'Withdrawn', tone: 'success', durationMs: 2500 });
            jobsChanged();
          } catch (e) {
            toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
          }
          ask(null);
        }}
      />
    ),
  };
}

/** One's own application, whole. */
export function ApplicationView({
  a,
  onChange,
  onBack,
  onOpenJob,
}: {
  a: JobApplication;
  onChange: (a: JobApplication) => void;
  onBack: () => void;
  onOpenJob: (jobId: string) => void;
}) {
  const back = useWithdraw();
  const title = 'mb-3 font-display text-[19px] font-extrabold text-[color:var(--jm-ink)]';
  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      style={catStyle(a.job.category)}
      data-testid="application-view"
    >
      <BackButton onClick={onBack} />
      <section className={cn(card, 'flex flex-col gap-5 p-4 sm:p-6')}>
        <Head a={a} big />
        {a.status === 'withdrawn' ? null : <Road a={a} />}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={sideBtn} onClick={() => onOpenJob(a.job.jobId)}>
            View job
          </button>
          {OPEN(a.status) ? (
            <button type="button" className={sideBtn} onClick={() => back.ask(a)}>
              <Undo2 aria-hidden /> Withdraw
            </button>
          ) : null}
          <span className="ms-auto text-[14px] text-text-muted">Number {a.ref}</span>
        </div>
      </section>
      {a.interviews.length ? (
        <section className={cn(card, 'p-4 sm:p-6')}>
          <h3 className={title}>Interview</h3>
          <InterviewBox a={a} onChange={onChange} />
        </section>
      ) : null}
      <div className="grid min-w-0 items-start gap-4 @min-[900px]/jb:grid-cols-2">
        <section className={cn(card, 'p-4 sm:p-6')}>
          <h3 className={title}>Messages</h3>
          <Messages a={a} onChange={onChange} />
        </section>
        <div className="flex min-w-0 flex-col gap-4">
          <section className={cn(card, 'flex flex-col gap-3 p-4 sm:p-6')}>
            <h3 className={cn(title, 'mb-0')}>What you sent</h3>
            {a.basics || a.note ? (
              <Answers a={a} />
            ) : (
              <p className="text-[15px] text-text-muted">Your answers are deleted.</p>
            )}
          </section>
          <section className={cn(card, 'p-4 sm:p-6')}>
            <h3 className={title}>Every step</h3>
            <ol className="flex flex-col gap-2.5">
              {[...a.steps].reverse().map((s, i) => (
                <li key={i} className="flex justify-between gap-3 text-[15px]">
                  <span className={cn('text-text', !i && 'font-bold')}>
                    {s.status === 'new' ? 'Submitted' : APPLICATION_STATUS[s.status]}
                  </span>
                  <span className="shrink-0 text-text-muted">{dayText(s.at)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      {back.dialog}
    </div>
  );
}
