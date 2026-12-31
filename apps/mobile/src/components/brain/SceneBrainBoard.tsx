import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { useBrainRun, useTicker } from '../../lib/brain';
import { space } from '../../theme/themes';
import { useFullView } from '../../lib/fullView';
import { fullBoard, fullContent } from '../games/FullView';
import { SceneView } from '../games/SceneView';
import { RunFrame } from './BrainBits';
import type { BrainBoardProps } from './MathBoard';

/**
 * The phone board for arena games without one of their own yet: it draws the rules' scene, like
 * the Games hub, so every registered arena game is playable and scored the same way.
 */
export function SceneBrainBoard({ game, difficulty, variant, onExit }: BrainBoardProps) {
  const run = useBrainRun<unknown>({ game: game.id, difficulty, variant });
  const playing = run.phase === 'playing';
  const scene = run.rules && run.state !== null ? run.rules.scene(run.state, run.now()) : null;
  // Fast flashes (attention and memory games) need a quick redraw so none is missed.
  useTicker(playing, scene?.clock ? 50 : 250);
  // Scenes that ask for a tick (clocks, falling pieces) get it on time.
  useEffect(() => {
    if (!playing || !scene?.tickMs || scene.tickAction === undefined) return;
    const id = setTimeout(
      () => run.act(scene.tickAction as Record<string, unknown>),
      Math.max(16, scene.tickMs),
    );
    return () => clearTimeout(id);
  });
  const [full] = useFullView();
  return (
    <RunFrame game={game} difficulty={difficulty} run={run} onExit={onExit}>
      <ScrollView contentContainerStyle={full ? fullContent : { padding: space.lg }}>
        {scene ? (
          <View style={full && fullBoard}>
            <SceneView
              game={game.id}
              scene={scene}
              disabled={!playing}
              now={run.now}
              onAction={(a) => run.act((a ?? {}) as Record<string, unknown>)}
            />
          </View>
        ) : null}
      </ScrollView>
    </RunFrame>
  );
}
