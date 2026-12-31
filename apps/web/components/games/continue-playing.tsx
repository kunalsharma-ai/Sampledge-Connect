'use client';
import * as React from 'react';
import { Clock, Play, RotateCcw, Trash2 } from 'lucide-react';
import { HUB_GAME_BY_ID, sectionOfGame, type UnfinishedGame } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { lastPlayed, useGamesApi, useUnfinishedGames } from '@/lib/games-hub';
import { ConfirmDialog } from './confirm-dialog';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Vs computer · Hard", "Daily challenge", "Solo · Easy". */
export function sessionModeLabel(x: Pick<UnfinishedGame, 'mode' | 'difficulty' | 'daily'>) {
  if (x.daily) return 'Daily challenge';
  return `${x.mode === 'computer' ? 'Vs computer' : 'Solo'} · ${cap(x.difficulty)}`;
}

/**
 * Continue playing (docs/games-hub.md → Resume): every unfinished solo or vs-computer game,
 * last played first, with progress, level, last played and Resume / Restart. Saved on the
 * server as you play, so the list is the same on every device and survives refreshes,
 * sign-outs and crashes.
 */
export function ContinuePlaying({
  onResume,
  onStarted,
  game,
  section,
  title = 'Continue playing',
}: {
  onResume: (x: UnfinishedGame) => void;
  /** Restart started a new game: open it. */
  onStarted: (x: UnfinishedGame) => void;
  /** Only this game's sessions (game detail). */
  game?: string;
  /** Only games of this division of the Gaming Center. */
  section?: 'games' | 'brain';
  title?: string;
}) {
  const { list, error, reload, setList } = useUnfinishedGames();
  const api = useGamesApi();
  const { toast } = useToast();
  const [restart, setRestart] = React.useState<UnfinishedGame | null>(null);
  const [end, setEnd] = React.useState<UnfinishedGame | null>(null);
  const rows = (list ?? []).filter(
    (x) => (!game || x.game === game) && (!section || sectionOfGame(x.game) === section),
  );
  if (error && !list)
    return (
      <div className="rounded-2xl border border-danger/40 bg-danger/10 p-4 text-body text-danger">
        Your saved games didn’t load: {error}{' '}
        <button type="button" className="underline" onClick={() => void reload()}>
          Try again
        </button>
      </div>
    );
  if (!list || !rows.length) return null;
  return (
    <section data-testid="continue-playing">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
        <h2 className="flex items-center gap-1.5 text-title font-bold text-text">
          <Play className="size-5 text-accent" /> {title}
        </h2>
        <span className="text-meta text-text-muted">
          {rows.length} unfinished · saved on every device
        </span>
      </div>
      <div className={cn('grid gap-3', game ? '' : 'sm:grid-cols-2 lg:grid-cols-3')}>
        {rows.map((x) => {
          const g = HUB_GAME_BY_ID[x.game];
          if (!g) return null;
          const pct = x.progress?.pct ?? null;
          return (
            <div
              key={x.sessionId}
              data-testid="resume-card"
              className="group flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => onResume(x)}
                className="flex items-center gap-3 text-left"
                title={`Resume ${g.title}`}
              >
                <span
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl"
                  style={{ background: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})` }}
                >
                  {g.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-bold text-text">{g.title}</span>
                  <span className="block truncate text-meta text-text-muted">
                    {sessionModeLabel(x)}
                    {x.progress?.level ? ` · ${x.progress.level}` : ''}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-meta text-text-subtle">
                    <Clock className="size-3" /> {lastPlayed(x.updatedAt)}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-title font-black text-text">
                    {pct === null ? '–' : `${Math.round(pct)}%`}
                  </span>
                  <span className="block text-meta text-text-muted">done</span>
                </span>
              </button>
              <div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-surface-raised"
                  role="progressbar"
                  aria-valuenow={pct ?? undefined}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${g.title} progress`}
                  title={x.progress?.stage ?? 'In progress'}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct ?? 8}%`,
                      background: `linear-gradient(90deg, ${g.colors[0]}, ${g.colors[1]})`,
                      opacity: pct === null ? 0.4 : 1,
                    }}
                  />
                </div>
                <div className="mt-1 flex justify-between gap-2 text-meta text-text-muted">
                  <span className="truncate">
                    {x.progress?.stage ?? (x.moves ? `${x.moves} moves made` : 'Not started yet')}
                  </span>
                  {x.progress?.score ? <span>{x.progress.score} pts so far</span> : null}
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1" onClick={() => onResume(x)}>
                  <Play /> Resume
                </Button>
                {!x.daily ? (
                  <Button size="sm" variant="secondary" onClick={() => setRestart(x)}>
                    <RotateCcw /> Restart
                  </Button>
                ) : null}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`End ${g.title}`}
                  title="End this game"
                  onClick={() => setEnd(x)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      <ConfirmDialog
        open={!!restart}
        title={`Restart ${restart ? (HUB_GAME_BY_ID[restart.game]?.title ?? '') : ''}?`}
        description="Your saved progress for this game is lost and a new game starts from the beginning. It earns no SampCoins."
        confirm="Restart game"
        tone="danger"
        onClose={() => setRestart(null)}
        onConfirm={async () => {
          const x = restart!;
          try {
            const s = await api.restartSolo(x.sessionId);
            setRestart(null);
            setList((l) => (l ?? []).filter((y) => y.sessionId !== x.sessionId));
            onStarted({ ...x, sessionId: s.sessionId, progress: null, moves: 0 });
          } catch (e) {
            toast({ tone: 'danger', title: 'Couldn’t restart', description: (e as Error).message });
          }
        }}
      />
      <ConfirmDialog
        open={!!end}
        title="End this game?"
        description="It leaves Continue playing for good and earns no SampCoins. Finished games stay in your history."
        confirm="End game"
        tone="danger"
        onClose={() => setEnd(null)}
        onConfirm={async () => {
          const x = end!;
          try {
            const s = await api.solo(x.sessionId);
            await api.finishSolo(x.sessionId, s.log, s.elapsedMs, true);
            setEnd(null);
            setList((l) => (l ?? []).filter((y) => y.sessionId !== x.sessionId));
            toast({ tone: 'success', title: 'Game ended' });
          } catch (e) {
            toast({ tone: 'danger', title: 'Couldn’t end it', description: (e as Error).message });
          }
        }}
      />
    </section>
  );
}
