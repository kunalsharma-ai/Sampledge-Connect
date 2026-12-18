'use client';
import * as React from 'react';
import { Crown, Flag, Gamepad2, RotateCcw, Trophy, Users, X } from 'lucide-react';
import {
  C4_COLS,
  C4_ROWS,
  GAME_CATALOG,
  GAME_GROUPS,
  GAME_KINDS,
  RPS_PICKS,
  checkersMoves,
  chessLegalMoves,
  gameOf,
  inCheck,
  type ChessState,
  type CheckersState,
  type Conversation,
  type DotsState,
  type GameKind,
  type GameStanding,
  type GameView,
  type Message,
  type RpsPick,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { Avatar, Button, Dialog, DialogContent, cn, useToast, PersonLink } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine, type DirectoryEntry } from '@/lib/engine';
import { SEAT_COLORS, gamesApi } from '@/lib/games';
import { avatarOf, nameOf } from './helpers';

type Dir = Map<string, DirectoryEntry>;
const first = (id: string, dir: Dir, me: string) =>
  id === me ? 'You' : (nameOf(id, dir).split(' ')[0] ?? 'Someone');

// ---------------------------------------------------------------- composer button

// ---------------------------------------------------------------- picker + leaderboard

/** Pick a game to play in this chat, or see the chat's games and leaderboard. */
export function GamesDialog({
  open,
  onOpenChange,
  conversation,
  me,
  directory,
  onOpenGame,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  conversation: Conversation;
  me: string;
  directory: Dir;
  onOpenGame?: (messageId: string) => void;
}) {
  const { getAccessToken } = useAuth();
  const { engine } = useEngine();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<'play' | 'chat'>('play');
  const [kind, setKind] = React.useState<GameKind | null>(null);
  const [opponents, setOpponents] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [board, setBoard] = React.useState<{ games: Message[]; standings: GameStanding[] } | null>(
    null,
  );
  const dm = conversation.kind === 'dm';
  const others = conversation.memberIds.filter((u) => u !== me);

  React.useEffect(() => {
    if (!open) return;
    setKind(null);
    setOpponents([]);
    setBoard(null);
    void gamesApi
      .list(getAccessToken, conversation.conversationId)
      .then(setBoard)
      .catch(() => setBoard({ games: [], standings: [] }));
  }, [open, conversation.conversationId, getAccessToken]);

  const info = kind ? GAME_CATALOG[kind] : null;
  const tooMany = info ? opponents.length + 1 > info.maxPlayers : false;
  const tooFewForDm = info ? dm && info.minPlayers > 2 : false;

  const start = async () => {
    if (!kind) return;
    setBusy(true);
    try {
      const m = await gamesApi.create(getAccessToken, conversation.conversationId, kind, {
        opponents: dm ? [] : opponents,
      });
      await engine.applyServerMessage(m);
      onOpenChange(false);
      onOpenGame?.(m.messageId);
    } catch (e) {
      toast({
        title: 'Couldn’t start the game',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  const live = (board?.games ?? []).filter((m) => {
    const g = gameOf(m);
    return g && (g.status === 'waiting' || g.status === 'active');
  });
  const done = (board?.games ?? []).filter((m) => gameOf(m)?.status === 'finished').slice(0, 8);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Games"
        description="Play together right here in the chat. Moves sync live on every device."
        className="max-w-3xl"
      >
        <div className="mb-4 flex gap-1 rounded-lg bg-surface p-1" role="tablist">
          {(
            [
              ['play', 'New game'],
              ['chat', `In this chat${live.length ? ` · ${live.length} live` : ''}`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'flex-1 rounded-md px-3 py-1.5 text-label transition',
                tab === id ? 'bg-surface-raised text-text shadow-sm' : 'text-text-muted',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'play' ? (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            {GAME_GROUPS.map((group) => (
              <section key={group.id}>
                <h3 className="mb-2 text-meta font-semibold uppercase tracking-wide text-text-subtle">
                  {group.title}
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {GAME_KINDS.filter((k) => GAME_CATALOG[k].group === group.id).map((k) => {
                    const g = GAME_CATALOG[k];
                    const unavailable = dm && g.minPlayers > 2;
                    return (
                      <button
                        key={k}
                        type="button"
                        disabled={unavailable}
                        onClick={() => setKind(k)}
                        data-testid={`game-tile-${k}`}
                        aria-pressed={kind === k}
                        className={cn(
                          'group relative overflow-hidden rounded-xl p-3 text-left text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-40',
                          kind === k && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
                        )}
                        style={{
                          background: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})`,
                        }}
                      >
                        <span className="absolute -right-2 -top-3 text-[56px] opacity-25 transition group-hover:scale-110">
                          {g.emoji}
                        </span>
                        <span className="text-2xl">{g.emoji}</span>
                        <span className="mt-1 block font-semibold">{g.title}</span>
                        <span className="mt-0.5 block text-meta leading-snug text-white/85">
                          {g.blurb}
                        </span>
                        <span className="mt-2 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-white/80">
                          <Users className="size-3" />
                          {g.minPlayers === g.maxPlayers
                            ? `${g.minPlayers} players`
                            : `${g.minPlayers}–${g.maxPlayers} players`}
                          <span>· {g.length}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {info ? (
              <div className="sticky bottom-0 space-y-3 rounded-xl border border-border bg-surface-raised p-3 shadow-md">
                <div className="flex items-start gap-3">
                  <span className="text-3xl">{info.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text">{info.title}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-meta text-text-muted">
                      {info.howTo.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                {!dm ? (
                  <div>
                    <p className="mb-1.5 text-meta text-text-muted">
                      {opponents.length
                        ? `Challenge ${opponents.length} ${opponents.length === 1 ? 'person' : 'people'}`
                        : 'Open to anyone in this chat, or pick who to challenge:'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {others.slice(0, 30).map((u) => {
                        const on = opponents.includes(u);
                        return (
                          <button
                            key={u}
                            type="button"
                            onClick={() =>
                              setOpponents((o) => (on ? o.filter((x) => x !== u) : [...o, u]))
                            }
                            className={cn(
                              'flex items-center gap-1.5 rounded-full border px-2 py-1 text-meta transition',
                              on
                                ? 'border-accent bg-accent/10 text-text'
                                : 'border-border text-text-muted hover:border-border-strong',
                            )}
                          >
                            <Avatar
                              name={nameOf(u, directory)}
                              src={avatarOf(u, directory)}
                              size="xs"
                            />
                            {nameOf(u, directory).split(' ')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                {tooMany ? (
                  <p className="text-meta text-danger">
                    {info.title} is for up to {info.maxPlayers} players.
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setKind(null)}>
                    Back
                  </Button>
                  <Button
                    onClick={() => void start()}
                    loading={busy}
                    disabled={tooMany || tooFewForDm}
                    data-testid="game-send-invite"
                  >
                    <Gamepad2 className="size-4" />
                    {dm
                      ? `Challenge ${conversationOther(conversation, me, directory)}`
                      : opponents.length
                        ? 'Send challenge'
                        : 'Invite the chat'}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 text-label font-semibold text-text">
                <Trophy className="size-4 text-warning" /> Leaderboard
              </h3>
              {board?.standings.length ? (
                <ol className="space-y-1">
                  {board.standings.slice(0, 10).map((s, i) => (
                    <li
                      key={s.userId}
                      className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2"
                    >
                      <span className="w-6 text-center text-label font-bold text-text-muted">
                        {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                      </span>
                      <Avatar
                        name={nameOf(s.userId, directory)}
                        src={avatarOf(s.userId, directory)}
                        size="sm"
                      />
                      <span className="min-w-0 flex-1 truncate text-label text-text">
                        {s.userId === me ? (
                          'You'
                        ) : (
                          <PersonLink userId={s.userId} name={nameOf(s.userId, directory)} />
                        )}
                      </span>
                      <span className="text-meta text-text-muted">
                        <b className="text-success">{s.wins}W</b> · {s.draws}D · {s.losses}L
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-meta text-text-muted">
                  {board ? 'No finished games yet. Start one!' : 'Loading…'}
                </p>
              )}
            </section>
            {[
              ['Playing now', live],
              ['Recent games', done],
            ].map(([title, list]) =>
              (list as Message[]).length ? (
                <section key={title as string}>
                  <h3 className="mb-2 text-label font-semibold text-text">{title as string}</h3>
                  <ul className="space-y-1">
                    {(list as Message[]).map((m) => {
                      const g = gameOf(m)!;
                      const gi = GAME_CATALOG[g.kind];
                      return (
                        <li key={m.messageId}>
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onOpenGame?.(m.messageId);
                            }}
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface"
                          >
                            <span
                              className="flex size-9 items-center justify-center rounded-lg text-lg"
                              style={{
                                background: `linear-gradient(135deg, ${gi.colors[0]}, ${gi.colors[1]})`,
                              }}
                            >
                              {gi.emoji}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-label text-text">
                                {gi.title}
                              </span>
                              <span className="block truncate text-meta text-text-muted">
                                {statusLine(g, me, directory)}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null,
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function conversationOther(c: Conversation, me: string, dir: Dir) {
  const other = c.memberIds.find((u) => u !== me);
  return other ? (nameOf(other, dir).split(' ')[0] ?? 'them') : 'them';
}

function statusLine(g: GameView, me: string, dir: Dir): string {
  const n = (u: string) => first(u, dir, me);
  switch (g.status) {
    case 'waiting': {
      const pending = g.invited.filter((u) => !g.players.includes(u) && !g.declined.includes(u));
      if (pending.includes(me)) return 'You’re invited. Accept to play';
      return pending.length
        ? `Waiting for ${pending.map(n).join(', ')} to accept`
        : `${g.players.length} joined · waiting for players`;
    }
    case 'active':
      if (g.toMove.includes(me)) return g.toMove.length > 1 ? 'Your answer' : 'Your turn';
      return g.toMove.length === 1
        ? `${n(g.toMove[0]!)}’s turn`
        : `Waiting for ${g.toMove.length} players`;
    case 'finished': {
      const r = g.result!;
      if (r.draw) return `Draw · ${r.reason}`;
      if (!r.winners.length) return `Game over · ${r.reason}`;
      return r.winners.includes(me)
        ? `You won · ${r.reason}`
        : `${r.winners.map(n).join(' & ')} won · ${r.reason}`;
    }
    case 'cancelled':
      return 'Cancelled';
    case 'declined':
      return 'Declined';
  }
}

// ---------------------------------------------------------------- the card in the chat

/** A game inside the timeline: invite, live board, result and rematch. */
export function GameCard({
  message,
  game: g,
  me,
  directory,
  offline,
}: {
  message: LocalMessage;
  game: GameView;
  me: string;
  directory: Dir;
  offline: boolean;
}) {
  const { getAccessToken } = useAuth();
  const { engine } = useEngine();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [confirmResign, setConfirmResign] = React.useState(false);
  const info = GAME_CATALOG[g.kind];
  const id = message.messageId!;
  const seat = g.players.indexOf(me);
  const playing = seat >= 0;
  const myTurn = g.status === 'active' && g.toMove.includes(me);
  const canPlay = myTurn && !busy && !offline;

  const act = async (body: Parameters<typeof gamesApi.act>[2]) => {
    setBusy(true);
    try {
      const m = await gamesApi.act(getAccessToken, id, body);
      await engine.applyServerMessage(m);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const move = (mv: unknown) => act({ action: 'move', move: mv, version: g.version });

  const rematch = async () => {
    setBusy(true);
    try {
      const m = await gamesApi.create(getAccessToken, message.conversationId, g.kind, {
        rematchOf: id,
      });
      await engine.applyServerMessage(m);
    } catch (e) {
      toast({
        title: 'Couldn’t start a rematch',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };

  const invitedMe = g.invited.includes(me);
  const canJoin =
    g.status === 'waiting' &&
    !playing &&
    (!g.invited.length || invitedMe) &&
    !g.declined.includes(me) &&
    g.players.length < g.maxPlayers;
  const scores = scoreOf(g);
  const mood =
    g.status === 'finished' && g.result
      ? g.result.winners.includes(me)
        ? 'win'
        : g.result.draw
          ? 'draw'
          : playing
            ? 'loss'
            : 'over'
      : null;

  return (
    <div
      data-testid={`game-card-${g.kind}`}
      className={cn(
        'w-[min(380px,calc(100vw-5rem))] overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-md',
        myTurn && 'ring-2 ring-accent',
      )}
    >
      <div
        className="relative flex items-center gap-3 px-4 py-3 text-white"
        style={{ background: `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})` }}
      >
        <span className="absolute -right-3 -top-4 text-[72px] opacity-20">{info.emoji}</span>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-2xl backdrop-blur">
          {info.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{info.title}</p>
          <p className="truncate text-meta text-white/85" data-testid="game-status">
            {statusLine(g, me, directory)}
          </p>
        </div>
        {myTurn ? (
          <span className="relative rounded-full bg-white px-2 py-0.5 text-meta font-semibold text-black">
            <span className="absolute -left-0.5 -top-0.5 size-2 animate-ping rounded-full bg-white" />
            Your move
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        {g.players.map((u, i) => (
          <span
            key={u}
            className={cn(
              'flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-meta',
              g.toMove.includes(u) && g.status === 'active'
                ? 'bg-accent/15 text-text'
                : 'text-text-muted',
            )}
          >
            <span className="rounded-full p-0.5" style={{ background: seatColor(g.kind, i) }}>
              <Avatar
                profileId={u}
                name={nameOf(u, directory)}
                src={avatarOf(u, directory)}
                size="xs"
              />
            </span>
            <PersonLink userId={u === me ? null : u} name={nameOf(u, directory)}>
              {first(u, directory, me)}
            </PersonLink>
            {g.result?.winners.includes(u) ? <Crown className="size-3 text-warning" /> : null}
            {scores ? <b className="text-text">{scores[i] ?? 0}</b> : null}
          </span>
        ))}
        {g.status === 'waiting'
          ? g.invited
              .filter((u) => !g.players.includes(u))
              .map((u) => (
                <span
                  key={u}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border border-dashed border-border py-0.5 pl-0.5 pr-2 text-meta text-text-subtle',
                    g.declined.includes(u) && 'line-through',
                  )}
                >
                  <Avatar
                    profileId={u}
                    name={nameOf(u, directory)}
                    src={avatarOf(u, directory)}
                    size="xs"
                  />
                  <PersonLink userId={u} name={nameOf(u, directory)}>
                    {first(u, directory, me)}
                  </PersonLink>
                </span>
              ))
          : null}
      </div>

      {g.status === 'active' || g.status === 'finished' ? (
        <div className="flex justify-center px-3 py-3">
          <GameBoard
            g={g}
            me={me}
            seat={seat}
            canPlay={canPlay}
            onMove={move}
            directory={directory}
          />
        </div>
      ) : null}

      {mood ? (
        <div
          data-testid="game-result"
          className={cn(
            'mx-3 mb-3 flex items-center gap-2 rounded-xl px-3 py-2 text-label font-semibold',
            mood === 'win' && 'bg-success/15 text-success',
            mood === 'draw' && 'bg-accent/10 text-text',
            (mood === 'loss' || mood === 'over') && 'bg-surface text-text-muted',
          )}
        >
          <span className="text-xl">
            {mood === 'win' ? '🏆' : mood === 'draw' ? '🤝' : mood === 'loss' ? '💪' : '🎮'}
          </span>
          {mood === 'win'
            ? 'You won!'
            : mood === 'draw'
              ? 'It’s a draw'
              : g.result!.winners.length
                ? `${g.result!.winners.map((u) => first(u, directory, me)).join(' & ')} won`
                : 'Game over'}
          <span className="ml-auto text-meta font-normal opacity-80">
            {g.result!.resignedBy
              ? `${first(g.result!.resignedBy, directory, me)} ${g.result!.reason}`
              : g.result!.reason}
            {g.moves ? ` · ${g.moves} moves` : ''}
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 px-3 pb-3">
        {g.lastMove?.text && g.status === 'active' ? (
          <span className="mr-auto truncate text-meta text-text-muted">
            {first(g.lastMove.by, directory, me)}: {g.lastMove.text}
          </span>
        ) : null}
        {canJoin ? (
          <>
            {invitedMe ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || offline}
                onClick={() => void act({ action: 'decline' })}
              >
                <X className="size-4" /> Decline
              </Button>
            ) : null}
            <Button
              size="sm"
              loading={busy}
              disabled={offline}
              onClick={() => void act({ action: 'join' })}
              data-testid="game-join"
            >
              <Gamepad2 className="size-4" /> {invitedMe ? 'Accept & play' : 'Join game'}
            </Button>
          </>
        ) : null}
        {g.status === 'waiting' && g.hostId === me ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || offline}
              onClick={() => void act({ action: 'cancel' })}
            >
              Cancel
            </Button>
            {g.players.length >= g.minPlayers ? (
              <Button
                size="sm"
                loading={busy}
                disabled={offline}
                onClick={() => void act({ action: 'start' })}
              >
                Start now ({g.players.length})
              </Button>
            ) : null}
          </>
        ) : null}
        {g.status === 'active' && playing ? (
          confirmResign ? (
            <>
              <span className="text-meta text-text-muted">
                {g.players.length > 2 ? 'End the game for everyone?' : 'Give up this game?'}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setConfirmResign(false)}>
                Keep playing
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busy || offline}
                onClick={() => {
                  setConfirmResign(false);
                  void act({ action: 'resign' });
                }}
              >
                {g.players.length > 2 ? 'Leave' : 'Resign'}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmResign(true)}>
              <Flag className="size-4" /> {g.players.length > 2 ? 'Leave' : 'Resign'}
            </Button>
          )
        ) : null}
        {g.status === 'finished' && playing ? (
          g.rematchId ? (
            <span className="text-meta text-text-muted">Rematch sent below ↓</span>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              disabled={offline}
              onClick={() => void rematch()}
              data-testid="game-rematch"
            >
              <RotateCcw className="size-4" /> Rematch
            </Button>
          )
        ) : null}
      </div>
    </div>
  );
}

/** The colour that marks a player: their pieces where the game has its own. */
function seatColor(kind: GameKind, seat: number): string {
  if (kind === 'connect4') return ['#F43F5E', '#FACC15'][seat]!;
  if (kind === 'chess') return ['#F8FAFC', '#1F2937'][seat]!;
  if (kind === 'checkers') return ['#DC2626', '#111827'][seat]!;
  if (kind === 'tictactoe') return SEAT_COLORS[seat]!;
  return SEAT_COLORS[seat % SEAT_COLORS.length]!;
}

function scoreOf(g: GameView): number[] | null {
  const b = g.board as { scores?: number[] } | null;
  return b && Array.isArray(b.scores) ? b.scores : null;
}

// ---------------------------------------------------------------- boards

export function GameBoard({
  g,
  me,
  seat,
  canPlay,
  onMove,
  directory,
}: {
  g: GameView;
  me: string;
  seat: number;
  canPlay: boolean;
  onMove: (m: unknown) => void;
  directory: Dir;
}) {
  const p = { g, me, seat, canPlay, onMove, directory };
  switch (g.kind) {
    case 'tictactoe':
      return <TicTacToe {...p} />;
    case 'connect4':
      return <ConnectFour {...p} />;
    case 'chess':
      return <Chess {...p} />;
    case 'checkers':
      return <Checkers {...p} />;
    case 'dots':
      return <Dots {...p} />;
    case 'rps':
      return <Rps {...p} />;
    case 'quiz':
      return <Quiz {...p} />;
    case 'wordguess':
      return <WordGuess {...p} />;
    case 'memory':
      return <Memory {...p} />;
  }
}
type BoardProps = React.ComponentProps<typeof GameBoard>;

function TicTacToe({ g, canPlay, onMove }: BoardProps) {
  const b = g.board as { cells: (number | null)[]; line: number[] | null; last: number | null };
  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface p-1.5" data-testid="ttt-board">
      {b.cells.map((c, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Square ${i + 1}${c === null ? '' : c === 0 ? ', X' : ', O'}`}
          disabled={!canPlay || c !== null}
          onClick={() => onMove({ cell: i })}
          className={cn(
            'flex size-20 items-center justify-center rounded-lg bg-surface-raised text-5xl font-black transition',
            canPlay && c === null && 'hover:bg-accent/10',
            b.line?.includes(i) && 'bg-success/20',
            b.last === i && 'sc-pop-in',
          )}
          style={{ color: c === null ? undefined : SEAT_COLORS[c] }}
        >
          {c === null ? '' : c === 0 ? '✕' : '◯'}
        </button>
      ))}
    </div>
  );
}

function ConnectFour({ g, canPlay, onMove }: BoardProps) {
  const b = g.board as { cells: (number | null)[]; line: number[] | null; last: number | null };
  const [hover, setHover] = React.useState<number | null>(null);
  const disc = ['#F43F5E', '#FACC15'];
  return (
    <div className="rounded-xl bg-[#1D4ED8] p-2 shadow-inner" data-testid="c4-board">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${C4_COLS}, 1fr)` }}>
        {Array.from({ length: C4_COLS }, (_, col) => (
          <button
            key={col}
            type="button"
            aria-label={`Drop in column ${col + 1}`}
            disabled={!canPlay || b.cells[col] !== null}
            onMouseEnter={() => setHover(col)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onMove({ col })}
            className={cn(
              'flex flex-col gap-1.5 rounded-md',
              canPlay && hover === col && 'bg-white/15',
            )}
          >
            {Array.from({ length: C4_ROWS }, (_, row) => {
              const i = row * C4_COLS + col;
              const c = b.cells[i];
              return (
                <span
                  key={row}
                  className={cn(
                    'block size-9 rounded-full shadow-inner transition',
                    b.line?.includes(i) && 'ring-4 ring-white',
                  )}
                  style={{ background: c === null || c === undefined ? '#0B1F4F' : disc[c] }}
                />
              );
            })}
          </button>
        ))}
      </div>
    </div>
  );
}

const PIECE: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function Chess({ g, seat, canPlay, onMove }: BoardProps) {
  const s = g.board as ChessState;
  const [sel, setSel] = React.useState<number | null>(null);
  const [promo, setPromo] = React.useState<{ from: number; to: number } | null>(null);
  const flip = seat === 1;
  const order = Array.from({ length: 64 }, (_, i) => (flip ? 63 - i : i));
  const myColor = seat === 1 ? 'b' : 'w';
  const targets = React.useMemo(() => (sel === null ? [] : chessLegalMoves(s, sel)), [s, sel]);
  React.useEffect(() => setSel(null), [g.version]);
  const checkSq = inCheck(s) ? s.board.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
  const click = (i: number) => {
    if (!canPlay) return;
    const p = s.board[i]!;
    const mine = p && (p === p.toUpperCase() ? 'w' : 'b') === myColor;
    const t = targets.filter((m) => m.to === i);
    if (sel !== null && t.length) {
      if (t.some((m) => m.promotion)) setPromo({ from: sel, to: i });
      else onMove({ from: sel, to: i });
      setSel(null);
      return;
    }
    setSel(mine ? i : null);
  };
  return (
    <div className="space-y-2">
      <Captured pieces={flip ? s.captured.w : s.captured.b} />
      <div
        className="relative grid grid-cols-8 overflow-hidden rounded-lg border-4 border-[#3F2D1F] shadow-lg"
        data-testid="chess-board"
      >
        {order.map((i) => {
          const r = Math.floor(i / 8);
          const c = i % 8;
          const dark = (r + c) % 2 === 1;
          const p = s.board[i]!;
          const target = targets.some((m) => m.to === i);
          const last = s.last && (s.last.from === i || s.last.to === i);
          return (
            <button
              key={i}
              type="button"
              aria-label={`${'abcdefgh'[c]}${8 - r}${p ? ` ${p === p.toUpperCase() ? 'white' : 'black'} ${PIECE[p.toLowerCase()]}` : ''}`}
              onClick={() => click(i)}
              className={cn(
                'relative flex size-10 items-center justify-center text-[30px] leading-none',
                canPlay ? 'cursor-pointer' : 'cursor-default',
              )}
              style={{
                background:
                  sel === i
                    ? '#F6E05E'
                    : i === checkSq
                      ? '#F87171'
                      : last
                        ? dark
                          ? '#BACA44'
                          : '#E8EB98'
                        : dark
                          ? '#B58863'
                          : '#F0D9B5',
              }}
            >
              {p ? (
                <span
                  style={{
                    color: p === p.toUpperCase() ? '#FFFFFF' : '#1F1F1F',
                    textShadow:
                      p === p.toUpperCase()
                        ? '0 0 1px #000, 0 1px 2px rgba(0,0,0,.6)'
                        : '0 1px 1px rgba(255,255,255,.35)',
                  }}
                >
                  {PIECE[p.toLowerCase()]}
                </span>
              ) : null}
              {target ? (
                <span
                  className={cn(
                    'absolute rounded-full',
                    p ? 'inset-0.5 border-4 border-black/25' : 'size-3 bg-black/25',
                  )}
                />
              ) : null}
            </button>
          );
        })}
        {promo ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <div className="flex gap-1 rounded-xl bg-surface-raised p-2 shadow-xl">
              {(['q', 'r', 'b', 'n'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={`Promote to ${k}`}
                  className="flex size-12 items-center justify-center rounded-lg text-4xl hover:bg-accent/15"
                  onClick={() => {
                    onMove({ ...promo, promotion: k });
                    setPromo(null);
                  }}
                >
                  {PIECE[k]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <Captured pieces={flip ? s.captured.b : s.captured.w} />
      {s.history.length ? (
        <p className="max-w-[320px] truncate text-meta text-text-muted" title={s.history.join(' ')}>
          {s.history
            .slice(-8)
            .map((h, i, a) => {
              const n = s.history.length - a.length + i;
              return n % 2 === 0 ? `${n / 2 + 1}. ${h}` : h;
            })
            .join(' ')}
        </p>
      ) : null}
    </div>
  );
}
function Captured({ pieces }: { pieces: string[] }) {
  return (
    <div className="flex h-5 items-center gap-0.5 text-lg leading-none text-text-muted">
      {pieces.map((p, i) => (
        <span key={i}>{PIECE[p.toLowerCase()]}</span>
      ))}
    </div>
  );
}

function Checkers({ g, seat, canPlay, onMove }: BoardProps) {
  const s = g.board as CheckersState;
  const [sel, setSel] = React.useState<number | null>(s.chain);
  React.useEffect(() => setSel(s.chain), [g.version, s.chain]);
  const flip = seat === 1;
  const legal = React.useMemo(() => (canPlay ? checkersMoves(s) : []), [s, canPlay]);
  const targets = legal.filter((m) => m.from === sel);
  return (
    <div
      className="grid grid-cols-8 overflow-hidden rounded-lg border-4 border-[#5B2A12] shadow-lg"
      data-testid="checkers-board"
    >
      {Array.from({ length: 64 }, (_, k) => {
        const i = flip ? 63 - k : k;
        const r = Math.floor(i / 8);
        const c = i % 8;
        const dark = (r + c) % 2 === 1;
        const p = s.board[i]!;
        const movable = legal.some((m) => m.from === i);
        const target = targets.some((m) => m.to === i);
        return (
          <button
            key={i}
            type="button"
            aria-label={`Square ${'abcdefgh'[c]}${8 - r}`}
            onClick={() => {
              const t = targets.find((m) => m.to === i);
              if (t) onMove({ from: t.from, to: t.to });
              else setSel(movable ? i : s.chain);
            }}
            disabled={!canPlay}
            className="relative flex size-10 items-center justify-center"
            style={{ background: dark ? (sel === i ? '#7C5A2C' : '#6B4423') : '#EBD5B3' }}
          >
            {p ? (
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full border-2 shadow-md',
                  movable && 'ring-2 ring-yellow-300',
                )}
                style={{
                  background:
                    p.toLowerCase() === 'a'
                      ? 'radial-gradient(#F87171,#B91C1C)'
                      : 'radial-gradient(#4B5563,#111827)',
                  borderColor: p.toLowerCase() === 'a' ? '#7F1D1D' : '#000',
                }}
              >
                {p === p.toUpperCase() ? <Crown className="size-4 text-yellow-300" /> : null}
              </span>
            ) : null}
            {target ? <span className="absolute size-3 rounded-full bg-yellow-300/80" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function Dots({ g, canPlay, onMove, seat }: BoardProps) {
  const s = g.board as DotsState;
  const z = s.size;
  const cell = z > 4 ? 52 : 60;
  const pad = 12;
  const size = z * cell + pad * 2;
  const color = (x: number | null) => (x === null ? 'transparent' : SEAT_COLORS[x]!);
  const line = (kind: 'h' | 'v', i: number, x1: number, y1: number, x2: number, y2: number) => {
    const owner = (kind === 'h' ? s.h : s.v)[i] ?? null;
    const last = s.last?.kind === kind && s.last.i === i;
    return (
      <g key={`${kind}${i}`}>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={owner === null ? 'currentColor' : color(owner)}
          strokeOpacity={owner === null ? 0.12 : 1}
          strokeWidth={last ? 7 : 5}
          strokeLinecap="round"
        />
        {owner === null && canPlay ? (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={SEAT_COLORS[seat]}
            strokeOpacity={0}
            strokeWidth={16}
            className="cursor-pointer hover:[stroke-opacity:0.5]"
            onClick={() => onMove({ kind, i })}
          >
            <title>Draw this line</title>
          </line>
        ) : null}
      </g>
    );
  };
  return (
    <svg
      width={size}
      height={size}
      className="text-text"
      data-testid="dots-board"
      role="img"
      aria-label="Dots and boxes board"
    >
      {s.boxes.map((b, i) =>
        b === null ? null : (
          <rect
            key={`b${i}`}
            x={pad + (i % z) * cell + 4}
            y={pad + Math.floor(i / z) * cell + 4}
            width={cell - 8}
            height={cell - 8}
            rx={6}
            fill={color(b)}
            fillOpacity={0.25}
          />
        ),
      )}
      {s.h.map((_, i) => {
        const r = Math.floor(i / z);
        const c = i % z;
        return line('h', i, pad + c * cell, pad + r * cell, pad + (c + 1) * cell, pad + r * cell);
      })}
      {s.v.map((_, i) => {
        const r = Math.floor(i / (z + 1));
        const c = i % (z + 1);
        return line('v', i, pad + c * cell, pad + r * cell, pad + c * cell, pad + (r + 1) * cell);
      })}
      {Array.from({ length: (z + 1) * (z + 1) }, (_, i) => (
        <circle
          key={`d${i}`}
          cx={pad + (i % (z + 1)) * cell}
          cy={pad + Math.floor(i / (z + 1)) * cell}
          r={5}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

const RPS_EMOJI: Record<RpsPick, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
function Rps({ g, seat, canPlay, onMove, me, directory }: BoardProps) {
  const b = g.board as {
    picked: boolean[];
    rounds: { picks: RpsPick[]; winner: number | null }[];
    scores: number[];
    target: number;
  };
  const last = b.rounds.at(-1);
  return (
    <div className="w-full space-y-3 text-center" data-testid="rps-board">
      {last ? (
        <div className="flex items-center justify-center gap-4">
          {last.picks.map((p, i) => (
            <div
              key={i}
              className={cn('rounded-2xl px-4 py-2', last.winner === i && 'bg-success/15')}
            >
              <div className="text-5xl">{RPS_EMOJI[p]}</div>
              <div className="text-meta text-text-muted">{first(g.players[i]!, directory, me)}</div>
            </div>
          ))}
        </div>
      ) : null}
      <p className="text-label text-text">
        Round {b.rounds.length + (g.status === 'active' ? 1 : 0)} · first to {b.target}
      </p>
      {g.status === 'active' ? (
        seat >= 0 && !b.picked[seat] ? (
          <div className="flex justify-center gap-2">
            {RPS_PICKS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={!canPlay}
                onClick={() => onMove({ pick: p })}
                aria-label={p}
                className="flex size-20 flex-col items-center justify-center rounded-2xl border border-border bg-surface text-4xl transition hover:-translate-y-1 hover:border-accent hover:shadow-md disabled:opacity-50"
              >
                {RPS_EMOJI[p]}
                <span className="text-meta capitalize text-text-muted">{p}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-meta text-text-muted">
            {seat >= 0
              ? `You picked ✓ Waiting for ${g.players
                  .filter((_, i) => !b.picked[i])
                  .map((u) => first(u, directory, me))
                  .join(' & ')}…`
              : `${b.picked.filter(Boolean).length} of 2 picked`}
          </p>
        )
      ) : null}
      <div className="flex flex-wrap justify-center gap-1">
        {b.rounds.map((r, i) => (
          <span key={i} className="rounded-full bg-surface px-2 py-0.5 text-meta text-text-muted">
            {RPS_EMOJI[r.picks[0]!]} {RPS_EMOJI[r.picks[1]!]}
          </span>
        ))}
      </div>
    </div>
  );
}

function Quiz({ g, seat, canPlay, onMove, me, directory }: BoardProps) {
  const b = g.board as {
    index: number;
    total: number;
    current: { category: string; q: string; options: string[] } | null;
    answered: boolean[];
    history: {
      q: string;
      options: string[];
      correct: number;
      answers: (number | null)[];
      gained: number[];
    }[];
    scores: number[];
  };
  const prev = b.history.at(-1);
  const answered = seat >= 0 && b.answered[seat];
  return (
    <div className="w-full space-y-3" data-testid="quiz-board">
      {prev ? (
        <div className="rounded-xl bg-surface p-2 text-meta">
          <p className="text-text-muted">
            Last answer: <b className="text-success">{prev.options[prev.correct]}</b>
          </p>
          <p className="text-text-muted">
            {g.players
              .map(
                (u, i) =>
                  `${first(u, directory, me)} ${prev.gained[i] ? `+${prev.gained[i]}` : '✗'}`,
              )
              .join(' · ')}
          </p>
        </div>
      ) : null}
      {b.current ? (
        <>
          <div className="flex items-center justify-between text-meta text-text-muted">
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-accent">
              {b.current.category}
            </span>
            <span>
              Question {b.index + 1} of {b.total}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${(b.index / b.total) * 100}%` }}
            />
          </div>
          <p className="text-body font-semibold text-text">{b.current.q}</p>
          <div className="grid grid-cols-2 gap-2">
            {b.current.options.map((o, i) => (
              <button
                key={i}
                type="button"
                disabled={!canPlay || answered}
                onClick={() => onMove({ answer: i })}
                className="rounded-xl border border-border bg-surface px-3 py-2.5 text-left text-label text-text transition hover:border-accent hover:bg-accent/10 disabled:opacity-60"
              >
                <span className="mr-1.5 font-bold text-text-muted">{'ABCD'[i]}</span>
                {o}
              </button>
            ))}
          </div>
          <p className="text-meta text-text-muted">
            {b.answered.filter(Boolean).length} of {b.answered.length} answered
            {answered ? ' · waiting for the others' : ''}
          </p>
          {seat === 0 && answered && g.status === 'active' ? (
            <Button size="sm" variant="secondary" onClick={() => onMove({ next: true })}>
              Move on without them
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function WordGuess({ g, seat, canPlay, onMove }: BoardProps) {
  const b = g.board as {
    pattern: (string | null)[];
    hint: string;
    guessed: string[];
    misses: number;
    maxMisses: number;
    word: string | null;
  };
  const [solve, setSolve] = React.useState('');
  return (
    <div className="w-full space-y-3 text-center" data-testid="word-board">
      <p className="text-meta text-text-muted">
        Hint: <b className="text-text">{b.hint}</b> · {b.pattern.length} letters
      </p>
      <div className="flex flex-wrap justify-center gap-1">
        {b.pattern.map((l, i) => (
          <span
            key={i}
            className={cn(
              'flex h-10 w-8 items-center justify-center rounded-md border-b-4 text-xl font-bold',
              l
                ? 'border-accent bg-accent/10 text-text'
                : 'border-border bg-surface text-transparent',
            )}
          >
            {l ?? '_'}
          </span>
        ))}
      </div>
      <p className="text-lg" aria-label={`${b.maxMisses - b.misses} guesses left`}>
        {Array.from({ length: b.maxMisses }, (_, i) =>
          i < b.maxMisses - b.misses ? '❤️' : '🖤',
        ).join(' ')}
      </p>
      {g.status === 'active' ? (
        <>
          <div className="mx-auto grid max-w-[320px] grid-cols-9 gap-1">
            {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => {
              const used = b.guessed.includes(l);
              const hit = used && b.pattern.includes(l);
              return (
                <button
                  key={l}
                  type="button"
                  disabled={!canPlay || used}
                  onClick={() => onMove({ letter: l })}
                  className={cn(
                    'h-8 rounded-md text-label font-semibold transition',
                    used
                      ? hit
                        ? 'bg-success/25 text-success'
                        : 'bg-surface text-text-subtle line-through'
                      : 'bg-surface text-text hover:bg-accent/15',
                  )}
                >
                  {l}
                </button>
              );
            })}
          </div>
          {seat >= 0 ? (
            <form
              className="flex justify-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (solve.trim()) onMove({ solve: solve.trim() });
                setSolve('');
              }}
            >
              <input
                value={solve}
                onChange={(e) => setSolve(e.target.value.replace(/[^a-z]/gi, ''))}
                placeholder="Know it? Type the word"
                disabled={!canPlay}
                className="h-8 w-48 rounded-md border border-border bg-surface px-2 text-label uppercase text-text placeholder:normal-case"
              />
              <Button size="sm" type="submit" disabled={!canPlay || !solve.trim()}>
                Solve
              </Button>
            </form>
          ) : null}
        </>
      ) : b.word ? (
        <p className="text-label text-text-muted">
          The word was <b className="text-text">{b.word}</b>
        </p>
      ) : null}
    </div>
  );
}

function Memory({ g, canPlay, onMove }: BoardProps) {
  const b = g.board as {
    cards: { face: string | null; owner: number | null }[];
    flipped: number[];
    shown: number[];
  };
  const cols = b.cards.length > 16 ? 5 : 4;
  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      data-testid="memory-board"
    >
      {b.cards.map((c, i) => {
        const up = c.face !== null;
        return (
          <button
            key={i}
            type="button"
            aria-label={up ? `Card ${i + 1}, ${c.face}` : `Card ${i + 1}, face down`}
            disabled={!canPlay || c.owner !== null || b.flipped.includes(i)}
            onClick={() => onMove({ card: i })}
            className={cn(
              'flex size-[60px] items-center justify-center rounded-xl text-3xl shadow-sm transition',
              up
                ? 'bg-surface'
                : 'bg-gradient-to-br from-pink-500 to-amber-500 text-white hover:-translate-y-0.5 hover:shadow-md',
              b.shown.includes(i) && 'ring-2 ring-danger',
            )}
            style={
              c.owner !== null
                ? { boxShadow: `inset 0 0 0 3px ${SEAT_COLORS[c.owner]}` }
                : undefined
            }
          >
            {up ? c.face : '?'}
          </button>
        );
      })}
    </div>
  );
}
