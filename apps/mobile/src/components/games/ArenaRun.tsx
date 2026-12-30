import Storage from 'expo-sqlite/kv-store';
import {
  GameMoveError,
  HUB_GAME_BY_ID,
  soloRules,
  type ArenaRun,
  type Difficulty,
  type JigdiState,
  type RoomActionRequest,
  type RoomView,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { CanvasBoard } from './CanvasBoard';
import { JigdiBoard } from './JigdiBoard';
import { SceneView } from './SceneView';

interface ArenaView {
  game: string;
  /** In a race `game` is the game itself and these are its rules (docs/multiplayer.md). */
  rules?: string;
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
  auto,
  onDragging,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  /** A match: the run begins by itself when this turns true (after its 3-2-1). */
  auto?: boolean;
  /** A piece is being dragged: the page must not scroll under it. */
  onDragging?: (on: boolean) => void;
}) {
  const { theme } = useTheme();
  const v = room.board as ArenaView;
  const seat = room.mySeat;
  const rulesId = v.rules ?? v.game;
  const rules = useMemo(() => soloRules(rulesId)!, [rulesId]);
  const inMatch = auto !== undefined;
  const store = `sc.run.${room.roomId}`;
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

  /** A match goes on after the app was closed: the run so far and its clock stay on the phone. */
  const keep = useCallback(() => {
    void Storage.setItem(store, JSON.stringify({ at: clock.current, log: log.current })).catch(
      () => undefined,
    );
  }, [store]);
  useEffect(() => {
    if (!inMatch || seat === null || v.runs[seat] || v.over) return;
    let live = true;
    void Storage.getItem(store)
      .catch(() => null)
      .then((raw) => {
        if (!live) return;
        let saved = null as { at?: number; log?: unknown[] } | null;
        try {
          saved = JSON.parse(raw ?? 'null') as typeof saved;
        } catch {
          // a fresh run
        }
        // The board stands ready under the countdown.
        let st = rules.create(v.seed, v.difficulty);
        if (saved?.at) {
          for (const a of saved.log ?? []) {
            try {
              st = rules.apply(st, a);
              log.current.push(a);
            } catch {
              break;
            }
          }
          clock.current = saved.at;
          setPhase('playing');
        }
        stateRef.current = st;
        setState(st);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!auto || phase !== 'ready' || seat === null || stateRef.current === null) return;
    clock.current = Date.now();
    keep();
    setPhase('playing');
    void move({ begin: true }, true);
  }, [auto, phase, seat, state, keep, move]);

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
    (raw: unknown) => {
      const cur = stateRef.current;
      if (cur === null || rules.status(cur).done) return;
      // The animated boards say when their move was made (they run on their own clock).
      const own = (raw as { t?: number }).t;
      const action = { ...(raw as Record<string, unknown>), t: own ?? Math.round(elapsed()) };
      try {
        const next = rules.apply(cur, action);
        log.current.push(action);
        stateRef.current = next;
        setState(next);
        if (inMatch) keep();
      } catch (e) {
        if (!(e instanceof GameMoveError)) throw e;
      }
    },
    [rules, elapsed, inMatch, keep],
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

  const board = HUB_GAME_BY_ID[room.game]?.board;
  const drawn = board === 'webgl' || board === 'canvas';
  const [beat, redraw] = useReducer((x: number) => x + 1, 0);
  const scene = useMemo(
    () => (state !== null && !drawn ? rules.scene(state, elapsed()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, drawn, rules, elapsed, beat],
  );
  // Timers inside the game and running clocks (the animated boards keep their own).
  useEffect(() => {
    if (!scene || phase !== 'playing' || done) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setTimeout(redraw, 500);
      return () => clearTimeout(id);
    }
  }, [scene, phase, done, apply]);

  if (seat === null || v.runs[seat] || v.over) return null;
  const g = HUB_GAME_BY_ID[room.game];
  const card = [styles.card, { backgroundColor: theme.colors.surfaceRaised }];
  if (phase === 'ready' && !inMatch)
    return (
      <View style={card} testID="arena-ready">
        <Text variant="title">Your run</Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Everyone plays the same {drawn ? 'course' : 'puzzle'}. You get one go: the server checks
          your run and the best score wins.
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Start my run" icon="play" onPress={begin} />
          <Button title="Give up" kind="quiet" onPress={() => void move({ forfeit: true })} />
        </View>
      </View>
    );
  if (state === null) return null;
  const locked = phase !== 'playing' || done;
  return (
    <View style={{ width: '100%' }} testID="arena-run">
      {scene && rulesId.startsWith('jigdi') ? (
        <JigdiBoard
          state={state as JigdiState}
          onAction={apply}
          disabled={locked}
          photo={null}
          stats={scene.stats}
          onDragging={onDragging}
        />
      ) : scene ? (
        <SceneView game={room.game} scene={scene} onAction={apply} disabled={locked} />
      ) : (
        <CanvasBoard
          rules={rulesId}
          label={g?.title ?? 'Game'}
          state={state}
          elapsed={elapsed}
          onAction={apply}
          locked={locked}
        />
      )}
      {inMatch && phase === 'playing' && !done ? (
        <Button title="Give up" kind="quiet" onPress={() => void move({ forfeit: true })} />
      ) : null}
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
