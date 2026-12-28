'use client';
import * as React from 'react';
import {
  FileText,
  MoreHorizontal,
  Paperclip,
  SendHorizontal,
  Smile,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  HUB_COMMENT_FILES_MAX,
  HUB_COMMENT_MAX,
  hubReaction,
  type HubComment,
  type HubPost,
  type HubReaction,
} from '@sampledge/contracts';
import { Button, PersonLink, cn, useToast } from '@sampledge/ui';
import { useHubActions, useHubComments, useHubFiles, type HubFocus } from '@/lib/community-hub';
import { shortAgo } from '@/lib/posts';
import { MenuItem, PopMenu } from '../posts/bits';
import { LimitDialog, TakeAwayDialog } from './hub-moderate';
import { EmojiPicker } from '../workspace/emoji-picker';
import { HubMedia, HubReportDialog, ReactionBar } from './hub-post-card';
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
  const [emoji, setEmoji] = React.useState(false);
  const closeEmoji = React.useCallback(() => setEmoji(false), []);
  const files = useHubFiles();
  const pick = React.useRef<HTMLInputElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const ready = (!!text.trim() || files.items.length > 0) && !files.busy && !files.failed && !busy;
  const addFiles = (list: FileList | null) => {
    const room = HUB_COMMENT_FILES_MAX - files.items.length;
    const all = [...(list ?? [])];
    if (all.length > room)
      toast({ title: `A comment can have up to ${HUB_COMMENT_FILES_MAX} files`, tone: 'info' });
    all.slice(0, room).forEach((f) => void files.add(f));
  };
  const addEmoji = (e: string) => {
    const el = box.current?.querySelector('textarea');
    const at = el?.selectionStart ?? text.length;
    const next = text.slice(0, at) + e + text.slice(el?.selectionEnd ?? at);
    if (next.length > HUB_COMMENT_MAX) return;
    setText(next);
    // The next emoji goes after this one, once the box shows it.
    requestAnimationFrame(() => el?.setSelectionRange(at + e.length, at + e.length));
  };
  const send = async () => {
    const words = text.trim();
    if (!ready) return;
    setBusy(true);
    const mentionIds = namedIn(words, thread.people);
    const ok = await run(
      act.comment(thread.post.postId, {
        text: words,
        parentId,
        mentionIds,
        media: files.items.map((f) => ({ attachmentId: f.attachmentId!, alt: f.alt })),
      }),
      'Couldn’t send the comment',
    );
    setBusy(false);
    if (!ok) return;
    setText('');
    setEmoji(false);
    files.items.forEach((f) => files.remove(f.key));
    onSent();
  };
  return (
    <div ref={box} className="relative">
      <div className="flex items-end gap-1">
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
        <input
          ref={pick}
          type="file"
          multiple
          hidden
          data-testid="hub-comment-files"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <Button
          size="icon"
          variant="ghost"
          aria-label="Add an emoji"
          aria-expanded={emoji}
          data-emoji-toggle
          onClick={() => setEmoji((o) => !o)}
        >
          <Smile />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Add a picture or file"
          disabled={files.items.length >= HUB_COMMENT_FILES_MAX}
          onClick={() => pick.current?.click()}
        >
          <Paperclip />
        </Button>
        <Button
          size="icon"
          aria-label="Send"
          disabled={!ready}
          loading={busy}
          onClick={() => void send()}
        >
          {busy ? null : <SendHorizontal />}
        </Button>
      </div>
      {emoji ? (
        <EmojiPicker
          onPick={addEmoji}
          onClose={closeEmoji}
          className="absolute right-0 top-full z-40 mt-1"
        />
      ) : null}
      {files.items.length ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Files">
          {files.items.map((f) => (
            <li
              key={f.key}
              className="flex max-w-full items-center gap-2 rounded-xl border border-border bg-surface-raised p-1.5"
            >
              {f.preview && f.type.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
              ) : (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <FileText className="size-5" aria-hidden />
                </span>
              )}
              <span className="min-w-0">
                <span className="block max-w-40 truncate text-meta text-text">{f.name}</span>
                <span
                  className={cn('block text-meta', f.error ? 'text-danger' : 'text-text-subtle')}
                >
                  {f.error ??
                    (f.attachmentId ? 'Ready' : `Uploading ${Math.round(f.progress * 100)}%`)}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => files.remove(f.key)}
                className="rounded p-1 text-text-subtle hover:text-text"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
  // undefined: as the server has it; null: my reaction was just taken away.
  const [draft, setDraft] = React.useState<HubReaction | null>();
  React.useEffect(() => setDraft(undefined), [c]);
  const mine = draft === undefined ? c.me.reaction : draft;
  const byReaction = { ...c.byReaction };
  if (mine !== c.me.reaction) {
    if (c.me.reaction) byReaction[c.me.reaction] = (byReaction[c.me.reaction] ?? 1) - 1;
    if (mine) byReaction[mine] = (byReaction[mine] ?? 0) + 1;
  }
  const reacted = (Object.entries(byReaction) as [HubReaction, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const [choosing, setChoosing] = React.useState(false);
  const react = async (r: HubReaction | null) => {
    setChoosing(false);
    setDraft(r);
    if (!(await run(act.reactComment(c.commentId, r), 'Couldn’t react'))) setDraft(undefined);
  };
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
                  disabled={!edit.trim() && !c.media.length}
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
              {c.text ? (
                <HubText
                  text={c.text}
                  mentions={c.mentions}
                  go={go}
                  className="text-label font-normal text-text"
                />
              ) : null}
              {c.media.length ? (
                <div className="mt-2 max-w-xs space-y-2">
                  <HubMedia files={c.media} />
                </div>
              ) : null}
            </>
          )}
        </div>
        {c.gone && !c.replies ? null : (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 pl-3 text-meta">
            {c.gone || !post.can.react ? null : (
              <CommentReact
                mine={mine}
                open={choosing}
                onOpen={setChoosing}
                onReact={(r) => void react(r)}
              />
            )}
            {reacted.length ? (
              <span
                className="flex items-center gap-1 text-text-subtle"
                title={reacted.map(([r, n]) => `${hubReaction(r)!.label}: ${n}`).join(', ')}
              >
                <span aria-hidden>
                  {reacted
                    .slice(0, 3)
                    .map(([r]) => hubReaction(r)!.emoji)
                    .join('')}
                </span>
                <span
                  aria-label={count(
                    reacted.reduce((n, [, x]) => n + x, 0),
                    'reaction',
                  )}
                >
                  {reacted.reduce((n, [, x]) => n + x, 0)}
                </span>
              </span>
            ) : null}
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

/** Like with one press; the other reactions open beside it. */
function CommentReact({
  mine,
  open,
  onOpen,
  onReact,
}: {
  mine: HubReaction | null;
  open: boolean;
  onOpen: (o: boolean) => void;
  onReact: (r: HubReaction | null) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, onOpen]);
  const now = hubReaction(mine);
  return (
    <div
      ref={ref}
      className="relative flex items-center"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        onOpen(false);
      }}
    >
      <button
        type="button"
        aria-pressed={!!mine}
        onClick={() => onReact(mine ? null : 'like')}
        className={cn(
          'flex min-h-6 items-center gap-1 font-medium hover:underline',
          mine ? 'text-accent' : 'text-text-muted hover:text-text',
        )}
      >
        {now ? (
          <span key={now.id} className="sc-hub-pop" aria-hidden>
            {now.emoji}
          </span>
        ) : (
          <ThumbsUp className="size-3.5" aria-hidden />
        )}
        {now?.label ?? 'Like'}
      </button>
      <button
        type="button"
        aria-label="More reactions"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        className="ml-1 flex size-6 items-center justify-center rounded-full text-text-subtle hover:bg-surface-raised hover:text-text"
      >
        <Smile className="size-3.5" aria-hidden />
      </button>
      {open ? <ReactionBar mine={mine} onPick={onReact} /> : null}
    </div>
  );
}
