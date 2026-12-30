'use client';
/**
 * Gaming Party on the screen (docs/multiplayer.md → Gaming Party): people who stay together from
 * one game to the next. Who is in it, who leads and what it plays is always the server's word.
 */
import * as React from 'react';
import { useMatchRing } from './ring';
import {
  Ban,
  Check,
  Copy,
  Crown,
  DoorOpen,
  LogOut,
  Play,
  Search,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  anyGameById,
  cleanRoomCode,
  hubGameTitle,
  isPartyCode,
  partySizes,
  PARTY_MAX,
  roomGame,
  teamGame,
  BRAIN_GAMES,
  HUB_GAMES,
  sectionOfGame,
  type GamingParty,
  type HubGame,
  type MyParty,
  type PartyInvite,
  type PartyMember,
  type PlayFriend,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { avatarUrl } from '../../workspace/helpers';
import { ConfirmDialog } from '../confirm-dialog';
import { roomModeLabel } from './battle';
import { GamePicker, useFinder, type Section } from './finder';
import { PLAYER_LOOK, useOnlinePlayers } from './online';
import { PlayerFace } from './player-face';
import './match.css';

const ALL = [...HUB_GAMES, ...BRAIN_GAMES] as HubGame[];
/** What this many people can play together, people who know each other or not. */
export const partyGames = (section: Section, people: number): HubGame[] =>
  ALL.filter(
    (g) =>
      sectionOfGame(g.id) === section &&
      roomGame(g, false) &&
      partySizes(g, people, teamGame(g)).length > 0,
  );

/** Every party action: the answer is the newest party, a problem is said once. */
function usePartyActions() {
  const finder = useFinder();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const setParty = finder?.setParty;
  const run = React.useCallback(
    async (get: () => Promise<MyParty>, done?: string) => {
      setBusy(true);
      try {
        setParty?.(await get());
        if (done) toast({ title: done, tone: 'success' });
        return true;
      } catch (e) {
        toast({ title: (e as Error).message, tone: 'info' });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [setParty, toast],
  );
  return { run, busy };
}

export function PartyPanel({ section }: { section: Section }) {
  const api = useGamesApi();
  const finder = useFinder();
  const { run, busy } = usePartyActions();
  const [code, setCode] = React.useState('');
  const setParty = finder?.setParty;
  // The news normally comes by itself; this also keeps "online" and "playing" fresh.
  React.useEffect(() => {
    if (!setParty) return;
    const load = () => {
      if (document.visibilityState === 'visible')
        void api.match
          .party()
          .then(setParty)
          .catch(() => {});
    };
    load();
    const id = setInterval(load, 10_000);
    return () => clearInterval(id);
  }, [api, setParty]);
  const mine = finder?.party;
  if (!finder || !mine) return null;
  const clean = cleanRoomCode(code);
  if (mine.party) return <Together party={mine.party} section={section} />;
  return (
    <div className="flex flex-col gap-4" data-testid="party-none">
      {mine.invites.map((i) => (
        <InviteRow key={i.id} invite={i} />
      ))}
      <p className="text-body text-text-muted">
        Make a group once and play one game after another together. It stays until you leave it.
      </p>
      <Button
        size="lg"
        disabled={busy}
        onClick={() => void run(() => api.match.partyCreate())}
        data-testid="party-create"
      >
        🎉 Start a party
      </Button>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (isPartyCode(clean)) void run(() => api.match.partyJoin(clean));
        }}
      >
        <label className="basis-full text-label font-semibold sm:basis-auto" htmlFor="party-code">
          Have a party code?
        </label>
        <input
          id="party-code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 12))}
          placeholder="ABCD234"
          autoComplete="off"
          spellCheck={false}
          className="h-10 w-36 rounded-lg border border-border bg-surface px-3 text-center font-mono text-title font-bold tracking-widest outline-none focus:border-accent"
          data-testid="party-code"
        />
        <Button type="submit" disabled={busy || !isPartyCode(clean)} data-testid="party-code-join">
          Join
        </Button>
      </form>
    </div>
  );
}

function InviteRow({ invite: i }: { invite: PartyInvite }) {
  const { answer, busy } = useInviteAnswer();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-accent bg-accent-soft px-3 py-2.5">
      <PlayerFace avatar={i.from.avatar} name={i.from.name} size={44} />
      <div className="min-w-0 flex-1 basis-32">
        <div className="truncate text-label font-bold">{i.from.name}</div>
        <div className="text-meta text-text-muted">
          invites you · {i.size} player{i.size === 1 ? '' : 's'} in the party
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => void answer(i, 'accept')}>
          Join
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void answer(i, 'decline')}>
          No
        </Button>
      </div>
    </div>
  );
}
function useInviteAnswer() {
  const api = useGamesApi();
  const { run, busy } = usePartyActions();
  return {
    busy,
    answer: (i: PartyInvite, a: 'accept' | 'decline' | 'block') =>
      run(
        () => api.match.partyAnswer(i.id, a),
        a === 'accept' ? `You are in ${i.from.name}’s party` : undefined,
      ),
  };
}

function Together({ party: p, section }: { party: GamingParty; section: Section }) {
  const api = useGamesApi();
  const finder = useFinder()!;
  const { toast } = useToast();
  const { run, busy } = usePartyActions();
  const [box, setBox] = React.useState<'invite' | 'leave' | Section | null>(null);
  const [game, setGame] = React.useState<HubGame | null>(null);
  const lead = p.members.some((m) => m.me && m.leader);
  const n = p.members.length;
  const leader = p.members.find((m) => m.leader);
  const start = async (g: HubGame, s: { size: number; teams: boolean }) => {
    setGame(null);
    await finder.partyPlay({ game: g.id, ...s });
  };
  const pick = (id: string | null) => {
    setBox(null);
    const g = id ? (anyGameById(id) as HubGame | null) : null;
    if (!g) return;
    const sizes = partySizes(g, n, teamGame(g));
    if (sizes.length === 1) void start(g, sizes[0]!);
    else setGame(g);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.code);
      toast({ title: 'Party code copied', tone: 'success' });
    } catch {
      toast({ title: `The code is ${p.code}`, tone: 'info' });
    }
  };
  return (
    <div className="flex flex-col gap-4" data-testid="party">
      {p.room ? <PartyRoomBar party={p} /> : null}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="In the party">
        {p.members.map((m) => (
          <Member
            key={m.key}
            m={m}
            lead={lead}
            busy={busy}
            onAct={(action) => void run(() => api.match.partyMember(m.key, action))}
          />
        ))}
        {p.invited.map((i) => (
          <li
            key={i.key}
            className="relative flex min-w-0 flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-border px-2 pb-3 pt-4 text-center"
          >
            <span className="opacity-50">
              <PlayerFace avatar={i.avatar} name={i.name} size={52} />
            </span>
            <span className="w-full truncate text-label font-semibold">{i.name}</span>
            <span className="text-meta text-text-muted">Invited…</span>
            {lead ? (
              <button
                type="button"
                className="absolute right-1 top-1 grid size-8 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
                aria-label={`Take the invitation to ${i.name} back`}
                title="Take the invitation back"
                disabled={busy}
                onClick={() => void run(() => api.match.partyMember(i.key, 'remove'))}
              >
                <X className="size-4" />
              </button>
            ) : null}
          </li>
        ))}
        {n < PARTY_MAX ? (
          <li className="flex min-w-0">
            <button
              type="button"
              onClick={() => setBox('invite')}
              className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent px-2 py-4 text-label font-semibold text-accent transition hover:bg-accent-soft"
              data-testid="party-invite"
            >
              <UserPlus className="size-6" /> Invite
            </button>
          </li>
        ) : null}
      </ul>
      {lead ? (
        n > 1 ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setBox('games')} data-testid="party-play-games">
              <Play /> Play a game
            </Button>
            <Button
              variant="secondary"
              onClick={() => setBox('brain')}
              data-testid="party-play-brain"
            >
              🧠 Brain Arena
            </Button>
          </div>
        ) : (
          <p className="text-body text-text-muted">Invite somebody, then pick the first game.</p>
        )
      ) : (
        <p className="text-body text-text-muted">
          {leader?.name} leads the party and picks the game.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="text-meta text-text-muted">Party code</span>
        <span
          className="font-mono text-title font-bold tracking-widest"
          data-testid="party-code-text"
        >
          {p.code}
        </span>
        <Button size="sm" variant="ghost" onClick={() => void copy()}>
          <Copy /> Copy
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => setBox('leave')}
          data-testid="party-leave"
        >
          <LogOut /> Leave
        </Button>
      </div>
      {box === 'invite' ? (
        <InviteDialog party={p} section={section} onClose={() => setBox(null)} />
      ) : null}
      {box === 'games' || box === 'brain' ? (
        <GamePicker
          section={box}
          title={`What do the ${n} of you play?`}
          any={false}
          games={partyGames(box, n)}
          onClose={() => setBox(null)}
          onPick={pick}
        />
      ) : null}
      {game ? (
        <Dialog open onOpenChange={(o) => !o && setGame(null)}>
          <DialogContent title={`${game.emoji} ${game.title}`} className="max-w-md">
            <div className="flex flex-col gap-2" data-testid="party-size">
              {partySizes(game, n, teamGame(game)).map((s) => (
                <Button
                  key={`${s.size}-${s.teams}`}
                  size="lg"
                  variant={s.size === n && !s.teams ? 'primary' : 'secondary'}
                  onClick={() => void start(game, s)}
                  data-testid={`party-size-${s.size}${s.teams ? '-teams' : ''}`}
                >
                  {s.size === n
                    ? s.teams
                      ? `Two teams, ${roomModeLabel({ mode: 'teams', max: s.size })}`
                      : 'Just us'
                    : `${roomModeLabel({ mode: s.teams ? 'teams' : 'group', max: s.size })}, ${s.size - n} place${s.size - n === 1 ? '' : 's'} free`}
                </Button>
              ))}
              <p className="text-center text-meta text-text-muted">
                With free places you can let other players in from the room.
              </p>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
      {box === 'leave' ? (
        <ConfirmDialog
          open
          title="Leave this party?"
          description={
            n > 1
              ? 'The others stay together. You can come back with the party code or an invitation.'
              : 'You are the last one, so the party ends.'
          }
          confirm="Leave"
          onClose={() => setBox(null)}
          onConfirm={async () => {
            await run(() => api.match.partyLeave());
          }}
        />
      ) : null}
    </div>
  );
}

function Member({
  m,
  lead,
  busy,
  onAct,
}: {
  m: PartyMember;
  lead: boolean;
  busy: boolean;
  onAct: (a: 'remove' | 'lead') => void;
}) {
  const finder = useFinder();
  const look = PLAYER_LOOK[m.state];
  return (
    <li
      className="sc-pop-in relative flex min-w-0 flex-col items-center gap-1 rounded-2xl border-2 border-border bg-surface-raised px-2 pb-3 pt-4 text-center"
      data-testid="party-member"
    >
      <button
        type="button"
        onClick={() => finder?.openProfile(m.me ? null : m.key)}
        className="flex w-full min-w-0 flex-col items-center gap-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
        title="Gaming profile"
      >
        <span className="relative">
          <PlayerFace avatar={m.avatar} name={m.name} size={52} />
          <span
            className={cn(
              'absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full ring-2 ring-surface-raised',
              look.dot,
            )}
            aria-hidden
          />
        </span>
        <span className="flex w-full items-center justify-center gap-1 text-label font-bold">
          {m.leader ? <Crown className="size-4 shrink-0 text-warning" aria-label="Leader" /> : null}
          <span className="truncate">{m.me ? 'You' : m.name}</span>
        </span>
        <span className="w-full truncate text-meta text-text-muted">
          {m.state === 'playing' && m.game ? hubGameTitle(m.game) : look.label}
        </span>
      </button>
      {lead && !m.me ? (
        <span className="flex gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAct('lead')}
            className="grid size-8 place-items-center rounded-full text-text-muted hover:bg-accent-soft hover:text-accent"
            aria-label={`Let ${m.name} lead the party`}
            title="Let them lead"
          >
            <Crown className="size-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAct('remove')}
            className="grid size-8 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
            aria-label={`Take ${m.name} out of the party`}
            title="Take out of the party"
          >
            <UserMinus className="size-4" />
          </button>
        </span>
      ) : null}
    </li>
  );
}

/** The game the party is in, and the way there. */
function PartyRoomBar({ party: p }: { party: GamingParty }) {
  const finder = useFinder()!;
  const r = p.room!;
  const full = r.players >= r.max;
  return (
    <div
      className="sc-match-stage flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-white"
      data-testid="party-room"
    >
      <span className="text-3xl" aria-hidden>
        {anyGameById(r.game)?.emoji}
      </span>
      <div className="min-w-0 flex-1 basis-32">
        <div className="truncate text-title font-bold">{hubGameTitle(r.game)}</div>
        <div className="text-meta opacity-95">
          {r.status === 'active' ? 'Playing now' : `${r.players} of ${r.max} are in the room`}
        </div>
      </div>
      {r.joined || (r.status === 'lobby' && !full) ? (
        <Button
          className="bg-white text-[#4F46E5] hover:bg-white/90"
          onClick={() => void (r.joined ? finder.openRoom(r.roomId, r.game) : finder.partyEnter())}
          data-testid="party-enter"
        >
          <DoorOpen /> {r.joined ? 'Go back' : 'Join'}
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- inviting

function InviteDialog({
  party: p,
  section,
  onClose,
}: {
  party: GamingParty;
  section: Section;
  onClose: () => void;
}) {
  const api = useGamesApi();
  const { run, busy } = usePartyActions();
  const [q, setQ] = React.useState('');
  const { list } = useOnlinePlayers(section, q.trim());
  const [friends, setFriends] = React.useState<PlayFriend[]>([]);
  const [asked, setAsked] = React.useState<string[]>([]);
  React.useEffect(() => {
    let live = true;
    void api.match
      .friends()
      .then((f) => live && setFriends(f.people))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  const inIt = new Set([...p.members, ...p.invited].map((m) => m.key));
  const players = (list?.players ?? []).filter((x) => !inIt.has(x.key));
  const known = friends.filter(
    (f) => !q.trim() || f.displayName.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const row = (
    key: string,
    face: React.ReactNode,
    name: string,
    sub: string,
    ask: { key: string } | { userId: string },
  ) => (
    <li
      key={key}
      className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2"
    >
      {face}
      <div className="min-w-0 flex-1">
        <div className="truncate text-label font-semibold">{name}</div>
        <div className="truncate text-meta text-text-muted">{sub}</div>
      </div>
      {asked.includes(key) ? (
        <span className="flex items-center gap-1 text-meta font-semibold text-success">
          <Check className="size-4" /> Invited
        </span>
      ) : (
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            void run(() => api.match.partyInvite(ask)).then(
              (ok) => ok && setAsked((a) => [...a, key]),
            )
          }
          data-testid="party-ask"
        >
          Invite
        </Button>
      )}
    </li>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Invite to your party" className="w-[min(560px,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value.slice(0, 40))}
              placeholder="Find a player by name"
              aria-label="Find a player by name"
              className="h-10 w-full rounded-full border border-border bg-bg pl-9 pr-4 text-body outline-none focus:border-accent"
              data-testid="party-search"
            />
          </label>
          <section className="flex flex-col gap-2">
            <h3 className="text-label font-bold">{q.trim() ? 'Players' : 'Online now'}</h3>
            {players.length ? (
              <ul className="flex flex-col gap-2">
                {players
                  .slice(0, 20)
                  .map((x) =>
                    row(
                      x.key,
                      <PlayerFace avatar={x.avatar} name={x.name} size={40} />,
                      x.name,
                      PLAYER_LOOK[x.state].label,
                      { key: x.key },
                    ),
                  )}
              </ul>
            ) : (
              <p className="rounded-xl bg-bg px-3 py-3 text-body text-text-muted">
                {q.trim() ? 'No player with this name.' : 'No other player is online right now.'}
              </p>
            )}
          </section>
          {known.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-label font-bold">Your connections</h3>
              <ul className="flex flex-col gap-2">
                {known
                  .slice(0, 20)
                  .map((f) =>
                    row(
                      f.userId,
                      <Avatar
                        size="sm"
                        name={f.displayName}
                        src={avatarUrl(f.avatarUrl)}
                        userId={f.userId}
                      />,
                      f.displayName,
                      f.state === 'offline' ? 'Offline: they get a notification' : 'Online',
                      { userId: f.userId },
                    ),
                  )}
              </ul>
            </section>
          ) : null}
          <p className="text-meta text-text-muted">
            Or share the party code <b className="font-mono tracking-widest">{p.code}</b>.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PartyDialog({ section, onClose }: { section: Section; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Gaming Party" className="w-[min(680px,calc(100vw-2rem))]">
        <PartyPanel section={section} />
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- wherever you are in the app

const corner =
  'sc-match-stage pointer-events-auto flex w-full flex-col gap-3 rounded-2xl p-4 text-white shadow-2xl';
const ghost = 'border border-white/40 text-white hover:bg-white/15 hover:text-white';

/** Somebody invites you into their party. */
export function PartyInviteCard({
  invite: i,
  onLater,
}: {
  invite: PartyInvite;
  onLater: () => void;
}) {
  const { answer, busy } = useInviteAnswer();
  useMatchRing(`party:${i.id}`);
  return (
    <div
      className={corner}
      role="alertdialog"
      aria-label="Party invitation"
      data-testid="party-invitation"
    >
      <div className="flex items-center gap-3">
        <PlayerFace avatar={i.from.avatar} name={i.from.name} size={52} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold">{i.from.name}</div>
          <div className="text-label">invites you to a Gaming Party 🎉</div>
          <div className="text-meta opacity-90">
            {i.size} player{i.size === 1 ? '' : 's'} in it. Play one game after another together.
          </div>
        </div>
        <button
          type="button"
          onClick={onLater}
          className="grid size-8 shrink-0 place-items-center self-start rounded-full hover:bg-white/15"
          aria-label="Later"
          title="Later"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          className="flex-1 bg-white text-[#4F46E5] hover:bg-white/90"
          disabled={busy}
          onClick={() => void answer(i, 'accept')}
          data-testid="party-accept"
        >
          <Check /> Join
        </Button>
        <Button
          variant="ghost"
          className={cn('flex-1', ghost)}
          disabled={busy}
          onClick={() => void answer(i, 'decline')}
          data-testid="party-decline"
        >
          <X /> No, thanks
        </Button>
        <Button
          variant="ghost"
          className="text-white hover:bg-white/15 hover:text-white"
          disabled={busy}
          onClick={() => void answer(i, 'block')}
          aria-label={`Block ${i.from.name}`}
          title="Block this player"
        >
          <Ban />
        </Button>
      </div>
    </div>
  );
}

/** Your party opened a room and you are not in it. */
export function PartyCallCard({ party: p, onLater }: { party: GamingParty; onLater: () => void }) {
  const finder = useFinder();
  const r = p.room!;
  const leader = p.members.find((m) => m.leader);
  return (
    <div className={corner} role="status" data-testid="party-call">
      <div className="flex items-center gap-3">
        <span className="text-4xl" aria-hidden>
          {anyGameById(r.game)?.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-title font-bold">
            Your party plays {hubGameTitle(r.game)}
          </div>
          <div className="text-meta opacity-95">{leader?.name} opened the room</div>
        </div>
      </div>
      <div className="flex gap-2">
        <Button
          className="flex-1 bg-white text-[#4F46E5] hover:bg-white/90"
          onClick={() => void finder?.partyEnter()}
          data-testid="party-call-join"
        >
          <DoorOpen /> Join
        </Button>
        <Button variant="ghost" className={ghost} onClick={onLater}>
          Not now
        </Button>
      </div>
    </div>
  );
}
