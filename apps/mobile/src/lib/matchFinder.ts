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
  /** Sends the room you wait in to this player. */
  sendRoom: (roomId: string, p: OnlinePlayer) => Promise<void>;
  /** Whom you sent a room to, and what they said. */
  sent: GameChallenge[];
  answerChallenge: (
    c: GameChallenge,
    action: 'accept' | 'decline' | 'cancel' | 'block',
  ) => Promise<void>;
  dismissWaiting: () => void;
  /** A friend said yes while you were doing something else: their game has begun. */
  begun: RoomView | null;
  setBegun: (r: RoomView | null) => void;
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
/** An invited friend's yes is news for this long. */
const JUST_STARTED_MS = 60_000;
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

  const [begun, setBegun] = useState<RoomView | null>(null);
  /** When the server read the newest answer we have: an older one that was slow is not taken. */
  const newest = useRef(0);
  const newestDuels = useRef(0);
  const search = useRef(0);
  /** Into a match: whatever else was asked on the way is over, and never comes back over it. */
  const enter = useCallback((roomId: string) => {
    setWaitingFor(null);
    setAsking(null);
    choose(null);
    setBegun(null);
    openMatchRoom(roomId);
  }, []);
  const take = useCallback(
    (s: MatchFinder) => {
      if (s.serverNow < newest.current) return;
      newest.current = s.serverNow;
      setState(s);
      // Someone wants another game than you: it is asked although the app was closed in between.
      if (!mine.current && s.status === 'offered' && !s.offer?.accepted) setLooking(true);
      if (!mine.current) return;
      if (s.status === 'matched' && s.roomId) {
        if (opened.current === s.roomId) return;
        opened.current = s.roomId;
        setLooking(false);
        enter(s.roomId);
      } else if (s.status === 'offered') setSmall(false);
      else if (s.status === 'idle') setLooking(false);
    },
    [setLooking, enter],
  );
  const takeDuels = useCallback(
    (m: MyChallenges) => {
      if (m.serverNow < newestDuels.current) return;
      newestDuels.current = m.serverNow;
      setChallenges(m);
      for (const c of m.challenges) {
        if (c.status === 'open' || said.current.has(c.id) || !duel.current.has(c.id)) continue;
        said.current.add(c.id);
        setAsked((a) => (a?.id === c.id ? null : a));
        duel.current.delete(c.id);
        if (c.status === 'accepted' && c.roomId && c.live !== false) {
          setLooking(false);
          enter(c.roomId);
        } else if (c.status === 'accepted')
          setError(
            c.invite
              ? 'This room is closed already'
              : `The match with ${c.them.name} didn’t start: the connection was away. Challenge them again`,
          );
        else if (c.mine && c.status === 'declined')
          setError(`${c.them.name} can’t play now. Ask somebody else`);
        else if (c.mine && c.status === 'expired') setError(`${c.them.name} didn’t answer in time`);
      }
    },
    [setLooking, enter],
  );
  const loadDuels = useCallback(
    () =>
      void api.match
        .challenges()
        .then((m) => {
          // The app was closed while you waited: your own question still belongs here.
          for (const c of m.challenges)
            if (
              c.mine &&
              !c.invite &&
              !said.current.has(c.id) &&
              // Answered while the app was away: the match is waiting.
              (c.status === 'open' || (c.status === 'accepted' && c.live && !opened.current))
            )
              duel.current.add(c.id);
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
  const sent = useMemo(
    () => (challenges?.challenges ?? []).filter((c) => c.mine && c.invite),
    [challenges],
  );
  const sendRoom = useCallback(
    async (roomId: string, p: OnlinePlayer) => {
      try {
        takeDuels(await api.match.sendRoom(roomId, p.key));
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [api, takeDuels],
  );
  const waitingForAnswer = openDuels.some((c) => c.mine);
  // The news normally comes by itself; this is for a connection that was away for a moment.
  useEffect(() => {
    if (!waitingForAnswer) return;
    const id = setInterval(loadDuels, 3_000);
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
    newest.current = 0;
    newestDuels.current = 0;
    setBegun(null);
    setLooking(false);
    setState(null);
  }, [selfId, setLooking]);
  const friendsRoom = useRef<(r: RoomView) => void>(() => undefined);
  /** A friend's yes that came while the app was opening or without a connection. */
  const missedYes = useCallback(
    () =>
      void api
        .rooms()
        .then((x) => x.rooms.forEach((r) => friendsRoom.current(r)))
        .catch(() => undefined),
    [api],
  );
  useEffect(() => {
    const offs = [
      engine.events.on('gameMatch', (e) => take(e)),
      engine.events.on('gameWaiting', (e) => {
        if (!mine.current)
          setWaitingFor({ game: e.game, name: e.name, key: e.key, roomId: e.roomId });
      }),
      engine.events.on('gameChallenges', (e) => takeDuels(e)),
      engine.events.on('gameParty', (e) => setParty(e)),
      // Connected again: an answer can have come in between.
      engine.events.on('games', (e) => {
        if (e.scope !== null) return;
        missedYes();
        if (duel.current.size) loadDuels();
        if (mine.current)
          void api.match
            .state()
            .then(take)
            .catch(() => undefined);
      }),
      engine.events.on('gameRoom', (r) => friendsRoom.current(r)),
    ];
    return () => offs.forEach((off) => off());
  }, [engine, api, take, takeDuels, loadDuels, missedYes]);
  useEffect(missedYes, [missedYes]);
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
      const inside =
        (room.status === 'active' && room.mySeat !== null) ||
        (room.status === 'lobby' && !!room.connect);
      if (gone || mine.current || !free || !inside) return;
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

  /** A friend you invited or challenged said yes: their game has begun, and it is yours as well. */
  friendsRoom.current = (r) => {
    if (
      r.status !== 'active' ||
      r.hostId !== selfId ||
      r.mode !== 'two' ||
      (r.match && r.match.source !== 'invite') ||
      r.moves > 0 ||
      !r.startedAt ||
      r.serverNow - Date.parse(r.startedAt) > JUST_STARTED_MS ||
      said.current.has(r.roomId)
    )
      return;
    said.current.add(r.roomId);
    if (path === `/games/room/${r.roomId}` || AppState.currentState !== 'active') return;
    if (here && !solo && !path.startsWith('/games/room/')) {
      setLooking(false);
      enter(r.roomId);
    } else setBegun(r);
  };

  const find = useCallback(
    async (r: FindOpponentRequest) => {
      const s: MatchSection = r.game ? sectionOfGame(r.game) : (r.section ?? 'games');
      setLast((l) => ({ ...l, [s]: r.game ?? null }));
      void Storage.setItem(lastKey(s), r.game ?? '').catch(() => undefined);
      opened.current = null;
      setSmall(false);
      setWaitingFor(null);
      // Nothing of the last search is on the new card, also not for a moment.
      setState((was) => {
        const now = Math.max(Date.now(), was?.serverNow ?? 0);
        return {
          status: 'searching',
          game: r.game ?? null,
          difficulty: r.difficulty ?? null,
          since: now,
          waiting: 0,
          others: 0,
          offer: null,
          roomId: null,
          note: null,
          ...(r.roulette ? { roulette: true } : {}),
          serverNow: now,
        };
      });
      setLooking(true);
      const turn = ++search.current;
      try {
        const s = await api.match.find(r);
        if (turn !== search.current) return; // cancelled, or another search since
        setLooking(true);
        take(s);
      } catch (e) {
        if (turn !== search.current) return;
        setLooking(false);
        setError((e as Error).message);
      }
    },
    [api, take, setLooking],
  );
  const cancel = useCallback(async () => {
    search.current++;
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
        enter(r.roomId);
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    },
    [setLooking, enter],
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
      begun,
      setBegun,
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
      // What you sent from a room is shown in that room.
      duels: challenges
        ? { open: openDuels.filter((c) => !(c.mine && c.invite)), serverNow: challenges.serverNow }
        : null,
      asked: asked?.key ?? null,
      asking,
      setAsking,
      ask,
      sendRoom,
      sent,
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
      begun,
      error,
      challenges,
      openDuels,
      asked,
      asking,
      ask,
      sendRoom,
      sent,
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
