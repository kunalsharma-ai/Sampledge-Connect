'use client';
/**
 * What a match adds to a game room (docs/multiplayer.md → Inside a match): the player cards with
 * the clock of the turn, 3-2-1, the match chat, block and report, and what comes after the game.
 */
import * as React from 'react';
import {
  Ban,
  Check,
  Copy,
  Link2,
  Crown,
  Flag,
  MessageCircle,
  RotateCcw,
  SendHorizontal,
  Share2,
  Star,
  Swords,
  UserPlus,
  Minus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BATTLE_SIZES,
  HERE_MS,
  isLiveGame,
  MATCH_CHAT_MAX,
  MATCH_REACTIONS,
  matchableGame,
  matchRating,
  matchTextProblem,
  sectionOfGame,
  type HubGame,
  type RoomMatchView,
  type RoomView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { EmojiButton } from '@/components/workspace/emoji-picker';
import { ReadyQuick } from '@/components/ready-lines/ready-lines';
import { EXTENSION_OPT_OUT } from '@/lib/extension-optout';
import { useGamesApi } from '@/lib/games-hub';
import { ConfirmDialog } from '../confirm-dialog';
import { openMatchRoom, useFinder } from './finder-context';
import { PointsNote } from '../../rewards/policy';
import { PlayerFace } from './player-face';
import { SendRoom } from './send-room';
import { roomLink } from '@/lib/room-link';
import './match.css';

type SetRoom = React.Dispatch<React.SetStateAction<RoomView | null>>;
const RACES = ['race', 'arena', 'brainbattle', 'live'];
export const isRaceRoom = (room: RoomView) => RACES.includes(room.kind);
/** Players who may not know each other: this room has its own chat, clock and result. */
export const matchOf = (room: RoomView | null): RoomMatchView | null => room?.match ?? null;
export const faceIn = (m: RoomMatchView, u: string) =>
  m.players[u] ?? { name: 'Player', avatar: { emoji: '🎮', from: '#6366F1', to: '#A855F7' } };

const face = faceIn;
/** While two screens are being brought together it is said this often. */
const CONNECT_BEAT_MS = 1_500;

/** "Still here" while the match is on the screen; the answer is the newest room. */
export function useMatchHere(
  room: RoomView | null,
  setRoom: SetRoom,
  me: string,
  /** The place moved to another room: two lonely lobbies became one. */
  onMoved: (roomId: string) => void,
) {
  const moved = React.useRef(onMoved);
  moved.current = onMoved;
  const api = useGamesApi();
  const inIt = !!room?.members.some((m) => m.userId === me && m.status === 'joined');
  const on =
    !!room?.match && inIt && (room.status === 'active' || room.status === 'lobby' || !!room.result);
  const id = room?.roomId;
  const game = room?.game;
  // A reload in the middle of a match comes back to it; leaving the screen forgets it.
  const playing =
    on &&
    (room?.status === 'active' || (room?.status === 'lobby' && (!!room.battle || !!room.connect)));
  const joining = room?.status === 'lobby' && !!room.connect;
  React.useEffect(() => {
    if (!playing || !id || !game) return;
    openMatchRoom.set({ roomId: id, game });
    return () => openMatchRoom.set(null);
  }, [playing, id, game]);
  React.useEffect(() => {
    if (!on || !id) return;
    const beat = () =>
      void api.match
        .here(id)
        .then((r) =>
          r.roomId === id
            ? setRoom((cur) => (!cur || r.version >= cur.version ? r : cur))
            : moved.current(r.roomId),
        )
        .catch(() => {});
    beat();
    const t = setInterval(beat, joining ? CONNECT_BEAT_MS : HERE_MS);
    // Back on this tab: catch up at once.
    const back = () => document.visibilityState === 'visible' && beat();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
    };
  }, [on, id, joining, api, setRoom]);
}

/** Milliseconds until the match starts (0 once it has). */
export function useMatchStart(room: RoomView | null, now: () => number): number {
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  const at =
    room?.match && room.status === 'active' && room.startedAt ? Date.parse(room.startedAt) : 0;
  const left = Math.max(0, at - now());
  React.useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(tick, Math.min(100, left));
    return () => clearTimeout(id);
  });
  return left;
}
export function MatchCountdown({ left }: { left: number }) {
  if (left <= 0) return null;
  const n = Math.ceil(left / 1000);
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/55 backdrop-blur-[2px]"
      role="status"
      aria-live="assertive"
      data-testid="match-countdown"
    >
      <span key={n} className="sc-game-count text-8xl font-black text-white drop-shadow-lg">
        {n > 3 ? 'Ready' : n}
      </span>
    </div>
  );
}

/** The players, whose turn it is and how long they have. */
export function MatchPlayers({ room, me, now }: { room: RoomView; me: string; now: () => number }) {
  const m = room.match!;
  const [, tick] = React.useReducer((x: number) => x + 1, 0);
  const live = room.status === 'active';
  React.useEffect(() => {
    if (!live) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [live]);
  const scores = (room.board as { scores?: unknown } | null)?.scores;
  const racing = isRaceRoom(room);
  // You first, on both screens.
  const teamOf = (u: string) => room.members.find((x) => x.userId === u)?.team ?? 0;
  const teams = room.mode === 'teams';
  // With teams: yours, then the others.
  const order = [...room.seats].sort(
    (a, b) =>
      (teams ? Math.abs(teamOf(a) - teamOf(me)) - Math.abs(teamOf(b) - teamOf(me)) : 0) ||
      Number(b === me) - Number(a === me),
  );
  const left = m.turnAt && live ? Math.max(0, Math.ceil((m.turnAt - now()) / 1000)) : null;
  // A live board names everybody itself: on a phone its buttons need the room more.
  const onBoard = live && room.seats.length > 2 && isLiveGame(room.game);
  return (
    <div
      className={cn(
        'flex flex-wrap items-stretch justify-center gap-2',
        onBoard && 'max-sm:hidden',
      )}
      data-testid="match-players"
    >
      {order.map((u, k) => {
        const i = room.seats.indexOf(u);
        const x = room.members.find((y) => y.userId === u);
        const p = face(m, u);
        const turn = live && !racing && room.toMove.includes(u);
        const name = u === me ? 'You' : (x?.name ?? p.name);
        const score = Array.isArray(scores) ? (scores[i] as unknown) : undefined;
        return (
          <React.Fragment key={u}>
            {k && teams && teamOf(order[k - 1]!) !== teamOf(u) ? (
              <span
                className="basis-full text-center text-label font-black text-text-muted"
                aria-hidden
              >
                VS
              </span>
            ) : null}
            {k && room.seats.length === 2 ? (
              <span className="self-center text-title font-black text-text-muted" aria-hidden>
                VS
              </span>
            ) : null}
            <div
              className={cn(
                'flex min-w-0 max-w-[44%] flex-1 items-center gap-2.5 rounded-2xl border-2 px-3 py-2 transition sm:max-w-72',
                turn ? 'border-accent bg-accent-soft shadow' : 'border-border bg-surface-raised',
                x?.status === 'left' && 'opacity-50',
              )}
            >
              <PlayerFace avatar={p.avatar} name={name} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 truncate text-label font-bold">
                  <span className="truncate">{name}</span>
                  {room.result?.winners.includes(u) ? (
                    <Crown className="size-4 shrink-0 text-warning" />
                  ) : null}
                </span>
                <span className="block truncate text-meta text-text-muted" aria-live="polite">
                  {x?.status === 'left' ? (
                    'Left the game'
                  ) : live && x?.away && u !== me ? (
                    <span className="font-semibold text-warning">Reconnecting…</span>
                  ) : turn ? (
                    <span className={cn(left !== null && left <= 10 && 'font-bold text-danger')}>
                      {u === me ? 'Your turn' : room.seats.length > 2 ? 'Plays' : 'Their turn'}
                      {left !== null
                        ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
                        : ''}
                    </span>
                  ) : live ? (
                    racing ? (
                      (room.board as { runs?: unknown[] } | null)?.runs?.[i] ? (
                        'Finished'
                      ) : (
                        'Playing'
                      )
                    ) : (
                      'Waiting'
                    )
                  ) : (
                    ' '
                  )}
                </span>
              </span>
              {typeof score === 'number' ? (
                <span className="text-title font-bold tabular-nums">{score}</span>
              ) : null}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

/** Rated or not, and why, on every match (docs/multiplayer.md → Rated or not). */
export function RatedTag({ room }: { room: RoomView }) {
  const r = matchRating(room);
  if (!r) return null;
  // A live board of many needs the whole phone.
  const onBoard = room.status === 'active' && room.seats.length > 2 && isLiveGame(room.game);
  return (
    <p
      className={cn(
        'flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-meta text-text-muted',
        onBoard && 'max-sm:hidden',
      )}
      data-testid="match-rated"
      data-rated={r.rated}
    >
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-bold',
          r.rated ? 'border-accent bg-accent-soft text-text' : 'border-border text-text-muted',
        )}
      >
        {r.rated ? <Star className="size-3.5 fill-current text-accent" aria-hidden /> : null}
        {r.rated ? 'Rated' : 'Not rated'}
      </span>
      <span>{r.why}</span>
    </p>
  );
}

/** The code, for people you want in this room. */
export function RoomCode({ room, game }: { room: RoomView; game: HubGame }) {
  const { toast } = useToast();
  const code = room.match?.code;
  if (!code || room.status !== 'lobby') return null;
  const text = `Play ${game.title} with me on SampConnect. Open Games, go to the Gaming Arena and enter the room code ${code}, or use this link: ${roomLink(code)}`;
  const copy = async (t: string, done: string) => {
    try {
      await navigator.clipboard.writeText(t);
      toast({ title: done, tone: 'success' });
    } catch {
      toast({ title: `The code is ${code}`, tone: 'info' });
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <SendRoom room={room} />
      <div
        className="sc-match-stage flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-white"
        data-testid="room-code-card"
      >
        <div className="min-w-0 flex-1">
          <div className="text-meta font-semibold opacity-90">Room code</div>
          <div
            className="font-mono text-h2 font-black tracking-[0.3em]"
            data-testid="room-code-text"
          >
            {code}
          </div>
          <div className="text-meta opacity-90">
            {room.match?.listed
              ? 'Also on the list of open rooms: anyone can join.'
              : 'Only people with this code can join.'}
          </div>
        </div>
        <Button
          className="bg-white text-[#4F46E5] hover:bg-white/90"
          onClick={() => void copy(code, 'Code copied')}
        >
          <Copy /> Copy code
        </Button>
        <Button
          variant="ghost"
          className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
          onClick={() => void copy(roomLink(code), 'Link copied')}
          data-testid="room-link"
        >
          <Link2 /> Copy link
        </Button>
        <Button
          variant="ghost"
          className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
          onClick={() => {
            if (navigator.share) void navigator.share({ text }).catch(() => {});
            else void copy(text, 'Invitation copied');
          }}
        >
          <Share2 /> Share
        </Button>
      </div>
    </div>
  );
}

/** Play again, a new opponent, or stay in touch: only when both want it. */
export function MatchAfter({
  room,
  me,
  setRoom,
  onExit,
}: {
  room: RoomView;
  me: string;
  setRoom: SetRoom;
  onExit: () => void;
}) {
  const api = useGamesApi();
  const finder = useFinder();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const m = room.match!;
  const other = room.seats.length === 2 ? room.seats.find((u) => u !== me) : undefined;
  const group = room.seats.length > 2;
  const rest = room.members.filter(
    (x) => x.userId !== me && x.status === 'joined' && room.seats.includes(x.userId),
  );
  // With more than two, those who come make the next game; free places can fill up again.
  const there = group
    ? rest.length > 0 && room.members.some((x) => x.userId === me && x.status === 'joined')
    : !!other && room.members.some((x) => x.userId === other && x.status === 'joined');
  const mine = m.again.includes(me);
  const wanting = rest.filter((x) => m.again.includes(x.userId)).length;
  const theirs = !!other && m.again.includes(other);
  const name = other
    ? (room.members.find((x) => x.userId === other)?.name ?? face(m, other).name)
    : '';
  const size = BATTLE_SIZES.find((x) => x === room.max);
  const vote = async (what: 'again' | 'connect') => {
    setBusy(true);
    try {
      const r = await api.match.vote(room.roomId, what);
      setRoom((cur) => (!cur || cur.roomId === r.roomId ? r : cur));
      if (what === 'connect' && r.match?.connect === 'both')
        toast({ title: `You and ${name} are connected now`, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-center gap-3" data-testid="match-after">
      <PointsNote />
      <div className="text-body font-semibold">
        {group && wanting && !mine
          ? `${wanting} player${wanting === 1 ? ' wants' : 's want'} another round!`
          : theirs && !mine
            ? `${name} wants another round!`
            : 'Want another challenge?'}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {there ? (
          <Button
            size="lg"
            disabled={busy || mine}
            onClick={() => void vote('again')}
            data-testid="match-again"
          >
            <RotateCcw />{' '}
            {mine ? (group ? 'Next room opens…' : `Waiting for ${name}…`) : 'Play again'}
          </Button>
        ) : null}
        {group && finder && size ? (
          <Button
            size="lg"
            variant={there ? 'secondary' : 'primary'}
            onClick={() =>
              void finder.battle({ game: room.game, size, teams: room.mode === 'teams' })
            }
            data-testid="battle-new"
          >
            <Swords /> New battle
          </Button>
        ) : null}
        {!group &&
        finder &&
        matchableGame({ id: room.game, room: room.kind, modes: ['two'] } as never) ? (
          <Button
            size="lg"
            variant={there ? 'secondary' : 'primary'}
            onClick={() => {
              onExit();
              void finder.find({ game: room.game });
            }}
            data-testid="match-new"
          >
            <Swords /> Find new opponent
          </Button>
        ) : null}
      </div>
      {!there && other ? (
        <div className="text-meta text-text-muted">{name} has left this match.</div>
      ) : null}
      {other && m.connect ? (
        m.connect === 'both' ? (
          <div className="flex items-center gap-1.5 text-label font-semibold text-success">
            <Check className="size-4" /> You are connected
          </div>
        ) : m.connect === 'mine' ? (
          <div className="max-w-sm text-meta text-text-muted">
            You asked to connect. It happens only if they press Connect too.
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void vote('connect')}
            data-testid="match-connect"
          >
            <UserPlus /> Connect with {name}
          </Button>
        )
      ) : null}
      <Button size="sm" variant="ghost" onClick={onExit}>
        Back to {sectionOfGame(room.game) === 'brain' ? 'Brain Arena' : 'games'}
      </Button>
    </div>
  );
}

const muteKey = (roomId: string) => `sc.match.muted.${roomId}`;
function readMuted(roomId: string): boolean {
  try {
    return window.sessionStorage.getItem(muteKey(roomId)) === '1';
  } catch {
    return false;
  }
}
function keepMuted(roomId: string, on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(muteKey(roomId), '1');
    else window.sessionStorage.removeItem(muteKey(roomId));
  } catch {
    // private window: muted until the page is closed
  }
}

/** The chat of this match: it opens beside the board and ends with the room. */
export function MatchChat({
  room,
  me,
  setRoom,
  onOpenChange,
  onBlocked,
  full,
}: {
  room: RoomView;
  me: string;
  setRoom: SetRoom;
  onOpenChange?: (open: boolean) => void;
  onBlocked: () => void;
  /** The game goes into full view: the chat closes, its button stays. */
  full?: boolean;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const m = room.match!;
  const wide = () => typeof window !== 'undefined' && window.innerWidth >= 1280;
  const [open, setOpenState] = React.useState(wide);
  const [text, setText] = React.useState('');
  const [problem, setProblem] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [seen, setSeen] = React.useState(m.chat.length);
  const [menu, setMenu] = React.useState<'report' | 'block' | null>(null);
  const [fly, setFly] = React.useState<{ id: string; text: string } | null>(null);
  const box = React.useRef<HTMLInputElement>(null);
  // Muted: their messages are not shown to you until the match is over. They are not told.
  const [muted, setMuted] = React.useState(() => readMuted(room.roomId));
  const mute = (on: boolean) => {
    setMuted(on);
    keepMuted(room.roomId, on);
    if (on) setFly(null);
  };
  const shown = muted ? m.chat.filter((x) => x.by === me) : m.chat;
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  React.useEffect(() => {
    onOpenChange?.(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    if (full) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const end = React.useRef<HTMLDivElement>(null);
  const newest = m.chat[m.chat.length - 1];
  const known = React.useRef(newest?.id);
  React.useEffect(() => {
    if (open) {
      setSeen(m.chat.length);
      end.current?.scrollIntoView({ block: 'nearest' });
    }
    if (newest && newest.id !== known.current) {
      known.current = newest.id;
      // A reaction or a line flies up over the board while the chat is closed.
      if (newest.by !== me && !muted && (newest.big || !open))
        setFly({ id: newest.id, text: newest.text });
    }
  }, [open, m.chat.length, newest, me, muted]);
  const others = room.members.filter(
    (x) => x.userId !== me && x.kind !== 'computer' && room.match!.players[x.userId],
  );
  const joined = room.members.some((x) => x.userId === me && x.status === 'joined');
  const name = (u: string) =>
    u === me ? 'You' : (room.members.find((x) => x.userId === u)?.name ?? face(m, u).name);
  const send = async (t: string) => {
    const line = t.trim();
    if (!line || sending) return;
    const bad = matchTextProblem(
      line,
      m.chat.filter((x) => x.by === me).map((x) => x.text),
    );
    if (bad) return setProblem(bad);
    setSending(true);
    setProblem(null);
    try {
      const r = await api.match.chat(room.roomId, line);
      setRoom((cur) => (!cur || cur.roomId === r.roomId ? r : cur));
      if (t === text) setText('');
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const unread = muted ? 0 : Math.max(0, m.chat.slice(seen).filter((x) => x.by !== me).length);
  return (
    <>
      {fly ? (
        <div
          key={fly.id}
          className="sc-match-fly pointer-events-none fixed bottom-40 right-8 z-50 max-w-60 rounded-2xl bg-surface-raised/95 px-3 py-1.5 text-title font-semibold shadow-xl"
          onAnimationEnd={() => setFly(null)}
          aria-hidden
        >
          {fly.text}
        </div>
      ) : null}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-accent px-4 py-3 text-label font-bold text-accent-fg shadow-2xl md:bottom-6"
          aria-label={unread ? `Chat, ${unread} new` : 'Chat'}
          data-testid="match-chat-open"
        >
          <MessageCircle className="size-5" /> <span className="hidden sm:inline">Chat</span>
          {unread ? (
            <span className="grid min-w-5 place-items-center rounded-full bg-danger px-1.5 text-meta text-white">
              {unread}
            </span>
          ) : null}
        </button>
      ) : (
        <aside
          // Above the phone's bottom menu and beside the side menu: both covered the message box.
          className="fixed inset-x-0 bottom-16 z-40 flex h-[50dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-2xl md:inset-x-auto md:bottom-4 md:right-4 md:h-[58dvh] md:w-[360px] md:rounded-2xl lg:top-24 lg:h-auto"
          aria-label="Match chat"
          data-testid="match-chat"
        >
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            {others[0] ? (
              <PlayerFace
                avatar={face(m, others[0].userId).avatar}
                name={name(others[0].userId)}
                size={32}
              />
            ) : (
              <MessageCircle className="size-5 text-accent" />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-label font-bold">
                {others.length === 1 ? name(others[0]!.userId) : 'Match chat'}
              </div>
              <div className="truncate text-meta text-text-muted">Only for this match</div>
            </div>
            {others.length ? (
              <>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={muted ? 'Show their messages' : 'Mute'}
                  title={muted ? 'Show their messages' : 'Mute: hide their messages in this match'}
                  aria-pressed={muted}
                  onClick={() => mute(!muted)}
                  data-testid="match-mute"
                >
                  {muted ? <VolumeX /> : <Volume2 />}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Report"
                  title="Report"
                  onClick={() => setMenu('report')}
                  data-testid="match-report"
                >
                  <Flag />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Block"
                  title="Block"
                  onClick={() => setMenu('block')}
                  data-testid="match-block"
                >
                  <Ban />
                </Button>
              </>
            ) : null}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Minimise chat"
              title="Minimise: the game keeps going"
              onClick={() => setOpen(false)}
              data-testid="match-chat-close"
            >
              <Minus />
            </Button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3" role="log">
            {muted ? (
              <p className="text-center text-meta text-text-muted" data-testid="match-muted">
                Muted for this match. You don’t see their messages.
              </p>
            ) : null}
            {!shown.length && !muted ? (
              <p className="m-auto max-w-56 text-center text-meta text-text-muted">
                Say hi! Phone numbers, links and rude words can’t be sent here.
              </p>
            ) : null}
            {shown.map((x) => (
              <div
                key={x.id}
                className={cn('flex max-w-[85%] flex-col', x.by === me ? 'self-end' : 'self-start')}
              >
                {x.by !== me && others.length > 1 ? (
                  <span className="px-2 text-meta text-text-muted">{name(x.by)}</span>
                ) : null}
                <span
                  className={cn(
                    'break-words rounded-2xl',
                    x.big
                      ? 'text-4xl'
                      : x.by === me
                        ? 'bg-accent px-3 py-1.5 text-body text-accent-fg'
                        : 'border border-border bg-bg px-3 py-1.5 text-body',
                  )}
                >
                  {x.text}
                </span>
                {x === shown.at(-1) && x.by === me ? (
                  <span className="px-2 text-end text-[11px] text-text-muted">Sent</span>
                ) : null}
              </div>
            ))}
            {sending ? (
              <span className="self-end px-2 text-[11px] text-text-muted">Sending…</span>
            ) : null}
            <div ref={end} />
          </div>
          {joined ? (
            <div className="flex flex-col gap-2 border-t border-border p-2.5">
              <div className="flex justify-between gap-1">
                {MATCH_REACTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    disabled={sending}
                    onClick={() => void send(e)}
                    className="rounded-lg p-1 text-xl transition hover:scale-125"
                    aria-label={`Send ${e}`}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <ReadyQuick onSend={send} disabled={sending} />
              {problem ? (
                <div className="px-1 text-meta font-semibold text-danger" role="alert">
                  {problem}
                </div>
              ) : null}
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(text);
                }}
              >
                <EmojiButton
                  inputRef={box}
                  value={text}
                  onChange={setText}
                  maxLength={MATCH_CHAT_MAX}
                />
                <input
                  {...EXTENSION_OPT_OUT}
                  ref={box}
                  value={text}
                  maxLength={MATCH_CHAT_MAX}
                  onChange={(e) => {
                    setText(e.target.value);
                    setProblem(null);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Type a message"
                  aria-label="Message"
                  className="h-10 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-body outline-none focus:border-accent"
                  data-testid="match-chat-input"
                />
                <Button
                  type="submit"
                  size="icon"
                  aria-label="Send"
                  disabled={!text.trim() || sending}
                  data-testid="match-chat-send"
                >
                  <SendHorizontal />
                </Button>
              </form>
            </div>
          ) : null}
        </aside>
      )}
      {menu === 'report' ? (
        <ReportPlayer
          room={room}
          people={others.map((x) => ({ userId: x.userId, name: name(x.userId) }))}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {menu === 'block' ? (
        <BlockPlayer
          people={others.map((x) => ({ userId: x.userId, name: name(x.userId) }))}
          active={room.status === 'active'}
          onClose={() => setMenu(null)}
          onBlock={async (userId) => {
            try {
              await api.match.block(room.roomId, userId);
              setMenu(null);
              toast({ title: 'Blocked. You won’t be matched with them again', tone: 'success' });
              onBlocked();
            } catch (e) {
              toast({ title: (e as Error).message, tone: 'danger' });
            }
          }}
        />
      ) : null}
    </>
  );
}

type Person = { userId: string; name: string };
function Who({
  people,
  value,
  onChange,
}: {
  people: Person[];
  value: string;
  onChange: (u: string) => void;
}) {
  if (people.length < 2) return null;
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Player"
      className="h-10 w-full rounded-lg border border-border bg-surface px-2"
    >
      {people.map((p) => (
        <option key={p.userId} value={p.userId}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
function BlockPlayer({
  people,
  active,
  onBlock,
  onClose,
}: {
  people: Person[];
  active: boolean;
  onBlock: (userId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [who, setWho] = React.useState(people[0]?.userId ?? '');
  return (
    <ConfirmDialog
      open
      title={people.length === 1 ? `Block ${people[0]!.name}?` : 'Block a player'}
      description={`You won’t meet in a game again, and they are not told.${active ? ' This match ends for you.' : ''}`}
      confirm="Block"
      tone="danger"
      onClose={onClose}
      onConfirm={() => onBlock(who)}
    >
      <Who people={people} value={who} onChange={setWho} />
    </ConfirmDialog>
  );
}

const REASONS = [
  ['offensive', 'Rude or hurtful words'],
  ['harassment', 'Bothering me'],
  ['cheating', 'Cheating'],
  ['spam', 'Spam'],
  ['other', 'Something else'],
] as const;
function ReportPlayer({
  room,
  people,
  onClose,
}: {
  room: RoomView;
  people: Person[];
  onClose: () => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [who, setWho] = React.useState(people[0]?.userId ?? '');
  const [reason, setReason] = React.useState<string>('offensive');
  const [details, setDetails] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={people.length === 1 ? `Report ${people[0]!.name}` : 'Report a player'}
        description="The moderators see your report with the messages of this match. The player is not told who reported."
        className="max-w-md"
      >
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void api.match
              .report(room.roomId, {
                reason,
                userId: who,
                ...(details.trim() ? { details: details.trim() } : {}),
              })
              .then(() => {
                toast({ title: 'Thanks. The moderators will take a look', tone: 'success' });
                onClose();
              })
              .catch((x) => toast({ title: (x as Error).message, tone: 'danger' }))
              .finally(() => setBusy(false));
          }}
          data-testid="match-report-form"
        >
          <Who people={people} value={who} onChange={setWho} />
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Reason">
            {REASONS.map(([id, label]) => (
              <label key={id} className="flex items-center gap-2 text-body">
                <input
                  type="radio"
                  name="reason"
                  checked={reason === id}
                  onChange={() => setReason(id)}
                />
                {label}
              </label>
            ))}
          </div>
          <textarea
            {...EXTENSION_OPT_OUT}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="What happened? (optional)"
            className="rounded-lg border border-border bg-surface p-2 text-body outline-none focus:border-accent"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Send report
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
