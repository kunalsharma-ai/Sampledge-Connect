'use client';
import * as React from 'react';
import { Heart, MessageCircle, Pin, Send } from 'lucide-react';
import {
  JOB_COMMENT_MAX,
  type Job,
  type JobComment,
  type JobComments,
  type SendJobComment,
} from '@sampledge/contracts';
import { Avatar, Skeleton, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { jobsChanged, sinceText, useJobsApi, useJobsData } from '@/lib/jobs';
import { newActionId } from '@/lib/network';
import { ConfirmDialog } from '../games/confirm-dialog';
import { ReportDialog } from '../network/report-dialog';
import { useProfileViewer } from '../profile/profile-viewer';
import { TextWithSigns } from '../security/link-safety';
import { Tag } from './job-card';
import { card, catStyle, field, mainBtn, sideBtn } from './looks';

const act =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[14px] font-semibold text-text-muted transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4';

/** Questions under a job (docs/jobs.md → Comments). What somebody wrote when they applied is never here. */
export function Comments({ job }: { job: Job }) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const path = `/${job.jobId}/comments`;
  const { data, setData, error, reload } = useJobsData<JobComments>(path);
  const [older, setOlder] = React.useState<JobComment[]>([]);
  const [next, setNext] = React.useState<string | null | undefined>(undefined);
  const [text, setText] = React.useState('');
  const [answer, setAnswer] = React.useState('');
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<JobComment | null>(null);
  const [gone, setGone] = React.useState<JobComment | null>(null);
  const [busy, setBusy] = React.useState(false);
  /** Likes that were just pressed, until the list is read again. */
  const [likes, setLikes] = React.useState<Record<string, { on: boolean; n: number }>>({});
  const more = next === undefined ? data?.next : next;
  const items = [...(data?.items ?? []), ...older];
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
  const fresh = (d: JobComments) => {
    setData(d);
    setOlder([]);
    setNext(undefined);
    setLikes({});
  };
  const run = async (what: () => Promise<JobComments>) => {
    setBusy(true);
    try {
      fresh(await what());
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async (body: SendJobComment) => {
    const ok = await run(() =>
      call<JobComments>('POST', path, { ...body, clientActionId: newActionId() }),
    );
    if (!ok) return;
    if (body.replyTo) {
      setAnswer('');
      setReplyTo(null);
    } else setText('');
    jobsChanged();
  };
  const like = async (c: JobComment) => {
    const now = likes[c.commentId] ?? { on: c.liked, n: c.likes };
    setLikes((l) => ({
      ...l,
      [c.commentId]: { on: !now.on, n: Math.max(0, now.n + (now.on ? -1 : 1)) },
    }));
    try {
      const r = await call<{ likes: number }>('POST', `/comments/${c.commentId}/like`, {
        on: !now.on,
      });
      setLikes((l) => ({ ...l, [c.commentId]: { on: !now.on, n: r.likes } }));
    } catch (e) {
      setLikes((l) => ({ ...l, [c.commentId]: now }));
      fail(e);
    }
  };
  const moderate = (c: JobComment, what: { pinned?: boolean; hidden?: boolean }) =>
    void run(() => call<JobComments>('PATCH', `/comments/${c.commentId}`, what));

  const line = (c: JobComment, first?: JobComment): React.ReactNode => {
    const l = likes[c.commentId] ?? { on: c.liked, n: c.likes };
    return (
      <li key={c.commentId} className="flex min-w-0 gap-3" data-testid="job-comment">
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
            userId={c.person.userId}
          />
        </button>
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              'rounded-[20px] rounded-ss-md px-4 py-2.5',
              c.pinned
                ? 'border border-success/30 bg-[color-mix(in_srgb,var(--sc-color-success)_9%,transparent)]'
                : 'bg-surface-sunken',
              c.hidden && 'opacity-60',
            )}
          >
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px]">
              <span className="min-w-0 break-words font-bold text-text">
                {c.person.displayName}
              </span>
              {c.poster ? <Tag>Posted this job</Tag> : null}
              {c.pinned ? <Tag icon={Pin}>Pinned</Tag> : null}
              {c.interested ? <Tag>Interested</Tag> : null}
              {c.hidden ? <Tag>Only you see this</Tag> : null}
            </p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-text">
              <TextWithSigns text={c.text} />
            </p>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1">
            <span className="px-2 text-[13.5px] text-text-muted">{sinceText(c.at)}</span>
            <button
              type="button"
              className={cn(act, l.on && 'text-[#c81e68] hover:text-[#c81e68]')}
              aria-pressed={l.on}
              aria-label={`Like the comment of ${c.person.displayName}`}
              onClick={() => void like(c)}
              data-testid="job-comment-like"
            >
              <Heart className={cn(l.on && 'jb-pop fill-current')} aria-hidden /> {l.n || 'Like'}
            </button>
            {!first && data?.canReply ? (
              <button
                type="button"
                className={act}
                onClick={() => {
                  setReplyTo(replyTo === c.commentId ? null : c.commentId);
                  setAnswer('');
                }}
                data-testid="job-comment-answer"
              >
                Reply
              </button>
            ) : null}
            {job.mine && !first ? (
              <button
                type="button"
                className={act}
                onClick={() => moderate(c, { pinned: !c.pinned })}
              >
                {c.pinned ? 'Unpin' : 'Pin'}
              </button>
            ) : null}
            {job.mine && !c.poster ? (
              <button
                type="button"
                className={act}
                onClick={() => moderate(c, { hidden: !c.hidden })}
              >
                {c.hidden ? 'Show again' : 'Hide'}
              </button>
            ) : null}
            {c.canDelete ? (
              <button type="button" className={act} onClick={() => setGone(c)}>
                Delete
              </button>
            ) : null}
            {c.canDelete && !job.mine ? null : c.poster && job.mine ? null : (
              <button type="button" className={act} onClick={() => setReport(c)}>
                Report
              </button>
            )}
          </div>
          {replyTo === c.commentId ? (
            <form
              className="jb-drop mt-1 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (answer.trim()) void send({ text: answer.trim(), replyTo: c.commentId });
              }}
            >
              <textarea
                autoFocus
                rows={1}
                value={answer}
                maxLength={JOB_COMMENT_MAX}
                aria-label={`Your reply to ${c.person.displayName}`}
                placeholder="Your reply"
                onChange={(e) => setAnswer(e.target.value)}
                className={cn(field, 'flex-1 basis-52 resize-y py-3')}
                data-testid="job-reply-text"
              />
              <button type="submit" className={mainBtn} disabled={busy || !answer.trim()}>
                Reply
              </button>
            </form>
          ) : null}
          {c.replies.length ? (
            <ul className="mt-2 flex flex-col gap-2.5">{c.replies.map((r) => line(r, c))}</ul>
          ) : null}
        </div>
      </li>
    );
  };
  return (
    <section
      aria-label="Questions and comments"
      data-testid="job-comments"
      style={catStyle(job.category)}
      className={cn(card, 'flex flex-col gap-4 p-4 sm:p-6')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="jb-ink font-display text-[19px] font-extrabold">
          Questions and comments{data?.total ? ` (${data.total})` : ''}
        </h3>
        {job.mine && data && job.status === 'open' ? (
          <button
            type="button"
            className={cn(sideBtn, 'min-h-10 text-[14px]')}
            disabled={busy}
            onClick={() =>
              void run(() => call<JobComments>('POST', `${path}/open`, { on: !data.open }))
            }
          >
            {data.open ? 'Close comments' : 'Open comments'}
          </button>
        ) : null}
      </div>
      {data?.open ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void send({ text: text.trim() });
          }}
          className="flex flex-col gap-2"
        >
          <textarea
            rows={2}
            value={text}
            maxLength={JOB_COMMENT_MAX}
            aria-label="Your comment"
            placeholder={job.mine ? 'Tell everybody something' : 'Ask something about this job'}
            onChange={(e) => setText(e.target.value)}
            className={cn(field, 'resize-y py-3')}
            data-testid="job-comment-text"
          />
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-56 text-[13.5px] text-text-muted">
              Everybody who sees this job reads it. Leave out your phone number and e-mail.
            </p>
            {job.mine ? null : (
              <button
                type="button"
                className={sideBtn}
                disabled={busy}
                onClick={() =>
                  void send({ text: text.trim() || 'I am interested', interested: true })
                }
                data-testid="job-interested"
              >
                I’m interested
              </button>
            )}
            <button
              type="submit"
              className={mainBtn}
              disabled={busy || !text.trim()}
              data-testid="job-comment-send"
            >
              <Send aria-hidden /> Post
            </button>
          </div>
        </form>
      ) : data ? (
        <p className="text-[15px] text-text-muted">New comments are closed.</p>
      ) : null}
      {error && !data ? (
        <p role="alert" className="text-[15px] text-text-muted">
          The comments could not load.{' '}
          <button type="button" className="font-semibold underline" onClick={() => void reload()}>
            Try again
          </button>
        </p>
      ) : !data ? (
        <Skeleton className="h-24 rounded-[20px]" />
      ) : items.length ? (
        <ul className="flex flex-col gap-4">{items.map((c) => line(c))}</ul>
      ) : (
        <p className="flex items-center gap-2 text-[15px] text-text-muted">
          <MessageCircle className="size-5" aria-hidden /> Nobody asked anything yet.
        </p>
      )}
      {more ? (
        <button
          type="button"
          className={cn(sideBtn, 'self-center')}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            call<JobComments>('GET', `${path}?before=${more}`)
              .then((p) => {
                setOlder((o) => [...o, ...p.items]);
                setNext(p.next);
              })
              .catch(fail)
              .finally(() => setBusy(false));
          }}
        >
          Older comments
        </button>
      ) : null}
      {report ? (
        <ReportDialog
          open
          onOpenChange={(o) => !o && setReport(null)}
          targetType="job_comment"
          targetId={report.commentId}
          name="this comment"
        />
      ) : null}
      <ConfirmDialog
        open={!!gone}
        title="Delete this comment?"
        description="It is gone for everybody, with the replies under it."
        confirm="Delete"
        tone="danger"
        onClose={() => setGone(null)}
        onConfirm={async () => {
          try {
            await call('DELETE', `/comments/${gone!.commentId}`);
            setOlder([]);
            setNext(undefined);
            await reload();
            jobsChanged();
          } catch (e) {
            fail(e);
          }
          setGone(null);
        }}
      />
    </section>
  );
}
