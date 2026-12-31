import {
  uuidv7,
  type ArenaTopRow,
  type FindOpponentRequest,
  type GamingArena,
  type JoinRoomRequest,
  type ChallengeRequest,
  type MatchFinder,
  type MyChallenges,
  type OnlinePlayers,
  type GamingProfile,
  type MyMatches,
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
  type PartyInviteRequest,
  type PartyPlayRequest,
  type WatchCheer,
  type WatchRow,
  type WatchView,
  type OpenRoomRequest,
  type QuickBattleRequest,
  type PlayFriend,
  type CreateRoomRequest,
  type GameChatInfo,
  type CreateGameShareRequest,
  type GameShare,
  type GuestLinkInfo,
  type RoomChatInfo,
  type GameKind,
  type GamePlayerProfile,
  type GameRewardTable,
  type RankBoard,
  type RankQuery,
  type GamePrefs,
  type GameView,
  type GamerNames,
  type GamesHub,
  type InvitablePeople,
  type LeaderboardRow,
  type MyGames,
  type RoomActionRequest,
  type RoomReward,
  type RoomView,
  type SoloProgress,
  type SoloSession,
  type StartSoloRequest,
  type Stroke,
  type UnfinishedGame,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../state/AppProvider';
import { usePeople } from '../state/hooks';

/** Your local calendar day (daily challenges follow the phone's day). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Games hub calls on the phone (docs/games-hub.md). */
export function useGamesApi() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const call = <T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) =>
      engine.gamesHub<T>(method, path, body);
    return {
      hub: () => call<GamesHub>('GET', `/v1/games/hub?day=${localDay()}`),
      me: () => call<MyGames>('GET', '/v1/games/me'),
      /** Add or remove a favourite game (Your favourites row). */
      setFavourite: (game: string, on: boolean) =>
        call<{ favourites: string[] }>('PUT', '/v1/games/me/favourites', { game, on }),
      /** Company leaderboard (docs/games-hub.md → Company leaderboard). */
      ranks: (q: RankQuery) =>
        call<RankBoard>(
          'GET',
          `/v1/games/ranks?${Object.entries(q)
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
            .join('&')}`,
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
      /** Player names (docs/games-hub.md → Player names). */
      names: () => call<GamerNames>('GET', '/v1/games/names'),
      setGamerName: (name: string | null) => call<GamerNames>('PUT', '/v1/games/me/name', { name }),
      /** The chat inside a room (docs/games-hub.md → Chat inside a game). */
      openRoomChat: (roomId: string) =>
        call<RoomChatInfo>('POST', `/v1/games/rooms/${roomId}/chat`),
      muteInRoomChat: (roomId: string, userId: string, muted: boolean) =>
        call<RoomChatInfo>('PUT', `/v1/games/rooms/${roomId}/chat/mute`, { userId, muted }),
      reportRoomChat: (
        roomId: string,
        b: { messageId: string; reason: 'spam' | 'abuse' | 'cheating' | 'other'; note?: string },
      ) => call<{ ok: true }>('POST', `/v1/games/rooms/${roomId}/chat/report`, b),
      setPrefs: (p: GamePrefs) => call<GamePrefs>('PUT', '/v1/games/me/prefs', p),
      leaderboard: (period: string, scope: 'people' | 'teams' = 'people') =>
        call<{ rows: LeaderboardRow[]; enabled: boolean }>(
          'GET',
          `/v1/games/leaderboard?period=${period}&scope=${scope}`,
        ),
      invitable: () => call<InvitablePeople>('GET', '/v1/games/invitable'),
      roomReward: (id: string) =>
        call<{ reward: RoomReward | null }>('GET', `/v1/games/rooms/${id}/reward`),
      rooms: () => call<{ rooms: RoomView[]; open: RoomView[] }>('GET', '/v1/games/rooms'),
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
      /** Saves progress: `from` = moves already saved (append only), else the whole log. */
      saveSolo: (
        id: string,
        log: unknown[],
        elapsedMs: number,
        o: { from?: number; progress?: SoloProgress } = {},
      ) =>
        call<{ ok: true; logLength: number }>('PUT', `/v1/games/solo/${id}`, {
          log,
          elapsedMs,
          ...o,
        }),
      unfinished: () => call<UnfinishedGame[]>('GET', '/v1/games/solo'),
      restartSolo: (id: string) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/restart`, { clientId: uuidv7() }),
      finishSolo: (id: string, log: unknown[], elapsedMs: number, abandon = false) =>
        call<SoloSession>('POST', `/v1/games/solo/${id}/finish`, { log, elapsedMs, abandon }),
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
        players: (section: 'games' | 'brain', q = '', friends = false) =>
          call<OnlinePlayers>(
            'GET',
            `/v1/games/match/players?section=${section}${q ? `&q=${encodeURIComponent(q)}` : ''}${friends ? '&friends=1' : ''}`,
          ),
        /** The room straight to a player of the list. */
        sendRoom: (roomId: string, key: string) =>
          call<MyChallenges>('POST', `/v1/games/match/rooms/${roomId}/invite`, { key }),
        challenges: () => call<MyChallenges>('GET', '/v1/games/match/challenges'),
        challenge: (r: ChallengeRequest) =>
          call<MyChallenges>('POST', '/v1/games/match/challenges', r),
        answerChallenge: (id: string, action: 'accept' | 'decline' | 'cancel' | 'block') =>
          call<MyChallenges>('POST', '/v1/games/match/challenges/answer', { id, action }),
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
        /** Gaming Party (docs/multiplayer.md → Gaming Party). */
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
        /** Somebody from one of your lists; null: you. */
        profile: (key: string | null) =>
          call<GamingProfile>('GET', `/v1/games/match/profile${key ? `/${key}` : ''}`),
        watchList: (section: 'games' | 'brain') =>
          call<{ matches: WatchRow[] }>('GET', `/v1/games/match/watch?section=${section}`),
        watch: (id: string) => call<WatchView>('GET', `/v1/games/match/watch/${id}`),
        cheer: (id: string, emoji: WatchCheer) =>
          call<WatchView>('POST', `/v1/games/match/watch/${id}/cheer`, { emoji }),
        fill: (id: string) => call<RoomView>('POST', `/v1/games/match/rooms/${id}/fill`, {}),
      },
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
      const r = await api.room(roomId);
      // An answer that was long on its way never puts back an older state.
      setRoom((cur) => (!cur || cur.roomId !== r.roomId || r.version >= cur.version ? r : cur));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, roomId]);
  // A weak connection at the start: the room still opens by itself.
  const missing = !!error && !room;
  useEffect(() => {
    if (!missing) return;
    let n = 0;
    const id = setInterval(() => (++n > 10 ? clearInterval(id) : void load()), 2_000);
    return () => clearInterval(id);
  }, [missing, load]);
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

let namesCache: GamerNames | null = null;
let namesLoading: Promise<void> | null = null;
const namesSubs = new Set<(n: GamerNames) => void>();
function publishNames(n: GamerNames) {
  namesCache = n;
  namesSubs.forEach((f) => f(n));
}

/** Everyone's player names here and yours; re-read when someone changes theirs. */
export function useGamerNames() {
  const { engine } = useWorkspace();
  const api = useGamesApi();
  const [names, setNames] = useState<GamerNames>(namesCache ?? { names: {}, mine: null });
  const load = useCallback(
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
  useEffect(() => {
    namesSubs.add(setNames);
    if (!namesCache) void load();
    const off = engine.events.on('games', (e) => e.scope === 'names' && void load(true));
    return () => {
      namesSubs.delete(setNames);
      off();
    };
  }, [engine, load]);
  return { ...names, reload: () => load(true), publish: publishNames };
}

/** `(userId, profileName) => name to show in games`: the player name when they set one. */
export function usePlayerName() {
  const { names } = useGamerNames();
  return useCallback(
    (userId: string | null | undefined, fallback: string) => (userId && names[userId]) || fallback,
    [names],
  );
}

/** Like usePeople, but player names win: for rooms, lobbies and results. */
export function useGamePeople(): (userId: string) => string {
  const nameOf = usePeople();
  const { names } = useGamerNames();
  return useCallback((userId: string) => names[userId] || nameOf(userId), [names, nameOf]);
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

/** Your unfinished games (Continue playing), kept live across devices. */
export function useUnfinishedGames() {
  const { engine } = useWorkspace();
  const api = useGamesApi();
  const [list, setList] = useState<UnfinishedGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setList(await api.unfinished());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
    return engine.events.on('games', () => void load());
  }, [engine, load]);
  return { list, error, reload: load };
}

/** "Today 4:05 PM", "Yesterday 9:10 AM" or "12 Dec, 9:10 AM" in your own time zone. */
export function lastPlayed(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const today = localDay();
  const day = localDay(d);
  if (day === today) return `Today ${time}`;
  if (day === localDay(new Date(Date.now() - 86_400_000))) return `Yesterday ${time}`;
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * What this match gave, asked for once it is over. The server counts the result a moment after it
 * shows it, so a few tries are normal; without an answer the card simply says nothing about it.
 */
export function useRoomReward(roomId: string, over: boolean): RoomReward | null {
  const api = useGamesApi();
  const [reward, setReward] = useState<RoomReward | null>(null);
  useEffect(() => {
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
