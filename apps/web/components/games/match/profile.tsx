'use client';
/** The gaming profile (docs/multiplayer.md → Gaming profile): what a player did, by player name. */
import * as React from 'react';
import { Swords, UserPlus } from 'lucide-react';
import {
  anyGameById,
  hubGameTitle,
  type GamingProfile,
  type OnlinePlayer,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { rankStep } from '@/lib/player-ranks';
import { lastPlayed, useGamesApi } from '@/lib/games-hub';
import { Emblem } from '../../ranks/emblem';
import { useFinder, type Section } from './finder';
import { Medal } from '../game-art';
import { PLAYER_LOOK } from './online';
import { PlayerFace, recordLine } from './player-face';
import { PlayerCard } from '../../gaming-profile/card';
import './match.css';

const RESULT = {
  win: { label: 'W', name: 'Won', tone: 'bg-emerald-700 text-white' },
  loss: { label: 'L', name: 'Lost', tone: 'bg-red-700 text-white' },
  draw: { label: 'D', name: 'Draw', tone: 'bg-slate-600 text-white' },
};

export function GamingProfileDialog({
  player,
  section,
  onClose,
}: {
  /** Somebody from one of your lists; null: you. */
  player: string | null;
  section: Section;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const [p, setP] = React.useState<GamingProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    setP(null);
    setError(null);
    void api.match
      .profile(player)
      .then((x) => live && setP(x))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api, player]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Gaming profile"
        className="w-[min(640px,calc(100vw-2rem))]"
        bodyClassName="p-0"
      >
        {error ? (
          <StateView state="error" title="This profile didn’t open" description={error} />
        ) : !p ? (
          <StateView state="loading" title="Opening the profile…" />
        ) : (
          <Profile p={p} section={section} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Profile({
  p,
  section,
  onClose,
}: {
  p: GamingProfile;
  section: Section;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const finder = useFinder();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const invite = async () => {
    setBusy(true);
    try {
      finder?.setParty(await api.match.partyInvite({ key: p.key! }));
      toast({ title: `${p.name} is invited to your party`, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'info' });
    } finally {
      setBusy(false);
    }
  };
  const inParty = finder?.party?.party?.members.some((m) => m.key === p.key);
  const num = (value: React.ReactNode, label: string) => (
    <div className="flex min-w-0 flex-col items-center rounded-2xl bg-surface-raised px-2 py-3">
      <span className="text-heading font-black tabular-nums">{value}</span>
      <span className="text-center text-meta text-text-muted">{label}</span>
    </div>
  );
  const actions =
    !p.me && finder ? (
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-col">
        {p.open ? (
          <Button
            className="flex-1 bg-white text-[#4F46E5] hover:bg-white/90"
            onClick={() => {
              onClose();
              finder.challenge(asPlayer(p), section);
            }}
          >
            <Swords /> Challenge
          </Button>
        ) : null}
        {!inParty ? (
          <Button
            variant="ghost"
            className="flex-1 border border-white/40 text-white hover:bg-white/15 hover:text-white"
            disabled={busy}
            onClick={() => void invite()}
            data-testid="profile-party"
          >
            <UserPlus /> Invite to party
          </Button>
        ) : null}
      </div>
    ) : null;
  return (
    <div className="flex flex-col" data-testid="gaming-profile">
      {p.card ? (
        <PlayerCard
          card={p.card}
          className="rounded-b-none rounded-t-2xl"
          actions={actions}
          status={
            p.state ? (
              <span className="flex min-h-8 items-center gap-1.5 rounded-full bg-black/25 px-3">
                <span className={cn('size-2 rounded-full', PLAYER_LOOK[p.state].dot)} aria-hidden />
                {PLAYER_LOOK[p.state].label}
              </span>
            ) : null
          }
        />
      ) : (
        <div className="sc-match-stage flex flex-wrap items-center gap-4 rounded-t-2xl px-5 py-6 text-white">
          <PlayerFace avatar={p.avatar} name={p.name} size={84} />
          <div className="min-w-0 flex-1 basis-40">
            <div className="break-words text-heading font-black">{p.name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-label font-semibold">
              {p.tier ? (
                <span className="flex items-center gap-1.5 rounded-full bg-black/25 py-1 pl-1.5 pr-3">
                  <Emblem system="games" art={rankStep('games', p.tier).art} size={24} />
                  {rankStep('games', p.tier).title}
                </span>
              ) : null}
              {p.state ? (
                <span className="flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1">
                  <span
                    className={cn('size-2 rounded-full', PLAYER_LOOK[p.state].dot)}
                    aria-hidden
                  />
                  {PLAYER_LOOK[p.state].label}
                </span>
              ) : null}
            </div>
          </div>
          {actions}
        </div>
      )}
      <div className="flex flex-col gap-5 p-5">
        {p.hidden ? (
          <p className="rounded-xl bg-bg px-3 py-4 text-center text-body text-text-muted">
            This player keeps their results to themselves.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {num(p.record.played, 'matches')}
              {num(p.record.wins, 'won')}
              {num(p.record.losses, 'lost')}
              {num(p.record.winRate === null ? '–' : `${p.record.winRate}%`, 'win rate')}
            </div>
            <Part title="Favourite games">
              {p.games.length ? (
                <ul className="flex flex-col gap-2">
                  {p.games.map((g) => (
                    <li
                      key={g.game}
                      className="flex items-center gap-3 rounded-xl border border-border px-3 py-2"
                    >
                      <span className="text-2xl" aria-hidden>
                        {anyGameById(g.game)?.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label font-semibold">
                          {hubGameTitle(g.game)}
                        </span>
                        <span className="block truncate text-meta text-text-muted">
                          {rankStep('games', g.tier).title} · {recordLine(g)}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="block text-label font-bold tabular-nums">{g.rating}</span>
                        {g.rank ? (
                          <span className="block text-meta text-text-muted">Rank {g.rank}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No rated match yet.</Empty>
              )}
            </Part>
            {p.cups.gold + p.cups.silver + p.cups.bronze ? (
              <Part title="Cups">
                <div className="flex gap-2 text-title font-bold">
                  {(
                    [
                      ['🥇', p.cups.gold, 'first'],
                      ['🥈', p.cups.silver, 'second'],
                      ['🥉', p.cups.bronze, 'third'],
                    ] as const
                  ).map(([e, n, t]) => (
                    <span
                      key={t}
                      className="rounded-full bg-surface-raised px-4 py-1.5 tabular-nums"
                      title={`${n} times ${t}`}
                    >
                      {e} {n}
                    </span>
                  ))}
                </div>
              </Part>
            ) : null}
            <Part title={p.badgeCount ? `Badges (${p.badgeCount})` : 'Badges'}>
              {p.badges.length ? (
                <ul className="flex flex-wrap gap-2">
                  {p.badges.map((b) => (
                    <li
                      key={b.id}
                      title={b.description}
                      className="flex w-24 flex-col items-center gap-2.5 rounded-2xl bg-surface-raised px-2 py-3 text-center text-meta font-semibold leading-tight"
                    >
                      <Medal id={b.id} emoji={b.emoji} /> {b.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No badge yet.</Empty>
              )}
            </Part>
            <Part title="Last matches">
              {p.recent.length ? (
                <ul className="flex flex-col gap-1.5">
                  {p.recent.map((r, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-xl bg-bg px-3 py-2">
                      <span
                        className={cn(
                          'grid size-7 shrink-0 place-items-center rounded-full text-meta font-black',
                          RESULT[r.result].tone,
                        )}
                        aria-label={RESULT[r.result].name}
                      >
                        {RESULT[r.result].label}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-label">
                        {anyGameById(r.game)?.emoji} {hubGameTitle(r.game)}
                        {r.players > 2 ? ` · ${r.players} players` : ''}
                      </span>
                      <span className="shrink-0 text-meta text-text-muted">{lastPlayed(r.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No match against another player yet.</Empty>
              )}
            </Part>
            {p.me ? (
              <p className="text-meta text-text-muted">
                Others see this by your player name, never who you played or your real name. Switch
                “Show me on leaderboards” off in Games to keep your results to yourself.
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
/** What the challenge needs to know of them. */
const asPlayer = (p: GamingProfile): OnlinePlayer => ({
  key: p.key!,
  name: p.name,
  avatar: p.avatar,
  state: p.state ?? 'offline',
  game: null,
  likes: p.games.map((g) => g.game),
  open: p.open,
});
const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-title font-bold">{title}</h3>
    {children}
  </section>
);
const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl bg-bg px-3 py-3 text-body text-text-muted">{children}</p>
);
