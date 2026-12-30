import {
  HUB_GAMES,
  BRAIN_GAMES,
  SEEK_BEAT_MS,
  anyGameById,
  matchableGame,
  sectionOfGame,
  type FindOpponentRequest,
  type GameChallenge,
  type GamingArena,
  type HubGame,
  type MatchFinder,
  type MyChallenges,
  type MyParty,
  type PartyPlayRequest,
  type JoinRoomRequest,
  type OnlinePlayer,
  type QuickBattleRequest,
  type RoomView,
} from '@sampledge/contracts';
import { router, usePathname } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState } from 'react-native';
import { useWorkspace } from '../state/AppProvider';
import { useGamesApi } from './gamesHub';

export type MatchSection = 'games' | 'brain';
/** How often a screen of Games or Brain Arena says somebody is here. */
const PING_MS = 30_000;
const lastKey = (s: MatchSection) => `sc.match.game.${s}`;

export interface MatchFinderValue {
  state: MatchFinder | null;
  /** This phone is looking. */
  looking: boolean;
  /** The search is in the corner. */
  small: boolean;
  setSmall: (on: boolean) => void;
  find: (r: FindOpponentRequest) => Promise<void>;
  cancel: () => Promise<void>;
  answer: (accept: boolean, swap?: boolean) => Promise<void>;
  /** Your last choice in this section: a game, null for any game, undefined for none yet. */
  lastGame: (s: MatchSection) => string | null | undefined;
  picking: MatchSection | null;
  choose: (s: MatchSection | null) => void;
  /** The game being played alone now, so somebody waiting for it can be offered. */
  solo: string | null;
  setSolo: (game: string | null) => void;
  /** Somebody waits for an opponent, and you are free. */
  waitingFor: { game: string | null; name?: string; key?: string; roomId?: string } | null;
  /** Challenges that wait for an answer, yours and to you. */
  duels: { open: GameChallenge[]; serverNow: number } | null;
  /** The key of the player you asked last, while they haven't answered. */
  asked: string | null;
  /** Challenging this player: the game is being picked. */
  asking: { player: OnlinePlayer; section: MatchSection } | null;
  setAsking: (a: { player: OnlinePlayer; section: MatchSection } | null) => void;
  ask: (p: OnlinePlayer, game: string) => Promise<void>;
  answerChallenge: (
    c: GameChallenge,
    action: 'accept' | 'decline' | 'cancel' | 'block',
  ) => Promise<void>;
  dismissWaiting: () => void;
  /** Into a Battle Room others are waiting in, or a new one. True when you are in it. */
  battle: (r: Omit<QuickBattleRequest, 'clientId'>) => Promise<boolean>;
  join: (r: JoinRoomRequest) => Promise<boolean>;
  /** Asks the server again where you are: a game you are still in. */
  reload: () => Promise<void>;
  /** Your Gaming Party and invitations; null: not known yet, or not open for you. */
  party: MyParty | null;
  setParty: (p: MyParty) => void;
  /** Opens a room for the party, and the way into the one it plays in. */
  partyPlay: (r: Omit<PartyPlayRequest, 'clientId'>) => Promise<boolean>;
  partyEnter: () => Promise<boolean>;
  /** Party cards put away: an invitation, or the call into a room. */
  later: string[];
  putAway: (id: string) => void;
  /** The gaming profile that is open: somebody from a list, or (key null) you. */
  profile: { key: string | null; section: MatchSection } | null;
  setProfile: (p: { key: string | null; section: MatchSection } | null) => void;
  /** The match being watched. */
  watching: string | null;
  setWatching: (roomId: string | null) => void;
  /** Says it once, below, for a moment. */
  say: (problem: string) => void;
  error: string | null;
}
// Kept outside React's tree: the host stands beside the screens (it needs an open account, the
// navigator does not), so signing in or out never rebuilds them.
let shared: MatchFinderValue | null = null;
const listeners = new Set<() => void>();
const publish = (v: MatchFinderValue | null) => {
  shared = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const current = () => shared;
/** null while no account is open. */
export const useMatchFinder = () => useSyncExternalStore(subscribe, current, current);

export const openMatchRoom = (roomId: string) =>
  router.push({ pathname: '/games/room/[id]', params: { id: roomId } });

/** Every game strangers can be matched in, by section. */
export const MATCH_GAMES: Record<MatchSection, HubGame[]> = {
  games: HUB_GAMES.filter((g) => matchableGame(g) && sectionOfGame(g.id) === 'games'),
  brain: BRAIN_GAMES.map((g) => anyGameById(g.id)!).filter(matchableGame),
};
export const isRaceGame = (g: HubGame) => ['race', 'arena', 'brainbattle'].includes(g.room ?? '');

/**
 * Find an Opponent on the phone (docs/multiplayer.md), the same as on the web: one search for
 * Games and Brain Arena that goes on while you look around. The server decides who plays whom.
 */
export function MatchFinderHost() {
  const { engine, selfId } = useWorkspace();
  const api = useGamesApi();
  const path = usePathname();
  const [state, setState] = useState<MatchFinder | null>(null);
  const [looking, setLookingState] = useState(false);
  const [small, setSmall] = useState(false);
  const [picking, choose] = useState<MatchSection | null>(null);
  const [solo, setSolo] = useState<string | null>(null);
  const [waitingFor, setWaitingFor] = useState<MatchFinderValue['waitingFor']>(null);
  const [challenges, setChallenges] = useState<MyChallenges | null>(null);
  const [asked, setAsked] = useState<{ key: string; id: string } | null>(null);
  const [asking, setAsking] = useState<MatchFinderValue['asking']>(null);
  const [party, setParty] = useState<MyParty | null>(null);
  const [later, setLater] = useState<string[]>([]);
  const [profile, setProfile] = useState<MatchFinderValue['profile']>(null);
  const [watching, setWatching] = useState<string | null>(null);
  /** Challenges this phone asked or accepted: their game opens here by itself. */
  const duel = useRef(new Set<string>());
  const said = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Partial<Record<MatchSection, string | null>>>({});
  const mine = useRef(false);
  const opened = useRef<string | null>(null);
  const setLooking = useCallback((on: boolean) => {
    mine.current = on;
    setLookingState(on);
  }, []);

  useEffect(() => {
    for (const s of ['games', 'brain'] as const)
      void Storage.getItem(lastKey(s))
        .then((v) => v !== null && setLast((l) => ({ ...l, [s]: v || null })))
        .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const take = useCallback(
    (s: MatchFinder) => {
      setState(s);
      if (!mine.current) return;
      if (s.status === 'matched' && s.roomId) {
        if (opened.current === s.roomId) return;
        opened.current = s.roomId;
        setLooking(false);
        openMatchRoom(s.roomId);
      } else if (s.status === 'offered') setSmall(false);
      else if (s.status === 'idle') setLooking(false);
    },
    [setLooking],
  );
  const takeDuels = useCallback(
    (m: MyChallenges) => {
      setChallenges(m);
      for (const c of m.challenges) {
        if (c.status === 'open' || said.current.has(c.id) || !duel.current.has(c.id)) continue;
        said.current.add(c.id);
        setAsked((a) => (a?.id === c.id ? null : a));
        if (c.status === 'accepted' && c.roomId) {
          setLooking(false);
          openMatchRoom(c.roomId);
        } else if (c.mine && c.status === 'declined')
          setError(`${c.them.name} can’t play now. Ask somebody else`);
        else if (c.mine && c.status === 'expired') setError(`${c.them.name} didn’t answer in time`);
      }
    },
    [setLooking],
  );
  const loadDuels = useCallback(
    () =>
      void api.match
        .challenges()
        .then((m) => {
          // The app was closed while you waited: your own question still belongs here.
          for (const c of m.challenges) if (c.mine && c.status === 'open') duel.current.add(c.id);
          takeDuels(m);
        })
        .catch(() => undefined),
    [api, takeDuels],
  );
  useEffect(() => {
    setChallenges(null);
    setAsked(null);
    loadDuels();
    // A challenge can have come while the app was in the background.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') loadDuels();
    });
    return () => sub.remove();
  }, [selfId, loadDuels]);
  useEffect(() => {
    setParty(null);
    setProfile(null);
    setWatching(null);
    const load = () =>
      void api.match
        .party()
        .then(setParty)
        .catch(() => undefined);
    load();
    // An invitation can have come while the app was in the background.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') load();
    });
    return () => sub.remove();
  }, [selfId, api]);
  const openDuels = useMemo(
    () => (challenges?.challenges ?? []).filter((c) => c.status === 'open'),
    [challenges],
  );
  const waitingForAnswer = openDuels.some((c) => c.mine);
  // The news normally comes by itself; this is for a connection that was away for a moment.
  useEffect(() => {
    if (!waitingForAnswer) return;
    const id = setInterval(loadDuels, 5_000);
    return () => clearInterval(id);
  }, [waitingForAnswer, loadDuels]);
  const ask = useCallback(
    async (p: OnlinePlayer, game: string) => {
      setAsking(null);
      try {
        const m = await api.match.challenge({ key: p.key, game });
        const c = m.challenges.find((x) => x.game === game && (x.mine || x.status === 'accepted'));
        if (c) {
          duel.current.add(c.id);
          if (c.status === 'open') setAsked({ key: p.key, id: c.id });
        }
        takeDuels(m);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [api, takeDuels],
  );
  const answerChallenge = useCallback<MatchFinderValue['answerChallenge']>(
    async (c, action) => {
      if (action === 'accept') duel.current.add(c.id);
      if (c.mine) setAsked(null);
      try {
        takeDuels(await api.match.answerChallenge(c.id, action));
      } catch (e) {
        setError((e as Error).message);
        loadDuels();
      }
    },
    [api, takeDuels, loadDuels],
  );
  // Another account on this phone starts without a search.
  useEffect(() => {
    setLooking(false);
    setState(null);
  }, [selfId, setLooking]);
  useEffect(() => {
    const offs = [
      engine.events.on('gameMatch', (e) => take(e)),
      engine.events.on('gameWaiting', (e) => {
        if (!mine.current)
          setWaitingFor({ game: e.game, name: e.name, key: e.key, roomId: e.roomId });
      }),
      engine.events.on('gameChallenges', (e) => takeDuels(e)),
      engine.events.on('gameParty', (e) => setParty(e)),
    ];
    return () => offs.forEach((off) => off());
  }, [engine, take, takeDuels]);
  // "Still looking": the server takes us off the list when this stops.
  useEffect(() => {
    if (!looking) return;
    let failed = 0;
    const id = setInterval(() => {
      api.match
        .beat()
        .then((s) => {
          failed = 0;
          take(s);
        })
        .catch(() => {
          if (++failed < 6) return;
          setLooking(false);
          setError('The search stopped: you are offline');
        });
    }, SEEK_BEAT_MS);
    // The phone stops timers in the background: ask at once when the app is back.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active')
        void api.match
          .state()
          .then(take)
          .catch(() => undefined);
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [looking, api, take, setLooking]);
  // The app was closed during a match and opened again: back into it, while it still goes on.
  const start = useRef(path);
  start.current = path;
  useEffect(() => {
    let gone = false;
    void (async () => {
      const s = await api.match.state();
      if (s.status !== 'matched' || !s.roomId) return;
      const room = await api.room(s.roomId);
      const free = ['/', '/games', '/brain'].includes(start.current);
      if (gone || mine.current || !free || room.status !== 'active' || room.mySeat === null) return;
      opened.current = room.roomId;
      openMatchRoom(room.roomId);
    })().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [api, selfId]);
  // On a games screen: counted as online, and asked when somebody waits for this game.
  const here = path.startsWith('/games') || path.startsWith('/brain');
  useEffect(() => {
    if (!here) return;
    const ping = () => {
      if (AppState.currentState === 'active') void api.match.ping(solo).catch(() => undefined);
    };
    ping();
    const id = setInterval(ping, PING_MS);
    return () => clearInterval(id);
  }, [here, solo, api]);

  const find = useCallback(
    async (r: FindOpponentRequest) => {
      const s: MatchSection = r.game ? sectionOfGame(r.game) : (r.section ?? 'games');
      setLast((l) => ({ ...l, [s]: r.game ?? null }));
      void Storage.setItem(lastKey(s), r.game ?? '').catch(() => undefined);
      opened.current = null;
      setSmall(false);
      setWaitingFor(null);
      setLooking(true);
      try {
        take(await api.match.find(r));
      } catch (e) {
        setLooking(false);
        setError((e as Error).message);
      }
    },
    [api, take, setLooking],
  );
  const cancel = useCallback(async () => {
    setLooking(false);
    try {
      setState(await api.match.cancel());
    } catch {
      // the server drops the search by itself when the beats stop
    }
  }, [api, setLooking]);
  const into = useCallback(
    async (get: () => Promise<RoomView>) => {
      try {
        const r = await get();
        setLooking(false);
        setWaitingFor(null);
        openMatchRoom(r.roomId);
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    },
    [setLooking],
  );
  const battle = useCallback<MatchFinderValue['battle']>(
    (r) => into(() => api.match.battle(r)),
    [api, into],
  );
  const join = useCallback<MatchFinderValue['join']>(
    (r) => into(() => api.match.join(r)),
    [api, into],
  );
  const partyPlay = useCallback<MatchFinderValue['partyPlay']>(
    (r) => into(() => api.match.partyPlay(r)),
    [api, into],
  );
  const partyEnter = useCallback(() => into(() => api.match.partyEnter()), [api, into]);
  const putAway = useCallback((id: string) => setLater((x) => [...x.slice(-30), id]), []);
  const reload = useCallback(
    () =>
      api.match
        .state()
        .then(take)
        .catch(() => undefined),
    [api, take],
  );
  const offerId = state?.offer?.offerId;
  const offerGame = state?.offer?.game;
  const answer = useCallback(
    async (accept: boolean, swap = false) => {
      if (!offerId) return;
      try {
        take(await api.match.answer(offerId, accept, offerGame, swap));
      } catch (e) {
        setError((e as Error).message);
        void api.match
          .state()
          .then(take)
          .catch(() => undefined);
      }
    },
    [api, take, offerId, offerGame],
  );
  const value = useMemo<MatchFinderValue>(
    () => ({
      state,
      looking,
      small,
      setSmall,
      find,
      cancel,
      answer,
      lastGame: (s) => last[s],
      picking,
      choose,
      solo,
      setSolo,
      waitingFor,
      dismissWaiting: () => setWaitingFor(null),
      battle,
      join,
      reload,
      party,
      setParty,
      partyPlay,
      partyEnter,
      later,
      putAway,
      profile,
      setProfile,
      watching,
      setWatching,
      say: setError,
      duels: challenges ? { open: openDuels, serverNow: challenges.serverNow } : null,
      asked: asked?.key ?? null,
      asking,
      setAsking,
      ask,
      answerChallenge,
      error,
    }),
    [
      state,
      looking,
      small,
      find,
      cancel,
      answer,
      last,
      picking,
      solo,
      waitingFor,
      error,
      challenges,
      openDuels,
      asked,
      asking,
      ask,
      answerChallenge,
      battle,
      join,
      reload,
      party,
      partyPlay,
      partyEnter,
      later,
      putAway,
      profile,
      watching,
    ],
  );
  useEffect(() => publish(value), [value]);
  useEffect(() => () => publish(null), []);
  return null;
}

/** Tells the finder which game you play alone here, while the screen is open. */
export function useSoloPresence(game: string | null) {
  const setSolo = useMatchFinder()?.setSolo;
  useEffect(() => {
    if (!setSolo || !game) return;
    setSolo(game);
    return () => setSolo(null);
  }, [setSolo, game]);
}

/** The arena's numbers, fresh while the screen is open. `refused`: not open for this account. */
export function useGamingArena(section: MatchSection) {
  const api = useGamesApi();
  const { engine } = useWorkspace();
  const [arena, setArena] = useState<GamingArena | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setArena(await api.match.arena(section));
      setRefused(null);
      setFailed(false);
    } catch (e) {
      const message = (e as Error).message;
      if ((e as { code?: string }).code === 'NOT_FOUND' || /permission/i.test(message))
        setRefused(message);
      else setFailed(true);
    }
  }, [api, section]);
  useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 10_000);
    // Rooms and waiting players changed (docs/multiplayer.md → Live lobby).
    const off = engine.events.on('gameLobby', () => {
      if (AppState.currentState === 'active') void load();
    });
    return () => {
      clearInterval(id);
      off();
    };
  }, [load, engine]);
  return { arena, refused, failed, reload: load };
}

/** The server's clock, counted on by this phone. */
export function useServerClock(serverNow: number, every = 250) {
  const off = useMemo(() => serverNow - Date.now(), [serverNow]);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(tick, every);
    return () => clearInterval(id);
  }, [every]);
  return Date.now() + off;
}
export const clockText = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
