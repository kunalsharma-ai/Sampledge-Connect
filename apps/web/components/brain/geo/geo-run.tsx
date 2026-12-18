'use client';
import * as React from 'react';
import { GEO_LEVELS, type GeoState } from '@sampledge/contracts';
import { useBrainRun } from '@/lib/brain';
import type { BrainBoardProps } from '../registry';
import { RunFrame } from '../run-frame';
import { GeoBoard, GeoSummary } from './geo-board';

/**
 * Every Geography & Flags game (docs/brain-geography.md): a Brain Arena run (start → play →
 * server replay) around the geography board. The board sends answers; this sends the clock's
 * timeouts so a slow question is lost exactly when the rules say.
 */
export default function GeoRun({ game, difficulty, variant, onExit, onAgain }: BrainBoardProps) {
  const run = useBrainRun<GeoState>({ game: game.id, difficulty, variant });
  const s = run.state;
  const playing = run.phase === 'playing';
  const [note, setNote] = React.useState<string | null>(null);
  const [, tick] = React.useReducer((x: number) => x + 1, 0);

  // The clock: a question's time limit, or Flag Sprint's game clock.
  const L = GEO_LEVELS[difficulty];
  const deadline =
    !s || s.over || s.review
      ? null
      : s.endT !== null
        ? s.endT
        : L.limitMs !== null
          ? s.qStart + L.limitMs
          : null;
  React.useEffect(() => {
    if (!playing || deadline === null) return;
    const wait = Math.max(0, deadline - run.now());
    const id = window.setTimeout(() => {
      run.act({ timeout: true }, Math.max(deadline, run.now()));
    }, wait + 30);
    return () => window.clearTimeout(id);
  }, [playing, deadline, run]);

  React.useEffect(() => {
    if (!playing || deadline === null) return;
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [playing, deadline]);

  const act = React.useCallback(
    (a: Record<string, unknown>) => {
      if (!playing) return;
      const err = run.act(a);
      setNote(err);
    },
    [playing, run],
  );

  const left = playing && deadline !== null ? Math.max(0, deadline - run.now()) : null;
  return (
    <RunFrame
      game={game}
      difficulty={difficulty}
      run={run}
      onExit={onExit}
      onAgain={onAgain}
      clock={
        left !== null
          ? `${Math.ceil(left / 1000)}s`
          : s
            ? `${Math.min(s.i + 1, s.qs.length)} / ${s.qs.length}`
            : null
      }
      result={
        s ? <GeoSummary s={s} arena={game.arena === 'flags' ? 'flags' : 'geography'} /> : null
      }
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-3 py-4">
        {s ? <GeoBoard state={s} onAction={act} now={run.now} disabled={!playing} /> : null}
        {note ? (
          <p className="text-center text-meta text-danger" role="alert">
            {note}
          </p>
        ) : null}
      </div>
    </RunFrame>
  );
}
