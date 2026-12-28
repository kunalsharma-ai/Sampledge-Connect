'use client';
import * as React from 'react';
import { Heart, MoreHorizontal, SendHorizontal } from 'lucide-react';
import { HUB_COMMENT_MAX, type HubComment, type HubPost } from '@sampledge/contracts';
import { Button, PersonLink, cn } from '@sampledge/ui';
import { useHubActions, useHubComments, type HubFocus } from '@/lib/community-hub';
import { shortAgo } from '@/lib/posts';
import { MenuItem, PopMenu } from '../posts/bits';
import { LimitDialog, TakeAwayDialog } from './hub-moderate';
import { HubReportDialog } from './hub-post-card';
import { HubText, MentionBox, PersonFace, count, namedIn, useNameable, useRun } from './hub-ui';

interface Thread {
  post: HubPost;
  go: (f: HubFocus) => void;
  focusId: string | null;
  people: ReturnType<typeof useNameable>;
}

/** A post's comments, oldest first, with one level of replies. */
export function HubComments({
  post,
  go,
  focusId,
}: {
  post: HubPost;
  go: (f: HubFocus) => void;
  focusId: string | null;
}) {
  const people = useNameable(post.channel.channelId, post.channel.visibility === 'open');
  const list = useHubComments(post.postId, null);
  const thread: Thread = { post, go, focusId, people };
  return (
    <section aria-label="Comments" className="space-y-3 border-t border-border px-4 py-4">
      {post.can.comment ? (
        <Write thread={thread} parentId={null} onSent={() => void list.refresh()} />
      ) : (
        <p className="text-label font-normal text-text-subtle">
          {post.commentsOn
            ? 'You can’t comment in this channel.'
            : 'Comments are off for this post.'}
        </p>
      )}
      {list.items?.map((c) => (
        <Comment key={c.commentId} c={c} thread={thread} />
      ))}
      {list.items?.length === 0 && post.can.comment ? (
        <p className="py-2 text-center text-label font-normal text-text-subtle">
          Be the first to comment.
        </p>
      ) : null}
      {!list.items && list.error ? (
        <p className="text-label font-normal text-danger">{list.error.message}</p>
      ) : null}
      {list.next ? (
        <Button
          variant="ghost"
          size="sm"
          loading={list.loadingMore}
          onClick={() => void list.loadMore()}
        >
          Show more comments
        </Button>
      ) : null}
    </section>
  );
}

function Write({
  thread,
  parentId,
  start = '',
  onSent,
  autoFocus,
}: {
  thread: Thread;
  parentId: string | null;
  start?: string;
  onSent: () => void;
  autoFocus?: boolean;
}) {
  const act = useHubActions();
  const run = useRun();
  const [text, setText] = React.useState(start);
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    const words = text.trim();
    if (!words || busy) return;
    setBusy(true);
    const mentionIds = namedIn(words, thread.people);
    const ok = await run(
      act.comment(thread.post.postId, { text: words, parentId, mentionIds }),
      'Couldn’t send the comment',
    );
    setBusy(false);
    if (!ok) return;
    setText('');
    onSent();
  };
  return (
    <div className="flex items-end gap-2">
      <MentionBox
        value={text}
        onChange={setText}
        people={thread.people}
        onSubmit={() => void send()}
        maxLength={HUB_COMMENT_MAX}
        autoFocus={autoFocus}
        aria-label={parentId ? 'Write a reply' : 'Write a comment'}
        placeholder={parentId ? 'Write a reply…' : 'Write a comment… use @ to name someone'}
        className="text-label font-normal"
      />
      <Button
        size="icon"
        aria-label="Send"
        disabled={!text.trim()}
        loading={busy}
        onClick={() => void send()}
      >
        {busy ? null : <SendHorizontal />}
      </Button>
    </div>
  );
}

function Comment({ c, thread, inner }: { c: HubComment; thread: Thread; inner?: boolean }) {
  const { post, go, focusId, people } = thread;
  const act = useHubActions();
  const run = useRun();
  const [open, setOpen] = React.useState(!!focusId && c.replies > 0);
  const [reply, setReply] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<string | null>(null);
  const [ask, setAsk] = React.useState<'report' | 'hide' | 'remove' | 'limit' | null>(null);
  const [draft, setDraft] = React.useState<boolean | null>(null);
  React.useEffect(() => setDraft(null), [c]);
  const liked = draft ?? c.me.liked;
  const likes = c.likes + Number(liked) - Number(c.me.liked);
  const replies = useHubComments(post.postId, c.commentId, open && !inner);
  const ref = React.useRef<HTMLDivElement>(null);
  const focused = focusId === c.commentId;
  React.useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focused]);
  const link = 'font-medium text-text-muted hover:text-text hover:underline';
  return (
    <div ref={ref} className="flex gap-2.5" data-testid="hub-comment">
      <PersonFace person={c.author} size={inner ? 'xs' : 'sm'} />
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            'rounded-2xl rounded-tl-sm bg-surface-raised px-3 py-2',
            focused && 'ring-2 ring-accent',
          )}
        >
          <div className="flex items-center gap-2">
            <PersonLink
              userId={c.author.userId || null}
              name={c.author.name}
              className="truncate text-label font-semibold text-text"
            />
            <span className="shrink-0 text-meta text-text-subtle">
              {shortAgo(c.createdAt)}
              {c.editedAt ? ' · edited' : ''}
            </span>
            {c.gone ? null : (
              <span className="ml-auto">
                <PopMenu
                  trigger={({ open: o, toggle }) => (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-label="More about this comment"
                      aria-expanded={o}
                      className="rounded p-1 text-text-subtle hover:text-text"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  )}
                  className="min-w-36"
                >
                  {(close) => (
                    <>
                      {c.can.edit ? (
                        <MenuItem
                          onClick={() => {
                            close();
                            setEdit(c.text);
                          }}
                        >
                          Edit
                        </MenuItem>
                      ) : null}
                      {c.can.delete && (c.me.mine || !c.can.moderate) ? (
                        <MenuItem
                          danger
                          onClick={() => {
                            close();
                            void run(
                              act.deleteComment(c.commentId),
                              'Couldn’t delete it',
                              'Deleted',
                            );
                          }}
                        >
                          Delete
                        </MenuItem>
                      ) : null}
                      {c.me.mine ? null : (
                        <MenuItem
                          onClick={() => {
                            close();
                            setAsk('report');
                          }}
                        >
                          Report
                        </MenuItem>
                      )}
                      {c.can.moderate && c.hidden ? (
                        <MenuItem
                          onClick={() => {
                            close();
                            void run(
                              act.moderateComment(c.commentId, { action: 'restore' }),
                              'Couldn’t do that',
                              'It is back',
                            );
                          }}
                        >
                          Bring it back
                        </MenuItem>
                      ) : null}
                      {c.can.moderate && !c.me.mine
                        ? (
                            [
                              ...(c.author.userId ? [['limit', `Limit ${c.author.name}`]] : []),
                              ...(c.hidden ? [] : [['hide', 'Hide']]),
                              ['remove', 'Remove'],
                            ] as ['limit' | 'hide' | 'remove', string][]
                          ).map(([id, label]) => (
                            <MenuItem
                              key={id}
                              danger={id === 'remove'}
                              onClick={() => {
                                close();
                                setAsk(id);
                              }}
                            >
                              {label}
                            </MenuItem>
                          ))
                        : null}
                    </>
                  )}
                </PopMenu>
              </span>
            )}
          </div>
          {edit !== null ? (
            <div className="mt-1 space-y-2">
              <MentionBox
                value={edit}
                onChange={setEdit}
                people={people}
                maxLength={HUB_COMMENT_MAX}
                aria-label="Edit your comment"
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={!edit.trim()}
                  onClick={async () => {
                    const words = edit.trim();
                    if (
                      await run(
                        act.updateComment(c.commentId, words, namedIn(words, people)),
                        'Couldn’t change it',
                      )
                    )
                      setEdit(null);
                  }}
                >
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : c.gone ? (
            <p className="text-label font-normal italic text-text-subtle">
              This comment was deleted.
            </p>
          ) : (
            <>
              {c.hidden ? (
                <p className="mb-1 text-meta text-danger">
                  Hidden until a moderator decides. Only its author and they can see it.
                </p>
              ) : null}
              <HubText
                text={c.text}
                mentions={c.mentions}
                go={go}
                className="text-label font-normal text-text"
              />
            </>
          )}
        </div>
        {c.gone && !c.replies ? null : (
          <div className="mt-1 flex items-center gap-4 pl-3 text-meta">
            {c.gone || !post.can.react ? null : (
              <button
                type="button"
                aria-pressed={liked}
                aria-label={liked ? 'Unlike' : 'Like'}
                onClick={async () => {
                  setDraft(!liked);
                  if (!(await run(act.likeComment(c.commentId, !liked), 'Couldn’t like it')))
                    setDraft(null);
                }}
                className={cn('flex items-center gap-1', liked ? 'font-medium text-danger' : link)}
              >
                <Heart className={cn('size-3.5', liked && 'sc-hub-pop fill-current')} aria-hidden />
                {likes || 'Like'}
              </button>
            )}
            {c.gone || !post.can.comment ? null : (
              <button
                type="button"
                className={link}
                onClick={() => {
                  setOpen(true);
                  setReply(inner ? `@${c.author.name} ` : '');
                }}
              >
                Reply
              </button>
            )}
            {!inner && c.replies ? (
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
              >
                {open ? 'Hide replies' : count(c.replies, 'reply', 'replies')}
              </button>
            ) : null}
          </div>
        )}
        {reply !== null ? (
          <div className="mt-2">
            <Write
              thread={thread}
              parentId={c.commentId}
              start={reply}
              autoFocus
              onSent={() => {
                setReply(null);
                void replies.refresh();
              }}
            />
          </div>
        ) : null}
        {open && !inner ? (
          <div className="mt-3 space-y-3">
            {replies.items?.map((r) => (
              <Comment key={r.commentId} c={r} thread={thread} inner />
            ))}
            {replies.next ? (
              <Button variant="ghost" size="sm" onClick={() => void replies.loadMore()}>
                Show more replies
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {ask === 'hide' || ask === 'remove' ? (
        <TakeAwayDialog
          what="comment"
          how={ask}
          onConfirm={(reason) =>
            run(
              act.moderateComment(c.commentId, { action: ask, reason }),
              'Couldn’t do that',
              ask === 'hide' ? 'Hidden' : 'Removed',
            )
          }
          onClose={() => setAsk(null)}
        />
      ) : null}
      {ask === 'limit' ? (
        <LimitDialog person={c.author} channel={post.channel} onClose={() => setAsk(null)} />
      ) : null}
      {ask === 'report' ? (
        <HubReportDialog
          postId={post.postId}
          commentId={c.commentId}
          onClose={() => setAsk(null)}
        />
      ) : null}
    </div>
  );
}
