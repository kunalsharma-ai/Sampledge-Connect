'use client';
/**
 * A game's board at a table of players: in a room, against the computer, or on a guest's page
 * (docs/games-hub.md). It only needs the position and names, never your workspace, so a guest
 * sees exactly the board everyone else does.
 */
import * as React from 'react';
import {
  GAME_KINDS,
  type ChessState,
  type GameKind,
  type GameView,
  type LudoState,
  type RoomView,
  type Scene,
} from '@sampledge/contracts';
import { useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { GameBoard } from '../workspace/games';
import type { ChessTableProps } from './chess-table';
import { ClassicTable } from './classic-table';
import { SceneView } from './scene-view';

/** Ludo Royal (docs/games-3d.md): its own chunk, downloaded when a Ludo game opens. */
const LudoBoard = React.lazy(() => import('./ludo-board'));

/** Chess: its own chunk too (docs/games-hub.md → Chess). */
const ChessTable = React.lazy(() => import('./chess-table'));

export const isClassic = (kind: string): kind is GameKind =>
  (GAME_KINDS as readonly string[]).includes(kind);

/** A directory entry for a player who isn't an account (a computer or a guest). */
export const playerEntry = (userId: string, displayName: string) =>
  ({
    userId,
    displayName,
    email: '',
    role: 'member',
    title: null,
    status: 'active',
  }) as DirectoryEntry;

/** Your directory plus this room's guests and computers. */
export function roomDirectory(
  people: Map<string, DirectoryEntry>,
  room: RoomView | null,
): Map<string, DirectoryEntry> {
  const extra = room?.members.filter((m) => m.name) ?? [];
  if (!extra.length) return people;
  const all = new Map(people);
  for (const m of extra) all.set(m.userId, playerEntry(m.userId, m.name!));
  return all;
}

export function GameTable({
  kind,
  board,
  players,
  names,
  me,
  seat,
  toMove,
  done,
  version,
  canPlay,
  onMove,
  directory,
  scene,
  now,
  canvas,
  chess,
}: {
  kind: string;
  board: unknown;
  players: string[];
  names: string[];
  me: string;
  /** Your seat (null = watching). */
  seat: number | null;
  toMove: string[];
  done: boolean;
  version: number;
  canPlay: boolean;
  onMove: (m: unknown) => void;
  directory: Map<string, DirectoryEntry>;
  /** For games drawn as scenes. */
  scene: Scene | null;
  now?: () => number;
  canvas?: React.ReactNode;
  /** What a chess table adds: the clock, undo and hints, both sides on one device. */
  chess?: Partial<Pick<ChessTableProps, 'running' | 'thinking' | 'hint' | 'tools' | 'both'>>;
}) {
  if (kind === 'chess')
    return (
      <React.Suspense
        fallback={
          <div className="grid h-72 w-full place-items-center text-text-muted">
            Setting the board…
          </div>
        }
      >
        <ChessTable
          view={board as ChessState}
          names={names}
          seat={seat}
          myTurn={canPlay && toMove.includes(me)}
          over={done}
          onMove={onMove}
          now={now}
          running={!done}
          {...chess}
        />
      </React.Suspense>
    );
  if (kind === 'ludo')
    return (
      <React.Suspense
        fallback={
          <div className="grid h-72 w-full place-items-center text-text-muted">
            Setting the board…
          </div>
        }
      >
        <LudoBoard
          view={board as LudoState}
          names={names}
          seat={seat}
          myTurn={canPlay && toMove.includes(me)}
          onMove={onMove}
        />
      </React.Suspense>
    );
  if (isClassic(kind)) {
    const g: GameView = {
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
    const flat = (
      <GameBoard
        g={g}
        me={me}
        seat={seat ?? 0}
        canPlay={canPlay}
        onMove={onMove}
        directory={directory}
      />
    );
    return (
      <ClassicTable
        kind={kind}
        board={board}
        version={version}
        context={{ seat: seat ?? -1, canPlay, names, done }}
        onMove={onMove}
        flat={flat}
      />
    );
  }
  return scene ? (
    <SceneView
      game={kind}
      scene={scene}
      onAction={onMove}
      disabled={!canPlay}
      now={now}
      canvas={canvas}
    />
  ) : null;
}

/** "Asha joined", "Ravi left", "The game has started": said once, as it happens, in the room. */
export function useRoomNews(room: RoomView | null, me: string) {
  const { toast } = useToast();
  const last = React.useRef<{ id: string; status: string; in: Set<string> } | null>(null);
  React.useEffect(() => {
    if (!room) return;
    const now = {
      id: room.roomId,
      status: room.status,
      in: new Set(room.members.filter((m) => m.status === 'joined').map((m) => m.userId)),
    };
    const was = last.current;
    last.current = now;
    if (!was || was.id !== now.id) return;
    // The lobby of a Battle Room shows who comes and goes itself.
    if (room.battle && was.status === 'lobby') return;
    const named = (u: string) => room.members.find((m) => m.userId === u)?.name;
    for (const u of now.in)
      if (!was.in.has(u) && u !== me && named(u))
        toast({ title: `👋 ${named(u)} joined the game`, tone: 'success' });
    for (const u of was.in)
      if (!now.in.has(u) && u !== me && named(u))
        toast({ title: `${named(u)} left the game`, tone: 'info' });
    if (was.status === 'lobby' && now.status === 'active')
      toast({
        title: '🎮 Everyone’s here. The game has started!',
        description: room.guestLink ? 'You can chat with the players while you play.' : undefined,
        tone: 'success',
      });
  }, [room, me, toast]);
}
