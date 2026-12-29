'use client';
import * as React from 'react';
import {
  ArrowLeft,
  CircleCheckBig,
  Eye,
  FileText,
  Flag as FlagIcon,
  Lock,
  Paperclip,
  Pencil,
  Send,
  Trash2,
  UsersRound,
} from 'lucide-react';
import {
  APPLICATION_STATUS,
  JOB_COMMENT_MAX,
  JOB_DOCUMENTS_MAX,
  type Job,
  type JobApplication,
  type JobComment,
  type JobComments,
  type JobFile,
  type JobSetup,
  type SendJobComment,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { STATE_TEXT, dayText, jobsChanged, sinceText, useJobsApi, useJobsData } from '@/lib/jobs';
import { newActionId } from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { ReportDialog } from '../network/report-dialog';
import { useProfileViewer } from '../profile/profile-viewer';
import { FileViewer } from './file-viewer';
import { JobMark, JobPlace, JobTag, JobTags } from './job-card';

const sizeText = (n: number) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;

export function FileRow({
  file,
  onOpen,
  onRemove,
}: {
  file: JobFile;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1 rounded-xl border border-border bg-surface">
      <button
        type="button"
        onClick={onOpen}
        data-testid="job-file"
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 text-start text-meta text-text hover:text-accent"
      >
        <FileText className="size-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{file.name}</span>
        <span className="shrink-0 text-text-subtle">{sizeText(file.size)}</span>
        <Eye className="size-4 shrink-0" aria-hidden />
        <span className="sr-only">Look at it</span>
      </button>
      {onRemove ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Delete ${file.name}`}
          onClick={onRemove}
          className="me-1"
        >
          <Trash2 />
        </Button>
      ) : null}
    </span>
  );
}

/** One job on its own page: what it is, Apply, and the comments. */
export function JobView({
  jobId,
  setup,
  onBack,
  onEdit,
  onApplications,
}: {
  jobId: string;
  setup: JobSetup;
  onBack: () => void;
  onEdit: (j: Job) => void;
  onApplications: (j: Job) => void;
}) {
  const { call, upload } = useJobsApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const { data: job, setData, error, reload } = useJobsData<Job>(`/${jobId}`);
  const [apply, setApply] = React.useState(false);
  const [report, setReport] = React.useState(false);
  const [ask, setAsk] = React.useState<'close' | 'delete' | 'withdraw' | null>(null);
  const [file, setFile] = React.useState<JobFile | null>(null);
  const run = async (what: () => Promise<unknown>, done?: string) => {
    try {
      await what();
      if (done) toast({ title: done, tone: 'success' });
      jobsChanged();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    }
  };
  const back = (
    <Button
      variant="ghost"
      className="-ms-2 self-start rounded-full"
      onClick={onBack}
      data-testid="job-back"
    >
      <ArrowLeft className="rtl:rotate-180" /> Back
    </Button>
  );
  if (error && !job)
    return (
      <>
        {back}
        <StateView state="empty" title="This job is not here any more" description={error} />
      </>
    );
  if (!job)
    return (
      <>
        {back}
        <Skeleton className="h-64 rounded-2xl" />
      </>
    );
  const applied = job.applied && job.applied !== 'withdrawn' ? job.applied : null;
  return (
    <div className="flex flex-col gap-4" data-testid="job-view">
      {back}
      <article className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm">
        <div className="flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex items-start gap-3 sm:gap-4">
            <JobMark job={job} className="sm:size-16 sm:text-h3" />
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-h2 leading-tight text-text">{job.title}</h2>
              <p className="mt-1 break-words text-label font-normal text-text">
                {job.company || job.by.displayName}
              </p>
              <JobPlace job={job} className="mt-1.5" />
            </div>
            {job.status !== 'open' ? <JobTag tone="warn">{STATE_TEXT[job.status]}</JobTag> : null}
          </div>
          <JobTags job={job} all />
          {job.mine ? (
            <div className="flex flex-wrap gap-2">
              <Button
                className="rounded-full max-sm:w-full"
                onClick={() => onApplications(job)}
                data-testid="job-applications"
              >
                <UsersRound /> Who applied ({job.applications ?? 0})
              </Button>
              {job.status !== 'removed' ? (
                <Button
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => onEdit(job)}
                  data-testid="job-edit"
                >
                  <Pencil /> Change
                </Button>
              ) : null}
              {job.status === 'open' ? (
                <Button
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => setAsk('close')}
                >
                  <Lock /> Close
                </Button>
              ) : job.status === 'closed' ? (
                <Button
                  variant="secondary"
                  className="rounded-full"
                  onClick={() =>
                    void run(
                      async () => setData(await call<Job>('POST', `/${jobId}/reopen`)),
                      'Open again',
                    )
                  }
                >
                  Open again
                </Button>
              ) : null}
              <Button variant="ghost" className="rounded-full" onClick={() => setAsk('delete')}>
                <Trash2 /> Delete
              </Button>
            </div>
          ) : applied ? (
            <p
              className="flex flex-wrap items-center gap-2 rounded-2xl bg-success/10 px-4 py-3 text-label font-normal text-text"
              data-testid="job-applied"
            >
              <CircleCheckBig className="size-5 shrink-0 text-success" aria-hidden />
              <span className="min-w-0 flex-1">
                You applied. <strong>{APPLICATION_STATUS[applied]}</strong>
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full"
                onClick={() => setAsk('withdraw')}
              >
                Take it back
              </Button>
            </p>
          ) : job.canApply ? (
            <Button
              size="lg"
              className="rounded-full sm:self-start sm:px-10"
              onClick={() => setApply(true)}
              data-testid="job-apply"
            >
              <Send /> Apply now
            </Button>
          ) : null}
        </div>
        <div className="flex flex-col gap-5 border-t border-border p-4 sm:p-6">
          <section>
            <h3 className="mb-1.5 text-label font-semibold text-text">About the job</h3>
            <p className="max-w-prose whitespace-pre-wrap break-words text-label font-normal leading-relaxed text-text">
              {job.description}
            </p>
          </section>
          {job.skills.length ? (
            <section>
              <h3 className="mb-1.5 text-label font-semibold text-text">Skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {job.skills.map((s) => (
                  <JobTag key={s}>{s}</JobTag>
                ))}
              </div>
            </section>
          ) : null}
          {job.documents.length || (job.mine && setup.documents && job.status !== 'removed') ? (
            <section>
              <h3 className="mb-1.5 text-label font-semibold text-text">Documents</h3>
              <div className="flex max-w-xl flex-col gap-1.5">
                {job.documents.map((f) => (
                  <FileRow
                    key={f.fileId}
                    file={f}
                    onOpen={() => setFile(f)}
                    onRemove={
                      job.mine
                        ? () =>
                            void run(async () =>
                              setData(await call<Job>('DELETE', `/${jobId}/documents/${f.fileId}`)),
                            )
                        : undefined
                    }
                  />
                ))}
                {job.mine && setup.documents && job.documents.length < JOB_DOCUMENTS_MAX ? (
                  <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong text-meta text-text-muted focus-within:ring-2 focus-within:ring-accent hover:border-accent hover:text-text">
                    <Paperclip className="size-4" aria-hidden /> Add a document (up to{' '}
                    {setup.maxFileMb} MB)
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        if (f.size > setup.maxFileMb * 1024 * 1024)
                          return toast({
                            title: `Files can be up to ${setup.maxFileMb} MB`,
                            tone: 'danger',
                          });
                        void run(async () => setData(await upload<Job>(`/${jobId}/documents`, f)));
                      }}
                    />
                  </label>
                ) : null}
              </div>
            </section>
          ) : null}
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-meta text-text-muted">
            <button
              type="button"
              onClick={() => openProfile(job.by.userId)}
              className="flex min-w-0 items-center gap-2 rounded-full pe-2 text-text hover:text-accent"
            >
              <Avatar
                name={job.by.displayName}
                src={job.by.avatarUrl ? toApiUrl(job.by.avatarUrl) : null}
                size="sm"
                profile={false}
              />
              <span className="truncate font-medium">{job.by.displayName}</span>
            </button>
            <span>Posted {sinceText(job.postedAt).toLowerCase()}</span>
            <span>{job.openings === 1 ? '1 person wanted' : `${job.openings} people wanted`}</span>
            <span>Last day {dayText(job.deadline)}</span>
            {job.mine ? null : (
              <button
                type="button"
                onClick={() => setReport(true)}
                className="ms-auto flex min-h-8 items-center gap-1.5 rounded-full px-2 hover:text-text"
                data-testid="job-report"
              >
                <FlagIcon className="size-3.5" aria-hidden /> Report
              </button>
            )}
          </p>
        </div>
      </article>
      {job.commentsOn ? <Comments job={job} /> : null}

      {apply ? (
        <ApplyDialog
          job={job}
          setup={setup}
          onClose={() => setApply(false)}
          onSent={() => {
            setApply(false);
            toast({ title: 'Your application is on its way', tone: 'success' });
            jobsChanged();
            void reload();
          }}
        />
      ) : null}
      {file ? (
        <FileViewer
          file={file}
          path={`/${jobId}/documents/${file.fileId}`}
          onClose={() => setFile(null)}
        />
      ) : null}
      <ReportDialog
        open={report}
        onOpenChange={setReport}
        targetType="job"
        targetId={jobId}
        name="this job"
      />
      <ConfirmDialog
        open={ask !== null}
        title={
          ask === 'delete'
            ? 'Delete this job?'
            : ask === 'close'
              ? 'Close this job?'
              : 'Take your application back?'
        }
        description={
          ask === 'delete'
            ? 'The job, its applications, documents and comments are gone for good.'
            : ask === 'close'
              ? 'Nobody finds it or applies any more. You can open it again.'
              : 'Your words and your CV are deleted. You can apply again.'
        }
        confirm={ask === 'delete' ? 'Delete' : ask === 'close' ? 'Close it' : 'Take it back'}
        tone={ask === 'close' ? 'primary' : 'danger'}
        onClose={() => setAsk(null)}
        onConfirm={async () => {
          const ok =
            ask === 'delete'
              ? await run(() => call('DELETE', `/${jobId}`), 'The job is deleted')
              : ask === 'close'
                ? await run(
                    async () => setData(await call<Job>('POST', `/${jobId}/close`)),
                    'The job is closed',
                  )
                : await run(() => call('DELETE', `/${jobId}/apply`), 'Taken back');
          setAsk(null);
          if (ok && ask === 'delete') onBack();
          else if (ok) void reload();
        }}
      />
    </div>
  );
}

function ApplyDialog({
  job,
  setup,
  onClose,
  onSent,
}: {
  job: Job;
  setup: JobSetup;
  onClose: () => void;
  onSent: () => void;
}) {
  const { call, upload } = useJobsApi();
  const [note, setNote] = React.useState('');
  const [cv, setCv] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim() && !cv)
      return setError(setup.cv ? 'Write a few words or add your CV' : 'Write a few words');
    setBusy(true);
    setError(null);
    try {
      const cvId = cv ? (await upload<JobFile>('/cv', cv)).fileId : null;
      await call<JobApplication>('POST', `/${job.jobId}/apply`, { note: note.trim(), cvId });
      onSent();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={`Apply for ${job.title}`}
        description={`Only ${job.by.displayName} sees what you send.`}
        data-testid="apply-dialog"
      >
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-meta font-medium text-text">
            Why you?
            <Textarea
              autoFocus
              rows={5}
              value={note}
              maxLength={1000}
              placeholder="What you have done before, when you can start, how to reach you…"
              onChange={(e) => setNote(e.target.value)}
              className="rounded-xl text-label font-normal"
              data-testid="apply-note"
            />
          </label>
          {setup.cv ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-meta font-medium text-text">Your CV</span>
              {cv ? (
                <span className="flex min-h-11 items-center gap-2 rounded-xl bg-surface-sunken ps-3 text-meta text-text">
                  <FileText className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{cv.name}</span>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Take the CV away"
                    onClick={() => setCv(null)}
                  >
                    <Trash2 />
                  </Button>
                </span>
              ) : (
                <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong text-meta text-text-muted focus-within:ring-2 focus-within:ring-accent hover:border-accent hover:text-text">
                  <Paperclip className="size-4" aria-hidden /> Add your CV
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    className="sr-only"
                    data-testid="apply-cv"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      e.target.value = '';
                      if (f && f.size > setup.maxFileMb * 1024 * 1024)
                        return setError(`A CV can be up to ${setup.maxFileMb} MB`);
                      setError(null);
                      setCv(f);
                    }}
                  />
                </label>
              )}
              <span className="text-meta text-text-subtle">
                PDF or Word, up to {setup.maxFileMb} MB. Deleted when you take the application back.
              </span>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            size="lg"
            loading={busy}
            className="rounded-full"
            data-testid="apply-send"
          >
            <Send /> Send
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const INTERESTED = 'I’m interested';

/** Words only. A phone number or an address in them is shown to who posted the job, nobody else. */
function Comments({ job }: { job: Job }) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const path = `/${job.jobId}/comments`;
  const { data, setData, error, reload } = useJobsData<JobComments>(path);
  const [older, setOlder] = React.useState<JobComment[]>([]);
  const [next, setNext] = React.useState<string | null | undefined>(undefined);
  const [text, setText] = React.useState('');
  const [interested, setInterested] = React.useState(false);
  const [replyTo, setReplyTo] = React.useState<JobComment | null>(null);
  const [report, setReport] = React.useState<JobComment | null>(null);
  const [busy, setBusy] = React.useState(false);
  const box = React.useRef<HTMLTextAreaElement>(null);
  const more = next === undefined ? data?.next : next;
  const items = [...(data?.items ?? []), ...older];
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
  const send = async (body: SendJobComment) => {
    setBusy(true);
    try {
      setData(await call<JobComments>('POST', path, { ...body, clientActionId: newActionId() }));
      setOlder([]);
      setNext(undefined);
      setText('');
      setInterested(false);
      setReplyTo(null);
      jobsChanged();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const line = (c: JobComment, first?: JobComment) => (
    <li key={c.commentId} className="flex min-w-0 gap-2.5" data-testid="job-comment">
      <button
        type="button"
        onClick={() => openProfile(c.person.userId)}
        aria-label={c.person.displayName}
        className="shrink-0 self-start rounded-full"
      >
        <Avatar
          name={c.person.displayName}
          src={c.person.avatarUrl ? toApiUrl(c.person.avatarUrl) : null}
          size="sm"
          profile={false}
        />
      </button>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-ss-md bg-surface-sunken px-3 py-2">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta">
            <span className="min-w-0 truncate font-semibold text-text">{c.person.displayName}</span>
            {c.poster ? <JobTagSmall>Posted this job</JobTagSmall> : null}
            {c.interested ? <JobTagSmall>Interested</JobTagSmall> : null}
          </p>
          <p className="whitespace-pre-wrap break-words text-label font-normal text-text">
            {c.text}
          </p>
          {c.contact || c.masked ? (
            <p className="mt-1 flex items-center gap-1 text-[12px] text-text-muted">
              <Lock className="size-3 shrink-0" aria-hidden />
              {c.contact
                ? 'Contact details: only the two of you see them'
                : 'Contact details are hidden'}
            </p>
          ) : null}
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 px-1 text-[12px] text-text-muted">
          <span>{sinceText(c.at)}</span>
          {job.mine && !first && job.status === 'open' ? (
            <button
              type="button"
              className="min-h-7 font-semibold hover:text-text"
              onClick={() => {
                setReplyTo(c);
                box.current?.focus();
              }}
              data-testid="job-comment-answer"
            >
              Answer
            </button>
          ) : null}
          {c.canDelete ? (
            <button
              type="button"
              className="min-h-7 hover:text-text"
              onClick={() =>
                void call('DELETE', `/comments/${c.commentId}`)
                  .then(() => {
                    setOlder([]);
                    setNext(undefined);
                    jobsChanged();
                    return reload();
                  })
                  .catch(fail)
              }
            >
              Delete
            </button>
          ) : null}
          {c.canDelete && !job.mine ? null : (
            <button type="button" className="min-h-7 hover:text-text" onClick={() => setReport(c)}>
              Report
            </button>
          )}
        </p>
        {c.replies.length ? (
          <ul className="mt-2 flex flex-col gap-2.5">{c.replies.map((r) => line(r, c))}</ul>
        ) : null}
      </div>
    </li>
  );
  return (
    <section
      aria-label="Comments"
      data-testid="job-comments"
      className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-4 shadow-sm sm:p-6"
    >
      <h3 className="text-label font-semibold text-text">
        Comments{' '}
        {data?.total ? <span className="font-normal text-text-subtle">{data.total}</span> : null}
      </h3>
      {job.status === 'open' && (!job.mine || replyTo) ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim())
              void send({ text: text.trim(), interested, replyTo: replyTo?.commentId ?? null });
          }}
          className="flex flex-col gap-2"
        >
          {replyTo ? (
            <p className="flex items-center gap-2 text-meta text-text-muted">
              Your answer to {replyTo.person.displayName}
              <button
                type="button"
                className="font-semibold hover:text-text"
                onClick={() => setReplyTo(null)}
              >
                Cancel
              </button>
            </p>
          ) : null}
          <Textarea
            ref={box}
            rows={2}
            value={text}
            maxLength={JOB_COMMENT_MAX}
            aria-label={replyTo ? 'Your answer' : 'Your comment'}
            placeholder={replyTo ? 'Your answer' : 'Ask something, or say that you are interested'}
            onChange={(e) => setText(e.target.value)}
            className="rounded-2xl text-label font-normal"
            data-testid="job-comment-text"
          />
          <div className="flex flex-wrap items-center gap-2">
            {replyTo ? null : (
              <Button
                type="button"
                variant="secondary"
                aria-pressed={interested}
                className={cn('rounded-full', interested && 'border-accent bg-accent-soft')}
                onClick={() => {
                  setInterested(!interested);
                  if (!interested && !text.trim()) setText(INTERESTED);
                  else if (interested && text.trim() === INTERESTED) setText('');
                }}
                data-testid="job-interested"
              >
                {interested ? <CircleCheckBig /> : null} {INTERESTED}
              </Button>
            )}
            <span className="min-w-0 flex-1 text-[12px] text-text-muted max-sm:order-last max-sm:basis-full">
              A phone number or e-mail address here is seen only by{' '}
              {replyTo ? 'the two of you' : 'who posted the job'}.
            </span>
            <Button
              type="submit"
              loading={busy}
              disabled={!text.trim()}
              className="rounded-full max-sm:ms-auto"
              data-testid="job-comment-send"
            >
              Send
            </Button>
          </div>
        </form>
      ) : null}
      {error && !data ? <p className="text-meta text-text-muted">{error}</p> : null}
      {items.length ? (
        <ul className="flex flex-col gap-4">{items.map((c) => line(c))}</ul>
      ) : data ? (
        <p className="text-meta text-text-muted">No comments yet.</p>
      ) : null}
      {more ? (
        <Button
          variant="secondary"
          className="self-center rounded-full"
          onClick={() =>
            void call<JobComments>('GET', `${path}?before=${more}`)
              .then((p) => {
                setOlder([...older, ...p.items]);
                setNext(p.next);
              })
              .catch(fail)
          }
        >
          Older comments
        </Button>
      ) : null}
      {report ? (
        <ReportDialog
          open
          onOpenChange={(o) => !o && setReport(null)}
          targetType="job_comment"
          targetId={report.commentId}
          name="this comment"
          blockName={report.person.displayName}
          onSent={() => void reload()}
        />
      ) : null}
    </section>
  );
}
const JobTagSmall = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full bg-accent-soft px-2 text-[11px] font-semibold leading-5 text-text">
    {children}
  </span>
);
