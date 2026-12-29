'use client';
import { NonRedeemable } from '../rewards/policy';
import {
  DIFFICULTY_LABELS,
  OUTCOME_LABELS,
  anyGameById,
  fmtPct,
  hubGameTitle,
  recordRows,
  type GameOutcomeKind,
  type GameStats,
  type GameTally,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { BarChart3, ChevronDown, Trophy } from 'lucide-react';
import * as React from 'react';
import { ShareButton } from './share-dialog';

const VIEWS = [
  ['all', 'All games'],
  ['solo', 'On my own'],
  ['computer', 'Computer'],
  ['people', 'People'],
] as const;

/** Wins, draws and losses as one bar (games left early aren't part of it). */
function ResultBar({ t, className }: { t: GameTally; className?: string }) {
  const parts = [
    [t.winRate, 'bg-success'],
    [t.drawRate, 'bg-text-subtle'],
    [t.lossRate, 'bg-danger'],
  ] as const;
  return (
    <div
      role="img"
      aria-label={`${fmtPct(t.winRate)} won, ${fmtPct(t.drawRate)} drawn, ${fmtPct(t.lossRate)} lost`}
      className={cn('flex gap-0.5 overflow-hidden rounded-full bg-surface-raised', className)}
    >
      {parts.map(([w, c]) =>
        w ? (
          <div
            key={c}
            className={cn(c, 'transition-[width] duration-500')}
            style={{ width: `${w}%` }}
          />
        ) : null,
      )}
    </div>
  );
}

function Rows({ t }: { t: GameTally }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
      {recordRows(t).map((r) => (
        <div key={r.label}>
          <dt className="text-meta text-text-muted">{r.label}</dt>
          <dd className="text-body font-bold tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** My stats: the whole record, by who you played (docs/games-hub.md → Statistics). */
export function RecordCard({ stats }: { stats: GameStats }) {
  const [view, setView] = React.useState<(typeof VIEWS)[number][0]>('all');
  const t = view === 'all' ? stats.record : stats.byMode[view];
  const best = stats.bestPerformance;
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <BarChart3 className="h-5 w-5 text-text-muted" aria-hidden />
        <h2 className="flex-1 text-title font-bold">My record</h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Show results for">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn(
                'rounded-full px-3 py-1 text-meta font-semibold',
                view === id ? 'bg-accent text-accent-text' : 'bg-surface-raised text-text-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-display font-black tabular-nums text-success">
            {fmtPct(t.winRate)}
          </div>
          <div className="text-meta text-text-muted">Win rate</div>
        </div>
        {(
          [
            ['Won', t.wins, t.winRate, 'bg-success'],
            ['Drawn', t.draws, t.drawRate, 'bg-text-subtle'],
            ['Lost', t.losses, t.lossRate, 'bg-danger'],
          ] as const
        ).map(([label, n, pct, c]) => (
          <div key={label}>
            <div className="text-body font-bold tabular-nums">
              {n} <span className="text-meta font-medium text-text-muted">({fmtPct(pct)})</span>
            </div>
            <div className="flex items-center gap-1.5 text-meta text-text-muted">
              <span className={cn('h-2 w-2 rounded-full', c)} aria-hidden />
              {label}
            </div>
          </div>
        ))}
      </div>
      <ResultBar t={t} className="mb-4 h-2.5" />
      <Rows t={t} />
      {best && view === 'all' ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-warning/10 px-3 py-2">
          <Trophy className="h-5 w-5 text-warning" aria-hidden />
          <div className="min-w-0 flex-1 text-label">
            <span className="font-semibold">Best performance: </span>
            {hubGameTitle(best.game)}
            {best.difficulty ? `, ${DIFFICULTY_LABELS[best.difficulty]}` : ''}, score{' '}
            {best.score.toLocaleString('en-US')}
          </div>
          <span className="text-label font-bold tabular-nums">+{best.points}</span>
        </div>
      ) : null}
      <NonRedeemable className="mt-3" />
      <p className="mt-3 text-meta text-text-muted">
        Win rate is games won out of games completed, draws included. Games left early on your own
        are shown but don’t change it. Leaving a match against people counts as a loss.
      </p>
    </section>
  );
}

/** One line per game; opens to the full record for that game. */
export function PerGameRecords({ stats }: { stats: GameStats }) {
  const [all, setAll] = React.useState(false);
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {(all ? stats.perGame : stats.perGame.slice(0, 8)).map((g) => (
        <details key={g.game} className="group border-b border-border last:border-0">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5">
            <span className="text-xl">{anyGameById(g.game)?.emoji ?? '🎮'}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-medium">{hubGameTitle(g.game)}</span>
              <span className="block text-meta text-text-muted">
                {g.wins} won, {g.draws} drawn, {g.losses} lost
              </span>
            </span>
            <ResultBar t={g} className="hidden h-2 w-28 sm:flex" />
            <span className="w-14 text-right text-label font-bold tabular-nums">
              {fmtPct(g.winRate)}
            </span>
            <ChevronDown
              className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="px-4 pb-4 pt-1">
            <Rows t={g} />
            {g.wins > 0 ? (
              <div className="mt-3">
                <ShareButton kind="certificate" refId={g.game} label="Share a certificate" />
              </div>
            ) : null}
          </div>
        </details>
      ))}
      {stats.perGame.length > 8 ? (
        <button
          type="button"
          className="w-full px-4 py-2 text-label font-semibold text-accent"
          onClick={() => setAll(!all)}
        >
          {all ? 'Show fewer' : `Show all ${stats.perGame.length} games`}
        </button>
      ) : null}
    </div>
  );
}

export function OutcomePill({ outcome }: { outcome: GameOutcomeKind }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-meta font-semibold',
        outcome === 'win'
          ? 'bg-success/15 text-success'
          : outcome === 'loss'
            ? 'bg-danger/10 text-danger'
            : 'bg-surface-raised text-text-muted',
      )}
    >
      {OUTCOME_LABELS[outcome]}
    </span>
  );
}
