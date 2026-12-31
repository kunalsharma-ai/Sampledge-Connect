'use client';
import * as React from 'react';
import { ChevronRight, RotateCcw } from 'lucide-react';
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
  ON_PICTURE,
  PersonTile,
  Place,
  TILES,
  headlineOf,
  openRing,
} from './person-card';
import { CardCover, personStage, usePersonStyle } from './person-style';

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
        'block max-w-full truncate rounded text-start font-display text-h3 font-bold leading-snug text-(--p-ink,var(--sc-color-text)) hover:underline',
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
  box,
}: {
  person: NetworkPerson;
  className?: string;
  face?: string;
  box?: boolean;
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
      <Face person={person} className={face} box={box} />
    </button>
  );
}
export const workOf = (m: Met) => headlineOf(m.person, m.card) || `@${m.person.handle}`;
const commonOf = (m: Met) => m.reason ?? m.card?.interests?.[0] ?? m.card?.skills?.[0];

/** What they enjoy and do as small coloured words, what you share first. */
export function Likes({
  card,
  shared = [],
  max = 3,
  className,
}: {
  card?: DiscoverCard;
  shared?: string[];
  max?: number;
  className?: string;
}) {
  const list = [...new Set([...shared, ...(card?.interests ?? []), ...(card?.skills ?? [])])].slice(
    0,
    max,
  );
  if (!list.length) return null;
  return (
    <ul className={cn('flex min-w-0 flex-wrap gap-1.5', className)}>
      {list.map((x) => (
        <li
          key={x}
          className="max-w-full truncate rounded-full bg-accent-soft px-2.5 py-0.5 text-meta font-medium text-(--p-ink)"
        >
          {x}
        </li>
      ))}
    </ul>
  );
}

/** Spotlight, Orbit, World and Story: a face, who it is, and one button. */
export function RowCards({ items, onMessage }: ListProps) {
  const style = usePersonStyle();
  return (
    <ul className="grid grid-cols-1 gap-2.5 @2xl:grid-cols-2 @2xl:gap-3 @5xl:grid-cols-3">
      {items.map((m) => (
        <li key={m.person.userId} className="min-w-0">
          <article
            aria-label={m.person.displayName}
            data-testid="connect-person"
            style={style(m.person.userId)}
            className="person-row flex h-full min-w-0 items-center gap-3 rounded-3xl border border-border p-2.5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-md motion-reduce:hover:translate-y-0 @2xl:p-3"
          >
            <FaceButton person={m.person} box face="size-[76px] rounded-2xl @2xl:size-[88px]" />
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
            <div className="flex shrink-0 flex-col items-center gap-0.5">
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

/** Gallery: the photo is the card, in sizes that change like the pages of a magazine. */
export function PhotoCards({ items, onMessage }: ListProps) {
  // The last ones stay small, so the page ends without holes.
  const span = (i: number) =>
    i > items.length - 9 ? '' : i % 13 === 0 ? 'row-span-2' : i % 13 === 7 ? 'col-span-2' : '';
  return (
    <ul className="grid auto-rows-[15.5rem] grid-flow-row-dense grid-cols-2 gap-2.5 @xl:grid-cols-3 @xl:gap-3.5 @3xl:auto-rows-[17rem] @3xl:grid-cols-4 @5xl:grid-cols-5 @7xl:grid-cols-6 @min-[100rem]:grid-cols-7">
      {items.map((m, i) => (
        <li key={m.person.userId} className={cn('min-w-0', span(i))}>
          <article
            aria-label={m.person.displayName}
            data-testid="connect-person"
            style={personStage(m.person.userId)}
            className="group relative flex h-full min-w-0 flex-col justify-end overflow-hidden rounded-3xl bg-(--id-deep) shadow-sm transition-shadow duration-300 hover:shadow-xl"
          >
            <FaceButton
              person={m.person}
              box
              className="absolute inset-0 [--face-lift:104px]"
              face="size-full rounded-none transition-transform duration-500 group-hover:scale-105 motion-reduce:group-hover:scale-100 [&>span:last-child:not(:first-child)]:bottom-auto [&>span:last-child:not(:first-child)]:right-12 [&>span:last-child:not(:first-child)]:top-[18px]"
            />
            {/* Not `end`: the small logo is at the left in every language. */}
            <div className="absolute right-2 top-2">
              <MoreActions
                person={m.person}
                relation={m.relation}
                className={cn('size-8', ON_PICTURE)}
              />
            </div>
            {/* Lets a tap through to the photo; only its own buttons catch one. */}
            <div
              className={cn(
                'pointer-events-none relative flex min-w-0 items-end gap-2 p-3 pt-10 [&_button]:pointer-events-auto',
                'bg-linear-to-t from-(--id-deep) from-65% to-transparent',
              )}
            >
              <div className="min-w-0 flex-1">
                <NameButton person={m.person} className="leading-tight" />
                <p className="truncate text-meta">{workOf(m)}</p>
                <Place card={m.card} className="text-text" />
                {m.card?.openJobs ? (
                  <JobsLink person={m.person} card={m.card} />
                ) : (
                  <Common
                    person={m.person}
                    relation={m.relation}
                    reason={commonOf(m)}
                    className="text-text"
                  />
                )}
              </div>
              <MainAction
                person={m.person}
                relation={m.relation}
                onMessage={onMessage}
                iconOnly
                iconClass="size-11"
              />
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/** Classic: cards with a banner. */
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

/** Quick List: one low row for a person, two beside each other, so a screen holds many. */
export function QuickRows({
  items,
  onMessage,
  letterOf,
}: ListProps & { letterOf: ((name: string) => string) | null }) {
  const style = usePersonStyle();
  return (
    <ul
      aria-label="People"
      className="grid grid-cols-1 gap-1.5 @4xl:grid-cols-2 @4xl:gap-x-3 @4xl:gap-y-2 @min-[96rem]:grid-cols-3"
    >
      {items.map((m, i) => {
        const head = letterOf?.(m.person.displayName) ?? '';
        const before = items[i - 1];
        const starts = head && (!before || letterOf?.(before.person.displayName) !== head);
        return (
          <React.Fragment key={m.person.userId}>
            {starts ? (
              <li className="col-span-full px-2 pt-2 font-display text-h3 font-bold text-accent">
                {head}
              </li>
            ) : null}
            <li
              aria-label={m.person.displayName}
              data-testid="connect-person"
              style={style(m.person.userId)}
              className="person-row grid min-w-0 grid-cols-[48px_minmax(0,1fr)_auto_auto] items-center gap-x-3 rounded-2xl border border-s-4 border-border border-s-(--id-mid) py-1.5 pe-1.5 ps-2.5 transition-shadow hover:shadow-md @xl:grid-cols-[48px_minmax(0,1.15fr)_minmax(0,1fr)_auto_auto]"
            >
              <FaceButton person={m.person} face="size-12" />
              <div className="min-w-0">
                <NameButton person={m.person} className="text-body" />
                <p className="truncate text-meta text-text-muted">
                  {workOf(m)}
                  <span className="@xl:hidden">
                    {m.card?.city || m.card?.region ? ` · ${m.card.city || m.card.region}` : ''}
                  </span>
                </p>
              </div>
              <div className="hidden min-w-0 @xl:block">
                <Place card={m.card} />
                {m.card?.openJobs ? (
                  <JobsLink person={m.person} card={m.card} />
                ) : (
                  <Common person={m.person} relation={m.relation} reason={commonOf(m)} />
                )}
              </div>
              <MainAction
                person={m.person}
                relation={m.relation}
                onMessage={onMessage}
                iconOnly
                iconClass={QUIET_ICON}
              />
              <MoreActions person={m.person} relation={m.relation} />
            </li>
          </React.Fragment>
        );
      })}
    </ul>
  );
}

// ─── Side by Side ────────────────────────────────────────────────────────────

const Fact = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="min-w-0 rounded-2xl bg-accent-soft px-4 py-3">
    <p className="text-meta text-(--p-ink)">{title}</p>
    <div className="mt-0.5 break-words text-body font-bold text-(--p-ink)">{children}</div>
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
  const style = usePersonStyle();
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
    <div className="@container min-w-0" data-testid="split-detail" style={style(m.person.userId)}>
      <div className="relative h-32 overflow-hidden rounded-3xl @lg:h-44">
        <CardCover userId={m.person.userId} card={m.card} sign />
      </div>
      <div className="relative -mt-14 flex items-end justify-between gap-4 px-4 @lg:-mt-[72px] @lg:px-6">
        <Face
          person={m.person}
          box
          className="size-28 rounded-[1.75rem] ring-[6px] ring-surface @lg:size-36 @lg:rounded-[2.25rem]"
        />
        {m.card?.badge ? (
          <span className="mb-1 min-w-0">
            <StatusBadge badge={m.card.badge} small />
          </span>
        ) : null}
      </div>
      <div className="px-4 pb-4 @lg:px-6 @lg:pb-6">
        <h2 className="mt-3 line-clamp-2 break-words font-display text-h1 font-extrabold leading-tight text-(--p-ink) @lg:text-display">
          {m.person.displayName}
          <BlueTick userId={m.person.userId} />
        </h2>
        <p className="text-label font-normal text-text-muted">@{m.person.handle}</p>
        {headlineOf(m.person, m.card) ? (
          <p className="mt-1 line-clamp-2 break-words text-body font-medium text-text">
            {headlineOf(m.person, m.card)}
          </p>
        ) : null}
        <Place card={m.card} className="mt-1.5" />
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
            {shared.length ? (
              <Fact title="You both like">{inWords(shared.slice(0, 4))}</Fact>
            ) : null}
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
            <Likes card={{ ...m.card, interests: [] }} max={12} className="mt-2" />
          </>
        ) : null}
        {m.card?.interests?.length ? (
          <>
            <h3 className="mt-6 font-display text-body font-extrabold text-text">Interests</h3>
            <Likes card={{ ...m.card, skills: [] }} shared={shared} max={12} className="mt-2" />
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
                      box
                      className="aspect-square h-auto w-full rounded-2xl"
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
    </div>
  );
}

/** Side by Side: the list, and the person you tapped next to it (from below on a phone). */
export function SplitList({ items, onMessage, foot }: ListProps & { foot: React.ReactNode }) {
  const [ref, wide] = useWide<HTMLDivElement>(820);
  const [picked, setPicked] = React.useState<Met | null>(null);
  const style = usePersonStyle();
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
        <ul aria-label="People" className="flex flex-col gap-2">
          {items.map((m) => {
            const on = wide && shown?.person.userId === m.person.userId;
            return (
              <li
                key={m.person.userId}
                aria-label={m.person.displayName}
                data-testid="connect-person"
                style={on ? personStage(m.person.userId) : style(m.person.userId)}
                className={cn(
                  'relative flex items-center gap-3 rounded-2xl border p-2 transition-[box-shadow,border-color] @2xl:p-2.5',
                  on
                    ? 'border-transparent bg-linear-100 from-(--id-deep) from-55% to-(--id-mid) shadow-md'
                    : 'person-row border-border hover:border-accent/45 hover:shadow-sm',
                )}
              >
                <Face person={m.person} box className="size-[58px] rounded-xl" />
                <div className="min-w-0 flex-1">
                  {/* The whole row opens them; the buttons at its end stay on top. */}
                  <button
                    type="button"
                    aria-pressed={wide ? !!on : undefined}
                    aria-haspopup={wide ? undefined : 'dialog'}
                    onClick={() => pick(m)}
                    className={cn(
                      'block max-w-full truncate rounded text-start font-display text-body font-extrabold leading-snug text-(--p-ink) after:absolute after:inset-0 after:rounded-2xl',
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
                    iconClass={QUIET_ICON}
                  />
                  {on ? <ChevronRight className="size-5 rtl:-scale-x-100" aria-hidden /> : null}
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
          className="sticky top-4 max-h-[calc(100dvh-9rem)] min-w-0 overflow-y-auto rounded-[2rem] border border-border bg-surface p-2 shadow-sm"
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

// ─── one at a time: Deck and Carousel ────────────────────────────────────────

/** Where somebody is in a row of people; the next ones are fetched before they are needed. */
export function useSteps(
  count: number,
  more: (() => void) | null,
  busy: boolean,
  {
    ahead = 4,
    round = false,
  }: { ahead?: number; /** After the last one the first. */ round?: boolean } = {},
) {
  const [at, setAt] = React.useState(0);
  const [drag, setDrag] = React.useState(0);
  const from = React.useRef<number | null>(null);
  const short = at + ahead >= count;
  React.useEffect(() => {
    if (short && more && !busy) more();
  }, [short, more, busy]);
  const move = (by: number) =>
    setAt((i) =>
      round && count ? (i + by + count) % count : Math.min(count, Math.max(0, i + by)),
    );
  const drop = () => {
    from.current = null;
    setDrag(0);
  };
  return {
    at,
    setAt,
    move,
    drag,
    /** For the card on top: a swipe brings the next, or the one before. */
    swipe: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.isPrimary) from.current = e.clientX;
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (from.current === null || !e.buttons) return void (from.current = null);
        const d = e.clientX - from.current;
        if (Math.abs(d) > 8) {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(d);
        }
      },
      onPointerUp: () => {
        if (Math.abs(drag) > 80) move(drag < 0 ? 1 : -1);
        drop();
      },
      onPointerCancel: drop,
    },
  };
}

export const ThatWasEveryone = ({ onAgain }: { onAgain: () => void }) => (
  <div className="flex flex-col items-center gap-3 rounded-[2rem] bg-accent-soft px-6 py-14 text-center">
    <p className="font-display text-h1 font-extrabold text-text">That was everyone</p>
    <p className="text-body text-text-muted">Go through them again, or change the filters.</p>
    <Button className="h-11 rounded-full px-5" onClick={onAgain}>
      <RotateCcw /> Start again
    </Button>
  </div>
);

/** Connect, their profile and the menu under somebody who stands alone. */
export function StageActions({ met: m, onMessage }: { met: Met; onMessage: OnMessage }) {
  const { openProfile } = useProfileViewer();
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-2">
      <span className="flex min-w-36 flex-1 @2xl:flex-none">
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
        className="h-13 flex-1 rounded-full px-6 text-body font-bold @2xl:flex-none"
        onClick={() => openProfile(m.person.userId)}
      >
        View profile
      </Button>
      <MoreActions person={m.person} relation={m.relation} className="size-11" size="icon" />
    </div>
  );
}

/** Deck: one person on top, the next ones fanned out behind. A button or a swipe goes on. */
export function Deck({
  items,
  onMessage,
  more,
  busy,
}: ListProps & { more: (() => void) | null; busy: boolean }) {
  const share = useShared();
  const style = usePersonStyle();
  const { at, setAt, move, drag, swipe } = useSteps(items.length, more, busy);
  const m = items[at];
  if (!m) return more ? <StageSkeleton /> : <ThatWasEveryone onAgain={() => setAt(0)} />;
  const both = share(m.card);
  return (
    <div
      style={style(m.person.userId)}
      className="deck-stage flex flex-col items-center gap-4 overflow-hidden rounded-[2rem] px-3 py-5 transition-colors @2xl:px-8 @2xl:py-7"
      data-testid="deck"
    >
      <div className="relative h-[27rem] w-full max-w-[310px] @2xl:h-[31rem] @2xl:max-w-[370px]">
        {[...items.slice(at, at + 3)].reverse().map((x) => {
          const k = items.indexOf(x) - at;
          return (
            <article
              key={x.person.userId}
              aria-hidden={k ? true : undefined}
              aria-label={k ? undefined : x.person.displayName}
              data-testid={k ? undefined : 'connect-person'}
              {...(k ? {} : swipe)}
              style={{
                ...style(x.person.userId),
                ...(k || !drag
                  ? {}
                  : { transform: `translateX(${drag}px) rotate(${drag / 26}deg)` }),
              }}
              className={cn(
                'absolute inset-0 flex touch-pan-y select-none flex-col overflow-hidden rounded-[2rem] bg-surface shadow-[0_30px_50px_-28px_#0b1030b0] duration-400 motion-reduce:transition-none',
                drag && !k ? 'transition-none' : 'transition-[transform,rotate,translate,scale]',
                k === 1 &&
                  'translate-x-2.5 rotate-4 scale-95 @2xl:translate-x-[58%] @2xl:rotate-9 @2xl:scale-85',
                k === 2 &&
                  '-translate-x-2.5 -rotate-4 scale-95 @2xl:-translate-x-[58%] @2xl:-rotate-9 @2xl:scale-85',
              )}
            >
              <span className="relative block min-h-0 flex-1">
                <Face
                  person={x.person}
                  box
                  presence={!k}
                  className="pointer-events-none size-full rounded-none [&>span:last-child:not(:first-child)]:bottom-3 [&>span:last-child:not(:first-child)]:right-3"
                />
              </span>
              <div className="min-w-0 px-5 pb-4 pt-3.5">
                <h2 className="truncate font-display text-h1 font-extrabold leading-tight text-(--p-ink)">
                  {x.person.displayName}
                  {k ? null : <BlueTick userId={x.person.userId} />}
                </h2>
                <p className="truncate text-label font-normal text-text-muted">{workOf(x)}</p>
                <span className="block min-h-5">
                  <Place card={x.card} className="mt-0.5" />
                </span>
                <span className="mt-2 block h-7 overflow-hidden">
                  <Likes card={x.card} shared={k ? [] : both} />
                </span>
              </div>
            </article>
          );
        })}
      </div>
      <NextPerson
        next={items[at + 1]?.person ?? null}
        onBack={at ? () => move(-1) : null}
        onNext={() => move(1)}
        className="max-w-md"
        testId="deck-next"
      />
      <div className="min-h-5 text-center text-label font-normal text-text-muted">
        {m.relation.mutualConnections ? (
          <MutualButton person={m.person} count={m.relation.mutualConnections} />
        ) : both.length ? (
          `You both like ${inWords(both.slice(0, 3))}`
        ) : (
          m.reason || null
        )}
      </div>
      {m.card?.openJobs ? <JobsLink person={m.person} card={m.card} /> : null}
      <StageActions met={m} onMessage={onMessage} />
    </div>
  );
}

// ─── while people load ───────────────────────────────────────────────────────

/** One large card on a stage. */
export const StageSkeleton = () => (
  <div
    role="status"
    aria-label="Loading people"
    className="flex flex-col items-center gap-4 overflow-hidden rounded-[2rem] bg-accent-soft px-3 py-7"
  >
    <Skeleton className="h-[27rem] w-full max-w-[310px] rounded-[2rem]" />
    <Skeleton className="h-16 w-full max-w-md rounded-full" />
    <Skeleton className="h-13 w-64 max-w-full rounded-full" />
  </div>
);
