'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  Radio,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  LIVE_CATEGORIES,
  LIVE_FILTERS,
  LIVE_REACTIONS,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveCategory,
  type LiveFilter,
  type LiveMinePage,
  type LivePage,
  type LiveSummary,
  type LiveView,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Input, cn, useToast } from '@sampledge/ui';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { liveError, useLiveApi, useLiveData, useLivePicture, useSince } from '@/lib/live';
import { ScreenHeader, Tabs } from '../network/ui';
import { GoLive } from './go-live';
import { END_REASON, HostStage, WatchStage } from './live-stage';
import { AudienceTag, CATEGORY_LOOK, LiveBadge, LiveMark, LiveState, ViewerCount } from './live-ui';

export type LiveTab = 'live' | 'go' | 'mine';

const CHIP =
  'shrink-0 rounded-full border px-3 py-1.5 text-label transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const chip = (on: boolean) =>
  cn(
    CHIP,
    on
      ? 'border-accent bg-accent text-accent-fg'
      : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
  );

/**
 * VibeLive (docs/vibelive.md), on the Connect side only. `openId` comes from a notification or a
 * shared link.
 */
export function LiveScreen({
  active,
  openId,
  onOpened,
  onMessage,
}: {
  /** This account is the one on screen; the video never covers the other one. */
  active: boolean;
  openId: string | null;
  onOpened: () => void;
  onMessage: (userId: string) => void;
}) {
  const host = useLiveHost();
  const [tab, setTab] = React.useState<LiveTab>('live');
  const [watching, setWatching] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!openId) return;
    setWatching(openId);
    onOpened();
  }, [openId, onOpened]);
  const close = React.useCallback(() => setWatching(null), []);
  const own = React.useCallback(() => {
    setWatching(null);
    setTab('go');
  }, []);
  const mineOpen = host.phase === 'live' && !!host.liveId;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScreenHeader
        title="VibeLive"
        subtitle="Go Live. Connect Live. Experience Together."
        help="vibelive"
        section="live"
        icon={Radio}
      >
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'live', label: 'Live' },
            { id: 'go', label: 'Go Live' },
            { id: 'mine', label: 'My Live' },
          ]}
        />
      </ScreenHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {tab === 'live' ? (
          <LiveNow onOpen={setWatching} onGoLive={() => setTab('go')} />
        ) : tab === 'go' ? (
          <GoLive onLive={() => setTab('live')} />
        ) : (
          <MyLive onGoLive={() => setTab('go')} />
        )}
      </div>
      {active && mineOpen && !host.small ? <HostStage liveId={host.liveId!} /> : null}
      {active && watching && !mineOpen ? (
        <WatchStage
          key={watching}
          liveId={watching}
          onClose={close}
          onMessage={onMessage}
          onOwn={own}
        />
      ) : null}
      {host.phase === 'ended' && host.summary ? (
        <Dialog open onOpenChange={(o) => !o && void liveHost.close()}>
          <DialogContent
            title="Your broadcast has ended"
            description={host.summary.title}
            className="w-[min(640px,calc(100vw-2rem))]"
          >
            <Summary s={host.summary} />
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  void liveHost.close();
                  setTab('mine');
                }}
              >
                My broadcasts
              </Button>
              <Button onClick={() => void liveHost.close()}>Done</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

// ─── who is live ────────────────────────────────────────────────────────────

function LiveCard({ live, onOpen }: { live: LiveView; onOpen: () => void }) {
  const picture = useLivePicture(live);
  const seconds = useSince(live.startedAt);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group overflow-hidden rounded-2xl border border-border bg-surface text-start shadow-sm transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none"
      data-testid="live-card"
    >
      <span
        className={cn(
          'relative block aspect-video overflow-hidden bg-gradient-to-br',
          CATEGORY_LOOK[live.category],
        )}
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center">
            <Radio className="size-10 text-white/60" aria-hidden />
          </span>
        )}
        <span className="absolute inset-x-0 top-0 flex items-center gap-1.5 p-2.5">
          <LiveBadge />
          <ViewerCount n={live.viewers} />
          <span className="ms-auto rounded-md bg-black/55 px-2 py-1 text-[12px] font-semibold leading-none text-white tabular-nums">
            {liveDuration(seconds)}
          </span>
        </span>
      </span>
      <span className="flex gap-3 p-3">
        <Avatar name={live.host.displayName} src={live.host.avatarUrl} size="md" profile={false} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-label font-semibold text-text">{live.title}</span>
          <span className="block truncate text-meta text-text-muted">
            {live.isHost ? 'You' : live.host.displayName}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 text-text-subtle">
            <span className="text-meta">{liveCategoryLabel(live.category)}</span>
            <AudienceTag audience={live.audience} />
          </span>
        </span>
      </span>
    </button>
  );
}

function LiveNow({ onOpen, onGoLive }: { onOpen: (id: string) => void; onGoLive: () => void }) {
  const [filter, setFilter] = React.useState<LiveFilter>('all');
  const [category, setCategory] = React.useState<LiveCategory | null>(null);
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const path = `?${new URLSearchParams({ filter, q, ...(category ? { category } : {}) })}`;
  const { data, error, reload } = useLiveData<LivePage>(path, 20_000);
  const filtered = filter !== 'all' || !!category || !!q;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#4A148C] via-[#C2185B] to-[#FF7A59] p-5 text-white shadow-md sm:p-7">
        <div className="flex flex-wrap items-center gap-4">
          <LiveMark size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-h2 text-white">
              {data?.total
                ? `${data.total} ${data.total === 1 ? 'broadcast' : 'broadcasts'} on air`
                : 'Share what is happening, live'}
            </h2>
            <p className="text-label font-normal text-white/90">
              Watch people you know, or start your own in a minute.
            </p>
          </div>
          <Button
            onClick={onGoLive}
            className="bg-white text-[#7A1FA2] hover:bg-white/90"
            data-testid="start-live"
          >
            <Radio /> Go live
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <label className="relative block max-w-md">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search by title or person"
            aria-label="Search live broadcasts"
          />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Show">
          {LIVE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={chip(filter === f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Category">
          {LIVE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={category === c.id}
              title={c.hint}
              onClick={() => setCategory(category === c.id ? null : c.id)}
              className={chip(category === c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {data?.items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((l) => (
            <LiveCard
              key={l.liveId}
              live={l}
              onOpen={() => (l.isHost ? onGoLive() : onOpen(l.liveId))}
            />
          ))}
        </div>
      ) : error && !data ? (
        <LiveState
          kind="error"
          title="Couldn’t load broadcasts"
          description={error}
          action={{ label: 'Try again', onClick: () => void reload() }}
        />
      ) : data ? (
        <LiveState
          kind="empty"
          title={filtered && data.total ? 'Nothing matches' : 'Nobody is live right now'}
          description={
            filtered && data.total
              ? 'Try another filter or search.'
              : 'You get a notification when someone you follow goes live.'
          }
          action={
            filtered && data.total
              ? {
                  label: 'Show all',
                  onClick: () => {
                    setFilter('all');
                    setCategory(null);
                    setText('');
                  },
                }
              : { label: 'Go live', onClick: onGoLive }
          }
        />
      ) : (
        <div
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          role="status"
          aria-label="Loading"
        >
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-surface-raised" />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── afterwards ─────────────────────────────────────────────────────────────

export function Summary({ s }: { s: LiveSummary }) {
  const tiles = [
    ['People watched', liveCount(s.uniqueViewers)],
    ['Most at once', liveCount(s.peakViewers)],
    ['Average watch time', liveDuration(s.averageWatchSeconds)],
    ['Total watch time', liveDuration(s.watchSeconds)],
    ['Comments', `${liveCount(s.comments)}`],
    ['People who commented', liveCount(s.commenters)],
    ['Reactions', liveCount(s.reactionTotal)],
    ['New followers', liveCount(s.newFollowers)],
  ];
  return (
    <div className="space-y-4" data-testid="live-summary">
      <p className="text-label font-normal text-text-muted">
        {new Date(s.startedAt).toLocaleString(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}
        , {liveDuration(s.durationSeconds)} long. {s.endReason ? `${END_REASON[s.endReason]}.` : ''}
      </p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse rounded-xl bg-surface-raised p-3">
            <dt className="text-meta text-text-muted">{label}</dt>
            <dd className="text-h3 text-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {s.reactionTotal ? (
        <ul className="flex flex-wrap gap-2" aria-label="Reactions">
          {LIVE_REACTIONS.filter((r) => s.reactions[r.id]).map((r) => (
            <li
              key={r.id}
              className="rounded-full border border-border px-3 py-1 text-label text-text"
              aria-label={`${r.label}: ${s.reactions[r.id]}`}
            >
              {r.emoji} {liveCount(s.reactions[r.id]!)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function MineRow({ s, onOpen }: { s: LiveSummary; onOpen: () => void }) {
  const picture = useLivePicture({ liveId: s.liveId, hasCover: s.hasCover });
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 p-3 text-start hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:gap-4 sm:p-4"
      data-testid="live-mine-row"
    >
      <span
        className={cn(
          'relative grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br',
          CATEGORY_LOOK[s.category],
        )}
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <Radio className="size-6 text-white/70" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">{s.title}</span>
        <span className="block text-meta text-text-muted">
          {new Date(s.startedAt).toLocaleString(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          , {liveAudienceLabel(s.audience)}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-meta text-text-muted [&_svg]:size-3.5 [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1">
          <span title="Length">
            <Clock aria-label="Length" /> {liveDuration(s.durationSeconds)}
          </span>
          <span title="People watched">
            <Eye aria-label="People watched" /> {liveCount(s.uniqueViewers)}
          </span>
          <span title="Comments">
            <MessageCircle aria-label="Comments" /> {liveCount(s.comments)}
          </span>
          <span title="Reactions">
            <Heart aria-label="Reactions" /> {liveCount(s.reactionTotal)}
          </span>
          <span title="New followers">
            <UserPlus aria-label="New followers" /> {liveCount(s.newFollowers)}
          </span>
        </span>
      </span>
    </button>
  );
}

function MyLive({ onGoLive }: { onGoLive: () => void }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, error, reload } = useLiveData<LiveMinePage>('/mine');
  const [more, setMore] = React.useState<LiveMinePage | null>(null);
  const [open, setOpen] = React.useState<LiveSummary | null>(null);
  const [sure, setSure] = React.useState(false);
  const items = [
    ...(data?.items ?? []),
    ...(more?.items ?? []).filter((m) => !data?.items.some((d) => d.liveId === m.liveId)),
  ];
  const next = more ? more.next : data?.next;
  if (open)
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button variant="ghost" onClick={() => setOpen(null)}>
          <ArrowLeft className="rtl:-scale-x-100" /> My broadcasts
        </Button>
        <div className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-h2 text-text">{open.title}</h2>
          <Summary s={open} />
          <Button variant="outline" className="text-danger" onClick={() => setSure(true)}>
            <Trash2 /> Delete
          </Button>
        </div>
        {sure ? (
          <Dialog open onOpenChange={(o) => !o && setSure(false)}>
            <DialogContent
              title="Delete this broadcast?"
              description="Its numbers, comments and viewer list are erased. This can’t be undone."
            >
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setSure(false)}>
                  Keep it
                </Button>
                <Button
                  variant="danger"
                  onClick={() =>
                    void api
                      .req('DELETE', `/${open.liveId}`)
                      .then(() => {
                        setSure(false);
                        setOpen(null);
                        setMore(null);
                        return reload();
                      })
                      .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                  }
                >
                  Delete
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>
    );
  if (error && !data)
    return (
      <LiveState
        kind="error"
        title="Couldn’t load your broadcasts"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    );
  if (!data)
    return <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />;
  if (!items.length)
    return (
      <LiveState
        kind="empty"
        title="You haven’t been live yet"
        description="After each broadcast you find its viewers, comments and reactions here."
        action={{ label: 'Go live', onClick: onGoLive }}
      />
    );
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        {items.map((s) => (
          <li key={s.liveId}>
            <MineRow s={s} onOpen={() => setOpen(s)} />
          </li>
        ))}
      </ul>
      {next ? (
        <Button
          variant="secondary"
          className="mx-auto flex"
          onClick={() =>
            void api
              .req<LiveMinePage>('GET', `/mine?before=${encodeURIComponent(next)}`)
              .then((p) =>
                setMore((m) => ({ items: [...(m?.items ?? []), ...p.items], next: p.next })),
              )
              .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
          }
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}
