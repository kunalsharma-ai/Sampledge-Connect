'use client';
/**
 * Who is online and challenges (docs/multiplayer.md → Online players, Challenges): the list with
 * what everybody is doing now, search by player name, and one press to ask somebody for a game.
 */
import * as React from 'react';
import { useMatchRing } from './ring';
import { Ban, Check, Hourglass, Search, Swords, X } from 'lucide-react';
import {
  anyGameById,
  hubGameTitle,
  type GameChallenge,
  type OnlinePlayer,
  type OnlinePlayers,
  type PlayerState,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { rankStep } from '@/lib/player-ranks';
import { useEngineChange } from '@/lib/engine';
import { useGamesApi } from '@/lib/games-hub';
import { useClock } from './clock';
import { useFinder, type Section } from './finder';
import { Emblem } from '../../ranks/emblem';
import { PlayerFace, recordLine } from './player-face';
import './match.css';

const EVERY_MS = 8_000;

/** Fresh while the screen is open; with `q` players of that name. */
export function useOnlinePlayers(section: Section | null, q = '', friends = false) {
  const api = useGamesApi();
  const [list, setList] = React.useState<OnlinePlayers | null>(null);
  const [failed, setFailed] = React.useState(false);
  // Somebody came, went or started looking: at once, not with the next look.
  const [news, tell] = React.useReducer((x: number) => x + 1, 0);
  useEngineChange(['gameLobby'], () => document.visibilityState === 'visible' && tell());
  React.useEffect(() => {
    let live = true;
    const load = () =>
      void api.match
        .players(section, q, friends)
        .then((l) => {
          if (!live) return;
          setList(l);
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    // Typing: only the last word is asked for.
    const first = setTimeout(load, q ? 300 : 0);
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, EVERY_MS);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [api, section, q, friends, news]);
  return { list, failed };
}

export const PLAYER_LOOK: Record<PlayerState, { label: string; dot: string }> = {
  available: { label: 'Free to play', dot: 'bg-emerald-500' },
  searching: { label: 'Looking for a match', dot: 'bg-emerald-500 sc-match-live' },
  playing: { label: 'In a match', dot: 'bg-amber-400' },
  busy: { label: 'Online, busy', dot: 'bg-teal-500' },
  offline: { label: 'Offline', dot: 'bg-slate-400' },
};
export const doing = (p: OnlinePlayer) =>
  p.state === 'searching'
    ? `Looking for ${p.game ? hubGameTitle(p.game) : 'any game'}`
    : p.state === 'playing' && p.game
      ? `Playing ${hubGameTitle(p.game)}`
      : PLAYER_LOOK[p.state].label;

/** One player: who, what they do now, and the button that starts a game with them. */
export function PlayerRow({
  player: p,
  section,
  game,
}: {
  player: OnlinePlayer;
  section: Section;
  /** On a game's own screen: the challenge is for this game, with one press. */
  game?: string;
}) {
  const finder = useFinder();
  const waiting = finder?.asked?.key === p.key;
  return (
    <li
      className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-bg px-3 py-2.5"
      data-testid="online-player"
      data-state={p.state}
    >
      <button
        type="button"
        onClick={() => finder?.openProfile(p.key)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
        title={`${p.name}: gaming profile`}
        data-testid="player-profile"
      >
        <span className="relative shrink-0">
          <PlayerFace avatar={p.avatar} name={p.name} size={44} />
          <span
            className={cn(
              'absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-bg',
              PLAYER_LOOK[p.state].dot,
            )}
            aria-hidden
          />
        </span>
        <span className="block min-w-0 flex-1">
          <span className="block truncate text-label font-semibold">{p.name}</span>
          {p.friend ? <span className="block truncate text-meta">{p.friend}</span> : null}
          {p.standing ? (
            <span
              className="flex min-w-0 items-center gap-1 text-meta"
              data-testid="player-standing"
            >
              <Emblem system={section} art={p.standing.rank.art} size={18} />
              <span className="truncate">
                {p.standing.rank.title}
                <span className="text-text-muted">
                  {' · '}
                  {p.standing.wins} {p.standing.wins === 1 ? 'win' : 'wins'}
                  {p.standing.winRate === null ? '' : ` · ${p.standing.winRate}%`}
                </span>
              </span>
            </span>
          ) : null}
          <span className="block truncate text-meta text-text-muted">{doing(p)}</span>
          {p.likes.length && !game ? (
            <span className="block truncate text-meta" title="Played last">
              {p.likes.map((g) => (
                <span key={g} className="mr-1" title={hubGameTitle(g)}>
                  {anyGameById(g)?.emoji}
                </span>
              ))}
            </span>
          ) : null}
        </span>
      </button>
      {waiting ? (
        <span className="text-meta font-semibold text-accent">Asked…</span>
      ) : p.open ? (
        <Button
          size="sm"
          disabled={!finder}
          onClick={() => (game ? void finder?.ask(p, game) : finder?.challenge(p, section))}
          data-testid="challenge-player"
        >
          <Swords className="max-[400px]:hidden" /> Challenge
        </Button>
      ) : null}
    </li>
  );
}

const SHOW = 6;

const SORTS = {
  free: 'Free first',
  rank: 'Highest rank',
  wins: 'Most wins',
  rate: 'Best win rate',
} as const;
type Sort = keyof typeof SORTS;
const worth = (p: OnlinePlayer, by: Sort) =>
  by === 'rank'
    ? (p.standing?.rank.rank ?? 0)
    : by === 'wins'
      ? (p.standing?.wins ?? -1)
      : (p.standing?.winRate ?? -1);

/** Everybody who is online, to look through and challenge; `game`: for one game. */
export function OnlinePlayersCard({ section, game }: { section: Section; game?: string }) {
  const [free, setFree] = React.useState(false);
  const [sort, setSort] = React.useState<Sort>('free');
  const [q, setQ] = React.useState('');
  const [all, setAll] = React.useState(false);
  const { list, failed } = useOnlinePlayers(section, q.trim());
  if (!list) return null;
  const found = list.players.filter((p) => !free || p.open);
  if (sort !== 'free') found.sort((a, b) => worth(b, sort) - worth(a, sort));
  const few = game ? 4 : SHOW;
  const show = all || q.trim() ? found : found.slice(0, few);
  const count = (n: number, label: string, dot: string) =>
    n ? (
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <span className={cn('size-2 rounded-full', dot)} aria-hidden />
        <b className="tabular-nums">{n}</b> {label}
      </span>
    ) : null;
  return (
    <section
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4"
      id="online-players"
      data-testid="online-players"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="flex items-center gap-2 text-title font-bold">
          <span
            className={cn(
              'size-2.5 rounded-full',
              list.online ? 'sc-match-live bg-emerald-500' : 'bg-slate-400',
            )}
            aria-hidden
          />
          {game ? 'Challenge somebody online' : 'Online now'}{' '}
          <span className="tabular-nums">({list.online})</span>
        </h2>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-text-muted">
          {count(list.available, 'free', PLAYER_LOOK.available.dot)}
          {count(list.searching, 'looking', 'bg-emerald-500')}
          {count(list.playing, 'in a match', PLAYER_LOOK.playing.dot)}
          {count(list.busy, 'busy', PLAYER_LOOK.busy.dot)}
        </div>
        <label className="relative w-full sm:ml-auto sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value.slice(0, 40))}
            placeholder="Name or Player ID"
            aria-label="Find a player by name"
            className="h-10 w-full rounded-full border border-border bg-bg pl-9 pr-4 text-body outline-none focus:border-accent"
            data-testid="player-search"
          />
        </label>
      </div>
      {list.players.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-meta">
          <button
            type="button"
            aria-pressed={free}
            onClick={() => setFree((x) => !x)}
            className={cn(
              'min-h-8 rounded-full border px-3',
              free ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent',
            )}
            data-testid="players-free"
          >
            I can challenge now
          </button>
          <label className="flex items-center gap-1.5">
            <span className="text-text-muted">Sort</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="h-8 rounded-full border border-border bg-surface px-2"
              data-testid="players-sort"
            >
              {Object.entries(SORTS).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {show.length ? (
        <ul className={cn('grid gap-2 sm:grid-cols-2', !game && 'xl:grid-cols-3')}>
          {show.map((p) => (
            <PlayerRow key={p.key} player={p} section={section} game={game} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-bg px-3 py-4 text-center text-body text-text-muted">
          {q.trim()
            ? 'No player with this name or Player ID.'
            : list.players.length
              ? 'Nobody can be challenged at this moment.'
              : 'No other player is online at this moment. Press Find an opponent: the next one gets you.'}
        </p>
      )}
      {failed ? (
        <p className="text-meta text-text-muted">The list is not up to date. We try again.</p>
      ) : null}
      {!q.trim() && found.length > few ? (
        <Button size="sm" variant="ghost" onClick={() => setAll((x) => !x)}>
          {all ? 'Show less' : `Show all ${found.length}`}
        </Button>
      ) : null}
    </section>
  );
}

/** While you search: somebody who is free can be asked straight away. */
export function FreePlayers({ section }: { section: Section }) {
  const finder = useFinder();
  const { list } = useOnlinePlayers(section);
  const free = (list?.players ?? []).filter((p) => p.open && p.state === 'available').slice(0, 3);
  if (!free.length || !finder) return null;
  return (
    <div className="w-full max-w-sm" data-testid="free-players">
      <p className="mb-2 text-label font-semibold">Online now. Don’t want to wait? Ask them:</p>
      <ul className="flex flex-col gap-1.5">
        {free.map((p) => (
          <li
            key={p.key}
            className="flex items-center gap-2 rounded-xl bg-black/20 py-1.5 pl-2 pr-1.5 text-left"
          >
            <PlayerFace avatar={p.avatar} name={p.name} size={32} />
            <span className="min-w-0 flex-1 truncate text-label font-semibold">{p.name}</span>
            {finder.asked?.key === p.key ? (
              <span className="px-2 text-meta font-semibold">Asked…</span>
            ) : (
              <Button
                size="sm"
                className="bg-white text-[#05784E] hover:bg-white/90"
                onClick={() => finder.challenge(p, section)}
              >
                Challenge
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const corner =
  'sc-match-stage pointer-events-auto flex w-full flex-col gap-3 rounded-2xl p-4 text-white shadow-2xl';

/** Somebody asks you for a game, wherever you are in the app. */
export function ChallengeCard({
  challenge: c,
  serverNow,
  onAnswer,
}: {
  challenge: GameChallenge;
  serverNow: number;
  onAnswer: (action: 'accept' | 'decline' | 'block') => Promise<void>;
}) {
  const now = useClock(serverNow, 500);
  const [busy, setBusy] = React.useState(false);
  const left = Math.max(0, Math.ceil((c.expiresAt - now) / 1000));
  const total = Math.max(1, c.expiresAt - c.createdAt);
  useMatchRing(`challenge:${c.id}`);
  const go = async (a: 'accept' | 'decline' | 'block') => {
    setBusy(true);
    try {
      await onAnswer(a);
    } finally {
      setBusy(false);
    }
  };
  if (!left) return null;
  return (
    <div
      className={corner}
      role="alertdialog"
      aria-label={c.invite ? 'Invitation to a game' : 'Challenge'}
      data-testid="challenge-card"
    >
      <div className="flex items-center gap-3">
        <PlayerFace avatar={c.them.avatar} name={c.them.name} size={52} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold">{c.them.name}</div>
          <div className="text-label">
            {c.invite ? 'invites you to play' : 'challenges you to'} {anyGameById(c.game)?.emoji}{' '}
            {hubGameTitle(c.game)}
          </div>
          <div className="text-meta opacity-90">
            {rankStep('games', c.them.record.tier).title} · {recordLine(c.them.record)}
          </div>
        </div>
        <span className="self-start rounded-full bg-black/25 px-2.5 py-1 text-label font-bold tabular-nums">
          {left > 90 ? `${Math.ceil(left / 60)} min` : `${left}s`}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
        <div
          className="h-full rounded-full bg-white transition-[width] duration-500"
          style={{ width: `${Math.min(100, ((c.expiresAt - now) / total) * 100)}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          className="flex-1 bg-white text-[#05784E] hover:bg-white/90"
          disabled={busy}
          onClick={() => void go('accept')}
          data-testid="challenge-accept"
        >
          <Check /> {c.invite ? 'Join' : 'Accept'}
        </Button>
        <Button
          variant="ghost"
          className="flex-1 border border-white/40 text-white hover:bg-white/15 hover:text-white"
          disabled={busy}
          onClick={() => void go('decline')}
          data-testid="challenge-decline"
        >
          <X /> {c.invite ? 'Not now' : 'Decline'}
        </Button>
        <Button
          variant="ghost"
          className="text-white hover:bg-white/15 hover:text-white"
          disabled={busy}
          onClick={() => void go('block')}
          aria-label={`Block ${c.them.name}`}
          title="Block this player"
        >
          <Ban />
        </Button>
      </div>
    </div>
  );
}

/** You asked: how long they still have. */
export function AskedCard({
  challenge: c,
  serverNow,
  onCancel,
}: {
  challenge: GameChallenge;
  serverNow: number;
  onCancel: () => void;
}) {
  const now = useClock(serverNow, 500);
  const left = Math.max(0, Math.ceil((c.expiresAt - now) / 1000));
  return (
    <div className={corner} role="status" data-testid="challenge-asked">
      <div className="flex items-center gap-3">
        <PlayerFace avatar={c.them.avatar} name={c.them.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-label font-bold">Challenge sent to {c.them.name}</div>
          <div className="flex items-center gap-1.5 text-meta opacity-90">
            <Hourglass className="size-3.5 shrink-0" />
            <span className="truncate">
              {hubGameTitle(c.game)} · waiting for their yes ·{' '}
              {left > 90 ? `${Math.ceil(left / 60)} min` : `${left}s`}
            </span>
          </div>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="border border-white/40 text-white hover:bg-white/15 hover:text-white"
          onClick={onCancel}
          data-testid="challenge-cancel"
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
