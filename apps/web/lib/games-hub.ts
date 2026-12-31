'use client';
import * as React from 'react';
import {
  type CreateGameShareRequest,
  type GameShare,
  type GuestLinkInfo,
  uuidv7,
  type CreateRoomRequest,
  type GameChatInfo,
  type RoomChatInfo,
  type GamePlayerProfile,
  type GamePrefs,
  type GamerNames,
  type GameRewardTable,
  type RankBoard,
  type RankQuery,
  type GamesActivity,
  type GamesHub,
  type GamesSettings,
  type InvitablePeople,
  type LeaderboardRow,
  type MyGames,
  type RoomActionRequest,
  type RoomReward,
  type RoomView,
  type ArenaTopRow,
  type FindOpponentRequest,
  type GamingArena,
  type JoinRoomRequest,
  type ChallengeRequest,
  type MatchFinder,
  type MyChallenges,
  type GamingNameCheck,
  type MatchLog,
  type MyGamingProfile,
  type PlayerBoard,
  type PlayerBoardId,
  type BoardScope,
  type GamingProgress,
  type PlayerCardPrefs,
  type ProfileSection,
  type MyParty,
  type GamingProfile,
  type PartyInviteRequest,
  type PartyPlayRequest,
  type WatchCheer,
  type WatchRow,
  type WatchView,
  type OnlinePlayers,
  type MyMatches,
  type OpenRoomRequest,
  type QuickBattleRequest,
  type PlayFriend,
  type SoloProgress,
  type SoloSession,
  type StartSoloRequest,
  type UnfinishedGame,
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
      setFavourite: (game: string, on: boolean) =>
        call<{ favourites: string[] }>('PUT', '/v1/games/me/favourites', { game, on }),
      /** Gaming names (docs/games-hub.md → Player names). */
      names: () => call<GamerNames>('GET', '/v1/games/names'),
      setGamerName: (name: string | null) => call<GamerNames>('PUT', '/v1/games/me/name', { name }),
      clearGamerName: (userId: string) =>
        call<GamerNames>('DELETE', `/v1/games/admin/names/${encodeURIComponent(userId)}`),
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
      roomReward: (id: string) =>
        call<{ reward: RoomReward | null }>('GET', `/v1/games/rooms/${id}/reward`),
      room: (id: string) => call<RoomView>('GET', `/v1/games/rooms/${id}`),
      /** Join someone waiting for this two-player game, or open one and wait. */
      quickMatch: (game: string) =>
        call<RoomView & { matched: boolean }>('POST', '/v1/games/quick', {
          clientId: uuidv7(),
          game,
        }),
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
      /** Your scores and achievements as public links (docs/game-sharing.md). */
      shares: () => call<GameShare[]>('GET', '/v1/games/shares'),
      share: (r: CreateGameShareRequest) => call<GameShare>('POST', '/v1/games/shares', r),
      unshare: (code: string) => call<unknown>('DELETE', `/v1/games/shares/${code}`),
      /** Guests by link (docs/game-guests.md): the room's link, and the chat they can see. */
      guestLink: (id: string, b: { hours?: number; renew?: boolean }) =>
        call<GuestLinkInfo>('POST', `/v1/games/rooms/${id}/guest-link`, b),
      revokeGuestLink: (id: string) => call<unknown>('DELETE', `/v1/games/rooms/${id}/guest-link`),
      guestChat: (id: string, text: string) =>
        call<RoomView>('POST', `/v1/games/rooms/${id}/guest-chat`, { text }),
      startSolo: (r: Omit<StartSoloRequest, 'clientId'>) =>
        call<SoloSession>('POST', '/v1/games/solo', { clientId: uuidv7(), ...r }),
      solo: (id: string) => call<SoloSession>('GET', `/v1/games/solo/${id}`),
      /** Save progress: with `from`, `log` is only the actions after the first `from`. */
      saveSolo: (
        id: string,
        log: unknown[],
        elapsedMs: number,
        opts: { from?: number; progress?: SoloProgress } = {},
      ) =>
        call<{ ok: true; logLength: number }>('PUT', `/v1/games/solo/${id}`, {
          log,
          elapsedMs,
          ...opts,
        }),
      unfinished: () => call<UnfinishedGame[]>('GET', '/v1/games/solo'),
      restartSolo: (id: string) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/restart`, { clientId: uuidv7() }),
      finishSolo: (id: string, log: unknown[], elapsedMs: number, abandon = false) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/finish`, { log, elapsedMs, abandon }),
      adminSettings: () => call<GamesSettings>('GET', '/v1/games/admin/settings'),
      setAdminSettings: (s: Partial<GamesSettings>) =>
        call<GamesSettings>('PUT', '/v1/games/admin/settings', s),
      activity: () => call<GamesActivity>('GET', '/v1/games/admin/activity'),
      /** Company leaderboard (docs/games-hub.md → Company leaderboard). */
      ranks: (q: RankQuery) =>
        call<RankBoard>(
          'GET',
          `/v1/games/ranks?${new URLSearchParams(
            Object.entries(q)
              .filter(([, v]) => v !== undefined && v !== '')
              .map(([k, v]) => [k, String(v)]),
          )}`,
        ),
      player: (userId: string) => call<GamePlayerProfile>('GET', `/v1/games/players/${userId}`),
      rewardTable: (gameId: string) => call<GameRewardTable>('GET', `/v1/games/rewards/${gameId}`),
      openChat: (gameId: string) => call<GameChatInfo>('POST', `/v1/games/chat/${gameId}`),
      muteInChat: (gameId: string, userId: string, muted: boolean) =>
        call<GameChatInfo>('PUT', `/v1/games/chat/${gameId}/mute`, { userId, muted }),
      reportChat: (
        gameId: string,
        b: { messageId: string; reason: 'spam' | 'abuse' | 'cheating' | 'other'; note?: string },
      ) => call<{ ok: true }>('POST', `/v1/games/chat/${gameId}/report`, b),
      /** The chat inside a room (and your team's chat): docs/games-hub.md → Chat inside a game. */
      openRoomChat: (roomId: string) =>
        call<RoomChatInfo>('POST', `/v1/games/rooms/${roomId}/chat`),
      muteInRoomChat: (roomId: string, userId: string, muted: boolean) =>
        call<RoomChatInfo>('PUT', `/v1/games/rooms/${roomId}/chat/mute`, { userId, muted }),
      reportRoomChat: (
        roomId: string,
        b: { messageId: string; reason: 'spam' | 'abuse' | 'cheating' | 'other'; note?: string },
      ) => call<{ ok: true }>('POST', `/v1/games/rooms/${roomId}/chat/report`, b),
      /** Find an Opponent and the Gaming Arena (docs/multiplayer.md). */
      match: {
        state: () => call<MatchFinder>('GET', '/v1/games/match'),
        find: (r: FindOpponentRequest) => call<MatchFinder>('POST', '/v1/games/match/find', r),
        beat: () => call<MatchFinder>('POST', '/v1/games/match/beat', {}),
        cancel: () => call<MatchFinder>('POST', '/v1/games/match/cancel', {}),
        answer: (offerId: string, accept: boolean, game?: string, swap?: boolean) =>
          call<MatchFinder>('POST', '/v1/games/match/offer', {
            offerId,
            accept,
            ...(game ? { game } : {}),
            ...(swap ? { swap } : {}),
          }),
        players: (section: 'games' | 'brain' | null, q = '', friends = false) =>
          call<OnlinePlayers>(
            'GET',
            `/v1/games/match/players?${new URLSearchParams({
              ...(section ? { section } : {}),
              ...(q ? { q } : {}),
              ...(friends ? { friends: '1' } : {}),
            })}`,
          ),
        /** The room straight to a player of the list. */
        sendRoom: (roomId: string, key: string) =>
          call<MyChallenges>('POST', `/v1/games/match/rooms/${roomId}/invite`, { key }),
        challenges: () => call<MyChallenges>('GET', '/v1/games/match/challenges'),
        challenge: (r: ChallengeRequest) =>
          call<MyChallenges>('POST', '/v1/games/match/challenges', r),
        answerChallenge: (id: string, action: 'accept' | 'decline' | 'cancel' | 'block') =>
          call<MyChallenges>('POST', '/v1/games/match/challenges/answer', { id, action }),
        /** My Gaming Profile (docs/gaming-profile.md). */
        me: () => call<MyGamingProfile>('GET', '/v1/games/match/me'),
        checkName: (name: string) =>
          call<GamingNameCheck>('GET', `/v1/games/match/me/name?${new URLSearchParams({ name })}`),
        saveCard: (p: PlayerCardPrefs) =>
          call<PlayerCardPrefs>('POST', '/v1/games/match/me/card', p),
        log: (section: ProfileSection, before?: string | null) =>
          call<MatchLog>(
            'GET',
            `/v1/games/match/me/log?${new URLSearchParams({ section, ...(before ? { before } : {}) })}`,
          ),
        progress: (section: 'games' | 'brain') =>
          call<GamingProgress>('GET', `/v1/games/match/me/progress?section=${section}`),
        board: (board: PlayerBoardId, game?: string, scope: BoardScope = 'all') =>
          call<PlayerBoard>(
            'GET',
            `/v1/games/match/boards?${new URLSearchParams({ board, scope, ...(game ? { game } : {}) })}`,
          ),
        party: () => call<MyParty>('GET', '/v1/games/match/party'),
        partyCreate: () => call<MyParty>('POST', '/v1/games/match/party', {}),
        partyInvite: (r: PartyInviteRequest) =>
          call<MyParty>('POST', '/v1/games/match/party/invite', r),
        partyAnswer: (id: string, action: 'accept' | 'decline' | 'block') =>
          call<MyParty>('POST', '/v1/games/match/party/answer', { id, action }),
        partyJoin: (code: string) => call<MyParty>('POST', '/v1/games/match/party/join', { code }),
        partyLeave: () => call<MyParty>('POST', '/v1/games/match/party/leave', {}),
        partyMember: (key: string, action: 'remove' | 'lead') =>
          call<MyParty>('POST', '/v1/games/match/party/member', { key, action }),
        partyPlay: (r: Omit<PartyPlayRequest, 'clientId'>) =>
          call<RoomView>('POST', '/v1/games/match/party/play', { clientId: uuidv7(), ...r }),
        partyEnter: () => call<RoomView>('POST', '/v1/games/match/party/enter', {}),
        /** null: your own. */
        profile: (key: string | null) =>
          call<GamingProfile>('GET', `/v1/games/match/profile${key ? `/${key}` : ''}`),
        watchList: (section: 'games' | 'brain') =>
          call<{ matches: WatchRow[] }>('GET', `/v1/games/match/watch?section=${section}`),
        watch: (id: string) => call<WatchView>('GET', `/v1/games/match/watch/${id}`),
        cheer: (id: string, emoji: WatchCheer) =>
          call<WatchView>('POST', `/v1/games/match/watch/${id}/cheer`, { emoji }),
        fill: (id: string) => call<RoomView>('POST', `/v1/games/match/rooms/${id}/fill`, {}),
        ping: (game: string | null) =>
          call<{ ok: true }>('POST', '/v1/games/match/ping', game ? { game } : {}),
        arena: (section: 'games' | 'brain') =>
          call<GamingArena>('GET', `/v1/games/match/arena?section=${section}`),
        friends: () =>
          call<{ people: PlayFriend[]; notTakingInvites: number }>(
            'GET',
            '/v1/games/match/friends',
          ),
        history: () => call<MyMatches>('GET', '/v1/games/match/history'),
        top: (game: string) =>
          call<{ rows: ArenaTopRow[] }>('GET', `/v1/games/match/top/${encodeURIComponent(game)}`),
        open: (r: Omit<OpenRoomRequest, 'clientId'>) =>
          call<RoomView>('POST', '/v1/games/match/rooms', { clientId: uuidv7(), ...r }),
        battle: (r: Omit<QuickBattleRequest, 'clientId'>) =>
          call<RoomView>('POST', '/v1/games/match/battle', { clientId: uuidv7(), ...r }),
        join: (r: JoinRoomRequest) => call<RoomView>('POST', '/v1/games/match/join', r),
        here: (id: string) => call<RoomView>('POST', `/v1/games/match/rooms/${id}/here`, {}),
        chat: (id: string, text: string) =>
          call<RoomView>('POST', `/v1/games/match/rooms/${id}/chat`, { text }),
        vote: (id: string, what: 'again' | 'connect') =>
          call<RoomView>('POST', `/v1/games/match/rooms/${id}/vote`, { what }),
        block: (id: string, userId: string) =>
          call<{ ok: true }>('POST', `/v1/games/match/rooms/${id}/block`, { userId }),
        report: (id: string, b: { reason: string; details?: string; userId?: string }) =>
          call<{ ok: true }>('POST', `/v1/games/match/rooms/${id}/report`, b),
      },
      handleReport: (id: string, action: 'dismiss' | 'close-room' | 'remove-message') =>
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
      const r = await api.room(roomId);
      // An answer that was long on its way never puts back an older state.
      setRoom((cur) => (!cur || cur.roomId !== r.roomId || r.version >= cur.version ? r : cur));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, roomId]);
  React.useEffect(() => {
    setRoom(null);
    setError(null);
    void load();
  }, [load]);
  // A weak connection at the start: the room still opens by itself.
  const missing = !!error && !room;
  React.useEffect(() => {
    if (!missing) return;
    let n = 0;
    const id = setInterval(() => (++n > 10 ? clearInterval(id) : void load()), 2_000);
    return () => clearInterval(id);
  }, [missing, load]);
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

/** Your unfinished games (the Resume list), kept live across devices (`games:changed`). */
export function useUnfinishedGames() {
  const api = useGamesApi();
  const [list, setList] = React.useState<UnfinishedGame[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setList(await api.unfinished());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['games'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 400);
  });
  return { list, error, reload: load, setList };
}

/** "5 min ago", "Yesterday 18:20", "12 Dec, 09:05". */
export function lastPlayed(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  const mins = Math.round((now - t) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(t);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (localDay(d) === localDay(new Date(now))) return `Today ${time}`;
  if (localDay(d) === localDay(new Date(now - 86_400_000))) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

// ---------------------------------------------------------------- player names

/** One copy of everyone's gaming names for the whole page, re-read when a name changes. */
let namesCache: GamerNames | null = null;
let namesLoading: Promise<void> | null = null;
const namesSubs = new Set<(n: GamerNames) => void>();
function publishNames(n: GamerNames) {
  namesCache = n;
  for (const f of namesSubs) f(n);
}

/** Everyone's gaming names here and yours (falls back to profile names where none is set). */
export function useGamerNames() {
  const api = useGamesApi();
  const [names, setNames] = React.useState<GamerNames>(namesCache ?? { names: {}, mine: null });
  const load = React.useCallback(
    (force = false) => {
      if (namesLoading && !force) return namesLoading;
      namesLoading = api
        .names()
        .then(publishNames)
        .catch(() => {})
        .finally(() => (namesLoading = null));
      return namesLoading;
    },
    [api],
  );
  React.useEffect(() => {
    namesSubs.add(setNames);
    if (!namesCache) void load();
    return () => void namesSubs.delete(setNames);
  }, [load]);
  useEngineChange(['games'], (e) => {
    if (e.type === 'games' && e.scope === 'names') void load(true);
  });
  return { ...names, reload: () => load(true), publish: publishNames };
}

/** `(userId, profileName) => name to show in games`: the gaming name when they set one. */
export function usePlayerName() {
  const { names } = useGamerNames();
  return React.useCallback(
    (userId: string | null | undefined, fallback: string) => (userId && names[userId]) || fallback,
    [names],
  );
}

/**
 * What this match gave, asked for once it is over. The server counts the result a moment after it
 * shows it, so a few tries are normal; without an answer the card simply says nothing about it.
 */
export function useRoomReward(roomId: string, over: boolean): RoomReward | null {
  const api = useGamesApi();
  const [reward, setReward] = React.useState<RoomReward | null>(null);
  React.useEffect(() => {
    setReward(null);
    if (!over) return;
    let live = true;
    void (async () => {
      for (let i = 0; live && i < 6; i++) {
        if (i) await new Promise((done) => setTimeout(done, 500 * i));
        const r = await api.roomReward(roomId).catch(() => null);
        if (r?.reward) {
          if (live) setReward(r.reward);
          return;
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [api, roomId, over]);
  return reward;
}
