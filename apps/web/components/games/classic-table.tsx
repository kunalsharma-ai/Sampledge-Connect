'use client';
/**
 * The first table games (noughts and crosses, four in a row, checkers, dots, …) in 3D or flat
 * (docs/games-hub.md → 3D and 2D). The flat boards are the ones the chats show.
 */
import * as React from 'react';
import {
  classicScene,
  isPickUp,
  type ClassicSceneContext,
  type GameKind,
} from '@sampledge/contracts';
import { LookSwitch, useGameLook } from './look-picker';
import { SceneView } from './scene-view';

export function ClassicTable({
  kind,
  board,
  version,
  context,
  onMove,
  flat,
  deep,
}: {
  kind: GameKind;
  board: unknown;
  version: number;
  context: ClassicSceneContext;
  onMove: (m: unknown) => void;
  flat: React.ReactNode;
  /** In a chat the card decides; elsewhere the player's picture setting does. */
  deep?: boolean;
}) {
  const look = useGameLook();
  const [picked, setPicked] = React.useState<number | null>(null);
  React.useEffect(() => setPicked(null), [version]);
  const scene =
    (deep ?? look.view === '3d') ? classicScene(kind, board, { ...context, picked }) : null;
  if (!scene)
    return (
      <div className="flex w-full flex-col items-center gap-3">
        {deep === undefined ? <LookSwitch className="self-end" /> : null}
        {flat}
      </div>
    );
  return (
    <SceneView
      game={kind}
      scene={scene}
      disabled={!context.canPlay}
      onAction={(a) => (isPickUp(a) ? setPicked(a.pickUp) : onMove(a))}
      flat={flat}
      deep={deep}
    />
  );
}
