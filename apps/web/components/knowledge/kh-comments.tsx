'use client';
import * as React from 'react';
import {
  Check,
  CornerDownRight,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { KhComment } from '@sampledge/contracts';
import { Avatar, Button, cn, useToast } from '@sampledge/ui';
import { relativeTime, useKh, useKhApi } from '@/lib/knowledge';
import { avatarUrl } from '../workspace/helpers';

/** Comments on a note, beside it on wide screens and over it on narrow ones. */
export function CommentsPanel({
  itemId,
  canComment,
  isOwner,
  quote,
  onQuoteUsed,
  onClose,
  onShowQuote,
}: {
  itemId: string;
  canComment: boolean;
  isOwner: boolean;
  /** Text selected when the person chose to comment on it. */
  quote: string | null;
  onQuoteUsed: () => void;
  onClose: () => void;
  onShowQuote: (q: string) => void;
}) {
  const api = useKhApi();
  const { toast } = useToast();
  const { data, loading, reload } = useKh<KhComment[]>(`/v1/knowledge/items/${itemId}/comments`, {
    itemId,
    scope: 'comments',
  });
  const [text, setText] = React.useState('');
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const box = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    if (quote) box.current?.focus();
  }, [quote]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const all = data ?? [];
  const tops = all.filter((c) => !c.parentId && !!c.resolvedAt === done);
  const resolved = all.filter((c) => !c.parentId && c.resolvedAt).length;

  const line = (c: KhComment, reply = false) => (
    <div className={cn('group flex gap-2', reply && 'ms-4 mt-2')}>
      <Avatar name={c.name} src={avatarUrl(c.avatarUrl) ?? undefined} size="sm" userId={c.userId} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-1.5 text-meta">
          <span className="truncate font-semibold text-text">{c.mine ? 'You' : c.name}</span>
          <span className="shrink-0 text-text-subtle">
            {relativeTime(c.createdAt)}
            {c.editedAt ? ' · edited' : ''}
          </span>
        </p>
        {editing === c.commentId ? (
          <Composer
            initial={c.text}
            submit="Save"
            busy={busy}
            onCancel={() => setEditing(null)}
            onSend={async (t) => {
              if (await act(() => api.editComment(itemId, c.commentId, { text: t })))
                setEditing(null);
            }}
          />
        ) : (
          <p className="whitespace-pre-wrap break-words text-label text-text">{c.text}</p>
        )}
      </div>
      {(c.mine || isOwner) && editing !== c.commentId ? (
        <span className="flex shrink-0 items-start opacity-60 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {c.mine ? (
            <Small label="Edit comment" onClick={() => setEditing(c.commentId)}>
              <Pencil className="size-3.5" />
            </Small>
          ) : null}
          <Small
            label="Delete comment"
            onClick={() => void act(() => api.removeComment(itemId, c.commentId))}
          >
            <Trash2 className="size-3.5" />
          </Small>
        </span>
      ) : null}
    </div>
  );

  return (
    <aside
      aria-label="Comments"
      data-testid="kh-comments"
      className="absolute inset-0 z-20 flex min-h-0 flex-col border-s border-border bg-surface md:static md:z-auto md:w-80 md:shrink-0"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <MessageSquareText className="size-4 text-accent" />
        <h3 className="flex-1 text-label font-bold text-text">Comments</h3>
        {resolved || done ? (
          <button
            type="button"
            aria-pressed={done}
            onClick={() => setDone((d) => !d)}
            className={cn(
              'rounded-full border border-border px-2 py-0.5 text-meta',
              done ? 'bg-accent/15 text-accent' : 'text-text-muted',
            )}
          >
            Resolved ({resolved})
          </button>
        ) : null}
        <Small label="Close comments" onClick={onClose}>
          <X className="size-4" />
        </Small>
      </div>
      <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {tops.map((c) => (
          <li
            key={c.commentId}
            className="rounded-xl border border-border bg-surface-raised/50 p-2.5"
          >
            {c.quote ? (
              <button
                type="button"
                onClick={() => onShowQuote(c.quote!)}
                className="mb-2 line-clamp-2 w-full border-s-2 border-accent ps-2 text-start text-meta italic text-text-muted hover:text-text"
              >
                {c.quote}
              </button>
            ) : null}
            {line(c)}
            {all
              .filter((r) => r.parentId === c.commentId)
              .map((r) => (
                <React.Fragment key={r.commentId}>{line(r, true)}</React.Fragment>
              ))}
            {canComment ? (
              replyTo === c.commentId ? (
                <Composer
                  submit="Reply"
                  busy={busy}
                  onCancel={() => setReplyTo(null)}
                  onSend={async (t) => {
                    if (await act(() => api.comment(itemId, { text: t, parentId: c.commentId })))
                      setReplyTo(null);
                  }}
                />
              ) : (
                <div className="mt-1.5 flex gap-1">
                  {!c.resolvedAt ? (
                    <TextBtn onClick={() => setReplyTo(c.commentId)}>
                      <CornerDownRight className="size-3.5" /> Reply
                    </TextBtn>
                  ) : null}
                  <TextBtn
                    onClick={() =>
                      void act(() =>
                        api.editComment(itemId, c.commentId, { resolved: !c.resolvedAt }),
                      )
                    }
                  >
                    {c.resolvedAt ? (
                      <>
                        <RotateCcw className="size-3.5" /> Open again
                      </>
                    ) : (
                      <>
                        <Check className="size-3.5" /> Resolve
                      </>
                    )}
                  </TextBtn>
                </div>
              )
            ) : null}
          </li>
        ))}
        {!tops.length ? (
          <li className="px-2 py-6 text-center text-meta text-text-muted">
            {loading
              ? 'Loading…'
              : done
                ? 'Nothing resolved yet.'
                : canComment
                  ? 'No comments yet. Select some text and choose Comment, or write below.'
                  : 'No comments yet.'}
          </li>
        ) : null}
      </ul>
      {canComment ? (
        <form
          className="shrink-0 border-t border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => api.comment(itemId, { text: text.trim(), quote })).then((ok) => {
              if (!ok) return;
              setText('');
              onQuoteUsed();
            });
          }}
        >
          {quote ? (
            <p className="mb-1.5 flex items-start gap-1 border-s-2 border-accent ps-2 text-meta italic text-text-muted">
              <span className="line-clamp-2 flex-1">{quote}</span>
              <Small label="Comment on the whole note instead" onClick={onQuoteUsed}>
                <X className="size-3.5" />
              </Small>
            </p>
          ) : null}
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            rows={2}
            maxLength={5000}
            aria-label="Write a comment"
            placeholder="Write a comment"
            className="w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-label text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
          />
          <div className="mt-1.5 flex justify-end">
            <Button type="submit" size="sm" disabled={!text.trim() || busy}>
              Comment
            </Button>
          </div>
        </form>
      ) : null}
    </aside>
  );
}

function Composer({
  initial = '',
  submit,
  busy,
  onSend,
  onCancel,
}: {
  initial?: string;
  submit: string;
  busy: boolean;
  onSend: (t: string) => void;
  onCancel: () => void;
}) {
  const [t, setT] = React.useState(initial);
  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (t.trim()) onSend(t.trim());
      }}
    >
      <textarea
        autoFocus
        value={t}
        rows={2}
        maxLength={5000}
        aria-label={submit}
        onChange={(e) => setT(e.target.value)}
        className="w-full resize-none rounded-lg border border-border bg-surface px-2.5 py-1.5 text-label text-text focus:border-accent focus:outline-none"
      />
      <div className="mt-1 flex justify-end gap-1.5">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!t.trim() || busy}>
          {submit}
        </Button>
      </div>
    </form>
  );
}
function Small({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 shrink-0 place-items-center rounded-md text-text-muted hover:bg-surface-raised hover:text-text"
    >
      {children}
    </button>
  );
}
function TextBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-meta font-semibold text-text-muted hover:bg-surface hover:text-text"
    >
      {children}
    </button>
  );
}
