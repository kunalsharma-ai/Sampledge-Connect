'use client';
/**
 * The gaming card of Brain Arena: a crystal in a web of thoughts (docs/gaming-center.md → The
 * card). Light in the light themes, deep in the dark ones, and laid out around what counts here:
 * practice, the best score and the way up the ten ranks.
 */
import * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { RANK_COUNT, rankColors } from '@sampledge/contracts';
import { SampCoin } from '../../coin/coin';
import { Emblem } from '../../ranks/emblem';
import { Form, MyFace, Rolling, type CardView } from './card-parts';
import './mind-card.css';

/** The web of thoughts: places in per cent of the card, and which are joined. */
const NODES = [
  [3, 22],
  [12, 78],
  [22, 12],
  [31, 62],
  [42, 20],
  [50, 88],
  [58, 40],
  [68, 8],
  [75, 70],
  [84, 30],
  [93, 82],
  [98, 12],
] as const;
const LINKS = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [2, 4],
  [3, 5],
  [4, 6],
  [3, 6],
  [5, 8],
  [6, 7],
  [6, 8],
  [7, 9],
  [8, 9],
  [8, 10],
  [9, 11],
  [9, 10],
] as const;
/** The links a thought runs along, with its seconds and its wait. */
const THOUGHTS = [
  [1, 4, 0],
  [3, 5, 1.4],
  [6, 4.5, 0.7],
  [9, 5.5, 2.2],
  [11, 4, 3],
  [13, 5, 1],
] as const;
/** Signs that float up now and then. */
const SIGNS = [
  ['+', 8, 15, 0],
  ['π', 27, 19, 4],
  ['?', 45, 17, 8],
  ['√', 62, 20, 2],
  ['×', 79, 16, 6],
  ['∞', 92, 18, 10],
] as const;

const Web = React.memo(function Web() {
  return (
    <span className="sc-mind-stage" aria-hidden>
      <i className="sc-mind-glow" data-n="1" />
      <i className="sc-mind-glow" data-n="2" />
      <i className="sc-mind-glow" data-n="3" />
      <svg className="sc-mind-links" viewBox="0 0 100 100" preserveAspectRatio="none">
        {LINKS.map(([a, b], i) => (
          <line
            key={i}
            x1={NODES[a][0]}
            y1={NODES[a][1]}
            x2={NODES[b][0]}
            y2={NODES[b][1]}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {NODES.map(([x, y], i) => (
        <i
          key={i}
          className="sc-mind-node"
          style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-i * 0.7}s` }}
        />
      ))}
      {THOUGHTS.map(([link, time, wait], i) => {
        const [a, b] = LINKS[link]!;
        // The box is the card itself, so per cent of it moves the dot from one place to the other.
        return (
          <i
            key={i}
            className="sc-mind-thought"
            style={{
              ['--from' as string]: `translate(${NODES[a][0]}%, ${NODES[a][1]}%)`,
              ['--to' as string]: `translate(${NODES[b][0]}%, ${NODES[b][1]}%)`,
              animationDuration: `${time}s`,
              animationDelay: `${wait}s`,
            }}
          />
        );
      })}
      {SIGNS.map(([sign, x, time, wait]) => (
        <i
          key={sign}
          className="sc-mind-sign"
          style={{ left: `${x}%`, animationDuration: `${time}s`, animationDelay: `${-wait}s` }}
        >
          {sign}
        </i>
      ))}
    </span>
  );
});

/** The win rate as a dial from left to right. */
function RateDial({ rate }: { rate: number | null }) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const arc = 'M12 54A42 42 0 0 1 96 54';
  const len = Math.PI * 42;
  return (
    <div className="relative w-24 shrink-0 @3xl:w-32" data-testid="gamer-rate">
      <svg viewBox="0 0 108 62" className="block w-full" aria-hidden>
        <defs>
          <linearGradient id={id}>
            <stop offset="0" stopColor="#06b6d4" />
            <stop offset="0.5" stopColor="#6366f1" />
            <stop offset="1" stopColor="#ec4899" />
          </linearGradient>
        </defs>
        <path className="sc-mind-dial" d={arc} fill="none" strokeWidth="10" strokeLinecap="round" />
        {rate ? (
          <path
            className="sc-gamer-ring"
            d={arc}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={`${len} 400`}
            strokeDashoffset={len * (1 - rate / 100)}
            style={{ ['--len' as string]: len }}
          />
        ) : null}
      </svg>
      <dl className="-mt-7 flex flex-col-reverse items-center @3xl:-mt-9">
        <dt className="sc-mind-soft text-[11px] leading-tight">Win rate</dt>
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

/** What Brain Arena is about; the numbers of matches come after these. */
const FIRST = ['practice', 'practice-days', 'best', 'achievements'];

export function MindCard({ me, rank, place, progress, standing, ahead, stats, onOpen }: CardView) {
  const { winRate, form } = me.brain.people;
  const at = me.ranks.brain.rank;
  const first = FIRST.flatMap((id) => stats.find((x) => x.id === id) ?? []);
  const rest = stats.filter((x) => !FIRST.includes(x.id));
  const who = (
    <>
      <span className="sc-mind-face">
        <span>
          <MyFace me={me} size={80} className="!size-full rounded-none" />
        </span>
      </span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-h3 font-medium">{me.self.name}</span>
        <span className="block truncate text-label" data-testid="gamer-name">
          {me.card.name}
        </span>
        <span className="sc-mind-soft block truncate text-meta">
          {me.card.playerId}
          {place ? ` · #${place} by rating` : ''}
        </span>
      </span>
    </>
  );
  const matches = form.length ? (
    <div className="@3xl:text-center">
      <div className="sc-mind-soft mb-1.5 hidden text-meta @3xl:block">Last matches</div>
      <Form form={form} className="flex" />
    </div>
  ) : (
    <p className="max-w-44 text-meta @3xl:text-center">
      Your first match against a player starts this.
    </p>
  );
  return (
    <div className="@container">
      <section
        className="sc-mind relative overflow-hidden rounded-[1.75rem] p-3 @3xl:p-5"
        style={{ ['--rank-a' as string]: rankColors('brain', rank.art)[0] }}
        aria-label="My gaming card, Brain Arena"
        data-testid="gaming-header"
      >
        <Web />
        <div className="sc-mind-top relative grid items-center gap-2.5 @3xl:gap-x-4">
          <div className="sc-mind-crystal @5xl:me-4" style={{ gridArea: 'gem' }}>
            <span className="sc-mind-orbit" data-n="1">
              <i />
            </span>
            <span className="sc-mind-orbit" data-n="2">
              <i />
            </span>
            <span className="sc-mind-orbit" data-n="3">
              <i />
            </span>
            <span className="sc-mind-gem">
              <Emblem system="brain" art={rank.art} size={132} className="!size-full" />
            </span>
          </div>
          <div
            className="sc-mind-glass min-w-0 self-stretch rounded-3xl px-3.5 py-2 @3xl:px-5 @3xl:py-2.5"
            style={{ gridArea: 'rank' }}
            data-testid="gamer-rank"
          >
            <span className="sc-mind-soft block text-meta">
              My rank, {at} of {RANK_COUNT}
            </span>
            <span className="block truncate text-h3 font-medium @3xl:text-h2 @5xl:text-h1">
              {rank.title}
            </span>
            <span
              className="mt-1.5 flex gap-1"
              role="progressbar"
              aria-label="Progress to the next rank"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              {Array.from({ length: RANK_COUNT }, (_, i) => (
                <span
                  key={i}
                  className="sc-mind-step h-2.5 flex-1 rounded-full"
                  style={{ ['--i' as string]: i }}
                  data-now={i === at || undefined}
                >
                  {i < at || (i === at && progress > 0) ? (
                    <i style={i < at ? undefined : { width: `${Math.max(12, progress * 100)}%` }} />
                  ) : null}
                </span>
              ))}
            </span>
            <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-meta">
              <span>{standing}</span>
              {ahead ? <span className="sc-mind-ahead hidden @3xl:inline">{ahead}</span> : null}
            </span>
          </div>
          <div
            className="sc-mind-glass flex flex-col items-center justify-center gap-3 self-stretch rounded-3xl px-4 py-2 @3xl:px-6 @3xl:py-3"
            style={{ gridArea: 'dial' }}
          >
            <RateDial rate={winRate} />
            <div className="hidden @3xl:block">{matches}</div>
          </div>
          <div className="min-w-0" style={{ gridArea: 'who' }}>
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className="sc-mind-glass group flex w-full min-w-0 items-center gap-3 rounded-3xl py-1.5 pe-3 ps-2"
                data-testid="gaming-header-open"
              >
                {who}
                <ChevronRight
                  className="size-5 shrink-0 transition-transform group-hover:translate-x-1"
                  aria-hidden
                />
              </button>
            ) : (
              <div className="sc-mind-glass flex min-w-0 items-center gap-3 rounded-3xl py-1.5 pe-3 ps-2">
                {who}
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-col items-start gap-2" style={{ gridArea: 'coins' }}>
            <dl
              className="sc-gamer-coins flex max-w-full items-center gap-2 rounded-full py-1 pe-4 ps-1.5"
              data-testid="gamer-coins"
            >
              <SampCoin className="sc-gamer-coin text-[1.6rem]" />
              <dd className="text-h3 font-medium leading-none">
                <Rolling to={me.card.coins ?? 0} />
              </dd>
              <dt className="text-meta">SampCoins</dt>
            </dl>
            <div className="@3xl:hidden">{matches}</div>
          </div>
        </div>
        <dl className="relative mt-3 grid grid-cols-2 gap-2 @3xl:mt-4 @3xl:grid-cols-4 @3xl:gap-3">
          {first.map((x, i) => (
            <div
              key={x.id}
              className="sc-mind-tile grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 rounded-2xl p-2 @3xl:gap-x-3.5 @3xl:p-3"
              style={{ ['--i' as string]: i }}
              data-kind={x.id}
              data-testid={`gamer-${x.id}`}
            >
              <span className="sc-mind-icon row-span-2" aria-hidden>
                {x.icon}
              </span>
              <dd className="truncate text-h3 font-medium leading-tight">{x.value}</dd>
              <dt className="sc-mind-soft order-last line-clamp-2 text-[11px] leading-tight @3xl:text-meta">
                {x.label}
              </dt>
            </div>
          ))}
        </dl>
        <dl
          tabIndex={0}
          aria-label="My matches"
          // On a phone one row to swipe, so the games are near.
          className="sc-mind-glass scrollbar-none relative mt-2 flex overflow-x-auto rounded-2xl py-2 @3xl:mt-3"
        >
          {rest.map((x) => (
            <div
              key={x.id}
              className="sc-mind-fact flex shrink-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-3"
              data-kind={x.id}
              data-testid={`gamer-${x.id}`}
            >
              <span aria-hidden>{x.icon}</span>
              <dd className="text-label font-medium">{x.value}</dd>
              <dt className="sc-mind-soft order-last text-meta">{x.label}</dt>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
