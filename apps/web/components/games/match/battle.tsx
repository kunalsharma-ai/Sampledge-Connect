'use client';
/**
 * Battle Rooms on the screen (docs/multiplayer.md → Battle Rooms): Quick battle, the open rooms
 * with their free places, the lobby where three to eight players or two teams get together, and
 * the roulette. Who is in, ready or away and when it begins is always the server's word.
 */
import * as React from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Crown,
  DoorOpen,
  Dices,
  Hourglass,
  Play,
  Swords,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  anyGameById,
  battleGame,
  BATTLE_SIZES,
  roomGame,
  DIFFICULTY_LABELS,
  hubGameTitle,
  sectionOfGame,
  teamGame,
  type ArenaRoom,
  type HubGame,
  type OnlinePlayer,
  type QuickBattleRequest,
  type RoomView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { GamePicker, MATCH_GAMES, useFinder, type Section } from './finder';
import { useOnlinePlayers } from './online';
import { PlayerFace } from './player-face';
import './match.css';

type Size = NonNullable<QuickBattleRequest['size']>;
const KINDS: { size: Size; teams: boolean; label: string; sub: string }[] = [
  { size: 3, teams: false, label: '3 players', sub: 'Everybody for themselves' },
  { size: 4, teams: false, label: '4 players', sub: 'Everybody for themselves' },
  { size: 4, teams: true, label: '2 vs 2', sub: 'Two teams' },
  { size: 6, teams: false, label: '6 players', sub: 'Everybody for themselves' },
  { size: 6, teams: true, label: '3 vs 3', sub: 'Two teams' },
  { size: 8, teams: false, label: '8 players', sub: 'Everybody for themselves' },
];
/** The games of a section this many can play. */
export const battleGames = (section: Section, size: number, teams: boolean): HubGame[] =>
  MATCH_GAMES[section].filter(
    (g) => (teams ? teamGame(g) : battleGame(g)) && g.players.max >= size,
  );
export const roomModeLabel = (r: { mode: string; max: number }) =>
  r.mode === 'teams' ? `${r.max / 2} vs ${r.max / 2}` : `${r.max} players`;

/** This many seconds until `at` on the server's clock, counted here. */
function useLeft(at: number | null | undefined, now: () => number): number | null {
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    if (!at) return;
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [at]);
  return at ? Math.max(0, Math.ceil((at - now()) / 1000)) : null;
}

// ---------------------------------------------------------------- open rooms

/** A room others can join: who is in it and how many places are free. */
export function OpenRoomRow({
  room: r,
  now,
  busy,
  onJoin,
}: {
  room: ArenaRoom;
  now: () => number;
  busy: boolean;
  onJoin: () => void;
}) {
  const left = useLeft(r.status === 'lobby' ? r.startAt : null, now);
  const free = r.max - r.players;
  return (
    <li
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-bg px-3 py-2.5"
      data-testid="open-room"
    >
      <span className="text-3xl" aria-hidden>
        {anyGameById(r.game)?.emoji}
      </span>
      <div className="min-w-0 flex-1 basis-32">
        <div className="truncate text-label font-semibold">{hubGameTitle(r.game)}</div>
        <div className="truncate text-meta text-text-muted">
          {roomModeLabel(r)} · by {r.host.name}
        </div>
      </div>
      <div className="flex items-center gap-1" aria-label={`${r.players} of ${r.max} players`}>
        {r.faces.map((f, i) => (
          <PlayerFace key={i} avatar={f.avatar} name={f.name} size={30} />
        ))}
        {Array.from({ length: Math.max(0, Math.min(free, 8 - r.faces.length)) }, (_, i) => (
          <span
            key={`free-${i}`}
            className="size-[30px] rounded-full border-2 border-dashed border-text-subtle"
            aria-hidden
          />
        ))}
      </div>
      {r.status === 'lobby' && free > 0 ? (
        <Button size="sm" disabled={busy} onClick={onJoin} data-testid="open-room-join">
          Join{left !== null ? ` · ${left}s` : ''}
        </Button>
      ) : (
        <span
          className={cn(
            'rounded-full px-2.5 py-1 text-meta font-semibold',
            r.status === 'active'
              ? 'bg-emerald-500/15 text-success'
              : 'bg-surface-raised text-text-muted',
          )}
        >
          {r.status === 'active' ? 'Playing' : 'Full'}
        </span>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- Quick battle

/** How many, which game, go: the server finds a free place or opens a room that fills up. */
export function BattleSetup({
  section,
  rooms,
  now,
  onClose,
}: {
  section: Section;
  rooms: ArenaRoom[];
  now: () => number;
  onClose: () => void;
}) {
  const finder = useFinder();
  const [kind, setKind] = React.useState(1);
  const [game, setGame] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const k = KINDS[kind]!;
  const kinds = KINDS.map((x, i) => ({ ...x, i })).filter(
    (x) => battleGames(section, x.size, x.teams).length,
  );
  const games = battleGames(section, k.size, k.teams);
  const g = game ? games.find((x) => x.id === game) : undefined;
  const waiting = rooms.filter(
    (r) => r.status === 'lobby' && r.mode !== 'two' && r.players < r.max,
  );
  const go = async (what: () => Promise<boolean> | undefined) => {
    setBusy(true);
    const ok = await what();
    setBusy(false);
    if (ok) onClose();
  };
  if (picking)
    return (
      <GamePicker
        section={section}
        title={`Which game for ${k.label}?`}
        games={games}
        anyHint="We put you where players are waiting"
        onClose={() => setPicking(false)}
        onPick={(id) => {
          setGame(id);
          setPicking(false);
        }}
      />
    );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Battle room" className="w-[min(600px,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4" data-testid="battle-setup">
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Players"
          >
            {kinds.map((x) => (
              <button
                key={x.label}
                type="button"
                role="radio"
                aria-checked={x.i === kind}
                onClick={() => setKind(x.i)}
                className={cn(
                  'rounded-2xl border-2 px-3 py-2.5 text-left transition',
                  x.i === kind
                    ? 'border-accent bg-accent-soft shadow'
                    : 'border-border hover:border-accent',
                )}
                data-testid={`battle-${x.size}${x.teams ? '-teams' : ''}`}
              >
                <span className="block text-title font-black">{x.label}</span>
                <span className="block text-meta text-text-muted">{x.sub}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-left hover:border-accent"
            data-testid="battle-game"
          >
            <span className="text-3xl">{g?.emoji ?? '🎲'}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold">
                {g?.title ?? 'Any game'}
              </span>
              <span className="block text-meta text-text-muted">Tap to choose a game</span>
            </span>
            <ChevronDown className="size-4" />
          </button>
          <Button
            size="lg"
            loading={busy}
            disabled={busy || !finder}
            onClick={() =>
              void go(() =>
                finder?.battle({
                  game: g?.id ?? null,
                  size: k.size,
                  teams: k.teams,
                  section,
                }),
              )
            }
            data-testid="battle-go"
          >
            <Swords /> Quick battle
          </Button>
          <p className="text-center text-meta text-text-muted">
            Free places fill up with real players by themselves, and the match starts on its own.
          </p>
          {waiting.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-label font-bold">Or join a room that is waiting</h3>
              <ul className="flex flex-col gap-2">
                {waiting.slice(0, 4).map((r) => (
                  <OpenRoomRow
                    key={r.roomId}
                    room={r}
                    now={now}
                    busy={busy}
                    onJoin={() => void go(() => finder?.join({ roomId: r.roomId }))}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- the lobby

type Act = (
  b: {
    action: 'ready' | 'unready' | 'team' | 'remove' | 'start' | 'tick';
    userId?: string;
    team?: number;
    version?: undefined;
  },
  quiet?: boolean,
) => Promise<RoomView | null>;

const TEAM_LOOK = [
  { ring: 'border-teal-500', soft: 'bg-teal-500/10', text: 'text-teal-700 dark:text-teal-300' },
  {
    ring: 'border-orange-500',
    soft: 'bg-orange-500/10',
    text: 'text-orange-700 dark:text-orange-300',
  },
];

/** Who is here, who is ready and when it begins. */
export function BattleLobby({
  room,
  me,
  game,
  busy,
  act,
  now,
  code,
  onExit,
  onOpenRoom,
}: {
  room: RoomView;
  me: string;
  game: HubGame;
  busy: boolean;
  act: Act;
  now: () => number;
  code: React.ReactNode;
  onExit: () => void;
  onOpenRoom: (roomId: string) => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const b = room.battle!;
  const joined = room.members.filter((m) => m.status === 'joined');
  const mine = joined.find((m) => m.userId === me);
  const host = room.hostId === me;
  const teams = room.mode === 'teams';
  const ready = b.ready.includes(me);
  const left = useLeft(b.startAt, now);
  const free = Math.max(0, room.max - joined.length);
  // Others act at the same time: what you press counts for the room as it is then.
  const press = (x: Parameters<Act>[0], quiet?: boolean) =>
    act({ ...x, version: undefined }, quiet);
  const pressRef = React.useRef(press);
  pressRef.current = press;
  React.useEffect(() => {
    if (!b.startAt) return;
    const id = setTimeout(
      () => void pressRef.current({ action: 'tick' }, true),
      Math.max(0, b.startAt - now()) + 150,
    );
    return () => clearTimeout(id);
  }, [b.startAt, now]);

  if (!mine)
    return (
      <div
        className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface-raised p-8 text-center"
        data-testid="battle-out"
      >
        <div className="text-5xl">{game.emoji}</div>
        <div className="text-title font-semibold">You are not in this room any more</div>
        <p className="text-body text-text-muted">
          A place is given back when somebody is away for a while.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {room.match?.listed && free ? (
            <Button
              onClick={() =>
                void api.match
                  .join({ roomId: room.roomId })
                  .then((r) => onOpenRoom(r.roomId))
                  .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }))
              }
            >
              Join again
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onExit}>
            Back
          </Button>
        </div>
      </div>
    );

  const sizes = room.teamNames.map((_, t) => joined.filter((m) => (m.team ?? 0) === t).length);
  const enough = joined.length >= Math.max(2, room.min);
  const even = !teams || new Set(sizes).size <= 1;
  const status =
    left !== null
      ? free
        ? `Starts in ${left} seconds with those who are here`
        : 'Everybody is here!'
      : !enough
        ? free === 1
          ? 'One more player is needed'
          : 'Waiting for more players'
        : !even
          ? 'Both teams need the same number of players'
          : free
            ? `${free} place${free === 1 ? '' : 's'} free. It starts as soon as everybody is ready`
            : 'It starts as soon as everybody is ready';

  const seat = (m: (typeof joined)[number]) => {
    const p = room.match?.players[m.userId];
    const on = m.kind === 'computer' || b.ready.includes(m.userId);
    const name = m.userId === me ? 'You' : (m.name ?? p?.name ?? 'Player');
    return (
      <li
        key={m.userId}
        className={cn(
          'sc-pop-in relative flex min-w-0 flex-col items-center gap-1 rounded-2xl border-2 bg-surface-raised px-2 pb-3 pt-4 text-center transition',
          on ? 'border-emerald-500' : 'border-border',
          m.away && 'opacity-60',
        )}
        data-testid="battle-seat"
        data-ready={on}
      >
        <span className="relative">
          <PlayerFace
            avatar={p?.avatar ?? { emoji: '🎮', from: '#189060', to: '#C4693D' }}
            name={name}
            size={60}
          />
          {on ? (
            <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-emerald-600 text-white ring-2 ring-surface-raised">
              <Check className="size-3.5" />
            </span>
          ) : null}
        </span>
        <span className="flex w-full items-center justify-center gap-1 text-label font-bold">
          {m.userId === room.hostId ? (
            <Crown className="size-4 shrink-0 text-warning" aria-label="Host" />
          ) : null}
          <span className="truncate">{name}</span>
        </span>
        <span className={cn('text-meta font-semibold', on ? 'text-success' : 'text-text-muted')}>
          {m.away ? 'Reconnecting…' : on ? 'Ready' : 'Not ready yet'}
        </span>
        {host && m.userId !== me ? (
          <button
            type="button"
            className="absolute right-1 top-1 grid size-8 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
            aria-label={`Remove ${name}`}
            title="Remove from this room"
            disabled={busy}
            onClick={() => void press({ action: 'remove', userId: m.userId })}
          >
            <UserMinus className="size-4" />
          </button>
        ) : null}
      </li>
    );
  };
  const empty = (key: string, team?: number) => (
    <li key={key} className="flex min-w-0">
      {team !== undefined && (mine.team ?? 0) !== team ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void press({ action: 'team', userId: me, team })}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent px-2 py-4 text-label font-semibold text-accent transition hover:bg-accent-soft"
          data-testid="battle-switch"
        >
          <ArrowRight className={cn('size-6', team === 0 && 'rotate-180')} />
          Play here
        </button>
      ) : (
        <span className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-2 py-4 text-meta text-text-muted">
          <span className="sc-battle-free size-[60px] rounded-full border-2 border-dashed border-text-subtle" />
          Free place
        </span>
      )}
    </li>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="battle-lobby">
      <section className="sc-match-stage flex items-center gap-4 rounded-3xl p-4 sm:p-5 text-white shadow-lg">
        <div className="min-w-0 flex-1">
          <div className="text-heading font-black">
            {teams ? `${room.max / 2} vs ${room.max / 2}` : `${room.max} players`}
          </div>
          <div className="text-body opacity-95" role="status" aria-live="polite">
            {status}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-meta font-semibold">
            <span className="flex items-center gap-1.5 rounded-full bg-black/20 px-3 py-1">
              <Users className="size-4" />
              <span data-testid="battle-count">
                {joined.length} of {room.max} here
              </span>
            </span>
            {room.settings.difficulty && game.difficulty ? (
              <span className="rounded-full bg-black/20 px-3 py-1">
                {DIFFICULTY_LABELS[room.settings.difficulty as keyof typeof DIFFICULTY_LABELS]}
              </span>
            ) : null}
            {b.fill && free ? (
              <span className="rounded-full bg-black/20 px-3 py-1">
                Free places fill up by themselves
              </span>
            ) : null}
          </div>
        </div>
        {left !== null ? (
          <span
            key={left <= 5 ? left : 'wait'}
            className={cn(
              'grid size-16 shrink-0 sm:size-20 place-items-center rounded-full bg-white/20 text-h1 sm:text-display font-black tabular-nums',
              left <= 5 && 'sc-game-count',
            )}
            role="timer"
            aria-label={`${left} seconds until it starts`}
            data-testid="battle-clock"
          >
            {left}
          </span>
        ) : (
          <span className="grid size-16 shrink-0 sm:size-20 place-items-center rounded-full bg-white/15">
            <Hourglass className="size-8" aria-hidden />
          </span>
        )}
      </section>
      <div className="flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap">
        <Button
          size="lg"
          variant={ready ? 'secondary' : 'primary'}
          disabled={busy}
          onClick={() => void press({ action: ready ? 'unready' : 'ready' })}
          aria-pressed={ready}
          data-testid="battle-ready"
        >
          <Check /> {ready ? 'You are ready · undo' : 'I’m ready'}
        </Button>
        {host && enough && even ? (
          <Button
            size="lg"
            variant={ready ? 'primary' : 'secondary'}
            disabled={busy}
            onClick={() => void press({ action: 'start' })}
            data-testid="battle-start"
          >
            <Play /> Start now
          </Button>
        ) : null}
      </div>
      {teams ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          {room.teamNames.slice(0, 2).map((t, i) => (
            <React.Fragment key={t}>
              {i ? (
                <span className="text-heading font-black text-text-muted" aria-hidden>
                  VS
                </span>
              ) : null}
              <section
                className={cn(
                  'flex min-w-0 flex-col gap-2 self-stretch rounded-3xl border-2 p-2 sm:p-3',
                  TEAM_LOOK[i]!.ring,
                  TEAM_LOOK[i]!.soft,
                )}
              >
                <h3 className={cn('text-center text-title font-black', TEAM_LOOK[i]!.text)}>{t}</h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {joined.filter((m) => (m.team ?? 0) === i).map(seat)}
                  {Array.from({ length: Math.max(0, room.max / 2 - sizes[i]!) }, (_, x) =>
                    empty(`free-${i}-${x}`, i),
                  )}
                </ul>
              </section>
            </React.Fragment>
          ))}
        </div>
      ) : (
        <ul
          className={cn(
            'grid grid-cols-2 gap-3',
            room.max === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4',
          )}
        >
          {joined.map(seat)}
          {Array.from({ length: free }, (_, x) => empty(`free-${x}`))}
        </ul>
      )}
      {host &&
      !b.fill &&
      free &&
      room.match?.source === 'code' &&
      roomGame(game, true) &&
      BATTLE_SIZES.some((x) => x === room.max) ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-raised px-4 py-3">
          <p className="min-w-0 flex-1 basis-48 text-label text-text-muted">
            {free} place{free === 1 ? '' : 's'} still free. Real players who look for a battle can
            take {free === 1 ? 'it' : 'them'}.
          </p>
          <Button
            variant="secondary"
            onClick={() =>
              void api.match
                .fill(room.roomId)
                .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }))
            }
            data-testid="battle-fill"
          >
            <Users /> Let others in
          </Button>
        </div>
      ) : null}
      {code}
    </div>
  );
}

// ---------------------------------------------------------------- roulette

const CELL = 84;
const SPIN_MS = 2_600;
/** One row that runs past and stops at `stop`. */
function Reel({
  items,
  stop,
  spin,
  label,
}: {
  items: React.ReactNode[];
  stop: number;
  /** Counts the spins; 0: not yet. */
  spin: number;
  label: string;
}) {
  const n = items.length;
  const rounds = Math.max(4, Math.ceil(24 / n));
  const row = Array.from({ length: (rounds + 1) * n + 6 }, (_, i) => items[i % n]);
  const [at, setAt] = React.useState({ x: n + stop, go: false });
  React.useEffect(() => {
    if (!spin) return;
    // Another round: from the same picture, so there is always something on both sides.
    setAt((a) => ({ x: n + (a.x % n), go: false }));
    const id = setTimeout(() => setAt({ x: rounds * n + stop, go: true }), 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin]);
  return (
    <div
      className="relative h-24 w-full overflow-hidden rounded-2xl bg-black/25"
      aria-label={label}
    >
      <div
        className="absolute left-1/2 top-0 flex h-full items-center"
        style={{
          transform: `translateX(${-(at.x + 0.5) * CELL}px)`,
          transition: at.go ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.75, 0.1, 1)` : 'none',
        }}
        aria-hidden
      >
        {row.map((x, i) => (
          <span key={i} className="grid shrink-0 place-items-center" style={{ width: CELL }}>
            {x}
          </span>
        ))}
      </div>
      <span
        className="pointer-events-none absolute inset-y-1 left-1/2 -translate-x-1/2 rounded-2xl border-4 border-[#FACC15]"
        style={{ width: CELL }}
        aria-hidden
      />
    </div>
  );
}

/** Spin: somebody who is free right now, and a game. One more press asks them. */
export function RouletteDialog({ section, onClose }: { section: Section; onClose: () => void }) {
  const finder = useFinder();
  const { list } = useOnlinePlayers(section);
  const [spun, setSpun] = React.useState<{
    n: number;
    people: OnlinePlayer[];
    who: number;
    game: number;
  } | null>(null);
  const [turning, setTurning] = React.useState(false);
  const games = MATCH_GAMES[section];
  const free = (list?.players ?? []).filter((p) => p.open);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const pick = (n: number) => Math.floor(Math.random() * n);
  const spin = () => {
    // The list may change while it turns, so this spin keeps its own.
    const people = free;
    let who = pick(people.length);
    const last = spun?.people[spun.who]?.key;
    if (people.length > 1 && people[who]?.key === last) who = (who + 1) % people.length;
    setSpun({ n: (spun?.n ?? 0) + 1, people, who, game: pick(games.length) });
    setTurning(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTurning(false), SPIN_MS + 100);
  };
  const people = spun?.people ?? free;
  const p = spun && !turning ? spun.people[spun.who] : undefined;
  const g = spun && !turning ? games[spun.game] : undefined;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Challenge roulette" className="max-w-lg" bodyClassName="p-0">
        <div
          className="sc-match-stage flex flex-col items-center gap-4 rounded-2xl px-5 pb-6 pt-6 text-center text-white"
          data-testid="roulette"
        >
          {people.length ? (
            <>
              <Reel
                key={spun ? 'spun' : `new-${people.length}`}
                items={people.map((x) => (
                  <PlayerFace key={x.key} avatar={x.avatar} name={x.name} size={60} />
                ))}
                stop={spun?.who ?? 0}
                spin={spun?.n ?? 0}
                label="Players"
              />
              <Reel
                items={games.map((x) => (
                  <span key={x.id} className="text-5xl">
                    {x.emoji}
                  </span>
                ))}
                stop={spun?.game ?? 0}
                spin={spun?.n ?? 0}
                label="Games"
              />
              <div className="min-h-14" role="status" aria-live="polite">
                {p && g ? (
                  <>
                    <div className="text-title font-black">{p.name}</div>
                    <div className="text-body">
                      {g.emoji} {g.title}
                    </div>
                  </>
                ) : (
                  <div className="text-body font-semibold">
                    {turning
                      ? 'Who will it be?'
                      : `${people.length} player${people.length === 1 ? ' is' : 's are'} free. Spin for a player and a game!`}
                  </div>
                )}
              </div>
              <div className="flex w-full flex-col justify-center gap-2 sm:flex-row">
                {p && g ? (
                  <Button
                    size="lg"
                    className="bg-white text-[#05784E] hover:bg-white/90"
                    onClick={() => {
                      onClose();
                      void finder?.ask(p, g.id);
                    }}
                    data-testid="roulette-ask"
                  >
                    <Swords /> Challenge
                  </Button>
                ) : null}
                <Button
                  size="lg"
                  variant={p ? 'ghost' : 'primary'}
                  className={
                    p
                      ? 'border border-white/40 text-white hover:bg-white/15 hover:text-white'
                      : 'bg-white text-[#05784E] hover:bg-white/90'
                  }
                  disabled={turning || (!!spun && !free.length)}
                  onClick={spin}
                  data-testid="roulette-spin"
                >
                  <Dices /> {spun ? 'Spin again' : 'Spin'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="sc-match-radar" aria-hidden>
                <span />
                <span />
                <b>🎯</b>
              </div>
              <div className="text-body font-semibold">
                {list
                  ? 'Nobody is free at this moment. We can wait for the next player and pick the game by chance.'
                  : 'Looking who is free…'}
              </div>
              {list ? (
                <Button
                  size="lg"
                  className="bg-white text-[#05784E] hover:bg-white/90"
                  onClick={() => {
                    onClose();
                    void finder?.find({ game: null, section, roulette: true });
                  }}
                  data-testid="roulette-wait"
                >
                  <Dices /> Wait for the next player
                </Button>
              ) : null}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- back into a game

/** You are still in a game, here or on another device. */
export function ResumeBar({ section }: { section: Section }) {
  const finder = useFinder();
  const reload = finder?.reload;
  React.useEffect(() => {
    void reload?.();
  }, [reload]);
  const r = finder?.state?.resume;
  if (!r || finder?.looking || sectionOfGame(r.game) !== section) return null;
  return (
    <div
      className="sc-game-row flex flex-wrap items-center gap-3 rounded-2xl border-2 border-warning bg-surface-raised px-4 py-3 shadow"
      role="status"
      data-testid="match-resume"
    >
      <span className="text-3xl">{anyGameById(r.game)?.emoji}</span>
      <div className="min-w-0 flex-1 basis-40">
        <div className="text-label font-bold">
          {r.status === 'active' ? 'Your match is still running' : 'Your room is still waiting'}
        </div>
        <div className="text-meta text-text-muted">{hubGameTitle(r.game)}</div>
      </div>
      <Button onClick={() => finder?.openRoom(r.roomId, r.game)} data-testid="match-resume-go">
        <DoorOpen /> Go back
      </Button>
    </div>
  );
}
