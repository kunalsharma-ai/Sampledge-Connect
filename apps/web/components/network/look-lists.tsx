'use client';
import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import type {
  DiscoverCard,
  MyNetworkProfile,
  NetworkPerson,
  NetworkProfile,
  Relationship,
  RichProfile,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, cn } from '@sampledge/ui';
import { useNet } from '@/lib/network';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import { AttributeTags, StatusBadge } from '../profile/status-badge';
import { MainAction } from './connect';
import { SHEET } from './filters';
import { Face, NextPerson } from './look';
import {
  Common,
  FollowIcon,
  JobsLink,
  MoreActions,
  MutualButton,
  PersonTile,
  Place,
  TILES,
  headlineOf,
  openRing,
} from './person-card';

/** How the list of people looks in each look (docs/discovery.md → Looks). */

export type OnMessage = ((id: string) => void) | null;
export interface Met {
  person: NetworkPerson;
  relation: Relationship;
  card?: DiscoverCard;
  /** Why they are suggested, in words. */
  reason?: string | null;
}
export interface ListProps {
  items: Met[];
  onMessage: OnMessage;
}

/** Whether the element has at least this much room (a panel is narrower than its window). */
export function useWide<T extends HTMLElement>(min: number) {
  const ref = React.useRef<T>(null);
  const [wide, setWide] = React.useState<boolean | null>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= min);
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [min]);
  return [ref, wide] as const;
}

/** What you and somebody both like, from both profiles. */
export function useShared() {
  const { data: me } = useNet<MyNetworkProfile>('/v1/network/me', ['profile']);
  const { data: mine } = useNet<RichProfile>(me ? `/v1/profiles/${me.userId}` : null, ['profile']);
  return React.useMemo(() => {
    const has = new Set(
      [
        ...(me?.look?.topics ?? []),
        ...(mine?.sections?.interests ?? []),
        ...(mine?.sections?.skills ?? []),
      ].map((x) => x.toLowerCase()),
    );
    return (card?: DiscoverCard) => [
      ...new Set(
        [...(card?.interests ?? []), ...(card?.skills ?? [])].filter((x) =>
          has.has(x.toLowerCase()),
        ),
      ),
    ];
  }, [me, mine]);
}
/** "Design and Travel", "Design, Travel and Music". */
export const inWords = (list: string[]) =>
  list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

/** A quiet button in the look's colour, for lists where every row has one. */
export const QUIET =
  'border border-accent/45 bg-transparent text-accent shadow-none hover:translate-y-0 hover:border-accent hover:bg-accent-soft hover:shadow-none';
/** The same as a small round or square button. */
export const QUIET_ICON =
  'size-11 rounded-xl border-0 bg-accent-soft text-accent shadow-none hover:translate-y-0 hover:bg-accent hover:text-accent-fg hover:shadow-none';

export function NameButton({ person, className }: { person: NetworkPerson; className?: string }) {
  const { openProfile } = useProfileViewer();
  return (
    <button
      type="button"
      onClick={() => openProfile(person.userId)}
      className={cn(
        'block max-w-full truncate rounded text-start font-display text-h3 font-bold leading-snug text-text hover:underline',
        openRing,
        className,
      )}
    >
      {person.displayName}
      <BlueTick userId={person.userId} />
    </button>
  );
}
/** The photo opens the profile too; the name beside it is the one that is read out. */
export function FaceButton({
  person,
  className,
  face,
  strong,
}: {
  person: NetworkPerson;
  className?: string;
  face?: string;
  strong?: boolean;
}) {
  const { openProfile } = useProfileViewer();
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden
      onClick={() => openProfile(person.userId)}
      className={cn('block shrink-0', className)}
    >
      <Face person={person} className={face} strong={strong} />
    </button>
  );
}
const workOf = (m: Met) => headlineOf(m.person, m.card) || `@${m.person.handle}`;
const commonOf = (m: Met) => m.reason ?? m.card?.interests?.[0] ?? m.card?.skills?.[0];

/** Spotlight, Orbit, World and Story: a face, who it is, and one button. */
export function RowCards({ items, onMessage }: ListProps) {
  return (
    <ul className="grid grid-cols-1 gap-x-3 @2xl:grid-cols-2 @2xl:gap-3 @5xl:grid-cols-3">
      {items.map((m) => (
        <li key={m.person.userId} className="min-w-0">
          <article
            aria-label={m.person.displayName}
            data-testid="connect-person"
            className="flex h-full min-w-0 items-center gap-3 py-2 @2xl:rounded-2xl @2xl:border @2xl:border-border @2xl:bg-surface @2xl:p-3 @2xl:transition-colors @2xl:hover:border-border-strong"
          >
            <FaceButton person={m.person} face="size-[72px] rounded-2xl text-h2 @2xl:size-[84px]" />
            <div className="min-w-0 flex-1">
              <NameButton person={m.person} />
              <p className="truncate text-meta text-text-muted">{workOf(m)}</p>
              <Place card={m.card} className="mt-0.5" />
              {m.card?.openJobs ? (
                <span className="mt-1 block">
                  <JobsLink person={m.person} card={m.card} />
                </span>
              ) : (
                <Common
                  person={m.person}
                  relation={m.relation}
                  reason={commonOf(m)}
                  className="mt-0.5"
                />
              )}
            </div>
            <div className="flex shrink-0 flex-col items-center">
              <MainAction
                person={m.person}
                relation={m.relation}
                onMessage={onMessage}
                iconOnly
                iconClass={QUIET_ICON}
              />
              <MoreActions person={m.person} relation={m.relation} className="size-7" />
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/** Gallery: the photo is the card. */
export function PhotoCards({ items, onMessage }: ListProps) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 @xl:grid-cols-3 @xl:gap-x-4 @3xl:grid-cols-4 @5xl:grid-cols-5 @5xl:gap-x-5 @5xl:gap-y-7 @7xl:grid-cols-6 @min-[100rem]:grid-cols-7">
      {items.map((m) => (
        <li key={m.person.userId} className="min-w-0">
          <article
            aria-label={m.person.displayName}
            data-testid="connect-person"
            className="group flex h-full min-w-0 flex-col"
          >
            <span className="block overflow-hidden rounded-2xl">
              <FaceButton
                person={m.person}
                className="w-full"
                face="aspect-square h-auto w-full rounded-2xl text-[2.75rem] font-extrabold transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 [&>span:last-child:not(:first-child)]:bottom-2.5 [&>span:last-child:not(:first-child)]:right-2.5"
              />
            </span>
            <div className="mt-2 flex min-w-0 items-start gap-1">
              <div className="min-w-0 flex-1">
                <NameButton person={m.person} />
                <p className="truncate text-meta text-text-muted">{workOf(m)}</p>
                <Place card={m.card} className="mt-0.5" />
              </div>
              <MoreActions person={m.person} relation={m.relation} className="-me-1.5" />
            </div>
            {m.card?.openJobs ? (
              <span className="mt-1">
                <JobsLink person={m.person} card={m.card} />
              </span>
            ) : null}
            <Common person={m.person} relation={m.relation} reason={commonOf(m)} className="mt-1" />
            <div className="mt-auto pt-2">
              <MainAction
                person={m.person}
                relation={m.relation}
                onMessage={onMessage}
                className={cn(QUIET, 'h-10 w-full rounded-xl font-bold')}
              />
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/** Classic: a round photo, a name and a button under each other. */
export function ClassicTiles({ items, onMessage }: ListProps) {
  return (
    <ul className={TILES}>
      {items.map((m) => (
        <li key={m.person.userId} className="min-w-0">
          <PersonTile {...m} onMessage={onMessage} />
        </li>
      ))}
    </ul>
  );
}

const COLUMNS =
  '@3xl:grid-cols-[40px_minmax(0,1.1fr)_minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_7.5rem_32px]';
/** Quick List: one line for a person, so a screen holds as many as it can. */
export function QuickRows({
  items,
  onMessage,
  letterOf,
}: ListProps & { letterOf: ((name: string) => string) | null }) {
  return (
    <div className="@3xl:rounded-2xl @3xl:border @3xl:border-border @3xl:bg-surface @3xl:p-2">
      <div
        aria-hidden
        className={cn(
          'hidden gap-x-3.5 border-b border-border px-2.5 pb-2 pt-1 text-meta font-semibold text-text-muted @3xl:grid',
          COLUMNS,
        )}
      >
        <span className="col-span-2">Name</span>
        <span>Work</span>
        <span>Place</span>
        <span>In common</span>
      </div>
      <ul aria-label="People" className="divide-y divide-border">
        {items.map((m, i) => {
          const head = letterOf?.(m.person.displayName) ?? '';
          const before = items[i - 1];
          const starts = head && (!before || letterOf?.(before.person.displayName) !== head);
          return (
            <React.Fragment key={m.person.userId}>
              {starts ? (
                <li className="bg-surface-sunken px-2.5 py-1 text-meta font-bold text-text-muted">
                  {head}
                </li>
              ) : null}
              <li
                aria-label={m.person.displayName}
                data-testid="connect-person"
                className={cn(
                  'grid grid-cols-[40px_minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5 @3xl:gap-x-3.5 @3xl:px-2.5 @3xl:hover:bg-surface-sunken',
                  COLUMNS,
                )}
              >
                <FaceButton person={m.person} face="size-10 text-meta" />
                <div className="min-w-0">
                  <NameButton person={m.person} className="text-body" />
                  <p className="truncate text-meta text-text-muted @3xl:hidden">
                    {[workOf(m), m.card?.city || m.card?.region].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className="hidden truncate text-meta text-text-muted @3xl:block">{workOf(m)}</p>
                <span className="hidden min-w-0 @3xl:block">
                  <Place card={m.card} />
                </span>
                <span className="hidden min-w-0 @3xl:block">
                  {m.card?.openJobs ? (
                    <JobsLink person={m.person} card={m.card} />
                  ) : (
                    <Common person={m.person} relation={m.relation} reason={commonOf(m)} />
                  )}
                </span>
                <span className="flex min-w-0 justify-end">
                  <MainAction
                    person={m.person}
                    relation={m.relation}
                    onMessage={onMessage}
                    className="h-11 rounded-lg border-0 bg-transparent px-2 font-bold text-accent shadow-none hover:translate-y-0 hover:bg-accent-soft hover:shadow-none @3xl:h-9 [&>svg]:hidden"
                  />
                </span>
                <MoreActions person={m.person} relation={m.relation} />
              </li>
            </React.Fragment>
          );
        })}
      </ul>
    </div>
  );
}

// ─── Side by Side ────────────────────────────────────────────────────────────

const Fact = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="min-w-0 rounded-2xl bg-surface-sunken px-3.5 py-3">
    <p className="text-meta text-text-muted">{title}</p>
    <div className="mt-0.5 text-label font-semibold text-text">{children}</div>
  </div>
);

/** One person with room for everything they show, beside the list or in a sheet. */
function Detail({
  met: m,
  others,
  onPick,
  onMessage,
}: {
  met: Met;
  others: Met[];
  onPick: (m: Met) => void;
  onMessage: OnMessage;
}) {
  const { openProfile } = useProfileViewer();
  const shared = useShared()(m.card);
  const { data } = useNet<{ profile: NetworkProfile }>(`/v1/network/people/${m.person.userId}`, [
    'connections',
    'follows',
    'requests',
    'blocks',
  ]);
  const first = m.person.displayName.split(' ')[0] ?? m.person.displayName;
  const likes = new Set(m.card?.interests ?? []);
  const alike = others
    .filter((o) => o.person.userId !== m.person.userId)
    .filter((o) => o.card?.interests?.some((x) => likes.has(x)))
    .slice(0, 4);
  return (
    <div className="@container min-w-0" data-testid="split-detail">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <Face
          person={m.person}
          className="size-24 rounded-3xl text-display @lg:size-40 @lg:rounded-[2rem]"
        />
        <div className="min-w-0 flex-1 basis-44">
          <h2 className="line-clamp-2 break-words font-display text-h1 font-extrabold leading-tight text-text @lg:text-display">
            {m.person.displayName}
            <BlueTick userId={m.person.userId} />
          </h2>
          <p className="mt-1 line-clamp-2 break-words text-body text-text-muted">{workOf(m)}</p>
          <Place card={m.card} className="mt-1.5" />
          {m.card?.badge ? (
            <span className="mt-2 block">
              <StatusBadge badge={m.card.badge} small />
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <MainAction
          person={m.person}
          relation={m.relation}
          onMessage={onMessage}
          size="md"
          className="h-11 min-w-36 rounded-xl px-5 font-bold"
        />
        <Button
          variant="secondary"
          className="h-11 rounded-xl px-4"
          onClick={() => openProfile(m.person.userId)}
        >
          View profile
        </Button>
        {m.relation.connection !== 'connected' ? (
          <FollowIcon person={m.person} relation={m.relation} className="size-11 rounded-xl" />
        ) : null}
        <MoreActions person={m.person} relation={m.relation} className="size-11" size="icon" />
      </div>
      {m.card?.openJobs ? (
        <div className="mt-3">
          <JobsLink person={m.person} card={m.card} />
        </div>
      ) : null}
      {m.card?.attributes?.length ? (
        <div className="mt-4">
          <AttributeTags items={m.card.attributes} max={3} />
        </div>
      ) : null}
      {shared.length || m.relation.mutualConnections ? (
        <div className="mt-5 grid gap-3 @md:grid-cols-2">
          {shared.length ? <Fact title="You both like">{inWords(shared.slice(0, 4))}</Fact> : null}
          {m.relation.mutualConnections ? (
            <Fact title="You both know">
              <MutualButton person={m.person} count={m.relation.mutualConnections} />
            </Fact>
          ) : null}
        </div>
      ) : null}
      {data?.profile?.bio ? (
        <>
          <h3 className="mt-6 font-display text-body font-extrabold text-text">About</h3>
          <p className="mt-1 max-w-[60ch] whitespace-pre-wrap break-words text-body text-text-muted">
            {data.profile.bio}
          </p>
        </>
      ) : null}
      {m.card?.skills.length ? (
        <>
          <h3 className="mt-6 font-display text-body font-extrabold text-text">Skills</h3>
          <p className="mt-1 break-words text-body text-text-muted">{m.card.skills.join(', ')}</p>
        </>
      ) : null}
      {m.card?.interests?.length ? (
        <>
          <h3 className="mt-6 font-display text-body font-extrabold text-text">Interests</h3>
          <p className="mt-1 break-words text-body text-text-muted">
            {m.card.interests.join(', ')}
          </p>
        </>
      ) : null}
      {alike.length ? (
        <>
          <h3 className="mt-6 font-display text-body font-extrabold text-text">
            More like {first}
          </h3>
          <ul className="mt-2.5 grid grid-cols-2 gap-3 @md:grid-cols-4">
            {alike.map((o) => (
              <li key={o.person.userId} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onPick(o)}
                  className={cn('block w-full rounded-2xl text-start', openRing)}
                >
                  <Face
                    person={o.person}
                    className="aspect-square h-auto w-full rounded-2xl text-h1"
                  />
                  <span className="mt-1.5 block truncate text-meta font-semibold text-text">
                    {o.person.displayName}
                  </span>
                  <span className="block truncate text-meta text-text-muted">{workOf(o)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Side by Side: the list, and the person you tapped next to it (from below on a phone). */
export function SplitList({ items, onMessage, foot }: ListProps & { foot: React.ReactNode }) {
  const [ref, wide] = useWide<HTMLDivElement>(820);
  const [picked, setPicked] = React.useState<Met | null>(null);
  const pane = React.useRef<HTMLDivElement>(null);
  const pick = (m: Met | null) => {
    setPicked(m);
    pane.current?.scrollTo({ top: 0 });
  };
  // The list may have been loaded again without them (a connection was removed): keep showing them.
  const fresh = picked && (items.find((m) => m.person.userId === picked.person.userId) ?? picked);
  const shown = fresh ?? (wide ? items[0] : null);
  return (
    <div
      ref={ref}
      className={cn(wide && 'grid grid-cols-[minmax(0,43fr)_minmax(0,57fr)] items-start gap-6')}
    >
      <div className="min-w-0">
        <ul aria-label="People" className="flex flex-col gap-0.5">
          {items.map((m) => {
            const on = wide && shown?.person.userId === m.person.userId;
            return (
              <li
                key={m.person.userId}
                aria-label={m.person.displayName}
                data-testid="connect-person"
                className={cn(
                  'relative flex items-center gap-3 rounded-2xl p-2 transition-colors @2xl:p-2.5',
                  on ? 'bg-accent-soft' : 'hover:bg-surface-sunken',
                )}
              >
                <Face person={m.person} className="size-[54px] text-body" />
                <div className="min-w-0 flex-1">
                  {/* The whole row opens them; the buttons at its end stay on top. */}
                  <button
                    type="button"
                    aria-pressed={wide ? !!on : undefined}
                    aria-haspopup={wide ? undefined : 'dialog'}
                    onClick={() => pick(m)}
                    className={cn(
                      'block max-w-full truncate rounded text-start font-display text-body font-extrabold leading-snug text-text after:absolute after:inset-0 after:rounded-2xl',
                      openRing,
                    )}
                  >
                    {m.person.displayName}
                    <BlueTick userId={m.person.userId} />
                  </button>
                  <p className="truncate text-meta text-text-muted">{workOf(m)}</p>
                  <Place card={m.card} className="mt-0.5" />
                </div>
                <span className="relative z-[1] flex shrink-0 items-center gap-1">
                  <MainAction
                    person={m.person}
                    relation={m.relation}
                    onMessage={onMessage}
                    iconOnly
                    iconClass={cn(QUIET_ICON, on && 'bg-surface')}
                  />
                </span>
              </li>
            );
          })}
        </ul>
        {foot}
      </div>
      {wide && shown ? (
        <div
          ref={pane}
          className="sticky top-4 max-h-[calc(100dvh-9rem)] min-w-0 overflow-y-auto rounded-3xl border border-border bg-surface p-6"
        >
          <Detail
            key={shown.person.userId}
            met={shown}
            others={items}
            onPick={pick}
            onMessage={onMessage}
          />
        </div>
      ) : null}
      {wide === false && fresh ? (
        <Dialog open onOpenChange={(o) => !o && setPicked(null)}>
          <DialogContent
            title={fresh.person.displayName}
            titleClassName="sr-only"
            className={cn(SHEET, 'net-type')}
            bodyClassName="mt-3 min-h-0 flex-1 overflow-y-auto pe-1"
          >
            <Detail
              key={fresh.person.userId}
              met={fresh}
              others={items}
              onPick={pick}
              onMessage={onMessage}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

// ─── Deck ────────────────────────────────────────────────────────────────────

/** Deck: one person on top of a stack. A button or a swipe brings the next. */
export function Deck({
  items,
  onMessage,
  more,
  busy,
}: ListProps & { more: (() => void) | null; busy: boolean }) {
  const { openProfile } = useProfileViewer();
  const share = useShared();
  const [at, setAt] = React.useState(0);
  const [drag, setDrag] = React.useState(0);
  const from = React.useRef<number | null>(null);
  // Four are always ready, also after the list started again from its first page.
  const short = at + 4 >= items.length;
  React.useEffect(() => {
    if (short && more && !busy) more();
  }, [short, more, busy]);
  const move = (by: 1 | -1) => setAt((i) => Math.min(items.length, Math.max(0, i + by)));
  const m = items[at];
  if (!m)
    return more ? (
      <Skeleton className="mx-auto h-[480px] w-full max-w-[400px] rounded-3xl" />
    ) : (
      <div className="flex flex-col items-center gap-3 rounded-3xl bg-accent-soft px-6 py-14 text-center">
        <p className="font-display text-h1 font-extrabold text-text">That was everyone</p>
        <p className="text-body text-text-muted">Go through them again, or change the filters.</p>
        <Button className="h-11 rounded-xl px-5" onClick={() => setAt(0)}>
          <RotateCcw /> Start again
        </Button>
      </div>
    );
  const both = share(m.card);
  const likes = [...(m.card?.interests ?? []), ...(m.card?.skills ?? [])].slice(0, 3);
  const next = items.slice(at + 1, at + 5);
  return (
    <div
      className="grid items-center gap-x-12 gap-y-5 overflow-hidden rounded-3xl bg-accent-soft p-4 @3xl:grid-cols-2 @3xl:px-10 @3xl:py-10"
      data-testid="deck"
    >
      <div className="relative mx-auto h-[376px] w-full max-w-[290px] @3xl:h-[500px] @3xl:max-w-[380px]">
        {[...items.slice(at, at + 3)].reverse().map((x) => {
          const k = items.indexOf(x) - at;
          return (
            <article
              key={x.person.userId}
              aria-hidden={k ? true : undefined}
              aria-label={k ? undefined : x.person.displayName}
              data-testid={k ? undefined : 'connect-person'}
              onPointerDown={(e) => {
                if (!k && e.isPrimary) from.current = e.clientX;
              }}
              onPointerMove={(e) => {
                if (k || from.current === null || !e.buttons) return void (from.current = null);
                const d = e.clientX - from.current;
                if (Math.abs(d) > 8) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag(d);
                }
              }}
              onPointerUp={() => {
                if (Math.abs(drag) > 80) move(drag < 0 ? 1 : -1);
                from.current = null;
                setDrag(0);
              }}
              onPointerCancel={() => {
                from.current = null;
                setDrag(0);
              }}
              style={k || !drag ? undefined : { transform: `translateX(${drag}px)` }}
              className={cn(
                'absolute inset-0 flex touch-pan-y select-none flex-col overflow-hidden rounded-3xl bg-surface shadow-lg duration-300 motion-reduce:transition-none',
                drag && !k ? 'transition-none' : 'transition-[transform,rotate,translate]',
                k === 1 && 'translate-x-1.5 translate-y-1.5 rotate-4 @3xl:translate-x-4',
                k === 2 && '-translate-x-1.5 translate-y-2 -rotate-4 @3xl:-translate-x-4',
              )}
            >
              <span className={cn('block min-h-0 flex-1', k && 'opacity-35')}>
                <Face
                  person={x.person}
                  strong
                  presence={!k}
                  className="pointer-events-none size-full rounded-none text-[5rem] font-extrabold [&>span:last-child:not(:first-child)]:bottom-3 [&>span:last-child:not(:first-child)]:right-3"
                />
              </span>
              <div className={cn('min-w-0 px-5 py-3.5', k && 'opacity-35')}>
                <h2 className="truncate font-display text-h1 font-extrabold text-text">
                  {x.person.displayName}
                  {k ? null : <BlueTick userId={x.person.userId} />}
                </h2>
                <p className="truncate text-label font-normal text-text-muted">{workOf(x)}</p>
                <span className="block min-h-4">
                  <Place card={x.card} className="mt-1" />
                </span>
              </div>
            </article>
          );
        })}
      </div>
      {/* Under each other on a phone, with "Next" above the card, so it is always in sight. */}
      <div className="min-w-0 @max-3xl:contents">
        <div className="min-w-0">
          <h3 className="text-label font-semibold text-text-muted">
            {both.length ? 'What you share' : likes.length ? 'What they enjoy' : 'Say hello'}
          </h3>
          <p className="mt-1 line-clamp-2 break-words font-display text-h1 font-extrabold leading-tight text-accent @3xl:text-display">
            {both.length
              ? inWords(both.slice(0, 3))
              : likes.length
                ? inWords(likes)
                : `Get to know ${m.person.displayName.split(' ')[0]}`}
          </p>
          <div className="mt-2 min-h-5 text-label font-normal text-text-muted">
            {m.relation.mutualConnections ? (
              <MutualButton person={m.person} count={m.relation.mutualConnections} />
            ) : (
              m.reason || 'Nobody in common yet'
            )}
          </div>
          {m.card?.openJobs ? (
            <div className="mt-2">
              <JobsLink person={m.person} card={m.card} />
            </div>
          ) : null}
        </div>
        <NextPerson
          next={next[0]?.person ?? null}
          onBack={at ? () => move(-1) : null}
          onNext={() => move(1)}
          className="@max-3xl:order-first @3xl:mt-5 @3xl:max-w-md"
          testId="deck-next"
        />
        <div className="flex flex-wrap items-center gap-2 @3xl:mt-3">
          <span className="flex min-w-36 @max-3xl:flex-1">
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
            className="h-13 rounded-full border-transparent bg-surface px-6 text-body font-bold @max-3xl:flex-1"
            onClick={() => openProfile(m.person.userId)}
          >
            View profile
          </Button>
          <MoreActions person={m.person} relation={m.relation} />
        </div>
        {next.length ? (
          <div className="mt-6 hidden @3xl:block">
            <h3 className="text-label font-semibold text-text-muted">Coming up</h3>
            <ul className="mt-2.5 flex gap-4">
              {next.map((x, i) => (
                <li key={x.person.userId} className="w-16 min-w-0">
                  <button
                    type="button"
                    onClick={() => setAt(at + 1 + i)}
                    className={cn('block w-full rounded-2xl text-center', openRing)}
                  >
                    <Face
                      person={x.person}
                      className="size-16 rounded-2xl text-body [&>span:first-child]:bg-surface"
                    />
                    <span className="mt-1.5 block truncate text-meta text-text">
                      {x.person.displayName.split(' ')[0]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
