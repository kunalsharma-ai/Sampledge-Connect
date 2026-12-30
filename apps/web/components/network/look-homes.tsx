'use client';
import * as React from 'react';
import { Shuffle } from 'lucide-react';
import type {
  Connection,
  ConnectPeoplePage,
  MyNetworkProfile,
  PeopleGroup,
  PeopleShelves,
  Relationship,
  RichProfile,
} from '@sampledge/contracts';
import { Button, Skeleton, StateView, cn } from '@sampledge/ui';
import { useNet, useNetworkConfig } from '@/lib/network';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction } from './connect';
import { Face, NextPerson } from './look';
import {
  FaceButton,
  NameButton,
  QUIET,
  inWords,
  useShared,
  useWide,
  type Met,
  type OnMessage,
} from './look-lists';
import { CONNECTED, type Requests } from './my-network';
import { DismissButton, JobsLink, MutualButton, Place, headlineOf, openRing } from './person-card';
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
          className="grid gap-5 overflow-hidden rounded-3xl bg-accent-soft p-4 @2xl:grid-cols-[minmax(0,1fr)_clamp(240px,32%,340px)] @2xl:items-center @2xl:gap-8 @2xl:p-6 @2xl:ps-9"
        >
          <div className="order-2 flex min-w-0 flex-col items-start @2xl:order-1">
            <div className="flex w-full items-center gap-1">
              <h2 className="min-w-0 flex-1 truncate text-body font-bold text-accent">
                Meet someone new
              </h2>
              {suggestions.data?.some((s) => s.person.userId === m.person.userId) ? (
                <DismissButton
                  name={m.person.displayName}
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
              className="w-full min-w-0 animate-[sc-fade-in_260ms_ease-out] motion-reduce:animate-none"
            >
              <p className="line-clamp-2 break-words font-display text-[clamp(2.25rem,6.5cqi,4rem)] font-extrabold leading-[1.05] tracking-tight text-text">
                {m.person.displayName}
                <BlueTick userId={m.person.userId} />
              </p>
              <p className="mt-2 line-clamp-2 break-words text-body text-text-muted">
                {headlineOf(m.person, m.card) || `@${m.person.handle}`}
              </p>
              <Place card={m.card} className="mt-1.5" />
              {/* Once: the reason of a suggestion is often the same number of people. */}
              {both.length || !m.relation.mutualConnections ? (
                <p className="mt-3 line-clamp-2 text-body font-semibold text-text">
                  {both.length ? `You both like ${inWords(both.slice(0, 3))}.` : m.reason}
                </p>
              ) : null}
              {m.relation.mutualConnections ? (
                <p
                  className={
                    both.length
                      ? 'mt-0.5 text-label text-text-muted'
                      : 'mt-3 text-body font-semibold text-text'
                  }
                >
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
                variant="outline"
                className="h-13 rounded-full border-transparent bg-surface px-6 text-body font-bold @max-2xl:flex-1"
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
              strong
              className="w-full animate-[sc-fade-in_260ms_ease-out] motion-reduce:animate-none"
              face="h-56 w-full rounded-2xl text-[4.5rem] font-extrabold @2xl:aspect-[6/5] @2xl:h-auto [&>span:last-child:not(:first-child)]:bottom-3 [&>span:last-child:not(:first-child)]:right-3"
            />
            {stage.length > 1 ? (
              <NextPerson
                next={stage[(i + 1) % stage.length]!.person}
                place={`${((i + 1) % stage.length) + 1} of ${stage.length}`}
                onBack={() => move(-1)}
                onNext={() => move(1)}
                className="mt-3"
                testId="spotlight-next"
              />
            ) : null}
          </div>
        </section>
      ) : loading ? (
        <Skeleton className="h-72 w-full rounded-3xl" />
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
                  className="size-[72px] text-h2 ring-[3px] ring-accent ring-offset-2 ring-offset-surface"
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
                <Face person={p} className="size-[72px] text-h2" />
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

const INNER = 4;
/** Places on an ellipse around the middle, in percent of the area. */
const around = (n: number, rx: number, ry: number, start: number) =>
  Array.from({ length: n }, (_, k) => {
    const a = ((k / n) * 360 + start) * (Math.PI / 180);
    return { left: `${50 + rx * Math.cos(a)}%`, top: `${50 + ry * Math.sin(a)}%` };
  });
/** The people of one page, going round when the pages are through. */
const turn = <T,>(list: T[], size: number, page: number): T[] => {
  if (list.length <= size) return list;
  const pages = Math.ceil(list.length / size);
  return list.slice((page % pages) * size, ((page % pages) + 1) * size);
};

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
  const [ref, wide] = useWide<HTMLDivElement>(760);
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { data: connections } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const { people, loading } = useToMeet();
  const [page, setPage] = React.useState(0);
  const [who, setWho] = React.useState<string | null>(null);
  const inner = turn(connections ?? [], INNER, page);
  const outer = turn(people, wide ? 10 : 6, page);
  const nodes: (Met & { near: boolean; at: { left: string; top: string } })[] = [
    ...around(inner.length, wide ? 17 : 25, wide ? 25 : 22, wide ? 45 : 0).map((at, i) => ({
      person: inner[i]!.person,
      relation: CONNECTED as Relationship,
      reason: 'You are connected',
      near: true,
      at,
    })),
    ...around(outer.length, wide ? 41 : 40, 39, -90).map((at, i) => ({
      ...outer[i]!,
      near: false,
      at,
    })),
  ];
  const picked =
    nodes.find((n) => n.person.userId === who) ?? nodes.find((n) => !n.near) ?? nodes[0];
  const waiting = requests?.incoming.length ?? 0;
  const pages = Math.max(
    Math.ceil((connections?.length ?? 0) / INNER),
    Math.ceil(people.length / (wide ? 10 : 6)),
  );
  const node = 'absolute z-[1] -translate-x-1/2 text-center';
  const label =
    'mt-1 inline-block max-w-full truncate rounded-md bg-surface/90 px-1.5 text-meta font-bold text-text';
  return (
    <section ref={ref} aria-label="Your orbit" data-testid="orbit" className="flex flex-col gap-3">
      <div
        className={cn(
          'relative overflow-hidden rounded-3xl bg-accent-soft',
          wide ? 'h-[540px]' : 'h-[486px]',
        )}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-0 size-full fill-none stroke-accent/50 stroke-[1.5] [&_*]:[vector-effect:non-scaling-stroke]"
        >
          <ellipse cx="50" cy="50" rx={wide ? 17 : 25} ry={wide ? 25 : 22} />
          <ellipse cx="50" cy="50" rx={wide ? 41 : 40} ry="39" strokeDasharray="3 6" />
          {nodes
            .filter((n) => n.near)
            .map((n) => (
              <line
                key={n.person.userId}
                x1="50"
                y1="50"
                x2={parseFloat(n.at.left)}
                y2={parseFloat(n.at.top)}
              />
            ))}
        </svg>
        {me ? (
          <div
            className={cn(node, 'left-1/2 top-1/2', wide ? '-mt-[50px] w-28' : '-mt-[34px] w-20')}
          >
            <Face
              person={me}
              presence={false}
              className={cn(
                'mx-auto ring-[5px] ring-accent',
                wide ? 'size-[100px] text-h1' : 'size-[62px] text-body',
              )}
            />
            <span className={label}>You</span>
          </div>
        ) : null}
        {wide === null
          ? null
          : nodes.map((n, k) => (
              <button
                key={n.person.userId}
                type="button"
                aria-pressed={picked === n}
                onClick={() => setWho(n.person.userId)}
                style={{ ...n.at, animationDelay: `${k * 35}ms` }}
                className={cn(
                  node,
                  'animate-[sc-pop-in_260ms_ease-out_backwards] rounded-2xl transition-[scale] hover:z-[2] hover:scale-105 motion-reduce:animate-none motion-reduce:hover:scale-100',
                  wide ? '-mt-8 w-[92px]' : '-mt-[26px] w-[68px]',
                  openRing,
                )}
              >
                <span className="sr-only">
                  {`${n.person.displayName}, ${n.near ? 'your connection' : 'someone to meet'}`}
                </span>
                <Face
                  person={n.person}
                  presence={false}
                  className={cn(
                    'mx-auto',
                    wide ? 'size-16 text-h3' : 'size-12 text-label',
                    n.near && 'ring-[3px] ring-accent',
                    picked === n && 'ring-[3px] ring-accent ring-offset-[3px] ring-offset-surface',
                  )}
                />
                <span aria-hidden className={label}>
                  {first(n.person.displayName)}
                </span>
              </button>
            ))}
        {!nodes.length && !loading ? (
          <p className="absolute inset-x-6 bottom-8 text-center text-label font-normal text-text-muted">
            Connect with somebody below, and they take their place around you.
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-meta text-text-muted">
        <button
          type="button"
          onClick={onConnections}
          className={cn(
            'flex items-center gap-2 rounded hover:text-text hover:underline',
            openRing,
          )}
        >
          <i aria-hidden className="w-6 border-t-2 border-accent" />
          Your connections{connections?.length ? ` (${connections.length})` : ''}
        </button>
        <span className="flex items-center gap-2">
          <i aria-hidden className="w-6 border-t-2 border-dashed border-accent" />
          People to meet
        </span>
        <span className="ms-auto flex flex-wrap gap-2">
          {waiting ? (
            <Button
              size="sm"
              className="h-9 rounded-full font-bold"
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
              className="h-9 rounded-full"
              onClick={() => {
                setPage((p) => p + 1);
                setWho(null);
              }}
              data-testid="orbit-others"
            >
              <Shuffle /> Other people
            </Button>
          ) : null}
        </span>
      </div>
      {picked ? (
        <div
          key={picked.person.userId}
          className="flex animate-[sc-fade-in_180ms_ease-out] items-center gap-3.5 rounded-2xl border border-border bg-surface p-3 motion-reduce:animate-none"
          data-testid="orbit-picked"
        >
          <FaceButton person={picked.person} face="size-16 rounded-2xl text-h3" />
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
          <MainAction
            person={picked.person}
            relation={picked.relation}
            onMessage={onMessage}
            size="md"
            className="h-11 rounded-xl px-4 font-bold"
          />
        </div>
      ) : null}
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
  if (!connections && loading) return <Skeleton className="h-80 w-full rounded-3xl" />;
  return (
    <section aria-label="Your story" data-testid="story" className="flex flex-col gap-4">
      <div className="px-1">
        <h2 className="font-display text-h1 font-extrabold text-text">Your story so far</h2>
        <p className="text-label font-normal text-text-muted">
          {n
            ? `${n.toLocaleString()} ${n === 1 ? 'connection' : 'connections'}${waiting.length ? `, ${waiting.length} waiting` : ''}`
            : 'Your first connection starts it.'}
        </p>
      </div>
      {chapters.length ? (
        <ol className="relative flex flex-col gap-3.5 before:absolute before:inset-y-3 before:start-2 before:w-[3px] before:rounded-full before:bg-accent/35 @3xl:gap-0 @3xl:before:start-1/2 @3xl:before:-ms-[1.5px]">
          {chapters.map((c, i) => (
            <li
              key={c.id}
              className={cn(
                'relative ps-9 @3xl:w-[calc(50%-2.25rem)] @3xl:ps-0',
                i % 2 && '@3xl:ms-auto',
                // Neighbours stand on different sides, so they can share a little height.
                i > 0 && '@3xl:-mt-6',
              )}
            >
              <i
                aria-hidden
                className={cn(
                  'absolute start-0 top-0.5 size-[19px] rounded-full border-[5px] border-accent bg-surface @3xl:top-12',
                  i % 2 ? '@3xl:-start-[2.85rem]' : '@3xl:-end-[2.85rem] @3xl:start-auto',
                )}
              />
              <p className="mb-1.5 text-meta font-bold text-accent">{c.when}</p>
              <article className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-2xl border border-border bg-surface p-3.5">
                <span className="flex shrink-0 -space-x-4 rtl:space-x-reverse" aria-hidden>
                  {c.people.slice(0, 3).map((p) => (
                    <Face
                      key={p.userId}
                      person={p}
                      presence={false}
                      className="size-12 text-label ring-[3px] ring-surface"
                    />
                  ))}
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <h3 className="line-clamp-2 break-words font-display text-label font-extrabold text-text">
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
        <StateView
          state="empty"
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
