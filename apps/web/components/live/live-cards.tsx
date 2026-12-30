'use client';
import * as React from 'react';
import {
  Bell,
  CalendarClock,
  Check,
  Clock,
  DoorOpen,
  Play,
  Radio,
  Repeat,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveCreatorCard,
  type LiveDoor,
  type LiveEvent,
  type LivePast,
  type LiveReplay,
  type LiveView,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, Input, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { liveError, useLiveApi, useLivePicture, useSince } from '@/lib/live';
import { AudienceTag, CATEGORY_LOOK, LiveBadge, ViewerCount } from './live-ui';

/** What VibeLive's pages are built from: one card for each kind of thing. */

/** Where VibeLive can go. Rooms and creators are pages; the rest opens over them. */
export interface LiveNav {
  watch(liveId: string): void;
  event(id: string): void;
  replay(id: string): void;
  room(id: string): void;
  creator(userId: string): void;
  /** Plan a new one, or change one. */
  plan(event?: LiveEvent): void;
  /** Go Live, filled in from a plan or for a room. */
  go(from?: { event?: LiveEvent; room?: LiveCommunityRoom }): void;
}

export const liveChip = (on: boolean) =>
  cn(
    'shrink-0 rounded-full border px-3 py-1.5 text-label transition-colors focus-visible:outline-2 focus-visible:outline-accent',
    on
      ? 'border-accent bg-accent text-accent-fg'
      : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
  );

export const liveWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
export const liveDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

const CARD_BUTTON =
  'group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface text-start shadow-sm transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none';

export function CoverBox({
  of,
  category,
  icon: Icon = Radio,
  className,
  children,
}: {
  of: Parameters<typeof useLivePicture>[0];
  category: LiveCategory;
  icon?: typeof Radio;
  className?: string;
  children?: React.ReactNode;
}) {
  const picture = useLivePicture(of);
  return (
    <span
      className={cn(
        'relative block aspect-video shrink-0 overflow-hidden bg-gradient-to-br',
        CATEGORY_LOOK[category],
        className,
      )}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center">
          <Icon className="size-2/5 max-h-10 text-white/60" aria-hidden />
        </span>
      )}
      {children}
    </span>
  );
}

function Chip({ children, end }: { children: React.ReactNode; end?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[12px] font-semibold leading-none text-white tabular-nums [&_svg]:size-3.5',
        end && 'ms-auto',
      )}
    >
      {children}
    </span>
  );
}

const face = (url: string | null | undefined) => (url ? toApiUrl(url) : null);

export function LiveCard({ live, onOpen }: { live: LiveView; onOpen: () => void }) {
  const seconds = useSince(live.startedAt);
  return (
    <button type="button" onClick={onOpen} className={CARD_BUTTON} data-testid="live-card">
      <CoverBox of={live} category={live.category}>
        <span className="absolute inset-x-0 top-0 flex items-center gap-1.5 p-2.5">
          <LiveBadge />
          <ViewerCount n={live.viewers} />
          <Chip end>{liveDuration(seconds)}</Chip>
        </span>
      </CoverBox>
      <span className="flex gap-3 p-3">
        <Avatar
          name={live.host.displayName}
          who={live.host.userId}
          src={face(live.host.avatarUrl)}
          size="md"
          profile={false}
        />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-label font-semibold text-text">{live.title}</span>
          <span className="block truncate text-meta text-text-muted">
            {live.isHost ? 'You' : live.host.displayName}
            {live.stage.length ? ` and ${live.stage.length} on screen` : ''}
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

/** The face of whoever is live, in the ring everybody knows. */
export function LiveFace({ live, onOpen }: { live: LiveView; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-[84px] shrink-0 flex-col items-center gap-2 rounded-2xl py-1 focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`${live.isHost ? 'Your broadcast' : live.host.displayName}: ${live.title}. ${live.viewers} watching`}
      data-testid="live-face"
    >
      <span className="relative rounded-full bg-gradient-to-br from-[#FF8A5C] via-[#E0245E] to-[#7A1FA2] p-[3px] transition-transform group-hover:scale-105 motion-reduce:transition-none">
        <span className="sc-live-ring absolute inset-0 rounded-full border-2 border-[#E0245E]" />
        <span className="block rounded-full bg-bg p-[2px]">
          <Avatar
            name={live.host.displayName}
            who={live.host.userId}
            src={face(live.host.avatarUrl)}
            size="lg"
            profile={false}
          />
        </span>
        <LiveBadge className="absolute -bottom-2 left-1/2 -translate-x-1/2 border-2 border-bg px-1.5 py-0.5 text-[10px]" />
      </span>
      <span className="w-full truncate text-center text-meta text-text">
        {live.isHost ? 'You' : live.host.displayName}
      </span>
    </button>
  );
}

/** The broadcast most people watch, large. */
export function LiveHero({ live, onOpen }: { live: LiveView; onOpen: () => void }) {
  const seconds = useSince(live.startedAt);
  const picture = useLivePicture(live);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group relative flex min-h-[260px] w-full flex-col justify-end overflow-hidden rounded-3xl bg-gradient-to-br text-start text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-[340px]',
        CATEGORY_LOOK[live.category],
      )}
      data-testid="live-hero"
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={picture}
          alt=""
          className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      ) : (
        <Radio
          className="absolute end-[8%] top-1/2 size-32 -translate-y-1/2 text-white/25"
          aria-hidden
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/20" />
      <span className="absolute inset-x-0 top-0 flex items-center gap-1.5 p-4">
        <LiveBadge />
        <ViewerCount n={live.viewers} />
        <Chip end>{liveDuration(seconds)}</Chip>
      </span>
      <span className="relative flex flex-wrap items-end gap-3 p-4 sm:gap-4 sm:p-6">
        <span className="rounded-full bg-gradient-to-br from-[#FF8A5C] to-[#7A1FA2] p-[3px]">
          <Avatar
            name={live.host.displayName}
            who={live.host.userId}
            src={face(live.host.avatarUrl)}
            size="lg"
            profile={false}
          />
        </span>
        <span className="min-w-40 flex-1">
          <span className="line-clamp-2 font-display text-h2 text-white">{live.title}</span>
          <span className="block text-label font-normal text-white/90">
            {live.isHost ? 'You' : live.host.displayName}, {liveCategoryLabel(live.category)}
          </span>
        </span>
        <span className="inline-flex h-11 items-center gap-2 rounded-full bg-[#D81B4A] px-5 text-label font-semibold text-white shadow-lg group-hover:bg-[#B9123C]">
          <Play className="size-4 fill-current" aria-hidden />
          {live.isHost ? 'Back to my broadcast' : 'Join live'}
        </span>
      </span>
    </button>
  );
}

/** A broadcast for other people whose host lets you ask to come in. */
export function DoorCard({ door, onOpen }: { door: LiveDoor; onOpen: () => void }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [d, setD] = React.useState(door);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setD(door), [door]);
  const ask = (on: boolean) => {
    setBusy(true);
    void api
      .req<LiveDoor>(on ? 'PUT' : 'DELETE', `/${d.liveId}/door`)
      .then(setD)
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
      .finally(() => setBusy(false));
  };
  return (
    <article
      className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 shadow-sm"
      data-testid="live-door-card"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="relative shrink-0 rounded-full bg-gradient-to-br from-[#FF8A5C] via-[#E0245E] to-[#7A1FA2] p-[2.5px]">
          <Avatar
            name={d.host.displayName}
            who={d.host.userId}
            src={face(d.host.avatarUrl)}
            size="md"
            profile={false}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-semibold text-text">{d.title}</span>
          <span className="block truncate text-meta text-text-muted">
            {d.host.displayName}, {liveCategoryLabel(d.category)}
          </span>
        </span>
      </button>
      {d.state === 'declined' ? (
        <span className="text-meta text-text-muted">Not this time</span>
      ) : (
        <Button
          size="sm"
          variant={d.state === 'asked' ? 'secondary' : 'primary'}
          loading={busy}
          onClick={() => ask(d.state !== 'asked')}
          data-testid="live-door-ask"
        >
          {d.state === 'asked' ? (
            <>
              <Check /> Asked
            </>
          ) : (
            <>
              <DoorOpen /> Ask to watch
            </>
          )}
        </Button>
      )}
    </article>
  );
}

const EVENT_STATE = {
  scheduled: null,
  live: null,
  done: 'Finished',
  cancelled: 'Cancelled',
  missed: 'Did not happen',
} as const;

export function EventCard({ event: e, onOpen }: { event: LiveEvent; onOpen: () => void }) {
  const state = EVENT_STATE[e.state];
  return (
    <button type="button" onClick={onOpen} className={CARD_BUTTON} data-testid="live-event-card">
      <CoverBox
        of={{ path: `/events/${e.eventId}`, hasCover: e.hasCover }}
        category={e.category}
        icon={CalendarClock}
      >
        <span className="absolute inset-x-0 top-0 flex items-center gap-1.5 p-2.5">
          {e.state === 'live' ? <LiveBadge /> : <Chip>{liveWhen(e.startsAt)}</Chip>}
          {e.me.going && e.state === 'scheduled' ? (
            <Chip end>
              <Check aria-hidden /> Registered
            </Chip>
          ) : null}
        </span>
      </CoverBox>
      <span className="flex gap-3 p-3">
        <Avatar
          name={e.host.displayName}
          who={e.host.userId}
          src={face(e.host.avatarUrl)}
          size="md"
          profile={false}
        />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-label font-semibold text-text">{e.title}</span>
          <span className="block truncate text-meta text-text-muted">
            {e.isHost ? 'You' : e.host.displayName}
            {e.room ? `, ${e.room.name}` : ''}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-text-subtle">
            {state ? <Badge tone="neutral">{state}</Badge> : null}
            <span className="text-meta">{liveCategoryLabel(e.category)}</span>
            <span className="inline-flex items-center gap-1 text-meta">
              <Bell className="size-3.5" aria-hidden /> {liveCount(e.goingCount)} registered
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}

export function ReplayCard({ replay: r, onOpen }: { replay: LiveReplay; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={CARD_BUTTON} data-testid="live-replay-card">
      <CoverBox
        of={{ path: `/replays/${r.replayId}`, hasCover: r.hasCover }}
        category={r.category}
        icon={Play}
      >
        <span className="absolute inset-x-0 bottom-0 flex p-2.5">
          <Chip end>{liveDuration(r.durationSeconds)}</Chip>
        </span>
      </CoverBox>
      <span className="p-3">
        <span className="line-clamp-2 text-label font-semibold text-text">{r.title}</span>
        <span className="block truncate text-meta text-text-muted">
          {r.isHost ? 'You' : r.host.displayName}, {liveDay(r.recordedAt)}
        </span>
      </span>
    </button>
  );
}

const DAY_NAMES = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];
export function roomTimes(r: Pick<LiveCommunityRoom, 'times'>): string {
  if (!r.times) return 'No fixed time';
  const days =
    r.times.weekdays.length === 7
      ? 'Every day'
      : r.times.weekdays.map((d) => DAY_NAMES[d]).join(', ');
  return `${days} at ${r.times.time} (${r.times.timeZone.replace(/_/g, ' ')})`;
}

export function RoomCard({ room: r, onOpen }: { room: LiveCommunityRoom; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={CARD_BUTTON} data-testid="live-room-card">
      <span
        className={cn(
          'flex h-20 shrink-0 items-start gap-1.5 bg-gradient-to-br p-3',
          CATEGORY_LOOK[r.category],
        )}
      >
        <Users className="size-6 text-white/80" aria-hidden />
        {r.liveId ? <LiveBadge className="ms-auto" /> : null}
      </span>
      <span className="flex flex-1 flex-col p-3">
        <span className="text-label font-semibold text-text">{r.name}</span>
        <span className="line-clamp-2 text-meta text-text-muted">
          {r.description || `By ${r.isOwner ? 'you' : r.owner.displayName}`}
        </span>
        <span className="mt-2 flex items-start gap-1 text-meta text-text-subtle">
          <Repeat className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {roomTimes(r)}
        </span>
        <span className="mt-1 text-meta text-text-subtle">
          {liveCount(r.followers)} following{r.following ? ', you too' : ''}
        </span>
      </span>
    </button>
  );
}

export function CreatorCard({
  creator: c,
  onOpen,
}: {
  creator: LiveCreatorCard;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(CARD_BUTTON, 'items-center p-4 text-center')}
      data-testid="live-creator-card"
    >
      <Avatar
        name={c.person.displayName}
        who={c.person.userId}
        src={face(c.person.avatarUrl)}
        size="lg"
        profile={false}
      />
      <span className="mt-2 w-full truncate text-label font-semibold text-text">
        {c.person.displayName}
      </span>
      <span className="text-meta text-text-muted">
        {c.broadcasts} {c.broadcasts === 1 ? 'broadcast' : 'broadcasts'}
      </span>
      <span className="inline-flex items-center gap-1 text-meta text-text-subtle">
        <UserPlus className="size-3.5" aria-hidden /> {liveCount(c.followers)}
      </span>
      {c.liveId ? <LiveBadge className="mt-2" /> : null}
    </button>
  );
}

export function PastRow({ past: p, nav }: { past: LivePast; nav: LiveNav }) {
  return (
    <li className="flex items-center gap-3 p-3">
      <CoverBox of={p} category={p.category} className="w-24 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">{p.title}</span>
        <span className="flex flex-wrap items-center gap-x-3 text-meta text-text-muted">
          <button
            type="button"
            className="hover:underline"
            onClick={() => nav.creator(p.host.userId)}
          >
            {p.host.displayName}
          </button>
          <span>{liveDay(p.startedAt)}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden /> {liveDuration(p.durationSeconds)}
          </span>
        </span>
      </span>
      {p.replayId ? (
        <Button size="sm" variant="secondary" onClick={() => nav.replay(p.replayId!)}>
          <Play /> Replay
        </Button>
      ) : null}
    </li>
  );
}

export function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-h3 text-text">
            {title}
          </h2>
          {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

export function LoadingCards({ n = 4 }: { n?: number }) {
  return (
    <div className={GRID} role="status" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="h-60 animate-pulse rounded-2xl bg-surface-raised" />
      ))}
    </div>
  );
}

export function LiveSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <label className="relative block min-w-[180px] max-w-md flex-1">
      <Search
        className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
        aria-hidden
      />
      <Input
        type="search"
        className="ps-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
      />
    </label>
  );
}
