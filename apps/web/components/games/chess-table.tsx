'use client';
/**
 * The chess board on the web (docs/games-hub.md → Chess): @sampledge/game-boards' board, the same
 * one the phone shows, against the computer, in rooms, on a guest's page and in chats.
 */
import * as React from 'react';
import type { ChessState } from '@sampledge/contracts';
import { mountChess, type BoardView, type ChessBoardState } from '@sampledge/game-boards';
import { useGameMuted } from '@/lib/shortcuts';
import { useBoardKeys } from './canvas-board';

export interface ChessTableProps {
  view: ChessState & { canUndo?: boolean; canRedo?: boolean };
  names: string[];
  seat: number | null;
  myTurn: boolean;
  over: boolean;
  onMove: (m: unknown) => void;
  both?: boolean;
  /** The clock the game's times are in (server time in a room, play time alone). */
  now?: () => number;
  running?: boolean;
  thinking?: boolean;
  hint?: ChessBoardState['hint'];
  tools?: ChessBoardState['tools'];
  /** In a chat: flat, without the move list and buttons. */
  small?: boolean;
}

export default function ChessTable(p: ChessTableProps) {
  const host = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<BoardView<ChessBoardState> | null>(null);
  const [muted] = useGameMuted();
  const live = React.useRef({ onMove: p.onMove, muted });
  live.current = { onMove: p.onMove, muted };
  const { small } = p;
  const state: ChessBoardState = {
    view: p.view,
    names: [p.names[0] ?? 'White', p.names[1] ?? 'Black'],
    seat: p.seat,
    both: p.both,
    myTurn: p.myTurn,
    over: p.over,
    now: p.now?.() ?? 0,
    running: !!p.running,
    thinking: p.thinking,
    hint: p.hint,
    tools: p.tools,
    bare: small,
  };
  const latest = React.useRef(state);
  latest.current = state;
  React.useEffect(() => {
    const v = mountChess({
      host: host.current!,
      act: (m) => live.current.onMove(m),
      muted: () => live.current.muted,
      flat: small,
      load3d: () => import('@sampledge/game-boards/three'),
    });
    v.set(latest.current);
    view.current = v;
    return () => {
      view.current = null;
      v.dispose();
    };
  }, [small]);
  // Sent only when something on the board changed, not on every tick of the page's clock.
  const key = JSON.stringify([p.view, state.names, p.seat, p.both, p.myTurn, p.over, p.running, p.thinking, p.hint, p.tools]); // prettier-ignore
  React.useEffect(() => view.current?.set(latest.current), [key]);
  useBoardKeys(view as React.RefObject<BoardView<never> | null>);
  return <div ref={host} className="w-full" data-testid="chess-table" />;
}
