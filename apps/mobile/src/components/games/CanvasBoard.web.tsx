import { chessThink, seededRandom } from '@sampledge/contracts';
import {
  ludoBoard,
  mountBoard,
  mountChess,
  type BoardView,
  type ChessBoardState,
  type LudoBoardState,
} from '@sampledge/game-boards';
import { useEffect, useRef } from 'react';
import type { CanvasBoardProps, ChessTableProps, LudoBoardProps } from './canvasBoardTypes';

/** Boards take the page's font, and the phone app sets none on it. */
const BOX = { width: '100%', fontFamily: 'system-ui, -apple-system, Roboto, sans-serif' };

/** The phone app in a browser: the boards draw straight into the page. */
export function CanvasBoard({ rules, state, elapsed, onAction, locked }: CanvasBoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView | null>(null);
  const live = useRef({ elapsed, onAction, locked, state });
  live.current = { elapsed, onAction, locked, state };
  useEffect(() => {
    const act = (a: object) =>
      live.current.onAction({ ...a, t: Math.round(live.current.elapsed()) });
    const v = mountBoard(rules, {
      host: host.current!,
      now: () => live.current.elapsed(),
      act,
      ended: () => act({ tick: true }),
      locked: () => live.current.locked,
      load3d: () => import('@sampledge/game-boards/three'),
    });
    v.set(live.current.state);
    view.current = v;
    const off = keys(v);
    return () => {
      off();
      view.current = null;
      v.dispose();
    };
  }, [rules]);
  useEffect(() => view.current?.set(state), [state]);
  return <div ref={host} style={BOX} data-testid="canvas-board" />;
}
export function LudoBoard({ onMove, ...state }: LudoBoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView<LudoBoardState> | null>(null);
  const move = useRef(onMove);
  move.current = onMove;
  const key = JSON.stringify(state);
  useEffect(() => {
    const v = ludoBoard({ host: host.current!, act: (m) => move.current(m) });
    view.current = v;
    const off = keys(v);
    return () => {
      off();
      v.dispose();
    };
  }, []);
  useEffect(() => view.current?.set(JSON.parse(key) as LudoBoardState), [key]);
  return <div ref={host} style={BOX} data-testid="canvas-board" />;
}
export function ChessTable({ state, now, onMove, think, onThought }: ChessTableProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView<ChessBoardState> | null>(null);
  const live = useRef({ onMove, onThought });
  live.current = { onMove, onThought };
  const key = JSON.stringify(state);
  useEffect(() => {
    const v = mountChess({
      host: host.current!,
      act: (m) => live.current.onMove(m),
      load3d: () => import('@sampledge/game-boards/three'),
    });
    view.current = v;
    const off = keys(v);
    return () => {
      off();
      v.dispose();
    };
  }, []);
  useEffect(() => {
    view.current?.set({ ...(JSON.parse(key) as Omit<ChessBoardState, 'now'>), now: now() });
  }, [key, now]);
  const wanted = think?.key;
  useEffect(() => {
    if (!think) return;
    const id = setTimeout(() => {
      const move = chessThink(think.g, think.level, seededRandom(think.seed), think.ms);
      live.current.onThought?.(think.key, move);
    }, 420);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  return <div ref={host} style={BOX} data-testid="chess-table" />;
}
function keys(v: { key(key: string, down: boolean): boolean }) {
  const on = (e: KeyboardEvent) => {
    if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      return;
    if (v.key(e.key, e.type === 'keydown')) e.preventDefault();
  };
  window.addEventListener('keydown', on);
  window.addEventListener('keyup', on);
  return () => {
    window.removeEventListener('keydown', on);
    window.removeEventListener('keyup', on);
  };
}
