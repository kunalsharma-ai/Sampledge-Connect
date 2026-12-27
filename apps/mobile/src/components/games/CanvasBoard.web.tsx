import { ludoBoard, mountBoard, type BoardView, type LudoBoardState } from '@sampledge/game-boards';
import { useEffect, useRef } from 'react';
import type { CanvasBoardProps, LudoBoardProps } from './canvasBoardTypes';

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
  return <div ref={host} style={{ width: '100%' }} data-testid="canvas-board" />;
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
  return <div ref={host} style={{ width: '100%' }} data-testid="canvas-board" />;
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
