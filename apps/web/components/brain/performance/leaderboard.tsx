'use client';
import * as React from 'react';
import {
  PERF_BOARDS,
  PERF_CATEGORY_INFO,
  type BrainPerfMe,
  type PerfBoard,
  type PerfBoardPeriod,
  type PerfBoardScope,
} from '@sampledge/contracts';
import { Button, Avatar, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { rankStep } from '@/lib/player-ranks';
import { useBrainPerfApi, useBrainPerfLive } from '@/lib/brain-performance';
import { Section } from './parts';
import { avatarUrl } from '../../workspace/helpers';

const PERIODS: [PerfBoardPeriod, string][] = [
  ['week', 'Weekly'],
  ['month', 'Monthly'],
  ['all', 'All-time'],
];
const SCOPES: [Exclude<PerfBoardScope, 'off'>, string][] = [
  ['team', 'My team'],
  ['department', 'Department'],
  ['org', 'Organization'],
];
const OPT: [PerfBoardScope, string][] = [
  ['off', 'Private (not shown)'],
  ['team', 'My teams'],
  ['department', 'My department'],
  ['org', 'Whole organization'],
];
const boardLabel = (b: PerfBoard) => (b === 'overall' ? 'Overall' : PERF_CATEGORY_INFO[b].label);

/** 6. Employee leaderboard: opt-in only, filters by board/period/scope/department/team. */
export function PerfLeaderboard({ me, onPrefs }: { me: BrainPerfMe; onPrefs: () => void }) {
  const api = useBrainPerfApi();
  const { toast } = useToast();
  const [board, setBoard] = React.useState<PerfBoard>('overall');
  const [period, setPeriod] = React.useState<PerfBoardPeriod>('all');
  const [scope, setScope] = React.useState<Exclude<PerfBoardScope, 'off'>>(
    me.rules.leaderboard === 'off' ? 'team' : me.rules.leaderboard,
  );
  const [department, setDepartment] = React.useState('');
  const [team, setTeam] = React.useState('');
  const [opt, setOpt] = React.useState<PerfBoardScope>(me.prefs.leaderboard);
  const read = React.useCallback(
    () => api.board({ board, period, scope, department, team }),
    [api, board, period, scope, department, team],
  );
  const { data, error, reload } = useBrainPerfLive(read);
  if (me.rules.leaderboard === 'off')
    return (
      <StateView
        state="empty"
        title="Leaderboards are off"
        description="Your workspace has turned Brain Performance leaderboards off. Your own dashboard still works."
      />
    );
  const top = data?.entries.slice(0, 3) ?? [];
  const order = [top[1], top[0], top[2]];
  const allowed = SCOPES.filter(
    ([s]) =>
      SCOPES.findIndex(([x]) => x === s) <= SCOPES.findIndex(([x]) => x === me.rules.leaderboard),
  );
  return (
    <div className="flex flex-col gap-5" data-testid="bp-leaderboard">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-3">
        <div className="text-label">
          <b>Show me on leaderboards:</b>{' '}
          <span className="text-text-muted">private by default, you choose how wide</span>
        </div>
        <select
          aria-label="Show me on leaderboards"
          className="h-9 rounded-full border border-border bg-surface px-3 text-label"
          value={opt}
          onChange={async (e) => {
            const v = e.target.value as PerfBoardScope;
            setOpt(v);
            try {
              const r = await api.setPrefs(v);
              setOpt(r.leaderboard);
              toast({
                title: r.leaderboard === 'off' ? 'You are private' : 'You appear on leaderboards',
                tone: 'success',
              });
              onPrefs();
              void reload();
            } catch (err) {
              toast({ title: (err as Error).message, tone: 'danger' });
            }
          }}
        >
          {OPT.filter(
            ([s]) =>
              s === 'off' ||
              OPT.findIndex(([x]) => x === s) <= OPT.findIndex(([x]) => x === me.rules.leaderboard),
          ).map(([s, l]) => (
            <option key={s} value={s}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {PERF_BOARDS.map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={board === b}
              onClick={() => setBoard(b)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta font-semibold',
                board === b
                  ? 'border-transparent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted',
              )}
            >
              {b === 'overall' ? '🧠' : PERF_CATEGORY_INFO[b].emoji} {boardLabel(b)}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <select
            aria-label="Period"
            className="h-9 rounded-full border border-border bg-surface px-3 text-label"
            value={period}
            onChange={(e) => setPeriod(e.target.value as PerfBoardPeriod)}
          >
            {PERIODS.map(([p, l]) => (
              <option key={p} value={p}>
                {l}
              </option>
            ))}
          </select>
          <select
            aria-label="Who"
            className="h-9 rounded-full border border-border bg-surface px-3 text-label"
            value={scope}
            onChange={(e) => setScope(e.target.value as never)}
          >
            {allowed.map(([s, l]) => (
              <option key={s} value={s}>
                {l}
              </option>
            ))}
          </select>
          {data?.departments.length ? (
            <select
              aria-label="Department"
              className="h-9 rounded-full border border-border bg-surface px-3 text-label"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">All departments</option>
              {data.departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : null}
          {data?.teams.length ? (
            <select
              aria-label="Team"
              className="h-9 rounded-full border border-border bg-surface px-3 text-label"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
            >
              <option value="">All teams</option>
              {data.teams.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {error ? (
        <StateView
          state="error"
          title="Couldn't load the leaderboard"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Try again
            </Button>
          }
        />
      ) : null}
      {!data && !error ? <StateView state="loading" title="Loading…" /> : null}
      {data && !data.entries.length ? (
        <StateView
          state="empty"
          title="Nobody here yet"
          description="People appear once they choose to show their scores."
        />
      ) : null}
      {top.length ? (
        <div className="grid grid-cols-3 items-end gap-3" data-testid="bp-podium">
          {order.map((e, i) =>
            e ? (
              <div
                key={e.userId}
                className={cn(
                  'bp-podium flex flex-col items-center gap-1 rounded-3xl border border-border p-4 text-center',
                  e.rank === 1 ? 'pb-8' : e.rank === 2 ? 'pb-5' : 'pb-3',
                )}
                style={{
                  animationDelay: `${i * 140}ms`,
                  background: `linear-gradient(180deg, ${['#C0C0C0', '#FACC15', '#CD7F32'][i]}33, transparent), var(--sc-color-surface)`,
                }}
              >
                <div className={cn('text-3xl', e.rank === 1 && 'bp-crown')}>
                  {e.rank === 1 ? '👑' : e.rank === 2 ? '🥈' : '🥉'}
                </div>
                <Avatar
                  profileId={e.userId}
                  name={e.name}
                  src={avatarUrl(e.avatarUrl)}
                  size={e.rank === 1 ? 'lg' : 'md'}
                />
                <PersonLink
                  as="div"
                  userId={e.me ? null : e.userId}
                  name={e.name}
                  className="w-full truncate text-label font-bold"
                />
                <div className="text-meta text-text-muted">{e.department ?? '—'}</div>
                <div className="text-title font-black tabular-nums">{e.score}</div>
                <div className="text-meta">{rankStep('brain', e.brainLevel).title}</div>
              </div>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      ) : null}
      {data?.entries.length ? (
        <Section
          title={`${boardLabel(board)} · ${PERIODS.find(([p]) => p === period)![1]}`}
          subtitle="Game-based performance score"
        >
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="w-full text-label">
              <thead className="text-meta text-text-muted">
                <tr className="text-left">
                  <th className="p-3">Rank</th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Department</th>
                  <th className="p-3 text-right">Score</th>
                  <th className="p-3">Level</th>
                  <th className="p-3 text-right">SampCoins</th>
                  <th className="p-3 text-right">Games</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e, i) => (
                  <tr
                    key={e.userId}
                    className={cn('sc-game-row border-t border-border', e.me && 'bg-accent-soft')}
                    style={{ animationDelay: `${i * 40}ms` }}
                  >
                    <td className="p-3 font-bold tabular-nums">#{e.rank}</td>
                    <td className="p-3">
                      <span className="flex items-center gap-2">
                        <Avatar
                          profileId={e.userId}
                          name={e.name}
                          src={avatarUrl(e.avatarUrl)}
                          size="sm"
                        />
                        <PersonLink
                          userId={e.me ? null : e.userId}
                          name={e.name}
                          className="font-semibold"
                        />
                        {e.me ? <span className="text-meta text-accent">(you)</span> : null}
                      </span>
                    </td>
                    <td className="p-3 text-text-muted">
                      {e.department ?? '—'}
                      {e.team ? ` · ${e.team}` : ''}
                    </td>
                    <td className="p-3 text-right font-bold tabular-nums">{e.score}</td>
                    <td className="p-3">{rankStep('brain', e.brainLevel).title}</td>
                    <td className="p-3 text-right tabular-nums">{e.points.toLocaleString('en')}</td>
                    <td className="p-3 text-right tabular-nums">{e.games}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}
      {data ? (
        <p className="text-meta text-text-muted">
          {data.mine.rank
            ? `Your place on this board: #${data.mine.rank} (${data.mine.score})${data.mine.optedIn ? '' : ' · only you can see this'}`
            : 'Play a game in this category to get a place on this board.'}
        </p>
      ) : null}
    </div>
  );
}
