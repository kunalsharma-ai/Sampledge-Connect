'use client';
import * as React from 'react';
import { Bookmark, MessageCircle, Send, ThumbsUp } from 'lucide-react';
import { CP_REACTIONS, CP_REACTION_IDS, type CpPost, type CpReaction } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { reactionsOf, useCpApi, withReaction } from '@/lib/community-posts';
import { PeoplePicker } from '../network/status-extras';

/** What somebody can do with a post; the screen changes at once and goes back if the server says no. */
export function usePostActions(post: CpPost, onChange: (p: CpPost) => void) {
  const call = useCpApi();
  const { toast } = useToast();
  const run = async (next: CpPost, send: () => Promise<CpPost>, done?: string) => {
    onChange(next);
    try {
      onChange(await send());
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      onChange(post);
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    }
  };
  const path = `/${post.postId}`;
  return {
    react: (r: CpReaction | null) =>
      run(withReaction(post, r), () => call<CpPost>('PUT', `${path}/reaction`, { reaction: r })),
    save: () => {
      const saved = !post.mine.saved;
      return run(
        { ...post, mine: { ...post.mine, saved } },
        () => call<CpPost>('PATCH', `${path}/mine`, { saved }),
        saved ? 'Saved. Find it under Saved.' : undefined,
      );
    },
    pin: () => {
      const pinned = !post.mine.pinned;
      return run(
        { ...post, mine: { ...post.mine, pinned } },
        () => call<CpPost>('PATCH', `${path}/mine`, { pinned }),
        pinned ? 'Pinned to the top of your list' : 'Unpinned',
      );
    },
  };
}

/** Like with one press; the other reactions open above it (hover, long press or the arrow keys). */
export function ReactButton({
  post,
  onReact,
  dark,
}: {
  post: CpPost;
  onReact: (r: CpReaction | null) => void;
  /** On top of a video. */
  dark?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLSpanElement>(null);
  const press = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const long = React.useRef(false);
  const leave = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const mine = post.mine.reaction;
  React.useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', off);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', off);
    };
  }, [open]);
  const pick = (r: CpReaction) => {
    setOpen(false);
    onReact(mine === r ? null : r);
  };
  return (
    <span
      ref={box}
      className={cn('relative flex', dark ? '' : 'flex-auto')}
      onPointerEnter={(e) => {
        clearTimeout(leave.current);
        if (e.pointerType === 'mouse') leave.current = setTimeout(() => setOpen(true), 350);
      }}
      onPointerLeave={(e) => {
        clearTimeout(leave.current);
        if (e.pointerType === 'mouse') leave.current = setTimeout(() => setOpen(false), 250);
      }}
    >
      {open ? (
        <span
          role="menu"
          aria-label="Reactions"
          className={cn(
            'absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-full border border-border bg-surface p-1 shadow-lg',
            dark ? 'end-0' : 'start-0',
          )}
        >
          {CP_REACTION_IDS.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={mine === r}
              aria-label={CP_REACTIONS[r].label}
              title={CP_REACTIONS[r].label}
              onClick={() => pick(r)}
              data-testid={`cp-react-${r}`}
              className={cn(
                'grid size-10 place-items-center rounded-full text-[22px] transition-transform hover:-translate-y-1 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent motion-reduce:hover:translate-y-0',
                mine === r && 'bg-accent-soft',
              )}
            >
              {CP_REACTIONS[r].emoji}
            </button>
          ))}
        </span>
      ) : null}
      <ActionButton
        dark={dark}
        active={!!mine}
        label={mine ? CP_REACTIONS[mine].label : 'Like'}
        aria-pressed={!!mine}
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={(e) => {
          long.current = false;
          if (e.pointerType !== 'mouse')
            press.current = setTimeout(() => {
              long.current = true;
              setOpen(true);
            }, 400);
        }}
        onPointerUp={() => clearTimeout(press.current)}
        onPointerCancel={() => clearTimeout(press.current)}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        onClick={() => {
          if (long.current) return;
          clearTimeout(leave.current);
          setOpen(false);
          onReact(mine ? null : 'like');
        }}
        data-testid="cp-like"
        icon={
          mine ? (
            <span className="text-[18px] leading-none">{CP_REACTIONS[mine].emoji}</span>
          ) : (
            <ThumbsUp className="size-[18px]" />
          )
        }
      />
    </span>
  );
}

export const ActionButton = ({
  icon,
  label,
  active,
  dark,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  dark?: boolean;
}) => (
  <button
    type="button"
    aria-label={dark ? label : undefined}
    className={cn(
      'flex min-w-0 select-none items-center justify-center transition-colors [touch-action:manipulation] [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
      dark
        ? 'size-12 rounded-full bg-black/55 text-white hover:bg-black/75'
        : 'h-10 w-full gap-1.5 rounded-xl px-1 text-meta font-medium hover:bg-surface-raised',
      !dark && (active ? 'text-text' : 'text-text-muted hover:text-text'),
      active && !dark && 'font-semibold',
      className,
    )}
    {...props}
  >
    {icon}
    {dark ? null : <span className="truncate">{label}</span>}
  </button>
);

export function PostActionRow({
  post,
  reactions,
  commentsOpen,
  onComments,
  onShare,
  onReact,
  onSave,
}: {
  post: CpPost;
  reactions: boolean;
  commentsOpen: boolean;
  onComments: () => void;
  onShare: () => void;
  onReact: (r: CpReaction | null) => void;
  onSave: () => void;
}) {
  return (
    <div className="flex items-center gap-1 border-t border-border px-2 py-1.5 sm:px-3">
      {reactions ? <ReactButton post={post} onReact={onReact} /> : null}
      {post.commentsOn ? (
        <ActionButton
          className="w-auto flex-auto"
          icon={<MessageCircle className="size-[18px]" />}
          label="Comment"
          aria-expanded={commentsOpen}
          onClick={onComments}
          data-testid="cp-comment-open"
        />
      ) : null}
      {post.canShare ? (
        <ActionButton
          className="w-auto flex-auto"
          icon={<Send className="size-[18px]" />}
          label="Share"
          onClick={onShare}
          data-testid="cp-share"
        />
      ) : null}
      <ActionButton
        className="w-auto flex-auto"
        active={post.mine.saved}
        aria-pressed={post.mine.saved}
        icon={<Bookmark className={cn('size-[18px]', post.mine.saved && 'fill-current')} />}
        label={post.mine.saved ? 'Saved' : 'Save'}
        onClick={onSave}
        data-testid="cp-save"
      />
    </div>
  );
}

/** "👍❤️ 12 · 3 comments". */
export function PostNumbers({ post, onComments }: { post: CpPost; onComments: () => void }) {
  const { list, total } = reactionsOf(post);
  if (!total && !post.comments) return null;
  return (
    <p className="flex items-center gap-2 px-4 pb-2.5 text-meta text-text-muted sm:px-5">
      {total ? (
        <span
          className="flex items-center gap-1"
          title={list.map((x) => `${CP_REACTIONS[x.id].label}: ${x.n}`).join(', ')}
        >
          <span aria-hidden className="text-[15px] leading-none">
            {list
              .slice(0, 3)
              .map((x) => CP_REACTIONS[x.id].emoji)
              .join('')}
          </span>
          <span className="sr-only">Reactions:</span> {total.toLocaleString()}
        </span>
      ) : null}
      {post.comments && post.commentsOn ? (
        <button
          type="button"
          className="ms-auto hover:text-text hover:underline"
          onClick={onComments}
        >
          {post.comments.toLocaleString()} {post.comments === 1 ? 'comment' : 'comments'}
        </button>
      ) : null}
    </p>
  );
}

/** Only to one's own connections, inside SampConnect. */
export function ShareDialog({
  post,
  open,
  onOpenChange,
}: {
  post: CpPost;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const call = useCpApi();
  const { toast } = useToast();
  const [to, setTo] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const { sent } = await call<{ sent: number }>('POST', `/${post.postId}/share`, { to });
      toast({
        title: sent === 1 ? 'Shared with 1 connection' : `Shared with ${sent} connections`,
        tone: 'success',
      });
      setTo([]);
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Not shared', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Share with your connections"
        description="They get a notification that opens this post. It stays inside SampConnect."
      >
        <div className="flex flex-col gap-4">
          <PeoplePicker value={to} onChange={(v) => setTo(v.slice(0, 20))} label="Share with" />
          <Button
            className="rounded-full"
            disabled={!to.length}
            loading={busy}
            onClick={() => void send()}
            data-testid="cp-share-send"
          >
            <Send /> Share
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
