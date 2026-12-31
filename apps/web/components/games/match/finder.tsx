'use client';
/**
 * Find an Opponent on this device (docs/multiplayer.md): one search for Games and Brain Arena
 * that keeps going while you look around, the match-found card, and the small button that is
 * always there in both sections. The server decides who plays whom; this only shows it.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, SkipForward, Swords, X } from 'lucide-react';
import {
  anyGameById,
  HUB_GAMES,
  BRAIN_GAMES,
  matchableGame,
  SEEK_BEAT_MS,
  sectionOfGame,
  hubGameTitle,
  type FindOpponentRequest,
  type JoinRoomRequest,
  type QuickBattleRequest,
  type GameChallenge,
  type HubGame,
  type MatchFinder,
  type MyChallenges,
  type MyParty,
  type PartyPlayRequest,
  type OnlinePlayer,
  type PlayerCard,
  type RoomView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { rankStep } from '@/lib/player-ranks';
import { useEngine, useEngineChange } from '@/lib/engine';
import { useAuth } from '@/lib/auth';
import { useGamesApi } from '@/lib/games-hub';
import { takeRoomCode } from '@/lib/room-link';
import { useClock } from './clock';
import { AskedCard, ChallengeCard, FreePlayers } from './online';
import { PartyCallCard, PartyInviteCard } from './party';
import { useMatchRing } from './ring';
import { PlayerFace, recordLine } from './player-face';
import { GamingProfileDialog } from './profile';
import { WatchDialog } from './watch';
import './match.css';

export type Section = 'games' | 'brain';
/** How often a screen of Games or Brain Arena says somebody is here. */
const PING_MS = 30_000;
const MINE = 'sc.match.mine';
const ROOM = 'sc.match.room';
const lastKey = (s: Section) => `sc.match.game.${s}`;

interface Finder {
  state: MatchFinder | null;
  /** This device is looking. */
  looking: boolean;
  find: (r: FindOpponentRequest) => Promise<void>;
  cancel: () => Promise<void>;
  /** Your last choice in this section: a game, null for any game, undefined for none yet. */
  lastGame: (s: Section) => string | null | undefined;
  /** Pick a game, then look for an opponent in it. */
  choose: (s: Section) => void;
  /** The game being played alone now, so somebody waiting for it can be offered. */
  setSolo: (game: string | null) => void;
  openRoom: (roomId: string, game: string) => void;
  /** Asks this player for a game; the game is picked first. */
  challenge: (p: OnlinePlayer, s: Section) => void;
  /** The player you asked and who hasn't answered yet. */
  asked: { key: string } | null;
  /** Asks this player for this game at once. */
  ask: (p: OnlinePlayer, game: string) => Promise<void>;
  /** Into a Battle Room others are waiting in, or a new one. True when you are in it. */
  battle: (r: Omit<QuickBattleRequest, 'clientId'>) => Promise<boolean>;
  join: (r: JoinRoomRequest) => Promise<boolean>;
  /** Asks the server again where you are: a game you are still in. */
  reload: () => Promise<void>;
  /** From a notification: into the match that is on, or what waits for an answer. */
  back: () => Promise<void>;
  /** Your Gaming Party and invitations; null: not known yet, or not open for you. */
  party: MyParty | null;
  setParty: (p: MyParty) => void;
  /** Opens a room for the party, and the way into the one it plays in. */
  partyPlay: (r: Omit<PartyPlayRequest, 'clientId'>) => Promise<boolean>;
  partyEnter: () => Promise<boolean>;
  /** A player from one of your lists; null: your own gaming profile. */
  openProfile: (key: string | null) => void;
  openWatch: (roomId: string) => void;
}
const FinderContext = React.createContext<Finder | null>(null);
/** null where nobody can be matched (a guest's page, a preview). */
export const useFinder = () => React.useContext(FinderContext);

/** Tells the finder which game you play alone here, while the screen is open. */
export function useSoloPresence(game: string | null) {
  const setSolo = useFinder()?.setSolo;
  React.useEffect(() => {
    if (!setSolo || !game) return;
    setSolo(game);
    return () => setSolo(null);
  }, [setSolo, game]);
}

const read = (k: string) => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const session = {
  get: () => {
    try {
      return window.sessionStorage.getItem(MINE) === '1';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) window.sessionStorage.setItem(MINE, '1');
      else window.sessionStorage.removeItem(MINE);
    } catch {
      // private window: the search just doesn't survive a reload
    }
  },
};

/** Challenges this tab asked or accepted, also after a reload. */
const DUELS = 'sc.match.duels';
const duelIds = {
  get: (): string[] => {
    try {
      const v = JSON.parse(window.sessionStorage.getItem(DUELS) ?? '[]') as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },
  set: (ids: Iterable<string>) => {
    try {
      window.sessionStorage.setItem(DUELS, JSON.stringify([...ids].slice(-20)));
    } catch {
      // private window: it just doesn't survive a reload
    }
  },
};
/** An invited friend's yes is news for this long. */
const JUST_STARTED_MS = 60_000;

/** The match on this tab's screen, so that a reload opens it again. */
export const openMatchRoom = {
  get: (): { roomId: string; game: string } | null => {
    try {
      const v = JSON.parse(window.sessionStorage.getItem(ROOM) ?? 'null') as {
        roomId?: unknown;
        game?: unknown;
      } | null;
      return typeof v?.roomId === 'string' && typeof v.game === 'string'
        ? { roomId: v.roomId, game: v.game }
        : null;
    } catch {
      return null;
    }
  },
  set: (v: { roomId: string; game: string } | null) => {
    try {
      if (v) window.sessionStorage.setItem(ROOM, JSON.stringify(v));
      else window.sessionStorage.removeItem(ROOM);
    } catch {
      // private window: the match is still under My games
    }
  },
};

export function MatchProvider({
  section,
  onRoom,
  visible = true,
  children,
}: {
  /** The section on the screen; null anywhere else in the app. */
  section: Section | null;
  onRoom: (roomId: string, game: string) => void;
  /** This account is on the screen (a person can have two). */
  visible?: boolean;
  children: React.ReactNode;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [state, setState] = React.useState<MatchFinder | null>(null);
  const [looking, setLookingState] = React.useState(false);
  const [small, setSmall] = React.useState(false);
  const [picking, setPicking] = React.useState<Section | null>(null);
  const [offer, setOffer] = React.useState<Waiting | null>(null);
  const [asking, setAsking] = React.useState<{ p: OnlinePlayer; s: Section } | null>(null);
  const [duels, setDuels] = React.useState<MyChallenges | null>(null);
  const [asked, setAsked] = React.useState<{ key: string; id: string } | null>(null);
  const [solo, setSolo] = React.useState<string | null>(null);
  const [party, setParty] = React.useState<MyParty | null>(null);
  /** Party cards put away: an invitation, or the call into a room. */
  const [later, setLater] = React.useState<string[]>([]);
  const [profile, setProfile] = React.useState<{ key: string | null } | null>(null);
  const [watching, setWatching] = React.useState<string | null>(null);
  React.useEffect(() => {
    void api.match
      .party()
      .then(setParty)
      .catch(() => {});
  }, [api]);
  const opened = React.useRef<string | null>(null);
  const mine = React.useRef(false);
  const me = useAuth().session?.user.userId;
  const [begun, setBegun] = React.useState<RoomView | null>(null);
  const roomRef = React.useRef(onRoom);
  // Into a match: whatever else was asked on the way is over, and never comes back over it.
  roomRef.current = (roomId, game) => {
    setOffer(null);
    setAsking(null);
    setPicking(null);
    setBegun(null);
    onRoom(roomId, game);
  };
  const setLooking = React.useCallback((on: boolean) => {
    mine.current = on;
    session.set(on);
    setLookingState(on);
  }, []);

  /** When the server read the newest answer we have: an older one that was slow is not taken. */
  const newest = React.useRef(0);
  const newestDuels = React.useRef(0);
  const take = React.useCallback(
    (s: MatchFinder) => {
      if (s.serverNow < newest.current) return;
      newest.current = s.serverNow;
      setState(s);
      // Someone wants another game than you: it is asked on any tab you look at.
      if (
        !mine.current &&
        s.status === 'offered' &&
        !s.offer?.accepted &&
        document.visibilityState === 'visible'
      )
        setLooking(true);
      if (!mine.current) return;
      if (s.status === 'matched' && s.roomId) {
        if (opened.current === s.roomId) return;
        opened.current = s.roomId;
        setLooking(false);
        roomRef.current(s.roomId, s.game ?? '');
      } else if (s.status === 'offered') setSmall(false);
      else if (s.status === 'idle') setLooking(false);
    },
    [setLooking],
  );
  React.useEffect(() => {
    const was = openMatchRoom.get();
    if (was) roomRef.current(was.roomId, was.game);
  }, []);
  React.useEffect(() => {
    if (!visible) return;
    // Came with a link to a private room.
    const code = takeRoomCode();
    if (code)
      void api.match
        .join({ code })
        .then((r) => roomRef.current(r.roomId, r.game))
        .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }));
  }, [visible, api, toast]);
  /** Challenges this tab asked or accepted: only here their game opens by itself. */
  const duel = React.useRef(new Set<string>());
  React.useEffect(() => duelIds.get().forEach((id) => duel.current.add(id)), []);
  const keepDuel = React.useCallback((id: string, on: boolean) => {
    if (on) duel.current.add(id);
    else duel.current.delete(id);
    duelIds.set(duel.current);
  }, []);
  const said = React.useRef(new Set<string>());
  const takeDuels = React.useCallback(
    (m: MyChallenges) => {
      if (m.serverNow < newestDuels.current) return;
      newestDuels.current = m.serverNow;
      setDuels(m);
      for (const c of m.challenges) {
        if (c.status === 'open' || said.current.has(c.id) || !duel.current.has(c.id)) continue;
        said.current.add(c.id);
        keepDuel(c.id, false);
        setAsked((a) => (a?.id === c.id ? null : a));
        if (c.status === 'accepted' && c.roomId && c.live !== false) {
          setLooking(false);
          roomRef.current(c.roomId, c.game);
        } else if (c.status === 'accepted')
          toast({
            title: `The match with ${c.them.name} didn’t start: the connection was away. Challenge them again`,
            tone: 'info',
          });
        else if (c.mine && c.status === 'declined')
          toast({ title: `${c.them.name} can’t play now. Ask somebody else`, tone: 'info' });
        else if (c.mine && c.status === 'expired')
          toast({ title: `${c.them.name} didn’t answer in time`, tone: 'info' });
      }
    },
    [setLooking, toast, keepDuel],
  );
  const loadDuels = React.useCallback(
    () =>
      void api.match
        .challenges()
        .then((m) => {
          // After a reload your own open question still belongs to this tab.
          for (const c of m.challenges)
            if (c.mine && c.status === 'open' && document.visibilityState === 'visible')
              keepDuel(c.id, true);
          takeDuels(m);
        })
        .catch(() => {}),
    [api, takeDuels, keepDuel],
  );
  React.useEffect(loadDuels, [loadDuels]);
  // Back on this tab, maybe after a while without a connection: was there an answer?
  React.useEffect(() => {
    const back = () =>
      document.visibilityState === 'visible' && duel.current.size > 0 && loadDuels();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [loadDuels]);
  const openDuels = (duels?.challenges ?? []).filter((c) => c.status === 'open');
  const busyAsking = openDuels.some((c) => c.mine);
  // The news normally comes by itself; this is for a connection that was away for a moment.
  React.useEffect(() => {
    if (!busyAsking) return;
    const id = setInterval(loadDuels, 3_000);
    return () => clearInterval(id);
  }, [busyAsking, loadDuels]);
  const askRef = React.useRef<(p: OnlinePlayer, game: string) => Promise<void>>(async () => {});
  const ask = async (p: OnlinePlayer, game: string) => {
    setAsking(null);
    try {
      const m = await api.match.challenge({ key: p.key, game });
      const c = m.challenges.find((x) => x.game === game && (x.mine || x.status === 'accepted'));
      if (c) {
        keepDuel(c.id, true);
        if (c.status === 'open') setAsked({ key: p.key, id: c.id });
      }
      takeDuels(m);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
    }
  };
  askRef.current = ask;
  const answerDuel = async (
    c: GameChallenge,
    action: 'accept' | 'decline' | 'cancel' | 'block',
  ) => {
    if (action === 'accept') keepDuel(c.id, true);
    if (c.mine) setAsked(null);
    try {
      takeDuels(await api.match.answerChallenge(c.id, action));
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
      loadDuels();
    }
  };
  // A reload in the middle of a search carries on with it.
  React.useEffect(() => {
    if (!session.get()) return;
    mine.current = true;
    setSmall(true); // in the corner: you were on your way to another page
    setLookingState(true);
    void api.match
      .state()
      .then(take)
      .catch(() => setLooking(false));
  }, [api, take, setLooking]);
  const friendsRoom = (r: RoomView) => {
    // A friend you invited or challenged said yes: their game has begun, and it is yours as well.
    if (
      r.status !== 'active' ||
      r.hostId !== me ||
      r.mode !== 'two' ||
      (r.match && r.match.source !== 'invite') ||
      r.moves > 0 ||
      !r.startedAt ||
      r.serverNow - Date.parse(r.startedAt) > JUST_STARTED_MS ||
      said.current.has(r.roomId) ||
      !visible
    )
      return;
    said.current.add(r.roomId);
    const on = document.body.dataset.gameRoom;
    if (on === r.roomId || document.visibilityState !== 'visible') return;
    if (section && !on && !solo) {
      setLooking(false);
      roomRef.current(r.roomId, r.game);
    } else setBegun(r);
  };
  useEngineChange(['gameMatch', 'gameWaiting', 'gameChallenges', 'gameParty', 'gameRoom'], (e) => {
    if (e.type === 'gameMatch') take(e.finder);
    else if (e.type === 'gameWaiting') {
      if (!mine.current && !openMatchRoom.get() && !duel.current.size)
        setOffer({ game: e.game, name: e.name, key: e.key, roomId: e.roomId });
    } else if (e.type === 'gameChallenges') takeDuels(e.mine);
    else if (e.type === 'gameParty') setParty(e.mine);
    else if (e.type === 'gameRoom') friendsRoom(e.room);
    else if (duel.current.size) loadDuels();
    if (e.type === 'reconnected' && mine.current)
      void api.match
        .state()
        .then(take)
        .catch(() => {});
  });
  // "Still looking": the server takes us off the list when this stops.
  React.useEffect(() => {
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
          // Offline for a while: the search is over on the server too.
          if (++failed < 6) return;
          setLooking(false);
          toast({ title: 'The search stopped: you are offline', tone: 'danger' });
        });
    }, SEEK_BEAT_MS);
    return () => clearInterval(id);
  }, [looking, api, take, setLooking, toast]);
  // Here, on a games screen: counted as online, and asked when somebody waits for this game.
  React.useEffect(() => {
    if (!section) return;
    const ping = () => {
      if (document.visibilityState === 'visible') void api.match.ping(solo).catch(() => {});
    };
    ping();
    const id = setInterval(ping, PING_MS);
    return () => clearInterval(id);
  }, [section, solo, api]);

  const search = React.useRef(0);
  const find = React.useCallback(
    async (r: FindOpponentRequest) => {
      const s: Section = r.game ? sectionOfGame(r.game) : (r.section ?? 'games');
      try {
        window.localStorage.setItem(lastKey(s), r.game ?? '');
      } catch {
        // not remembered
      }
      opened.current = null;
      setSmall(false);
      setOffer(null);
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
        toast({ title: (e as Error).message, tone: 'danger' });
      }
    },
    [api, take, setLooking, toast],
  );
  const cancel = React.useCallback(async () => {
    search.current++;
    setLooking(false);
    try {
      setState(await api.match.cancel());
    } catch {
      // the server drops the search by itself when the beats stop
    }
  }, [api, setLooking]);
  const answer = async (accept: boolean, swap = false) => {
    if (!state?.offer) return;
    try {
      take(await api.match.answer(state.offer.offerId, accept, state.offer.game, swap));
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
      void api.match
        .state()
        .then(take)
        .catch(() => {});
    }
  };
  /** Into a room: a search on this device is over, and the room opens. */
  const into = React.useCallback(
    async (get: () => Promise<RoomView>) => {
      try {
        const r = await get();
        setLooking(false);
        setOffer(null);
        roomRef.current(r.roomId, r.game);
        return true;
      } catch (e) {
        toast({ title: (e as Error).message, tone: 'info' });
        return false;
      }
    },
    [setLooking, toast],
  );
  const battle = React.useCallback(
    (r: Omit<QuickBattleRequest, 'clientId'>) => into(() => api.match.battle(r)),
    [api, into],
  );
  const join = React.useCallback(
    (r: JoinRoomRequest) => into(() => api.match.join(r)),
    [api, into],
  );
  const partyPlay = React.useCallback(
    (r: Omit<PartyPlayRequest, 'clientId'>) => into(() => api.match.partyPlay(r)),
    [api, into],
  );
  const partyEnter = React.useCallback(() => into(() => api.match.partyEnter()), [api, into]);
  const openProfile = React.useCallback((key: string | null) => setProfile({ key }), []);
  const reload = React.useCallback(
    () =>
      api.match
        .state()
        .then(take)
        .catch(() => {}),
    [api, take],
  );
  const back = React.useCallback(async () => {
    loadDuels();
    const s = await api.match.state().catch(() => null);
    if (!s) return;
    const at =
      s.status === 'matched' && s.roomId ? { roomId: s.roomId, game: s.game ?? '' } : s.resume;
    if (at) roomRef.current(at.roomId, at.game);
    else take(s);
  }, [api, take, loadDuels]);
  const value = React.useMemo<Finder>(
    () => ({
      state,
      looking,
      find,
      cancel,
      lastGame: (s) => {
        const v = read(lastKey(s));
        return v === null ? undefined : v || null;
      },
      choose: setPicking,
      setSolo,
      openRoom: (roomId, game) => roomRef.current(roomId, game),
      challenge: (p, s) => setAsking({ p, s }),
      asked,
      ask: (p, game) => askRef.current(p, game),
      battle,
      join,
      reload,
      back,
      party,
      setParty,
      partyPlay,
      partyEnter,
      openProfile,
      openWatch: setWatching,
    }),
    [
      state,
      looking,
      find,
      cancel,
      asked,
      battle,
      join,
      reload,
      back,
      party,
      partyPlay,
      partyEnter,
      openProfile,
    ],
  );
  const invited = (party?.invites ?? []).filter((i) => !later.includes(i.id)).slice(0, 1);
  const call = party?.party?.room;
  const called =
    call &&
    call.status === 'lobby' &&
    !call.joined &&
    call.players < call.max &&
    !later.includes(call.roomId)
      ? party!.party!
      : null;
  const putAway = (id: string) => setLater((x) => [...x.slice(-30), id]);
  const big = looking && !small && !!state && state.status !== 'matched';
  return (
    <FinderContext.Provider value={value}>
      {children}
      {big && state ? (
        <FinderOverlay
          state={state}
          onCancel={() => void cancel()}
          onSmall={() => setSmall(true)}
          onAnswer={answer}
          onAnyGame={
            state.game ? () => void find({ game: null, section: sectionOfGame(state.game!) }) : null
          }
        />
      ) : null}
      {looking && small ? (
        <SearchingPill
          state={state}
          onOpen={() => setSmall(false)}
          onCancel={() => void cancel()}
        />
      ) : null}
      {/* One column at the top: these never lie on each other. */}
      {openDuels.length || begun || (offer && !looking) || invited.length || called
        ? createPortal(
            <div className="pointer-events-none fixed inset-x-3 top-16 z-[70] mx-auto flex max-w-md flex-col gap-2">
              {duels
                ? openDuels
                    .filter((c) => !c.mine)
                    .slice(0, 2)
                    .map((c) => (
                      <ChallengeCard
                        key={c.id}
                        challenge={c}
                        serverNow={duels.serverNow}
                        onAnswer={(a) => answerDuel(c, a)}
                      />
                    ))
                : null}
              {duels
                ? openDuels
                    .filter((c) => c.mine)
                    .slice(0, 1)
                    .map((c) => (
                      <AskedCard
                        key={c.id}
                        challenge={c}
                        serverNow={duels.serverNow}
                        onCancel={() => void answerDuel(c, 'cancel')}
                      />
                    ))
                : null}
              {begun ? (
                <BegunCard
                  room={begun}
                  me={me ?? ''}
                  onPlay={() => roomRef.current(begun.roomId, begun.game)}
                  onClose={() => setBegun(null)}
                />
              ) : null}
              {invited.map((i) => (
                <PartyInviteCard key={i.id} invite={i} onLater={() => putAway(i.id)} />
              ))}
              {called ? (
                <PartyCallCard party={called} onLater={() => putAway(called.room!.roomId)} />
              ) : null}
              {offer && !looking && !openDuels.length && !invited.length && !called ? (
                <WaitingBanner
                  waiting={offer}
                  solo={!!solo}
                  onPlay={() =>
                    void (offer.roomId
                      ? join({ roomId: offer.roomId })
                      : find({ game: offer.game, ...(offer.key ? { wants: offer.key } : {}) }))
                  }
                  onClose={() => setOffer(null)}
                />
              ) : null}
            </div>,
            document.body,
          )
        : null}
      {watching ? <WatchDialog roomId={watching} onClose={() => setWatching(null)} /> : null}
      {profile ? (
        <GamingProfileDialog
          player={profile.key}
          section={section ?? 'games'}
          onClose={() => setProfile(null)}
        />
      ) : null}
      {asking ? (
        <GamePicker
          section={asking.s}
          title={`Challenge ${asking.p.name}`}
          any={false}
          first={[asking.p.game, ...asking.p.likes].filter((g): g is string => !!g)}
          onClose={() => setAsking(null)}
          onPick={(g) => g && void ask(asking.p, g)}
        />
      ) : null}
      {picking ? (
        <GamePicker
          section={picking}
          onClose={() => setPicking(null)}
          onPick={(game) => {
            setPicking(null);
            void find({ game, section: picking });
          }}
        />
      ) : null}
    </FinderContext.Provider>
  );
}

const waited = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** Somebody real who waits for an opponent. */
type Waiting = { game: string | null; name?: string; key?: string; roomId?: string };

const STEPS = ['Searching', 'Opponent found', 'Connecting', 'Starting'];
/** Where you are on the way into the game. */
function Steps({ at }: { at: number }) {
  return (
    <ol
      className="flex flex-wrap justify-center gap-1.5 text-meta font-semibold"
      aria-label="Status"
    >
      {STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? 'step' : undefined}
          className={cn(
            'flex items-center gap-1 rounded-full px-2.5 py-1',
            i === at
              ? 'bg-white text-[#4338CA]'
              : i < at
                ? 'bg-white/30'
                : 'bg-black/20 opacity-80',
          )}
        >
          {i < at ? <Check className="size-3" /> : null}
          {s}
        </li>
      ))}
    </ol>
  );
}

function FinderOverlay({
  state,
  onCancel,
  onSmall,
  onAnswer,
  onAnyGame,
}: {
  state: MatchFinder;
  onCancel: () => void;
  onSmall: () => void;
  onAnswer: (accept: boolean, swap?: boolean) => Promise<void>;
  onAnyGame: (() => void) | null;
}) {
  const now = useClock(state.serverNow);
  const offered = state.status === 'offered' && !!state.offer;
  const g = state.game ? anyGameById(state.game) : null;
  const time = state.since ? now - state.since : 0;
  return (
    <Dialog
      open
      // Escape and the cross keep looking in the small button; on a found match they pass on it.
      onOpenChange={(o) => {
        if (o) return;
        if (!offered) onSmall();
        else if (!state.offer!.accepted) void onAnswer(false);
      }}
    >
      <DialogContent
        title={offered ? 'Opponent found!' : 'Finding an opponent'}
        className="max-w-lg"
        bodyClassName="p-0"
      >
        {offered ? (
          <OfferCard
            key={`${state.offer!.offerId}:${state.offer!.game}`}
            state={state}
            now={now}
            onAnswer={onAnswer}
          />
        ) : (
          <div
            className="sc-match-stage flex flex-col items-center rounded-2xl gap-4 px-5 pb-6 pt-7 text-center text-white"
            data-testid="match-searching"
          >
            <Steps at={0} />
            <div className="sc-match-radar" aria-hidden>
              <span />
              <span />
              <span />
              <b>{g?.emoji ?? '🎮'}</b>
            </div>
            <div>
              <div className="text-heading font-black">
                {g?.title ?? (state.roulette ? 'Roulette' : 'Any game')}
              </div>
              <div className="mt-1 text-body opacity-90" role="status" aria-live="polite">
                {state.note === 'declined'
                  ? 'They passed on this one. Still looking for you…'
                  : state.note === 'expired'
                    ? 'No answer from them. Still looking for you…'
                    : state.roulette
                      ? 'The next player and a game picked by chance…'
                      : 'Looking for somebody to play with you…'}
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2 text-label font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1 tabular-nums">
                ⏱ {waited(time)}
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1" data-testid="match-waiting">
                {state.waiting
                  ? `${state.waiting} other player${state.waiting === 1 ? '' : 's'} waiting`
                  : state.others
                    ? `${state.others} waiting for another game: you meet in a moment`
                    : 'Nobody else is waiting right now'}
              </span>
            </div>
            {!state.waiting && !state.others ? (
              <FreePlayers section={state.game ? sectionOfGame(state.game) : 'games'} />
            ) : null}
            {time > 15_000 && !state.waiting ? (
              <p className="max-w-sm text-meta opacity-90">
                Look around or play the computer meanwhile. We keep looking and tell you the moment
                somebody is there.
              </p>
            ) : null}
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              <Button
                className="bg-white text-[#4F46E5] hover:bg-white/90"
                onClick={onSmall}
                data-testid="match-minimise"
              >
                <Search /> Keep looking in the background
              </Button>
              {onAnyGame && time > 8_000 ? (
                <Button
                  variant="ghost"
                  className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
                  onClick={onAnyGame}
                >
                  Any game is fine
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
                onClick={onCancel}
                data-testid="match-cancel"
              >
                <X /> Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OfferCard({
  state,
  now,
  onAnswer,
}: {
  state: MatchFinder;
  now: number;
  onAnswer: (accept: boolean, swap?: boolean) => Promise<void>;
}) {
  const offer = state.offer!;
  const [busy, setBusy] = React.useState(false);
  const g = anyGameById(offer.game);
  const left = Math.max(0, Math.ceil((offer.expiresAt - now) / 1000));
  const total = React.useRef(Math.max(1, offer.expiresAt - state.serverNow)).current;
  useMatchRing(`match:${offer.offerId}`, !offer.accepted);
  React.useEffect(() => {
    document.body.dataset.matchOffer = 'on';
    return () => void delete document.body.dataset.matchOffer;
  }, []);
  const go = async (accept: boolean, swap = false) => {
    setBusy(true);
    try {
      await onAnswer(accept, swap);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="sc-match-stage flex flex-col items-center rounded-2xl gap-5 px-5 pb-6 pt-7 text-center text-white"
      data-testid="match-offer"
    >
      <Steps at={offer.accepted ? (offer.theyAccepted ? 3 : 2) : 1} />
      <div>
        <div className="text-title font-bold" data-testid="match-offer-game">
          {g?.emoji} {g?.title}
        </div>
        {offer.yourGame ? (
          <p className="mt-1 text-meta opacity-90">
            They want {g?.title}. You asked for {hubGameTitle(offer.yourGame)}.
          </p>
        ) : offer.theirGame ? (
          <p className="mt-1 text-meta opacity-90">
            They asked for {hubGameTitle(offer.theirGame)}, your game is on the table.
          </p>
        ) : null}
      </div>
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-start gap-2">
        <Side card={offer.me} label="You" ready={offer.accepted} from="left" />
        <div
          className="sc-match-vs mt-6 text-display font-black max-[359px]:text-title"
          aria-hidden
        >
          VS
        </div>
        <Side card={offer.them} label={offer.them.name} ready={offer.theyAccepted} from="right" />
      </div>
      <div
        className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-white/20"
        role="timer"
        aria-label={`${left} seconds to answer`}
      >
        <div
          className="h-full rounded-full bg-white transition-[width] duration-200"
          style={{ width: `${Math.min(100, ((offer.expiresAt - now) / total) * 100)}%` }}
        />
      </div>
      {offer.accepted ? (
        <div className="text-body font-semibold" role="status" data-testid="match-accepted">
          You’re ready! Waiting for {offer.them.name}… {left}s
        </div>
      ) : (
        <div className="flex w-full flex-col items-center justify-center gap-2 sm:flex-row sm:flex-wrap">
          <Button
            size="lg"
            className="sc-match-go w-full bg-white text-[#4F46E5] hover:bg-white/90 sm:w-auto"
            disabled={busy}
            onClick={() => void go(true)}
            data-testid="match-accept"
          >
            <Check /> Accept · {left}s
          </Button>
          {offer.yourGame ? (
            <Button
              size="lg"
              variant="ghost"
              className="w-full border border-white/40 text-white hover:bg-white/15 hover:text-white sm:w-auto"
              disabled={busy}
              onClick={() => void go(true, true)}
              data-testid="match-swap"
            >
              {anyGameById(offer.yourGame)?.emoji} Ask for {hubGameTitle(offer.yourGame)}
            </Button>
          ) : null}
          <Button
            size="lg"
            variant="ghost"
            className="w-full border border-white/40 text-white hover:bg-white/15 hover:text-white sm:w-auto"
            disabled={busy}
            onClick={() => void go(false)}
            data-testid="match-decline"
          >
            <SkipForward /> Someone else
          </Button>
        </div>
      )}
    </div>
  );
}

function Side({
  card,
  label,
  ready,
  from,
}: {
  card: PlayerCard;
  label: string;
  ready: boolean;
  from: 'left' | 'right';
}) {
  return (
    <div className={cn('flex min-w-0 flex-col items-center gap-1.5', `sc-match-in-${from}`)}>
      <div className="relative max-[359px]:[zoom:0.75]">
        <PlayerFace avatar={card.avatar} name={label} size={84} />
        {ready ? (
          <span className="absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
            <Check className="size-4" />
          </span>
        ) : null}
      </div>
      <div className="w-full truncate text-title font-bold">{label}</div>
      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-meta font-semibold">
        {rankStep('games', card.record.tier).title} · {card.record.rating}
      </span>
      <span className="text-meta opacity-90">{recordLine(card.record)}</span>
    </div>
  );
}

/** The search in the corner, anywhere in the app. */
function SearchingPill({
  state,
  onOpen,
  onCancel,
}: {
  state: MatchFinder | null;
  onOpen: () => void;
  onCancel: () => void;
}) {
  const now = useClock(state?.serverNow ?? Date.now(), 1000);
  const g = state?.game ? anyGameById(state.game) : null;
  return (
    <div
      className="fixed inset-x-3 bottom-20 z-[55] mx-auto flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-1 rounded-full bg-gradient-to-r from-[#4F46E5] to-[#DB2777] py-1.5 pl-2 pr-1.5 text-white shadow-2xl md:bottom-6"
      role="status"
      data-testid="match-pill"
    >
      <button
        type="button"
        className="flex items-center gap-2 rounded-full px-2 py-1 text-label font-semibold"
        onClick={onOpen}
      >
        <span className="sc-match-dot" aria-hidden /> Finding an opponent
        <span className="hidden opacity-90 sm:inline">· {g?.title ?? 'Any game'}</span>
        <span className="tabular-nums opacity-90">
          {state?.since ? waited(now - state.since) : ''}
        </span>
      </button>
      <button
        type="button"
        className="grid size-8 place-items-center rounded-full bg-white/20 hover:bg-white/30"
        aria-label="Stop looking"
        onClick={onCancel}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/** A friend said yes while you were doing something else. */
function BegunCard({
  room,
  me,
  onPlay,
  onClose,
}: {
  room: RoomView;
  me: string;
  onPlay: () => void;
  onClose: () => void;
}) {
  const { directory } = useEngine();
  const them = room.members.find((m) => m.userId !== me);
  const name = them?.name ?? (them && directory.get(them.userId)?.displayName) ?? 'Your friend';
  return (
    <div
      className="sc-match-stage pointer-events-auto flex flex-wrap items-center gap-3 rounded-2xl p-4 text-white shadow-2xl"
      role="alertdialog"
      aria-label="Challenge accepted"
      data-testid="match-begun"
    >
      <span className="text-3xl">{anyGameById(room.game)?.emoji}</span>
      <div className="min-w-0 flex-1">
        <div className="text-label font-bold">{name} accepted!</div>
        <div className="text-meta opacity-90">{hubGameTitle(room.game)} has started</div>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          className="bg-white text-[#4F46E5] hover:bg-white/90"
          onClick={onPlay}
          data-testid="match-begun-play"
        >
          <Swords /> Play now
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-white hover:bg-white/15 hover:text-white"
          onClick={onClose}
        >
          Later
        </Button>
      </div>
    </div>
  );
}

/** Somebody real is waiting for an opponent, and you are free. */
function WaitingBanner({
  waiting,
  solo,
  onPlay,
  onClose,
}: {
  waiting: Waiting;
  /** Playing the computer now. */
  solo: boolean;
  onPlay: () => void;
  onClose: () => void;
}) {
  React.useEffect(() => {
    const id = setTimeout(onClose, 20_000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  const g = waiting.game ? anyGameById(waiting.game) : null;
  return (
    <div
      className="sc-game-row pointer-events-auto flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-surface-raised p-3 shadow-2xl"
      role="status"
      data-testid="match-waiting-banner"
    >
      <span className="text-3xl">{g?.emoji ?? '🎲'}</span>
      <div className="min-w-0 flex-1">
        <div className="text-label font-bold">
          {waiting.name ?? 'A player'}{' '}
          {waiting.roomId ? 'needs players for a battle' : 'is looking for an opponent'}
        </div>
        <div className="text-meta text-text-muted">
          {g?.title ?? 'Any game'}. {solo ? 'Your game is saved. ' : ''}
          {waiting.roomId ? 'Join now?' : 'Play them now?'}
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={onPlay} data-testid="match-waiting-play">
          <Swords /> Play
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Not now
        </Button>
      </div>
    </div>
  );
}

/** Every game strangers can be matched in, by section. */
export const MATCH_GAMES: Record<Section, HubGame[]> = {
  games: HUB_GAMES.filter((g) => matchableGame(g) && sectionOfGame(g.id) === 'games'),
  brain: BRAIN_GAMES.map((g) => anyGameById(g.id)!).filter(matchableGame),
};

export function GamePicker({
  section,
  title = 'What do you want to play?',
  any = true,
  anyHint = 'The quickest way to an opponent',
  onPick,
  onClose,
  games = MATCH_GAMES[section],
  first = [],
}: {
  section: Section;
  title?: string;
  /** Offer "Any game". */
  any?: boolean;
  anyHint?: string;
  games?: HubGame[];
  /** Shown on top: what the other one likes. */
  first?: string[];
  onPick: (game: string | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = React.useState('');
  const list = games.filter((g) => g.title.toLowerCase().includes(q.trim().toLowerCase()));
  // Games where you move against each other come first, then the races.
  const rank = (g: HubGame) => (FIRST.includes(g.id) ? FIRST.indexOf(g.id) : FIRST.length);
  const turns = list.filter((g) => !isRace(g)).sort((a, b) => rank(a) - rank(b));
  const races = list.filter(isRace);
  const liked = q ? [] : [...new Set(first)].flatMap((id) => games.find((g) => g.id === id) ?? []);
  const tile = (g: HubGame) => (
    <button
      key={g.id}
      type="button"
      onClick={() => onPick(g.id)}
      className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-left transition hover:border-accent hover:shadow"
      data-testid={`pick-${g.id}`}
    >
      <span className="text-2xl">{g.emoji}</span>
      <span className="line-clamp-2 min-w-0 text-label font-semibold leading-tight">{g.title}</span>
    </button>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} className="w-[min(680px,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4" data-testid="match-picker">
          {any ? (
            <button
              type="button"
              onClick={() => onPick(null)}
              className="sc-match-stage flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-white transition hover:brightness-110"
              data-testid="pick-any"
            >
              <span className="text-3xl">🎲</span>
              <span>
                <span className="block text-title font-bold">Any game</span>
                <span className="block text-meta opacity-90">{anyHint}</span>
              </span>
            </button>
          ) : null}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${games.length} games`}
            aria-label="Search games"
            className="h-10 rounded-full border border-border bg-surface px-4 text-body outline-none focus:border-accent"
          />
          <div className="flex max-h-[50dvh] flex-col gap-4 overflow-y-auto">
            {liked.length ? (
              <section>
                <h3 className="mb-2 text-label font-bold">They like</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{liked.map(tile)}</div>
              </section>
            ) : null}
            {turns.length ? (
              <section>
                <h3 className="mb-2 text-label font-bold">Move by move</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{turns.map(tile)}</div>
              </section>
            ) : null}
            {races.length ? (
              <section>
                <h3 className="text-label font-bold">Race for the best score</h3>
                <p className="mb-2 text-meta text-text-muted">
                  You both get exactly the same round at the same time.
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{races.map(tile)}</div>
              </section>
            ) : null}
            {!list.length ? (
              <div className="py-6 text-center text-text-muted">No game with this name</div>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
/** The best known ones on top. */
const FIRST = ['chess', 'ludo', 'tictactoe', 'fourinrow', 'checkers', 'rps', 'quiz', 'dominoes'];
const isRace = (g: HubGame) => ['race', 'arena', 'brainbattle'].includes(g.room ?? '');
