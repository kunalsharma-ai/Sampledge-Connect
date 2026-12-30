'use client';
/**
 * Find an Opponent on this device (docs/multiplayer.md): one search for Games and Brain Arena
 * that keeps going while you look around, the match-found card, and the small button that is
 * always there in both sections. The server decides who plays whom; this only shows it.
 */
import * as React from 'react';
import { Check, Search, SkipForward, Swords, X } from 'lucide-react';
import {
  anyGameById,
  HUB_GAMES,
  BRAIN_GAMES,
  matchableGame,
  SEEK_BEAT_MS,
  sectionOfGame,
  type FindOpponentRequest,
  type HubGame,
  type MatchFinder,
  type PlayerCard,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { useGamesApi } from '@/lib/games-hub';
import { PlayerFace, recordLine } from './player-face';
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
  children,
}: {
  /** The section on the screen; null anywhere else in the app. */
  section: Section | null;
  onRoom: (roomId: string, game: string) => void;
  children: React.ReactNode;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [state, setState] = React.useState<MatchFinder | null>(null);
  const [looking, setLookingState] = React.useState(false);
  const [small, setSmall] = React.useState(false);
  const [picking, setPicking] = React.useState<Section | null>(null);
  const [offer, setOffer] = React.useState<string | null>(null);
  const [solo, setSolo] = React.useState<string | null>(null);
  const opened = React.useRef<string | null>(null);
  const mine = React.useRef(false);
  const roomRef = React.useRef(onRoom);
  roomRef.current = onRoom;
  const setLooking = React.useCallback((on: boolean) => {
    mine.current = on;
    session.set(on);
    setLookingState(on);
  }, []);

  const take = React.useCallback(
    (s: MatchFinder) => {
      setState(s);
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
  useEngineChange(['gameMatch', 'gameWaiting'], (e) => {
    if (e.type === 'gameMatch') take(e.finder);
    else if (e.type === 'gameWaiting') {
      if (!mine.current) setOffer(e.game);
    } else if (mine.current)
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
      setLooking(true);
      try {
        take(await api.match.find(r));
      } catch (e) {
        setLooking(false);
        toast({ title: (e as Error).message, tone: 'danger' });
      }
    },
    [api, take, setLooking, toast],
  );
  const cancel = React.useCallback(async () => {
    setLooking(false);
    try {
      setState(await api.match.cancel());
    } catch {
      // the server drops the search by itself when the beats stop
    }
  }, [api, setLooking]);
  const answer = async (accept: boolean) => {
    if (!state?.offer) return;
    try {
      take(await api.match.answer(state.offer.offerId, accept));
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
      void api.match
        .state()
        .then(take)
        .catch(() => {});
    }
  };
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
    }),
    [state, looking, find, cancel],
  );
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
      {offer && !looking && solo === offer ? (
        <WaitingBanner
          game={offer}
          onPlay={() => void find({ game: offer })}
          onClose={() => setOffer(null)}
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
/** The server's clock, counted on by this device. */
function useClock(serverNow: number, every = 250) {
  const off = React.useMemo(() => serverNow - Date.now(), [serverNow]);
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    const id = setInterval(tick, every);
    return () => clearInterval(id);
  }, [every]);
  return Date.now() + off;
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
  onAnswer: (accept: boolean) => Promise<void>;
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
          <OfferCard key={state.offer!.offerId} state={state} now={now} onAnswer={onAnswer} />
        ) : (
          <div
            className="sc-match-stage flex flex-col items-center rounded-2xl gap-4 px-5 pb-6 pt-7 text-center text-white"
            data-testid="match-searching"
          >
            <div className="sc-match-radar" aria-hidden>
              <span />
              <span />
              <span />
              <b>{g?.emoji ?? '🎮'}</b>
            </div>
            <div>
              <div className="text-heading font-black">{g?.title ?? 'Any game'}</div>
              <div className="mt-1 text-body opacity-90" role="status" aria-live="polite">
                {state.note === 'declined'
                  ? 'They passed on this one. Still looking for you…'
                  : state.note === 'expired'
                    ? 'No answer from them. Still looking for you…'
                    : 'Looking for somebody to play with you…'}
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2 text-label font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1 tabular-nums">
                ⏱ {waited(time)}
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1" data-testid="match-waiting">
                {state.waiting === 0
                  ? 'Nobody else is waiting right now'
                  : `${state.waiting} other player${state.waiting === 1 ? '' : 's'} waiting`}
              </span>
            </div>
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
  onAnswer: (accept: boolean) => Promise<void>;
}) {
  const offer = state.offer!;
  const [busy, setBusy] = React.useState(false);
  const g = anyGameById(offer.game);
  const left = Math.max(0, Math.ceil((offer.expiresAt - now) / 1000));
  const total = React.useRef(Math.max(1, offer.expiresAt - state.serverNow)).current;
  React.useEffect(() => {
    navigator.vibrate?.([80, 60, 80]);
  }, []);
  const go = async (accept: boolean) => {
    setBusy(true);
    try {
      await onAnswer(accept);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="sc-match-stage flex flex-col items-center rounded-2xl gap-5 px-5 pb-6 pt-7 text-center text-white"
      data-testid="match-offer"
    >
      <div className="text-title font-bold">
        {g?.emoji} {g?.title}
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
      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-meta font-semibold capitalize">
        {card.record.tier} · {card.record.rating}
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

/** While you play the computer: somebody real is waiting for this game. */
function WaitingBanner({
  game,
  onPlay,
  onClose,
}: {
  game: string;
  onPlay: () => void;
  onClose: () => void;
}) {
  React.useEffect(() => {
    const id = setTimeout(onClose, 20_000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);
  const g = anyGameById(game);
  return (
    <div
      className="sc-game-row fixed inset-x-3 top-16 z-[55] mx-auto flex max-w-md flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-surface-raised p-3 shadow-2xl"
      role="status"
      data-testid="match-waiting-banner"
    >
      <span className="text-3xl">{g?.emoji}</span>
      <div className="min-w-0 flex-1">
        <div className="text-label font-bold">A player is ready for {g?.title}</div>
        <div className="text-meta text-text-muted">Your game is saved. Play them now?</div>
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
  onPick,
  onClose,
  games = MATCH_GAMES[section],
}: {
  section: Section;
  title?: string;
  /** Offer "Any game". */
  any?: boolean;
  games?: HubGame[];
  onPick: (game: string | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = React.useState('');
  const list = games.filter((g) => g.title.toLowerCase().includes(q.trim().toLowerCase()));
  // Games where you move against each other come first, then the races.
  const rank = (g: HubGame) => (FIRST.includes(g.id) ? FIRST.indexOf(g.id) : FIRST.length);
  const turns = list.filter((g) => !isRace(g)).sort((a, b) => rank(a) - rank(b));
  const races = list.filter(isRace);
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
                <span className="block text-meta opacity-90">The quickest way to an opponent</span>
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
