'use client';
import * as React from 'react';
import {
  ArrowLeft,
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
  GAME_KINDS,
  GameMoveError,
  HUB_GAME_BY_ID,
  ROOM_RULES,
  botMove,
  roomScene,
  seededRandom,
  soloRules,
  type Difficulty,
  type GameKind,
  type GameView,
  type HubGame,
  type RoomView,
  type Scene,
  type SoloSession,
  type Stroke,
  type VersusState,
} from '@sampledge/contracts';
import { Avatar, Button, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useGamesApi, useRoom, useServerNow } from '@/lib/games-hub';
import { GameBoard } from '../workspace/games';
import { avatarOf, nameOf } from '../workspace/helpers';
import { SceneView } from './scene-view';

type Dir = Map<string, DirectoryEntry>;
const COMPUTER = 'computer';
const isClassic = (kind: string): kind is GameKind =>
  (GAME_KINDS as readonly string[]).includes(kind);

/** A GameView for the classic boards from in-chat games (docs/games.md). */
function classicView(
  kind: GameKind,
  board: unknown,
  players: string[],
  toMove: string[],
  done: boolean,
  version: number,
): GameView {
  return {
    kind,
    status: done ? 'finished' : 'active',
    hostId: players[0]!,
    players,
    invited: [],
    declined: [],
    minPlayers: 2,
    maxPlayers: players.length,
    toMove,
    board,
    version,
    moves: version,
    lastMove: null,
    result: null,
    rematchOf: null,
    rematchId: null,
    createdAt: '',
    startedAt: null,
    endedAt: null,
  };
}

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
      className="flex items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-md"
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
      <div className="text-3xl">{game.emoji}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-title font-bold">{game.title}</div>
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
}: {
  game: HubGame;
  mode: 'solo' | 'computer';
  difficulty: Difficulty;
  daily?: boolean;
  resumeId?: string;
  onExit: () => void;
}) {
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

  const rules = sess ? soloRules(sess.rules) : null;

  // Start (or resume) a session.
  React.useEffect(() => {
    let stale = false;
    setSess(null);
    setResult(null);
    setError(null);
    void (async () => {
      try {
        const s =
          resumeId && round === 0
            ? await api.solo(resumeId)
            : await api.startSolo({
                game: game.id,
                mode,
                difficulty,
                daily: !!daily,
                day: daily ? undefined : undefined,
              });
        if (stale) return;
        const r = soloRules(s.rules);
        if (!r) throw new Error('This game isn’t available on this version of the app');
        if (s.status !== 'playing') {
          setSess(s);
          setResult(s);
          return;
        }
        let st = r.create(s.seed, s.difficulty);
        for (const a of s.log) st = r.apply(st, a);
        logRef.current = [...s.log];
        clock.current = { base: s.elapsedMs, since: Date.now() };
        setState(st);
        setSess(s);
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
      if (!rules || paused || result) return;
      const t = Math.round(elapsed());
      const a = { ...(action as Record<string, unknown>), t };
      setState((cur: unknown) => {
        if (cur === null || rules.status(cur).done) return cur;
        try {
          const next = rules.apply(cur, a);
          logRef.current.push(a);
          return next;
        } catch (e) {
          if (e instanceof GameMoveError) toast({ title: e.message, tone: 'danger' });
          else throw e;
          return cur;
        }
      });
    },
    [rules, paused, result, elapsed, toast],
  );

  // The computer's moves (on this device; logged so the server can check them).
  React.useEffect(() => {
    if (!sess || mode !== 'computer' || paused || done || state === null) return;
    const vs = state as VersusState;
    const rand = seededRandom((sess.seed ^ (vs.moves * 2654435761)) >>> 0);
    const m = botMove(vs, rand);
    if (!m) return;
    const id = setTimeout(
      () => apply({ seat: m.seat, move: m.move }),
      450 + Math.floor(rand() * 400),
    );
    return () => clearTimeout(id);
  }, [state, sess, mode, paused, done, apply]);

  const scene: Scene | null = React.useMemo(() => {
    if (!rules || state === null) return null;
    if (mode === 'computer') return null;
    return rules.scene(state, elapsed());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, state, mode, elapsed, paused]);

  // Timers inside the game (falling blocks, rounds) and running clocks.
  React.useEffect(() => {
    if (!scene || paused || done) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setInterval(redraw, 250);
      return () => clearInterval(id);
    }
  }, [scene, paused, done, apply]);

  // Finish: the server replays the log and records the score.
  React.useEffect(() => {
    if (!sess || !done || result || finishing) return;
    setFinishing(true);
    clock.current = { base: elapsed(), since: 0 };
    void api
      .finishSolo(sess.sessionId, logRef.current, Math.round(clock.current.base))
      .then((r) => setResult(r))
      .catch((e) => setError((e as Error).message))
      .finally(() => setFinishing(false));
  }, [sess, done, result, finishing, api, elapsed]);

  // Save puzzles now and then so they carry on on any device.
  const save = React.useCallback(async () => {
    if (!sess || !game.resumable || done || result || !logRef.current.length) return;
    await api
      .saveSolo(sess.sessionId, logRef.current, Math.round(elapsed()))
      .catch(() => undefined);
  }, [sess, game.resumable, done, result, api, elapsed]);
  React.useEffect(() => {
    if (!game.resumable) return;
    const id = setInterval(() => void save(), 20_000);
    return () => clearInterval(id);
  }, [game.resumable, save]);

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
  const quit = async () => {
    if (sess && !done && !result) {
      if (game.resumable && !daily) await save();
      else
        await api
          .finishSolo(sess.sessionId, logRef.current, Math.round(elapsed()), true)
          .catch(() => undefined);
    }
    onExit();
  };
  const restart = async () => {
    if (sess && !done && !result)
      await api
        .finishSolo(sess.sessionId, logRef.current, Math.round(elapsed()), true)
        .catch(() => undefined);
    setState(null);
    setPaused(false);
    setRound((r) => r + 1);
  };

  const sub = [
    mode === 'computer' ? 'Vs computer' : daily ? 'Daily challenge' : 'Solo',
    game.difficulty && !daily ? difficulty[0]!.toUpperCase() + difficulty.slice(1) : null,
    !result && sess ? fmtTime(elapsed()) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Versus: the board from in-chat games, or the room scene for party games.
  let board: React.ReactNode = null;
  if (mode === 'computer' && state !== null && sess) {
    const vs = state as VersusState;
    const r = ROOM_RULES[vs.kind]!;
    const view = r.view(vs.g as never, 0);
    const toMove = r.toMove(vs.g as never);
    const players = [me, COMPUTER];
    const myTurn = !done && toMove.includes(0);
    if (isClassic(vs.kind)) {
      const dir = new Map(directory);
      dir.set(COMPUTER, {
        userId: COMPUTER,
        displayName: 'Computer',
        email: '',
        role: 'member',
        title: null,
        status: 'active',
      } as DirectoryEntry);
      board = (
        <GameBoard
          g={classicView(
            vs.kind,
            view,
            players,
            toMove.map((s) => players[s]!),
            done,
            vs.moves,
          )}
          me={me}
          seat={0}
          canPlay={myTurn && !paused}
          onMove={(m) => apply({ seat: 0, move: m })}
          directory={dir}
        />
      );
    } else if (r.scene) {
      const sc = r.scene(view, 0, {
        now: Date.now(),
        names: ['You', 'Computer'],
        local: {},
        myTurn,
      });
      board = (
        <SceneView
          scene={sc}
          onAction={(m) => apply({ seat: 0, move: m })}
          disabled={!myTurn || paused}
        />
      );
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4" data-testid="solo-runner">
      <GameHeader
        game={game}
        sub={sub}
        onBack={() => void quit()}
        right={
          !result ? (
            <div className="flex gap-1">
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
                  onClick={() => void restart()}
                  disabled={!sess}
                >
                  <RotateCcw />
                </Button>
              ) : null}
              <Button
                size="icon-sm"
                variant="ghost"
                className="text-white hover:bg-white/20 hover:text-white"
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
          game={game}
          won={result.result.won}
          title={
            result.status === 'abandoned'
              ? 'Game ended'
              : result.result.won
                ? 'You did it!'
                : mode === 'computer' && result.result.score > 0
                  ? 'A draw'
                  : 'Good try'
          }
          summary={result.result.summary}
          score={result.result.score}
          points={result.result.points}
          rank={result.result.rank}
          onAgain={daily ? undefined : () => void restart()}
          onExit={onExit}
        />
      ) : paused ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-10">
          <Pause className="size-10 text-accent" />
          <div className="text-title font-semibold">Paused</div>
          <div className="text-body text-text-muted">
            {game.resumable ? 'Your progress is saved.' : 'The clock is stopped.'}
          </div>
          <Button onClick={togglePause}>
            <Play /> Resume
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-4">
          {scene ? <SceneView scene={scene} onAction={apply} disabled={done} /> : board}
          {finishing ? <div className="text-meta text-text-muted">Checking your score…</div> : null}
        </div>
      )}
      {!result && sess ? <HowTo game={game} /> : null}
    </div>
  );
}

function HowTo({ game }: { game: HubGame }) {
  return (
    <details className="rounded-xl border border-border bg-surface-raised/50 p-3 text-body">
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
        {game.howTo.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
    </details>
  );
}

function ResultCard({
  game,
  won,
  title,
  summary,
  score,
  points,
  rank,
  onAgain,
  onExit,
  extra,
}: {
  game: HubGame;
  won: boolean;
  title: string;
  summary: string;
  score?: number;
  points?: number;
  rank?: number | null;
  onAgain?: () => void;
  onExit: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      className="sc-pop-in flex flex-col items-center gap-4 rounded-3xl border border-border bg-surface-raised p-8 text-center shadow-lg"
      data-testid="game-result"
    >
      <div className="text-6xl">{won ? '🏆' : game.emoji}</div>
      <div className="text-heading font-bold">{title}</div>
      <div className="text-body text-text-muted">{summary}</div>
      <div className="flex flex-wrap justify-center gap-3">
        {score !== undefined ? <Stat label="Score" value={String(score)} /> : null}
        {points !== undefined ? <Stat label="Points" value={`+${points}`} /> : null}
        {rank ? <Stat label="Today’s rank" value={`#${rank}`} /> : null}
      </div>
      {extra}
      <div className="flex gap-2">
        {onAgain ? (
          <Button onClick={onAgain}>
            <RotateCcw /> Play again
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onExit}>
          Back to games
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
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
  const api = useGamesApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const { directory } = useEngine();
  const me = session!.user.userId;
  const { room, setRoom, error } = useRoom(roomId);
  const now = useServerNow(room?.serverNow);
  const [busy, setBusy] = React.useState(false);
  const [local, setLocal] = React.useState<Record<string, unknown>>({});

  const act = React.useCallback(
    async (body: Parameters<typeof api.act>[1], quietError = false) => {
      if (!room) return null;
      setBusy(true);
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
    [api, room, setRoom, toast],
  );

  // Timers: when the room's deadline passes, ask the server to move on (it checks the time).
  React.useEffect(() => {
    if (!room || room.status !== 'active' || !room.deadlineAt) return;
    const wait = Math.max(200, room.deadlineAt - now() + 300);
    const id = setTimeout(() => void act({ action: 'tick' }, true), wait);
    return () => clearTimeout(id);
  }, [room, now, act]);
  React.useEffect(() => setLocal({}), [room?.version]);

  if (error)
    return (
      <div className="m-4 rounded-xl border border-danger/40 bg-danger/10 p-4 text-danger">
        {error}
      </div>
    );
  if (!room) return <div className="p-10 text-center text-text-muted">Opening the room…</div>;
  const game = HUB_GAME_BY_ID[room.game]!;
  const host = room.hostId === me;
  const mine = room.members.find((m) => m.userId === me);
  const names = room.seats.map((u) => (u === me ? 'You' : nameOf(u, directory).split(' ')[0]!));
  const myTurn = room.toMove.includes(me);
  const sub = `${room.mode === 'teams' ? 'Team vs team' : room.mode === 'two' ? 'Two players' : 'Group'} · ${
    room.status === 'lobby'
      ? 'Waiting room'
      : room.status === 'active'
        ? myTurn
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
  if (room.status === 'lobby') {
    body = (
      <Lobby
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
    const canPlay = live && !busy && room.mySeat !== null;
    let board: React.ReactNode = null;
    if (isClassic(room.kind)) {
      board = (
        <GameBoard
          g={classicView(room.kind, room.board, room.seats, room.toMove, !live, room.version)}
          me={me}
          seat={room.mySeat ?? 0}
          canPlay={canPlay && myTurn}
          onMove={onMove}
          directory={directory}
        />
      );
    } else {
      const sc = roomScene(room, { now: now(), names, local, me });
      if (sc)
        board = (
          <SceneView
            scene={sc}
            onAction={onMove}
            disabled={!canPlay}
            now={now}
            canvas={
              <SketchCanvas
                room={room}
                canDraw={!!sc.canvas?.canDraw && live}
                round={sc.canvas?.round ?? 0}
              />
            }
          />
        );
    }
    body = (
      <div className="flex flex-col gap-4">
        <Scoreboard room={room} me={me} dir={directory} />
        {room.status === 'finished' && room.result ? (
          <ResultCard
            game={game}
            won={room.result.winners.includes(me)}
            title={
              room.result.draw
                ? 'It’s a draw'
                : room.result.winners.includes(me)
                  ? room.mode === 'teams'
                    ? 'Your team won!'
                    : 'You won!'
                  : `${room.result.winners.map((u) => (u === me ? 'You' : nameOf(u, directory).split(' ')[0])).join(' & ') || 'Nobody'} won`
            }
            summary={room.result.reason}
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
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface p-4">
          {board}
        </div>
        {room.lastMove?.text ? (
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
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4" data-testid="game-room">
      <GameHeader
        game={game}
        sub={sub}
        onBack={onExit}
        right={
          room.status === 'active' || room.status === 'lobby' ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-white hover:bg-white/20 hover:text-white"
              onClick={() =>
                void act({ action: host && room.status === 'lobby' ? 'cancel' : 'leave' }).then(
                  (r) => r && onExit(),
                )
              }
            >
              {room.status === 'active' ? <Flag /> : <DoorOpen />}
              {host && room.status === 'lobby'
                ? 'Cancel game'
                : room.status === 'active'
                  ? 'Leave game'
                  : 'Leave'}
            </Button>
          ) : null
        }
      />
      {body}
      <HowTo game={game} />
      {room.status !== 'lobby' ? (
        <button
          type="button"
          className="self-center text-meta text-text-subtle underline-offset-2 hover:underline"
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
            <Avatar size="xs" name={nameOf(u, dir)} src={avatarOf(u, dir)} userId={u} />
            <span className="text-label font-medium">
              {u === me ? 'You' : nameOf(u, dir).split(' ')[0]}
            </span>
            {room.mode === 'teams' && m?.team !== null && m?.team !== undefined ? (
              <span className="text-meta text-text-muted">{room.teamNames[m.team]}</span>
            ) : null}
            {Array.isArray(scores) && scores[i] !== undefined ? (
              <span className="text-label font-bold tabular-nums">{scores[i]}</span>
            ) : null}
            {m?.away && room.status === 'active' ? (
              <span className="text-meta text-warning">away</span>
            ) : null}
            {room.result?.winners.includes(u) ? <Crown className="size-4 text-warning" /> : null}
          </div>
        );
      })}
    </div>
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
}: {
  room: RoomView;
  me: string;
  dir: Dir;
  busy: boolean;
  act: (b: {
    action: 'join' | 'decline' | 'start' | 'remove' | 'team';
    userId?: string;
    team?: number;
  }) => Promise<RoomView | null>;
  onInvite: () => void;
  game: HubGame;
}) {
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
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-title font-semibold">Waiting room</div>
        <span className="rounded-full bg-surface-raised px-3 py-1 text-meta text-text-muted">
          {joined.length} of {room.max} joined · needs {room.min}
        </span>
        <span className="rounded-full bg-surface-raised px-3 py-1 text-meta text-text-muted">
          {room.visibility === 'public' ? 'Open to the workspace' : 'Invite only'}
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
              <Avatar
                size="sm"
                name={nameOf(m.userId, dir)}
                src={avatarOf(m.userId, dir)}
                userId={m.userId}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-label font-medium">
                  {m.userId === me ? 'You' : nameOf(m.userId, dir)}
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
                  {label[m.status]}
                  {m.status === 'joined' && m.away ? ' · away' : ''}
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
        {host ? (
          <>
            <Button
              disabled={busy || joined.length < room.min}
              onClick={() => void act({ action: 'start' })}
              data-testid="start-game"
            >
              <Trophy /> Start {game.title}
            </Button>
            <Button variant="secondary" disabled={busy || open <= 0} onClick={onInvite}>
              <UserPlus /> Invite more
            </Button>
          </>
        ) : mine?.status === 'joined' ? (
          <div className="self-center text-body text-text-muted">
            You’re in. The host starts the game when everyone’s here.
          </div>
        ) : null}
      </div>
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
