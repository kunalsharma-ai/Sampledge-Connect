import { Ionicons } from '@expo/vector-icons';
import {
  GAME_KINDS,
  GameMoveError,
  HUB_GAME_BY_ID,
  ROOM_RULES,
  botMove,
  seededRandom,
  soloRules,
  type Difficulty,
  type GameKind,
  type Scene,
  type SoloSession,
  type VersusState,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Board } from '../../components/games/GameCard';
import { SceneView } from '../../components/games/SceneView';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { classicView, useGamesApi } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { usePeople } from '../../state/hooks';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const COMPUTER = 'computer';
const isClassic = (k: string): k is GameKind => (GAME_KINDS as readonly string[]).includes(k);

/**
 * Solo and vs-computer games on the phone (docs/games-hub.md). Played on the device; the
 * server replays the move log once at the end to check the score.
 */
function Play() {
  const p = useLocalSearchParams<{
    game: string;
    mode?: string;
    difficulty?: Difficulty;
    daily?: string;
    resume?: string;
  }>();
  const game = HUB_GAME_BY_ID[p.game]!;
  const mode = p.mode === 'computer' ? 'computer' : 'solo';
  const daily = p.daily === '1';
  const difficulty: Difficulty = p.difficulty ?? 'medium';
  const api = useGamesApi();
  const { selfId } = useWorkspace();
  const nameOf = usePeople();
  const { theme } = useTheme();
  const [sess, setSess] = useState<SoloSession | null>(null);
  const [state, setState] = useState<unknown>(null);
  const [result, setResult] = useState<SoloSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [round, setRound] = useState(0);
  const log = useRef<unknown[]>([]);
  const clock = useRef({ base: 0, since: 0 });
  const elapsed = useCallback(
    () => clock.current.base + (clock.current.since ? Date.now() - clock.current.since : 0),
    [],
  );
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const finishing = useRef(false);
  const rules = sess ? soloRules(sess.rules) : null;

  useEffect(() => {
    let live = true;
    setSess(null);
    setResult(null);
    setError(null);
    finishing.current = false;
    void (async () => {
      try {
        const s =
          p.resume && round === 0
            ? await api.solo(p.resume)
            : await api.startSolo({ game: game.id, mode, difficulty, daily });
        if (!live) return;
        const r = soloRules(s.rules)!;
        if (s.status !== 'playing') {
          setSess(s);
          setResult(s);
          return;
        }
        let st = r.create(s.seed, s.difficulty);
        for (const a of s.log) st = r.apply(st, a);
        log.current = [...s.log];
        clock.current = { base: s.elapsedMs, since: Date.now() };
        setState(st);
        setSess(s);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  const status = rules && state !== null ? rules.status(state) : null;
  const done = !!status?.done;

  const apply = useCallback(
    (action: unknown) => {
      if (!rules || paused || result) return;
      const a = { ...(action as Record<string, unknown>), t: Math.round(elapsed()) };
      setState((cur: unknown) => {
        if (cur === null || rules.status(cur).done) return cur;
        try {
          const next = rules.apply(cur, a);
          log.current.push(a);
          return next;
        } catch (e) {
          if (e instanceof GameMoveError) setToast(e.message);
          else throw e;
          return cur;
        }
      });
    },
    [rules, paused, result, elapsed],
  );
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(id);
  }, [toast]);

  // The computer moves on this phone.
  useEffect(() => {
    if (!sess || mode !== 'computer' || paused || done || state === null) return;
    const vs = state as VersusState;
    const rand = seededRandom((sess.seed ^ (vs.moves * 2654435761)) >>> 0);
    const m = botMove(vs, rand);
    if (!m) return;
    const id = setTimeout(() => apply({ seat: m.seat, move: m.move }), 500);
    return () => clearTimeout(id);
  }, [state, sess, mode, paused, done, apply]);

  const scene: Scene | null = useMemo(
    () => (rules && state !== null && mode === 'solo' ? rules.scene(state, elapsed()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, state, mode, paused],
  );
  useEffect(() => {
    if (!scene || paused || done) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setInterval(redraw, 500);
      return () => clearInterval(id);
    }
  }, [scene, paused, done, apply]);

  useEffect(() => {
    if (!sess || !done || result || finishing.current) return;
    finishing.current = true;
    clock.current = { base: elapsed(), since: 0 };
    void api
      .finishSolo(sess.sessionId, log.current, Math.round(clock.current.base))
      .then(setResult)
      .catch((e) => setError((e as Error).message));
  }, [sess, done, result, api, elapsed]);

  const save = useCallback(async () => {
    if (!sess || !game.resumable || done || result || !log.current.length) return;
    await api.saveSolo(sess.sessionId, log.current, Math.round(elapsed())).catch(() => undefined);
  }, [sess, game.resumable, done, result, api, elapsed]);
  const quit = async () => {
    if (sess && !done && !result) {
      if (game.resumable && !daily) await save();
      else
        await api
          .finishSolo(sess.sessionId, log.current, Math.round(elapsed()), true)
          .catch(() => undefined);
    }
    router.back();
  };
  const restart = async () => {
    if (sess && !done && !result)
      await api
        .finishSolo(sess.sessionId, log.current, Math.round(elapsed()), true)
        .catch(() => undefined);
    setState(null);
    setPaused(false);
    setRound((r) => r + 1);
  };
  const togglePause = () => {
    if (paused) {
      clock.current.since = Date.now();
      setPaused(false);
    } else {
      clock.current = { base: elapsed(), since: 0 };
      setPaused(true);
      void save();
    }
  };

  let board: React.ReactNode = null;
  if (mode === 'computer' && state !== null) {
    const vs = state as VersusState;
    const r = ROOM_RULES[vs.kind]!;
    const view = r.view(vs.g as never, 0);
    const toMove = r.toMove(vs.g as never);
    const players = [selfId, COMPUTER];
    const myTurn = !done && toMove.includes(0);
    board = isClassic(vs.kind) ? (
      <Board
        g={classicView(
          vs.kind,
          view,
          players,
          toMove.map((s) => players[s]!),
          done,
          vs.moves,
        )}
        seat={0}
        canPlay={myTurn && !paused}
        onMove={(m) => apply({ seat: 0, move: m })}
        nameOf={(u) => (u === COMPUTER ? 'Computer' : nameOf(u))}
        self={selfId}
      />
    ) : r.scene ? (
      <SceneView
        scene={r.scene(view, 0, { now: Date.now(), names: ['You', 'Computer'], local: {}, myTurn })}
        onAction={(m) => apply({ seat: 0, move: m })}
        disabled={!myTurn || paused}
      />
    ) : null;
  }

  const t = Math.floor(elapsed() / 1000);
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: game.title }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        testID="solo-runner"
      >
        <LinearGradient
          colors={game.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.head}
        >
          <Text style={{ fontSize: 28 }}>{game.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: '#fff' }}>
              {game.title}
            </Text>
            <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
              {mode === 'computer' ? 'Vs computer' : daily ? 'Daily challenge' : 'Solo'}
              {game.difficulty && !daily ? ` · ${difficulty}` : ''}
              {!result ? ` · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : ''}
            </Text>
          </View>
          {!result ? (
            <>
              <Pressable
                accessibilityLabel={paused ? 'Resume' : 'Pause'}
                onPress={togglePause}
                hitSlop={8}
              >
                <Ionicons name={paused ? 'play' : 'pause'} size={22} color="#fff" />
              </Pressable>
              {!daily ? (
                <Pressable accessibilityLabel="Restart" onPress={() => void restart()} hitSlop={8}>
                  <Ionicons name="refresh" size={22} color="#fff" />
                </Pressable>
              ) : null}
              <Pressable accessibilityLabel="Exit" onPress={() => void quit()} hitSlop={8}>
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
            </>
          ) : null}
        </LinearGradient>
        {error ? <Text tone="danger">{error}</Text> : null}
        {toast ? (
          <View style={[styles.toast, { backgroundColor: theme.colors.danger }]}>
            <Text style={{ color: '#fff' }}>{toast}</Text>
          </View>
        ) : null}
        {result?.result ? (
          <View
            style={[styles.result, { backgroundColor: theme.colors.surfaceRaised }]}
            testID="game-result"
          >
            <Text style={{ fontSize: 56 }}>{result.result.won ? '🏆' : game.emoji}</Text>
            <Text variant="heading">
              {result.status === 'abandoned'
                ? 'Game ended'
                : result.result.won
                  ? 'You did it!'
                  : 'Good try'}
            </Text>
            <Text tone="muted">{result.result.summary}</Text>
            <Text variant="title">
              Score {result.result.score} · +{result.result.points} pts
              {result.result.rank ? ` · #${result.result.rank} today` : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {!daily ? (
                <Button title="Play again" icon="refresh" onPress={() => void restart()} />
              ) : null}
              <Button title="Back to games" kind="quiet" onPress={() => router.back()} />
            </View>
          </View>
        ) : paused ? (
          <View style={[styles.result, { backgroundColor: theme.colors.surfaceRaised }]}>
            <Ionicons name="pause-circle" size={48} color={theme.colors.accent} />
            <Text variant="title">Paused</Text>
            <Button title="Resume" icon="play" onPress={togglePause} />
          </View>
        ) : scene ? (
          <SceneView scene={scene} onAction={apply} disabled={done} />
        ) : (
          <View style={{ alignItems: 'center' }}>{board}</View>
        )}
        {!sess && !error ? <Text tone="muted">Setting up…</Text> : null}
      </ScrollView>
    </Screen>
  );
}
export default withSection('games', Play);

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14 },
  result: { alignItems: 'center', gap: 10, borderRadius: radius.lg, padding: space.xl },
  toast: { alignSelf: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
});
