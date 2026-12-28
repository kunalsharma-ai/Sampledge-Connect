'use client';
import * as React from 'react';
import {
  BarChart3,
  CalendarDays,
  HeartHandshake,
  ImagePlus,
  Newspaper,
  Paperclip,
} from 'lucide-react';
import { HUB_FEEDS, type HubFeedView, type HubHome } from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useHubFeed, useSeenPosts, type HubFocus } from '@/lib/community-hub';
import type { Compose } from './hub-composer';
import { HubPostCard, type PostHandlers } from './hub-post-card';
import { CARD, HubEmpty, PersonFace, PostSkeleton } from './hub-ui';

export interface HubFrame {
  home: HubHome;
  go: (f: HubFocus) => void;
  compose: (c: Compose) => void;
  /** Counts up after the composer saved something: lists read again. */
  saved: number;
  openChat: (id: string) => void;
  /** Opens a recorded call in Calls. */
  openRecording?: (recordId: string) => void;
}

export function StartPost({ frame, channelId }: { frame: HubFrame; channelId?: string }) {
  const { home, compose } = frame;
  const pick = React.useRef<HTMLInputElement>(null);
  const files = React.useRef<HTMLInputElement>(null);
  if (!home.channels.some((c) => c.can.post && (!channelId || c.channelId === channelId)))
    return null;
  const start = (l: FileList | null) => l?.length && compose({ channelId, files: [...l] });
  return (
    <div className={cn(CARD, 'p-3 sm:p-4')} data-testid="hub-start">
      <div className="flex items-center gap-3">
        <PersonFace person={home.me} />
        <button
          type="button"
          onClick={() => compose({ channelId })}
          className="h-11 min-w-0 flex-1 truncate rounded-full border border-border bg-surface-raised px-4 text-left text-label font-normal text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          Share something with your colleagues
        </button>
      </div>
      <input
        ref={pick}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          start(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={files}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          start(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="mt-2 grid grid-cols-5 gap-1">
        {(
          [
            ['Photo', ImagePlus, () => pick.current?.click(), 'text-success'],
            ['File', Paperclip, () => files.current?.click(), 'text-accent'],
            ['Poll', BarChart3, () => compose({ channelId, kind: 'poll' }), 'text-warning'],
            [
              'Thank',
              HeartHandshake,
              () => compose({ channelId, kind: 'appreciation' }),
              'text-danger',
            ],
            ['Event', CalendarDays, () => compose({ channelId, kind: 'event' }), 'text-accent'],
          ] as const
        ).map(([label, Icon, onClick, tone]) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="flex h-10 items-center justify-center gap-2 rounded-lg text-label text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <Icon className={cn('size-[18px]', tone)} aria-hidden />
            <span className="max-[460px]:sr-only">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function FeedTabs({
  value,
  onChange,
}: {
  value: HubFeedView;
  onChange: (v: HubFeedView) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Sort"
      className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
    >
      {HUB_FEEDS.map((f) => (
        <button
          key={f.id}
          type="button"
          role="tab"
          aria-selected={value === f.id}
          onClick={() => onChange(f.id)}
          className={cn(
            'h-9 shrink-0 rounded-full border px-3.5 text-label transition-colors',
            value === f.id
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border bg-surface text-text-muted hover:text-text',
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

/** Posts one under the other; the next page loads when you get near the end. */
export function HubFeed({
  frame,
  query,
  inChannel,
  empty,
}: {
  frame: HubFrame;
  query: Record<string, string>;
  inChannel?: boolean;
  empty?: { title: string; text: string; action?: React.ReactNode };
}) {
  const list = useHubFeed(new URLSearchParams(query).toString());
  const onSeen = useSeenPosts();
  const { items, next, loadMore, loadingMore, put, refresh } = list;
  const saved = React.useRef(frame.saved);
  React.useEffect(() => {
    if (saved.current === frame.saved) return;
    saved.current = frame.saved;
    void refresh();
  }, [frame.saved, refresh]);
  const handlers: PostHandlers = {
    go: frame.go,
    onSeen,
    onChange: put,
    onEdit: (edit) => frame.compose({ edit }),
    onRepost: (repost) => frame.compose({ repost }),
  };
  const end = React.useRef<HTMLDivElement>(null);
  const more = React.useRef(loadMore);
  more.current = loadMore;
  React.useEffect(() => {
    if (!next || loadingMore || !end.current) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && void more.current(),
      {
        rootMargin: '600px',
      },
    );
    io.observe(end.current);
    return () => io.disconnect();
  }, [next, loadingMore]);
  if (!items)
    return list.error ? (
      <StateView
        state="error"
        title="Couldn’t load the posts"
        description={list.error.message}
        action={<Button onClick={() => void refresh()}>Try again</Button>}
      />
    ) : (
      <div className="space-y-4" role="status" aria-label="Loading posts">
        <PostSkeleton />
        <PostSkeleton />
      </div>
    );
  if (!items.length)
    return (
      <HubEmpty
        icon={Newspaper}
        title={empty?.title ?? 'No posts yet'}
        text={empty?.text ?? 'When someone shares something, it shows here.'}
        action={empty?.action}
      />
    );
  return (
    <div className="space-y-4">
      {items.map((p) => (
        <HubPostCard key={p.postId} post={p} handlers={handlers} inChannel={inChannel} />
      ))}
      <div ref={end} />
      {next ? (
        <Button
          variant="ghost"
          className="w-full"
          loading={loadingMore}
          onClick={() => void loadMore()}
        >
          Show more
        </Button>
      ) : (
        <p className="py-4 text-center text-meta text-text-subtle">You’re all caught up.</p>
      )}
    </div>
  );
}
