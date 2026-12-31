'use client';
/**
 * You as a player, on top of Games (docs/gaming-profile.md → The header): SampCoins, rank and the
 * results of finished matches against people. All of it is what the server has counted.
 */
import * as React from 'react';
import { ChevronRight, Gauge, ShieldHalf, Swords, Trophy } from 'lucide-react';
import { rankColors, type MyGamingProfile } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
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
  if (!me) return <div className="sc-gamer h-44 animate-pulse rounded-3xl sm:h-36" aria-hidden />;
  const rank = me.card[section];
  const place = me[section].place;
  const near = section === 'games' && !me.ranks.games.game ? me.ranks.games.towards : null;
  const { played, wins, losses, winRate } = me.people;
  const stats: [string, string, React.ReactNode, React.ReactNode][] = [
    [
      'coins',
      'SampCoins',
      <SampCoin key="i" className="text-[1.35rem]" />,
      <Rolling key="v" to={me.card.coins ?? 0} />,
    ],
    ['wins', 'Battles won', <Trophy key="i" />, <Rolling key="v" to={wins} />],
    ['losses', 'Battles lost', <ShieldHalf key="i" />, <Rolling key="v" to={losses} />],
    ['played', 'Matches played', <Swords key="i" />, <Rolling key="v" to={played} />],
    [
      'rate',
      'Win rate',
      <Gauge key="i" />,
      winRate === null ? (
        '–'
      ) : (
        <React.Fragment key="v">
          <Rolling to={winRate} />%
        </React.Fragment>
      ),
    ],
  ];
  const who = (
    <>
      <PlayerFace avatar={me.card.avatar} name={me.card.name} size={56} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-title font-bold">{me.card.name}</span>
        <span className="block truncate text-meta text-white/80">
          {me.card.playerId}
          {place ? ` · #${place} by rating` : ''}
        </span>
      </span>
    </>
  );
  return (
    <section
      className={cn('sc-gamer rounded-3xl p-3 text-white sm:p-4', className)}
      data-system={section}
      style={{ ['--rank-a' as string]: rankColors(section, rank.art)[0] }}
      aria-label="My gaming profile"
      data-testid="gaming-header"
    >
      <div className="flex flex-wrap items-center gap-3">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="flex min-w-0 flex-1 basis-52 items-center gap-3 rounded-2xl p-1 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            data-testid="gaming-header-open"
          >
            {who}
            <ChevronRight className="size-5 shrink-0 opacity-80" aria-hidden />
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 basis-52 items-center gap-3 p-1">{who}</div>
        )}
        <div
          className="flex min-w-0 flex-1 basis-52 items-center gap-2 rounded-2xl bg-white/10 px-3 py-1.5"
          data-testid="gamer-rank"
        >
          <Emblem system={section} art={rank.art} size={56} />
          <span className="min-w-0">
            <span className="block text-meta text-white/80">My rank</span>
            <span className="block truncate text-title font-black">{rank.title}</span>
            {near ? (
              <span className="block truncate text-meta text-white/80">
                {near.done} of {me.ranks.rules.placement} rated matches
              </span>
            ) : null}
          </span>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-6 gap-2 lg:grid-cols-5">
        {stats.map(([id, label, icon, value], i) => (
          <div
            key={id}
            className={cn(
              'sc-gamer-stat flex min-w-0 flex-col items-center rounded-2xl px-1.5 py-2.5 text-center lg:col-span-1',
              i < 2 ? 'col-span-3' : 'col-span-2',
            )}
            data-kind={id}
            data-testid={`gamer-${id}`}
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <span className="sc-gamer-icon" aria-hidden>
              {icon}
            </span>
            <dd className="mt-1 max-w-full truncate text-headline font-black leading-none">
              {value}
            </dd>
            <dt className="mt-1 text-meta text-white/80">{label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
