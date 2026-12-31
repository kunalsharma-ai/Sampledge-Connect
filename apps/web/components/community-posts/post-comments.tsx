'use client';
import * as React from 'react';
import { ShieldAlert } from 'lucide-react';
import { CP_COMMENT_MAX, type CpComment, type CpComments, type CpPost } from '@sampledge/contracts';
import { Avatar, Button, Skeleton, Textarea, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useCpApi } from '@/lib/community-posts';
import { sinceText } from '@/lib/jobs';
import { newActionId } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { ReportDialog } from '../network/report-dialog';
import { TextWithSigns } from '../security/link-safety';

/** Words only, for everybody who reads the post. */
export function PostComments({
  post,
  onCount,
}: {
  post: CpPost;
  onCount: (comments: number) => void;
}) {
  const call = useCpApi();
  const { toast } = useToast();
  const { openProfile } = useProfileViewer();
  const path = `/${post.postId}/comments`;
  const [data, setData] = React.useState<CpComments | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [report, setReport] = React.useState<CpComment | null>(null);
  const count = React.useRef(onCount);
  count.current = onCount;
  const take = (c: CpComments) => {
    setData(c);
    setError(null);
    count.current(c.total);
  };
  const load = React.useCallback(
    () => call<CpComments>('GET', path).then(take, (e: Error) => setError(e.message)),
    [call, path],
  );
  React.useEffect(() => void load(), [load]);
  const fail = (e: unknown) =>
    toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
  const send = async (nameOk = false) => {
    if (!text.trim()) return;
    if (data?.askName && !nameOk) return setAsking(true);
    setBusy(true);
    try {
      take(
        await call<CpComments>('POST', path, {
          text: text.trim(),
          nameOk,
          clientActionId: newActionId(),
        }),
      );
      setText('');
      setAsking(false);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label="Comments"
      className="flex flex-col gap-3 border-t border-border px-4 py-4 sm:px-5"
      data-testid="cp-comments"
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Textarea
          rows={2}
          value={text}
          maxLength={CP_COMMENT_MAX}
          aria-label="Your comment"
          placeholder="Write a comment"
          onChange={(e) => setText(e.target.value)}
          className="rounded-2xl text-label font-normal"
          data-testid="cp-comment-text"
        />
        {asking ? (
          <div
            role="alertdialog"
            aria-label="Your name shows"
            className="flex flex-col gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-3"
          >
            <p className="flex items-start gap-2 text-label font-normal text-text">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Your name and photo show with your comment, and everybody in SampConnect can read it.
              Leave out anything about your health that you want to keep private.
            </p>
            <span className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className="rounded-full"
                loading={busy}
                onClick={() => void send(true)}
                data-testid="cp-name-ok"
              >
                Yes, post it
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="rounded-full"
                onClick={() => setAsking(false)}
              >
                Not now
              </Button>
            </span>
          </div>
        ) : (
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[12px] text-text-muted">
              Words only. Everybody who sees the post can read them.
            </span>
            <Button
              type="submit"
              size="sm"
              className="rounded-full"
              disabled={!text.trim()}
              loading={busy}
              data-testid="cp-comment-send"
            >
              Post
            </Button>
          </span>
        )}
      </form>
      {!data && !error ? <Skeleton className="h-14 rounded-2xl" /> : null}
      {error ? <p className="text-meta text-text-muted">{error}</p> : null}
      {data && !data.items.length ? (
        <p className="text-meta text-text-muted">No comments yet. Be the first.</p>
      ) : null}
      <ul className="flex flex-col gap-3">
        {data?.items.map((c) => (
          <li key={c.commentId} className="flex min-w-0 gap-2.5" data-testid="cp-comment">
            <button
              type="button"
              onClick={() => openProfile(c.person.userId)}
              aria-label={c.person.displayName}
              className="shrink-0 self-start rounded-full"
            >
              <Avatar
                name={c.person.displayName}
                who={c.person.userId}
                src={c.person.avatarUrl ? toApiUrl(c.person.avatarUrl) : null}
                size="sm"
                profile={false}
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="rounded-2xl rounded-ss-md bg-surface-sunken px-3 py-2">
                <p className="truncate text-meta font-semibold text-text">{c.person.displayName}</p>
                <p className="whitespace-pre-wrap break-words text-label font-normal text-text">
                  <TextWithSigns text={c.text} />
                </p>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 px-1 text-[12px] text-text-muted">
                <span>{sinceText(c.at)}</span>
                {c.mine ? (
                  <button
                    type="button"
                    className="min-h-7 hover:text-text"
                    onClick={() =>
                      void call('DELETE', `/comments/${c.commentId}`).then(load).catch(fail)
                    }
                  >
                    Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    className="min-h-7 hover:text-text"
                    onClick={() => setReport(c)}
                  >
                    Report
                  </button>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
      {data?.next ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-center rounded-full"
          onClick={() =>
            void call<CpComments>('GET', `${path}?before=${data.next}`)
              .then((c) => setData({ ...c, items: [...data.items, ...c.items] }))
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
          targetType="cpost_comment"
          targetId={report.commentId}
          name="this comment"
          blockName={report.person.displayName}
          onSent={() => void load()}
        />
      ) : null}
    </section>
  );
}
