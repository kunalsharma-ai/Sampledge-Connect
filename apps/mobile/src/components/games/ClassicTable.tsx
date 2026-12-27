import {
  classicScene,
  isPickUp,
  type ClassicSceneContext,
  type GameKind,
} from '@sampledge/contracts';
import { type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useDeep } from '../../lib/gameLook';
import { LookSwitch } from './LookSwitch';
import { SceneView } from './SceneView';

/** The first table games (four in a row, checkers, dots…) in 3D, or on the flat board of the chats. */
export function ClassicTable({
  kind,
  board,
  version,
  context,
  onMove,
  flat,
  deep: always,
}: {
  kind: GameKind;
  board: unknown;
  version: number;
  context: ClassicSceneContext;
  onMove: (m: unknown) => void;
  flat: ReactNode;
  /** In a chat the card decides; elsewhere the picture setting does. */
  deep?: boolean;
}) {
  const { deep } = useDeep();
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [version]);
  const scene = (always ?? deep) ? classicScene(kind, board, { ...context, picked }) : null;
  if (!scene)
    return (
      <View style={{ alignItems: 'center', width: '100%', gap: 8 }}>
        {always === undefined ? <LookSwitch /> : null}
        {flat}
      </View>
    );
  return (
    <SceneView
      game={kind}
      scene={scene}
      disabled={!context.canPlay}
      onAction={(a) => (isPickUp(a) ? setPicked(a.pickUp) : onMove(a))}
      flat={flat}
      deep={always}
    />
  );
}
