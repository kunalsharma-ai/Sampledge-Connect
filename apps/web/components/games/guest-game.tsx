'use client';
/**
 * `/g/<token>`: a game for someone without an account (docs/game-guests.md). They pick a name,
 * wait for the host (or practise against the computer), play, chat and stay for the rematch.
 * The page knows one room and asks for it every second or two.
 */
import * as React from 'react';
import { Bot, DoorOpen, Play } from 'lucide-react';
import {
  HUB_GAME_BY_ID,
  ROOM_RULES,
  anyGameById,
  botMove,
  botWait,
  botSeat,
  roomScene,
  seededRandom,
  soloRules,
  type GuestInvite,
  type GuestJoined,
  type GuestRoomView,
  type RoomActionRequest,
  type RoomView,
  type VersusState,
} from '@sampledge/contracts';
import { Avatar, Button, Input, cn, useToast, LogoSpinner } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useServerNow } from '@/lib/games-hub';
import { useGameMuted } from '@/lib/shortcuts';
import { ArenaRunPanel } from './arena-run';
import { Confetti } from './celebrate';
import { GameTable, isClassic, playerEntry, useRoomNews } from './game-table';
import { GuideButton } from './game-guide';
import { Prize } from './game-art';
import { GuestChat } from './guest-link';
import { useFullView } from './play-view';
import { playTune } from './scene-sound';

const words = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';
const gone = (e: unknown) => e instanceof ApiFailure && (e.status === 403 || e.status === 404);

export function GuestGame({ token }: { token: string }) {
  const roomId = token.split('.')[0]!;
  const store = `sc.game-guest.${roomId}`;
  const [key, setKey] = React.useState<string | null>(null);
  const [room, setRoom] = React.useState<GuestRoomView | null>(null);
  const [invite, setInvite] = React.useState<GuestInvite | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [checked, setChecked] = React.useState(false);

  // Back on this page (a refresh, or the phone woke up): straight to your seat.
  React.useEffect(() => {
    let live = true;
    void (async () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(store);
      } catch {
        // private mode
      }
      if (saved) {
        const r = await apiRequest<GuestRoomView>('GET', `/v1/game-guest/play/${saved}`).catch(
          () => null,
        );
        if (r && live) {
          setKey(saved);
          setRoom(r);
          setChecked(true);
          return;
        }
      }
      await apiRequest<GuestInvite>('GET', `/v1/game-guest/${encodeURIComponent(token)}`).then(
        (i) => live && setInvite(i),
        (e) =>
          live && setError(gone(e) ? words(e) : 'Can’t reach the game. Check your connection.'),
      );
      if (live) setChecked(true);
    })();
    return () => {
      live = false;
    };
  }, [token, store]);

  const enter = (j: GuestJoined) => {
    try {
      localStorage.setItem(store, j.key);
    } catch {
      // private mode: the seat lasts until the page closes
    }
    setKey(j.key);
    setRoom(j.room);
  };
  const leave = () => {
    try {
      localStorage.removeItem(store);
    } catch {
      // private mode
    }
    setKey(null);
    setRoom(null);
    setError('You left the game. Open the link again to come back in.');
  };

  return (
    <main className="min-h-dvh bg-bg text-text">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="text-title font-bold">SampConnect</span>
        <span className="text-meta text-text-muted">Playing as a guest</span>
      </header>
      {error ? (
        <Card emoji="🔗" title="This game isn’t open">
          <p>{error}</p>
          <p>Ask the person who invited you for a new link.</p>
        </Card>
      ) : key && room ? (
        <GuestRoom
          keyOf={key}
          first={room}
          onNext={(k, r) => enter({ key: k, room: r })}
          onLeft={leave}
        />
      ) : invite ? (
        <Welcome token={token} invite={invite} onIn={enter} />
      ) : checked ? null : (
        <div className="p-16 text-center text-text-muted">Opening the game…</div>
      )}
    </main>
  );
}

function Card({
  emoji,
  title,
  children,
}: {
  emoji: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-3 mt-8 flex max-w-md sm:mx-auto flex-col items-center gap-3 rounded-3xl border border-border bg-surface p-8 text-center text-body text-text-muted shadow-lg">
      <div className="text-6xl">{emoji}</div>
      <h1 className="text-heading font-bold text-text">{title}</h1>
      {children}
    </div>
  );
}

function Welcome({
  token,
  invite,
  onIn,
}: {
  token: string;
  invite: GuestInvite;
  onIn: (j: GuestJoined) => void;
}) {
  const game = anyGameById(invite.game);
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!game) return null;
  if (invite.state !== 'open')
    return (
      <Card
        emoji={game.emoji}
        title={
          invite.state === 'full'
            ? 'This game is full'
            : invite.state === 'started'
              ? 'This game has already started'
              : 'This game is over'
        }
      >
        <p>Ask {invite.hostName} to start another one.</p>
      </Card>
    );
  return (
    <form
      className="mx-3 mt-6 flex max-w-md flex-col gap-4 overflow-hidden sm:mx-auto rounded-3xl border border-border bg-surface shadow-xl"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        apiRequest<GuestJoined>('POST', `/v1/game-guest/${encodeURIComponent(token)}/join`, {
          body: { name },
        })
          .then(onIn)
          .catch((err) => {
            setError(words(err));
            setBusy(false);
          });
      }}
      data-testid="guest-welcome"
    >
      <div
        className="p-8 text-center text-white"
        style={{ background: `linear-gradient(135deg, ${game.colors[0]}, ${game.colors[1]})` }}
      >
        <div className="text-7xl">{game.emoji}</div>
        <h1 className="mt-3 text-heading font-bold">{invite.hostName} invited you to play</h1>
        <div className="text-title font-semibold opacity-95">{game.title}</div>
      </div>
      <div className="flex flex-col gap-3 px-6 pb-6">
        <p className="text-body text-text-muted">{game.blurb}</p>
        <label className="text-label font-semibold" htmlFor="guest-name">
          Your name in the game
        </label>
        <Input
          id="guest-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          minLength={3}
          maxLength={20}
          autoComplete="nickname"
          autoFocus
          required
        />
        {error ? (
          <p className="text-meta text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" loading={busy} disabled={name.trim().length < 3}>
          <Play /> Join the game
        </Button>
        <p className="text-meta text-text-subtle">
          {invite.joined} of {invite.max} are in. Other players see this name and your messages. You
          don’t need an account, and this link only opens this game.
        </p>
      </div>
    </form>
  );
}

function GuestRoom({
  keyOf,
  first,
  onNext,
  onLeft,
}: {
  keyOf: string;
  first: GuestRoomView;
  onNext: (key: string, room: GuestRoomView) => void;
  onLeft: () => void;
}) {
  const { toast } = useToast();
  const [room, setRoom] = React.useState(first);
  const [out, setOut] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [local, setLocal] = React.useState<Record<string, unknown>>({});
  const [practise, setPractise] = React.useState(false);
  const view = useFullView('page');
  const [muted] = useGameMuted();
  const mark = React.useRef('');
  const path = `/v1/game-guest/play/${keyOf}`;
  const now = useServerNow(room.serverNow);
  React.useEffect(() => setRoom(first), [first]);
  const take = React.useCallback((r: GuestRoomView) => {
    mark.current = r.mark;
    setRoom((cur) => (r.roomId !== cur.roomId || r.version >= cur.version ? r : cur));
  }, []);

  // Ask often while playing, less in the waiting room or when the page is hidden.
  const calm = room.status !== 'active';
  React.useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const r = await apiRequest<GuestRoomView | { same: true; mark: string }>(
          'GET',
          `${path}?known=${encodeURIComponent(mark.current)}`,
        );
        if (!live) return;
        if ('same' in r) mark.current = r.mark;
        else take(r);
      } catch (e) {
        if (live && gone(e)) return setOut(words(e));
      }
      if (live) timer = setTimeout(ask, document.hidden ? 8000 : calm ? 2500 : 1200);
    };
    timer = setTimeout(ask, 600);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, calm, take]);

  // The rematch: your key fits the next room too.
  const next = room.nextRoomId;
  React.useEffect(() => {
    if (!next) return;
    const k = [next, ...keyOf.split('.').slice(1)].join('.');
    void apiRequest<GuestRoomView>('GET', `/v1/game-guest/play/${k}`).then(
      (r) => {
        toast({ title: '🔁 Rematch!', tone: 'success' });
        onNext(k, r);
      },
      () => undefined,
    );
  }, [next, keyOf, onNext, toast]);

  useRoomNews(room, room.me);
  // The game starts while you're on another tab: the title says so, with a chime.
  const active = room.status === 'active';
  const was = React.useRef(active);
  React.useEffect(() => {
    if (active && !was.current) {
      setPractise(false);
      if (!muted) playTune([{ hz: 523, ms: 120 }, { hz: 659, ms: 120 }, { hz: 784, ms: 220 }]); // prettier-ignore
    }
    was.current = active;
  }, [active, muted]);
  const game = anyGameById(room.game)!;
  const myTurn = active && room.toMove.includes(room.me);
  React.useEffect(() => {
    document.title = myTurn ? `● Your turn · ${game.title}` : `${game.title} · SampConnect`;
  }, [myTurn, game.title]);
  React.useEffect(() => setLocal({}), [room.version]);

  const act = React.useCallback(
    async (body: RoomActionRequest, quiet = false): Promise<RoomView | null> => {
      setBusy(true);
      try {
        const r = await apiRequest<GuestRoomView>('POST', `${path}/actions`, {
          body: { version: body.action === 'move' ? room.version : undefined, ...body },
        });
        take(r);
        return r;
      } catch (e) {
        if (gone(e)) setOut(words(e));
        else if (!quiet) toast({ title: words(e), tone: 'danger' });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [path, room.version, take, toast],
  );
  // Timers and the computers' moves: ask the server to move on (it checks the time).
  const due = active ? room.deadlineAt : null;
  React.useEffect(() => {
    if (!due) return;
    const id = setTimeout(
      () => void act({ action: 'tick' }, true),
      Math.max(200, due - now() + 400),
    );
    return () => clearTimeout(id);
  }, [due, room.version, act, now]);

  if (out)
    return (
      <Card emoji="👋" title="You’re out of this game">
        <p>{out}</p>
      </Card>
    );

  const people = room.members.filter((m) => m.status === 'joined');
  const label = (u: string) => (u === room.me ? 'You' : (room.names[u] ?? 'Player'));
  const directory = new Map(
    Object.entries(room.names).map(([u, n]) => [u, playerEntry(u, u === room.me ? 'You' : n)]),
  );
  const names = room.seats.map(label);
  const sc =
    room.board === null || isClassic(room.kind)
      ? null
      : roomScene(room, { now: now(), names, local, me: room.me });
  const onMove = (move: unknown) => {
    const l = (move as { __local?: Record<string, unknown> } | null)?.__local;
    if (l) return setLocal(l);
    void act({ action: 'move', move });
  };
  const won = !!room.result?.winners.includes(room.me);
  const canPractise = !!HUB_GAME_BY_ID[room.game]?.modes.includes('computer');
  return (
    <div
      {...view.surfaceProps}
      className={cn(
        'mx-auto flex max-w-4xl flex-col gap-4 p-3 sm:p-4',
        view.surfaceProps.className,
      )}
      data-testid="guest-room"
    >
      <div
        className="flex items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-md in-data-play-full:sticky in-data-play-full:top-0 in-data-play-full:z-30 in-data-play-full:py-1.5"
        style={{ background: `linear-gradient(120deg, ${game.colors[0]}, ${game.colors[1]})` }}
      >
        <span className="text-3xl">{game.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold">{game.title}</div>
          <div className="text-meta opacity-90">
            {room.status === 'lobby'
              ? 'Waiting for the host to start'
              : active
                ? myTurn
                  ? 'Your turn'
                  : 'Playing'
                : 'Game over'}
          </div>
        </div>
        {view.button}
        {room.status === 'lobby' || active ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-white hover:bg-white/20 hover:text-white"
            onClick={() => void act({ action: 'leave' }).then(onLeft)}
          >
            <DoorOpen /> Leave
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {(room.seats.length ? room.seats : people.map((m) => m.userId)).map((u) => {
          const m = room.members.find((x) => x.userId === u);
          return (
            <div
              key={u}
              className={cn(
                'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label font-medium',
                active && room.toMove.includes(u)
                  ? 'border-accent bg-accent-soft'
                  : 'border-border bg-surface-raised',
                m?.status !== 'joined' && 'opacity-50',
              )}
            >
              {m?.kind === 'computer' ? (
                <Bot className="size-5 text-accent" />
              ) : (
                <Avatar size="xs" name={(room.names[u] ?? 'Player').replace(' (guest)', '')} />
              )}
              {label(u)}
              {u === room.hostId ? <span className="text-meta text-accent">Host</span> : null}
              {m?.away && m.kind !== 'computer' && u !== room.me ? (
                <span className="text-meta text-warning">away</span>
              ) : null}
              {room.result?.winners.includes(u) ? '👑' : ''}
            </div>
          );
        })}
      </div>
      {room.status === 'lobby' ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-6 text-center">
          <LogoSpinner className="size-10" />
          <div className="text-title font-semibold">You’re in!</div>
          <p className="text-body text-text-muted">
            {people.length} of {room.max} players are here. The game opens by itself when{' '}
            {room.names[room.hostId]} starts it. Chat below while you wait.
          </p>
          {canPractise ? (
            <Button variant="secondary" onClick={() => setPractise((x) => !x)}>
              <Bot /> {practise ? 'Stop practising' : 'Practise against the computer'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {room.status === 'lobby' && practise ? <Practice game={room.game} /> : null}
      {room.status === 'finished' && room.result ? (
        <div className="relative flex flex-col items-center gap-2 overflow-hidden rounded-2xl border border-border bg-surface p-6 text-center">
          {won ? <Confetti /> : null}
          <Prize outcome={won ? 'win' : room.result.draw ? 'draw' : 'loss'} />
          <div className="relative text-heading font-bold">
            {room.result.draw
              ? 'It’s a draw'
              : won
                ? 'You won!'
                : `${room.result.winners.map(label).join(' & ') || 'Nobody'} won`}
          </div>
          <p className="text-text-muted">{room.result.reason}</p>
          <p className="text-meta text-text-subtle">
            Stay on this page: if they ask for a rematch, you’re in it.
          </p>
        </div>
      ) : null}
      {room.kind === 'arena' && active ? (
        <ArenaRunPanel room={room} act={act} accent={game.colors[0]} />
      ) : null}
      {room.board !== null ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-3 sm:p-4">
          <GameTable
            kind={room.kind}
            board={room.board}
            players={room.seats}
            names={names}
            me={room.me}
            seat={room.mySeat}
            toMove={room.toMove}
            done={!active}
            version={room.version}
            canPlay={active && !busy && room.mySeat !== null && (myTurn || !!sc)}
            onMove={onMove}
            directory={directory}
            scene={sc}
            now={now}
          />
        </div>
      ) : null}
      <GuestChat
        messages={room.guestChat}
        me={room.me}
        names={room.names}
        hint
        onSend={(text) =>
          apiRequest<GuestRoomView>('POST', `${path}/chat`, { body: { text } }).then(take)
        }
      />
      <details className="rounded-xl border border-border bg-surface-raised/50 p-3 text-body in-data-play-full:hidden">
        <summary className="cursor-pointer font-semibold">How to play</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
          {game.howTo.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
        <div className="mt-3">
          <GuideButton id={game.id} />
        </div>
      </details>
    </div>
  );
}

/** The same game against the computer while you wait. All on this device; nothing is scored. */
function Practice({ game }: { game: string }) {
  const rules = React.useMemo(() => soloRules(`vs:${game}`)!, [game]);
  const [seed, setSeed] = React.useState(() => Math.floor(Math.random() * 2 ** 31));
  const [s, setS] = React.useState(() => rules.create(seed, 'easy') as VersusState);
  const began = React.useRef(Date.now());
  const now = React.useCallback(() => Date.now() - began.current, []);
  // What only this screen knows: the square picked in Team Sudoku.
  const [local, setLocal] = React.useState<Record<string, unknown>>({});
  const done = rules.status(s).done;
  const play = React.useCallback(
    (a: object) =>
      setS((cur) => {
        try {
          return rules.apply(cur, { ...a, t: Math.max(now(), cur.lastT ?? 0) }) as VersusState;
        } catch {
          return cur; // not a legal move
        }
      }),
    [rules, now],
  );
  React.useEffect(() => {
    if (done || botSeat(s) === null) return;
    const id = setTimeout(
      () => {
        const m = botMove(s, seededRandom((seed ^ (s.moves * 2654435761)) >>> 0));
        if (m) play({ seat: m.seat, move: m.move });
      },
      botWait(s, seed, now()),
    );
    return () => clearTimeout(id);
  }, [s, seed, done, play, now]);
  // Games with a clock (Word chain, Scramble battle) go on by themselves.
  const flagAt = done ? null : (ROOM_RULES[s.kind]!.deadline?.(s.g as never) ?? null);
  React.useEffect(() => {
    if (flagAt === null) return;
    const id = setTimeout(() => play({ tick: true }), Math.max(0, flagAt - now()) + 30);
    return () => clearTimeout(id);
  }, [flagAt, s, play, now]);
  const r = ROOM_RULES[s.kind]!;
  const view = r.view(s.g as never, 0);
  const players = ['you', 'computer'];
  const names = ['You', 'Computer'];
  const toMove = r.toMove(s.g as never);
  const myTurn = !done && toMove.includes(0);
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-accent p-3">
      <div className="text-label font-semibold">Practice game</div>
      <GameTable
        kind={s.kind}
        board={view}
        players={players}
        names={names}
        me="you"
        seat={0}
        toMove={toMove.map((k) => players[k]!)}
        done={done}
        version={s.moves}
        canPlay={myTurn}
        onMove={(m) => {
          const l = (m as { __local?: Record<string, unknown> } | null)?.__local;
          if (l) setLocal(l);
          else play({ seat: 0, move: m as object });
        }}
        directory={new Map(players.map((p, k) => [p, playerEntry(p, names[k]!)]))}
        scene={
          isClassic(s.kind) || !r.scene
            ? null
            : r.scene(view, 0, { now: now(), names, local, myTurn })
        }
      />
      {done ? (
        <div className="flex items-center gap-3">
          <span className="font-semibold">{rules.status(s).summary}</span>
          <Button
            size="sm"
            onClick={() => {
              const n = Math.floor(Math.random() * 2 ** 31);
              began.current = Date.now();
              setLocal({});
              setSeed(n);
              setS(rules.create(n, 'easy') as VersusState);
            }}
          >
            Again
          </Button>
        </div>
      ) : null}
    </div>
  );
}
