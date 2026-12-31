'use client';
import * as React from 'react';
import { PointsNote } from '../rewards/policy';
import {
  ArrowLeft,
  Bot,
  Crown,
  DoorOpen,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  anyGameById,
  CATEGORY_LOOKS,
  GameMoveError,
  HUB_GAME_BY_ID,
  ROOM_RULES,
  botSeat,
  botWait,
  computerScore,
  levelName,
  guestGameOk,
  roomComputersOk,
  roomScene,
  seededRandom,
  soloProgress,
  soloRules,
  type Difficulty,
  type HubGame,
  type JigdiState,
  type RoomView,
  type Scene,
  type SoloSession,
  type Stroke,
  type VersusState,
  type RoomKind,
  type WebglGameId,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast, PersonLink, LogoLoader } from '@sampledge/ui';
import { RoomCompetitionPanel } from './challenges';
import { useAuth } from '@/lib/auth';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { ApiFailure } from '@/lib/api';
import { useGamesApi, useRoomReward, useRoom, useServerNow, usePlayerName } from '@/lib/games-hub';
import { RewardBreakdownView } from './company-board';
import { ConfirmDialog } from './confirm-dialog';
import { GameTable, isClassic, playerEntry, roomDirectory, useRoomNews } from './game-table';
import { CoinsIn, SampCoin } from '../coin/coin';
import { Prize } from './game-art';
import { GuideButton } from './game-guide';
import { ShareButton } from './share-dialog';
import { GuestChat, GuestLinkPanel } from './guest-link';
import { askComputer } from '@/lib/game-bot';
import { avatarOf, nameOf } from '../workspace/helpers';
import { chessSetupMove, type ChessChoice } from './chess-options';
import { RoomChatDock } from './room-chat';
import { SceneView } from './scene-view';
import { useGameKeys } from './game-keys';
import { JigdiBoard, forgetJigdiPhoto, keepJigdiPhoto, readJigdiPhoto } from './jigdi-board';
import { Confetti, CountUp, Countdown } from './celebrate';
import { ArenaRunPanel } from './arena-run';
import { LiveRoomBoard } from './live-board';
import { openMatchRoom, useSoloPresence } from './match/finder-context';
import { connectFailed, connecting, MatchConnect } from './match/connect';
import { PlayerFace } from './match/player-face';
import {
  isRaceRoom,
  MatchAfter,
  MatchChat,
  MatchCountdown,
  MatchPlayers,
  RoomCode,
  useMatchHere,
  useMatchStart,
  RatedTag,
} from './match/room';
import { BattleLobby } from './match/battle';
import { WatchedBy } from './match/watch';
import { BrainBattlePanel } from '../brain/battle-panel';

/** The 3D games' board: its own chunk, downloaded only when a 3D game opens (docs/games-3d.md). */
const WebglBoard = React.lazy(() => import('./webgl/webgl-board'));
/** The animated adventure and style games (docs/games-adventure.md). */
const CanvasBoard = React.lazy(() => import('./canvas-board'));
const webglFallback = <LogoLoader label="Loading the game…" className="h-72" />;
/** Real-time boards: they count down on resume too, so a run never restarts mid-obstacle. */
const realtime = (g: HubGame) => g.board === 'webgl' || g.board === 'canvas';

/** Extra choices for a solo game: a way to play, and Jigdi's picture or your own photo. */
export type SoloExtra = {
  variant?: string;
  art?: number | null;
  photo?: string | null;
  /** Computers at the table (games for more than two). */
  computers?: number;
  /** Chess: your colour and the clock. */
  chess?: ChessChoice;
};

type Dir = Map<string, DirectoryEntry>;
/** Computers at the table: `computer`, `computer-2`, … */
const computerId = (k: number) => (k ? `computer-${k + 1}` : 'computer');

function GameHeader({
  game,
  sub,
  onBack,
  right,
}: {
  game: HubGame;
  sub: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-md in-data-play-full:sticky in-data-play-full:top-0 in-data-play-full:z-30 in-data-play-full:rounded-xl in-data-play-full:px-2 in-data-play-full:py-1 max-sm:gap-1.5 max-sm:px-2.5"
      style={{ background: `linear-gradient(120deg, ${game.colors[0]}, ${game.colors[1]})` }}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onBack}
        aria-label="Back to games"
        className="text-white hover:bg-white/20 hover:text-white"
      >
        <ArrowLeft />
      </Button>
      <div className={cn('text-3xl in-data-play-full:hidden', right && 'max-sm:hidden')}>
        {game.emoji}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-title font-medium max-sm:text-label sm:truncate">{game.title}</div>
        <div className="truncate text-meta opacity-90">{sub}</div>
      </div>
      {right}
    </div>
  );
}

function fmtTime(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- solo and vs computer

/**
 * Plays a single-player or vs-computer game on this device (docs/games-hub.md). Every move is
 * kept in a small log; the server replays it once at the end to check the score, so playing
 * costs the server nothing.
 */
export function SoloRunner({
  game,
  mode,
  difficulty,
  daily,
  resumeId,
  onExit,
  variant,
  art,
  photo: pickedPhoto,
  computers,
  chess,
}: {
  game: HubGame;
  mode: 'solo' | 'computer';
  difficulty: Difficulty;
  daily?: boolean;
  resumeId?: string;
  onExit: () => void;
} & SoloExtra) {
  const api = useGamesApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const { directory } = useEngine();
  const me = session!.user.userId;
  const [sess, setSess] = React.useState<SoloSession | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [state, setState] = React.useState<unknown>(null);
  const logRef = React.useRef<unknown[]>([]);
  const [paused, setPaused] = React.useState(false);
  const [result, setResult] = React.useState<SoloSession | null>(null);
  const [finishing, setFinishing] = React.useState(false);
  // Play clock: time already played + since the last resume.
  const clock = React.useRef({ base: 0, since: 0 });
  const elapsed = React.useCallback(
    () => clock.current.base + (clock.current.since ? Date.now() - clock.current.since : 0),
    [],
  );
  const [, redraw] = React.useReducer((x: number) => x + 1, 0);
  const [round, setRound] = React.useState(0);
  // The session to open (resume or after Restart); undefined starts a new game.
  const [openId, setOpenId] = React.useState<string | undefined>(resumeId);
  const [confirmRestart, setConfirmRestart] = React.useState(false);
  // How much of the log the server has (saves send only what's new).
  const savedLen = React.useRef(0);
  const stateRef = React.useRef<unknown>(null);
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = React.useRef<Promise<void>>(Promise.resolve());
  // A new game starts with 3 · 2 · 1 (the clock waits for it).
  const [counting, setCounting] = React.useState(false);
  const [photo, setPhoto] = React.useState<string | null>(pickedPhoto ?? null);

  // One rules object per game: a new one on every render would restart the computer's
  // "thinking" timer each time the clock ticks, so it could wait forever to move.
  const rulesId = sess?.rules ?? null;
  const rules = React.useMemo(() => (rulesId ? soloRules(rulesId) : null), [rulesId]);
  // A computer that moves (Chess, Ludo…). In the other games it is a score to beat on the same
  // puzzle (docs/multiplayer.md → The computer), so the game itself is played as always.
  const versus = !!rulesId?.startsWith('vs:');
  const mark =
    mode === 'computer' && !versus && rulesId ? computerScore(rulesId, difficulty) : null;
  // Somebody waiting for this game can be offered while you play it alone.
  useSoloPresence(sess && !result ? game.id : null);

  // Start (or resume) a session.
  React.useEffect(() => {
    let stale = false;
    setSess(null);
    setResult(null);
    setError(null);
    void (async () => {
      try {
        const s = openId
          ? await api.solo(openId)
          : await api.startSolo({
              game: game.id,
              mode,
              difficulty,
              ...(mode === 'computer' && computers ? { computers } : {}),
              daily: !!daily,
              day: daily ? undefined : undefined,
              ...(variant ? { variant } : {}),
            });
        if (stale) return;
        const r = soloRules(s.rules);
        if (!r) throw new Error('This game isn’t available on this version of the app');
        if (s.status !== 'playing') {
          setSess(s);
          setResult(s);
          return;
        }
        // A newer copy on this device (saved while offline or just before a crash) wins when
        // it continues what the server has.
        const local = readBackup(s.sessionId);
        let log = s.log;
        let base = s.elapsedMs;
        if (
          local &&
          local.log.length > s.log.length &&
          JSON.stringify(local.log.slice(0, s.log.length)) === JSON.stringify(s.log)
        ) {
          log = local.log;
          base = Math.max(base, local.elapsedMs);
        }
        let st = r.create(s.seed, s.difficulty);
        const good: unknown[] = [];
        for (const a of log) {
          try {
            st = r.apply(st, a);
            good.push(a);
          } catch {
            break; // a broken backup never blocks the game
          }
        }
        // Jigdi: the picture you picked is the first move; your own photo stays on this device.
        if (!good.length && s.rules.startsWith('jigdi') && !daily) {
          const first = s.rules === 'jigdi/custom' ? -1 : art;
          if (first !== null && first !== undefined) {
            const a = { art: first, t: 0 };
            try {
              st = r.apply(st, a);
              good.push(a);
            } catch {
              // keep the dealt picture
            }
          }
        }
        // Chess: your colour and clock are the first line of the game.
        if (!good.length && s.rules === 'vs:chess' && chess && !openId) {
          const a = { seat: 0, move: chessSetupMove(chess), t: 0 };
          st = r.apply(st, a);
          good.push(a);
        }
        if (s.rules === 'jigdi/custom') {
          if (pickedPhoto && !openId) keepJigdiPhoto(s.sessionId, pickedPhoto);
          else setPhoto(readJigdiPhoto(s.sessionId));
        }
        logRef.current = good;
        savedLen.current = s.log.length;
        const fresh = !s.log.length && !openId;
        const count = fresh || realtime(game);
        clock.current = { base, since: count ? 0 : Date.now() };
        setCounting(count);
        stateRef.current = st;
        setState(st);
        setSess(s);
        setOpenId(s.sessionId);
      } catch (e) {
        if (!stale) setError((e as Error).message);
      }
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const status = rules && state !== null ? rules.status(state) : null;
  const done = !!status?.done;

  const apply = React.useCallback(
    (action: unknown) => {
      if (!rules || paused || result || counting) return;
      const t = Math.round(elapsed());
      const a = { ...(action as Record<string, unknown>), t };
      // Applied outside the state updater so a move is logged exactly once (React may call
      // updaters twice); stateRef always holds the latest position. Never copy `state` back into
      // it: a render behind quick key presses would bring back an older position, and the game
      // on screen would no longer match its log.
      const cur = stateRef.current;
      if (cur === null || rules.status(cur).done) return;
      let next: unknown;
      try {
        next = rules.apply(cur, a);
      } catch (e) {
        if (e instanceof GameMoveError) toast({ title: e.message, tone: 'danger' });
        else throw e;
        return;
      }
      logRef.current.push(a);
      stateRef.current = next;
      setState(next);
      if (sess) writeBackup(sess.sessionId, logRef.current, t);
      scheduleSave();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, paused, result, elapsed, toast, sess, counting],
  );

  const applyRef = React.useRef(apply);
  applyRef.current = apply;
  // The computer's moves (on this device; logged so the server can check them). It waits a
  // moment ("thinking"), then works out its move from the latest position, so a move made in
  // the meantime is never answered twice and the board stays responsive while it waits.
  React.useEffect(() => {
    if (!sess || !versus || paused || counting || done || state === null) return;
    if (botSeat(state as VersusState) === null) return;
    const delay = botWait(state as VersusState, sess.seed, elapsed());
    let stale = false;
    const id = setTimeout(() => {
      const vs = stateRef.current as VersusState | null;
      const seat = vs && botSeat(vs);
      if (!vs || seat === null) return;
      const seed = (sess.seed ^ (vs.moves * 2654435761)) >>> 0;
      void askComputer({ kind: vs.kind, g: vs.g, seat, level: vs.level, seed }).then((move) => {
        // You may have taken a move back, or left, while it thought.
        if (!stale && stateRef.current === vs && move) applyRef.current({ seat, move });
      });
    }, delay);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [state, sess, versus, paused, counting, done]);

  // A game with a clock of its own (chess): someone runs out of time.
  const flagAt =
    versus && state !== null && !done
      ? (ROOM_RULES[(state as VersusState).kind]!.deadline?.((state as VersusState).g as never) ??
        null)
      : null;
  React.useEffect(() => {
    if (flagAt === null || paused || counting) return;
    const id = setTimeout(
      () => applyRef.current({ tick: true }),
      Math.max(0, flagAt - elapsed()) + 30,
    );
    return () => clearTimeout(id);
  }, [flagAt, paused, counting, elapsed]);

  // Chess hints: worked out on this device; the game only remembers that you asked.
  const [hint, setHint] = React.useState<{ from: number; to: number } | null>(null);
  const plays = versus && state !== null ? (state as VersusState).moves : 0;
  const hintFor = React.useRef(-1);
  React.useEffect(() => {
    if (plays !== hintFor.current) setHint(null);
  }, [plays]);
  // What only this screen knows: the square picked in Team Sudoku.
  const [local, setLocal] = React.useState<Record<string, unknown>>({});
  const onVersusMove = (m: unknown) => {
    const l = (m as { __local?: Record<string, unknown> } | null)?.__local;
    if (l) return setLocal(l);
    apply({ seat: 0, move: m });
    const vs = stateRef.current as VersusState;
    if (!(m as { hint?: boolean } | null)?.hint || botSeat(vs) !== null) return;
    hintFor.current = vs.moves;
    void askComputer({ kind: vs.kind, g: vs.g, seat: 0, level: 'expert', seed: 1 }).then((x) => {
      if (x && hintFor.current === vs.moves) setHint(x as { from: number; to: number });
    });
  };

  const scene: Scene | null = React.useMemo(() => {
    if (!rules || state === null) return null;
    if (versus) return null;
    return rules.scene(state, elapsed());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, state, versus, elapsed, paused]);

  // Timers inside the game (falling blocks, rounds) and running clocks.
  React.useEffect(() => {
    if (!scene || paused || counting || done) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setInterval(redraw, 250);
      return () => clearInterval(id);
    }
  }, [scene, paused, counting, done, apply]);

  // Finish: the server replays the log and records the score.
  React.useEffect(() => {
    if (!sess || !done || result || finishing) return;
    setFinishing(true);
    clock.current = { base: elapsed(), since: 0 };
    void api
      .finishSolo(sess.sessionId, logRef.current, Math.round(clock.current.base))
      .then((r) => {
        clearBackup(sess.sessionId);
        forgetJigdiPhoto(sess.sessionId);
        setResult(r);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setFinishing(false));
  }, [sess, done, result, finishing, api, elapsed]);

  /**
   * Save progress so it carries on on any device (docs/games-hub.md → Resume): only the new
   * moves are sent, with a progress line for Continue playing. Runs a few seconds after a
   * move, every 15 s, when paused, when the tab is hidden and on exit. Saves queue one after
   * another; if the server has a different length it gets the whole log.
   */
  const save = React.useCallback((): Promise<void> => {
    const run = async () => {
      if (!sess || sess.status !== 'playing' || result) return;
      const log = logRef.current;
      if (log.length === savedLen.current) return; // nothing new (an untouched game isn't listed)
      const r = soloRules(sess.rules);
      const st = stateRef.current;
      const status = r && st !== null ? r.status(st) : null;
      if (status?.done) return; // the finish call records it
      const progress =
        r && st !== null && status ? soloProgress(sess.rules, st, status, elapsed()) : undefined;
      const ms = Math.round(elapsed());
      const from = savedLen.current;
      try {
        const res = await api.saveSolo(sess.sessionId, log.slice(from), ms, { from, progress });
        savedLen.current = res.logLength;
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 409) {
          // Out of step: send everything (refused only if another device went further).
          const res = await api.saveSolo(sess.sessionId, log, ms, { progress }).catch(() => null);
          if (res) savedLen.current = res.logLength;
        }
        // Offline: the copy on this device is sent next time.
      }
    };
    saving.current = saving.current.then(run, run);
    return saving.current;
  }, [sess, result, api, elapsed]);
  const saveRef = React.useRef(save);
  saveRef.current = save;
  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveRef.current(), 2500);
  };
  React.useEffect(() => {
    const id = setInterval(() => void saveRef.current(), 15_000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') void saveRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onHide);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      void saveRef.current();
    };
  }, []);

  const togglePause = () => {
    if (paused) {
      if (realtime(game)) setCounting(true);
      else clock.current.since = Date.now();
      setPaused(false);
    } else {
      clock.current = { base: elapsed(), since: 0 };
      setPaused(true);
      void save();
    }
  };
  // Leaving keeps the game in Continue playing (nothing is lost or scored).
  const quit = async () => {
    if (sess && !done && !result) await save();
    onExit();
  };
  const restartNow = async () => {
    if (sess && !done && !result && !daily) {
      const s = await api.restartSolo(sess.sessionId);
      clearBackup(sess.sessionId);
      setOpenId(s.sessionId);
    } else setOpenId(undefined);
    stateRef.current = null;
    setState(null);
    setPaused(false);
    setConfirmRestart(false);
    setRound((r) => r + 1);
  };
  const restart = () => {
    // Nothing to lose: start again straight away. Otherwise confirm first.
    if (!sess || done || result || !logRef.current.length) return void restartNow();
    setConfirmRestart(true);
  };

  // Your keys for this game (docs/shortcuts.md) and the matching on-screen buttons.
  const keys = useGameKeys({
    category: game.category,
    onExit: () => void quit(),
    onPause: sess && !done && !result && !paused ? togglePause : null,
    onResume: paused && !result ? togglePause : null,
    onRestart: sess && !daily && !confirmRestart ? restart : null,
    sound: game.board === 'canvas' || game.id === 'ludo' || game.id === 'chess',
  });

  const sub = [
    mode === 'computer' ? 'Vs computer' : daily ? 'Daily challenge' : 'Solo',
    game.difficulty && !daily ? levelName(game.id, difficulty) : null,
    mark !== null ? `Beat ${mark.toLocaleString()}` : null,
    !result && sess ? fmtTime(elapsed()) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Versus: the board from in-chat games, or the room scene for party games.
  let board: React.ReactNode = null;
  if (versus && state !== null && sess) {
    const vs = state as VersusState;
    const r = ROOM_RULES[vs.kind]!;
    const view = r.view(vs.g as never, 0);
    const toMove = r.toMove(vs.g as never);
    const robots = Array.from({ length: vs.seats - 1 }, (_, k) => k);
    const players = [me, ...robots.map(computerId)];
    const names = ['You', ...robots.map((k) => (vs.seats > 2 ? `Computer ${k + 1}` : 'Computer'))];
    const dir = new Map(directory);
    robots.forEach((k) => dir.set(computerId(k), playerEntry(computerId(k), names[k + 1]!)));
    const myTurn = !done && toMove.includes(0);
    board = (
      <GameTable
        kind={vs.kind}
        board={view}
        players={players}
        names={names}
        me={me}
        seat={0}
        toMove={toMove.map((k) => players[k]!)}
        done={done}
        version={vs.moves}
        canPlay={myTurn && !paused && !counting}
        onMove={onVersusMove}
        now={elapsed}
        chess={{
          running: !paused && !counting && !done,
          thinking: !done && !myTurn,
          hint,
          tools: { undo: vs.level !== 'impossible', hint: vs.level !== 'impossible' },
        }}
        directory={dir}
        scene={
          isClassic(vs.kind) || !r.scene
            ? null
            : r.scene(view, 0, { now: elapsed(), names, local, myTurn })
        }
      />
    );
  }

  return (
    <div
      {...keys.surfaceProps}
      className={cn(
        'mx-auto flex w-full flex-col gap-4 p-4',
        game.board === 'jigdi'
          ? 'max-w-6xl'
          : realtime(game) || game.id === 'chess'
            ? 'max-w-5xl'
            : 'max-w-4xl',
        keys.surfaceProps.className,
      )}
      data-testid="solo-runner"
    >
      <GameHeader
        game={game}
        sub={sub}
        onBack={() => void quit()}
        right={
          !result ? (
            <div className="flex gap-1 max-sm:gap-0">
              {keys.buttons}
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-white hover:bg-white/20 hover:text-white"
                aria-label={paused ? 'Resume' : 'Pause'}
                onClick={togglePause}
                disabled={!sess || done}
              >
                {paused ? <Play /> : <Pause />}
              </Button>
              {!daily ? (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="text-white hover:bg-white/20 hover:text-white"
                  aria-label="Restart"
                  onClick={restart}
                  disabled={!sess}
                >
                  <RotateCcw />
                </Button>
              ) : null}
              {/* On a phone the arrow on the left does this, so the name of the game has room. */}
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-white hover:bg-white/20 hover:text-white max-sm:hidden"
                aria-label="Exit"
                onClick={() => void quit()}
              >
                <X />
              </Button>
            </div>
          ) : null
        }
      />
      {error ? (
        <div className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-body text-danger">
          {error}
        </div>
      ) : null}
      {!sess && !error ? <div className="p-10 text-center text-text-muted">Setting up…</div> : null}
      {result?.result ? (
        <ResultCard
          won={result.result.won}
          draw={!!versus && result.status !== 'abandoned' && result.result.score > 0}
          title={
            result.status === 'abandoned'
              ? 'Game ended'
              : result.result.won
                ? 'You did it!'
                : versus && result.result.score > 0
                  ? 'A draw'
                  : mode === 'computer'
                    ? 'The computer wins this one'
                    : 'Good try'
          }
          summary={result.result.summary}
          score={result.result.score}
          points={result.result.points}
          rank={result.result.rank}
          extra={
            result.result.reward && result.result.points > 0 ? (
              <RewardBreakdownView reward={result.result.reward} />
            ) : result.result.reward ? (
              <div className="text-meta text-text-muted">{result.result.reward.lines[0]}</div>
            ) : undefined
          }
          shareRef={result.status === 'abandoned' ? undefined : result.sessionId}
          onAgain={daily ? undefined : () => void restartNow()}
          onExit={onExit}
        />
      ) : paused ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-10">
          <Pause className="size-10 text-accent" />
          <div className="text-title font-semibold">Paused</div>
          <div className="text-body text-text-muted">
            Your progress is saved. Carry on here or later from Continue playing on any device.
          </div>
          <Button onClick={togglePause}>
            <Play /> Resume
          </Button>
        </div>
      ) : (
        <div
          className="relative flex flex-col items-center gap-4 overflow-hidden rounded-2xl border border-border bg-surface p-4 pt-5"
          style={{
            // Each category has its own board look (docs/games-hub.md → Look).
            backgroundImage: `radial-gradient(ellipse at top, color-mix(in srgb, ${CATEGORY_LOOKS[game.category].from} 22%, transparent), transparent 60%)`,
          }}
          data-look={game.category}
        >
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5"
            style={{
              background: `linear-gradient(90deg, ${CATEGORY_LOOKS[game.category].from}, ${CATEGORY_LOOKS[game.category].to})`,
            }}
          />
          {scene && game.board === 'jigdi' && sess?.rules.startsWith('jigdi') ? (
            <JigdiBoard
              state={state as JigdiState}
              onAction={apply}
              disabled={done || counting}
              photo={photo}
              stats={scene.stats}
            />
          ) : scene && game.board === 'webgl' ? (
            <React.Suspense fallback={webglFallback}>
              <WebglBoard
                game={game.id as WebglGameId}
                state={state}
                elapsed={elapsed}
                onAction={apply}
                locked={done || counting || finishing}
              />
            </React.Suspense>
          ) : scene && game.board === 'canvas' && sess ? (
            <React.Suspense fallback={webglFallback}>
              <CanvasBoard
                rules={sess.rules}
                state={state}
                elapsed={elapsed}
                onAction={apply}
                locked={done || counting || finishing}
              />
            </React.Suspense>
          ) : scene ? (
            <SceneView game={game.id} scene={scene} onAction={apply} disabled={done || counting} />
          ) : (
            board
          )}
          {counting ? (
            <Countdown
              accent={game.colors[0]}
              onDone={() => {
                clock.current = { base: clock.current.base, since: Date.now() };
                setCounting(false);
              }}
            />
          ) : null}
          {finishing ? <div className="text-meta text-text-muted">Checking your score…</div> : null}
        </div>
      )}
      {!result && sess ? <HowTo game={game} detailsRef={keys.howToRef} /> : null}
      <ConfirmDialog
        open={confirmRestart}
        title="Restart this game?"
        description="Your progress in this game is lost and it starts again from the beginning. The game you restart earns no SampCoins."
        confirm="Restart"
        tone="danger"
        onClose={() => setConfirmRestart(false)}
        onConfirm={async () => {
          try {
            await restartNow();
          } catch (e) {
            toast({ tone: 'danger', title: (e as Error).message });
          }
        }}
      />
    </div>
  );
}

/**
 * Two people taking turns on this device (docs/games-hub.md → One device). It stays here: no
 * points, no record, nothing sent.
 */
export function LocalRunner({
  game,
  chess,
  onExit,
}: {
  game: HubGame;
  chess?: ChessChoice;
  onExit: () => void;
}) {
  const kind = game.room as RoomKind;
  const rules = ROOM_RULES[kind]!;
  const started = React.useRef(0);
  const now = React.useCallback(() => Date.now() - started.current, []);
  const { toast } = useToast();
  const begin = React.useCallback(() => {
    started.current = Date.now();
    return rules.setup(2, seededRandom(Date.now() >>> 0), {
      now: 0,
      settings: { solo: 'local', clock: chess?.clock },
    });
  }, [rules, chess]);
  const [g, setG] = React.useState<unknown>(begin);
  const [n, setN] = React.useState(0);
  const outcome = rules.outcome(g as never);
  const toMove = rules.toMove(g as never);
  const turn = toMove[0] ?? 0;
  const names = kind === 'chess' ? ['White', 'Black'] : ['Player 1', 'Player 2'];
  const ids = ['local-1', 'local-2'];
  const directory = React.useMemo(
    () => new Map(ids.map((id, i) => [id, playerEntry(id, names[i]!)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind],
  );
  const flagAt = rules.deadline?.(g as never) ?? null;
  React.useEffect(() => {
    if (flagAt === null) return;
    const id = setTimeout(
      () => setG((x: unknown) => rules.tick!(x as never, now())),
      Math.max(0, flagAt - now()) + 30,
    );
    return () => clearTimeout(id);
  }, [flagAt, rules, now]);
  const move = (m: unknown) => {
    try {
      // Undo and redo are always seat 0's to ask for; a shared board takes them from anyone.
      const free = !!(m as { undo?: boolean; redo?: boolean })?.undo || !!(m as { redo?: boolean })?.redo; // prettier-ignore
      setG(rules.play(g as never, free ? 0 : turn, m, now()));
      setN((x) => x + 1);
    } catch (e) {
      if (e instanceof GameMoveError) toast({ title: e.message, tone: 'danger' });
      else throw e;
    }
  };
  const again = () => {
    setG(begin());
    setN(0);
  };
  const keys = useGameKeys({
    category: game.category,
    onExit,
    onRestart: again,
    sound: kind === 'chess',
  });
  const view = rules.view(g as never, turn);
  return (
    <div
      {...keys.surfaceProps}
      className={cn(
        'mx-auto flex w-full max-w-5xl flex-col gap-4 p-4',
        keys.surfaceProps.className,
      )}
      data-testid="local-runner"
    >
      <GameHeader
        game={game}
        sub="Two players, this device"
        onBack={onExit}
        right={
          <div className="flex gap-1">
            {keys.buttons}
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-white hover:bg-white/20 hover:text-white"
              aria-label="Restart"
              onClick={again}
            >
              <RotateCcw />
            </Button>
          </div>
        }
      />
      {outcome ? (
        <ResultCard
          won={outcome.winners.length === 1}
          draw={outcome.winners.length !== 1}
          title={outcome.winners.length === 1 ? `${names[outcome.winners[0]!]} won!` : 'A draw'}
          summary={`${outcome.reason[0]!.toUpperCase()}${outcome.reason.slice(1)}. Games on one device earn no SampCoins.`}
          onAgain={again}
          onExit={onExit}
        />
      ) : null}
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-4">
        {!outcome && kind !== 'chess' ? (
          <div className="text-label font-semibold">{names[turn]}’s turn</div>
        ) : null}
        <GameTable
          kind={kind}
          board={view}
          players={ids}
          names={names}
          me={ids[turn]!}
          seat={kind === 'chess' ? 0 : turn}
          toMove={toMove.map((k) => ids[k]!)}
          done={!!outcome}
          version={n}
          canPlay={!outcome}
          onMove={move}
          directory={directory}
          now={now}
          chess={{ both: true, tools: { undo: true } }}
          scene={
            isClassic(kind) || !rules.scene
              ? null
              : rules.scene(view, turn, { now: Date.now(), names, local: {}, myTurn: !outcome })
          }
        />
      </div>
      <HowTo game={game} detailsRef={keys.howToRef} />
    </div>
  );
}

function HowTo({
  game,
  detailsRef,
}: {
  game: HubGame;
  detailsRef?: React.Ref<HTMLDetailsElement>;
}) {
  return (
    <details
      ref={detailsRef}
      className="rounded-xl border border-border bg-surface-raised/50 p-3 text-body in-data-play-full:not-open:hidden"
    >
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
        {game.howTo.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
      <div className="mt-3">
        <GuideButton id={game.id} />
      </div>
    </details>
  );
}

function ResultCard({
  won,
  draw,
  title,
  summary,
  score,
  points,
  rank,
  onAgain,
  onExit,
  extra,
  shareRef,
  after,
}: {
  won: boolean;
  draw?: boolean;
  title: string;
  summary: string;
  score?: number;
  points?: number;
  rank?: number | null;
  onAgain?: () => void;
  onExit: () => void;
  extra?: React.ReactNode;
  /** The finished game (session or room id), when it can be shared. */
  shareRef?: string;
  /** What comes next in a match, in place of the buttons. */
  after?: React.ReactNode;
}) {
  return (
    <div
      className="sc-pop-in flex flex-col items-center gap-4 rounded-3xl border border-border bg-surface-raised p-8 text-center shadow-lg"
      data-testid="game-result"
    >
      {won ? <Confetti /> : null}
      <Prize outcome={won ? 'win' : draw ? 'draw' : 'loss'} />
      <div className="relative text-heading font-bold">{title}</div>
      <div className="text-body text-text-muted">{summary}</div>
      <div className="flex flex-wrap justify-center gap-3">
        {score !== undefined ? <Stat label="Score" value={<CountUp to={score} />} /> : null}
        {points !== undefined ? (
          <span className="relative">
            {won && points > 0 ? <CoinsIn n={points} /> : null}
            <Stat
              label="SampCoins"
              value={
                <>
                  <SampCoin turn className="me-1" />
                  <CountUp to={points} prefix="+" />
                </>
              }
            />
          </span>
        ) : null}
        {rank ? <Stat label="Today’s rank" value={`#${rank}`} /> : null}
      </div>
      {points !== undefined && !after ? <PointsNote /> : null}
      {extra}
      {after ?? (
        <div className="flex flex-wrap justify-center gap-2">
          {onAgain ? (
            <Button onClick={onAgain}>
              <RotateCcw /> Play again
            </Button>
          ) : null}
          {shareRef ? <ShareButton kind="result" refId={shareRef} label="Share" /> : null}
          <Button variant="secondary" onClick={onExit}>
            Back to games
          </Button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-24 rounded-xl bg-surface px-4 py-2">
      <div className="text-meta uppercase tracking-wide text-text-subtle">{label}</div>
      <div className="text-title font-bold tabular-nums">{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------- rooms

/** A multiplayer room: lobby, live game and result (docs/games-hub.md). */
export function RoomScreen({
  roomId,
  onExit,
  onInvite,
  onOpenRoom,
}: {
  roomId: string;
  onExit: () => void;
  onInvite: (room: RoomView) => void;
  onOpenRoom: (roomId: string) => void;
}) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const { directory: people } = useEngine();
  const me = session!.user.userId;
  const { room, setRoom, error, reload } = useRoom(roomId);
  // Which room is on the screen, for news about others (match/finder.tsx).
  React.useEffect(() => {
    document.body.dataset.gameRoom = roomId;
    return () => {
      if (document.body.dataset.gameRoom === roomId) delete document.body.dataset.gameRoom;
    };
  }, [roomId]);
  // Guests and computers carry their names in the room.
  const directory = React.useMemo(() => roomDirectory(people, room), [people, room]);
  useRoomNews(room, me);
  const now = useServerNow(room?.serverNow);
  const reward = useRoomReward(roomId, room?.status === 'finished' && room.seats.includes(me));
  const starting = useMatchStart(room, now);
  // No pop-up of the dashboard may cover a running match (lib/panel-news.ts).
  const playing = room?.status === 'active';
  React.useEffect(() => {
    if (!playing) return;
    document.body.dataset.liveMatch = 'on';
    return () => void delete document.body.dataset.liveMatch;
  }, [playing]);
  const [confirmLeave, setConfirmLeave] = React.useState(false);
  // Both pressed Play again: on to the next match.
  const next = room?.match?.nextRoomId;
  const openRoom = React.useRef(onOpenRoom);
  openRoom.current = onOpenRoom;
  useMatchHere(room, setRoom, me, (id) => openRoom.current(id));
  // With more than two only those who pressed Play again go on.
  const goOn = (room?.seats.length ?? 0) <= 2 || !!room?.match?.again.includes(me);
  React.useEffect(() => {
    if (next && goOn) openRoom.current(next);
  }, [next, goOn]);
  const [busy, setBusy] = React.useState(false);
  const [local, setLocal] = React.useState<Record<string, unknown>>({});
  const [chatOpen, setChatOpen] = React.useState(false);

  // The same function for as long as the room is open: a run that is being played must not
  // start over because the room was refreshed.
  const roomNow = React.useRef(room);
  roomNow.current = room;
  const act = React.useCallback(
    async (body: Parameters<typeof api.act>[1], quietError = false) => {
      const room = roomNow.current;
      if (!room) return null;
      setBusy(true);
      // Forgotten at once: a page loaded before the answer is back must not open the room again.
      if (body.action === 'leave' || body.action === 'cancel') openMatchRoom.set(null);
      try {
        const r = await api.act(room.roomId, { version: room.version, ...body });
        setRoom((cur) => (!cur || r.version >= cur.version ? r : cur));
        return r;
      } catch (e) {
        if (!quietError) toast({ title: (e as Error).message, tone: 'danger' });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [api, setRoom, toast],
  );

  // Timers: when the room's deadline passes, ask the server to move on (it checks the time).
  React.useEffect(() => {
    if (!room || room.status !== 'active' || !room.deadlineAt) return;
    const wait = Math.max(200, room.deadlineAt - now() + 300);
    const id = setTimeout(() => void act({ action: 'tick' }, true), wait);
    return () => clearTimeout(id);
  }, [room, now, act]);
  React.useEffect(() => setLocal({}), [room?.version]);
  // Your keys for this game (docs/shortcuts.md); Exit leaves the screen, the room carries on.
  const keys = useGameKeys({
    category: room ? anyGameById(room.game)?.category : null,
    onExit,
  });

  if (error && !room)
    return (
      <div
        className="m-4 flex flex-col items-start gap-3 rounded-xl border border-danger/40 bg-danger/10 p-4 text-danger"
        role="alert"
      >
        {error}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void reload()} data-testid="room-retry">
            <RotateCcw /> Try again
          </Button>
          <Button size="sm" variant="secondary" onClick={onExit}>
            Back to games
          </Button>
        </div>
      </div>
    );
  if (!room) return <LogoLoader label="Opening the game…" className="p-10" />;
  const game = anyGameById(room.game)!;
  // Players who may not know each other: their own chat, clock and result (docs/multiplayer.md).
  const match = room.match ?? null;
  const strangers = !!match && match.source !== 'invite';
  const host = room.hostId === me;
  // A Battle Room goes on without its host.
  const cancels = host && room.status === 'lobby' && !room.battle;
  const mine = room.members.find((m) => m.userId === me);
  // Guests can't see the members' chat, so a room with guests has one chat everyone can use.
  const withGuests = !!room.guestLink || room.members.some((m) => m.kind === 'guest');
  const short = (u: string) =>
    room.members.find((m) => m.userId === u)?.name ?? pn(u, nameOf(u, directory)).split(' ')[0]!;
  const names = room.seats.map((u) => (u === me ? 'You' : short(u)));
  const myTurn = room.toMove.includes(me);
  const stage = !strangers
    ? null
    : connecting(room)
      ? 'Connecting players'
      : connectFailed(room)
        ? 'Not started'
        : room.status === 'active'
          ? starting
            ? 'Match starting'
            : 'Battle in progress'
          : room.status === 'finished'
            ? 'Match completed'
            : null;
  const sub = `${room.mode === 'teams' ? 'Team vs team' : room.mode === 'two' ? 'Two players' : 'Group'} · ${
    stage
      ? stage
      : room.status === 'lobby'
        ? 'Waiting room'
        : room.status === 'active'
          ? myTurn && !isRaceRoom(room)
            ? 'Your turn'
            : 'Playing'
          : 'Game over'
  }`;

  const onMove = (move: unknown) => {
    const l = (move as { __local?: Record<string, unknown> } | null)?.__local;
    if (l) return setLocal(l);
    void act({ action: 'move', move });
  };

  let body: React.ReactNode;
  if (match && (connecting(room) || connectFailed(room))) {
    body = (
      <MatchConnect
        room={room}
        me={me}
        game={game}
        now={now}
        onExit={onExit}
        onCancel={() => void act({ action: 'leave' }).then(onExit)}
      />
    );
  } else if (room.status === 'lobby' && room.battle) {
    body = (
      <BattleLobby
        room={room}
        me={me}
        game={game}
        busy={busy}
        act={act}
        now={now}
        code={<RoomCode room={room} game={game} />}
        onExit={onExit}
        onOpenRoom={onOpenRoom}
      />
    );
  } else if (room.status === 'lobby') {
    body = (
      <Lobby
        code={<RoomCode room={room} game={game} />}
        room={room}
        me={me}
        dir={directory}
        busy={busy}
        act={act}
        onInvite={() => onInvite(room)}
        game={game}
      />
    );
  } else if (room.status === 'active' || room.status === 'finished') {
    const live = room.status === 'active';
    const canPlay = live && !busy && room.mySeat !== null && !starting;
    const sc = isClassic(room.kind) ? null : roomScene(room, { now: now(), names, local, me });
    let board: React.ReactNode = (
      <GameTable
        kind={room.kind}
        board={room.board}
        players={room.seats}
        names={names}
        me={me}
        seat={room.mySeat}
        toMove={room.toMove}
        done={!live}
        version={room.version}
        canPlay={canPlay && (myTurn || !!sc)}
        onMove={onMove}
        directory={directory}
        scene={sc}
        now={now}
        canvas={
          <SketchCanvas
            room={room}
            canDraw={!!sc?.canvas?.canDraw && live}
            round={sc?.canvas?.round ?? 0}
          />
        }
      />
    );
    // Arena (3D games) and races: your own run plays here; the standings show below it.
    if ((room.kind === 'arena' || room.kind === 'race') && live)
      board = (
        <>
          <ArenaRunPanel
            room={room}
            act={act}
            accent={game.colors[0]}
            auto={strangers ? !starting : undefined}
          />
          {board}
        </>
      );
    // Both play at the same moment: the board follows the server (docs/games-live.md).
    if (room.kind === 'live' && live && room.mySeat !== null)
      board = <LiveRoomBoard room={room} names={room.seats.map(short)} />;
    // Brain battles (docs/brain-arena.md): your run on the arena game's own board.
    if (room.kind === 'brainbattle' && live)
      board = (
        <>
          <BrainBattlePanel room={room} act={act} auto={strangers} />
          {board}
        </>
      );
    body = (
      <div className="flex flex-col gap-4">
        {match ? (
          <>
            <MatchPlayers room={room} me={me} now={now} />
            <WatchedBy roomId={room.roomId} />
          </>
        ) : (
          <Scoreboard room={room} me={me} dir={directory} />
        )}
        <RatedTag room={room} />
        {room.competition ? (
          <RoomCompetitionPanel
            roomId={room.roomId}
            game={room.game}
            competition={room.competition}
            finished={room.status === 'finished'}
          />
        ) : null}
        {room.status === 'finished' && room.result ? (
          <ResultCard
            won={room.result.winners.includes(me)}
            draw={room.result.draw}
            title={
              room.result.draw
                ? 'It’s a draw'
                : room.result.winners.includes(me)
                  ? room.mode === 'teams'
                    ? 'Your team won!'
                    : 'You won!'
                  : `${room.result.winners.map((u) => (u === me ? 'You' : short(u))).join(' & ') || 'Nobody'} won`
            }
            summary={room.result.reason}
            points={reward?.points}
            extra={
              reward && !reward.points && reward.why ? (
                <p className="text-meta text-text-muted">{reward.why}</p>
              ) : undefined
            }
            shareRef={
              !strangers && mine?.status === 'joined' && room.seats.includes(me)
                ? room.roomId
                : undefined
            }
            after={
              strangers ? (
                <MatchAfter room={room} me={me} setRoom={setRoom} onExit={onExit} />
              ) : undefined
            }
            onAgain={
              mine?.status === 'joined' || room.seats.includes(me)
                ? () =>
                    void act({ action: 'rematch' }).then((r) => {
                      if (r && r.roomId !== room.roomId) onOpenRoom(r.roomId);
                    })
                : undefined
            }
            onExit={onExit}
          />
        ) : null}
        {/* A live game that is over has only its scores left, and those are at the top. */}
        {room.kind === 'live' && !live ? null : (
          <div className="relative flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-2 sm:p-4">
            {board}
            {/* A brain battle counts down on its own board. */}
            {strangers && room.kind !== 'brainbattle' ? <MatchCountdown left={starting} /> : null}
          </div>
        )}
        {room.lastMove?.text && room.kind !== 'ludo' ? (
          <div className="text-center text-meta text-text-muted">{room.lastMove.text}</div>
        ) : null}
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-10 text-center">
        <div className="text-5xl">{game.emoji}</div>
        <div className="text-title font-semibold">
          {room.status === 'cancelled' ? 'This game was cancelled' : 'This room has closed'}
        </div>
        <Button variant="secondary" onClick={onExit}>
          Back to games
        </Button>
      </div>
    );
  }

  return (
    <div
      {...keys.surfaceProps}
      className={cn(
        'mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 transition-[padding] duration-200',
        // The chat panel docks on the right of wide screens: make room so it never covers the board.
        // Narrow screens: the sheet covers the lower part, so the board can scroll up above it.
        // The chat button floats: the last row can be scrolled clear of it.
        !chatOpen && match && 'pb-28 md:pb-20',
        chatOpen && 'pb-[62dvh] lg:max-w-[calc(56rem+392px)] lg:pr-[392px] lg:pb-4',
        keys.surfaceProps.className,
        keys.full && (chatOpen ? 'max-lg:pb-[62dvh]' : 'pb-28 md:pb-20'),
      )}
      data-testid="game-room"
    >
      <GameHeader
        game={game}
        sub={sub}
        onBack={onExit}
        right={
          room.status === 'active' || room.status === 'lobby' ? (
            <div className="flex items-center gap-1">
              {keys.buttons}
              <Button
                size="sm"
                variant="ghost"
                className="text-white hover:bg-white/20 hover:text-white"
                aria-label={
                  cancels ? 'Cancel game' : room.status === 'active' ? 'Leave game' : 'Leave'
                }
                onClick={() =>
                  strangers && room.status === 'active'
                    ? setConfirmLeave(true)
                    : void act({
                        action: cancels ? 'cancel' : 'leave',
                        ...(room.battle ? { version: undefined } : {}),
                      }).then((r) => r && onExit())
                }
              >
                {room.status === 'active' ? <Flag /> : <DoorOpen />}
                <span className="hidden sm:inline">
                  {cancels ? 'Cancel game' : room.status === 'active' ? 'Leave game' : 'Leave'}
                </span>
              </Button>
            </div>
          ) : (
            keys.buttons
          )
        }
      />
      {body}
      {match &&
      (room.status === 'lobby' || room.status === 'active' || room.status === 'finished') ? (
        <MatchChat
          room={room}
          me={me}
          setRoom={setRoom}
          onOpenChange={setChatOpen}
          onBlocked={onExit}
          full={keys.full}
        />
      ) : withGuests ? null : room.status === 'lobby' ||
        room.status === 'active' ||
        room.status === 'finished' ? (
        <RoomChatDock room={room} onOpenChange={setChatOpen} full={keys.full} />
      ) : null}
      <ConfirmDialog
        open={confirmLeave}
        title="Leave this match?"
        description={
          room.seats.length > 2
            ? 'The others play on without you.'
            : 'Once the game has begun, the other player wins if you leave.'
        }
        confirm="Leave"
        cancel="Keep playing"
        tone="danger"
        onClose={() => setConfirmLeave(false)}
        onConfirm={async () => {
          const r = await act({ action: 'leave', version: undefined });
          setConfirmLeave(false);
          if (r) onExit();
        }}
      />
      {withGuests && !match ? (
        <GuestChat
          messages={room.guestChat ?? []}
          me={me}
          hint
          onSend={async (text) => setRoom(await api.guestChat(room.roomId, text))}
        />
      ) : null}
      {room.status === 'active' || (room.status === 'finished' && !strangers) ? (
        <PointsNote className="self-center in-data-play-full:hidden" />
      ) : null}
      <HowTo game={game} detailsRef={keys.howToRef} />
      {room.status !== 'lobby' && !strangers ? (
        <button
          type="button"
          className="self-center text-meta text-text-subtle underline-offset-2 hover:underline in-data-play-full:hidden"
          onClick={() =>
            void api
              .report(room.roomId, { reason: 'other', details: 'Reported from the game screen' })
              .then(() =>
                toast({ title: 'Thanks. The workspace owner will take a look.', tone: 'success' }),
              )
          }
        >
          Report a problem in this game
        </button>
      ) : null}
    </div>
  );
}

function Scoreboard({ room, me, dir }: { room: RoomView; me: string; dir: Dir }) {
  const pn = usePlayerName();
  const scores = (room.board as { scores?: number[] } | null)?.scores;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {room.seats.map((u, i) => {
        const m = room.members.find((x) => x.userId === u);
        const turn = room.toMove.includes(u) && room.status === 'active';
        return (
          <div
            key={u}
            className={cn(
              'flex items-center gap-2 rounded-full border px-3 py-1.5 transition',
              turn ? 'border-accent bg-accent-soft' : 'border-border bg-surface-raised',
              m?.status === 'left' && 'opacity-50',
            )}
          >
            <Avatar size="xs" name={pn(u, nameOf(u, dir))} src={avatarOf(u, dir)} userId={u} />
            <span className="text-label font-medium">
              {u === me ? (
                'You'
              ) : (
                <PlayerLink room={room} userId={u} name={pn(u, nameOf(u, dir))} short />
              )}
            </span>
            {room.mode === 'teams' && m?.team !== null && m?.team !== undefined ? (
              <span className="text-meta text-text-muted">{room.teamNames[m.team]}</span>
            ) : null}
            {Array.isArray(scores) && scores[i] !== undefined ? (
              <span className="text-label font-bold tabular-nums">{scores[i]}</span>
            ) : null}
            {m?.away && m.kind !== 'computer' && room.status === 'active' ? (
              <span className="text-meta text-warning">away</span>
            ) : null}
            {room.result?.winners.includes(u) ? <Crown className="size-4 text-warning" /> : null}
          </div>
        );
      })}
    </div>
  );
}

/** Accounts open their profile; guests and computers are only a name. */
function PlayerLink({
  room,
  userId,
  name,
  short,
}: {
  room: RoomView;
  userId: string;
  name: string;
  short?: boolean;
}) {
  if (room.members.find((m) => m.userId === userId)?.kind) return <>{name}</>;
  return (
    <PersonLink userId={userId} name={name}>
      {short ? name.split(' ')[0] : name}
    </PersonLink>
  );
}

function Lobby({
  room,
  me,
  dir,
  busy,
  act,
  onInvite,
  game,
  code,
}: {
  /** The room's code, when it has one. */
  code?: React.ReactNode;
  room: RoomView;
  me: string;
  dir: Dir;
  busy: boolean;
  act: (b: {
    action: 'join' | 'decline' | 'start' | 'remove' | 'team' | 'computer';
    userId?: string;
    team?: number;
  }) => Promise<RoomView | null>;
  onInvite: () => void;
  game: HubGame;
}) {
  const pn = usePlayerName();
  const host = room.hostId === me;
  const mine = room.members.find((m) => m.userId === me);
  const joined = room.members.filter((m) => m.status === 'joined');
  const open = room.max - joined.length;
  const label: Record<string, string> = {
    joined: 'Joined',
    invited: 'Invited',
    declined: 'Declined',
    left: 'Left',
    removed: 'Removed',
  };
  const match = room.match ?? null;
  const strangers = !!match && match.source !== 'invite';
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      {code}
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-title font-semibold">Waiting room</div>
        <span className="rounded-full bg-surface-raised px-3 py-1 text-meta text-text-muted">
          {joined.length} of {room.max} joined · needs {room.min}
        </span>
        <span className="rounded-full bg-surface-raised px-3 py-1 text-meta text-text-muted">
          {strangers
            ? match.listed
              ? 'Open for everyone'
              : 'Private room'
            : room.visibility === 'public'
              ? 'Open to the workspace'
              : 'Invite only'}
        </span>
        {room.deadlineAt ? (
          <span className="text-meta text-text-subtle">
            Closes{' '}
            {new Date(room.deadlineAt).toLocaleString([], {
              weekday: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </span>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {room.members
          .filter((m) => m.status !== 'removed')
          .map((m) => (
            <div
              key={m.userId}
              className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2"
              data-testid="lobby-member"
            >
              {match?.players[m.userId] ? (
                <PlayerFace
                  avatar={match.players[m.userId]!.avatar}
                  name={match.players[m.userId]!.name}
                  size={36}
                />
              ) : (
                <Avatar
                  size="sm"
                  name={pn(m.userId, nameOf(m.userId, dir))}
                  src={avatarOf(m.userId, dir)}
                  userId={m.userId}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-label font-medium">
                  {m.userId === me ? (
                    'You'
                  ) : (
                    <PlayerLink
                      room={room}
                      userId={m.userId}
                      name={pn(m.userId, nameOf(m.userId, dir))}
                    />
                  )}
                  {m.userId === room.hostId ? (
                    <span className="ml-1.5 text-meta text-accent">Host</span>
                  ) : null}
                </div>
                <div
                  className={cn(
                    'text-meta',
                    m.status === 'joined'
                      ? 'text-success'
                      : m.status === 'declined'
                        ? 'text-danger'
                        : 'text-text-muted',
                  )}
                >
                  {m.kind === 'computer' ? 'Computer · ready' : label[m.status]}
                  {m.kind === 'guest' ? ' · guest' : ''}
                  {m.status === 'joined' && m.away && m.kind !== 'computer' ? ' · away' : ''}
                </div>
              </div>
              {room.mode === 'teams' && m.status !== 'declined' ? (
                <select
                  value={m.team ?? 0}
                  disabled={busy || !(host || m.userId === me)}
                  onChange={(e) =>
                    void act({ action: 'team', userId: m.userId, team: Number(e.target.value) })
                  }
                  className="h-8 rounded-md border border-border bg-surface px-2 text-meta"
                  aria-label="Team"
                >
                  {room.teamNames.map((t, i) => (
                    <option key={t} value={i}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : null}
              {host && m.userId !== me && m.status !== 'declined' ? (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Remove"
                  disabled={busy}
                  onClick={() => void act({ action: 'remove', userId: m.userId })}
                >
                  <UserMinus />
                </Button>
              ) : null}
            </div>
          ))}
        {Array.from({ length: Math.max(0, Math.min(open, 4)) }).map((_, i) => (
          <div
            key={`open-${i}`}
            className="flex items-center gap-3 rounded-xl border border-dashed border-border px-3 py-2 text-meta text-text-subtle"
          >
            <div className="size-8 rounded-full border border-dashed border-border" /> Open seat
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {mine?.status === 'invited' ? (
          <>
            <Button disabled={busy} onClick={() => void act({ action: 'join' })}>
              <Play /> Accept and join
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void act({ action: 'decline' })}
            >
              Decline
            </Button>
          </>
        ) : !mine || mine.status === 'left' ? (
          room.visibility === 'public' ? (
            <Button disabled={busy || open <= 0} onClick={() => void act({ action: 'join' })}>
              Join this game
            </Button>
          ) : null
        ) : null}
        {strangers && room.mode === 'two' ? (
          <div className="self-center text-body text-text-muted">
            The game starts by itself as soon as somebody joins. Keep this page open.
          </div>
        ) : host ? (
          <>
            <Button
              disabled={busy || joined.length < room.min}
              onClick={() => void act({ action: 'start' })}
              data-testid="start-game"
            >
              <Trophy /> Start {game.title}
            </Button>
            {strangers ? null : (
              <Button variant="secondary" disabled={busy || open <= 0} onClick={onInvite}>
                <UserPlus /> Invite more
              </Button>
            )}
            {roomComputersOk(game) && room.mode !== 'teams' && !room.competition ? (
              <Button
                variant="secondary"
                disabled={busy || open <= 0}
                onClick={() => void act({ action: 'computer' })}
                data-testid="add-computer"
              >
                <Bot /> Add a computer
              </Button>
            ) : null}
          </>
        ) : mine?.status === 'joined' ? (
          <div className="self-center text-body text-text-muted">
            You’re in. The host starts the game when everyone’s here.
          </div>
        ) : null}
      </div>
      {host && !strangers && guestGameOk(game) && !room.competition ? (
        <GuestLinkPanel room={room} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Sketch and guess canvas

const PEN_COLORS = ['#0F172A', '#EF4444', '#3B82F6', '#22C55E', '#F59E0B', '#A855F7'];

/** Drawing board: strokes go through the server to the room (kept briefly in Redis). */
function SketchCanvas({
  room,
  canDraw,
  round,
}: {
  room: RoomView;
  canDraw: boolean;
  round: number;
}) {
  const api = useGamesApi();
  const ref = React.useRef<HTMLCanvasElement>(null);
  const strokes = React.useRef<Stroke[]>([]);
  const pending = React.useRef<Stroke[]>([]);
  const cur = React.useRef<Stroke | null>(null);
  const [color, setColor] = React.useState(PEN_COLORS[0]!);

  const paint = React.useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const k = c.width / 1000;
    for (const s of [...strokes.current, ...(cur.current ? [cur.current] : [])]) {
      ctx.strokeStyle = s.c;
      ctx.lineWidth = s.w * k;
      ctx.beginPath();
      for (let i = 0; i + 1 < s.p.length; i += 2) {
        const x = s.p[i]! * k;
        const y = s.p[i + 1]! * k;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, []);

  React.useEffect(() => {
    strokes.current = [];
    paint();
    void api.strokes(room.roomId, round).then((r) => {
      strokes.current = r.strokes;
      paint();
    });
  }, [api, room.roomId, round, paint]);

  useEngineChange(['gameDraw'], (e) => {
    if (e.type !== 'gameDraw' || e.roomId !== room.roomId || e.round !== round) return;
    if (e.clear) strokes.current = [];
    if (!canDraw) strokes.current.push(...e.strokes);
    paint();
  });

  // Send finished strokes in small batches.
  React.useEffect(() => {
    if (!canDraw) return;
    const id = setInterval(() => {
      if (!pending.current.length) return;
      const batch = pending.current.splice(0, 20);
      void api.draw(room.roomId, { round, strokes: batch }).catch(() => undefined);
    }, 300);
    return () => clearInterval(id);
  }, [api, canDraw, room.roomId, round]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1000, Math.round(((e.clientX - r.left) / r.width) * 1000))),
      Math.max(0, Math.min(1000, Math.round(((e.clientY - r.top) / r.height) * 1000))),
    ];
  };
  const end = () => {
    const s = cur.current;
    cur.current = null;
    if (!s) return;
    if (s.p.length < 4) s.p.push(s.p[0]! + 1, s.p[1]!);
    strokes.current.push(s);
    pending.current.push(s);
    paint();
  };

  return (
    <div className="flex w-full flex-col items-center gap-2">
      <canvas
        ref={ref}
        width={1000}
        height={1000}
        className={cn(
          'aspect-square w-full max-w-md touch-none rounded-2xl border border-border shadow-inner',
          canDraw && 'cursor-crosshair',
        )}
        data-testid="sketch-canvas"
        onPointerDown={(e) => {
          if (!canDraw) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          cur.current = { c: color, w: 8, p: point(e) };
        }}
        onPointerMove={(e) => {
          if (!cur.current) return;
          if (cur.current.p.length >= 398) {
            end();
            cur.current = { c: color, w: 8, p: point(e) };
            return;
          }
          cur.current.p.push(...point(e));
          paint();
        }}
        onPointerUp={end}
        onPointerCancel={end}
      />
      {canDraw ? (
        <div className="flex items-center gap-2">
          {PEN_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Pen colour ${c}`}
              onClick={() => setColor(c)}
              className={cn(
                'size-7 rounded-full border-2',
                color === c ? 'border-accent' : 'border-transparent',
              )}
              style={{ background: c }}
            />
          ))}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              strokes.current = [];
              pending.current = [];
              paint();
              void api.draw(room.roomId, { round, strokes: [], clear: true });
            }}
          >
            Clear
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- device copy of a game

type Backup = { log: unknown[]; elapsedMs: number; at: number };
const backupKey = (id: string) => `sc.game.${id}`;
/** The latest moves on this device, so a crash or lost connection loses nothing. */
function writeBackup(id: string, log: unknown[], elapsedMs: number) {
  try {
    localStorage.setItem(backupKey(id), JSON.stringify({ log, elapsedMs, at: Date.now() }));
  } catch {
    // Storage full or blocked: the server copy still holds the last save.
  }
}
function readBackup(id: string): Backup | null {
  try {
    const raw = localStorage.getItem(backupKey(id));
    const b = raw ? (JSON.parse(raw) as Backup) : null;
    return b && Array.isArray(b.log) ? b : null;
  } catch {
    return null;
  }
}
function clearBackup(id: string) {
  try {
    localStorage.removeItem(backupKey(id));
  } catch {
    // ignore
  }
}
