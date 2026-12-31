'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Clock,
  Layers,
  MessageCircle,
  Play,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_LOOKS,
  CENTER_IDS,
  GAME_GENRES,
  HUB_MODE_LABELS,
  hasLevels,
  INVITE_REASON_LABEL,
  categoryTitle,
  gameGenres,
  gameTimeLabel,
  guestGameOk,
  hubGameTitle,
  isLiveGame,
  localGameOk,
  maxComputers,
  playersLabel,
  playsWithOthers,
  quizRoomSettings,
  quizVariant,
  roomComputersOk,
  type Difficulty,
  type GamesHub,
  type HubGame,
  type HubMode,
  type InvitablePeople,
  type InvitablePerson,
  type RoomView,
  type UnfinishedGame,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, PersonLink, cn, useToast } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { avatarUrl } from '../workspace/helpers';
import { ChessOptions, readChessChoice, type ChessChoice } from './chess-options';
import { CompanyBoard, RewardTableCard } from './company-board';
import { ContinuePlaying } from './continue-playing';
import { GameArt, LevelPicker } from './game-art';
import { GameChatPanel } from './game-chat';
import { GuideButton } from './game-guide';
import { JigdiPicturePicker } from './jigdi-board';
import { LookPicker } from './look-picker';
import { WaysToPlay } from './match/arena';
import type { SoloExtra } from './play';
import { PlayViewChoice } from './play-view';

export function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full border px-4 py-1.5 text-label font-medium transition',
        active
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface hover:border-accent',
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- game detail: pick a mode

/** A game's own screen: what it is, how it is played, and every way to start it. */
export function GameDetail({
  game: g,
  hub,
  onClose,
  onSolo,
  onRoom,
  onLocal,
  onResume,
  back,
}: {
  game: HubGame;
  /** Where the back button goes, in words. */
  back: string;
  hub: GamesHub | null;
  onClose: () => void;
  onResume: (x: UnfinishedGame) => void;
  onSolo: (mode: 'solo' | 'computer', d: Difficulty, extra: SoloExtra) => void;
  /** Two people on this device. */
  onLocal: (chess?: ChessChoice) => void;
  onRoom: (roomId: string) => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [difficulty, setDifficulty] = React.useState<Difficulty>('medium');
  const [variant, setVariant] = React.useState<string | undefined>(g.variants?.[0]?.id);
  // Two-choice variants (Quiz arena: format, then topic).
  const [axis, setAxis] = React.useState<string[]>(
    () => g.axes?.map((a) => a.options[0]!.id) ?? [],
  );
  React.useEffect(() => {
    if (g.axes) setVariant(axis.join('.'));
  }, [g.axes, axis]);
  const [art, setArt] = React.useState<number | null>(null);
  const [photo, setPhoto] = React.useState<string | null>(null);
  const roomModes = g.modes.filter(
    (m): m is 'two' | 'group' | 'teams' => m === 'two' || m === 'group' || m === 'teams',
  );
  const [mode, setMode] = React.useState<HubMode>(g.modes[0]!);
  const [invite, setInvite] = React.useState<string[]>([]);
  const [teams, setTeams] = React.useState<Record<string, number>>({});
  const [visibility, setVisibility] = React.useState<'private' | 'public'>('private');
  const [busy, setBusy] = React.useState(false);
  const [chat, setChat] = React.useState(false);
  const options = React.useRef<HTMLDivElement>(null);
  const [board, setBoard] = React.useState(false);
  // Computers at the table, and friends without an account (docs/game-guests.md).
  const [computers, setComputers] = React.useState(mode === 'computer' ? 1 : 0);
  const [guests, setGuests] = React.useState(false);
  // Two people on this device: nothing to set up or send.
  const [here, setHere] = React.useState(false);
  const [chess, setChess] = React.useState(readChessChoice);
  const isRoom = !here && (mode === 'two' || mode === 'group' || mode === 'teams');
  // Rooms can't use solo-only options (Quiz arena: Survival): fall back to the first other one.
  React.useEffect(() => {
    if (!g.axes || !isRoom) return;
    setAxis((cur) =>
      cur.map((x, i) => {
        const opts = g.axes![i]!.options;
        return opts.find((o) => o.id === x)?.solo ? opts.find((o) => !o.solo)!.id : x;
      }),
    );
  }, [g.axes, isRoom]);
  const max = mode === 'two' ? 2 : g.players.max;
  const need = mode === 'two' ? 1 : Math.max(0, g.players.min - 1);
  const canGuests = !!hub?.settings.guestLinks && guestGameOk(g) && mode !== 'teams';
  const mostComputers =
    mode === 'computer'
      ? maxComputers(g)
      : mode === 'group' && roomComputersOk(g)
        ? Math.min(3, max - 1 - invite.length)
        : 0;
  const leastComputers = mode === 'computer' ? 1 : 0;
  const robots = Math.min(mostComputers, Math.max(leastComputers, computers));

  /** Quick match: play whoever is waiting for this game, or wait for the next one. */
  const quick = async () => {
    setBusy(true);
    try {
      const r = await api.quickMatch(g.id);
      toast({
        title: r.matched
          ? 'Matched! Your game is starting'
          : 'Waiting for someone to join. You’ll hear when they do',
        tone: r.matched ? 'success' : 'info',
      });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.createRoom({
        game: g.id,
        mode: mode as 'two' | 'group' | 'teams',
        invite,
        visibility,
        ...(robots ? { computers: robots } : {}),
        ...(canGuests && guests ? { guests: true } : {}),
        ...(mode === 'teams'
          ? { teams: invite.map((u, i) => teams[u] ?? (i % 2 === 0 ? 1 : 0)), hostTeam: 0 }
          : {}),
        ...(g.id === 'chess' ? { settings: { clock: chess.clock } } : {}),
        ...(g.settings
          ? {
              settings: {
                ...g.settings,
                ...(g.room === 'arena' ? { difficulty, ...(variant ? { variant } : {}) } : {}),
                ...(robots ? { difficulty } : {}),
                ...(g.id === 'quiz' && variant && quizVariant(variant)
                  ? quizRoomSettings(quizVariant(variant)!.format, quizVariant(variant)!.topic)
                  : {}),
              },
            }
          : {}),
      });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const look = CATEGORY_LOOKS[g.category];
  const others = playsWithOthers(g);
  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 pb-10 sm:p-6"
      data-testid="game-detail"
    >
      <Button variant="ghost" size="sm" className="self-start" onClick={onClose}>
        <ArrowLeft /> {back}
      </Button>
      <section
        className="relative overflow-hidden rounded-3xl text-white shadow-lg"
        style={{ background: `linear-gradient(120deg, ${look.from}, ${look.to})` }}
      >
        <div className="absolute inset-y-0 right-0 w-[70%] opacity-40 [mask-image:linear-gradient(to_right,transparent,black_60%)] sm:w-[56%] sm:opacity-100 sm:[mask-image:linear-gradient(to_right,transparent,black_35%)]">
          <GameArt game={g} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-transparent" />
        <div className="relative flex min-h-56 max-w-xl flex-col justify-end gap-2.5 p-5 sm:min-h-64 sm:p-8">
          <span className="w-fit rounded-full bg-white/20 px-3 py-1 text-meta backdrop-blur">
            {categoryTitle(g)}
          </span>
          <h1 className="font-display text-headline font-medium leading-tight sm:text-display">
            {g.emoji} {g.title}
          </h1>
          <p className="text-body text-white/90">{g.blurb}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-label [&_svg]:size-4">
            <span className="inline-flex items-center gap-1.5">
              <Users /> {playersLabel(g)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock /> {gameTimeLabel(g)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Layers /> {hasLevels(g) ? 'Six levels' : 'One level'}
            </span>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* An unfinished game of this one: carry on, or start a new one (the old one stays). */}
          <ContinuePlaying
            game={g.id}
            title="You have an unfinished game"
            onResume={onResume}
            onStarted={onResume}
          />
          <WaysToPlay
            game={g}
            difficulty={difficulty}
            onRoom={onRoom}
            onFriends={() => {
              setHere(false);
              setMode('two');
              setTimeout(
                () => options.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                50,
              );
            }}
            onComputer={
              g.modes.includes('computer')
                ? (level) =>
                    onSolo('computer', level, {
                      variant,
                      art: null,
                      photo: null,
                      ...(g.id === 'chess' ? { chess } : {}),
                    })
                : null
            }
          />
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div ref={options}>
              <div className="mb-1.5 text-label font-medium">All ways to play</div>
              <div className="flex flex-wrap gap-2">
                {g.modes.map((m) => (
                  <Chip
                    key={m}
                    active={!here && mode === m}
                    onClick={() => {
                      setHere(false);
                      setMode(m);
                    }}
                  >
                    {m === 'two' && localGameOk(g) ? 'Online' : HUB_MODE_LABELS[m]}
                  </Chip>
                ))}
                {localGameOk(g) ? (
                  <Chip active={here} onClick={() => setHere(true)}>
                    Two players, this device
                  </Chip>
                ) : null}
                {g.modes.includes('two') && hub?.settings.publicRooms ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy}
                    disabled={busy}
                    onClick={() => void quick()}
                    data-testid="quick-match"
                  >
                    <Zap /> Quick match
                  </Button>
                ) : null}
              </div>
            </div>
            {g.id === 'chess' ? (
              <ChessOptions value={chess} onChange={setChess} colour={!here && !isRoom} />
            ) : null}
            {!here && mostComputers > leastComputers ? (
              <div>
                <div className="mb-1.5 text-label font-medium">Computer players</div>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="Computer players"
                >
                  {Array.from({ length: mostComputers - leastComputers + 1 }, (_, i) => {
                    const n = i + leastComputers;
                    return (
                      <Chip key={n} active={robots === n} onClick={() => setComputers(n)}>
                        {n === 0 ? 'None' : `🤖 ${n}`}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {!here && (!isRoom || g.room === 'arena' || robots > 0) && g.difficulty ? (
              <div>
                <div className="mb-1.5 text-label font-medium">Difficulty</div>
                <LevelPicker game={g.id} value={difficulty} onChange={setDifficulty} />
              </div>
            ) : null}
            {g.axes
              ? g.axes.map((ax, k) => (
                  <div key={ax.label}>
                    <div className="mb-1.5 text-label font-medium">{ax.label}</div>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={ax.label}>
                      {ax.options
                        .filter((o) => !isRoom || !o.solo)
                        .map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            role="radio"
                            aria-checked={axis[k] === o.id}
                            title={o.blurb}
                            onClick={() =>
                              setAxis((cur) => cur.map((x, i) => (i === k ? o.id : x)))
                            }
                            data-testid={`axis-${o.id}`}
                            className={cn(
                              'flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-label font-medium transition',
                              axis[k] === o.id
                                ? 'border-accent bg-accent-soft'
                                : 'border-border hover:border-accent',
                            )}
                          >
                            <span aria-hidden>{o.emoji}</span> {o.title}
                          </button>
                        ))}
                    </div>
                    {ax.options.find((o) => o.id === axis[k])?.blurb ? (
                      <div className="mt-1 text-meta text-text-muted">
                        {ax.options.find((o) => o.id === axis[k])!.blurb}
                      </div>
                    ) : null}
                  </div>
                ))
              : null}
            {(!isRoom || g.room === 'arena') && g.variants?.length && !g.axes ? (
              <div>
                <div className="mb-1.5 text-label font-medium">Way to play</div>
                <div
                  className="grid gap-2 sm:grid-cols-2"
                  role="radiogroup"
                  aria-label="Way to play"
                >
                  {g.variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      role="radio"
                      aria-checked={variant === v.id}
                      onClick={() => setVariant(v.id)}
                      data-testid={`variant-${v.id}`}
                      className={cn(
                        'flex items-start gap-2 rounded-xl border-2 p-2.5 text-left transition',
                        variant === v.id
                          ? 'border-accent bg-accent-soft'
                          : 'border-border hover:border-accent',
                      )}
                    >
                      <span className="text-2xl leading-none">{v.emoji}</span>
                      <span>
                        <span className="block text-label font-medium">{v.title}</span>
                        <span className="block text-meta text-text-muted">{v.blurb}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <LookPicker flat={(CENTER_IDS as readonly string[]).includes(g.id)} />
            {!isRoom && g.board === 'jigdi' ? (
              <JigdiPicturePicker
                custom={variant === 'custom'}
                art={art}
                onArt={setArt}
                photo={photo}
                onPhoto={setPhoto}
              />
            ) : null}
            {isRoom ? (
              <>
                <PeoplePicker
                  selected={invite}
                  max={max - 1}
                  onChange={setInvite}
                  teams={mode === 'teams' ? teams : undefined}
                  onTeam={(u, t) => setTeams((x) => ({ ...x, [u]: t }))}
                />
                {canGuests ? (
                  <label className="flex items-start gap-2 text-body">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={guests}
                      onChange={(e) => setGuests(e.target.checked)}
                      data-testid="invite-guests"
                    />
                    <span>
                      Invite friends outside SampConnect
                      <span className="block text-meta text-text-muted">
                        You get a private link to share. They play in their browser, no account
                        needed.
                      </span>
                    </span>
                  </label>
                ) : null}
                {hub?.settings.publicRooms && mode !== 'two' ? (
                  <label className="flex items-center gap-2 text-body">
                    <input
                      type="checkbox"
                      checked={visibility === 'public'}
                      onChange={(e) => setVisibility(e.target.checked ? 'public' : 'private')}
                    />
                    Let anyone in the workspace join (open game)
                  </label>
                ) : null}
                <div className="text-meta text-text-muted">
                  {guests && canGuests
                    ? 'You start the game from the waiting room when your friends are in.'
                    : mode === 'two'
                      ? 'The game starts as soon as they accept.'
                      : `Needs ${g.players.min} to start, up to ${max}. You start it from the waiting room.`}
                </div>
              </>
            ) : null}
            <PlayViewChoice className="max-sm:self-center" />
            <div className="flex flex-wrap gap-2 border-t border-border pt-4 [&>button]:max-sm:w-full">
              {isRoom ? (
                <Button
                  size="lg"
                  loading={busy}
                  disabled={
                    busy ||
                    (visibility === 'private' &&
                      !(guests && canGuests) &&
                      invite.length + robots < need)
                  }
                  onClick={() => void create()}
                  data-testid="create-room"
                >
                  <UserPlus /> {mode === 'two' ? 'Send challenge' : 'Create game'}
                </Button>
              ) : (
                <Button
                  size="lg"
                  disabled={g.board === 'jigdi' && variant === 'custom' && !photo}
                  onClick={() =>
                    here
                      ? onLocal(g.id === 'chess' ? chess : undefined)
                      : onSolo(mode as 'solo' | 'computer', difficulty, {
                          variant,
                          computers: mode === 'computer' ? robots : undefined,
                          art: g.board === 'jigdi' && variant !== 'custom' ? art : null,
                          photo: variant === 'custom' ? photo : null,
                          chess: g.id === 'chess' ? chess : undefined,
                        })
                  }
                  data-testid="play-now"
                >
                  <Play /> Play now
                </Button>
              )}
            </div>
          </section>
        </div>
        <aside className="flex min-w-0 flex-col gap-4">
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="mb-2 text-label font-medium">How to play</h2>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body text-text-muted">
              {g.howTo.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
            <div className="mt-3">
              <GuideButton id={g.id} />
            </div>
            {others ? (
              <p className="mt-3 rounded-xl bg-surface-raised px-3 py-2 text-meta text-text-muted">
                {isLiveGame(g.id)
                  ? 'With others you are in the same game at the same time.'
                  : g.room === 'arena'
                    ? 'With others everybody plays the same round, and the best score wins.'
                    : 'With others you play at one table, and everybody sees every move.'}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-1.5 text-meta text-text-muted">
              {gameGenres(g).map((k) => {
                const x = GAME_GENRES.find((y) => y.id === k)!;
                return (
                  <span key={k} className="rounded-full bg-surface-raised px-2 py-0.5">
                    {x.emoji} {x.title}
                  </span>
                );
              })}
            </div>
          </section>
          <RewardTableCard gameId={g.id} />
          <div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setBoard((b) => !b)}
              aria-expanded={board}
              data-testid="game-leaderboard"
              className="max-[359px]:h-auto max-[359px]:max-w-full max-[359px]:whitespace-normal"
            >
              <Trophy /> {board ? 'Hide leaderboard' : 'Leaderboard for this game'}
            </Button>
            {board && hub ? (
              <div className="mt-3">
                <CompanyBoard games={hub.games} initialGame={g.id} />
              </div>
            ) : null}
          </div>
          {others ? (
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => setChat(true)}
              data-testid="open-game-chat"
            >
              <MessageCircle /> Players’ chat
            </Button>
          ) : null}
        </aside>
      </div>
      {chat ? <GameChatPanel game={g} onClose={() => setChat(false)} /> : null}
    </div>
  );
}

/** Opens Games in your other account (work ↔ SampConnect Network), when you have one. */
export const OtherAccountGames = React.createContext<{
  to: 'work' | 'network';
  go: () => void;
} | null>(null);

/**
 * Who you can invite comes from the server (`GET /v1/games/invitable`), so the list always
 * matches what the server accepts (docs/games-hub.md → "Who you can invite").
 */
export function PeoplePicker({
  selected,
  max,
  onChange,
  teams,
  onTeam,
  exclude = [],
}: {
  selected: string[];
  max: number;
  onChange: (ids: string[]) => void;
  teams?: Record<string, number>;
  onTeam?: (userId: string, team: number) => void;
  exclude?: string[];
}) {
  const api = useGamesApi();
  const other = React.useContext(OtherAccountGames);
  const [q, setQ] = React.useState('');
  const [data, setData] = React.useState<InvitablePeople | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        void api
          .invitable(q.trim())
          .then((d) => live && (setData(d), setFailed(false)))
          .catch(() => live && setFailed(true)),
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, q]);
  // Keep the people already picked visible while the search changes.
  const [picked, setPicked] = React.useState<Map<string, InvitablePerson>>(new Map());
  const people = (data?.people ?? []).filter((p) => !exclude.includes(p.userId));
  const toggle = (p: InvitablePerson) => {
    const id = p.userId;
    if (!selected.includes(id)) setPicked((m) => new Map(m).set(id, p));
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : selected.length >= max
          ? selected
          : [...selected, id],
    );
  };
  const shown = [
    ...selected
      .filter((id) => !people.some((p) => p.userId === id))
      .map((id) => picked.get(id))
      .filter((p): p is InvitablePerson => !!p),
    ...people,
  ];
  const emptyText = q
    ? `No one matching “${q}” can be invited.`
    : data?.account === 'network'
      ? 'No one to invite yet. You can invite your connections, colleagues from your organization, people who follow you and people you chat with.'
      : 'No one to invite yet. Here you can invite active colleagues in your workspace.';
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-label font-medium">
        <span>Invite people</span>
        <span className="text-meta font-normal text-text-muted">
          {selected.length} of {max} picked
        </span>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name, @ID or title"
        aria-label="Search people to invite"
        className="mb-2 h-9 w-full rounded-lg border border-border bg-surface px-3 text-body outline-none focus:border-accent"
      />
      <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
        {shown.length ? (
          shown.map((p) => {
            const on = selected.includes(p.userId);
            return (
              <div
                key={p.userId}
                className={cn('flex items-center gap-3 px-3 py-2', on && 'bg-accent-soft')}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(p)}
                    disabled={!on && selected.length >= max}
                  />
                  <Avatar
                    size="sm"
                    name={p.displayName}
                    src={avatarUrl(p.avatarUrl)}
                    userId={p.userId}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-medium">
                      <PersonLink userId={p.userId} name={p.displayName} />
                      {p.handle ? (
                        <span className="ml-1 font-normal text-text-muted">@{p.handle}</span>
                      ) : null}
                    </span>
                    {p.title ? (
                      <span className="block truncate text-meta text-text-muted">{p.title}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-meta text-text-muted">
                    {INVITE_REASON_LABEL[p.reason]}
                  </span>
                </label>
                {teams && on && onTeam ? (
                  <select
                    value={teams[p.userId] ?? 1}
                    onChange={(e) => onTeam(p.userId, Number(e.target.value))}
                    className="h-8 rounded-md border border-border bg-surface px-2 text-meta"
                    aria-label={`Team for ${p.displayName}`}
                  >
                    <option value={0}>Your team</option>
                    <option value={1}>Other team</option>
                  </select>
                ) : null}
              </div>
            );
          })
        ) : (
          <div className="p-4 text-center text-meta text-text-muted">
            {failed
              ? 'Couldn’t load people. Check your connection.'
              : data
                ? emptyText
                : 'Loading…'}
          </div>
        )}
      </div>
      {data?.notTakingInvites ? (
        <p className="mt-1.5 text-meta text-text-muted">
          {data.notTakingInvites === 1 ? '1 person has' : `${data.notTakingInvites} people have`}{' '}
          turned off game invites.
        </p>
      ) : null}
      {other ? (
        <p className="mt-1.5 text-meta text-text-muted">
          {other.to === 'network'
            ? 'Friends outside your organization are in your SampConnect Network account. '
            : 'Colleagues without a Network profile are in your organization account. '}
          <button type="button" className="font-medium text-accent underline" onClick={other.go}>
            {other.to === 'network' ? 'Play with connections' : 'Play with your organization'}
          </button>
        </p>
      ) : null}
    </div>
  );
}

export function InviteMore({ room, onClose }: { room: RoomView; onClose: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [ids, setIds] = React.useState<string[]>([]);
  const taken = room.members
    .filter((m) => m.status === 'joined' || m.status === 'invited')
    .map((m) => m.userId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Invite to ${hubGameTitle(room.game)}`} className="max-w-lg">
        <PeoplePicker
          selected={ids}
          max={Math.max(0, room.max - taken.length)}
          onChange={setIds}
          exclude={taken}
        />
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!ids.length}
            onClick={() =>
              void api
                .act(room.roomId, { action: 'invite', userIds: ids })
                .then(onClose)
                .catch((e: Error) => toast({ title: e.message, tone: 'danger' }))
            }
          >
            Send invites
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
