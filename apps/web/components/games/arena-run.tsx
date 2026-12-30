'use client';
/**
 * Your run in an Arena match (3D games, docs/games-3d.md, and the animated games,
 * docs/games-adventure.md): everyone plays the same course or
 * puzzle set; this device plays it with the shared rules and sends the move log once at the
 * end. The server replays it and records the checked score. A live score goes out every few
 * seconds so the others can see the race (it's never what gets recorded).
 */
import * as React from 'react';
import { Flag, Play } from 'lucide-react';
import {
  GameMoveError,
  soloRules,
  HUB_GAME_BY_ID,
  type ArenaRun,
  type JigdiState,
  type RoomView,
  type WebglGameId,
} from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { Countdown } from './celebrate';
import { JigdiBoard } from './jigdi-board';
import { SceneView } from './scene-view';
import type { RoomActionRequest } from '@sampledge/contracts';

const WebglBoard = React.lazy(() => import('./webgl/webgl-board'));
const CanvasBoard = React.lazy(() => import('./canvas-board'));

export interface ArenaView {
  /** The rules everyone plays by (soloRules). */
  game: string;
  /** In a race `game` is the game itself and these are its rules (docs/multiplayer.md). */
  rules?: string;
  seed: number;
  difficulty: Parameters<NonNullable<ReturnType<typeof soloRules>>['create']>[1];
  ends: number;
  runs: (ArenaRun | null)[];
  live: number[];
  began: (number | null)[];
  over: boolean;
}

function readRun(key: string): { at: number; log: unknown[] } | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as { at: number; log: unknown[] };
  } catch {
    return null;
  }
}

export function ArenaRunPanel({
  room,
  act,
  accent,
  auto,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  accent: string;
  /** A match: the run begins by itself when this turns true (after its 3-2-1). */
  auto?: boolean;
}) {
  const v = room.board as ArenaView;
  const seat = room.mySeat;
  const { toast } = useToast();
  const rulesId = v.rules ?? v.game;
  const rules = React.useMemo(() => soloRules(rulesId)!, [rulesId]);
  const inMatch = auto !== undefined;
  const store = `sc.run.${room.roomId}`;
  const [phase, setPhase] = React.useState<'ready' | 'counting' | 'playing' | 'sending'>('ready');
  const [state, setState] = React.useState<unknown>(null);
  const stateRef = React.useRef<unknown>(null);
  const log = React.useRef<unknown[]>([]);
  const clock = React.useRef(0);
  const elapsed = React.useCallback(() => (clock.current ? Date.now() - clock.current : 0), []);

  /** A match goes on after a reload: the run so far and its clock are kept on this device. */
  const keep = React.useCallback(() => {
    try {
      sessionStorage.setItem(store, JSON.stringify({ at: clock.current, log: log.current }));
    } catch {
      // not kept
    }
  }, [store]);
  React.useEffect(() => {
    if (!inMatch || seat === null || v.runs[seat] || v.over) return;
    const saved = readRun(store);
    // The board stands ready under the countdown.
    let st = rules.create(v.seed, v.difficulty);
    if (saved?.at) {
      for (const a of saved.log) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    if (!auto || phase !== 'ready' || seat === null || stateRef.current === null) return;
    clock.current = Date.now();
    keep();
    setPhase('playing');
    void act({ action: 'move', move: { begin: true }, version: undefined }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, phase, seat, state]);

  const begin = async () => {
    const st = rules.create(v.seed, v.difficulty);
    stateRef.current = st;
    setState(st);
    log.current = [];
    setPhase('counting');
    // The server notes when your run started (the clock check for your score).
    await act({ action: 'move', move: { begin: true }, version: undefined }, true);
  };

  const apply = React.useCallback(
    (action: unknown) => {
      if (phase !== 'playing') return;
      const cur = stateRef.current;
      if (cur === null || rules.status(cur).done) return;
      const a = { ...(action as Record<string, unknown>), t: Math.round(elapsed()) };
      let next: unknown;
      try {
        next = rules.apply(cur, a);
      } catch (e) {
        if (e instanceof GameMoveError) toast({ title: e.message, tone: 'danger' });
        return;
      }
      log.current.push(a);
      stateRef.current = next;
      setState(next);
      if (inMatch) keep();
    },
    [phase, rules, elapsed, toast, inMatch, keep],
  );

  const status = state !== null ? rules.status(state) : null;
  // Send the run once it's over.
  React.useEffect(() => {
    if (phase !== 'playing' || !status?.done) return;
    setPhase('sending');
    void act({ action: 'move', move: { log: log.current }, version: undefined }).then((r) => {
      if (!r) setPhase('playing');
    });
  }, [phase, status?.done, act]);
  // A live score every 5 s while playing (quietly; a missed one doesn't matter).
  React.useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      const st = stateRef.current;
      if (st === null) return;
      const sc = rules.status(st).score;
      void act({ action: 'move', move: { live: sc }, version: undefined }, true);
    }, 5000);
    return () => clearInterval(id);
  }, [phase, rules, act]);

  const board3d = HUB_GAME_BY_ID[room.game]?.board;
  const drawn = board3d === 'webgl' || board3d === 'canvas';
  const [beat, redraw] = React.useReducer((x: number) => x + 1, 0);
  const scene = React.useMemo(
    () => (state !== null && !drawn ? rules.scene(state, elapsed()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, drawn, rules, elapsed, beat],
  );
  // Timers inside the game and running clocks (the 3D and animated boards keep their own).
  const over = !!status?.done;
  React.useEffect(() => {
    if (!scene || phase !== 'playing' || over) return;
    if (scene.tickMs !== undefined && scene.tickAction !== undefined) {
      const id = setTimeout(() => apply(scene.tickAction), Math.max(16, scene.tickMs));
      return () => clearTimeout(id);
    }
    if (scene.clock) {
      const id = setTimeout(redraw, 250);
      return () => clearTimeout(id);
    }
  }, [scene, phase, over, apply]);

  if (seat === null || v.runs[seat] || v.over) return null;
  if (phase === 'ready' && !inMatch)
    return (
      <div
        className="flex w-full flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-6 text-center"
        data-testid="arena-ready"
      >
        <div className="text-title font-semibold">Your run</div>
        <p className="max-w-md text-body text-text-muted">
          Everyone plays the same{' '}
          {!drawn
            ? 'puzzle'
            : ['colorclash', 'mindmatrix'].includes(v.game)
              ? 'challenges'
              : 'course'}
          . You get one go: the server checks your run and the best score wins.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => void begin()} data-testid="arena-start">
            <Play /> Start my run
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              void act({ action: 'move', move: { forfeit: true }, version: undefined })
            }
          >
            <Flag /> Give up
          </Button>
        </div>
      </div>
    );
  const board = {
    state,
    elapsed,
    onAction: apply,
    locked: phase !== 'playing' || !!status?.done,
    footer:
      phase === 'sending' ? (
        <div className="text-center text-meta text-text-muted">Checking your run…</div>
      ) : null,
  };
  if (state === null) return null;
  return (
    <div className="relative w-full" data-testid="arena-run">
      <React.Suspense
        fallback={
          <div className="grid h-72 place-items-center text-text-muted">Loading the game…</div>
        }
      >
        {scene && rulesId.startsWith('jigdi') ? (
          <JigdiBoard
            state={state as JigdiState}
            onAction={apply}
            disabled={board.locked}
            photo={null}
            stats={scene.stats}
          />
        ) : scene ? (
          <div className="flex flex-col items-center gap-3">
            <SceneView game={room.game} scene={scene} onAction={apply} disabled={board.locked} />
            {board.footer}
          </div>
        ) : board3d === 'webgl' ? (
          <WebglBoard game={rulesId as WebglGameId} {...board} />
        ) : (
          <CanvasBoard rules={rulesId} {...board} />
        )}
      </React.Suspense>
      {inMatch && phase === 'playing' && !status?.done ? (
        <div className="mt-3 flex justify-center">
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void act({ action: 'move', move: { forfeit: true }, version: undefined })
            }
          >
            <Flag /> Give up
          </Button>
        </div>
      ) : null}
      {phase === 'counting' ? (
        <Countdown
          accent={accent}
          onDone={() => {
            clock.current = Date.now();
            setPhase('playing');
          }}
        />
      ) : null}
    </div>
  );
}
