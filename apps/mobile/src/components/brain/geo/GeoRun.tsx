import { GEO_LEVELS, type GeoState } from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useBrainRun } from '../../../lib/brain';
import { space } from '../../../theme/themes';
import { Text } from '../../Text';
import { RunFrame } from '../BrainBits';
import type { BrainBoardProps } from '../MathBoard';
import { GeoBoard } from './GeoBoard';

/**
 * Every Geography & Flags game on the phone (docs/brain-geography.md): a Brain Arena run around
 * the geography board. The board sends answers; this sends the clock's timeouts.
 */
export function GeoRun({ game, difficulty, variant, onExit }: BrainBoardProps) {
  const run = useBrainRun<GeoState>({ game: game.id, difficulty, variant });
  const s = run.state;
  const playing = run.phase === 'playing';
  const [note, setNote] = useState<string | null>(null);
  const limit = GEO_LEVELS[difficulty].limitMs;
  const deadline =
    !s || s.over || s.review ? null : (s.endT ?? (limit === null ? null : s.qStart + limit));
  useEffect(() => {
    if (!playing || deadline === null) return;
    const id = setTimeout(
      () => run.act({ timeout: true }, Math.max(deadline, run.now())),
      Math.max(0, deadline - run.now()) + 30,
    );
    return () => clearTimeout(id);
  }, [playing, deadline, run]);
  return (
    <RunFrame game={game} difficulty={difficulty} run={run} onExit={onExit}>
      <ScrollView
        contentContainerStyle={{ padding: space.sm, gap: space.sm }}
        keyboardShouldPersistTaps="handled"
      >
        {s ? (
          <GeoBoard
            state={s}
            now={run.now}
            disabled={!playing}
            onAction={(a) => setNote(run.act(a))}
          />
        ) : null}
        {note ? (
          <Text tone="danger" style={{ textAlign: 'center' }}>
            {note}
          </Text>
        ) : null}
      </ScrollView>
    </RunFrame>
  );
}
