'use client';
/**
 * Find an Opponent on this device (docs/multiplayer.md): one search for Games and Brain Arena
 * that keeps going while you look around, the match-found card, and the small button that is
 * always there in both sections. The server decides who plays whom; this only shows it.
 */
import * as React from 'react';
import {
  type GameChallenge,
  type FindOpponentRequest,
  type JoinRoomRequest,
  type QuickBattleRequest,
  type MatchFinder,
  type MyParty,
  type PartyPlayRequest,
  type OnlinePlayer,
} from '@sampledge/contracts';
import './match.css';

export type Section = 'games' | 'brain';
export interface Finder {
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
  /** Sends the room you wait in to this player. */
  sendRoom: (roomId: string, p: OnlinePlayer) => Promise<void>;
  /** Whom you sent a room to, and what they said. */
  sent: GameChallenge[];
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
export const FinderContext = React.createContext<Finder | null>(null);
/** null where nobody can be matched (a guest's page, a preview). */
export const useFinder = () => React.useContext(FinderContext);

/** Does something with the finder: now, or as soon as it is there (it loads after the app opened). */
export function useWhenFinder() {
  const finder = useFinder();
  const now = React.useRef(finder);
  now.current = finder;
  const waits = React.useRef<((f: Finder) => void) | null>(null);
  React.useEffect(() => {
    const run = waits.current;
    if (!finder || !run) return;
    waits.current = null;
    run(finder);
  }, [finder]);
  return React.useCallback((run: (f: Finder) => void) => {
    if (now.current) run(now.current);
    else waits.current = run;
  }, []);
}

/** Tells the finder which game you play alone here, while the screen is open. */
export function useSoloPresence(game: string | null) {
  const setSolo = useFinder()?.setSolo;
  React.useEffect(() => {
    if (!setSolo || !game) return;
    setSolo(game);
    return () => setSolo(null);
  }, [setSolo, game]);
}

const ROOM = 'sc.match.room';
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

export interface MatchProps {
  /** The section on the screen; null anywhere else in the app. */
  section: Section | null;
  onRoom: (roomId: string, game: string, section: Section) => void;
  /** This account is on the screen (a person can have two). */
  visible?: boolean;
}
