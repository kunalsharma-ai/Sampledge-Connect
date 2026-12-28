'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bookmark, CheckCircle2, Pin, SmilePlus } from 'lucide-react';
import {
  CONNECT_REACTIONS,
  type ConnectPost,
  type ConnectPostPage,
  type ConnectReaction,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useConnectApi, useConnectPages } from '@/lib/connect';
import { ConnectMark } from './nav';

const REACTION_NAME: Record<ConnectReaction, string> = {
  '👍': 'Like',
  '❤️': 'Love',
  '🎉': 'Celebrate',
  '👏': 'Applaud',
  '😂': 'Funny',
  '😮': 'Wow',
};

const when = (iso: string) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(mins > 300 * 24 * 60 ? { year: 'numeric' } : {}),
  });
};

/** One emoji from the fixed list. */
export function ReactionPicker({
  mine,
  onPick,
  label,
  align = 'start',
}: {
  mine: ConnectReaction | null;
  onPick: (e: ConnectReaction | null) => void;
  label: string;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  React.useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={mine ? `${label}: ${REACTION_NAME[mine]}. Change` : label}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex h-10 items-center gap-2 rounded-full border px-3.5 text-label transition-colors',
          mine
            ? 'border-accent bg-accent-soft text-text'
            : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
        )}
      >
        {mine ? (
          <motion.span
            key={mine}
            initial={reduce ? false : { scale: 0.4, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 14 }}
            className="text-lg leading-none"
          >
            {mine}
          </motion.span>
        ) : (
          <SmilePlus className="size-[18px]" aria-hidden />
        )}
        <span className="hidden min-[400px]:inline">{mine ? REACTION_NAME[mine] : 'React'}</span>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            role="group"
            aria-label={label}
            className={cn(
              'absolute bottom-full z-20 mb-2 flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-lg',
              align === 'end' ? 'end-0' : 'start-0',
            )}
          >
            {CONNECT_REACTIONS.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={REACTION_NAME[e]}
                aria-pressed={mine === e}
                onClick={() => {
                  setOpen(false);
                  onPick(mine === e ? null : e);
                }}
                className={cn(
                  'flex size-10 items-center justify-center rounded-full text-[22px] transition-transform hover:scale-125 motion-reduce:hover:scale-100',
                  mine === e && 'bg-accent-soft',
                )}
              >
                {e}
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function PostCard({
  post,
  source,
  onChange,
}: {
  post: ConnectPost;
  /** Who it is from: the platform, or the community. */
  source: string;
  onChange: (p: ConnectPost) => void;
}) {
  const api = useConnectApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const act = async (method: string, what: string, body?: unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      onChange(await api<ConnectPost>(method, `posts/${post.postId}/${what}`, body));
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const reactions = CONNECT_REACTIONS.filter((e) => post.reactions[e]);
  const total = reactions.reduce((n, e) => n + (post.reactions[e] ?? 0), 0);
  const votes = post.options.reduce((n, o) => n + (o.votes ?? 0), 0);
  return (
    <article
      aria-label={post.title || 'Official update'}
      data-testid="connect-post"
      className="rounded-3xl border border-border bg-surface shadow-sm"
    >
      <header className="flex items-center gap-3 px-4 pt-4 sm:px-5">
        <ConnectMark className="size-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-label font-semibold text-text">
            <span className="truncate">{source}</span>
            <CheckCircle2 className="size-4 shrink-0 text-accent" aria-label="Official" />
          </p>
          <p className="text-meta text-text-subtle">
            <time dateTime={post.publishedAt}>{when(post.publishedAt)}</time>
            {post.edited ? ' · Edited' : ''}
          </p>
        </div>
        {post.pinned ? (
          <span className="flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-text">
            <Pin className="size-3" aria-hidden /> Pinned
          </span>
        ) : null}
      </header>
      <div className="px-4 pt-3 sm:px-5">
        {post.title ? (
          <h2 className="break-words font-display text-h3 text-text">{post.title}</h2>
        ) : null}
        {post.body ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-body text-text-muted">
            {post.body}
          </p>
        ) : null}
      </div>
      {post.media.length ? (
        <div
          className={cn(
            'mt-3 grid gap-0.5 overflow-hidden bg-surface-raised',
            post.media.length > 1 && 'grid-cols-2',
          )}
        >
          {post.media.map((m, i) =>
            m.kind === 'video' ? (
              <video
                key={m.mediaId}
                src={toApiUrl(m.url)}
                controls
                playsInline
                preload="metadata"
                className="max-h-[70vh] w-full bg-black object-contain"
              />
            ) : (
              <img
                key={m.mediaId}
                src={toApiUrl(m.url)}
                alt={post.title ? `Picture ${i + 1}: ${post.title}` : `Picture ${i + 1}`}
                loading="lazy"
                className={cn(
                  'w-full',
                  post.media.length > 1
                    ? 'aspect-square object-cover'
                    : 'max-h-[70vh] object-contain',
                )}
              />
            ),
          )}
        </div>
      ) : null}
      {post.options.length ? (
        <div role="group" aria-label="Vote" className="flex flex-col gap-2 px-4 pt-3 sm:px-5">
          {post.options.map((o) => {
            const share = votes && o.votes !== null ? Math.round((o.votes / votes) * 100) : 0;
            const mine = post.myVote === o.id;
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={mine}
                disabled={busy}
                onClick={() => void act('PUT', 'vote', { option: o.id })}
                className={cn(
                  'relative min-h-11 overflow-hidden rounded-xl border px-3.5 py-2 text-start text-label transition-colors',
                  mine ? 'border-accent text-text' : 'border-border text-text hover:border-accent',
                )}
              >
                {post.myVote !== null ? (
                  <motion.span
                    aria-hidden
                    initial={{ width: 0 }}
                    animate={{ width: `${share}%` }}
                    transition={{ duration: 0.5, ease: 'easeOut' }}
                    className="absolute inset-y-0 start-0 bg-accent-soft"
                  />
                ) : null}
                <span className="relative flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words">
                    {o.text}
                    {mine ? <span className="text-text-muted"> · your vote</span> : null}
                  </span>
                  {post.myVote !== null ? (
                    <span className="shrink-0 font-semibold tabular-nums">{share}%</span>
                  ) : null}
                </span>
              </button>
            );
          })}
          <p className="text-meta text-text-subtle">
            {post.myVote === null
              ? 'Vote to see the result.'
              : `${votes} vote${votes === 1 ? '' : 's'}. You can change yours.`}
          </p>
        </div>
      ) : null}
      <footer className="flex flex-wrap items-center gap-2 px-4 pb-4 pt-3 sm:px-5">
        <ReactionPicker
          mine={post.myReaction}
          label="React to this update"
          onPick={(e) => void act(e ? 'PUT' : 'DELETE', 'reaction', e ? { emoji: e } : undefined)}
        />
        <button
          type="button"
          aria-pressed={post.saved}
          aria-label={post.saved ? 'Saved. Remove' : 'Save for later'}
          onClick={() => void act(post.saved ? 'DELETE' : 'PUT', 'save')}
          className={cn(
            'flex size-10 items-center justify-center rounded-full border transition-colors',
            post.saved
              ? 'border-accent bg-accent-soft text-text'
              : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
          )}
        >
          <Bookmark className={cn('size-[18px]', post.saved && 'fill-current')} />
        </button>
        {total ? (
          <p className="ms-auto flex items-center gap-1.5 text-meta text-text-muted">
            <span aria-hidden className="text-base leading-none">
              {reactions.slice(0, 3).join('')}
            </span>
            <span>
              {total}
              <span className="sr-only"> reactions</span>
            </span>
          </p>
        ) : null}
      </footer>
    </article>
  );
}

const Skeleton = () => (
  <div className="animate-pulse rounded-3xl border border-border bg-surface p-5 motion-reduce:animate-none">
    <div className="flex gap-3">
      <div className="size-10 rounded-xl bg-surface-raised" />
      <div className="flex-1 space-y-2 pt-1">
        <div className="h-3 w-1/3 rounded bg-surface-raised" />
        <div className="h-3 w-1/5 rounded bg-surface-raised" />
      </div>
    </div>
    <div className="mt-4 h-24 rounded-xl bg-surface-raised" />
  </div>
);

/** Official posts, newest first, with the next page as you reach the end. */
export function PostFeed({
  path,
  source,
  empty,
}: {
  path: string;
  source: string;
  empty: { title: string; description: string };
}) {
  const { items, setItems, error, busy, more, reload } = useConnectPages<
    ConnectPost,
    ConnectPostPage
  >(path);
  const reduce = useReducedMotion();
  if (error && !items)
    return (
      <StateView
        state="error"
        title="This could not load"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    );
  if (!items)
    return (
      <div role="status" aria-label="Loading updates" className="flex flex-col gap-4">
        <Skeleton />
        <Skeleton />
      </div>
    );
  if (!items.length) return <StateView state="empty" {...empty} />;
  return (
    <div className="flex flex-col gap-4">
      {items.map((p, i) => (
        <motion.div
          key={p.postId}
          initial={reduce ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: Math.min(i % 10, 5) * 0.04 }}
        >
          <PostCard
            post={p}
            source={source}
            onChange={(n) =>
              setItems((old) => old?.map((x) => (x.postId === n.postId ? n : x)) ?? old)
            }
          />
        </motion.div>
      ))}
      <LoadMore more={more} busy={busy} error={error} />
    </div>
  );
}

/** Loads on its own near the end of the page; the button is there for keyboards. */
export function LoadMore({
  more,
  busy,
  error,
}: {
  more: (() => void) | null;
  busy: boolean;
  error: string | null;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const run = React.useRef(more);
  run.current = busy || error ? null : more;
  const on = !!more;
  React.useEffect(() => {
    if (!on || !ref.current) return;
    const seen = new IntersectionObserver((e) => e[0]?.isIntersecting && run.current?.(), {
      rootMargin: '400px',
    });
    seen.observe(ref.current);
    return () => seen.disconnect();
    // Asked again after each page, so a tall screen keeps filling.
  }, [on, busy]);
  if (!more) return null;
  return (
    <div ref={ref} className="flex justify-center py-2">
      <Button variant="secondary" disabled={busy} onClick={more}>
        {busy ? 'Loading…' : error ? 'Try again' : 'Show more'}
      </Button>
    </div>
  );
}
