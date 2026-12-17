import {
  uuidv7,
  type CreateRoomRequest,
  type GameKind,
  type GamePrefs,
  type GameView,
  type GamesHub,
  type InvitablePeople,
  type LeaderboardRow,
  type MyGames,
  type RoomActionRequest,
  type RoomView,
  type SoloSession,
  type StartSoloRequest,
  type Stroke,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Your local calendar day (daily challenges follow the phone's day). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Games hub calls on the phone (docs/games-hub.md). */
export function useGamesApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, path, body);
    return {
      hub: () => call<GamesHub>('GET', `/v1/games/hub?day=${localDay()}`),
      me: () => call<MyGames>('GET', '/v1/games/me'),
      setPrefs: (p: GamePrefs) => call<GamePrefs>('PUT', '/v1/games/me/prefs', p),
      leaderboard: (period: string, scope: 'people' | 'teams' = 'people') =>
        call<{ rows: LeaderboardRow[]; enabled: boolean }>(
          'GET',
          `/v1/games/leaderboard?period=${period}&scope=${scope}`,
        ),
      invitable: () => call<InvitablePeople>('GET', '/v1/games/invitable'),
      room: (id: string) => call<RoomView>('GET', `/v1/games/rooms/${id}`),
      createRoom: (r: Omit<CreateRoomRequest, 'clientId'>) =>
        call<RoomView>('POST', '/v1/games/rooms', { clientId: uuidv7(), ...r }),
      act: (id: string, a: RoomActionRequest) =>
        call<RoomView>('POST', `/v1/games/rooms/${id}/actions`, a),
      draw: (id: string, b: { round: number; strokes: Stroke[]; clear?: boolean }) =>
        call<{ ok: true }>('POST', `/v1/games/rooms/${id}/draw`, b),
      strokes: (id: string, round: number) =>
        call<{ strokes: Stroke[] }>('GET', `/v1/games/rooms/${id}/strokes?round=${round}`),
      startSolo: (r: Omit<StartSoloRequest, 'clientId'>) =>
        call<SoloSession>('POST', '/v1/games/solo', { clientId: uuidv7(), ...r }),
      solo: (id: string) => call<SoloSession>('GET', `/v1/games/solo/${id}`),
      saveSolo: (id: string, log: unknown[], elapsedMs: number) =>
        call<{ ok: true }>('PUT', `/v1/games/solo/${id}`, { log, elapsedMs }),
      finishSolo: (id: string, log: unknown[], elapsedMs: number, abandon = false) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/finish`, { log, elapsedMs, abandon }),
    };
  }, [engine]);
}

/** The hub, re-read when your games or the rules change, or after a reconnect. */
export function useGamesHub() {
  const { engine } = useWorkspace();
  const api = useGamesApi();
  const [hub, setHub] = useState<GamesHub | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setHub(await api.hub());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    void load();
    const later = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 400);
    };
    const offs = [engine.events.on('games', later), engine.events.on('gameRoom', later)];
    return () => offs.forEach((off) => off());
  }, [engine, load]);
  return { hub, error, reload: load };
}

/** One room, live. */
export function useRoom(roomId: string) {
  const { engine } = useWorkspace();
  const api = useGamesApi();
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setRoom(await api.room(roomId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, roomId]);
  useEffect(() => {
    void load();
    const offs = [
      engine.events.on('gameRoom', (r) => {
        if (r.roomId === roomId) setRoom((cur) => (!cur || r.version >= cur.version ? r : cur));
      }),
      engine.events.on('games', (e) => e.scope === null && void load()),
    ];
    return () => offs.forEach((off) => off());
  }, [engine, roomId, load]);
  return { room, setRoom, error, reload: load };
}

/** A GameView for the classic boards shared with in-chat games (GameCard boards). */
export function classicView(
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
