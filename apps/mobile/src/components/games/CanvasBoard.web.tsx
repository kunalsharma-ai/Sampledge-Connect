import { WEBGL_RULES, chessThink, seededRandom, type WebglGameId } from '@sampledge/contracts';
import {
  mountBoard,
  mountChess,
  mountExhibit,
  mountLive,
  mountLudo,
  mountTable,
  type BoardView,
  type ChessBoardState,
  type ExhibitView,
  type LudoBoardState,
  type TableView,
} from '@sampledge/game-boards';
import { mountRun } from '@sampledge/game-boards/runs';
import { useEffect, useRef } from 'react';
import type {
  CanvasBoardProps,
  ChessTableProps,
  ExhibitFrameProps,
  LiveBoardProps,
  LudoBoardProps,
  SceneTableProps,
} from './canvasBoardTypes';
import { ZoomKeys } from './ZoomKeys';

/** Boards take the page's font, and the phone app sets none on it. */
const BOX = { width: '100%', fontFamily: 'system-ui, -apple-system, Roboto, sans-serif' };

const load3d = () => import('@sampledge/game-boards/three');

/** The phone app in a browser: the boards draw straight into the page. */
export function CanvasBoard({ rules, state, elapsed, onAction, locked }: CanvasBoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<BoardView | null>(null);
  const live = useRef({ elapsed, onAction, locked, state });
  live.current = { elapsed, onAction, locked, state };
  useEffect(() => {
    const act = (a: object) =>
      live.current.onAction({ ...a, t: Math.round(live.current.elapsed()) });
    const options = {
      host: host.current!,
      now: () => live.current.elapsed(),
      act,
      ended: () => act({ tick: true }),
      locked: () => live.current.locked,
      load3d,
    };
    const v =
      rules in WEBGL_RULES ? mountRun(rules as WebglGameId, options) : mountBoard(rules, options);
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
    const v = mountLudo(host.current!, load3d, (m) => move.current(m));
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
      load3d,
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
export function SceneTable(p: SceneTableProps) {
  const { game, scene, disabled } = p;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<TableView | null>(null);
  const live = useRef(p);
  live.current = p;
  useEffect(() => {
    const v = mountTable({
      host: host.current!,
      game,
      load3d,
      act: (a) => live.current.onAction(a),
      shows: (x) => live.current.onShows(x),
      failed: () => live.current.onFailed(),
    });
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [game]);
  useEffect(() => view.current?.set(scene, disabled), [game, scene, disabled]);
  return <div ref={host} style={BOX} data-testid="scene-3d" />;
}
export function ExhibitFrame(p: ExhibitFrameProps) {
  const { show, ratio, maxHeight, zoom } = p;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ExhibitView | null>(null);
  const live = useRef(p);
  live.current = p;
  useEffect(() => {
    const v = mountExhibit({
      host: host.current!,
      load3d,
      ratio,
      maxHeight,
      pick: (id) => live.current.onPick?.(id),
      drop: (...a) => live.current.onDrop?.(...a),
      hold: (on) => live.current.onHold?.(on),
      failed: () => live.current.onFailed(),
    });
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [ratio, maxHeight]);
  useEffect(() => {
    if (show) view.current?.set(show);
  }, [show, ratio, maxHeight]);
  return (
    <div style={{ ...BOX, position: 'relative' }}>
      <div ref={host} data-testid="exhibit-3d" role="img" aria-label={p.label} />
      {zoom ? <ZoomKeys zoom={(k) => (k ? view.current?.zoom(k) : view.current?.home())} /> : null}
    </div>
  );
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

export function LiveBoard(p: LiveBoardProps) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef(p);
  live.current = p;
  const { game, seat, practice } = p;
  useEffect(() => {
    const { names, maxHeight, listen } = live.current;
    const v = mountLive({
      host: host.current!,
      game,
      seat,
      names,
      maxHeight,
      ...(practice
        ? { practice: { level: practice, over: () => {} } }
        : { send: (m) => live.current.onInput?.(m) }),
    });
    const off = listen?.((s) => v.snap(s));
    return () => {
      off?.();
      v.dispose();
    };
  }, [game, seat, practice]);
  return <div ref={host} style={BOX} data-testid="live-board" />;
}
