'use client';
/**
 * Ludo on the web: Ludo Royal in 3D (docs/games-3d.md), or the flat animated board (the phone's)
 * when the device has no WebGL or you prefer it. Both only show the position and send moves.
 */
import * as React from 'react';
import { Box, Camera, Dices, Square } from 'lucide-react';
import { LUDO_GOAL } from '@sampledge/contracts';
import { ludoBoard, type BoardView, type LudoBoardState } from '@sampledge/game-boards';
import { Button, cn } from '@sampledge/ui';
import { useGameMuted } from '@/lib/shortcuts';
import { useBoardKeys } from './canvas-board';
import type { LudoCamera, LudoRoyalView } from './webgl/ludo-royal';
import { hasWebgl } from './webgl/webgl-board';

const FLAT_KEY = 'sampconnect.games.ludoFlat';
const HUES = ['#C6362F', '#238252', '#D49A1A', '#2261A8'];
const CAMERAS: LudoCamera[] = ['tilted', 'top', 'low'];

export default function LudoBoard({
  onMove,
  ...state
}: LudoBoardState & { onMove: (move: unknown) => void }) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<BoardView<LudoBoardState> | null>(null);
  const royal = React.useRef<LudoRoyalView | null>(null);
  const [muted] = useGameMuted();
  const live = React.useRef({ onMove, muted, state });
  live.current = { onMove, muted, state };
  const [can3d] = React.useState(hasWebgl);
  const [flat, setFlat] = React.useState(() => {
    try {
      return !can3d || localStorage.getItem(FLAT_KEY) === '1';
    } catch {
      return !can3d;
    }
  });
  const [cam, setCam] = React.useState(0);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let gone = false;
    const o = {
      host: host.current!,
      act: (m: object) => live.current.onMove(m),
      muted: () => live.current.muted,
    };
    const show = (v: BoardView<LudoBoardState>) => {
      view.current = v;
      v.set(live.current.state);
      setReady(true);
    };
    setReady(false);
    if (flat) show(ludoBoard(o));
    else
      void import('./webgl/ludo-royal')
        .then(({ mountLudoRoyal }) => {
          if (gone) return;
          royal.current = mountLudoRoyal({ ...o, onLost: () => setFlat(true) });
          show(royal.current);
        })
        .catch(() => !gone && setFlat(true));
    return () => {
      gone = true;
      royal.current = null;
      view.current?.dispose();
      view.current = null;
    };
  }, [flat]);
  const key = JSON.stringify(state);
  React.useEffect(() => view.current?.set(JSON.parse(key) as LudoBoardState), [key]);
  useBoardKeys(view as React.RefObject<BoardView<never> | null>);

  const { view: v, names, myTurn } = state;
  if (!can3d || flat)
    return (
      <div className="flex w-full flex-col gap-2" data-testid="ludo-flat">
        <div key="flat" ref={host} className="w-full" />
        {can3d ? (
          <Button
            size="sm"
            variant="ghost"
            className="self-end"
            onClick={() => {
              localStorage.setItem(FLAT_KEY, '0');
              setFlat(false);
            }}
          >
            <Box /> 3D board
          </Button>
        ) : null}
      </div>
    );
  return (
    <div className="flex w-full flex-col gap-3" data-testid="ludo-royal">
      <div
        className="relative w-full overflow-hidden rounded-2xl border border-white/10 bg-[#1c262c] shadow-2xl"
        style={{ aspectRatio: '16 / 11', minHeight: 340, maxHeight: '74vh' }}
      >
        <div key="royal" ref={host} className="absolute inset-0" />
        {!ready ? (
          <div className="absolute inset-0 grid place-items-center text-white/80">
            <div className="flex flex-col items-center gap-2">
              <div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-amber-300" />
              <span className="text-meta">Setting the board…</span>
            </div>
          </div>
        ) : null}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap gap-2 p-3">
          {names.map((n, k) => (
            <div
              key={k}
              className={cn(
                'flex items-center gap-2 rounded-xl px-3 py-1.5 text-label font-semibold text-white ring-1 backdrop-blur-md transition',
                v.turn === k ? 'scale-105 bg-black/70 ring-amber-300' : 'bg-black/40 ring-white/10',
              )}
            >
              <span className="size-3 rounded-full" style={{ background: HUES[v.quads[k]!] }} />
              {n}
              <span className="tabular-nums text-white/70">
                {v.tokens[k]!.filter((p) => p === LUDO_GOAL).length}/4
              </span>
            </div>
          ))}
        </div>
        {v.last ? (
          <div
            className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-label text-white"
            aria-live="polite"
          >
            {names[v.last.seat]} {v.last.text}
          </div>
        ) : null}
        <div className="absolute bottom-3 right-3 flex gap-2">
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label="Change the view"
            onClick={() => {
              royal.current?.camera(CAMERAS[(cam + 1) % 3]!);
              setCam((cam + 1) % 3);
            }}
          >
            <Camera />
          </Button>
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label="Flat board"
            onClick={() => {
              localStorage.setItem(FLAT_KEY, '1');
              setFlat(true);
            }}
          >
            <Square />
          </Button>
        </div>
      </div>
      <div className="flex min-h-11 items-center justify-center gap-2">
        {myTurn && v.dice === null ? (
          <Button size="lg" onClick={() => onMove({ roll: true })} data-testid="ludo-roll">
            <Dices /> Roll the die
          </Button>
        ) : (
          <span className="font-semibold text-text-muted">
            {myTurn
              ? `You rolled ${v.dice}. Tap a raised token to move it.`
              : `${names[v.turn]}’s turn`}
          </span>
        )}
      </div>
    </div>
  );
}
