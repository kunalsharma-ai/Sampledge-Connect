'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { PointsNote } from '../rewards/policy';
import { ArrowLeft, RotateCcw, Trophy, Medal } from 'lucide-react';
import {
  computerScore,
  BRAIN_CATEGORY_BY_ID,
  DIFFICULTY_COLORS,
  DIFFICULTY_EMOJI,
  DIFFICULTY_LABELS,
  type BrainGame,
  type Difficulty,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { ComputerContext, type BrainRun } from '@/lib/brain';
import { FULL_SCREEN, useEscapeFull, useGrowScreen, usePlayScreen } from '@/lib/play-screen';
import { FullViewButton } from '../games/play-view';
import { useShortcut } from '@/lib/shortcuts';
import { CategoryBackdrop } from './patterns';
import './brain.css';

export function LevelBadge({ d, className }: { d: Difficulty; className?: string }) {
  const [a, b] = DIFFICULTY_COLORS[d];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-meta font-semibold text-white',
        className,
      )}
      style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
    >
      {DIFFICULTY_EMOJI[d]} {DIFFICULTY_LABELS[d]}
    </span>
  );
}

/**
 * The frame every arena run shares: header with level and leave, a 3-2-1 countdown before
 * the clock starts, sending to the server, and the verified result.
 */
export function RunFrame<S>({
  game,
  difficulty,
  run,
  onExit,
  onAgain,
  clock,
  children,
  result,
  countdown = true,
  intro,
}: {
  game: BrainGame;
  difficulty: Difficulty;
  run: BrainRun<S>;
  onExit: () => void;
  onAgain?: () => void;
  /** Right side of the header while playing (time left, question n of m). */
  clock?: React.ReactNode;
  children: React.ReactNode;
  /** Game-specific numbers under the result (graphs, missed questions). */
  result?: React.ReactNode;
  /** Typing starts on the first key instead of a countdown. */
  countdown?: boolean;
  /** Shown over the board before the countdown (Typing: "start typing"). */
  intro?: React.ReactNode;
}) {
  const cat = BRAIN_CATEGORY_BY_ID[game.arena];
  const [count, setCount] = React.useState<number | null>(null);
  const { phase, begin } = run;
  const computer = React.useContext(ComputerContext);
  const mark = computer ? computerScore(game.solo ?? game.id, difficulty) : null;
  React.useEffect(() => {
    if (phase !== 'ready') return;
    if (!countdown) {
      // Clock starts with the first action; the board calls begin().
      return;
    }
    let n = 3;
    setCount(n);
    const id = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        window.clearInterval(id);
        setCount(null);
        begin();
      } else setCount(n);
    }, 800);
    return () => window.clearInterval(id);
  }, [phase, countdown, begin]);

  const screen = usePlayScreen();
  useShortcut('game.fullscreen', screen.toggle);
  useEscapeFull(screen.full, screen.toggle);
  const board = React.useRef<HTMLDivElement>(null);
  useGrowScreen(board, screen.full && (phase === 'ready' || phase === 'playing'));

  const leave = () => {
    if (run.phase === 'playing') void run.finish(true);
    onExit();
  };

  return (
    <div
      className={cn('flex min-h-full w-full flex-col', screen.full && FULL_SCREEN)}
      data-testid="brain-run"
      data-play-full={screen.full || undefined}
    >
      <div className="relative overflow-hidden in-data-play-full:sticky in-data-play-full:top-0 in-data-play-full:z-30 in-data-play-full:shrink-0">
        <CategoryBackdrop cat={cat} className="absolute inset-0 size-full" animated={false} />
        <div className="absolute inset-0 bg-black/35" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-3 px-4 py-3 text-white in-data-play-full:flex-nowrap in-data-play-full:gap-2 in-data-play-full:px-2 in-data-play-full:py-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="text-white hover:bg-white/15 hover:text-white"
            onClick={leave}
            aria-label={run.phase === 'playing' ? 'Leave (counts as quitting)' : 'Back'}
          >
            <ArrowLeft /> {run.phase === 'playing' ? 'Leave' : 'Back'}
          </Button>
          <span className="text-2xl in-data-play-full:hidden" aria-hidden>
            {game.emoji}
          </span>
          <div className="min-w-0">
            <div className="truncate text-h3 font-bold">{game.title}</div>
            <div className="text-meta opacity-85 in-data-play-full:hidden">{cat.short}</div>
          </div>
          <LevelBadge d={difficulty} className="bg-black/20 max-sm:in-data-play-full:hidden" />
          {computer ? (
            <span
              className="whitespace-nowrap rounded-full bg-black/25 px-2.5 py-0.5 text-meta font-semibold"
              data-testid="brain-computer"
            >
              🤖 {mark === null ? 'Reach the computer’s mark' : `Beat ${mark.toLocaleString()}`}
            </span>
          ) : null}
          <div className="ml-auto text-h3 font-bold tabular-nums">
            {run.phase === 'playing' ? clock : null}
          </div>
          <FullViewButton full={screen.full} onClick={screen.toggle} />
        </div>
      </div>
      <div className="relative flex flex-1 flex-col">
        {run.phase === 'starting' ? (
          <StateView state="loading" title="Getting your round ready…" />
        ) : run.phase === 'error' ? (
          <StateView
            state="error"
            title="Something went wrong"
            description={run.error ?? undefined}
            action={
              <Button onClick={onAgain ?? run.restart}>
                <RotateCcw /> Try again
              </Button>
            }
          />
        ) : run.phase === 'finishing' ? (
          <div className="flex flex-col items-center gap-3 py-24 text-text-muted" role="status">
            <AnimatedLogo className="size-14" />
            The server is checking your round…
          </div>
        ) : run.phase === 'done' ? (
          <ResultPanel game={game} run={run} onExit={onExit} onAgain={onAgain ?? run.restart}>
            {result}
          </ResultPanel>
        ) : (
          <>
            <div ref={board} className="w-full in-data-play-full:my-auto">
              {children}
            </div>
            {run.phase === 'ready' && countdown && count !== null ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-bg/70 backdrop-blur-sm">
                <div key={count} className="sc-brain-count text-[7rem] font-black text-accent">
                  {count}
                </div>
              </div>
            ) : null}
            {run.phase === 'ready' && !countdown ? intro : null}
          </>
        )}
      </div>
    </div>
  );
}

function ResultPanel<S>({
  game,
  run,
  onExit,
  onAgain,
  children,
}: {
  game: BrainGame;
  run: BrainRun<S>;
  onExit: () => void;
  onAgain: () => void;
  children?: React.ReactNode;
}) {
  const r = run.result;
  const computer = React.useContext(ComputerContext);
  if (!r) return null;
  const won = r.won;
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6"
      data-testid="brain-result"
    >
      <div className="sc-brain-rise flex flex-col items-center gap-2 text-center">
        <div
          className={cn(
            'sc-brain-trophy flex size-20 items-center justify-center rounded-full text-white shadow-lg',
            won
              ? 'bg-gradient-to-br from-amber-400 to-orange-500'
              : 'bg-gradient-to-br from-slate-400 to-slate-600',
          )}
        >
          {won ? <Trophy className="size-10" /> : <Medal className="size-10" />}
        </div>
        <h2 className="text-h2 font-extrabold">
          {computer
            ? won
              ? 'You beat the computer!'
              : 'The computer wins this one'
            : won
              ? 'Level passed!'
              : 'Round complete'}
        </h2>
        <p className="text-body text-text-muted">{r.summary}</p>
        {r.points > 0 ? (
          <div className="rounded-full bg-accent/10 px-3 py-1 text-label font-semibold text-accent">
            +{r.points} SC
          </div>
        ) : null}
        {r.points > 0 ? <PointsNote /> : null}
        {r.reward?.lines.length ? (
          <ul className="text-meta text-text-muted">
            {r.reward.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-meta text-text-muted">
          Checked by the server from every {game.id === 'brain-typing' ? 'key' : 'answer'} you gave.
        </p>
      </div>
      {children}
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onAgain} data-testid="brain-again">
          <RotateCcw /> Play again
        </Button>
        <Button variant="secondary" onClick={onExit}>
          Back to {game.title}
        </Button>
      </div>
    </div>
  );
}

/** A labelled number tile for result screens. */
export function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3 text-center">
      <div
        className={cn(
          'text-h3 font-bold tabular-nums',
          tone === 'good' && 'text-success',
          tone === 'bad' && 'text-danger',
        )}
      >
        {value}
      </div>
      <div className="text-meta text-text-muted">{label}</div>
      {hint ? <div className="text-meta text-text-subtle">{hint}</div> : null}
    </div>
  );
}

/** Small line chart (SVG) for speed and score histories. */
export function LineChart({
  points,
  color = '#22d3ee',
  height = 120,
  label,
  unit = '',
}: {
  points: number[];
  color?: string;
  height?: number;
  label: string;
  unit?: string;
}) {
  if (points.length < 2)
    return <p className="text-meta text-text-muted">Not enough data for a graph yet.</p>;
  const w = 600;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const span = max - min || 1;
  const xy = points.map((p, i) => [
    (i / (points.length - 1)) * (w - 20) + 10,
    height - 12 - ((p - min) / span) * (height - 30),
  ]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x!.toFixed(1)} ${y!.toFixed(1)}`).join(' ');
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full" role="img" aria-label={label}>
        <defs>
          <linearGradient id={`lc-${label.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.35" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={`${d} L${xy[xy.length - 1]![0]} ${height} L${xy[0]![0]} ${height} Z`}
          fill={`url(#lc-${label.replace(/\W/g, '')})`}
        />
        <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" />
        <text x="10" y="14" fontSize="12" fill="currentColor" opacity="0.6">
          max {Math.round(max)}
          {unit}
        </text>
      </svg>
      <figcaption className="text-meta text-text-muted">{label}</figcaption>
    </figure>
  );
}
