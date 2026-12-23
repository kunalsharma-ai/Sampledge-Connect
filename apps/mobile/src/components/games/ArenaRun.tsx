import {
  GameMoveError,
  HUB_GAME_BY_ID,
  soloRules,
  type ArenaRun,
  type Difficulty,
  type RoomActionRequest,
  type RoomView,
} from '@sampledge/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { CanvasBoard } from './CanvasBoard';

interface ArenaView {
  game: string;
  seed: number;
  difficulty: Difficulty;
  runs: (ArenaRun | null)[];
  over: boolean;
}

/**
 * Your run in an Arena match on the phone (docs/games-adventure.md): everyone plays the same
 * course; this phone plays it with the shared rules and sends the moves once at the end. The
 * server replays them and records the checked score.
 */
export function ArenaRunPanel({
  room,
  act,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
}) {
  const { theme } = useTheme();
  const v = room.board as ArenaView;
  const rules = soloRules(v.game)!;
  const [phase, setPhase] = useState<'ready' | 'counting' | 'playing' | 'sending'>('ready');
  const [count, setCount] = useState(3);
  const [state, setState] = useState<unknown>(null);
  const stateRef = useRef<unknown>(null);
  const log = useRef<unknown[]>([]);
  const clock = useRef(0);
  const elapsed = useCallback(() => (clock.current ? Date.now() - clock.current : 0), []);
  const actRef = useRef(act);
  actRef.current = act;
  const move = useCallback(
    (m: object, quiet = false) =>
      actRef.current({ action: 'move', move: m, version: undefined }, quiet),
    [],
  );

  const begin = () => {
    const st = rules.create(v.seed, v.difficulty);
    stateRef.current = st;
    setState(st);
    log.current = [];
    setCount(3);
    setPhase('counting');
    // The server notes when your run started (the clock check for your score).
    void move({ begin: true }, true);
  };
  useEffect(() => {
    if (phase !== 'counting') return;
    const id = setTimeout(() => {
      if (count > 1) return setCount(count - 1);
      clock.current = Date.now();
      setPhase('playing');
    }, 700);
    return () => clearTimeout(id);
  }, [phase, count]);
  const apply = useCallback(
    (action: unknown) => {
      const cur = stateRef.current;
      if (cur === null || rules.status(cur).done) return;
      try {
        const next = rules.apply(cur, action);
        log.current.push(action);
        stateRef.current = next;
        setState(next);
      } catch (e) {
        if (!(e instanceof GameMoveError)) throw e;
      }
    },
    [rules],
  );
  const done = state !== null && rules.status(state).done;
  useEffect(() => {
    if (phase !== 'playing' || !done) return;
    setPhase('sending');
    void move({ log: log.current }).then((r) => {
      if (!r) setPhase('playing');
    });
  }, [phase, done, move]);
  // A live score every 5 s while playing (quietly; a missed one doesn't matter).
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      if (stateRef.current !== null)
        void move({ live: rules.status(stateRef.current).score }, true);
    }, 5000);
    return () => clearInterval(id);
  }, [phase, rules, move]);

  if (room.mySeat === null || v.runs[room.mySeat] || v.over) return null;
  const g = HUB_GAME_BY_ID[room.game];
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised }];
  if (g?.board === 'webgl')
    return (
      <View style={card} testID="webgl-only">
        <Text variant="label">🕹️ Play your run on the web or desktop app</Text>
        <Text variant="meta" tone="muted">
          {g.title} is drawn in real 3D (WebGL). The standings show here as everyone finishes.
        </Text>
      </View>
    );
  if (phase === 'ready')
    return (
      <View style={card} testID="arena-ready">
        <Text variant="title">Your run</Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Everyone plays the same course. You get one go: the server checks your run and the best
          score wins.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Start my run" icon="play" onPress={begin} />
          <Button title="Give up" kind="quiet" onPress={() => void move({ forfeit: true })} />
        </View>
      </View>
    );
  return (
    <View style={{ width: '100%' }}>
      <CanvasBoard
        rules={v.game}
        label={g?.title ?? 'Game'}
        state={state}
        elapsed={elapsed}
        onAction={apply}
        locked={phase !== 'playing' || done}
      />
      {phase === 'counting' ? (
        <View style={styles.count} pointerEvents="none">
          <Text style={styles.countText}>{count}</Text>
        </View>
      ) : null}
      {phase === 'sending' ? (
        <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
          Checking your run…
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: space.sm, padding: space.lg, borderRadius: radius.lg },
  count: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: radius.lg,
  },
  countText: { fontSize: 96, fontWeight: '900', color: '#fff' },
});
