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
  Flame,
  Medal,
  ShieldOff,
  Star,
  Swords,
  TrendingDown,
  Trophy,
} from 'lucide-react';
import { hubGameTitle, type MyGamingProfile } from '@sampledge/contracts';
import { useEngineChange } from '@/lib/engine';
import { useGamesApi } from '@/lib/games-hub';
import { ArenaCard } from './arena-card';
import { Rolling, type CardStat } from './card-parts';
import { MindCard } from './mind-card';
import '../../ranks/ranks.css';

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

/** Your gaming card on top of one half of the Gaming Center (docs/gaming-center.md → The card). */
export function GamingHeader({
  section = 'games',
  onOpen,
}: {
  section?: 'games' | 'brain';
  /** To the whole gaming profile. */
  onOpen?: () => void;
}) {
  const me = useMyGaming();
  // `self` comes with this version of the server: during an update the card waits.
  if (!me?.self)
    return (
      <div
        className={`${section === 'brain' ? 'sc-mind-wait' : 'sc-gamer-wait'} h-80 animate-pulse rounded-[1.75rem]`}
        aria-hidden
      />
    );
  const rank = me.card[section];
  const mine = me.ranks[section];
  const place = me[section].place;
  const near = section === 'games' && !me.ranks.games.game ? me.ranks.games.towards : null;
  const waiting = section === 'games' && !me.ranks.games.game;
  const placement = me.ranks.rules.placement;
  const { played, wins, losses, lossRate, run, bestRun } = me[section].people;
  const best = me[section].best;
  const up = mine.next ? me.ranks.rules[section][mine.next - 1]?.title : null;
  const earned = me.achievements.filter((a) => a.earnedAt).length;
  const progress = waiting ? Math.min(1, (near?.done ?? 0) / placement) : mine.progress;
  const stats: CardStat[] = [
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
          <span className="text-label opacity-85"> of {me.achievements.length}</span>
        </>
      ),
    },
  ];
  const Card = section === 'brain' ? MindCard : ArenaCard;
  return (
    <Card
      me={me}
      rank={rank}
      place={place}
      progress={progress}
      standing={
        waiting
          ? `${near?.done ?? 0} of ${placement} rated matches`
          : mine.rating
            ? `Rating ${mine.rating.toLocaleString('en-IN')}`
            : 'Play a round to get your rating'
      }
      ahead={
        !waiting && mine.rating && up && mine.left > 0
          ? `${mine.left.toLocaleString('en-IN')} more to ${up}`
          : null
      }
      stats={stats}
      onOpen={onOpen}
    />
  );
}
