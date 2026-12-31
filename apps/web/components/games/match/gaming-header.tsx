'use client';
/**
 * You as a player, on top of both halves of the Gaming Center (docs/gaming-center.md → The card):
 * SampCoins, rank and the results of finished matches against people, each half with its own. All
 * of it is what the server has counted.
 */
import * as React from 'react';
import {
  Award,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  Flame,
  Medal,
  ShieldOff,
  Star,
  Swords,
  TrendingDown,
  Trophy,
} from 'lucide-react';
import { hubGameTitle, rankColors, type MyGamingProfile } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { toApiUrl } from '@/lib/config';
import { useGamesApi } from '@/lib/games-hub';
import { prefersReducedMotion } from '@/lib/motion-pref';

import { SampCoin } from '../../coin/coin';
import { Emblem } from '../../ranks/emblem';
import { PlayerFace } from './player-face';
import '../../ranks/ranks.css';
import './gaming-header.css';

/** Your gaming profile, read again a moment after a match or a reward has been counted. */
export function useMyGaming() {
  const api = useGamesApi();
  const [me, setMe] = React.useState<MyGamingProfile | null>(null);
  const load = React.useCallback(
    () =>
      void api.match
        .me()
        .then(setMe)
        .catch(() => undefined),
    [api],
  );
  React.useEffect(load, [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEngineChange(['games', 'streaks'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 700);
  });
  return me;
}

/** Rolls to a new value, from the one that was there. */
function Rolling({ to }: { to: number }) {
  const [v, setV] = React.useState(prefersReducedMotion() ? to : 0);
  const at = React.useRef(v);
  React.useEffect(() => {
    const from = at.current;
    if (prefersReducedMotion() || from === to) {
      at.current = to;
      return setV(to);
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      at.current = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      setV(at.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span className="tabular-nums">{v.toLocaleString('en-IN')}</span>;
}

/** Wins against defeats as a ring; empty until there is a match with a winner. */
function RateRing({ rate }: { rate: number | null }) {
  const id = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const len = 2 * Math.PI * 42;
  return (
    <div className="relative size-20 shrink-0 sm:size-28" data-testid="gamer-rate">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#34d399" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="9"
          stroke={rate === null ? 'rgb(255 255 255 / 0.14)' : 'rgb(251 113 133 / 0.55)'}
        />
        {rate ? (
          <circle
            className="sc-gamer-ring"
            cx="50"
            cy="50"
            r="42"
            fill="none"
            strokeWidth="9"
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={len}
            strokeDashoffset={len * (1 - rate / 100)}
          />
        ) : null}
      </svg>
      <dl className="absolute inset-0 flex flex-col-reverse items-center justify-center">
        <dt className="text-[10px] text-white/75 sm:text-[11px]">Win rate</dt>
        <dd className="text-title font-medium leading-tight">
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

const FORM = {
  win: ['W', 'Won', 'bg-emerald-400 text-emerald-950'],
  loss: ['L', 'Lost', 'bg-rose-400 text-rose-950'],
  draw: ['D', 'Draw', 'bg-white/40 text-white'],
  left: ['L', 'Left', 'bg-rose-400 text-rose-950'],
} as const;

/** Your gaming card on top of one half of the Gaming Center (docs/gaming-center.md → The card). */
export function GamingHeader({
  section = 'games',
  onOpen,
  className,
}: {
  section?: 'games' | 'brain';
  /** To the whole gaming profile. */
  onOpen?: () => void;
  className?: string;
}) {
  const me = useMyGaming();
  // `self` comes with this version of the server: during an update the card waits.
  if (!me?.self)
    return <div className="sc-gamer h-72 animate-pulse rounded-3xl sm:h-64" aria-hidden />;
  const rank = me.card[section];
  const mine = me.ranks[section];
  const place = me[section].place;
  const near = section === 'games' && !me.ranks.games.game ? me.ranks.games.towards : null;
  const waiting = section === 'games' && !me.ranks.games.game;
  const placement = me.ranks.rules.placement;
  const { played, wins, losses, winRate, lossRate, run, bestRun, form } = me[section].people;
  const best = me[section].best;
  const earned = me.achievements.filter((a) => a.earnedAt).length;
  const progress = waiting ? Math.min(1, (near?.done ?? 0) / placement) : mine.progress;
  const stats: { id: string; label: string; icon: React.ReactNode; value: React.ReactNode }[] = [
    { id: 'played', label: 'Matches', icon: <Swords />, value: <Rolling to={played} /> },
    { id: 'wins', label: 'Wins', icon: <Trophy />, value: <Rolling to={wins} /> },
    { id: 'losses', label: 'Defeats', icon: <ShieldOff />, value: <Rolling to={losses} /> },
    {
      id: 'loss-rate',
      label: 'Loss rate',
      icon: <TrendingDown />,
      value: lossRate === null ? '–' : `${lossRate}%`,
    },
    { id: 'run', label: 'Winning streak', icon: <Flame />, value: <Rolling to={run} /> },
    { id: 'best-run', label: 'Best streak', icon: <Medal />, value: <Rolling to={bestRun} /> },
    ...(section === 'brain'
      ? [
          {
            id: 'practice',
            label: 'Practice streak',
            icon: <CalendarCheck />,
            value: (
              <>
                <Rolling to={me.practice.streak} /> {me.practice.streak === 1 ? 'day' : 'days'}
              </>
            ),
          },
          {
            id: 'practice-days',
            label: 'Practice days',
            icon: <CalendarDays />,
            value: <Rolling to={me.practice.days} />,
          },
          {
            id: 'best',
            label: best ? `Best score, ${hubGameTitle(best.game)}` : 'Best score',
            icon: <Star />,
            value: best ? <Rolling to={best.score} /> : '–',
          },
        ]
      : []),
    {
      id: 'achievements',
      label: 'Achievements',
      icon: <Award />,
      value: (
        <>
          <Rolling to={earned} />
          <span className="text-label text-white/60"> of {me.achievements.length}</span>
        </>
      ),
    },
  ];
  const face = me.self.photo ? (
    <span className="inline-block size-16 shrink-0 overflow-hidden rounded-full shadow-md ring-2 ring-white/70 sm:size-20">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={toApiUrl(me.self.photo)}
        alt=""
        className="size-full object-cover"
        draggable={false}
      />
    </span>
  ) : (
    <PlayerFace avatar={me.card.avatar} name={me.card.name} size={72} />
  );
  const who = (
    <>
      <span className="sc-gamer-face">{face}</span>
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-title font-medium">{me.self.name}</span>
        <span className="block truncate text-label text-white/85" data-testid="gamer-name">
          {me.card.name}
        </span>
        <span className="block truncate text-meta text-white/65">
          {me.card.playerId}
          {place ? ` · #${place} by rating` : ''}
        </span>
      </span>
    </>
  );
  return (
    <section
      className={cn('sc-gamer rounded-3xl p-3 text-white sm:p-5', className)}
      data-system={section}
      style={{ ['--rank-a' as string]: rankColors(section, rank.art)[0] }}
      aria-label={`My gaming card, ${section === 'games' ? 'Your Games' : 'Brain Arena'}`}
      data-testid="gaming-header"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] md:gap-5">
        <div className="col-span-2 flex min-w-0 flex-col gap-2 md:col-span-1">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="flex min-w-0 items-center gap-3 rounded-2xl p-1 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              data-testid="gaming-header-open"
            >
              {who}
              <ChevronRight className="size-5 shrink-0 opacity-70" aria-hidden />
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-3 p-1">{who}</div>
          )}
          <dl
            className="flex items-center gap-2 self-start rounded-full bg-amber-300/15 py-1 pe-3.5 ps-1.5 ring-1 ring-amber-300/40"
            data-testid="gamer-coins"
          >
            <SampCoin className="text-[1.35rem]" />
            <dd className="text-label font-medium text-amber-100">
              <Rolling to={me.card.coins ?? 0} />
            </dd>
            <dt className="text-meta text-amber-100/80">SampCoins</dt>
          </dl>
        </div>
        <div
          className="flex min-w-0 items-center gap-2 rounded-2xl bg-white/[0.07] px-2 py-2 sm:gap-3 sm:px-3 ring-1 ring-white/10"
          data-testid="gamer-rank"
        >
          <span className="sc-gamer-emblem">
            <Emblem system={section} art={rank.art} size={76} className="max-sm:!size-[52px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-meta text-white/70">My rank</span>
            <span className="block truncate text-title font-medium">{rank.title}</span>
            <span
              className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15"
              role="progressbar"
              aria-label="Progress to the next rank"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <span
                className="sc-gamer-bar block h-full rounded-full"
                style={{ width: `${Math.max(3, progress * 100)}%` }}
              />
            </span>
            <span className="mt-1 block text-meta text-white/75">
              {waiting
                ? `${near?.done ?? 0} of ${placement} rated matches`
                : mine.rating
                  ? `Rating ${mine.rating.toLocaleString('en-IN')}`
                  : 'Play a round to get your rating'}
            </span>
          </span>
        </div>
        <div className="flex items-center justify-center gap-4 md:justify-end">
          <RateRing rate={winRate} />
          <div className="hidden min-w-0 sm:block">
            <div className="text-meta text-white/70">Last matches</div>
            {form.length ? (
              <ol className="mt-1.5 flex gap-1" data-testid="gamer-form">
                {form.map((f, i) => (
                  <li
                    key={i}
                    title={FORM[f][1]}
                    className={cn(
                      'grid size-6 place-items-center rounded-full text-[11px] font-medium',
                      FORM[f][2],
                    )}
                  >
                    <span aria-hidden>{FORM[f][0]}</span>
                    <span className="sr-only">{FORM[f][1]}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-0.5 max-w-36 text-meta text-white/85">
                Your first match against a player starts this.
              </p>
            )}
          </div>
        </div>
      </div>
      <dl
        tabIndex={0}
        aria-label="My numbers"
        className={cn(
          // On a phone one row to swipe, so the games are near.
          'scrollbar-none mt-3 flex snap-x gap-px overflow-x-auto rounded-2xl bg-white/10 ring-1 ring-white/10 sm:mt-4 sm:grid sm:overflow-hidden',
          section === 'brain' ? 'sm:grid-cols-5 xl:grid-cols-10' : 'sm:grid-cols-7',
        )}
      >
        {stats.map((x) => (
          <div
            key={x.id}
            className="sc-gamer-stat flex min-w-[5.4rem] flex-1 snap-start flex-col items-center px-1.5 py-2.5 text-center sm:min-w-0"
            data-kind={x.id}
            data-testid={`gamer-${x.id}`}
          >
            <span className="sc-gamer-icon" aria-hidden>
              {x.icon}
            </span>
            <dd className="mt-1 max-w-full truncate text-title font-medium leading-tight">
              {x.value}
            </dd>
            <dt className="line-clamp-2 text-[11px] leading-tight text-white/70">{x.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
