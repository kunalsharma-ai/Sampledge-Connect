'use client';
import * as React from 'react';
import { Pause, Play, Shuffle } from 'lucide-react';
import type {
  Connection,
  ConnectPeoplePage,
  MyNetworkProfile,
  PeopleGroup,
  PeopleShelves,
  Relationship,
  RichProfile,
} from '@sampledge/contracts';
import { Button, Skeleton, cn } from '@sampledge/ui';
import { useNet, useNetworkConfig } from '@/lib/network';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction } from './connect';
import { Face, NextPerson } from './look';
import {
  FaceButton,
  Likes,
  NameButton,
  QUIET,
  inWords,
  useShared,
  type Met,
  type OnMessage,
} from './look-lists';
import { NobodyHere } from './nobody-here';
import { orbitPlaces, orbitShape } from './orbit';
import { CONNECTED, type Requests } from './my-network';
import {
  DismissButton,
  JobsLink,
  MutualButton,
  ON_PICTURE,
  Place,
  headlineOf,
  openRing,
} from './person-card';
import { personStage, stageStyle, usePersonStyle } from './person-style';
import { useDismiss, useSuggestions } from './suggestions';

/** What stands above the list of people in Spotlight, Orbit and Story (docs/discovery.md → Looks). */

const CHANGES: Parameters<typeof useNet>[1] = [
  'connections',
  'requests',
  'blocks',
  'profile',
  'config',
];
type Item = ConnectPeoplePage['items'][number];
export const metOf = (i: Item): Met => ({
  person: i.person,
  relation: { ...i.relationship, mutualConnections: i.mutual },
  card: i.card,
});
const first = (name: string) => name.split(' ')[0] ?? name;

/** People to meet: who is suggested to you, then the sections of Discover. Nobody twice. */
function useToMeet() {
  const parts = useNetworkConfig()?.parts;
  const s = useSuggestions(!!parts?.suggestions);
  const { data: shelves, loading } = useNet<PeopleShelves>('/v1/network/shelves', CHANGES);
  const people = React.useMemo(() => {
    const seen = new Set<string>();
    return [
      ...(s.data ?? []).map((x): Met => ({
        person: x.person,
        relation: x.relationship,
        card: x.card,
        reason: x.reason,
      })),
      ...(shelves
        ? [
            ...shelves.interests.map((i) => ({ ...metOf(i), reason: 'You like the same things' })),
            ...shelves.professionals.map(metOf),
            ...shelves.new.map((i) => ({ ...metOf(i), reason: 'New here' })),
            ...shelves.popular.map(metOf),
          ]
        : []),
    ].filter((m) => !seen.has(m.person.userId) && seen.add(m.person.userId));
  }, [s.data, shelves]);
  return {
    people,
    shelves,
    suggestions: s,
    loading: !people.length && (loading || (!!parts?.suggestions && s.loading)),
  };
}

const SpotlightSkeleton = () => (
  <div
    role="status"
    aria-label="Loading people"
    className="grid gap-5 rounded-[2rem] bg-accent-soft p-4 @2xl:grid-cols-[minmax(0,1fr)_clamp(284px,36%,370px)] @2xl:items-center @2xl:gap-9 @2xl:p-9"
  >
    <Skeleton className="order-1 h-60 w-full rounded-[1.75rem] @2xl:order-2 @2xl:h-80" />
    <div className="order-2 flex flex-col gap-3 @2xl:order-1">
      <Skeleton className="h-12 w-3/4 rounded-full" />
      <Skeleton className="h-5 w-1/2 rounded-full" />
      <Skeleton className="h-5 w-2/5 rounded-full" />
      <Skeleton className="mt-4 h-13 w-64 max-w-full rounded-full" />
    </div>
  </div>
);

// ─── Spotlight ───────────────────────────────────────────────────────────────

export function SpotlightHome({
  onMessage,
  requests,
  onRequests,
}: {
  onMessage: OnMessage;
  requests: Requests | undefined;
  onRequests: () => void;
}) {
  const parts = useNetworkConfig()?.parts;
  const { openProfile } = useProfileViewer();
  const { people, loading, suggestions } = useToMeet();
  const { data: active } = useNet<Item[]>(parts?.recentlyActive ? '/v1/network/active' : null, [
    'connections',
    'blocks',
    'config',
  ]);
  const dismiss = useDismiss();
  const share = useShared();
  // Someone with a photo makes the better first impression; the order stays otherwise.
  const stage = React.useMemo(
    () =>
      [
        ...people.filter((m) => m.person.avatarUrl),
        ...people.filter((m) => !m.person.avatarUrl),
      ].slice(0, 12),
    [people],
  );
  const [who, setWho] = React.useState<string | null>(null);
  const found = stage.findIndex((m) => m.person.userId === who);
  const i = Math.max(0, found);
  const m = stage[i];
  const move = (by: 1 | -1) =>
    setWho(stage[(i + by + stage.length) % stage.length]?.person.userId ?? null);
  const waiting = requests?.incoming ?? [];
  const rail = (active?.length ? active : people)
    .map((x) => x.person)
    .filter((p) => p.userId !== m?.person.userId)
    .slice(0, 16);
  const both = m ? share(m.card) : [];
  return (
    <>
      {m ? (
        <section
          aria-label="Meet someone new"
          data-testid="spotlight"
          style={personStage(m.person.userId)}
          // The words stand on the deep end: below on a phone, at the start on a computer.
          className="relative isolate overflow-hidden rounded-[2rem] bg-linear-200 from-(--id-mid) to-(--id-deep) to-45% p-4 @2xl:bg-linear-100 @2xl:from-(--id-deep) @2xl:from-50% @2xl:to-(--id-mid) @2xl:to-100% @2xl:p-7 @2xl:ps-9"
        >
          <svg
            viewBox="0 0 200 200"
            aria-hidden
            className="absolute -end-24 -top-24 -z-1 size-[34rem] fill-none stroke-white/20"
          >
            <circle cx="100" cy="100" r="60" />
            <circle cx="100" cy="100" r="78" />
            <circle cx="100" cy="100" r="96" />
          </svg>
          <div className="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_clamp(284px,36%,370px)] @2xl:items-center @2xl:gap-9">
            <div className="order-2 flex min-w-0 flex-col items-start @2xl:order-1">
              <div className="flex w-full items-center gap-1">
                <h2 className="min-w-0 flex-1 truncate text-body font-semibold text-text-muted">
                  Meet someone new
                </h2>
                {suggestions.data?.some((s) => s.person.userId === m.person.userId) ? (
                  <DismissButton
                    name={m.person.displayName}
                    className={ON_PICTURE}
                    onClick={() => {
                      move(1);
                      dismiss(m.person);
                    }}
                  />
                ) : null}
              </div>
              <div
                key={m.person.userId}
                aria-live="polite"
                className="w-full min-w-0 animate-[net-rise_380ms_ease-out] motion-reduce:animate-none"
              >
                <p className="line-clamp-2 break-words font-display text-[clamp(2.25rem,6.5cqi,4.5rem)] font-extrabold leading-[1.05] tracking-tight">
                  {m.person.displayName}
                  <BlueTick userId={m.person.userId} />
                </p>
                <p className="mt-2 line-clamp-2 break-words text-body">
                  {headlineOf(m.person, m.card) || `@${m.person.handle}`}
                </p>
                <Place card={m.card} className="mt-1.5" />
                {/* Once: the reason of a suggestion is often the same number of people. */}
                {both.length || !m.relation.mutualConnections ? (
                  <p className="mt-3 line-clamp-2 text-body font-semibold">
                    {both.length ? `You both like ${inWords(both.slice(0, 3))}.` : m.reason}
                  </p>
                ) : null}
                <Likes card={m.card} shared={both} max={4} className="mt-3" />
                {m.relation.mutualConnections ? (
                  <p className="mt-3 text-label font-semibold">
                    <MutualButton person={m.person} count={m.relation.mutualConnections} />
                  </p>
                ) : null}
                {m.card?.openJobs ? (
                  <p className="mt-2">
                    <JobsLink person={m.person} card={m.card} />
                  </p>
                ) : null}
              </div>
              <div className="mt-5 flex w-full flex-wrap gap-2">
                <span className="flex min-w-36 @max-2xl:flex-1">
                  <MainAction
                    key={m.person.userId}
                    person={m.person}
                    relation={m.relation}
                    onMessage={onMessage}
                    size="md"
                    className="h-13 w-full rounded-full px-7 text-body font-bold"
                  />
                </span>
                <Button
                  variant="secondary"
                  className="h-13 rounded-full px-6 text-body font-bold @max-2xl:flex-1"
                  onClick={() => openProfile(m.person.userId)}
                >
                  View profile
                </Button>
              </div>
            </div>
            <div className="order-1 min-w-0 @2xl:order-2">
              <FaceButton
                key={m.person.userId}
                person={m.person}
                box
                className="w-full animate-[net-rise_460ms_ease-out] motion-reduce:animate-none"
                face="h-60 w-full rounded-[1.75rem] ring-4 ring-white/30 shadow-[0_30px_50px_-26px_#000c] @2xl:aspect-[1/1.02] @2xl:h-auto [&>span:last-child:not(:first-child)]:bottom-3 [&>span:last-child:not(:first-child)]:right-3"
              />
              {stage.length > 1 ? (
                <NextPerson
                  next={stage[(i + 1) % stage.length]!.person}
                  place={`${((i + 1) % stage.length) + 1} of ${stage.length}`}
                  onBack={() => move(-1)}
                  onNext={() => move(1)}
                  className="mt-4"
                  testId="spotlight-next"
                />
              ) : null}
            </div>
          </div>
        </section>
      ) : loading ? (
        <SpotlightSkeleton />
      ) : null}
      {waiting.length || rail.length ? (
        <ul
          aria-label={active?.length ? 'Recently active' : 'People to meet'}
          data-testid="spotlight-rail"
          className="-mx-2 flex snap-x scroll-px-2 gap-3.5 overflow-x-auto px-2 py-2 [scrollbar-width:none] @2xl:gap-5 [&::-webkit-scrollbar]:hidden"
        >
          {waiting.length ? (
            <li className="w-[76px] shrink-0 snap-start">
              <button
                type="button"
                onClick={onRequests}
                data-testid="requests-waiting"
                className={cn('relative block w-full rounded-2xl text-center', openRing)}
              >
                <span className="sr-only">
                  {`${waiting.length} ${waiting.length === 1 ? 'person wants' : 'people want'} to connect with you`}
                </span>
                <Face
                  person={waiting[0]!.person}
                  presence={false}
                  className="size-[72px] ring-[3px] ring-accent ring-offset-2 ring-offset-surface"
                />
                <span
                  aria-hidden
                  className="absolute end-0 top-0 grid h-6 min-w-6 place-items-center rounded-full border-2 border-surface bg-accent px-1 text-[12px] font-extrabold leading-none text-accent-fg"
                >
                  {waiting.length}
                </span>
                <span
                  aria-hidden
                  className="mt-2 block truncate text-meta font-extrabold text-text"
                >
                  Requests
                </span>
              </button>
            </li>
          ) : null}
          {rail.map((p) => (
            <li key={p.userId} className="w-[76px] shrink-0 snap-start">
              <button
                type="button"
                onClick={() => openProfile(p.userId)}
                className={cn('relative block w-full rounded-2xl text-center', openRing)}
              >
                {/* Not an aria-label: without a photo the button also shows initials, and a name has
                    to contain what a button shows. */}
                <span className="sr-only">Open the profile of {p.displayName}</span>
                <Face person={p} className="size-[72px]" />
                <span aria-hidden className="mt-2 block truncate text-meta font-medium text-text">
                  {first(p.displayName)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

// ─── Orbit ───────────────────────────────────────────────────────────────────

/** The people of one page, going round when the pages are through. */
const turn = <T,>(list: T[], size: number, page: number): T[] => {
  if (list.length <= size) return list;
  const pages = Math.ceil(list.length / size);
  return list.slice((page % pages) * size, ((page % pages) + 1) * size);
};
const NIGHT = '#23115c';
const STARS = Array.from({ length: 60 }, (_, k) => [
  (k * 37.7) % 100,
  (k * 61.3) % 100,
  0.7 + (k % 3) * 0.6,
  0.25 + (k % 4) * 0.15,
]);

export function OrbitHome({
  onMessage,
  requests,
  onRequests,
  onConnections,
}: {
  onMessage: OnMessage;
  requests: Requests | undefined;
  onRequests: () => void;
  onConnections: () => void;
}) {
  const area = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const shape = React.useMemo(() => orbitShape(width || 360), [width]);
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { data: connections } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const { people, loading } = useToMeet();
  const [page, setPage] = React.useState(0);
  const [who, setWho] = React.useState<string | null>(null);
  const inner = turn(connections ?? [], shape.inner.count, page);
  const outer = turn(people, shape.outer.count, page);
  const nodes: (Met & { near: boolean })[] = [
    ...inner.map((c) => ({
      person: c.person,
      relation: CONNECTED as Relationship,
      reason: 'You are connected',
      near: true,
    })),
    ...outer.map((m) => ({ ...m, near: false })),
  ];
  const picked =
    nodes.find((n) => n.person.userId === who) ?? nodes.find((n) => !n.near) ?? nodes[0];
  const waiting = requests?.incoming.length ?? 0;
  const pages = Math.max(
    Math.ceil((connections?.length ?? 0) / shape.inner.count),
    Math.ceil(people.length / shape.outer.count),
  );
  // Turning: only while it is seen, nobody points at it, and it was not stopped.
  const still = React.useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const [turning, setTurning] = React.useState(!still);
  const held = React.useRef(false);
  const angle = React.useRef(0);
  const spots = React.useRef<(HTMLElement | null)[]>([]);
  const place = React.useCallback(() => {
    orbitPlaces(shape, inner.length, outer.length, angle.current).forEach(([x, y], i) => {
      const el = spots.current[i];
      if (el) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }, [shape, inner.length, outer.length]);
  React.useLayoutEffect(place);
  React.useEffect(() => {
    if (!turning) return;
    let id = 0;
    let before = performance.now();
    let seen = true;
    const eye = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
    if (area.current) eye.observe(area.current);
    const step = (now: number) => {
      const dt = Math.min(60, now - before);
      before = now;
      id = requestAnimationFrame(step);
      if (!seen || held.current) return;
      angle.current = (angle.current + dt * 0.0026) % 3600;
      place();
    };
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      eye.disconnect();
    };
  }, [turning, place]);
  const label =
    'mx-auto mt-1 block w-fit max-w-full truncate rounded-md px-1 text-meta font-semibold leading-tight text-white';
  const face = shape.node[0] === 96 ? 'size-[68px]' : 'size-[52px]';
  return (
    <section
      aria-label="Your orbit"
      data-testid="orbit"
      style={stageStyle(NIGHT)}
      className="night-stage relative overflow-hidden rounded-[2rem]"
    >
      <svg aria-hidden className="absolute inset-0 size-full fill-white">
        {STARS.map(([x, y, r, o], k) => (
          <circle key={k} cx={`${x}%`} cy={`${y}%`} r={r} opacity={o} />
        ))}
      </svg>
      <div className="relative grid @5xl:grid-cols-[minmax(0,1fr)_320px] @5xl:items-center">
        <div
          ref={area}
          className="relative min-w-0"
          style={{ height: shape.height }}
          onPointerEnter={(e) => e.pointerType === 'mouse' && (held.current = true)}
          onPointerLeave={() => (held.current = false)}
          onFocus={(e) => (held.current = e.target.matches(':focus-visible'))}
          onBlur={() => (held.current = false)}
        >
          {width ? (
            <svg
              aria-hidden
              className="absolute inset-0 size-full fill-none stroke-white/30 stroke-[1.5]"
            >
              <ellipse cx="50%" cy="50%" rx={shape.inner.rx || 66} ry={shape.inner.ry} />
              <ellipse
                cx="50%"
                cy="50%"
                rx={shape.outer.rx}
                ry={shape.outer.ry}
                strokeDasharray="3 7"
              />
            </svg>
          ) : null}
          {me ? (
            <div
              className="absolute left-1/2 top-1/2 text-center"
              style={{
                width: shape.me[0],
                marginLeft: -shape.me[0] / 2,
                marginTop: -shape.me[1] / 2,
              }}
            >
              <Face
                person={me}
                presence={false}
                className={cn(
                  'mx-auto shadow-[0_0_50px_#ffb84d] ring-[5px] ring-white/40',
                  shape.node[0] === 96 ? 'size-24' : 'size-16',
                )}
              />
              <span className={label}>You</span>
            </div>
          ) : null}
          {width
            ? nodes.map((n, k) => (
                <div
                  key={n.person.userId}
                  ref={(el) => {
                    spots.current[k] = el;
                  }}
                  className="absolute left-1/2 top-1/2 will-change-transform"
                  style={{
                    width: shape.node[0],
                    height: shape.node[1],
                    marginLeft: -shape.node[0] / 2,
                    marginTop: -shape.node[1] / 2,
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={picked === n}
                    onClick={() => setWho(n.person.userId)}
                    style={{ animationDelay: `${k * 35}ms` }}
                    className="block w-full animate-[sc-pop-in_260ms_ease-out_backwards] rounded-2xl text-center transition-[scale] hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:animate-none motion-reduce:hover:scale-100"
                  >
                    <span className="sr-only">
                      {`${n.person.displayName}, ${n.near ? 'your connection' : 'someone to meet'}`}
                    </span>
                    <Face
                      person={n.person}
                      presence={false}
                      className={cn(
                        'mx-auto ring-[3px]',
                        face,
                        picked === n
                          ? 'ring-[#ffd166] shadow-[0_0_26px_#ffd166a0]'
                          : n.near
                            ? 'ring-white/80'
                            : 'ring-white/35',
                      )}
                    />
                    <span aria-hidden className={label}>
                      {first(n.person.displayName)}
                    </span>
                  </button>
                </div>
              ))
            : null}
          {width && !nodes.length && loading
            ? orbitPlaces(shape, shape.inner.count, shape.outer.count, 0).map(([x, y]) => (
                <Skeleton
                  key={`${x} ${y}`}
                  className="absolute left-1/2 top-1/2 -ms-7 -mt-9 size-14 rounded-full"
                  style={{ transform: `translate(${x}px, ${y}px)` }}
                />
              ))
            : null}
          {!nodes.length && !loading ? (
            <p className="absolute inset-x-6 bottom-8 text-center text-label font-normal text-text-muted">
              Connect with somebody below, and they take their place around you.
            </p>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4 p-4 pt-0 @5xl:p-6 @5xl:ps-0">
          {picked ? (
            <div
              key={picked.person.userId}
              className="flex animate-[net-rise_260ms_ease-out] flex-col gap-3 rounded-3xl border border-white/25 bg-white/12 p-4 motion-reduce:animate-none"
              data-testid="orbit-picked"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <FaceButton person={picked.person} box face="size-[68px] rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <NameButton person={picked.person} />
                  <p className="truncate text-meta text-text-muted">
                    {headlineOf(picked.person, picked.card) || `@${picked.person.handle}`}
                  </p>
                  {picked.card?.country ? (
                    <Place card={picked.card} className="mt-0.5" />
                  ) : (
                    <p className="truncate text-meta text-text-subtle">{picked.reason}</p>
                  )}
                </div>
              </div>
              <Likes card={picked.card} />
              <MainAction
                person={picked.person}
                relation={picked.relation}
                onMessage={onMessage}
                size="md"
                className="h-11 w-full rounded-full px-4 font-bold"
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {waiting ? (
              <Button
                size="sm"
                className="h-10 rounded-full font-bold"
                onClick={onRequests}
                data-testid="requests-waiting"
              >
                {waiting} {waiting === 1 ? 'request' : 'requests'}
              </Button>
            ) : null}
            {pages > 1 ? (
              <Button
                size="sm"
                variant="secondary"
                className="h-10 rounded-full"
                onClick={() => {
                  setPage((p) => p + 1);
                  setWho(null);
                }}
                data-testid="orbit-others"
              >
                <Shuffle /> Other people
              </Button>
            ) : null}
            {still ? null : (
              <Button
                size="icon"
                variant="secondary"
                className="size-10 rounded-full"
                aria-label={turning ? 'Stop the orbit' : 'Turn the orbit'}
                title={turning ? 'Stop the orbit' : 'Turn the orbit'}
                onClick={() => setTurning((t) => !t)}
              >
                {turning ? <Pause /> : <Play />}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-meta text-text-muted">
            <button
              type="button"
              onClick={onConnections}
              className={cn('flex items-center gap-2 rounded hover:underline', openRing)}
            >
              <i aria-hidden className="w-6 border-t-2 border-white" />
              Your connections{connections?.length ? ` (${connections.length})` : ''}
            </button>
            <span className="flex items-center gap-2">
              <i aria-hidden className="w-6 border-t-2 border-dashed border-white" />
              People to meet
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Story ───────────────────────────────────────────────────────────────────

interface Chapter {
  id: string;
  when: string;
  title: string;
  text: string;
  people: Met['person'][];
  end?: React.ReactNode;
}
const dayOf = (iso: string) => {
  const d = new Date(iso);
  const days = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  return days <= 0
    ? 'Today'
    : days === 1
      ? 'Yesterday'
      : d.toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'long',
          ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
        });
};
const names = (list: Met['person'][]) =>
  list.length > 3
    ? `${list
        .slice(0, 2)
        .map((p) => first(p.displayName))
        .join(', ')} and ${list.length - 2} more`
    : inWords(list.map((p) => (list.length === 1 ? p.displayName : first(p.displayName))));

export function StoryHome({
  onMessage,
  requests,
  onRequests,
  onConnections,
  onGroup,
}: {
  onMessage: OnMessage;
  requests: Requests | undefined;
  onRequests: () => void;
  onConnections: () => void;
  onGroup: (g: PeopleGroup) => void;
}) {
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { data: mine } = useNet<RichProfile>(me ? `/v1/profiles/${me.userId}` : null, ['profile']);
  const { data: connections, loading } = useNet<Connection[]>('/v1/network/connections', [
    'connections',
  ]);
  const { shelves } = useToMeet();
  const style = usePersonStyle();
  const [shown, setShown] = React.useState(8);
  const waiting = requests?.incoming ?? [];
  const go = (label: string, run: () => void, main = false, testId?: string) => (
    <Button
      size="sm"
      className={cn('h-10 rounded-xl px-4 font-bold', !main && QUIET)}
      onClick={run}
      data-testid={testId}
    >
      {label}
    </Button>
  );
  const days = new Map<string, Connection[]>();
  for (const c of [...(connections ?? [])].sort((a, b) =>
    b.connectedAt.localeCompare(a.connectedAt),
  ))
    days.set(dayOf(c.connectedAt), [...(days.get(dayOf(c.connectedAt)) ?? []), c]);
  const grown = [...days].map(([when, list], i, all): Chapter => {
    const people = list.map((c) => c.person);
    return {
      id: `c-${people[0]!.userId}`,
      when,
      title: `You and ${names(people)} connected`,
      text:
        i === all.length - 1
          ? 'Where your network began'
          : people.length === 1
            ? headlineOf(people[0]!) || `@${people[0]!.handle}`
            : `${people.length} new connections in one day`,
      people,
      end:
        people.length === 1 ? (
          <MainAction
            person={people[0]!}
            relation={CONNECTED}
            onMessage={onMessage}
            className={cn(QUIET, 'h-10 rounded-xl px-4 font-bold')}
          />
        ) : (
          go('See them', onConnections)
        ),
    };
  });
  const found = shelves?.interests.length ? shelves.interests : (shelves?.new ?? []);
  const alike = !!shelves?.interests.length;
  const chapters: Chapter[] = [
    ...(waiting.length
      ? [
          {
            id: 'waiting',
            when: 'Now',
            title: `${waiting.length} ${waiting.length === 1 ? 'person asks' : 'people ask'} to connect`,
            text: `${names(waiting.map((r) => r.person))} ${waiting.length === 1 ? 'is' : 'are'} waiting for you`,
            people: waiting.map((r) => r.person),
            end: go('Review', onRequests, true, 'requests-waiting'),
          },
        ]
      : []),
    ...(found.length
      ? [
          {
            id: 'found',
            when: 'Next',
            title: alike ? 'People who like what you like' : 'New people to say hello to',
            text: names(found.map((i) => i.person)),
            people: found.map((i) => i.person),
            end: go('See them', () => onGroup(alike ? 'interests' : 'new'), !waiting.length),
          },
        ]
      : []),
    ...grown.slice(0, shown),
    ...(mine?.joinedAt && shown >= grown.length
      ? [
          {
            id: 'joined',
            when: dayOf(mine.joinedAt),
            title: 'You joined the Network',
            text: 'The first page of your story',
            people: me ? [me] : [],
          },
        ]
      : []),
  ];
  const n = connections?.length ?? 0;
  if (!connections && loading)
    return (
      <div
        role="status"
        aria-label="Loading your story"
        className="story-stage flex flex-col gap-4 rounded-[2rem] p-4 @2xl:p-8"
      >
        <Skeleton className="h-10 w-64 max-w-full rounded-full" />
        {[0, 1, 2].map((i) => (
          <Skeleton
            key={i}
            className={cn('h-24 w-full rounded-3xl @3xl:w-[46%]', i % 2 && 'ms-auto')}
          />
        ))}
      </div>
    );
  return (
    <section
      aria-label="Your story"
      data-testid="story"
      className="story-stage flex flex-col gap-5 rounded-[2rem] p-4 @2xl:p-8"
    >
      <div className="px-1">
        <h2 className="font-display text-display font-extrabold leading-tight text-text">
          Your story so far
        </h2>
        <p className="text-label font-normal text-text-muted">
          {n
            ? `${n.toLocaleString()} ${n === 1 ? 'connection' : 'connections'}${waiting.length ? `, ${waiting.length} waiting` : ''}`
            : 'Your first connection starts it.'}
        </p>
      </div>
      {chapters.length ? (
        <ol className="relative flex flex-col gap-3.5 before:absolute before:inset-y-3 before:start-[7px] before:w-[5px] before:rounded-full before:bg-linear-to-b before:from-[#ff8a3d] before:via-[#e0428c] before:to-[#5a4cf0] @3xl:gap-0 @3xl:before:start-1/2 @3xl:before:-ms-[2.5px]">
          {chapters.map((c, i) => (
            <li
              key={c.id}
              style={c.people[0] ? style(c.people[0].userId) : undefined}
              className={cn(
                'relative animate-[net-rise_420ms_ease-out_backwards] ps-9 motion-reduce:animate-none @3xl:w-[calc(50%-2.25rem)] @3xl:ps-0',
                i % 2 && '@3xl:ms-auto',
                // Neighbours stand on different sides, so they can share a little height.
                i > 0 && '@3xl:-mt-6',
              )}
            >
              <i
                aria-hidden
                className={cn(
                  'absolute start-0 top-0.5 size-[19px] rounded-full border-[5px] border-(--id-mid,#e0428c) bg-white @3xl:top-12',
                  i % 2 ? '@3xl:-start-[2.85rem]' : '@3xl:-end-[2.85rem] @3xl:start-auto',
                )}
              />
              <p className="mb-1.5 text-label font-bold text-accent">{c.when}</p>
              <article className="relative flex flex-wrap items-center gap-x-3.5 gap-y-2.5 overflow-hidden rounded-3xl border border-border bg-surface p-4 pt-5 shadow-[0_18px_34px_-26px_#0b1030] before:absolute before:inset-x-0 before:top-0 before:h-1.5 before:bg-(image:--p-button)">
                <span className="flex shrink-0 -space-x-4 rtl:space-x-reverse" aria-hidden>
                  {c.people.slice(0, 3).map((p) => (
                    <Face
                      key={p.userId}
                      person={p}
                      presence={false}
                      className="size-14 ring-[3px] ring-surface"
                    />
                  ))}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <h3 className="line-clamp-2 break-words font-display text-body font-bold leading-snug text-(--p-ink)">
                    {c.title}
                  </h3>
                  <p className="truncate text-meta text-text-muted">{c.text}</p>
                </div>
                {c.end}
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <NobodyHere
          title="Your story starts here"
          description="Connect with somebody below, and this page begins to grow."
        />
      )}
      {grown.length > shown ? (
        <Button
          variant="secondary"
          className="h-11 self-center rounded-full px-6"
          onClick={() => setShown((x) => x + 12)}
        >
          Show earlier days
        </Button>
      ) : null}
    </section>
  );
}
