import { TurningCoin } from '../../components/coin/SampCoin';
import { PointsNote } from '../../components/rewards/Policy';
import { Ionicons } from '@expo/vector-icons';
import { useSoloPresence } from '../../lib/matchFinder';
import {
  GAME_KINDS,
  GameMoveError,
  HUB_GAME_BY_ID,
  ROOM_RULES,
  BOT_THINK_MS,
  CHESS_CLOCKS,
  botMove,
  botSeat,
  botWait,
  computerScore,
  levelName,
  seededRandom,
  soloProgress,
  soloRules,
  type ChessState,
  type Difficulty,
  type GameKind,
  type Scene,
  type SoloSession,
  type VersusState,
  CATEGORY_LOOKS,
  type JigdiState,
  type LudoState,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import {
  JigdiBoard,
  forgetJigdiPhoto,
  keepJigdiPhoto,
  readJigdiPhoto,
} from '../../components/games/JigdiBoard';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { RewardBreakdownView } from '../../components/games/CompanyBoard';
import { Board } from '../../components/games/GameCard';
import {
  FullViewBars,
  FullViewButton,
  fullBoard,
  fullContent,
} from '../../components/games/FullView';
import { useFullView } from '../../lib/fullView';
import { Prize } from '../../components/games/Prize';
import { CanvasBoard, ChessTable } from '../../components/games/CanvasBoard';
import { LudoTable } from '../../components/games/LudoTable';
import type { ChessThought } from '../../components/games/canvasBoardTypes';
import { ShareResult } from '../../components/games/ShareResult';
import { ClassicTable } from '../../components/games/ClassicTable';
import { SceneView } from '../../components/games/SceneView';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { classicView, useGamesApi, useGamePeople } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** Computers at the table: `computer`, `computer-2`, … */
const computerId = (k: number) => (k ? `computer-${k + 1}` : 'computer');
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
    variant?: string;
    art?: string;
    photo?: string;
    computers?: string;
    /** Chess: the colour you play and the clock. */
    side?: string;
    clock?: string;
  }>();
  const game = HUB_GAME_BY_ID[p.game]!;
  /** Drawn and clocked in the board page (CanvasBoard). */
  const moving = game.board === 'canvas' || game.board === 'webgl';
  const mode = p.mode === 'computer' ? 'computer' : 'solo';
  const daily = p.daily === '1';
  const difficulty: Difficulty = p.difficulty ?? 'medium';
  const api = useGamesApi();
  const { selfId } = useWorkspace();
  const nameOf = useGamePeople();
  const { theme } = useTheme();
  const [sess, setSess] = useState<SoloSession | null>(null);
  const [state, setState] = useState<unknown>(null);
  const [result, setResult] = useState<SoloSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [full] = useFullView();
  const [paused, setPaused] = useState(false);
  const [round, setRound] = useState(0);
  const [openId, setOpenId] = useState<string | undefined>(p.resume);
  const log = useRef<unknown[]>([]);
  const savedLen = useRef(0);
  const stateRef = useRef<unknown>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clock = useRef({ base: 0, since: 0 });
  const elapsed = useCallback(
    () => clock.current.base + (clock.current.since ? Date.now() - clock.current.since : 0),
    [],
  );
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const finishing = useRef(false);
  // A new game starts with 3 · 2 · 1 (the clock waits for it).
  const [counting, setCounting] = useState(0);
  const [photo, setPhoto] = useState<string | null>(p.photo ?? null);
  const [scrollOn, setScrollOn] = useState(true);
  // Chess: what the board is asked to work out, and the hint it found.
  const [think, setThink] = useState<ChessThought | null>(null);
  const [hint, setHint] = useState<{ at: number; from: number; to: number } | null>(null);
  // One rules object per game: a new one on every render would restart the computer's
  // "thinking" timer each time the clock ticks, so it could wait forever to move.
  const rulesId = sess?.rules ?? null;
  const rules = useMemo(() => (rulesId ? soloRules(rulesId) : null), [rulesId]);
  // A computer that moves (Chess, Ludo…). In the other games it is a score to beat on the same
  // puzzle (docs/multiplayer.md → The computer), so the game itself is played as always.
  const versus = !!rulesId?.startsWith('vs:');
  const mark =
    mode === 'computer' && !versus && rulesId ? computerScore(rulesId, difficulty) : null;
  // Somebody waiting for this game can be offered while you play it alone.
  useSoloPresence(sess && !result ? game.id : null);

  useEffect(() => {
    let live = true;
    setSess(null);
    setResult(null);
    setError(null);
    finishing.current = false;
    void (async () => {
      try {
        const s = openId
          ? await api.solo(openId)
          : await api.startSolo({
              game: game.id,
              mode,
              difficulty,
              daily,
              ...(p.variant ? { variant: p.variant } : {}),
              ...(mode === 'computer' && p.computers ? { computers: Number(p.computers) } : {}),
            });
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
        // Jigdi: the picture you picked is the first move; your own photo stays on this phone.
        if (!s.log.length && s.rules.startsWith('jigdi') && !daily) {
          const first =
            s.rules === 'jigdi/custom' ? -1 : p.art !== undefined ? Number(p.art) : null;
          if (first !== null && Number.isInteger(first)) {
            try {
              st = r.apply(st, { art: first, t: 0 });
              log.current.push({ art: first, t: 0 });
            } catch {
              // keep the dealt picture
            }
          }
        }
        // Chess: your colour and clock are the first line of the game.
        if (!s.log.length && s.rules === 'vs:chess' && !openId && (p.side || p.clock)) {
          const white = p.side === 'black' || (p.side === 'random' && Math.random() < 0.5) ? 1 : 0;
          const clock = CHESS_CLOCKS.some((x) => x.id === p.clock) ? p.clock : 'none';
          const a = { seat: 0, move: { setup: { white, clock } }, t: 0 };
          st = r.apply(st, a);
          log.current.push(a);
        }
        if (s.rules === 'jigdi/custom')
          setPhoto(
            p.photo && !openId ? keepJigdiPhoto(s.sessionId, p.photo) : readJigdiPhoto(s.sessionId),
          );
        savedLen.current = s.log.length;
        stateRef.current = st;
        const fresh = !s.log.length && !openId;
        // The animated games count down on resume too, so a run never restarts mid-obstacle.
        const count = fresh || moving;
        clock.current = { base: s.elapsedMs, since: count ? 0 : Date.now() };
        setCounting(count ? 3 : 0);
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
      if (!rules || paused || result || counting) return;
      // The animated boards say when their move was made (they run on their own clock).
      const own = moving ? (action as { t?: number }).t : undefined;
      const a = { ...(action as Record<string, unknown>), t: own ?? Math.round(elapsed()) };
      // Applied outside the state updater so a move is logged exactly once (React may call
      // updaters twice); stateRef always holds the latest position.
      const cur = stateRef.current;
      if (cur === null || rules.status(cur).done) return;
      let next: unknown;
      try {
        next = rules.apply(cur, a);
      } catch (e) {
        if (e instanceof GameMoveError) setToast(e.message);
        else throw e;
        return;
      }
      log.current.push(a);
      stateRef.current = next;
      setState(next);
      scheduleSave();
    },
    [rules, paused, result, elapsed, counting, game.board],
  );
  // 3 · 2 · 1, then the clock starts.
  useEffect(() => {
    if (!counting) return;
    const id = setTimeout(() => {
      if (counting === 1) clock.current = { base: clock.current.base, since: Date.now() };
      setCounting(counting - 1);
    }, 700);
    return () => clearTimeout(id);
  }, [counting]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(id);
  }, [toast]);

  // What only this screen knows: the square picked in Team Sudoku.
  const [local, setLocal] = useState<Record<string, unknown>>({});
  const applyRef = useRef(apply);
  applyRef.current = apply;
  // The computer moves on this phone: after a short "thinking" pause it works out its move
  // from the latest position (never a stale one), so turns are never skipped or doubled.
  useEffect(() => {
    if (!sess || !versus || paused || counting || done || state === null) return;
    if (botSeat(state as VersusState) === null) return;
    const id = setTimeout(
      () => {
        const vs = stateRef.current as VersusState | null;
        if (!vs) return;
        // Chess thinks inside the board's page, where it runs many times faster.
        if (vs.kind === 'chess') {
          setThink({
            key: `${vs.moves}.move`,
            g: vs.g as ChessState,
            level: vs.level,
            seed: (sess.seed ^ (vs.moves * 2654435761)) >>> 0,
            ms: BOT_THINK_MS[vs.level],
          });
          return;
        }
        const rand = seededRandom((sess.seed ^ (vs.moves * 2654435761)) >>> 0);
        const m = botMove(vs, rand);
        if (m) applyRef.current({ seat: m.seat, move: m.move });
      },
      botWait(state as VersusState, sess.seed, elapsed()),
    );
    return () => clearTimeout(id);
  }, [state, sess, versus, paused, counting, done]);

  // The board has no answer for a while (it is still loading, or was closed): think here instead.
  useEffect(() => {
    if (!think?.key.endsWith('.move') || paused) return;
    const id = setTimeout(() => {
      const vs = stateRef.current as VersusState | null;
      if (!vs || think.key !== `${vs.moves}.move`) return;
      const m = botMove(vs, seededRandom(think.seed));
      if (m) applyRef.current({ seat: m.seat, move: m.move });
    }, 9000);
    return () => clearTimeout(id);
  }, [think, paused]);
  const onThought = (key: string, move: unknown) => {
    const vs = stateRef.current as VersusState | null;
    if (!vs || !move) return;
    const seat = botSeat(vs);
    if (key === `${vs.moves}.move` && seat !== null) applyRef.current({ seat, move });
    else if (key === `${vs.moves}.hint`)
      setHint({ at: vs.moves, ...(move as { from: number; to: number }) });
  };
  const onChessMove = (m: unknown) => {
    apply({ seat: 0, move: m });
    const vs = stateRef.current as VersusState;
    if ((m as { hint?: boolean } | null)?.hint && botSeat(vs) === null)
      setThink({ key: `${vs.moves}.hint`, g: vs.g as ChessState, level: 'expert', seed: 1, ms: 900 }); // prettier-ignore
  };
  // A game with a clock of its own (chess): someone runs out of time.
  const flagAt =
    versus && state !== null && !done
      ? (ROOM_RULES[(state as VersusState).kind]!.deadline?.((state as VersusState).g as never) ??
        null)
      : null;
  useEffect(() => {
    if (flagAt === null || paused || counting) return;
    const id = setTimeout(
      () => applyRef.current({ tick: true }),
      Math.max(0, flagAt - elapsed()) + 30,
    );
    return () => clearTimeout(id);
  }, [flagAt, paused, counting, elapsed]);

  const scene: Scene | null = useMemo(
    () => (rules && state !== null && !versus ? rules.scene(state, elapsed()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, state, versus, paused],
  );
  useEffect(() => {
    if (!scene || paused || counting || done) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setInterval(redraw, 500);
      return () => clearInterval(id);
    }
  }, [scene, paused, counting, done, apply]);

  useEffect(() => {
    if (!sess || !done || result || finishing.current) return;
    finishing.current = true;
    clock.current = { base: elapsed(), since: 0 };
    void api
      .finishSolo(sess.sessionId, log.current, Math.round(clock.current.base))
      .then((r) => {
        forgetJigdiPhoto(sess.sessionId);
        if (r.result?.won)
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setResult(r);
      })
      .catch((e) => setError((e as Error).message));
  }, [sess, done, result, api, elapsed]);

  /**
   * Saves progress so it carries on on any device (docs/games-hub.md → Resume): only new moves
   * are sent, with a progress line for Continue playing. Runs a few seconds after a move, every
   * 15 s, on pause, when the app goes to the background and on exit. If the server has a
   * different length it gets the whole log.
   */
  const save = useCallback((): Promise<void> => {
    const run = async () => {
      if (!sess || sess.status !== 'playing' || result) return;
      const all = log.current;
      if (all.length === savedLen.current) return; // nothing new (an untouched game isn't listed)
      const r = soloRules(sess.rules);
      const st = stateRef.current;
      const s = r && st !== null ? r.status(st) : null;
      if (s?.done) return; // the finish call records it
      const progress =
        r && st !== null && s ? soloProgress(sess.rules, st, s, elapsed()) : undefined;
      const ms = Math.round(elapsed());
      const from = savedLen.current;
      try {
        const res = await api.saveSolo(sess.sessionId, all.slice(from), ms, { from, progress });
        savedLen.current = res.logLength;
      } catch {
        // Out of step (or offline): send everything; offline it is tried again later.
        const res = await api.saveSolo(sess.sessionId, all, ms, { progress }).catch(() => null);
        if (res) savedLen.current = res.logLength;
      }
    };
    saving.current = saving.current.then(run, run);
    return saving.current;
  }, [sess, result, api, elapsed]);
  const saveRef = useRef(save);
  saveRef.current = save;
  function scheduleSave() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveRef.current(), 2500);
  }
  useEffect(() => {
    const id = setInterval(() => void saveRef.current(), 15_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') void saveRef.current();
    });
    return () => {
      clearInterval(id);
      sub.remove();
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void saveRef.current();
    };
  }, []);

  // Leaving keeps the game in Continue playing (nothing is lost or scored).
  const quit = async () => {
    if (sess && !done && !result) await save();
    router.back();
  };
  const restartNow = async () => {
    try {
      if (sess && !done && !result && !daily) {
        const s = await api.restartSolo(sess.sessionId);
        setOpenId(s.sessionId);
      } else setOpenId(undefined);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    stateRef.current = null;
    setState(null);
    setPaused(false);
    setRound((r) => r + 1);
  };
  const restart = () => {
    // Nothing to lose: start again straight away. Otherwise confirm first.
    if (!sess || done || result || !log.current.length) return void restartNow();
    confirmThen(
      `Restart ${game.title}?`,
      "Your progress in this game will be lost and a new game starts. This can't be undone.",
      'Restart',
      () => void restartNow(),
    );
  };
  const togglePause = () => {
    if (paused) {
      if (moving) setCounting(3);
      else clock.current.since = Date.now();
      setPaused(false);
    } else {
      clock.current = { base: elapsed(), since: 0 };
      setPaused(true);
      void save();
    }
  };

  let board: React.ReactNode = null;
  if (versus && state !== null) {
    const vs = state as VersusState;
    const r = ROOM_RULES[vs.kind]!;
    const view = r.view(vs.g as never, 0);
    const toMove = r.toMove(vs.g as never);
    const robots = Array.from({ length: vs.seats - 1 }, (_, k) => k);
    const players = [selfId, ...robots.map(computerId)];
    const names = ['You', ...robots.map((k) => (vs.seats > 2 ? `Computer ${k + 1}` : 'Computer'))];
    const myTurn = !done && toMove.includes(0);
    const help = vs.level !== 'impossible';
    board =
      vs.kind === 'chess' ? (
        <ChessTable
          state={{
            view: view as ChessState,
            names: ['You', 'Computer'],
            seat: 0,
            myTurn: myTurn && !paused && !counting,
            over: done,
            running: !paused && !counting && !done,
            thinking: !done && !myTurn,
            hint: hint?.at === vs.moves ? { from: hint.from, to: hint.to } : null,
            tools: { undo: help, hint: help },
            ink: theme.colors.text,
          }}
          now={elapsed}
          onMove={onChessMove}
          think={think}
          onThought={onThought}
        />
      ) : isClassic(vs.kind) ? (
        <ClassicTable
          kind={vs.kind as GameKind}
          board={view}
          version={vs.moves}
          context={{ seat: 0, canPlay: myTurn && !paused, names, done }}
          onMove={(m) => apply({ seat: 0, move: m })}
          flat={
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
              nameOf={(u) => (u === selfId ? nameOf(u) : names[players.indexOf(u)]!)}
              self={selfId}
            />
          }
        />
      ) : vs.kind === 'ludo' ? (
        <LudoTable
          view={view as LudoState}
          names={names}
          seat={0}
          myTurn={myTurn && !paused && !counting}
          onMove={(m) => apply({ seat: 0, move: m })}
        />
      ) : r.scene ? (
        <SceneView
          game={vs.kind}
          scene={r.scene(view, 0, { now: elapsed(), names, local, myTurn })}
          now={elapsed}
          onAction={(m) => {
            const l = (m as { __local?: Record<string, unknown> } | null)?.__local;
            if (l) setLocal(l);
            else apply({ seat: 0, move: m });
          }}
          disabled={!myTurn || paused}
        />
      ) : null;
  }

  const t = Math.floor(elapsed() / 1000);
  return (
    <Screen edges={full ? ['top', 'bottom'] : ['bottom']}>
      <Stack.Screen options={{ title: game.title }} />
      <FullViewBars />
      <ScrollView
        contentContainerStyle={
          full ? fullContent : { padding: space.lg, gap: space.lg, paddingBottom: 80 }
        }
        scrollEnabled={scrollOn}
        stickyHeaderIndices={full ? [0] : undefined}
        testID="solo-runner"
      >
        <LinearGradient
          colors={game.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.head, full && styles.headFull]}
        >
          {full ? null : <Text style={{ fontSize: 28 }}>{game.emoji}</Text>}
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={full ? 1 : 2}>
              {game.title}
            </Text>
            <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
              {mode === 'computer' ? 'Vs computer' : daily ? 'Daily challenge' : 'Solo'}
              {game.difficulty && !daily ? ` · ${levelName(game.id, difficulty)}` : ''}
              {mark !== null ? ` · Beat ${mark.toLocaleString('en-US')}` : ''}
              {!result ? ` · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : ''}
            </Text>
          </View>
          <FullViewButton />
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
                <Pressable accessibilityLabel="Restart" onPress={restart} hitSlop={8}>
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
            <Prize
              outcome={
                result.result.won
                  ? 'win'
                  : versus && result.status !== 'abandoned' && result.result.score > 0
                    ? 'draw'
                    : 'loss'
              }
            />
            <Text variant="heading">
              {result.status === 'abandoned'
                ? 'Game ended'
                : result.result.won
                  ? 'You did it!'
                  : versus && result.result.score > 0
                    ? 'A draw'
                    : mode === 'computer'
                      ? 'The computer wins this one'
                      : 'Good try'}
            </Text>
            <Text tone="muted">{result.result.summary}</Text>
            <Text variant="title">
              Score {result.result.score}
              {result.result.rank ? ` · #${result.result.rank} today` : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {result.result.points > 0 ? <TurningCoin size={44} loop={false} /> : null}
              <Text variant="title">+{result.result.points} SC</Text>
            </View>
            <PointsNote style={{ alignSelf: 'center' }} />
            {result.result.reward && result.result.points > 0 ? (
              <RewardBreakdownView reward={result.result.reward} />
            ) : result.result.reward ? (
              <Text variant="meta" tone="muted">
                {result.result.reward.lines[0]}
              </Text>
            ) : null}
            <View
              style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}
            >
              {!daily ? (
                <Button title="Play again" icon="refresh" onPress={() => void restartNow()} />
              ) : null}
              {result.status !== 'abandoned' ? (
                <ShareResult kind="result" refId={result.sessionId} label="Share" />
              ) : null}
              <Button title="Back to games" kind="quiet" onPress={() => router.back()} />
            </View>
          </View>
        ) : paused ? (
          <View style={[styles.result, { backgroundColor: theme.colors.surfaceRaised }]}>
            <Ionicons name="pause-circle" size={48} color={theme.colors.accent} />
            <Text variant="title">Paused</Text>
            <Text tone="muted" style={{ textAlign: 'center' }}>
              Your progress is saved. Leave any time and carry on from Continue playing, on any
              device.
            </Text>
            <Button title="Resume" icon="play" onPress={togglePause} />
          </View>
        ) : (
          <View
            style={[
              styles.stage,
              { borderTopColor: CATEGORY_LOOKS[game.category].from },
              full && fullBoard,
            ]}
          >
            {scene && game.board === 'jigdi' && sess?.rules.startsWith('jigdi') ? (
              <JigdiBoard
                state={state as JigdiState}
                onAction={apply}
                disabled={done || !!counting}
                photo={photo}
                stats={scene.stats}
                onDragging={(on) => setScrollOn(!on)}
              />
            ) : scene && moving && sess ? (
              <CanvasBoard
                rules={sess.rules}
                label={game.title}
                state={state}
                elapsed={elapsed}
                onAction={apply}
                locked={done || !!counting}
              />
            ) : scene ? (
              <SceneView
                game={game.id}
                scene={scene}
                onAction={apply}
                disabled={done || !!counting}
              />
            ) : (
              <View style={{ alignItems: 'center', width: '100%' }}>{board}</View>
            )}
            {counting ? (
              <View style={styles.count} pointerEvents="none" testID="game-countdown">
                <Text style={styles.countText}>{counting}</Text>
              </View>
            ) : null}
          </View>
        )}
        {!sess && !error ? <Text tone="muted">Setting up…</Text> : null}
      </ScrollView>
    </Screen>
  );
}
/** A link can open another game over the one being played: start that one afresh. */
function PlayScreen() {
  const p = useLocalSearchParams<{ game: string; daily?: string; resume?: string }>();
  return <Play key={[p.game, p.daily, p.resume].join('|')} />;
}

export default withSection('games', PlayScreen);

const styles = StyleSheet.create({
  headFull: { borderRadius: 14, paddingVertical: 7, paddingHorizontal: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 14 },
  result: { alignItems: 'center', gap: 10, borderRadius: radius.lg, padding: space.xl },
  stage: { borderTopWidth: 4, borderRadius: radius.lg, paddingTop: space.sm, gap: space.md },
  count: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    paddingTop: 80,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: radius.lg,
  },
  countText: { fontSize: 96, fontWeight: '900', color: '#fff' },
  toast: { alignSelf: 'center', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
});
