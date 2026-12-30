import {
  brainGame,
  brainVariantOf,
  type BrainBattleView,
  type RoomActionRequest,
  type RoomView,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BattleSourceContext, usePackLoaded, type BattleSource } from '../../lib/brain';
import { radius, space } from '../../theme/themes';
import { Button } from '../Button';
import { Text } from '../Text';
import { GradientButton, LevelBadge } from './BrainBits';
import { phoneBoardFor } from './boards';

/**
 * Your run in a brain battle on the phone (docs/brain-arena.md → Brain battles): the same board
 * as solo play, fed by the room. The log goes to the room once and the server replays it.
 */
export function BrainBattlePanel({
  room,
  act,
  auto,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  /** A match found by the app: the round opens by itself. */
  auto?: boolean;
}) {
  const v = room.board as BrainBattleView;
  const seat = room.mySeat;
  const g = brainGame(v.game);
  const [playing, setPlaying] = useState(false);
  const packReady = usePackLoaded(v.rules);
  const opened = useRef(false);
  const inIt = seat !== null && !v.runs[seat] && !v.over;
  useEffect(() => {
    if (!auto || !packReady || !inIt || opened.current) return;
    opened.current = true;
    setPlaying(true);
  }, [auto, packReady, inIt]);
  // The run is in: back to the match, where the other one is still playing.
  useEffect(() => {
    if (auto && !inIt) setPlaying(false);
  }, [auto, inIt]);
  const variant = brainVariantOf(v.rules);
  const source = useMemo<BattleSource>(
    () => ({
      rules: v.rules,
      seed: v.seed,
      difficulty: v.difficulty,
      begin: async () => {
        await act({ action: 'move', move: { begin: true }, version: undefined }, true);
      },
      submit: async (log) => {
        const r = await act({ action: 'move', move: { log }, version: undefined });
        const mine = r && seat !== null ? (r.board as BrainBattleView).runs[seat] : null;
        if (!mine) throw new Error('Your run couldn’t be scored');
        return mine;
      },
      forfeit: async () => {
        await act({ action: 'move', move: { forfeit: true }, version: undefined });
      },
    }),
    [v.rules, v.seed, v.difficulty, act, seat],
  );
  if (!g || seat === null) return null;
  if (playing) {
    const Board = phoneBoardFor(g.id);
    return (
      <View style={styles.run} testID="battle-run">
        <BattleSourceContext.Provider value={source}>
          <Board
            game={g}
            difficulty={v.difficulty}
            variant={variant}
            onExit={() => setPlaying(false)}
          />
        </BattleSourceContext.Provider>
      </View>
    );
  }
  if (v.runs[seat] || v.over) return null;
  return (
    <LinearGradient
      colors={g.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
      testID="battle-ready"
    >
      <Text style={{ fontSize: 40 }}>{g.emoji}</Text>
      <Text variant="heading" style={{ color: '#fff' }}>
        Brain battle: {g.title}
      </Text>
      <LevelBadge d={v.difficulty} />
      <Text style={{ color: 'rgba(255,255,255,0.92)', textAlign: 'center' }}>
        Everyone gets the same round. You get one go; the server checks it and the best score wins.
      </Text>
      <GradientButton
        title={packReady ? 'Play your run' : 'Loading the pack…'}
        icon="play"
        colors={['#111827', '#374151']}
        disabled={!packReady}
        onPress={() => setPlaying(true)}
        testID="battle-start"
      />
      <Button title="Give up" kind="quiet" icon="flag" onPress={() => void source.forfeit()} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
  },
  run: { width: '100%', minHeight: 520 },
});
