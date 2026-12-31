'use client';
/** The gaming card of Your Games: a neon arena (docs/gaming-center.md → The card). */
import * as React from 'react';
import { ChevronRight, Crown } from 'lucide-react';
import { rankColors } from '@sampledge/contracts';
import { SampCoin } from '../../coin/coin';
import { Emblem } from '../../ranks/emblem';
import { Form, MyFace, Rolling, type CardView } from './card-parts';
import './arena-card.css';

/** Wins against defeats as a ring; empty until there is a match with a winner. */
function RateRing({ rate }: { rate: number | null }) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const len = 2 * Math.PI * 40;
  return (
    <div
      className="sc-gamer-dial relative size-[5.5rem] shrink-0 @3xl:size-32"
      data-testid="gamer-rate"
    >
      <svg viewBox="0 0 100 100" className="size-full" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a3e635" />
            <stop offset="0.5" stopColor="#34d399" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="40"
          fill="rgb(15 7 45 / 0.5)"
          strokeWidth="9"
          stroke="rgb(255 255 255 / 0.16)"
        />
        {rate ? (
          <g transform="rotate(-90 50 50)">
            <circle
              cx="50"
              cy="50"
              r="40"
              fill="none"
              strokeWidth="15"
              strokeLinecap="round"
              stroke="#34d399"
              strokeOpacity="0.22"
              strokeDasharray={len}
              strokeDashoffset={len * (1 - rate / 100)}
            />
            <circle
              className="sc-gamer-ring"
              cx="50"
              cy="50"
              r="40"
              fill="none"
              strokeWidth="9"
              strokeLinecap="round"
              stroke={`url(#${id})`}
              strokeDasharray={len}
              strokeDashoffset={len * (1 - rate / 100)}
              style={{ ['--len' as string]: len }}
            />
          </g>
        ) : null}
      </svg>
      {/* On its own, so the ring is not drawn again while these turn. */}
      <svg viewBox="0 0 100 100" className="sc-gamer-ticks" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r="48"
          fill="none"
          strokeWidth="2"
          stroke="rgb(255 255 255 / 0.45)"
          strokeDasharray="1.2 6.34"
        />
      </svg>
      <span className="sc-gamer-comet" aria-hidden />
      <dl className="absolute inset-0 flex flex-col-reverse items-center justify-center">
        <dt className="text-[10px] text-white/85 @3xl:text-[11px]">Win rate</dt>
        <dd className="text-h3 font-medium leading-tight @3xl:text-h2">
          {rate === null ? (
            '–'
          ) : (
            <>
              <Rolling to={rate} />%
            </>
          )}
        </dd>
      </dl>
    </div>
  );
}

/** What moves behind the card: soft light, a floor of lines running towards you, rising sparks. */
const Stage = React.memo(function Stage() {
  return (
    <span className="sc-gamer-stage" aria-hidden>
      <i className="sc-gamer-glow" data-n="1" />
      <i className="sc-gamer-glow" data-n="2" />
      <i className="sc-gamer-glow" data-n="3" />
      <i className="sc-gamer-floor">
        <i />
      </i>
      {SPARKS.map(([x, size, time, wait], i) => (
        <i
          key={i}
          className="sc-gamer-spark"
          style={{
            left: `${x}%`,
            width: size,
            height: size,
            animationDuration: `${time}s`,
            animationDelay: `${wait}s`,
          }}
        />
      ))}
      <i className="sc-gamer-spot" />
      <i className="sc-gamer-sheen" />
    </span>
  );
});
/** Left in per cent, size in px, seconds of one rise, seconds before the first. */
const SPARKS = [
  [6, 4, 7, 0],
  [17, 3, 9, 2.4],
  [29, 5, 8, 4.1],
  [41, 3, 6.5, 1.2],
  [53, 4, 9.5, 3.3],
  [64, 3, 7.5, 0.6],
  [76, 5, 8.5, 5],
  [86, 3, 7, 2],
  [95, 4, 9, 3.8],
] as const;

export function ArenaCard({ me, rank, place, progress, standing, ahead, stats, onOpen }: CardView) {
  const { winRate, form } = me.games.people;
  const who = (
    <>
      <span className="sc-gamer-face">
        <MyFace me={me} size={96} className="!size-[4.5rem] @3xl:!size-24" />
        {place ? (
          <span className="sc-gamer-place" aria-hidden>
            <Crown className="size-3" /> #{place}
          </span>
        ) : null}
      </span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-h3 font-medium @3xl:text-h2">{me.self.name}</span>
        <span className="block truncate text-label text-white" data-testid="gamer-name">
          {me.card.name}
        </span>
        <span className="block truncate text-meta text-white/85">
          {me.card.playerId}
          {place ? ` · #${place} by rating` : ''}
        </span>
      </span>
    </>
  );
  const spot = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - box.top}px`);
  };
  return (
    <div className="@container">
      <section
        className="sc-gamer rounded-[1.75rem] text-white"
        style={{ ['--rank-a' as string]: rankColors('games', rank.art)[0] }}
        aria-label="My gaming card, Your Games"
        data-testid="gaming-header"
        onPointerMove={spot}
      >
        <span className="sc-gamer-edge" aria-hidden />
        <div className="sc-gamer-in relative overflow-hidden rounded-[1.65rem] p-3 @3xl:p-5">
          <Stage />
          <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_auto] @3xl:gap-5">
            <div className="col-span-2 flex min-w-0 flex-col gap-2.5 @3xl:col-span-1">
              {onOpen ? (
                <button
                  type="button"
                  onClick={onOpen}
                  className="group flex min-w-0 items-center gap-3.5 rounded-3xl p-1.5 transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  data-testid="gaming-header-open"
                >
                  {who}
                  <ChevronRight
                    className="size-5 shrink-0 transition-transform group-hover:translate-x-1"
                    aria-hidden
                  />
                </button>
              ) : (
                <div className="flex min-w-0 items-center gap-3.5 p-1.5">{who}</div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dl
                  className="sc-gamer-coins flex min-w-0 items-center gap-2 rounded-full py-1 pe-4 ps-1.5 max-@sm:gap-1.5 max-@sm:pe-3"
                  data-testid="gamer-coins"
                >
                  <SampCoin className="sc-gamer-coin text-[1.6rem]" />
                  <dd className="text-h3 font-medium leading-none">
                    <Rolling to={me.card.coins ?? 0} />
                  </dd>
                  <dt className="text-meta max-@[21.5rem]:sr-only">SampCoins</dt>
                </dl>
                {form.length ? (
                  <Form form={form} className="flex shrink-0 max-@sm:gap-1 @5xl:hidden" />
                ) : null}
              </div>
            </div>
            <div
              className="sc-gamer-rank flex min-w-0 items-center gap-2.5 rounded-3xl p-2.5 @3xl:gap-4 @3xl:p-4"
              data-testid="gamer-rank"
            >
              <span className="sc-gamer-emblem">
                <Emblem system="games" art={rank.art} size={96} className="max-@3xl:!size-[54px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-meta text-white/85">My rank</span>
                <span className="block truncate text-h3 font-medium @3xl:text-h2">
                  {rank.title}
                </span>
                <span
                  className="sc-gamer-track mt-1.5 block h-2.5 rounded-full"
                  role="progressbar"
                  aria-label="Progress to the next rank"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                >
                  <span
                    className="sc-gamer-bar block h-full rounded-full"
                    style={{ width: `${Math.max(6, progress * 100)}%` }}
                  >
                    <i />
                  </span>
                </span>
                <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-meta text-white/90">
                  <span>{standing}</span>
                  {ahead ? (
                    <span className="hidden text-amber-200 @3xl:inline">{ahead}</span>
                  ) : null}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-center gap-4 @3xl:justify-end">
              <RateRing rate={winRate} />
              <div className="hidden min-w-0 @5xl:block">
                <div className="text-meta text-white/85">Last matches</div>
                {form.length ? (
                  <Form form={form} className="mt-2 flex" />
                ) : (
                  <p className="mt-0.5 max-w-32 text-meta text-white">
                    Your first match against a player starts this.
                  </p>
                )}
              </div>
            </div>
          </div>
          <dl
            tabIndex={0}
            aria-label="My numbers"
            // On a phone one row to swipe, so the games are near.
            className="scrollbar-none relative -mx-3 mt-3 flex snap-x scroll-px-3 gap-2 overflow-x-auto px-3 pb-1 pt-1 @2xl:mx-0 @2xl:grid @2xl:grid-cols-7 @2xl:overflow-visible @2xl:px-0 @3xl:mt-4"
          >
            {stats.map((x, i) => (
              <div
                key={x.id}
                className="sc-gamer-stat flex min-w-[5.75rem] flex-1 snap-start flex-col items-center rounded-2xl px-1.5 py-2.5 text-center @2xl:min-w-0"
                style={{ ['--i' as string]: i }}
                data-kind={x.id}
                data-testid={`gamer-${x.id}`}
              >
                <span className="sc-gamer-icon" aria-hidden>
                  {x.icon}
                </span>
                <dd className="mt-1.5 max-w-full truncate text-h3 font-medium leading-tight">
                  {x.value}
                </dd>
                <dt className="line-clamp-2 text-[11px] leading-tight text-white/90">{x.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}
