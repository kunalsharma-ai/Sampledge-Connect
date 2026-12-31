'use client';
import * as React from 'react';
import type { Division, MyGamingProfile } from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { useEngineChange } from '@/lib/engine';
import { Badges, Boards } from '../gaming-profile/screen';
import { PerformancePage } from './performance';
import { PlayerRankCard } from '../ranks/rank-card';
import { RankCard } from '../rankings/rank-card';

/** Your gaming profile, kept fresh: one read for the achievements and the boards. */
function useProfile() {
  const api = useGamesApi();
  const [p, setP] = React.useState<MyGamingProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(
    () =>
      void api.match.me().then(
        (x) => {
          setP(x);
          setError(null);
        },
        (e) => setError((e as Error).message),
      ),
    [api],
  );
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  return { p, error, load };
}

function WithProfile({ children }: { children: (p: MyGamingProfile) => React.ReactNode }) {
  const { p, error, load } = useProfile();
  if (p) return children(p);
  return error ? (
    <StateView
      state="error"
      title="This didn’t load"
      description={error}
      action={<Button onClick={load}>Try again</Button>}
    />
  ) : (
    <StateView state="loading" title="Loading…" />
  );
}

/** Your rank in this division and all achievements, earned and still to earn. */
export function AchievementsPage({ division }: { division: Division }) {
  return (
    <div className="flex flex-col gap-5" data-testid="center-achievements-page">
      <PlayerRankCard system={division} />
      <WithProfile>{(p) => <Badges p={p} division={division} />}</WithProfile>
    </div>
  );
}

/** How somebody's play goes, week by week. */
export function ProgressPage({ division }: { division: Division }) {
  return <WithProfile>{(p) => <PerformancePage p={p} division={division} />}</WithProfile>;
}

/** Players by rank, week, month, all time and cups; it opens on this division's board. */
export function BoardsPage({ division }: { division: Division }) {
  return (
    <div className="flex flex-col gap-5" data-testid="center-boards">
      <RankCard board={division} />
      <WithProfile>{(p) => <Boards p={p} division={division} />}</WithProfile>
    </div>
  );
}
