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
  type RoomView,
  type WebglGameId,
} from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { Countdown } from './celebrate';
import type { RoomActionRequest } from '@sampledge/contracts';

const WebglBoard = React.lazy(() => import('./webgl/webgl-board'));
const CanvasBoard = React.lazy(() => import('./canvas-board'));

export interface ArenaView {
  /** The rules everyone plays by (soloRules). */
  game: string;
  seed: number;
  difficulty: Parameters<NonNullable<ReturnType<typeof soloRules>>['create']>[1];
  ends: number;
  runs: (ArenaRun | null)[];
  live: number[];
  began: (number | null)[];
  over: boolean;
}

export function ArenaRunPanel({
  room,
  act,
  accent,
}: {
  room: RoomView;
  act: (body: RoomActionRequest, quiet?: boolean) => Promise<RoomView | null>;
  accent: string;
}) {
  const v = room.board as ArenaView;
  const seat = room.mySeat;
  const { toast } = useToast();
  const rules = soloRules(v.game)!;
  const [phase, setPhase] = React.useState<'ready' | 'counting' | 'playing' | 'sending'>('ready');
  const [state, setState] = React.useState<unknown>(null);
  const stateRef = React.useRef<unknown>(null);
  const log = React.useRef<unknown[]>([]);
  const clock = React.useRef(0);
  const elapsed = React.useCallback(() => (clock.current ? Date.now() - clock.current : 0), []);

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
    },
    [phase, rules, elapsed, toast],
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

  if (seat === null || v.runs[seat] || v.over) return null;
  if (phase === 'ready')
    return (
      <div
        className="flex w-full flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-6 text-center"
        data-testid="arena-ready"
      >
        <div className="text-title font-semibold">Your run</div>
        <p className="max-w-md text-body text-text-muted">
          Everyone plays the same{' '}
          {['colorclash', 'mindmatrix'].includes(v.game) ? 'challenges' : 'course'}. You get one go:
          the server checks your run and the best score wins.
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
  return (
    <div className="relative w-full">
      <React.Suspense
        fallback={
          <div className="grid h-72 place-items-center text-text-muted">Loading the game…</div>
        }
      >
        {HUB_GAME_BY_ID[room.game]?.board === 'webgl' ? (
          <WebglBoard game={v.game as WebglGameId} {...board} />
        ) : (
          <CanvasBoard rules={v.game} {...board} />
        )}
      </React.Suspense>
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
