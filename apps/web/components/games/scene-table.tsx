'use client';
/**
 * A scene game in 3D (docs/games-hub.md → 3D and 2D): the 3D table draws the boards, answers and
 * big signs of the scene. Its own chunk, downloaded only when a game opens in 3D.
 */
import * as React from 'react';
import type { Scene } from '@sampledge/contracts';
import { mountTable, type SceneParts, type TableView } from '@sampledge/game-boards';

export type { SceneParts };
const load3d = () => import('@sampledge/game-boards/three');

export default function SceneTable({
  game,
  scene,
  disabled,
  onAction,
  onShows,
  onFailed,
  focus,
}: {
  game: string;
  scene: Scene;
  disabled: boolean;
  onAction: (a: unknown) => void;
  onShows: (p: SceneParts) => void;
  onFailed: () => void;
  /** The part the keyboard is on. */
  focus: string | null;
}) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<TableView | null>(null);
  const live = React.useRef({ onAction, onShows, onFailed });
  live.current = { onAction, onShows, onFailed };
  React.useEffect(() => {
    const v = mountTable({
      host: host.current!,
      game,
      load3d,
      act: (a) => live.current.onAction(a),
      shows: (p) => live.current.onShows(p),
      failed: () => live.current.onFailed(),
      maxHeight: () => Math.max(300, Math.min(760, window.innerHeight * 0.66)),
    });
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [game]);
  React.useEffect(() => view.current?.set(scene, disabled), [game, scene, disabled]);
  React.useEffect(() => view.current?.focus(focus), [focus]);
  return <div ref={host} className="w-full" aria-hidden data-testid="scene-3d" />;
}
