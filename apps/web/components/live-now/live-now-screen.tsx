'use client';
import * as React from 'react';
import {
  Briefcase,
  CircleCheckBig,
  Clock3,
  Gamepad2,
  HeartHandshake,
  Link2,
  Phone,
  Podcast,
  RotateCcw,
  Search,
  Settings2,
  Trophy,
  UserRoundPlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  LIVE_GROUPS,
  LIVE_GROUP_LABELS,
  LIVE_NOW_LABEL,
  LIVE_RECENT_MINUTES,
  PRESENCE_LABEL,
  hubGameTitle,
  type LiveGroup,
  type LiveNowCounts,
  type LiveNowMe,
  type LiveNowPerson,
  type LiveNowPulse,
  type LiveNowState,
  type NetworkPerson,
  type PersonWithRelationship,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Skeleton, StateView, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { isConnect } from '@/lib/connect-mode';
import { NO_FILTERS, useLiveNow, useLivePulse, type LiveFilters } from '@/lib/live-now';
import { useNet } from '@/lib/network';
import { useMyStatus } from '@/lib/status';
import { LoadMore } from '../connect/load-more';
import { MainAction } from '../network/connect';
import type { Requests } from '../network/my-network';
import { MoreActions, MutualButton, Place, headlineOf, openRing } from '../network/person-card';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import type { ModuleId } from '../workspace/modules';
import { LiveNowPrivacy } from './live-now-privacy';
import css from './live-now.module.css';

/** LIVE NOW (docs/live-now.md): who is online at this moment, the same in the full app and a panel. */
export function LiveNowScreen({
  onMessage,
  onCall,
  onOpen,
  canOpen,
}: {
  onMessage: ((userId: string) => void) | null;
  /** null where there are no calls (members of the panels). */
  onCall: ((userId: string) => void) | null;
  onOpen: (id: ModuleId) => void;
  canOpen: (id: ModuleId) => boolean;
}) {
  const [filters, setFilters] = React.useState<LiveFilters>(NO_FILTERS);
  const [typed, setTyped] = React.useState('');
  const [privacy, setPrivacy] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => (f.q === typed.trim() ? f : { ...f, q: typed.trim() })),
      250,
    );
    return () => clearTimeout(t);
  }, [typed]);
  const live = useLiveNow(filters);
  const pulse = useLivePulse();
  const set = (f: Partial<LiveFilters>) => setFilters((o) => ({ ...o, ...f }));
  const filtered = Object.entries(filters).some(([k, v]) => k !== 'group' && v);
  const reset = () => {
    setTyped('');
    setFilters(NO_FILTERS);
  };
  // The faces on the rings are of everybody online, whatever is being filtered.
  const faces = React.useRef<LiveNowPerson[]>([]);
  if (live.items && !filtered && filters.group === 'all') faces.current = live.items.slice(0, 13);
  const list = React.useRef<HTMLDivElement>(null);
  const show = (group: LiveGroup) => {
    set({ group });
    list.current?.scrollIntoView({ block: 'nearest' });
  };
  const o = live.options;
  return (
    <main
      className="@container min-w-0 flex-1 overflow-y-auto pb-20 md:pb-6"
      data-testid="live-now-screen"
    >
      <div className="mx-auto max-w-[1500px] p-3 @2xl:p-5">
        <Hero
          people={faces.current}
          me={live.me}
          changed={live.reload}
          onPrivacy={() => setPrivacy(true)}
        />
        <Stats
          counts={live.counts}
          group={filters.group}
          onShow={show}
          canPlay={canOpen('games')}
        />
        <div className="mt-5 grid items-start gap-6 @6xl:grid-cols-[minmax(0,1fr)_300px]">
          <div ref={list} className="min-w-0 scroll-mt-3">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 className="font-display text-h2 font-black text-text">People live now</h2>
              <p className="text-label font-normal text-text-muted" role="status">
                {live.total === null
                  ? ''
                  : filters.group === 'recent'
                    ? `${live.total.toLocaleString()} left in the last ${LIVE_RECENT_MINUTES} minutes`
                    : `${live.total.toLocaleString()} ${live.total === 1 ? 'person' : 'people'}`}
              </p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 @2xl:flex @2xl:flex-wrap @2xl:items-center">
              <label className="col-span-2 flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-border bg-surface px-4 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25 @2xl:basis-60">
                <Search className="size-4 shrink-0 text-text-muted" aria-hidden />
                <input
                  type="search"
                  value={typed}
                  maxLength={60}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Search by name or username"
                  aria-label="Search people who are live"
                  className="h-full min-w-0 flex-1 bg-transparent text-label font-normal text-text outline-none placeholder:text-text-muted"
                  data-testid="live-search"
                />
              </label>
              <Pick
                label="Country"
                all="All countries"
                value={filters.country}
                options={o?.countries}
                onChange={(country) => set({ country })}
              />
              <Pick
                label="Language"
                all="All languages"
                value={filters.language}
                options={o?.languages}
                onChange={(language) => set({ language })}
              />
              <Pick
                label="Interest"
                all="All interests"
                value={filters.interest}
                options={o?.interests}
                onChange={(interest) => set({ interest })}
              />
              {isConnect() ? null : (
                <Pick
                  label="Community"
                  all="All communities"
                  value={filters.community}
                  options={o?.communities}
                  onChange={(community) => set({ community })}
                />
              )}
              {filtered || filters.group !== 'all' ? (
                <Button
                  variant="ghost"
                  className="rounded-full"
                  onClick={reset}
                  data-testid="live-reset"
                >
                  <RotateCcw /> Reset
                </Button>
              ) : null}
            </div>
            <div
              role="group"
              aria-label="Who to show"
              className="scrollbar-none -mx-3 mt-3 flex gap-2 overflow-x-auto px-3 py-1 @2xl:mx-0 @2xl:flex-wrap @2xl:px-0"
            >
              {LIVE_GROUPS.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={filters.group === g}
                  onClick={() => set({ group: g })}
                  data-testid={`live-tab-${g}`}
                  className={cn(
                    'h-10 shrink-0 rounded-full border px-4 text-label font-semibold transition-colors',
                    openRing,
                    filters.group === g
                      ? 'border-[#07474c] bg-[#07474c] text-white'
                      : 'border-border bg-surface text-text hover:border-border-strong',
                  )}
                >
                  {LIVE_GROUP_LABELS[g]}
                  <span className="ms-1.5 tabular-nums opacity-80">
                    {live.counts ? countOf(live.counts, g).toLocaleString() : ''}
                  </span>
                </button>
              ))}
            </div>
            {live.news ? (
              <div className="sticky top-2 z-20 mt-3 flex justify-center">
                <Button size="sm" className="rounded-full shadow-lg" onClick={live.news}>
                  People came and went. Show the list as it is now
                </Button>
              </div>
            ) : null}
            <div className="mt-4">
              <People
                live={live}
                filtered={filtered}
                group={filters.group}
                onReset={reset}
                onMessage={onMessage}
                onCall={onCall}
              />
            </div>
          </div>
          <aside className="grid gap-4 @2xl:grid-cols-2 @6xl:grid-cols-1">
            <Pulse
              pulse={pulse}
              onOpen={onOpen}
              canOpen={canOpen}
              onTopic={(interest) => set({ interest })}
            />
            <YourRequests />
          </aside>
        </div>
      </div>
      <Dialog open={privacy} onOpenChange={setPrivacy}>
        <DialogContent
          title="Who sees me here"
          description="It counts from the moment you change it, on every device."
          className="max-w-lg"
        >
          <LiveNowPrivacy onChanged={live.reload} />
        </DialogContent>
      </Dialog>
    </main>
  );
}

const countOf = (c: LiveNowCounts, g: LiveGroup) => (g === 'all' ? c.online : c[g]);

// ─── the top ─────────────────────────────────────────────────────────────────

const CHOICES = [
  { id: 'auto', label: 'Available', dot: '#22c55e' },
  { id: 'busy', label: 'Busy', dot: '#ff6b5e' },
  { id: 'offline', label: 'Appear offline', dot: '#aebcc0' },
] as const;

function seenText(me: LiveNowMe): string {
  if (me.hiddenBy === 'offline') return 'You appear offline. Nobody sees you here.';
  if (me.hiddenBy) return 'You are hidden. Nobody sees you here.';
  return me.visibility === 'everyone'
    ? 'Everybody on SampConnect can see that you are here.'
    : 'Only your connections see that you are here.';
}

function Hero({
  people,
  me,
  changed,
  onPrivacy,
}: {
  people: LiveNowPerson[];
  me: LiveNowMe | null;
  changed: () => void;
  onPrivacy: () => void;
}) {
  const { session } = useAuth();
  const { status, setStatus } = useMyStatus();
  const mine =
    status.availability === 'offline'
      ? 'offline'
      : status.availability === 'busy' || status.availability === 'dnd'
        ? 'busy'
        : 'auto';
  // Asked again when the server has it, so the line below says what others see.
  const later = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(later.current), []);
  const inner = people.slice(0, 5);
  const outer = people.slice(5, 13);
  return (
    <section
      aria-label={LIVE_NOW_LABEL}
      className={cn(
        css.hero,
        'relative grid overflow-hidden rounded-[28px] text-white @3xl:grid-cols-[minmax(0,1fr)_minmax(300px,440px)]',
      )}
    >
      <div className="relative z-10 flex min-w-0 flex-col justify-center p-5 @2xl:p-8 @5xl:p-10">
        <h1 className="flex items-center gap-4 font-display @2xl:gap-5 text-[clamp(2.1rem,7cqw,3.6rem)] font-black leading-none tracking-tight">
          <span className={cn(css.dot, 'size-4 shrink-0 rounded-full @2xl:size-5')} aria-hidden />
          {LIVE_NOW_LABEL}
        </h1>
        <p className="mt-2.5 text-body text-[#d6efec]">Your community, happening now</p>
        <div className="mt-5 flex flex-wrap gap-1 @2xl:gap-1.5" role="group" aria-label="My status">
          {CHOICES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={mine === c.id}
              data-testid={`live-me-${c.id}`}
              onClick={() => {
                setStatus({ ...status, availability: c.id, expiresAt: null });
                clearTimeout(later.current);
                later.current = setTimeout(changed, 900);
              }}
              className={cn(
                'flex h-11 items-center gap-2 rounded-full px-3 text-label font-bold transition-colors @2xl:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd34d]',
                mine === c.id
                  ? 'bg-white text-[#10242b]'
                  : 'bg-white/15 text-white hover:bg-white/25',
              )}
            >
              <span className="size-2.5 rounded-full" style={{ background: c.dot }} aria-hidden />
              {c.label}
            </button>
          ))}
        </div>
        <p
          className="mt-3 flex flex-wrap items-center gap-x-2 text-meta text-[#d6efec]"
          data-testid="live-seen"
        >
          <span>{me ? seenText(me) : ' '}</span>
          <button
            type="button"
            onClick={onPrivacy}
            data-testid="live-privacy"
            className="inline-flex min-h-6 items-center gap-1 rounded font-bold text-white underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd34d]"
          >
            <Settings2 className="size-3.5" aria-hidden /> Who sees me here
          </button>
        </p>
      </div>
      {/* The same people as in the list below, so it is not read out. */}
      <div
        aria-hidden
        className="pointer-events-none relative order-first h-[232px] overflow-hidden @3xl:order-none @3xl:h-auto @3xl:min-h-[352px]"
      >
        <div className="absolute inset-0 @max-3xl:scale-[0.66]">
          <span className={css.wave} />
          <span className={css.wave} />
          <Track people={inner} size={170} face={54} seconds={48} />
          <Track people={outer} size={292} face={44} seconds={80} back />
          <span className="absolute inset-0 m-auto size-[76px] rounded-full bg-white p-1">
            <Avatar
              name={session?.user.displayName ?? ''}
              src={session?.user.avatarUrl ? toApiUrl(session.user.avatarUrl) : null}
              profile={false}
              className="size-full [&>span:first-child]:size-full [&>span:first-child]:text-h2"
            />
          </span>
        </div>
      </div>
    </section>
  );
}

/** The track turns and each face turns back, which cancels out only when both count from the same
 *  moment. Somebody who arrives later starts later, so every one counts from the page's own start. */
function sharedClock(e: React.AnimationEvent<HTMLElement>) {
  for (const a of (e.target as Element).getAnimations()) a.startTime = 0;
}

function Track({
  people,
  size,
  face,
  seconds,
  back,
}: {
  people: LiveNowPerson[];
  size: number;
  face: number;
  seconds: number;
  back?: boolean;
}) {
  return (
    <div
      className={cn(css.track, back && css.back)}
      style={{ width: size, height: size, '--t': `${seconds}s` } as React.CSSProperties}
      onAnimationStart={sharedClock}
    >
      {people.map((p, i) => (
        <span
          key={p.person.userId}
          className={css.seat}
          data-testid="live-seat"
          style={
            {
              '--a': `${(360 / people.length) * i}deg`,
              '--r': `${size / 2}px`,
            } as React.CSSProperties
          }
        >
          <span>
            <span className="absolute" style={{ left: -face / 2, top: -face / 2 }}>
              <LiveFace person={p.person} state={p.live} size={face} />
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}

// ─── the numbers ─────────────────────────────────────────────────────────────

const TILES: {
  id: keyof LiveNowCounts;
  label: string;
  icon: LucideIcon;
  group: LiveGroup | null;
  look: string;
  mark: string;
}[] = [
  {
    id: 'online',
    label: 'Online now',
    icon: Podcast,
    group: 'all',
    look: 'bg-[light-dark(#d3f8e1,#0d3a25)] text-[light-dark(#0b5d32,#a9f2c8)]',
    mark: 'bg-[light-dark(#0b5d32,#a9f2c8)] text-[light-dark(#fff,#0d3a25)]',
  },
  {
    id: 'available',
    label: 'Available to chat',
    icon: CircleCheckBig,
    group: 'available',
    look: 'bg-[light-dark(#cff3f2,#083a3d)] text-[light-dark(#07585c,#a3ecec)]',
    mark: 'bg-[light-dark(#07585c,#a3ecec)] text-[light-dark(#fff,#083a3d)]',
  },
  {
    id: 'connections',
    label: 'Your connections',
    icon: HeartHandshake,
    group: 'connections',
    look: 'bg-[light-dark(#dfe6ff,#1a2560)] text-[light-dark(#2438a8,#c3cfff)]',
    mark: 'bg-[light-dark(#2438a8,#c3cfff)] text-[light-dark(#fff,#1a2560)]',
  },
  {
    id: 'playing',
    label: 'In a game',
    icon: Gamepad2,
    group: null,
    look: 'bg-[light-dark(#ffe7c7,#482604)] text-[light-dark(#8a3f00,#ffd49e)]',
    mark: 'bg-[light-dark(#8a3f00,#ffd49e)] text-[light-dark(#fff,#482604)]',
  },
  {
    id: 'recent',
    label: 'Recently active',
    icon: Clock3,
    group: 'recent',
    look: 'bg-[light-dark(#ffdfe2,#4c1220)] text-[light-dark(#9b1c35,#ffc2cb)]',
    mark: 'bg-[light-dark(#9b1c35,#ffc2cb)] text-[light-dark(#fff,#4c1220)]',
  },
];

function Stats({
  counts,
  group,
  onShow,
  canPlay,
}: {
  counts: LiveNowCounts | null;
  group: LiveGroup;
  onShow: (g: LiveGroup) => void;
  canPlay: boolean;
}) {
  const tiles = TILES.filter((t) => t.id !== 'playing' || canPlay);
  return (
    <ul
      aria-label="Right now"
      className="scrollbar-none -mx-3 mt-3 flex gap-2.5 overflow-x-auto px-3 py-1 @3xl:mx-0 @3xl:grid @3xl:auto-cols-fr @3xl:grid-flow-col @3xl:gap-3 @3xl:px-0"
    >
      {tiles.map((t) => {
        const n = counts?.[t.id];
        const inside = (
          <>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-2xl', t.mark)}>
              <t.icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span
                className="block font-display text-[1.7rem] font-black leading-none tabular-nums"
                data-testid={`live-count-${t.id}`}
              >
                {/* A new number is a new element, so it jumps once. */}
                <span key={n} className={css.bump}>
                  {n === undefined ? '–' : n.toLocaleString()}
                </span>
              </span>
              <span className="mt-1 block text-meta font-semibold leading-tight">{t.label}</span>
            </span>
          </>
        );
        const look = cn(
          'flex h-full w-full min-w-[158px] items-center gap-3 rounded-[20px] p-3 text-start @3xl:min-w-0',
          t.look,
        );
        return (
          <li key={t.id} className="shrink-0 @3xl:shrink">
            {t.group ? (
              <button
                type="button"
                aria-pressed={group === t.group}
                onClick={() => onShow(t.group!)}
                className={cn(
                  look,
                  openRing,
                  'transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
                )}
              >
                {inside}
              </button>
            ) : (
              <div className={look}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Pick({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  all: string;
  value: string;
  options: { value: string; label: string; count?: number }[] | undefined;
  onChange: (v: string) => void;
}) {
  // Nothing to choose from is no filter; one that is set stays, so it can be taken off again.
  if (!options?.length && !value) return null;
  const known = options?.some((x) => x.value === value);
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      data-testid={`live-pick-${label.toLowerCase()}`}
      className={cn(
        'h-11 min-w-0 rounded-full border bg-surface px-3.5 text-label font-semibold text-text @2xl:max-w-44',
        openRing,
        value ? 'border-accent' : 'border-border',
      )}
    >
      <option value="">{all}</option>
      {value && !known ? <option value={value}>{value}</option> : null}
      {options?.map((x) => (
        <option key={x.value} value={x.value}>
          {x.label}
          {x.count === undefined ? '' : ` (${x.count})`}
        </option>
      ))}
    </select>
  );
}

// ─── the people ──────────────────────────────────────────────────────────────

const lookOfState = (s: LiveNowState) =>
  s.activity?.kind === 'game'
    ? 'playing'
    : s.status === 'available'
      ? 'available'
      : s.status === 'busy' || s.status === 'dnd'
        ? 'busy'
        : s.status === 'away' || s.status === 'brb'
          ? 'away'
          : 'offline';
const DOT: Record<string, string> = {
  playing: '#ff8a1f',
  available: '#12a150',
  busy: '#d92c3a',
  away: '#e7a812',
  offline: '#8c9ba0',
};

/** Every person keeps their own colours, the same on every visit. */
const COLOURS = [
  ['#1c35c4', '#4c8dff'],
  ['#04666b', '#17b3a8'],
  ['#a82444', '#f5706c'],
  ['#0a6b43', '#2cbf78'],
  ['#9a3d06', '#f59032'],
  ['#5b2ca0', '#a879f0'],
  ['#0b4f8a', '#35b1e8'],
  ['#8a1c6b', '#e85cb0'],
] as const;
const coloursOf = (id: string) => COLOURS[parseInt(id.slice(-6), 16) % COLOURS.length]!;

function LiveFace({
  person,
  state,
  size,
  className,
}: {
  person: NetworkPerson;
  state: LiveNowState;
  size: number;
  className?: string;
}) {
  const s = lookOfState(state);
  const [from, to] = coloursOf(person.userId);
  return (
    <span
      className={cn('relative block shrink-0', className)}
      style={{ width: size, height: size, fontSize: size * 0.32 }}
      aria-hidden
    >
      <span className={cn(css.ring, 'absolute inset-0 rounded-full')} data-s={s} />
      <span
        className="absolute rounded-full bg-surface p-[2px]"
        style={
          {
            inset: Math.max(2, size * 0.04),
            '--mine': `linear-gradient(140deg, ${from}, ${to})`,
          } as React.CSSProperties
        }
      >
        <Avatar
          name={person.displayName}
          src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
          profile={false}
          className="size-full [&>span:first-child]:size-full [&>span:first-child]:bg-none! [&>span:first-child]:bg-(image:--mine)! [&>span:first-child]:text-[length:inherit] [&>span:first-child]:font-extrabold [&>span:first-child]:text-white"
        />
      </span>
    </span>
  );
}

const doing = (s: LiveNowState) =>
  s.activity?.kind === 'game'
    ? `Playing ${hubGameTitle(s.activity.game)}`
    : s.activity?.kind === 'call'
      ? 'In a call'
      : null;

function People({
  live,
  filtered,
  group,
  onReset,
  onMessage,
  onCall,
}: {
  live: ReturnType<typeof useLiveNow>;
  filtered: boolean;
  group: LiveGroup;
  onReset: () => void;
  onMessage: ((id: string) => void) | null;
  onCall: ((id: string) => void) | null;
}) {
  if (!live.items) {
    if (!live.online || live.error)
      return (
        <StateView
          state={live.online ? 'error' : 'offline'}
          title={live.online ? 'LIVE NOW can’t be shown' : 'You are offline'}
          description={
            live.online
              ? (live.error ?? undefined)
              : 'Who is online shows as soon as you are connected again.'
          }
          action={
            live.online ? (
              <Button variant="secondary" onClick={live.reload}>
                Try again
              </Button>
            ) : undefined
          }
        />
      );
    return (
      <div aria-hidden className={GRID}>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-3xl @2xl:h-72" />
        ))}
      </div>
    );
  }
  if (!live.items.length)
    return (
      <div className="rounded-3xl border border-dashed border-border bg-surface">
        <StateView
          state="empty"
          title={
            filtered
              ? 'Nobody online fits this'
              : group === 'recent'
                ? 'Nobody left a moment ago'
                : group === 'connections'
                  ? 'None of your connections is online'
                  : 'Nobody else is online right now'
          }
          description={
            filtered || group !== 'all'
              ? 'Have a look at everybody who is here.'
              : 'People appear here by themselves as soon as they come.'
          }
          action={
            filtered || group !== 'all' ? (
              <Button variant="secondary" onClick={onReset}>
                Show everybody online
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  return (
    <>
      <ul className={GRID} data-testid="live-people">
        {live.items.map((p) => (
          <li key={p.person.userId} className="min-w-0">
            <LiveCard
              item={p}
              leaving={live.leaving.has(p.person.userId)}
              onMessage={onMessage}
              onCall={onCall}
              onChanged={live.reload}
            />
          </li>
        ))}
      </ul>
      <LoadMore more={live.more} busy={live.busy} error={live.error} />
    </>
  );
}
const GRID =
  'grid grid-cols-1 gap-3 @2xl:grid-cols-[repeat(auto-fill,minmax(224px,1fr))] @2xl:gap-4';

function LiveCard({
  item,
  leaving,
  onMessage,
  onCall,
  onChanged,
}: {
  item: LiveNowPerson;
  leaving: boolean;
  onMessage: ((id: string) => void) | null;
  onCall: ((id: string) => void) | null;
  onChanged: () => void;
}) {
  const { person, relationship: r, card, live } = item;
  const { openProfile } = useProfileViewer();
  const [from, to] = coloursOf(person.userId);
  const says = headlineOf(person, card);
  const state = lookOfState(live);
  const status = live.recent
    ? 'Recently active'
    : live.status === 'dnd'
      ? PRESENCE_LABEL.dnd
      : live.activity?.kind === 'game'
        ? 'Playing'
        : PRESENCE_LABEL[live.status];
  const connected = r.connection === 'connected';
  return (
    <article
      aria-label={`${person.displayName}, ${status}`}
      data-testid="live-person"
      data-user={person.userId}
      className={cn(
        css.card,
        leaving && css.leaving,
        'group relative flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-sm hover:shadow-xl @2xl:hover:-translate-y-1 motion-reduce:hover:translate-y-0',
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 start-0 w-1.5 @2xl:hidden"
        style={{ background: `linear-gradient(${from}, ${to})` }}
      />
      <span
        aria-hidden
        className="hidden h-[74px] shrink-0 bg-cover bg-center @2xl:block"
        style={{
          backgroundImage: card.coverUrl
            ? `url("${toApiUrl(card.coverUrl)}")`
            : `radial-gradient(circle at 12% 110%, rgb(255 255 255 / .28) 0 26%, transparent 27%), radial-gradient(circle at 88% -20%, rgb(255 255 255 / .22) 0 34%, transparent 35%), linear-gradient(120deg, ${from}, ${to})`,
        }}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-3.5 ps-5 @2xl:-mt-11 @2xl:gap-0 @2xl:px-4 @2xl:pb-4 @2xl:pt-0 @2xl:text-center">
        <div className="flex min-w-0 gap-3.5 @2xl:flex-col @2xl:items-center @2xl:gap-0">
          <LiveFace
            person={person}
            state={live}
            size={76}
            className="@2xl:scale-110 @2xl:origin-bottom"
          />
          <div className="min-w-0 flex-1 @2xl:mt-2 @2xl:w-full">
            <span
              className="mb-1 inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-sunken px-2.5 py-0.5 text-[12px] font-bold text-text @2xl:absolute @2xl:end-2.5 @2xl:top-2.5 @2xl:mb-0 @2xl:bg-white @2xl:text-[#10242b]"
              data-testid="live-status"
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: DOT[state] }}
                aria-hidden
              />
              <span className="truncate">{status}</span>
            </span>
            <button
              type="button"
              onClick={() => openProfile(person.userId)}
              className={cn(
                'block max-w-full truncate rounded font-display text-h3 font-extrabold leading-snug text-text hover:underline @2xl:mx-auto',
                openRing,
              )}
            >
              {person.displayName}
              <BlueTick userId={person.userId} />
            </button>
            <p className="truncate text-meta text-text-muted">@{person.handle}</p>
            <p className="line-clamp-1 text-meta text-text @2xl:min-h-[1.4em]">{says}</p>
            <Place card={card} className="mt-0.5 @2xl:justify-center" />
            <p
              className="mt-1 truncate text-meta font-bold text-[light-dark(#8a3f00,#ffd49e)] empty:hidden"
              data-testid="live-activity"
            >
              {doing(live)}
            </p>
          </div>
        </div>
        <div className="flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1 text-meta text-text-muted @2xl:my-2.5 @2xl:justify-center">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold',
              connected
                ? 'bg-[light-dark(#dfe6ff,#1a2560)] text-[light-dark(#2438a8,#c3cfff)]'
                : 'bg-surface-sunken text-text',
            )}
          >
            {connected ? <Link2 className="size-3" aria-hidden /> : null}
            {connected
              ? 'Connected'
              : r.connection === 'outgoing'
                ? 'Request sent'
                : r.connection === 'incoming'
                  ? 'Wants to connect'
                  : 'New to you'}
          </span>
          {item.mutual ? <MutualButton person={person} count={item.mutual} short /> : null}
        </div>
        <div className="mt-auto flex items-center gap-1.5">
          <span className="min-w-0 flex-1">
            <MainAction
              person={person}
              relation={r}
              onMessage={onMessage}
              onChanged={onChanged}
              size="md"
            />
          </span>
          {connected && onCall ? (
            <Button
              size="icon"
              variant="secondary"
              className="shrink-0 rounded-full"
              aria-label={`Call ${person.displayName}`}
              title="Call"
              onClick={() => onCall(person.userId)}
            >
              <Phone />
            </Button>
          ) : null}
          <MoreActions person={person} relation={r} onChanged={onChanged} />
        </div>
      </div>
    </article>
  );
}

// ─── beside it ───────────────────────────────────────────────────────────────

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section
    aria-label={title}
    className="min-w-0 rounded-3xl border border-border bg-surface p-4 shadow-sm"
  >
    <h2 className="font-display text-h3 font-black text-text">{title}</h2>
    {children}
  </section>
);

function Pulse({
  pulse,
  onOpen,
  canOpen,
  onTopic,
}: {
  pulse: LiveNowPulse | null;
  onOpen: (id: ModuleId) => void;
  canOpen: (id: ModuleId) => boolean;
  onTopic: (interest: string) => void;
}) {
  const some = (n: number, one: string, many: string) =>
    `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const games: ModuleId = canOpen('games') ? 'games' : 'brain';
  const rows: { icon: LucideIcon; look: string; n: number | null; text: string; to: ModuleId }[] =
    pulse
      ? [
          {
            icon: Gamepad2,
            look: 'bg-[#ffe7c7] text-[#8a3f00]',
            n: pulse.playing,
            text: some(pulse.playing ?? 0, 'person is playing', 'people are playing'),
            to: games,
          },
          {
            icon: Trophy,
            look: 'bg-[#fff1b8] text-[#6d4c00]',
            n: pulse.openCups,
            text: some(pulse.openCups ?? 0, 'cup is open', 'cups are open'),
            to: games,
          },
          {
            icon: UserRoundPlus,
            look: 'bg-[#d3f8e1] text-[#0b5d32]',
            n: pulse.newMembers,
            text: `${some(pulse.newMembers, 'new member', 'new members')} this week`,
            to: 'people',
          },
          {
            icon: Briefcase,
            look: 'bg-[#dfe6ff] text-[#2438a8]',
            n: pulse.jobsToday,
            text: `${some(pulse.jobsToday ?? 0, 'new job', 'new jobs')} in the last day`,
            to: 'jobs',
          },
          {
            icon: UsersRound,
            look: 'bg-[#cff3f2] text-[#07585c]',
            n: pulse.communities,
            text: `${some(pulse.communities ?? 0, 'community', 'communities')} to join`,
            to: 'communities',
          },
        ]
      : [];
  // What there is none of says nothing, so it is left out.
  const busy = rows.filter((x) => x.n);
  return (
    <Box title="Community Pulse">
      {pulse ? (
        <>
          <ul className="mt-2" data-testid="live-pulse">
            {busy.map((x) => (
              <li key={x.text} className="flex min-h-13 items-center gap-3">
                <span
                  className={cn('grid size-10 shrink-0 place-items-center rounded-2xl', x.look)}
                >
                  <x.icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 text-label font-semibold text-text">{x.text}</span>
                {canOpen(x.to) ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0 rounded-full"
                    aria-label={`Open: ${x.text}`}
                    onClick={() => onOpen(x.to)}
                  >
                    Open
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {busy.length || pulse.topics.length ? null : (
            <p className="mt-2 text-label font-normal text-text-muted">A quiet moment.</p>
          )}
          {pulse.topics.length ? (
            <div className="mt-3 border-t border-border pt-3">
              <h3 className="text-meta font-semibold text-text-muted">
                What people online now like
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {pulse.topics.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => onTopic(t.value)}
                    className={cn(
                      'h-8 rounded-full bg-surface-sunken px-3 text-meta font-semibold text-text hover:bg-surface-raised',
                      openRing,
                    )}
                  >
                    {t.label} <span className="tabular-nums text-text-muted">{t.count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <Skeleton className="mt-3 h-40 rounded-2xl" />
      )}
    </Box>
  );
}

function YourRequests() {
  const { data } = useNet<Requests>('/v1/network/requests', ['requests', 'connections']);
  const { openProfile } = useProfileViewer();
  const rows = [
    ...(data?.incoming ?? []).map((x) => ({ ...x, way: 'incoming' as const })),
    ...(data?.outgoing ?? []).map((x) => ({ ...x, way: 'outgoing' as const })),
  ].slice(0, 5);
  return (
    <Box title="Your requests">
      {rows.length ? (
        <ul className="mt-2 divide-y divide-border">
          {rows.map((x) => (
            <li key={x.requestId} className="flex flex-wrap items-center gap-2.5 py-2.5">
              <Avatar
                name={x.person.displayName}
                src={x.person.avatarUrl ? toApiUrl(x.person.avatarUrl) : null}
                profile={false}
              />
              <span className="min-w-0 flex-1 basis-24">
                <button
                  type="button"
                  onClick={() => openProfile(x.person.userId)}
                  className={cn(
                    'block max-w-full truncate rounded text-label font-semibold text-text hover:underline',
                    openRing,
                  )}
                >
                  {x.person.displayName}
                </button>
                <span className="block text-meta text-text-muted">
                  {x.way === 'incoming' ? 'Wants to connect' : 'Waiting for an answer'}
                </span>
              </span>
              <span className="shrink-0">
                <MainAction
                  person={x.person}
                  relation={waiting(x.requestId, x.way)}
                  onMessage={null}
                  className="rounded-full"
                />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-label font-normal text-text-muted">
          Nothing is waiting. Requests you send or get show here.
        </p>
      )}
    </Box>
  );
}
const waiting = (
  requestId: string,
  connection: 'incoming' | 'outgoing',
): PersonWithRelationship['relationship'] => ({
  connection,
  requestId,
  circle: null,
  following: false,
  followsYou: false,
  blocked: false,
  canRequest: false,
  canFollow: false,
  canMessage: false,
});
