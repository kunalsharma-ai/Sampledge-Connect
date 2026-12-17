'use client';
import * as React from 'react';
import {
  uuidv7,
  type CreateRoomRequest,
  type GamePrefs,
  type GamesActivity,
  type GamesHub,
  type GamesSettings,
  type InvitablePeople,
  type LeaderboardRow,
  type MyGames,
  type RoomActionRequest,
  type RoomView,
  type SoloSession,
  type StartSoloRequest,
  type Stroke,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/** Games hub client (docs/games-hub.md). */
export function useGamesApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const call = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      hub: (day?: string) => call<GamesHub>('GET', `/v1/games/hub${day ? `?day=${day}` : ''}`),
      me: () => call<MyGames>('GET', '/v1/games/me'),
      setPrefs: (p: GamePrefs) => call<GamePrefs>('PUT', '/v1/games/me/prefs', p),
      leaderboard: (q: {
        period: string;
        game?: string;
        scope?: 'people' | 'teams';
        day?: string;
      }) =>
        call<{ rows: LeaderboardRow[]; enabled: boolean }>(
          'GET',
          `/v1/games/leaderboard?${new URLSearchParams(
            Object.entries(q)
              .filter(([, v]) => v !== undefined && v !== '')
              .map(([k, v]) => [k, String(v)]),
          )}`,
        ),
      invitable: (q = '') =>
        call<InvitablePeople>(
          'GET',
          `/v1/games/invitable${q ? `?q=${encodeURIComponent(q)}` : ''}`,
        ),
      rooms: () => call<{ rooms: RoomView[]; open: RoomView[] }>('GET', '/v1/games/rooms'),
      room: (id: string) => call<RoomView>('GET', `/v1/games/rooms/${id}`),
      createRoom: (r: Omit<CreateRoomRequest, 'clientId'>) =>
        call<RoomView>('POST', '/v1/games/rooms', { clientId: uuidv7(), ...r }),
      act: (id: string, a: RoomActionRequest) =>
        call<RoomView>('POST', `/v1/games/rooms/${id}/actions`, a),
      draw: (id: string, b: { round: number; strokes: Stroke[]; clear?: boolean }) =>
        call<{ ok: true }>('POST', `/v1/games/rooms/${id}/draw`, b),
      strokes: (id: string, round: number) =>
        call<{ strokes: Stroke[] }>('GET', `/v1/games/rooms/${id}/strokes?round=${round}`),
      report: (id: string, b: { reason: string; details?: string; userId?: string }) =>
        call<{ ok: true }>('POST', `/v1/games/rooms/${id}/report`, b),
      startSolo: (r: Omit<StartSoloRequest, 'clientId'>) =>
        call<SoloSession>('POST', '/v1/games/solo', { clientId: uuidv7(), ...r }),
      solo: (id: string) => call<SoloSession>('GET', `/v1/games/solo/${id}`),
      saveSolo: (id: string, log: unknown[], elapsedMs: number) =>
        call<{ ok: true }>('PUT', `/v1/games/solo/${id}`, { log, elapsedMs }),
      finishSolo: (id: string, log: unknown[], elapsedMs: number, abandon = false) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/finish`, { log, elapsedMs, abandon }),
      adminSettings: () => call<GamesSettings>('GET', '/v1/games/admin/settings'),
      setAdminSettings: (s: Partial<GamesSettings>) =>
        call<GamesSettings>('PUT', '/v1/games/admin/settings', s),
      activity: () => call<GamesActivity>('GET', '/v1/games/admin/activity'),
      handleReport: (id: string, action: 'dismiss' | 'close-room') =>
        call<{ ok: true }>('POST', `/v1/games/admin/reports/${id}`, { action }),
    };
  }, [getAccessToken]);
}
export type GamesApi = ReturnType<typeof useGamesApi>;

/** Your local calendar day (daily challenges follow the device's day). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The hub: catalogue, daily challenges, your rooms and the week's top players, kept live. */
export function useGamesHub() {
  const api = useGamesApi();
  const [hub, setHub] = React.useState<GamesHub | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setHub(await api.hub(localDay()));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  React.useEffect(() => void load(), [load]);
  // A burst of room updates becomes one refetch.
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['games', 'gameRoom'], (e) => {
    if (e.type === 'gameRoom') {
      setHub((h) => (h ? { ...h, rooms: upsertRoom(h.rooms, e.room) } : h));
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 400);
  });
  return { hub, error, reload: load, setHub };
}

function upsertRoom(list: RoomView[], r: RoomView): RoomView[] {
  const i = list.findIndex((x) => x.roomId === r.roomId);
  const active = r.status === 'lobby' || r.status === 'active';
  if (i < 0) return active ? [r, ...list] : list;
  const next = [...list];
  if (active) next[i] = r;
  else next.splice(i, 1);
  return next;
}

/** One room, live. */
export function useRoom(roomId: string | null) {
  const api = useGamesApi();
  const [room, setRoom] = React.useState<RoomView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!roomId) return;
    try {
      setRoom(await api.room(roomId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, roomId]);
  React.useEffect(() => {
    setRoom(null);
    void load();
  }, [load]);
  useEngineChange(['gameRoom'], (e) => {
    if (e.type === 'reconnected') return void load();
    if (e.type === 'gameRoom' && e.room.roomId === roomId)
      setRoom((cur) => (!cur || e.room.version >= cur.version ? e.room : cur));
  });
  return { room, setRoom, error, reload: load };
}

/** Server clock offset (ms) from the latest room view, so countdowns agree across devices. */
export function useServerNow(serverNow: number | undefined): () => number {
  const offset = React.useRef(0);
  React.useEffect(() => {
    if (serverNow) offset.current = serverNow - Date.now();
  }, [serverNow]);
  return React.useCallback(() => Date.now() + offset.current, []);
}
