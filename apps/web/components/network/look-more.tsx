'use client';
import * as React from 'react';
import { X } from 'lucide-react';
import { countryByCode } from '@sampledge/contracts';
import { Button, Skeleton, cn } from '@sampledge/ui';
import { Flag } from '../auth/country';
import { BlueTick } from '../profile/blue-tick';
import { useProfileViewer } from '../profile/profile-viewer';
import { MainAction } from './connect';
import { Face, NextPerson } from './look';
import {
  FaceButton,
  Likes,
  NameButton,
  StageActions,
  StageSkeleton,
  inWords,
  useShared,
  useSteps,
  workOf,
  type ListProps,
  type Met,
} from './look-lists';
import { Common, JobsLink, MoreActions, MutualButton, Place, openRing } from './person-card';
import { CardCover, personStage, stageStyle, usePersonStyle } from './person-style';

/** Three more ways to see everyone: Carousel, Passport and Bubbles (docs/discovery.md → Looks). */

// ─── Carousel ────────────────────────────────────────────────────────────────

/** A row of cards that turns: the one in the middle faces you, the others lean away. */
export function Carousel({
  items,
  onMessage,
  more,
  busy,
}: ListProps & { more: (() => void) | null; busy: boolean }) {
  const share = useShared();
  const style = usePersonStyle();
  const { at, setAt, move, drag, swipe } = useSteps(items.length, more, busy, {
    ahead: 6,
    round: true,
  });
  const n = items.length;
  // The list became shorter (somebody was blocked).
  React.useEffect(() => {
    if (n && at >= n) setAt(0);
  }, [n, at, setAt]);
  const m = items[at];
  if (!m) return <StageSkeleton />;
  // As many on both sides as there are, nobody twice.
  const [left, right] = [Math.min(3, Math.floor((n - 1) / 2)), Math.min(3, Math.floor(n / 2))];
  const row = Array.from({ length: left + right + 1 }, (_, i) => i - left);
  const both = share(m.card);
  return (
    <div
      role="group"
      aria-label="People in a row. The arrow keys turn it."
      data-testid="carousel"
      style={stageStyle('#1b1850')}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!by || (e.target as HTMLElement).closest('[role=menu],[role=dialog]')) return;
        e.preventDefault();
        move(by);
      }}
      className="carousel-stage flex flex-col items-center gap-4 overflow-hidden rounded-[2rem] px-3 pb-6 pt-7 @2xl:px-8"
    >
      <div
        className="relative h-[26rem] w-[min(100%,15.5rem)] [--step:7.2rem] @2xl:h-[29rem] @2xl:w-[18.5rem] @2xl:[--step:10.6rem]"
        style={{ perspective: '1300px' }}
      >
        {row.map((o) => {
          const x = items[(at + o + n) % n]!;
          const far = Math.abs(o);
          const side = Math.sign(o);
          return (
            <article
              key={x.person.userId}
              aria-hidden={o ? true : undefined}
              aria-label={o ? undefined : x.person.displayName}
              data-testid={o ? undefined : 'connect-person'}
              {...(o ? { onClick: () => move(o) } : swipe)}
              style={{
                ...style(x.person.userId),
                zIndex: 9 - far,
                transform: `translateX(calc(${o} * var(--step) + ${side * 2.6}rem + ${drag * 0.6}px)) translateZ(${far * -130}px) rotateY(${side * -40}deg)`,
              }}
              className={cn(
                'absolute inset-0 flex touch-pan-y select-none flex-col overflow-hidden rounded-[1.9rem] bg-[#ffffff] text-[#1c2447] shadow-[0_30px_46px_-22px_#000c] motion-reduce:transition-none',
                drag ? 'transition-none' : 'transition-transform duration-500 ease-out',
                o && 'cursor-pointer',
              )}
            >
              <span className="relative block min-h-0 flex-1">
                <Face
                  person={x.person}
                  box
                  presence={!o}
                  className="pointer-events-none size-full rounded-none [&>span:last-child:not(:first-child)]:bottom-3 [&>span:last-child:not(:first-child)]:right-3"
                />
              </span>
              {/* White in every theme, as a print is: its words are dark in both. */}
              <div className="min-w-0 px-4 pb-4 pt-3 [--sc-color-text-muted:#4d5679]">
                <h2 className="truncate font-display text-h2 font-extrabold leading-tight">
                  {x.person.displayName}
                  {o ? null : <BlueTick userId={x.person.userId} />}
                </h2>
                <p className="truncate text-label font-normal text-[#4d5679]">{workOf(x)}</p>
                <span className="block min-h-5">
                  <Place card={x.card} className="mt-0.5" />
                </span>
              </div>
            </article>
          );
        })}
      </div>
      <NextPerson
        next={n > 1 ? items[(at + 1) % n]!.person : null}
        onBack={n > 1 ? () => move(-1) : null}
        onNext={() => move(1)}
        className="max-w-md"
        testId="carousel-next"
      />
      <div className="min-h-6 max-w-full truncate text-center text-label font-medium">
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

// ─── Passport ────────────────────────────────────────────────────────────────

/** Everybody on a card of their own, like a document: the country above, the button on the stub. */
export function PassportCards({ items, onMessage }: ListProps) {
  const style = usePersonStyle();
  const share = useShared();
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3.5 @2xl:gap-4">
      {items.map((m) => {
        const code = m.card?.country;
        return (
          <li key={m.person.userId} className="min-w-0">
            <article
              aria-label={m.person.displayName}
              data-testid="connect-person"
              style={style(m.person.userId)}
              className="flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-[0_18px_34px_-28px_#0b1030] transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
            >
              <div className="relative flex h-14 shrink-0 items-center justify-between gap-3 px-4 text-white">
                <CardCover userId={m.person.userId} card={m.card} />
                {/* The words need a dark ground on a picture of their own. */}
                <span
                  aria-hidden
                  className="absolute inset-0 bg-linear-to-r from-(--id-deep) from-30% to-transparent rtl:bg-linear-to-l"
                />
                <span className="relative min-w-0 truncate font-display text-body font-bold">
                  {code ? (countryByCode(code)?.name ?? code) : 'SampConnect member'}
                </span>
                {code ? (
                  <Flag code={code} className="relative h-6 w-9 shrink-0 rounded-[4px] shadow" />
                ) : null}
              </div>
              <div className="flex min-w-0 flex-1 gap-4 p-4">
                <FaceButton person={m.person} box face="h-32 w-[6.25rem] rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <NameButton person={m.person} />
                  <p className="truncate text-meta text-text-muted">@{m.person.handle}</p>
                  {m.person.headline || m.card?.title ? (
                    <p className="mt-0.5 line-clamp-2 break-words text-meta font-medium text-text">
                      {workOf(m)}
                    </p>
                  ) : null}
                  {m.card?.city || m.card?.region ? (
                    <p className="mt-0.5 truncate text-meta text-text-muted">
                      {m.card.city || m.card.region}
                    </p>
                  ) : null}
                  <Likes card={m.card} shared={share(m.card)} max={2} className="mt-2" />
                </div>
              </div>
              {/* Torn off along here. */}
              <div
                aria-hidden
                className="mx-4 border-t-2 border-dashed border-[color-mix(in_srgb,var(--id-mid)_45%,transparent)]"
              />
              <div className="flex items-center gap-2 bg-accent-soft/60 px-4 py-3">
                <div className="min-w-0 flex-1">
                  {m.card?.openJobs ? (
                    <JobsLink person={m.person} card={m.card} />
                  ) : (
                    <Common
                      person={m.person}
                      relation={m.relation}
                      reason={m.reason ?? (m.relation.followsYou ? 'Follows you' : null)}
                    />
                  )}
                </div>
                <MainAction
                  person={m.person}
                  relation={m.relation}
                  onMessage={onMessage}
                  className="h-10 rounded-full px-4 font-semibold"
                />
                <MoreActions person={m.person} relation={m.relation} />
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Bubbles ─────────────────────────────────────────────────────────────────

/** How much brings you together: what you both like, and who you both know. */
const closeness = (m: Met, both: number) =>
  Math.min(4, both + Math.min(3, m.relation.mutualConnections ?? 0));

/** Everybody as a bubble, the closer the bigger. A tap opens one, and the others make room. */
export function BubbleCloud({ items, onMessage }: ListProps) {
  const share = useShared();
  const { openProfile } = useProfileViewer();
  const [open, setOpen] = React.useState<string | null>(null);
  const card = React.useRef<HTMLLIElement>(null);
  React.useEffect(() => {
    if (open) card.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [open]);
  return (
    <ul
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-5 py-2 [--grow:0.72] @2xl:gap-x-6 @2xl:gap-y-7 @2xl:[--grow:1]"
      data-testid="bubbles"
    >
      {items.map((m, i) => {
        const both = share(m.card);
        if (open === m.person.userId)
          return (
            <li key={m.person.userId} ref={card} className="w-full max-w-[27rem]">
              <article
                aria-label={m.person.displayName}
                data-testid="connect-person"
                style={personStage(m.person.userId)}
                className="relative animate-[sc-pop-in_260ms_ease-out] rounded-[2rem] bg-linear-120 from-(--id-deep) from-60% to-(--id-mid) p-4 shadow-xl motion-reduce:animate-none"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <FaceButton person={m.person} face="size-24 ring-4 ring-white/30" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1">
                      <NameButton person={m.person} className="min-w-0 flex-1 text-h2" />
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        className="shrink-0 rounded-full"
                        aria-label={`Close ${m.person.displayName}`}
                        onClick={() => setOpen(null)}
                      >
                        <X />
                      </Button>
                    </div>
                    <p className="truncate text-label font-normal">{workOf(m)}</p>
                    <Place card={m.card} className="mt-0.5" />
                    <Common
                      person={m.person}
                      relation={m.relation}
                      reason={both.length ? `You both like ${inWords(both.slice(0, 2))}` : m.reason}
                      className="mt-0.5"
                    />
                  </div>
                </div>
                <Likes card={m.card} shared={both} max={4} className="mt-3" />
                {m.card?.openJobs ? (
                  <div className="mt-2">
                    <JobsLink person={m.person} card={m.card} />
                  </div>
                ) : null}
                <div className="mt-4 flex items-center gap-2">
                  <MainAction
                    person={m.person}
                    relation={m.relation}
                    onMessage={onMessage}
                    size="md"
                    className="h-11 flex-1 rounded-full font-bold"
                  />
                  <Button
                    variant="secondary"
                    className="h-11 flex-1 rounded-full px-3 font-semibold"
                    onClick={() => openProfile(m.person.userId)}
                  >
                    View profile
                  </Button>
                  <MoreActions person={m.person} relation={m.relation} />
                </div>
              </article>
            </li>
          );
        const size = 92 + closeness(m, both.length) * 20;
        return (
          <li
            key={m.person.userId}
            aria-label={m.person.displayName}
            data-testid="connect-person"
            // A little up and down, less than the space between two rows.
            style={{ translate: `0 ${((i * 7) % 5) * 3 - 6}px` }}
            className="animate-[sc-pop-in_320ms_ease-out_backwards] motion-reduce:animate-none"
          >
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setOpen(m.person.userId)}
              className={cn(
                'group block rounded-3xl text-center transition-transform duration-200 hover:-translate-y-1 motion-reduce:hover:translate-y-0',
                openRing,
              )}
              style={
                {
                  '--bubble': `calc(${size}px * var(--grow))`,
                  width: 'calc(var(--bubble) + 12px)',
                } as React.CSSProperties
              }
            >
              <span className="sr-only">{`${m.person.displayName}, ${workOf(m)}`}</span>
              <Face
                person={m.person}
                className="mx-auto size-(--bubble) shadow-[0_18px_28px_-16px_#0b1030b0] ring-[5px] ring-white/70"
              />
              <span
                aria-hidden
                className="mt-2.5 block truncate text-label font-semibold text-text"
              >
                {m.person.displayName}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ─── while people load ───────────────────────────────────────────────────────

export const PassportSkeleton = () => (
  <div
    role="status"
    aria-label="Loading people"
    className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3.5"
  >
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="overflow-hidden rounded-3xl border border-border bg-surface">
        <Skeleton className="h-14 w-full rounded-none" />
        <div className="flex gap-4 p-4">
          <Skeleton className="h-32 w-[6.25rem] shrink-0 rounded-2xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-1">
            <Skeleton className="h-5 w-3/4 rounded-full" />
            <Skeleton className="h-3.5 w-1/2 rounded-full" />
            <Skeleton className="h-3.5 w-2/3 rounded-full" />
          </div>
        </div>
        <Skeleton className="mx-4 mb-4 h-10 rounded-full" />
      </div>
    ))}
  </div>
);
export const BubbleSkeleton = () => (
  <div
    role="status"
    aria-label="Loading people"
    className="flex flex-wrap items-center justify-center gap-6 py-2"
  >
    {Array.from({ length: 14 }, (_, i) => (
      <Skeleton
        key={i}
        className="rounded-full"
        style={{ width: 84 + ((i * 5) % 4) * 18, height: 84 + ((i * 5) % 4) * 18 }}
      />
    ))}
  </div>
);
export const GallerySkeleton = () => (
  <div
    role="status"
    aria-label="Loading people"
    className="grid auto-rows-[15.5rem] grid-flow-row-dense grid-cols-2 gap-2.5 @xl:grid-cols-3 @xl:gap-3.5 @3xl:auto-rows-[17rem] @3xl:grid-cols-4 @5xl:grid-cols-5"
  >
    {Array.from({ length: 10 }, (_, i) => (
      <Skeleton
        key={i}
        className={cn('size-full rounded-3xl', i === 0 && 'row-span-2', i === 6 && 'col-span-2')}
      />
    ))}
  </div>
);
