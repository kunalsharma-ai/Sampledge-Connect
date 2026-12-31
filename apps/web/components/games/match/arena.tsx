'use client';
/**
 * The top of Games and Brain Arena, and the Gaming Arena (docs/multiplayer.md): one big button to
 * find somebody to play, who is here now, open rooms, rooms by code, your connections and your
 * matches. Every number is counted by the server at this moment; nothing is made up.
 */
import * as React from 'react';
import { WaitingSpace } from '../../waiting-space';
import {
  ArrowRight,
  ChevronDown,
  DoorOpen,
  Eye,
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Settings2,
  Swords,
  Trophy,
  UserRound,
  Users,
  Zap,
} from 'lucide-react';
import {
  anyGameById,
  findRoomCode,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  hubGameTitle,
  isLiveGame,
  roomGame,
  sectionOfGame,
  type ArenaTopRow,
  type Difficulty,
  type GamePrefs,
  type GamingArena,
  type HubGame,
  type MyMatches,
  type PlayFriend,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useEngineChange } from '@/lib/engine';
import { useGamesApi, lastPlayed, useServerNow } from '@/lib/games-hub';
import { avatarUrl } from '../../workspace/helpers';
import { GamePicker, MATCH_GAMES, useFinder, type Section } from './finder';
import { LivePractice } from '../live-board';
import { PointsNote } from '../../rewards/policy';
import { OnlinePlayersCard } from './online';
import {
  battleGames,
  BattleSetup,
  OpenRoomRow,
  ResumeBar,
  RouletteDialog,
  roomModeLabel,
} from './battle';
import { PartyDialog, PartyPanel } from './party';
import { PlayerFace, recordLine } from './player-face';
import { WatchList, WatchListDialog } from './watch';
import { WeeklyCups } from '../tournaments';
import './match.css';

/** The arena's numbers, fresh while the screen is open. `refused`: not open for this account. */
export function useGamingArena(section: Section) {
  const api = useGamesApi();
  const [arena, setArena] = React.useState<GamingArena | null>(null);
  const [refused, setRefused] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const load = React.useCallback(async () => {
    try {
      setArena(await api.match.arena(section));
      setRefused(null);
      setFailed(false);
    } catch (e) {
      if (e instanceof ApiFailure && (e.status === 403 || e.status === 404)) setRefused(e.message);
      else setFailed(true);
    }
  }, [api, section]);
  React.useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 10_000);
    return () => clearInterval(id);
  }, [load]);
  // Rooms and waiting players changed (docs/multiplayer.md → Live lobby).
  useEngineChange(['gameLobby'], () => {
    if (document.visibilityState === 'visible') void load();
  });
  return { arena, refused, failed, reload: load };
}

const n = (x: number) => x.toLocaleString();

/** FIND AN OPPONENT, on top of Games and Brain Arena. */
export function FindOpponentHero({
  section,
  onArena,
  other,
}: {
  section: Section;
  /** Opens the Gaming Arena. */
  onArena?: () => void;
  /** A work account that is linked to SampConnect: play with everyone there. */
  other?: { to: 'work' | 'network'; go: () => void } | null;
}) {
  const finder = useFinder();
  const { arena, refused } = useGamingArena(section);
  if (refused) return null;
  if (!finder) return <WaitingSpace className="h-[333px] w-full rounded-3xl sm:h-[292px]" />;
  const saved = finder.lastGame(section);
  const last = saved === undefined ? (arena?.me.lastGame ?? undefined) : saved;
  const g = last ? anyGameById(last) : null;
  const start = () =>
    last === undefined ? finder.choose(section) : void finder.find({ game: last ?? null, section });
  const now = useServerNow(arena?.serverNow);
  const [box, setBox] = React.useState<'roulette' | 'room' | 'battle' | 'party' | 'watch' | null>(
    null,
  );
  const popular = (arena?.games ?? []).filter((x) => x.playing + x.searching > 0).slice(0, 4);
  return (
    <>
      <ResumeBar section={section} />
      <section
        className="sc-match-stage relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-7"
        data-testid="find-opponent-hero"
      >
        <span
          className="pointer-events-none absolute -right-4 -top-5 select-none text-[8rem] leading-none opacity-15"
          aria-hidden
        >
          ⚔️
        </span>
        <div className="relative flex flex-col items-center gap-4 text-center">
          <p className="text-title font-bold">
            Find someone online, challenge them, and see who wins!
          </p>
          <button
            type="button"
            onClick={start}
            disabled={finder.looking}
            className="sc-match-cta flex w-full max-w-md items-center justify-center gap-3 rounded-full px-8 py-4 text-heading font-black uppercase tracking-wide outline-none transition focus-visible:ring-4 focus-visible:ring-white disabled:opacity-70 sm:text-h2"
            data-testid="find-opponent"
          >
            <Swords className="size-7 shrink-0" />
            {finder.looking ? 'Looking…' : 'Find an opponent'}
          </button>
          <button
            type="button"
            onClick={() => finder.choose(section)}
            className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-label font-semibold transition hover:bg-white/25"
            data-testid="find-opponent-game"
          >
            {last === undefined ? 'Choose a game' : g ? `${g.emoji} ${g.title}` : '🎲 Any game'}
            <ChevronDown className="size-4" />
          </button>
          {arena ? (
            <div
              className="flex flex-wrap items-center justify-center gap-2 text-label font-semibold"
              data-testid="arena-numbers"
            >
              <Num dot value={arena.online} one="other player online" many="other players online" />
              <Num value={arena.searching} one="looking for a match" many="looking for a match" />
              <Num value={arena.playing} one="playing now" many="playing now" />
            </div>
          ) : null}
          {popular.length ? (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-meta">
              <span className="opacity-85">Popular now</span>
              {popular.map((x) => (
                <button
                  key={x.game}
                  type="button"
                  className="rounded-full bg-black/20 px-2.5 py-1 font-semibold hover:bg-black/35"
                  onClick={() => void finder.find({ game: x.game })}
                >
                  {anyGameById(x.game)?.emoji} {hubGameTitle(x.game)} · {x.playing + x.searching}
                </button>
              ))}
            </div>
          ) : null}
          {other?.to === 'network' ? (
            <p className="text-label opacity-95">
              Here you play with people of your company only. More players are on SampConnect.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-label font-semibold">
            {onArena ? (
              <button
                type="button"
                onClick={onArena}
                className="flex min-h-8 items-center gap-1 px-1 underline-offset-4 hover:underline"
                data-testid="open-arena"
              >
                Gaming Arena: players and rooms <ArrowRight className="size-4" />
              </button>
            ) : (
              <PointsNote onColour />
            )}
            {other?.to === 'network' ? (
              <button
                type="button"
                onClick={other.go}
                className="flex min-h-10 items-center gap-1 rounded-full bg-white px-4 py-1.5 text-[#4338CA] transition hover:bg-white/90"
                data-testid="play-on-network"
              >
                Play with everyone on SampConnect <ArrowRight className="size-4" />
              </button>
            ) : null}
          </div>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="play-tiles">
        <Tile
          emoji="⚔️"
          title="Challenge"
          sub="Pick anyone online, or search a name"
          onClick={() =>
            document
              .getElementById('online-players')
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
          id="challenge"
        />
        <Tile
          emoji="🎯"
          title="Roulette"
          sub="Spin for a free player and a game"
          onClick={() => setBox('roulette')}
          id="roulette"
        />
        <Tile
          emoji="🔑"
          title="Private room"
          sub="Share a code or a link"
          onClick={() => setBox('room')}
          id="room"
        />
        <Tile
          emoji="👥"
          title="Battle room"
          sub="3 to 8 players, or team against team"
          badge={
            (arena?.rooms ?? []).filter((r) => r.status === 'lobby' && r.mode !== 'two').length
          }
          onClick={() => setBox('battle')}
          id="battle"
        />
        <Tile
          emoji="🎉"
          title="Gaming Party"
          sub="One group, many games"
          badge={finder.party?.party ? finder.party.party.members.length : 0}
          badgeText="together"
          onClick={() => setBox('party')}
          id="party"
        />
        <Tile
          emoji="👀"
          title="Watch live"
          sub="See others play and cheer"
          onClick={() => setBox('watch')}
          id="watch"
        />
      </div>
      {box === 'roulette' ? (
        <RouletteDialog section={section} onClose={() => setBox(null)} />
      ) : null}
      {box === 'party' ? <PartyDialog section={section} onClose={() => setBox(null)} /> : null}
      {box === 'watch' ? <WatchListDialog section={section} onClose={() => setBox(null)} /> : null}
      {box === 'battle' ? (
        <BattleSetup
          section={section}
          rooms={arena?.rooms ?? []}
          now={now}
          onClose={() => setBox(null)}
        />
      ) : null}
      {box === 'room' ? (
        <Dialog open onOpenChange={(o) => !o && setBox(null)}>
          <DialogContent title="Private room" className="w-[min(560px,calc(100vw-2rem))]">
            <div className="flex flex-col gap-4">
              <CodeForm onEnter={(code) => finder.join({ code })} />
              <NewRoom
                section={section}
                secret
                onRoom={(id, game) => {
                  setBox(null);
                  finder.openRoom(id, game);
                }}
              />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function Tile({
  emoji,
  title,
  sub,
  badge = 0,
  badgeText = 'waiting',
  onClick,
  id,
}: {
  emoji: string;
  title: string;
  sub: string;
  /** Rooms that wait for players. */
  badge?: number;
  badgeText?: string;
  onClick: () => void;
  id: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="sc-play-tile relative flex min-w-0 flex-col items-start gap-1 rounded-2xl border border-border bg-surface p-3.5 text-left transition hover:-translate-y-0.5 hover:border-accent hover:shadow-lg sm:p-4"
      data-testid={`tile-${id}`}
    >
      <span className="text-3xl" aria-hidden>
        {emoji}
      </span>
      <span className="text-title font-bold leading-tight">{title}</span>
      <span className="text-meta text-text-muted">{sub}</span>
      {badge ? (
        <span className="absolute right-3 top-3 rounded-full bg-emerald-700 px-2.5 py-0.5 text-meta font-bold text-white">
          {badge} {badgeText}
        </span>
      ) : null}
    </button>
  );
}

/** Into a room by its code. */
function CodeForm({ onEnter }: { onEnter: (code: string) => Promise<unknown> }) {
  const [code, setCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  // A pasted link or the whole invitation is as good as the code.
  const clean = findRoomCode(code);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clean || busy) return;
        setBusy(true);
        void onEnter(clean).finally(() => setBusy(false));
      }}
    >
      <label className="basis-full text-label font-semibold sm:basis-auto" htmlFor="room-code">
        Have a room code?
      </label>
      <input
        id="room-code"
        value={code}
        onChange={(e) => {
          const v = e.target.value.slice(0, 600);
          setCode((v.length > 12 && findRoomCode(v)) || v.toUpperCase());
        }}
        placeholder="Code or link"
        autoComplete="off"
        spellCheck={false}
        className="h-10 w-40 rounded-lg border border-border bg-surface px-3 text-center font-mono text-title font-bold tracking-widest outline-none focus:border-accent"
        data-testid="room-code"
      />
      <Button type="submit" disabled={busy || !clean} data-testid="room-code-join">
        Join
      </Button>
    </form>
  );
}

function Num({
  value,
  one,
  many,
  dot,
}: {
  value: number;
  one: string;
  many: string;
  dot?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-black/20 px-3 py-1">
      {dot ? <span className="size-2 rounded-full bg-emerald-400" aria-hidden /> : null}
      <b className="tabular-nums">{n(value)}</b> {value === 1 ? one : many}
    </span>
  );
}

/** The small button that stays while you scroll through a section. */
export function FloatingFind({ section }: { section: Section }) {
  const finder = useFinder();
  const [away, setAway] = React.useState(false);
  React.useEffect(() => {
    // Only once the big button has scrolled out of sight.
    const hero = document.querySelector('[data-testid="find-opponent-hero"]');
    if (!hero || typeof IntersectionObserver === 'undefined') return;
    const o = new IntersectionObserver((e) => setAway(!e[0]!.isIntersecting));
    o.observe(hero);
    return () => o.disconnect();
  });
  if (!finder || finder.looking) return null;
  const saved = finder.lastGame(section);
  return (
    <>
      {away ? (
        <button
          type="button"
          onClick={() =>
            saved === undefined
              ? finder.choose(section)
              : void finder.find({ game: saved, section })
          }
          className="sc-game-badge fixed bottom-20 right-3 z-30 grid size-12 place-items-center rounded-full bg-gradient-to-r from-[#4F46E5] to-[#DB2777] text-white shadow-2xl transition hover:brightness-110 md:bottom-6"
          aria-label="Find an opponent"
          title="Find an opponent"
          data-testid="find-opponent-float"
        >
          <Swords className="size-5" />
        </button>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- the three ways to play

/** Computer, a new opponent or your connections: the start of every game two can play. */
export function WaysToPlay({
  game,
  difficulty,
  onFriends,
  onComputer,
  onRoom,
}: {
  game: HubGame;
  difficulty?: Difficulty;
  onFriends: () => void;
  onComputer: (() => void) | null;
  /** A private room with a code was made. */
  onRoom: (roomId: string) => void;
}) {
  const finder = useFinder();
  const api = useGamesApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [practice, setPractice] = React.useState(false);
  const strangers = !!finder && MATCH_GAMES[sectionOfGame(game.id)].some((x) => x.id === game.id);
  const code = roomGame(game, false) && game.modes.includes('two');
  if (!strangers && !code) return null;
  const openRoom = async () => {
    setBusy(true);
    try {
      const r = await api.match.open({ game: game.id, mode: 'two', open: false, difficulty });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2" data-testid="ways-to-play">
      {strangers ? (
        <button
          type="button"
          onClick={() => void finder!.find({ game: game.id, difficulty })}
          className="sc-match-stage flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left text-white shadow-md transition hover:brightness-110"
          data-testid="way-opponent"
        >
          <Swords className="size-8 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-title font-black">Find an opponent</span>
            <span className="block text-meta opacity-90">
              Somebody who is online now. You don’t have to know them.
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0" />
        </button>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Way
          icon={<Users />}
          title="With my connections"
          sub="Invite someone you know"
          onClick={onFriends}
          id="friends"
        />
        {onComputer ? (
          <Way
            icon={<Zap />}
            title="With the computer"
            sub="Six levels, no waiting"
            onClick={onComputer}
            id="computer"
          />
        ) : null}
        {isLiveGame(game.id) ? (
          <Way
            icon={<Zap />}
            title="Practise first"
            sub="Against the computer, no SampCoins"
            onClick={() => setPractice(true)}
            id="practice"
          />
        ) : null}
        {code ? (
          <Way
            icon={<KeyRound />}
            title="Room with a code"
            sub="Share the code with anyone"
            onClick={() => void openRoom()}
            busy={busy}
            id="code"
          />
        ) : null}
      </div>
      {practice ? <LivePractice game={game} onClose={() => setPractice(false)} /> : null}
    </div>
  );
}
function Way({
  icon,
  title,
  sub,
  onClick,
  busy,
  id,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  onClick: () => void;
  busy?: boolean;
  id: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex items-center gap-3 rounded-2xl border border-border bg-surface-raised px-3 py-2.5 text-left transition hover:border-accent hover:shadow disabled:opacity-60 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-accent"
      data-testid={`way-${id}`}
    >
      {icon}
      <span className="min-w-0">
        <span className="block text-label font-semibold">{title}</span>
        <span className="block text-meta text-text-muted">{sub}</span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- the Gaming Arena

function Card({
  icon,
  title,
  sub,
  right,
  children,
  id,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
      data-testid={id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-accent [&_svg]:size-5">{icon}</span>
        <h2 className="text-title font-bold">{title}</h2>
        {sub ? <span className="text-meta text-text-muted">{sub}</span> : null}
        {right ? <div className="ml-auto">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}
const Nothing = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl bg-bg px-3 py-4 text-center text-body text-text-muted">{children}</p>
);

export function GamingArenaPage({
  section,
  onRoom,
  onCup,
  onPlay,
  other,
}: {
  section: Section;
  onRoom: (roomId: string) => void;
  /** Opens a cup, and a game to play it for a cup. */
  onCup: (id: string) => void;
  onPlay: (game: string) => void;
  other?: { to: 'work' | 'network'; go: () => void } | null;
}) {
  const finder = useFinder();
  const api = useGamesApi();
  const { toast } = useToast();
  const { arena, refused, failed, reload } = useGamingArena(section);
  const now = useServerNow(arena?.serverNow);
  const [busy, setBusy] = React.useState(false);
  const enter = async (r: { roomId: string } | { code: string }) => {
    setBusy(true);
    try {
      onRoom((await api.match.join(r)).roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      void reload();
    } finally {
      setBusy(false);
    }
  };
  if (refused)
    return (
      <StateView
        state="empty"
        title="Playing with other players is not open"
        description={refused}
      />
    );
  if (!arena)
    return failed ? (
      <StateView
        state="error"
        title="The Gaming Arena didn’t load"
        action={
          <Button onClick={() => void reload()}>
            <RefreshCw /> Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Opening the Gaming Arena…" />
    );
  return (
    <div className="flex flex-col gap-5" data-testid="gaming-arena">
      <FindOpponentHero section={section} other={other} />
      <OnlinePlayersCard section={section} />
      <WeeklyCups section={section} onOpen={onCup} onPlay={onPlay} />
      {finder?.party ? (
        <Card icon={<Users />} title="Gaming Party" id="arena-party">
          <PartyPanel section={section} />
        </Card>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card icon={<DoorOpen />} title="Open rooms" id="arena-rooms" sub="Anyone can join">
          {arena.rooms.length ? (
            <ul className="flex flex-col gap-2">
              {arena.rooms.map((r) => (
                <OpenRoomRow
                  key={r.roomId}
                  room={r}
                  now={now}
                  busy={busy}
                  onJoin={() => void enter({ roomId: r.roomId })}
                />
              ))}
            </ul>
          ) : (
            <Nothing>No open room right now. Make one below and others can join you.</Nothing>
          )}
          <div className="border-t border-border pt-3">
            <CodeForm onEnter={(code) => enter({ code })} />
          </div>
        </Card>
        <NewRoom section={section} onRoom={onRoom} />
        <Card icon={<Eye />} title="Watch live" id="arena-watch">
          <WatchList section={section} />
        </Card>
        <Friends section={section} onRoom={onRoom} />
        <Matches section={section} />
        <Top section={section} last={arena.me.lastGame} />
        <PlayPrefs onSaved={() => void reload()} me={arena.me.card} />
      </div>
    </div>
  );
}

function NewRoom({
  section,
  secret = false,
  onRoom,
}: {
  section: Section;
  /** Starts as a private room. */
  secret?: boolean;
  onRoom: (id: string, game: string) => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const finder = useFinder();
  const games = React.useMemo(
    () => MATCH_GAMES[section].concat(section === 'games' ? closeGames() : []),
    [section],
  );
  const [game, setGame] = React.useState<HubGame>(
    () =>
      games.find((g) => g.id === finder?.lastGame(section)) ??
      games.find((g) => g.id === (section === 'games' ? 'chess' : 'brain-quickcalc')) ??
      games[0]!,
  );
  const [picking, setPicking] = React.useState(false);
  const [open, setOpen] = React.useState(!secret);
  const [size, setSize] = React.useState<{ max: number; teams: boolean }>({ max: 2, teams: false });
  const [fill, setFill] = React.useState(true);
  const [level, setLevel] = React.useState<Difficulty>('medium');
  const [busy, setBusy] = React.useState(false);
  const canGroup = game.modes.includes('group');
  const canTwo = game.modes.includes('two');
  const canOpen = roomGame(game, true);
  const levels = !!game.difficulty && ['race', 'arena', 'brainbattle'].includes(game.room ?? '');
  // How many, for this game: two, three to eight, or two teams.
  const sizes = [
    ...(canTwo ? [{ max: 2, teams: false }] : []),
    ...(canGroup
      ? [3, 4, 6, 8]
          .filter((x) => x >= game.players.min && x <= game.players.max)
          .map((max) => ({ max, teams: false }))
      : []),
    ...[4, 6, 8]
      .filter((x) => battleGames(section, x, true).some((g) => g.id === game.id))
      .map((max) => ({ max, teams: true })),
  ];
  const pick = sizes.find((x) => x.max === size.max && x.teams === size.teams) ?? sizes[0];
  const mode = !pick || pick.max === 2 ? 'two' : pick.teams ? 'teams' : 'group';
  // Quick battle only knows games strangers can play.
  const fills =
    open && canOpen && mode !== 'two' && battleGames(section, pick!.max, false).includes(game);
  const create = async () => {
    setBusy(true);
    try {
      const r = await api.match.open({
        game: game.id,
        mode,
        open: open && canOpen,
        ...(mode !== 'two' ? { maxPlayers: pick!.max } : {}),
        ...(fills && fill ? { fill: true } : {}),
        ...(levels ? { difficulty: level } : {}),
      });
      onRoom(r.roomId, r.game);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const chip = (on: boolean) =>
    cn(
      'flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-label font-semibold transition [&_svg]:size-4',
      on ? 'border-accent bg-accent text-accent-fg' : 'border-border hover:border-accent',
    );
  return (
    <Card icon={<Plus />} title="Make a room" id="arena-new-room">
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-left hover:border-accent"
      >
        <span className="text-3xl">{game.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-label font-semibold">{game.title}</span>
          <span className="block text-meta text-text-muted">Tap to change the game</span>
        </span>
        <ChevronDown className="size-4" />
      </button>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={chip(open && canOpen)}
          disabled={!canOpen}
          onClick={() => setOpen(true)}
        >
          <Users /> Open for everyone
        </button>
        <button
          type="button"
          className={chip(!open || !canOpen)}
          onClick={() => setOpen(false)}
          data-testid="room-private"
        >
          <Lock /> Private, with a code
        </button>
      </div>
      {!canOpen ? (
        <p className="text-meta text-text-muted">
          {game.title} is for people you know, so its room always has a code.
        </p>
      ) : null}
      {sizes.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Players">
          {sizes.map((x) => (
            <button
              key={`${x.max}-${x.teams}`}
              type="button"
              role="radio"
              aria-checked={x === pick}
              className={chip(x === pick)}
              onClick={() => setSize(x)}
              data-testid={`room-size-${x.max}${x.teams ? '-teams' : ''}`}
            >
              {roomModeLabel({ mode: x.teams ? 'teams' : 'group', max: x.max })}
            </button>
          ))}
        </div>
      ) : null}
      {fills ? (
        <label className="flex items-center gap-2 text-label">
          <input
            type="checkbox"
            checked={fill}
            onChange={(e) => setFill(e.target.checked)}
            className="size-4 accent-[var(--color-accent)]"
          />
          Fill free places with players who press Quick battle
        </label>
      ) : null}
      {levels ? (
        <label className="flex items-center gap-2 text-label">
          Level
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value as Difficulty)}
            className="h-9 rounded-lg border border-border bg-surface px-2"
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button
        onClick={() => void create()}
        loading={busy}
        disabled={busy}
        data-testid="room-create"
      >
        <DoorOpen /> Make the room
      </Button>
      {picking ? (
        <GamePicker
          section={section}
          title="Which game?"
          any={false}
          games={games}
          onClose={() => setPicking(false)}
          onPick={(id) => {
            setPicking(false);
            const g = games.find((x) => x.id === id);
            if (g) setGame(g);
          }}
        />
      ) : null}
    </Card>
  );
}
/** Played with people you know: a private room only. */
const closeGames = () =>
  ['sketch', 'truths', 'guesswho', 'thisorthat']
    .map((id) => anyGameById(id))
    .filter((g): g is HubGame => !!g && roomGame(g, false));

const STATE: Record<PlayFriend['state'], { label: string; dot: string }> = {
  available: { label: 'Available to play', dot: 'bg-emerald-500' },
  playing: { label: 'Playing', dot: 'bg-amber-500' },
  online: { label: 'Online, not playing now', dot: 'bg-sky-500' },
  offline: { label: 'Offline', dot: 'bg-slate-400' },
};
function Friends({ section, onRoom }: { section: Section; onRoom: (id: string) => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<{ people: PlayFriend[]; notTakingInvites: number } | null>(
    null,
  );
  const [failed, setFailed] = React.useState(false);
  const [who, setWho] = React.useState<PlayFriend | null>(null);
  const [all, setAll] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .friends()
        .then((d) => live && (setData(d), setFailed(false)))
        .catch(() => live && setFailed(true));
    load();
    const id = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [api]);
  const people = data?.people ?? [];
  const show = all ? people : people.slice(0, 8);
  const invite = async (game: string, p: PlayFriend) => {
    setWho(null);
    try {
      const g = anyGameById(game)!;
      const r = await api.createRoom({
        game,
        mode: 'two',
        invite: [p.userId],
        ...(g.settings ? { settings: g.settings } : {}),
      });
      toast({ title: `Invitation sent to ${p.displayName}`, tone: 'success' });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Card icon={<Users />} title="Your connections" id="arena-friends">
      {failed && !data ? <Nothing>Your connections didn’t load. We try again.</Nothing> : null}
      {data && !people.length ? (
        <Nothing>
          Nobody to invite yet. Find an opponent, and press Connect after a good match.
        </Nothing>
      ) : null}
      <ul className="flex flex-col gap-2">
        {show.map((p) => (
          <li
            key={p.userId}
            className="flex items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2"
          >
            <Avatar size="sm" name={p.displayName} src={avatarUrl(p.avatarUrl)} userId={p.userId} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-label font-semibold">{p.displayName}</div>
              <div className="flex items-center gap-1.5 text-meta text-text-muted">
                <span className={cn('size-2 rounded-full', STATE[p.state].dot)} aria-hidden />
                {p.state === 'playing' && p.game
                  ? `Playing ${hubGameTitle(p.game)}`
                  : STATE[p.state].label}
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setWho(p)}>
              Challenge
            </Button>
          </li>
        ))}
      </ul>
      {people.length > show.length ? (
        <Button size="sm" variant="ghost" onClick={() => setAll(true)}>
          Show all {people.length}
        </Button>
      ) : null}
      {who ? (
        <GamePicker
          section={section}
          title={`Challenge ${who.displayName}`}
          any={false}
          onClose={() => setWho(null)}
          onPick={(g) => g && void invite(g, who)}
        />
      ) : null}
    </Card>
  );
}

const RESULT = {
  win: { label: 'Won', tone: 'bg-emerald-500/15 text-success' },
  loss: { label: 'Lost', tone: 'bg-red-500/15 text-danger' },
  draw: { label: 'Draw', tone: 'bg-slate-500/15 text-text-muted' },
};
function Matches({ section }: { section: Section }) {
  const api = useGamesApi();
  const finder = useFinder();
  const [mine, setMine] = React.useState<MyMatches | null>(null);
  React.useEffect(() => {
    let live = true;
    void api.match
      .history()
      .then((m) => live && setMine(m))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  if (!mine) return null;
  const rows = mine.history.filter((h) => sectionOfGame(h.game) === section).slice(0, 10);
  return (
    <Card
      icon={<History />}
      right={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => finder?.openProfile(null)}
          data-testid="my-gaming-profile"
        >
          <UserRound /> My gaming profile
        </Button>
      }
      title="Your matches"
      id="arena-history"
      sub={
        mine.record.played
          ? `${mine.record.wins} won · ${mine.record.losses} lost · ${mine.record.draws} drawn`
          : undefined
      }
    >
      {rows.length ? (
        <ul className="flex flex-col gap-2">
          {rows.map((h) => (
            <li
              key={h.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2"
            >
              <PlayerFace avatar={h.against.avatar} name={h.against.name} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-label font-semibold">{h.against.name}</div>
                <div className="truncate text-meta text-text-muted">
                  {anyGameById(h.game)?.emoji} {hubGameTitle(h.game)} · {lastPlayed(h.at)}
                </div>
              </div>
              {h.ratingChange ? (
                <span className="text-meta tabular-nums text-text-muted">
                  {h.ratingChange > 0 ? '+' : ''}
                  {h.ratingChange}
                </span>
              ) : null}
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-meta font-semibold',
                  RESULT[h.result].tone,
                )}
              >
                {RESULT[h.result].label}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Nothing>Your matches against other players show here.</Nothing>
      )}
    </Card>
  );
}

function Top({ section, last }: { section: Section; last: string | null }) {
  const api = useGamesApi();
  const [game, setGame] = React.useState(
    last ?? (section === 'games' ? 'chess' : 'brain-quickcalc'),
  );
  const [picking, setPicking] = React.useState(false);
  const [rows, setRows] = React.useState<ArenaTopRow[] | null>(null);
  React.useEffect(() => {
    let live = true;
    setRows(null);
    void api.match
      .top(game)
      .then((r) => live && setRows(r.rows))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [api, game]);
  return (
    <Card
      icon={<Trophy />}
      title="Top players"
      id="arena-top"
      right={
        <Button size="sm" variant="secondary" onClick={() => setPicking(true)}>
          {anyGameById(game)?.emoji} {hubGameTitle(game)} <ChevronDown />
        </Button>
      }
    >
      {rows && !rows.length ? (
        <Nothing>Nobody has a rated match in this game yet. Be the first!</Nothing>
      ) : null}
      <ol className="flex flex-col gap-1.5">
        {(rows ?? []).slice(0, 10).map((r) => (
          <li
            key={r.rank}
            className={cn(
              'flex items-center gap-3 rounded-xl px-3 py-1.5',
              r.me ? 'bg-accent-soft' : 'bg-bg',
            )}
          >
            <span className="w-7 text-center text-label font-bold tabular-nums">
              {['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}
            </span>
            <PlayerFace avatar={r.avatar} name={r.name} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold">
                {r.me ? `${r.name} (you)` : r.name}
              </span>
              <span className="block truncate text-meta text-text-muted">
                {recordLine(r.record)}
              </span>
            </span>
            <span className="text-label font-bold tabular-nums">{r.record.rating}</span>
          </li>
        ))}
      </ol>
      {picking ? (
        <GamePicker
          section={section}
          title="Top players of which game?"
          any={false}
          onClose={() => setPicking(false)}
          onPick={(g) => {
            setPicking(false);
            if (g) setGame(g);
          }}
        />
      ) : null}
    </Card>
  );
}

/** Available to play, who may invite you, and what others see. */
function PlayPrefs({ me, onSaved }: { me: GamingArena['me']['card']; onSaved: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [prefs, setPrefs] = React.useState<GamePrefs | null>(null);
  React.useEffect(() => {
    let live = true;
    void api
      .me()
      .then((m) => live && setPrefs(m.prefs))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  const save = async (p: Partial<GamePrefs>) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...p });
    try {
      setPrefs(await api.setPrefs({ ...prefs, ...p }));
      onSaved();
    } catch (e) {
      setPrefs(before);
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  const row = (
    key: 'available' | 'hidden' | 'showPhoto' | 'matchNudges' | 'watchable',
    title: string,
    sub: string,
  ) => (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        role="switch"
        className="mt-1 size-4 accent-[var(--sc-accent,#4F46E5)]"
        checked={!!prefs?.[key]}
        disabled={!prefs}
        onChange={(e) => void save({ [key]: e.target.checked })}
        data-testid={`pref-${key}`}
      />
      <span>
        <span className="block text-label font-semibold">{title}</span>
        <span className="block text-meta text-text-muted">{sub}</span>
      </span>
    </label>
  );
  return (
    <Card icon={<Settings2 />} title="Playing with others" id="arena-prefs">
      <div className="flex items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2">
        <PlayerFace avatar={me.avatar} name={me.name} size={44} />
        <div className="min-w-0">
          <div className="truncate text-label font-semibold">{me.name}</div>
          <div className="text-meta text-text-muted">
            This is all a player you don’t know sees, with your results in games.
          </div>
        </div>
      </div>
      {row(
        'available',
        'Available to play',
        'Players can challenge you, and we tell you when somebody waits for an opponent.',
      )}
      {row(
        'hidden',
        'Appear offline in games',
        'You are not on the list of online players and nobody can challenge you. You can still look for an opponent.',
      )}
      {row('showPhoto', 'Show my photo', 'Players you don’t know see your photo, not your avatar.')}
      {row(
        'watchable',
        'Others may watch my matches',
        'Only matches with players from anywhere, and only when everybody in them allows it.',
      )}
      {row('matchNudges', 'Tell me when players are waiting', 'At most once a day.')}
      <label className="flex flex-wrap items-center gap-2 text-label font-semibold">
        Who may challenge or invite me
        <select
          value={prefs?.invites ?? 'everyone'}
          disabled={!prefs}
          onChange={(e) => void save({ invites: e.target.value as GamePrefs['invites'] })}
          className="h-9 rounded-lg border border-border bg-surface px-2 font-normal"
          data-testid="pref-invites"
        >
          <option value="everyone">Everyone</option>
          <option value="connections">Only my connections</option>
          <option value="nobody">Nobody</option>
        </select>
      </label>
    </Card>
  );
}
