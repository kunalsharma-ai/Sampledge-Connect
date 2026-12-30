'use client';
import * as React from 'react';
import { BarChart3, HeartPulse, LayoutDashboard } from 'lucide-react';
import { hubGameTitle, type GamesInsights, type GamesOverview } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCompetitionLive } from '@/lib/game-competition';
import { Card } from './teams';

function useControlApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const get = async <T,>(path: string) =>
      apiRequest<T>('GET', path, { token: await getAccessToken() });
    return {
      overview: () => get<GamesOverview>('/v1/games/admin/overview'),
      insights: () => get<GamesInsights>('/v1/games/admin/insights'),
    };
  }, [getAccessToken]);
}

/** Game settings → top: every module at a glance, the change history, and the numbers. */
export function GamesControlCentre() {
  const api = useControlApi();
  const o = useCompetitionLive(React.useCallback(() => api.overview(), [api])).data;
  const i = useCompetitionLive(React.useCallback(() => api.insights(), [api])).data;
  const jump = (anchor: string) =>
    document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const max = Math.max(1, ...(i?.weeks.map((w) => w.games) ?? [1]));
  return (
    <div className="grid gap-4 lg:col-span-2 lg:grid-cols-3" data-testid="games-control-centre">
      <Card title="Control centre" icon={<LayoutDashboard />} className="lg:col-span-2">
        {o ? (
          <>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {o.modules.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => jump(m.anchor)}
                    className="flex w-full items-start gap-2 rounded-xl border border-border bg-surface-raised p-3 text-left hover:border-border-strong"
                  >
                    <span
                      className={cn(
                        'mt-1 size-2.5 shrink-0 rounded-full',
                        m.on ? 'bg-emerald-500' : 'bg-slate-400',
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold">
                        {m.label}{' '}
                        <span
                          className={cn('text-meta', m.on ? 'text-emerald-600' : 'text-text-muted')}
                        >
                          {m.on ? 'On' : 'Off'}
                        </span>
                      </span>
                      <span className="block text-meta text-text-muted">{m.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer text-label font-semibold">
                Change history ({o.history.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-meta">
                {o.history.map((h) => (
                  <li key={`${h.area}-${h.version}`} className="flex justify-between gap-2">
                    <span>
                      {h.label} · version {h.version} · {h.by}
                    </span>
                    <span className="text-text-muted">{new Date(h.at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <p className="text-meta text-text-muted">Loading…</p>
        )}
      </Card>
      <Card title="Wellbeing and fairness" icon={<HeartPulse />} className="self-start">
        {i ? (
          <ul className="flex flex-col gap-2 text-body">
            <li>
              <span className="font-bold">{i.wellbeing.heavyPlayers}</span>{' '}
              {i.wellbeing.heavyPlayers === 1 ? 'person' : 'people'} finished over 40 games in the
              last 7 days.
            </li>
            <li>
              SampCoins taken away are{' '}
              <span className="font-bold">{i.wellbeing.deductionShare}%</span> of SampCoins won in
              competitive play.
            </li>
            <li>
              <span className="font-bold">{i.competition.disputes}</span> disputed{' '}
              {i.competition.disputes === 1 ? 'result' : 'results'} in 30 days.
            </li>
          </ul>
        ) : null}
      </Card>
      <Card
        title="Last 30 days"
        icon={<BarChart3 />}
        className="lg:col-span-3"
        testId="games-insights"
      >
        {i ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['Players', `${i.players30} of ${i.members}`],
                  ['Taking part', `${i.participation}%`],
                  ['Played this week', i.players7],
                  ['Games finished', i.games30],
                  ['SampCoins from play', i.points.play],
                  ['Prizes paid', i.points.prizes],
                  ['Competitive won', i.points.won],
                  ['Competitive lost', i.points.lost],
                ] as [string, string | number][]
              ).map(([label, v]) => (
                <div key={label} className="rounded-xl bg-surface-raised p-2">
                  <div className="text-meta text-text-muted">{label}</div>
                  <div className="text-title font-black tabular-nums">{v}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-2 text-label font-semibold">Games per week</div>
              <div className="flex h-40 items-end gap-1" role="img" aria-label="Games per week">
                {i.weeks.map((w) => (
                  <div key={w.week} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-meta tabular-nums">{w.games}</span>
                    <div
                      className="w-full rounded-t bg-accent"
                      style={{ height: `${Math.max(4, (w.games / max) * 110)}px` }}
                      title={`${w.week}: ${w.games} games, ${w.players} players`}
                    />
                    <span className="text-[10px] text-text-muted">{w.week.slice(5)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <div>
                <div className="mb-1 text-label font-semibold">Most played</div>
                <ol className="flex flex-col gap-1 text-body">
                  {i.topGames.map((g) => (
                    <li key={g.game} className="flex justify-between">
                      <span>{hubGameTitle(g.game)}</span>
                      <span className="text-text-muted">
                        {g.plays} plays · {g.players} players
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="text-meta text-text-muted">
                {(
                  [
                    [i.competition.matches, '1v1 match', '1v1 matches'],
                    [i.competition.battles, 'team battle', 'team battles'],
                    [i.competition.tournaments, 'tournament', 'tournaments'],
                    [i.competition.teams, 'team', 'teams'],
                    [i.competition.cheers, 'cheer', 'cheers'],
                  ] as const
                )
                  .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
                  .join(' · ')}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-meta text-text-muted">Loading…</p>
        )}
      </Card>
    </div>
  );
}
