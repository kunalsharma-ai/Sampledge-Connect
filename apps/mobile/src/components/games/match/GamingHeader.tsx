import { hubGameTitle, type MyGamingProfile } from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useGamesApi } from '../../../lib/gamesHub';
import { useWorkspace } from '../../../state/AppProvider';
import { ArenaCard } from './ArenaCard';
import type { CardStat } from './cardParts';
import { MindCard } from './MindCard';

/** Your gaming profile, read again a moment after a match or a reward has been counted. */
function useMyGaming(): MyGamingProfile | null {
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const [me, setMe] = useState<MyGamingProfile | null>(null);
  const load = useCallback(
    () =>
      void api.match
        .me()
        .then(setMe)
        .catch(() => undefined),
    [api],
  );
  useEffect(() => {
    load();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 700);
    };
    const offs = [engine.events.on('games', soon), engine.events.on('streaks', soon)];
    return () => {
      if (timer) clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, [engine, load]);
  return me;
}

/** You as a player, on top of both halves: the same as on the web (docs/gaming-center.md). */
export function GamingHeader({
  section = 'games',
  onOpen,
}: {
  section?: 'games' | 'brain';
  onOpen?: () => void;
}) {
  const me = useMyGaming();
  // `self` comes with this version of the server.
  if (!me?.self) return null;
  const mine = me.ranks[section];
  const waiting = section === 'games' && !me.ranks.games.game;
  const done = me.ranks.games.towards?.done ?? 0;
  const placement = me.ranks.rules.placement;
  const { played, wins, losses, lossRate, run, bestRun } = me[section].people;
  const best = me[section].best;
  const stats: CardStat[] = [
    { id: 'played', label: 'Matches', icon: 'flash', value: played },
    { id: 'wins', label: 'Wins', icon: 'trophy', value: wins },
    { id: 'losses', label: 'Defeats', icon: 'shield-half', value: losses },
    {
      id: 'loss-rate',
      label: 'Loss rate',
      icon: 'trending-down',
      value: lossRate === null ? '–' : `${lossRate}%`,
    },
    { id: 'run', label: 'Winning streak', icon: 'flame', value: run },
    { id: 'best-run', label: 'Best streak', icon: 'medal', value: bestRun },
    ...(section === 'brain'
      ? ([
          {
            id: 'practice',
            label: 'Practice streak',
            icon: 'calendar',
            value: `${me.practice.streak} ${me.practice.streak === 1 ? 'day' : 'days'}`,
          },
          {
            id: 'practice-days',
            label: 'Practice days',
            icon: 'calendar-number',
            value: me.practice.days,
          },
          {
            id: 'best',
            label: best ? `Best score, ${hubGameTitle(best.game)}` : 'Best score',
            icon: 'star',
            value: best ? best.score.toLocaleString('en-IN') : '–',
          },
        ] satisfies CardStat[])
      : []),
    {
      id: 'achievements',
      label: 'Achievements',
      icon: 'ribbon',
      value: `${me.achievements.filter((a) => a.earnedAt).length} of ${me.achievements.length}`,
    },
  ];
  const Card = section === 'brain' ? MindCard : ArenaCard;
  return (
    <Card
      me={me}
      rank={me.card[section]}
      place={me[section].place}
      progress={waiting ? Math.min(1, done / placement) : mine.progress}
      standing={
        waiting
          ? `${done} of ${placement} rated matches`
          : mine.rating
            ? `Rating ${mine.rating.toLocaleString('en-IN')}`
            : 'Play a round to get your rating'
      }
      stats={stats}
      onOpen={onOpen}
    />
  );
}
