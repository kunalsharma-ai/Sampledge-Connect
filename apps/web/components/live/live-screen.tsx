'use client';
import * as React from 'react';
import { isConnect, useConnect } from '@/lib/connect';
import { ArrowLeft, Radio, WifiOff } from 'lucide-react';
import {
  LIVE_CATEGORIES,
  LIVE_FILTERS,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveEvent,
  type LiveFilter,
  type LiveOpen,
  type LivePage,
  type LiveSetup,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { useLiveApi, useLiveData, useLiveWaiting } from '@/lib/live';
import { useNetwork } from '@/lib/network';
import { ScreenHeader, Tabs } from '../network/ui';
import { GoLive } from './go-live';
import { LiveCard, LiveSearch, liveChip, type LiveNav } from './live-cards';
import { CreatorPage, ExploreTab } from './live-explore';
import { MyLive, Summary, type MineTab } from './live-mine';
import { EventDialog, PlanDialog, UpcomingTab } from './live-plans';
import { ReplayPlayer } from './live-replays';
import { RoomPage, RoomsTab } from './live-rooms';
import { HostStage, WatchStage } from './live-stage';
import { LiveMark, LiveState } from './live-ui';

type LiveTab = 'live' | 'explore' | 'go' | 'upcoming' | 'rooms' | 'mine';
type LivePageOf = { what: 'room' | 'creator'; id: string };
type Over =
  { what: 'watch' | 'event' | 'replay'; id: string } | { what: 'plan'; event?: LiveEvent } | null;

/**
 * VibeLive (docs/vibelive.md), on the Connect side only. `openId` comes from a notification or a
 * shared link: a broadcast, a plan, a room or a replay.
 */
export function LiveScreen({
  active,
  openId,
  onOpened,
  onMessage,
  onNotifications,
}: {
  /** This account is the one on screen; the video never covers the other one. */
  active: boolean;
  openId: string | null;
  onOpened: () => void;
  onMessage: (userId: string) => void;
  onNotifications: () => void;
}) {
  const host = useLiveHost();
  const api = useLiveApi();
  const me = useAuth().session!.user.userId;
  const { data: setup } = useLiveData<LiveSetup>('/setup');
  const [tab, setTabOnly] = React.useState<LiveTab>('live');
  const [mine, setMine] = React.useState<MineTab>('sessions');
  /** Pages opened from pages; Back takes the last one away. */
  const [pages, setPages] = React.useState<LivePageOf[]>([]);
  const [over, setOver] = React.useState<Over>(null);
  const [from, setFrom] = React.useState<{ event?: LiveEvent; room?: LiveCommunityRoom }>({});
  const setTab = React.useCallback((t: LiveTab) => {
    setPages([]);
    setFrom({});
    setTabOnly(t);
  }, []);
  const close = React.useCallback(() => setOver(null), []);
  const own = React.useCallback(() => {
    setOver(null);
    setTab('go');
  }, [setTab]);
  const nav: LiveNav = React.useMemo(() => {
    const page = (p: LivePageOf) => {
      setOver(null);
      setPages((have) => (have.at(-1)?.id === p.id ? have : [...have, p].slice(-10)));
    };
    return {
      watch: (id) => setOver({ what: 'watch', id }),
      event: (id) => setOver({ what: 'event', id }),
      replay: (id) => setOver({ what: 'replay', id }),
      room: (id) => page({ what: 'room', id }),
      creator: (id) => page({ what: 'creator', id }),
      plan: (event) => setOver({ what: 'plan', event }),
      go: (f) => {
        own();
        setFrom(f ?? {});
      },
    };
  }, [own]);
  React.useEffect(() => {
    if (!openId) return;
    onOpened();
    void api
      .req<LiveOpen>('GET', `/open/${encodeURIComponent(openId)}`)
      // Offline or refused: the broadcast's own screen says why.
      .catch((): LiveOpen => ({ what: 'live', id: openId }))
      .then((o) =>
        o.what === 'live'
          ? nav.watch(o.id)
          : o.what === 'event'
            ? nav.event(o.id)
            : o.what === 'replay'
              ? nav.replay(o.id)
              : nav.room(o.id),
      );
  }, [openId, onOpened, api, nav]);
  // SAM Connect: official broadcasts only, so just the hosts MADP named see how to start one.
  const connect = useConnect();
  const mayHost = !connect || connect.host;
  const mineOpen = host.phase === 'live' && !!host.liveId;
  const page = pages.at(-1);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <ScreenHeader
        title={connect ? 'Live' : 'VibeLive'}
        subtitle={
          connect ? 'Official live sessions' : 'Go Live. Connect Live. Experience Together.'
        }
        help="vibelive"
        section="live"
        icon={Radio}
      >
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'live', label: 'Live' },
            { id: 'explore', label: 'Explore' },
            ...(mayHost ? [{ id: 'go' as const, label: 'Go Live' }] : []),
            { id: 'upcoming', label: 'Upcoming' },
            ...(connect ? [] : [{ id: 'rooms' as const, label: 'Rooms' }]),
            ...(mayHost ? [{ id: 'mine' as const, label: 'My Live' }] : []),
          ]}
        />
      </ScreenHeader>
      <LiveOffline />
      <div
        key={page ? page.id : tab}
        className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6"
        data-testid="live-body"
      >
        {page ? (
          <>
            <Button
              variant="ghost"
              className="mb-3"
              onClick={() => setPages((p) => p.slice(0, -1))}
              data-testid="live-back"
            >
              <ArrowLeft className="rtl:-scale-x-100" /> Back
            </Button>
            {page.what === 'room' ? (
              <RoomPage
                id={page.id}
                nav={nav}
                setup={setup}
                onGone={() => setPages((p) => p.slice(0, -1))}
              />
            ) : (
              <CreatorPage userId={page.id} nav={nav} onMessage={onMessage} />
            )}
          </>
        ) : tab === 'live' ? (
          <LiveNow onOpen={nav.watch} onGoLive={mayHost ? () => nav.go() : null} />
        ) : tab === 'explore' ? (
          <ExploreTab nav={nav} />
        ) : tab === 'go' ? (
          <GoLive
            key={from.event?.eventId ?? from.room?.roomId ?? ''}
            from={from}
            onLive={() => setTab('live')}
            onPlan={() => nav.plan()}
          />
        ) : tab === 'upcoming' ? (
          <UpcomingTab nav={nav} mayPlan={mayHost && !!setup?.scheduling} />
        ) : tab === 'rooms' ? (
          <RoomsTab nav={nav} setup={setup} />
        ) : (
          <MyLive
            tab={mine}
            onTab={setMine}
            nav={nav}
            me={me}
            setup={setup}
            onNotifications={onNotifications}
          />
        )}
      </div>
      {active && mineOpen && !host.small ? <HostStage liveId={host.liveId!} /> : null}
      {active && over?.what === 'watch' && !mineOpen ? (
        <WatchStage
          key={over.id}
          liveId={over.id}
          onClose={close}
          onMessage={onMessage}
          onOwn={own}
        />
      ) : null}
      {active && over?.what === 'event' ? (
        <EventDialog key={over.id} id={over.id} nav={nav} onClose={close} />
      ) : null}
      {active && over?.what === 'replay' ? (
        <ReplayPlayer key={over.id} id={over.id} onClose={close} />
      ) : null}
      {active && over?.what === 'plan' && setup ? (
        <PlanDialog
          event={over.event}
          setup={setup}
          onClose={close}
          onSaved={(e) => (e ? nav.event(e.eventId) : close())}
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
            {host.summary.replayId ? (
              <p className="mt-4 rounded-xl bg-surface-raised p-3 text-label font-normal text-text">
                Your recording is being saved. Only you can see it until you choose who may watch.
              </p>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setMine(host.summary?.replayId ? 'recordings' : 'sessions');
                  setTab('mine');
                  void liveHost.close();
                }}
              >
                {host.summary.replayId ? 'Share the replay' : 'My broadcasts'}
              </Button>
              <Button onClick={() => void liveHost.close()}>Done</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** What still works without a connection, and what was changed here and waits for one. */
function LiveOffline() {
  const net = useNetwork();
  // With a connection, only what didn't get through the first time.
  const waiting = useLiveWaiting().filter((a) => !net.online || a.lastError);
  if (net.online && !waiting.length) return null;
  return (
    <section
      aria-label="Connection"
      className="border-b border-border bg-surface-raised px-4 py-3 sm:px-6"
      data-testid="live-offline"
    >
      {net.online ? null : (
        <p role="status" className="flex items-start gap-2 text-label font-normal text-text">
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <b>You’re offline.</b> Plans, rooms and your own numbers are as you last saw them. You
            can plan, register and write; it is sent when you are connected again.
          </span>
        </p>
      )}
      {waiting.length ? (
        <ul className={cn('space-y-1', !net.online && 'mt-2')}>
          {waiting.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label font-normal text-text"
              data-testid="live-later"
            >
              <span className="min-w-0 break-words">{a.label}</span>
              {a.state === 'failed' ? (
                <>
                  <span className="text-danger">Not saved. {a.lastError}</span>
                  <Button size="sm" variant="secondary" onClick={() => void net.retry(a.id)}>
                    Try again
                  </Button>
                </>
              ) : (
                <span className="text-meta text-text-muted">Waiting for a connection</span>
              )}
              <Button size="sm" variant="ghost" onClick={() => void net.discard(a.id)}>
                Discard
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function LiveNow({
  onOpen,
  onGoLive,
}: {
  onOpen: (id: string) => void;
  onGoLive: (() => void) | null;
}) {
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
  const offline = !useNetwork().online;
  const filtered = filter !== 'all' || !!category || !!q;
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#4A148C] via-[#C2185B] to-[#FF7A59] p-5 text-white shadow-md sm:p-7">
        <div className="flex flex-wrap items-center gap-4">
          <LiveMark size={56} />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-h2 text-white">
              {data?.total && !offline
                ? `${data.total} ${data.total === 1 ? 'broadcast' : 'broadcasts'} on air`
                : onGoLive
                  ? 'Share what is happening, live'
                  : 'Watch the team live'}
            </h2>
            <p className="text-label font-normal text-white/90">
              {onGoLive
                ? 'Watch people you know, or start your own in a minute.'
                : 'Official sessions appear here the moment they start.'}
            </p>
          </div>
          {onGoLive ? (
            <Button
              onClick={onGoLive}
              className="bg-white text-[#7A1FA2] hover:bg-white/90"
              data-testid="start-live"
            >
              <Radio /> Go live
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3">
        <LiveSearch value={text} onChange={setText} label="Search by title or person" />
        {/* Official sessions only: nothing to sort by friends or colleagues. */}
        {isConnect() ? null : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Show">
              {LIVE_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={liveChip(filter === f.id)}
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
                  className={liveChip(category === c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {offline ? (
        <LiveState
          kind="empty"
          title="You’re offline"
          description="Live video needs a connection. Broadcasts appear here by themselves when you are back."
        />
      ) : data?.items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((l) => (
            <LiveCard
              key={l.liveId}
              live={l}
              onOpen={() => (l.isHost && onGoLive ? onGoLive() : onOpen(l.liveId))}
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
              : onGoLive
                ? 'You get a notification when someone you follow goes live.'
                : 'Look at Upcoming to see what is planned.'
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
              : onGoLive
                ? { label: 'Go live', onClick: onGoLive }
                : undefined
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
