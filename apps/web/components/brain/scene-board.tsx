'use client';
import * as React from 'react';
import { useBrainRun } from '@/lib/brain';
import { SceneView } from '../games/scene-view';
import type { BrainBoardProps } from './registry';
import { RunFrame } from './run-frame';

/**
 * The board for arena games that don't have one of their own yet: it draws the rules' scene,
 * like the Games hub does, so every registered game is playable and scored the same way.
 */
export default function SceneBrainBoard({
  game,
  difficulty,
  variant,
  onExit,
  onAgain,
}: BrainBoardProps) {
  const run = useBrainRun<unknown>({ game: game.id, difficulty, variant });
  const [, setN] = React.useState(0);
  const playing = run.phase === 'playing';
  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setN((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [playing]);
  const scene = run.rules && run.state !== null ? run.rules.scene(run.state, run.now()) : null;
  // Scenes that ask for a tick (clocks, falling pieces) get it on time.
  React.useEffect(() => {
    if (!playing || !scene?.tickMs || scene.tickAction === undefined) return;
    const id = window.setTimeout(
      () => run.act(scene.tickAction as Record<string, unknown>),
      scene.tickMs,
    );
    return () => window.clearTimeout(id);
  });
  return (
    <RunFrame game={game} difficulty={difficulty} run={run} onExit={onExit} onAgain={onAgain}>
      <div className="mx-auto w-full max-w-3xl px-4 py-5">
        {scene ? (
          <SceneView
            scene={scene}
            disabled={!playing}
            now={run.now}
            onAction={(a) => run.act((a ?? {}) as Record<string, unknown>)}
          />
        ) : null}
      </div>
    </RunFrame>
  );
}
