'use client';
import * as React from 'react';
import { Check, Gavel, Scale, Swords, Trophy, Undo2, X } from 'lucide-react';
import {
  fmtPct,
  CHALLENGE_TYPES,
  COMPETITION_TYPE_LABELS,
  COMPETITION_TYPES,
  COMPETITIVE_TIE_BREAKS,
  HUB_GAMES,
  SKILL_TIERS,
  STAKES,
  STAKES_LABELS,
  ZERO_BALANCE_LABELS,
  ZERO_BALANCE_POLICIES,
  hubGameTitle,
  stakesPreview,
  type ChallengeView,
  type CompetitionType,
  type CompetitiveConfig,
  type MatchView,
  type OpponentSuggestion,
  type RoomCompetition,
  type Stakes,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  Switch,
  cn,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useEngine } from '@/lib/engine';
import { useGamesApi, usePlayerName } from '@/lib/games-hub';
import { useCompetitionApi, useCompetitionLive } from '@/lib/game-competition';
import { avatarOf } from '../workspace/helpers';

const ONE_V_ONE = HUB_GAMES.filter((g) => g.room && g.modes.includes('two'));
const DEADLINES = [
  { h: 1, label: '1 hour' },
  { h: 4, label: '4 hours' },
  { h: 24, label: '1 day' },
  { h: 72, label: '3 days' },
  { h: 168, label: '7 days' },
];
const tierTitle = (id: string) => SKILL_TIERS.find((t) => t.id === id)?.title ?? id;
const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-title font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** What a match is played for, in words (shown before anyone accepts). */
export function StakesLine({ p }: { p: ChallengeView['preview'] }) {
  if (!p.win) return <span>Just for fun: no points</span>;
  return (
    <span>
      Win <b className="text-success">+{p.win}</b>
      {p.draw ? <> · Draw +{p.draw}</> : null}
      {' · '}
      {p.deducts ? (
        <>
          Loss <b className="text-danger">−{p.loss}</b>
        </>
      ) : (
        'No deduction for a loss'
      )}
    </span>
  );
}

// ---------------------------------------------------------------- Challenges tab

/**
 * Challenge Friends (docs/game-competition.md): 1v1 challenges with stakes shown up front,
 * incoming/outgoing/active/past, records, head-to-head and net competitive standings. Live.
 */
export function ChallengesTab({ onOpenRoom }: { onOpenRoom: (roomId: string) => void }) {
  const api = useCompetitionApi();
  const games = useGamesApi();
  const { toast } = useToast();
  const read = React.useCallback(() => api.challenges(), [api]);
  const { data, error, reload } = useCompetitionLive(read);
  const readRules = React.useCallback(() => api.rules(), [api]);
  const rules = useCompetitionLive(readRules).data;
  const [creating, setCreating] = React.useState<{ to?: string; game?: string } | null>(null);
  const [showMatch, setShowMatch] = React.useState<MatchView | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const me = useAuth().session?.user.userId;

  const answer = async (c: ChallengeView, action: 'join' | 'decline' | 'cancel') => {
    setBusy(c.id);
    try {
      await games.act(c.roomId, { action });
      if (action === 'join') onOpenRoom(c.roomId);
      else
        toast({
          title: action === 'decline' ? 'Challenge declined' : 'Challenge withdrawn',
          tone: 'info',
        });
      void reload();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  if (error)
    return <StateView state="error" title="Couldn’t load challenges" description={error} />;
  if (!data) return <div className="p-10 text-center text-text-muted">Loading…</div>;
  const row = (c: ChallengeView) => {
    const status =
      c.status === 'finished' && c.result
        ? c.result.state === 'under_review'
          ? 'Under review'
          : c.result.state === 'voided' || c.result.state === 'reversed'
            ? 'Points undone'
            : 'Finished'
        : c.status[0]!.toUpperCase() + c.status.slice(1);
    return (
      <li
        key={c.id}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-raised p-3"
        data-testid="challenge-row"
      >
        <div className="text-2xl" aria-hidden>
          {ONE_V_ONE.find((g) => g.id === c.game)?.emoji ?? '🎮'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-label font-semibold">
            {c.fromName} vs {c.toName} · {hubGameTitle(c.game)}
          </div>
          <div className="text-meta text-text-muted">
            {COMPETITION_TYPE_LABELS[c.type]} · {STAKES_LABELS[c.stakes]} ·{' '}
            <StakesLine p={c.preview} />
          </div>
          {c.message ? (
            <div className="mt-0.5 text-meta italic text-text-muted">“{c.message}”</div>
          ) : null}
          {c.status === 'pending' ? (
            <div className="text-meta text-text-muted">Answer by {when(c.deadlineAt)}</div>
          ) : null}
        </div>
        <span className="rounded-full bg-surface px-2 py-0.5 text-meta font-semibold">
          {status}
        </span>
        {c.status === 'pending' && data.incoming.includes(c) ? (
          <>
            <Button size="sm" loading={busy === c.id} onClick={() => void answer(c, 'join')}>
              <Check /> Accept
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy === c.id}
              onClick={() => void answer(c, 'decline')}
            >
              <X /> Decline
            </Button>
          </>
        ) : null}
        {c.status === 'pending' && data.outgoing.includes(c) ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy === c.id}
            onClick={() => void answer(c, 'cancel')}
          >
            Withdraw
          </Button>
        ) : null}
        {c.status === 'accepted' ? (
          <Button size="sm" onClick={() => onOpenRoom(c.roomId)}>
            Open game
          </Button>
        ) : null}
        {c.result ? (
          <Button size="sm" variant="secondary" onClick={() => setShowMatch(c.result)}>
            Result
          </Button>
        ) : null}
        {c.status === 'finished' || c.status === 'declined' || c.status === 'expired' ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCreating({ to: c.fromId === me ? c.toId : c.fromId, game: c.game })}
          >
            Rematch
          </Button>
        ) : null}
      </li>
    );
  };
  const list = (title: string, items: ChallengeView[], empty: string) => (
    <Section title={title}>
      {items.length ? (
        <ul className="flex flex-col gap-2">{items.map(row)}</ul>
      ) : (
        <p className="text-meta text-text-muted">{empty}</p>
      )}
    </Section>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
          <div>
            <div className="text-title font-bold">Challenge Friends</div>
            <p className="text-meta text-text-muted">
              Pick a one-on-one game, the stakes and a deadline. Results are checked on the server
              and points are settled once.
            </p>
          </div>
          <Button onClick={() => setCreating({})} data-testid="new-challenge">
            <Swords /> Challenge someone
          </Button>
        </div>
        {list('Waiting for you', data.incoming, 'No challenges for you right now.')}
        {list('Playing now', data.active, 'No challenge games in progress.')}
        {list('Sent', data.outgoing, 'You haven’t challenged anyone yet.')}
        {list('History', data.past, 'Finished challenges show here with their results.')}
      </div>
      <div className="flex flex-col gap-4">
        <RecordsCard />
        <StandingsCard />
        {rules ? <RulesCard config={rules.config} /> : null}
      </div>
      {creating ? (
        <NewChallenge
          initial={creating}
          config={rules?.config ?? null}
          onClose={() => setCreating(null)}
          onCreated={() => {
            setCreating(null);
            void reload();
          }}
        />
      ) : null}
      {showMatch ? <MatchDialog match={showMatch} onClose={() => setShowMatch(null)} /> : null}
    </div>
  );
}

function Pick<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'rounded-full border px-3 py-1 text-label font-semibold transition',
            value === o.id
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border hover:bg-surface-raised',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function NewChallenge({
  initial,
  config,
  onClose,
  onCreated,
}: {
  initial: { to?: string; game?: string };
  config: CompetitiveConfig | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const { toast } = useToast();
  const { directory } = useEngine();
  const [game, setGame] = React.useState(initial.game ?? ONE_V_ONE[0]!.id);
  const [type, setType] = React.useState<(typeof CHALLENGE_TYPES)[number]>('friendly');
  const [stakes, setStakes] = React.useState<Stakes>('easy');
  const [hours, setHours] = React.useState(24);
  const [to, setTo] = React.useState<string | null>(initial.to ?? null);
  const [message, setMessage] = React.useState('');
  const [people, setPeople] = React.useState<OpponentSuggestion[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setPeople(null);
    void api
      .opponents(game)
      .then(setPeople)
      .catch(() => setPeople([]));
  }, [api, game]);
  const preview = config ? stakesPreview(config, type, stakes, game) : null;
  const send = async () => {
    if (!to) return;
    setBusy(true);
    try {
      await api.challenge({
        opponentId: to,
        game,
        type,
        stakes,
        deadlineHours: hours,
        message: message.trim() || null,
      });
      toast({ title: 'Challenge sent', tone: 'success' });
      onCreated();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Challenge someone" className="max-w-xl">
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">Game</span>
            <select
              className="h-10 rounded-md border border-border bg-surface px-3"
              value={game}
              onChange={(e) => setGame(e.target.value)}
            >
              {ONE_V_ONE.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.emoji} {g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">Opponent (fairest matches first)</span>
            {!people ? (
              <div className="text-meta text-text-muted">Finding fair opponents…</div>
            ) : people.length ? (
              <ul
                className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2"
                aria-label="Opponents"
              >
                {people.map((p) => (
                  <li key={p.userId}>
                    <button
                      type="button"
                      aria-pressed={to === p.userId}
                      onClick={() => setTo(p.userId)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl border p-2 text-left transition',
                        to === p.userId
                          ? 'border-accent bg-accent/10'
                          : 'border-border hover:bg-surface-raised',
                      )}
                    >
                      <Avatar
                        name={pn(p.userId, p.name)}
                        src={avatarOf(p.userId, directory)}
                        size="sm"
                        userId={p.userId}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-label font-semibold">
                          {pn(p.userId, p.name)}
                        </span>
                        <span
                          className={cn(
                            'block truncate text-meta',
                            p.fair ? 'text-text-muted' : 'text-warning',
                          )}
                        >
                          {tierTitle(p.tier)} · {p.rating} · {p.why}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-meta text-text-muted">Nobody can be challenged here yet.</div>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">Kind of match</span>
            <Pick
              label="Kind of match"
              value={type}
              onChange={setType}
              options={CHALLENGE_TYPES.filter((t) => config?.types[t].enabled !== false).map(
                (t) => ({
                  id: t,
                  label: COMPETITION_TYPE_LABELS[t],
                }),
              )}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">Stakes</span>
            <Pick
              label="Stakes"
              value={stakes}
              onChange={setStakes}
              options={STAKES.map((s) => ({ id: s, label: STAKES_LABELS[s] }))}
            />
            {preview ? (
              <div
                className="rounded-lg bg-surface-raised px-3 py-2 text-meta"
                data-testid="stakes-preview"
              >
                <StakesLine p={preview} />
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">They have to accept within</span>
            <Pick
              label="Deadline"
              value={String(hours)}
              onChange={(v) => setHours(Number(v))}
              options={DEADLINES.map((d) => ({ id: String(d.h), label: d.label }))}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">Message (optional)</span>
            <input
              className="h-10 rounded-md border border-border bg-surface px-3"
              maxLength={140}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Ready for a rematch?"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!to} loading={busy} onClick={() => void send()}>
              <Swords /> Send challenge
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- result

/** The detailed match result: winner, loser, scores, stakes, points, balance, rating, dispute. */
export function MatchResult({
  match,
  onChange,
}: {
  match: MatchView;
  onChange?: (m: MatchView) => void;
}) {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const me = session?.user.userId;
  const [reason, setReason] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const mine = match.lines.find((l) => l.userId === me);
  const canDispute =
    !!mine &&
    match.state === 'settled' &&
    match.scored &&
    Date.parse(match.disputeUntil) > Date.now();
  const stateText: Record<MatchView['state'], string> = {
    settled: 'Verified result',
    under_review: 'Under review: deductions are on hold',
    upheld: 'Reviewed: the result stands',
    voided: 'Reviewed: the result was cancelled and its points undone',
    reversed: 'Reversed by an admin: its points were undone',
  };
  const dispute = async () => {
    try {
      onChange?.(await api.dispute(match.id, reason));
      toast({ title: 'Sent for review. Any deduction is on hold.', tone: 'success' });
      setOpen(false);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <div className="rounded-2xl border border-border bg-surface p-4" data-testid="match-result">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-title font-bold">
          <Trophy className="size-5 text-warning" /> Match result
        </div>
        <span className="text-meta text-text-muted">
          {hubGameTitle(match.game)} · {COMPETITION_TYPE_LABELS[match.type]} ·{' '}
          {STAKES_LABELS[match.stakes]}
        </span>
      </div>
      <div className="mt-1 text-meta text-text-muted">
        {stateText[match.state]}
        {match.end === 'forfeit' ? ' · ended by a forfeit' : ''}
        {!match.scored ? ` · ${match.reason}` : ''}
      </div>
      <table className="mt-3 w-full text-left text-label">
        <thead className="text-meta text-text-muted">
          <tr>
            <th className="py-1 font-medium">Player</th>
            <th className="py-1 font-medium">Result</th>
            <th className="py-1 text-right font-medium">Score</th>
            <th className="py-1 text-right font-medium">Points</th>
            <th className="py-1 text-right font-medium">Balance</th>
            <th className="py-1 text-right font-medium">Rating</th>
          </tr>
        </thead>
        <tbody>
          {match.lines.map((l) => (
            <tr
              key={l.userId}
              className={cn('border-t border-border', l.userId === me && 'font-semibold')}
            >
              <td className="py-1.5">{l.userId === me ? 'You' : pn(l.userId, l.name)}</td>
              <td className="py-1.5 capitalize">
                {l.result === 'win' ? '🏆 Winner' : l.result === 'loss' ? 'Lost' : 'Draw'}
              </td>
              <td className="py-1.5 text-right tabular-nums">{l.score ?? '–'}</td>
              <td className="py-1.5 text-right tabular-nums" title={l.why}>
                {l.earned ? <span className="text-success">+{l.earned}</span> : null}
                {l.deducted ? (
                  match.state === 'under_review' ? (
                    <span
                      className="text-text-muted line-through"
                      title="On hold while the result is reviewed"
                    >
                      −{l.deducted}
                    </span>
                  ) : match.state === 'voided' || match.state === 'reversed' ? (
                    <span className="text-text-muted line-through">−{l.deducted}</span>
                  ) : (
                    <span className="text-danger">−{l.deducted}</span>
                  )
                ) : null}
                {!l.earned && !l.deducted ? '0' : null}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {l.userId === me ? (l.balanceAfter ?? '–') : '·'}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {l.ratingBefore !== null && l.ratingAfter !== null
                  ? `${l.ratingAfter} (${l.ratingAfter >= l.ratingBefore ? '+' : ''}${l.ratingAfter - l.ratingBefore})`
                  : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {mine ? <p className="mt-2 text-meta text-text-muted">Why: {mine.why}</p> : null}
      {match.dispute ? (
        <p className="mt-1 text-meta text-text-muted">
          Disputed by {match.dispute.by}: “{match.dispute.reason}”
        </p>
      ) : null}
      {match.decision ? (
        <p className="mt-1 text-meta text-text-muted">
          Decision by {match.decision.by}: {match.decision.note}
        </p>
      ) : null}
      {canDispute ? (
        open ? (
          <div className="mt-3 flex flex-col gap-2">
            <textarea
              className="min-h-16 rounded-md border border-border bg-surface p-2 text-label"
              placeholder="What went wrong? (at least 5 characters)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={reason.trim().length < 5} onClick={() => void dispute()}>
                Send for review
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>
            <Scale /> Dispute this result (until {when(match.disputeUntil)})
          </Button>
        )
      ) : null}
    </div>
  );
}

function MatchDialog({ match, onClose }: { match: MatchView; onClose: () => void }) {
  const [m, setM] = React.useState(match);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Match result" className="max-w-2xl">
        <MatchResult match={m} onChange={setM} />
      </DialogContent>
    </Dialog>
  );
}

/** In a challenge room: the stakes while playing, the settled result when it ends (live). */
export function RoomCompetitionPanel({
  roomId,
  game,
  competition,
  finished,
}: {
  roomId: string;
  game: string;
  competition: RoomCompetition;
  finished: boolean;
}) {
  const api = useCompetitionApi();
  const readRules = React.useCallback(() => api.rules(), [api]);
  const rules = useCompetitionLive(readRules).data;
  const readMatch = React.useCallback(
    () => (finished ? api.roomMatch(roomId) : Promise.resolve(null)),
    [api, roomId, finished],
  );
  const { data: match, setData } = useCompetitionLive(readMatch);
  if (finished && match) return <MatchResult match={match} onChange={setData} />;
  const p = rules ? stakesPreview(rules.config, competition.type, competition.stakes, game) : null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-2 text-label">
      <Swords className="size-4" />
      <b>
        {COMPETITION_TYPE_LABELS[competition.type]} · {STAKES_LABELS[competition.stakes]}
      </b>
      {p ? <StakesLine p={p} /> : null}
      {finished ? <span className="text-text-muted">· settling the result…</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------- records and standings

function RecordsCard() {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const read = React.useCallback(() => api.records(), [api]);
  const { data: r } = useCompetitionLive(read);
  const [h2h, setH2h] = React.useState<string | null>(null);
  if (!r) return null;
  const stat = (label: string, value: React.ReactNode) => (
    <div className="rounded-xl bg-surface-raised p-2">
      <div className="text-meta text-text-muted">{label}</div>
      <div className="text-title font-bold tabular-nums">{value}</div>
    </div>
  );
  return (
    <Section title="My records">
      <div className="grid grid-cols-3 gap-2" data-testid="player-records">
        {stat('Matches', r.matches)}
        {stat('Wins', r.wins)}
        {stat('Losses', r.losses)}
        {stat('Draws', r.draws)}
        {stat('Win %', fmtPct(r.winPercent))}
        {stat('Defeated', r.playersDefeated)}
        {stat('Earned', `+${r.points.earned}`)}
        {stat('Deducted', `−${r.points.deducted}`)}
        {stat('Net', r.points.net)}
      </div>
      <div className="mt-3 text-meta text-text-muted">
        {r.highestScore ? `Highest score ${r.highestScore} · average ${r.averageScore} · ` : ''}
        hardest win {r.highestDifficulty ? STAKES_LABELS[r.highestDifficulty] : '–'}
        {r.bestGame
          ? ` · best game ${hubGameTitle(r.bestGame.game)} (${r.bestGame.wins} wins)`
          : ''}
      </div>
      {r.ratings.length ? (
        <div className="mt-3">
          <div className="text-label font-semibold">Skill ratings</div>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {r.ratings.map((x) => (
              <li key={x.game} className="rounded-full bg-surface-raised px-2.5 py-0.5 text-meta">
                {hubGameTitle(x.game)}: {x.rating} · {tierTitle(x.tier)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {r.headToHead.length ? (
        <div className="mt-3">
          <div className="text-label font-semibold">Head-to-head</div>
          <ul className="mt-1 flex flex-col gap-1">
            {r.headToHead.map((h) => (
              <li key={h.opponentId}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-label hover:bg-surface-raised"
                  onClick={() => setH2h(h.opponentId)}
                >
                  <span>{pn(h.opponentId, h.name)}</span>
                  <span className="tabular-nums text-text-muted">
                    {h.wins}W · {h.losses}L · {h.draws}D
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {h2h ? <HeadToHeadDialog userId={h2h} onClose={() => setH2h(null)} /> : null}
    </Section>
  );
}

function HeadToHeadDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const read = React.useCallback(() => api.headToHead(userId), [api, userId]);
  const { data: h } = useCompetitionLive(read);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={h ? `You vs ${pn(userId, h.name)}` : 'Head-to-head'}
        className="max-w-md"
      >
        {!h ? (
          <div className="text-text-muted">Loading…</div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ['Played', h.played],
                ['Won', h.wins],
                ['Lost', h.losses],
                ['Drawn', h.draws],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-surface-raised p-2">
                  <div className="text-meta text-text-muted">{k}</div>
                  <div className="text-title font-bold">{v}</div>
                </div>
              ))}
            </div>
            <ul className="flex flex-col gap-1 text-label">
              {h.recent.map((m) => (
                <li key={m.matchId} className="flex justify-between">
                  <span>{hubGameTitle(m.game)}</span>
                  <span
                    className={
                      m.result === 'win' ? 'text-success' : m.result === 'loss' ? 'text-danger' : ''
                    }
                  >
                    {m.result === 'win' ? 'Won' : m.result === 'loss' ? 'Lost' : 'Draw'} ·{' '}
                    {when(m.at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StandingsCard() {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const [period, setPeriod] = React.useState<'week' | 'month' | 'all'>('month');
  const read = React.useCallback(() => api.standings(period), [api, period]);
  const { data } = useCompetitionLive(read);
  return (
    <Section
      title="Competitive standings"
      aside={
        <Pick
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { id: 'week', label: 'Week' },
            { id: 'month', label: 'Month' },
            { id: 'all', label: 'All time' },
          ]}
        />
      }
    >
      {!data ? (
        <div className="text-meta text-text-muted">Loading…</div>
      ) : data.length ? (
        <ol className="flex flex-col gap-1" data-testid="standings">
          {data.map((r) => (
            <li
              key={r.userId}
              className={cn(
                'grid grid-cols-[2rem_1fr_auto] items-center gap-2 rounded-lg px-2 py-1 text-label',
                r.me && 'bg-accent/10 font-semibold',
              )}
            >
              <span className="tabular-nums text-text-muted">#{r.rank}</span>
              <span className="truncate">
                {r.me ? 'You' : pn(r.userId, r.name)}
                <span className="ml-1 text-meta text-text-muted">
                  {r.wins}W {r.losses}L · {fmtPct(r.winPercent)}
                </span>
              </span>
              <span className="tabular-nums" title={`Earned ${r.earned}, deducted ${r.deducted}`}>
                {r.net} net
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-meta text-text-muted">No counted matches in this period yet.</p>
      )}
    </Section>
  );
}

function RulesCard({ config }: { config: CompetitiveConfig }) {
  return (
    <Section title="How points work">
      <ul className="flex list-disc flex-col gap-1 pl-5 text-meta text-text-muted">
        <li>Points come only from results the server verified, and each match is settled once.</li>
        <li>
          Loss deductions are <b>{config.deductions ? 'on' : 'off'}</b> in this workspace
          {config.deductions ? `, up to ${config.maxDeduction} points per match` : ''}. Friendly
          matches never deduct.
        </li>
        <li>
          Cancelled, declined and expired challenges and technical failures never cost points.
        </li>
        <li>
          Leaving a game early{' '}
          {config.leave === 'loss' ? 'counts as a loss' : 'gives nobody points'}.
        </li>
        <li>Deductions never lower your XP, level, badges or anything you already unlocked.</li>
        <li>{ZERO_BALANCE_LABELS[config.zeroBalance]}.</li>
        <li>
          After {config.pairDailyLimit} counted matches with the same person in a day, more matches
          are just for fun.
        </li>
        <li>
          You can dispute a result for {config.disputeHours} hours; any deduction is held while it’s
          reviewed.
        </li>
        <li>Ties in the standings: {COMPETITIVE_TIE_BREAKS.join(', then ')}.</li>
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------- owner: win/loss rules + reviews

/** Game settings → Win/loss points: rules with version history, and the result review queue. */
export function CompetitionAdmin() {
  const api = useCompetitionApi();
  const { toast } = useToast();
  const [c, setC] = React.useState<CompetitiveConfig | null>(null);
  const [version, setVersion] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const readHist = React.useCallback(() => api.rulesHistory(), [api]);
  const hist = useCompetitionLive(readHist);
  React.useEffect(() => {
    void api.rules().then((r) => {
      setC(r.config);
      setVersion(r.version);
    });
  }, [api]);
  if (!c) return <div className="p-6 text-text-muted">Loading…</div>;
  const set = (patch: Partial<CompetitiveConfig>) => setC({ ...c, ...patch });
  const num = (v: string, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
  const save = async () => {
    setSaving(true);
    try {
      const r = await api.setRules(c);
      setC(r.config);
      setVersion(r.version);
      void hist.reload();
      toast({ title: `Win/loss rules saved (version ${r.version})`, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };
  const inputCls =
    'h-9 w-20 rounded-md border border-border bg-surface px-2 text-right tabular-nums';
  return (
    <div className="flex flex-col gap-4" data-testid="competition-admin">
      <Section
        title="Win/loss points"
        aside={<span className="text-meta text-text-muted">Version {version}</span>}
      >
        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-label font-semibold">Competitive points</span>
              <span className="block text-meta text-text-muted">
                Wins in challenges and team battles earn points.
              </span>
            </span>
            <Switch
              label="Competitive points"
              checked={c.enabled}
              onChange={(v) => set({ enabled: v })}
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-label font-semibold">Loss deductions</span>
              <span className="block text-meta text-text-muted">
                Off by default. When on, losing an eligible match takes points from the spendable
                balance only.
              </span>
            </span>
            <Switch
              label="Loss deductions"
              checked={c.deductions}
              onChange={(v) => set({ deductions: v })}
            />
          </label>
          <table className="w-full text-label">
            <thead className="text-meta text-text-muted">
              <tr>
                <th className="text-left font-medium">Difficulty</th>
                <th className="text-right font-medium">Winner gets</th>
                <th className="text-right font-medium">Loser loses</th>
              </tr>
            </thead>
            <tbody>
              {STAKES.map((s) => (
                <tr key={s}>
                  <td className="py-1">{STAKES_LABELS[s]}</td>
                  <td className="py-1 text-right">
                    <input
                      aria-label={`${STAKES_LABELS[s]} winner points`}
                      className={inputCls}
                      type="number"
                      value={c.table[s].win}
                      onChange={(e) =>
                        set({
                          table: {
                            ...c.table,
                            [s]: { ...c.table[s], win: num(e.target.value, 0, 1000) },
                          },
                        })
                      }
                    />
                  </td>
                  <td className="py-1 text-right">
                    <input
                      aria-label={`${STAKES_LABELS[s]} loser deduction`}
                      className={inputCls}
                      type="number"
                      value={c.table[s].loss}
                      onChange={(e) =>
                        set({
                          table: {
                            ...c.table,
                            [s]: { ...c.table[s], loss: num(e.target.value, 0, 1000) },
                          },
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            <div className="text-label font-semibold">Kinds of match</div>
            <table className="mt-1 w-full text-label">
              <thead className="text-meta text-text-muted">
                <tr>
                  <th className="text-left font-medium">Kind</th>
                  <th className="font-medium">On</th>
                  <th className="text-right font-medium">Win %</th>
                  <th className="text-right font-medium">Loss %</th>
                  <th className="font-medium">Deducts</th>
                </tr>
              </thead>
              <tbody>
                {COMPETITION_TYPES.map((t: CompetitionType) => {
                  const r = c.types[t];
                  const upd = (p: Partial<typeof r>) =>
                    set({ types: { ...c.types, [t]: { ...r, ...p } } });
                  return (
                    <tr key={t}>
                      <td className="py-1">{COMPETITION_TYPE_LABELS[t]}</td>
                      <td className="py-1 text-center">
                        <Switch
                          size="sm"
                          label={`${COMPETITION_TYPE_LABELS[t]} on`}
                          checked={r.enabled}
                          onChange={(v) => upd({ enabled: v })}
                        />
                      </td>
                      <td className="py-1 text-right">
                        <input
                          aria-label={`${COMPETITION_TYPE_LABELS[t]} win percent`}
                          className={inputCls}
                          type="number"
                          value={r.winPercent}
                          onChange={(e) => upd({ winPercent: num(e.target.value, 0, 500) })}
                        />
                      </td>
                      <td className="py-1 text-right">
                        <input
                          aria-label={`${COMPETITION_TYPE_LABELS[t]} loss percent`}
                          className={inputCls}
                          type="number"
                          value={r.lossPercent}
                          onChange={(e) => upd({ lossPercent: num(e.target.value, 0, 500) })}
                        />
                      </td>
                      <td className="py-1 text-center">
                        <Switch
                          size="sm"
                          label={`${COMPETITION_TYPE_LABELS[t]} deducts`}
                          checked={r.deduct}
                          disabled={t === 'friendly'}
                          onChange={(v) => upd({ deduct: v })}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['minDeduction', 'Smallest deduction', 0, 1000],
                ['maxDeduction', 'Largest deduction', 0, 1000],
                ['drawPercent', 'Draw points (% of a win)', 0, 100],
                ['pairDailyLimit', 'Counted matches per pair per day', 1, 50],
                ['disputeHours', 'Hours to dispute a result', 1, 168],
                ['maxRatingGap', 'Ranked: max rating gap (0 = any)', 0, 2000],
              ] as const
            ).map(([k, label, min, max]) => (
              <label key={k} className="flex items-center justify-between gap-2 text-label">
                {label}
                <input
                  className={inputCls}
                  type="number"
                  value={c[k]}
                  onChange={(e) => set({ [k]: num(e.target.value, min, max) })}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">When the balance is too low</span>
            <Pick
              label="Zero-balance policy"
              value={c.zeroBalance}
              onChange={(v) => set({ zeroBalance: v })}
              options={ZERO_BALANCE_POLICIES.map((z) => ({ id: z, label: ZERO_BALANCE_LABELS[z] }))}
            />
            {c.zeroBalance === 'allow_negative' ? (
              <label className="flex items-center justify-between gap-2 text-label">
                Lowest allowed balance
                <input
                  className={inputCls}
                  type="number"
                  value={c.negativeLimit}
                  onChange={(e) => set({ negativeLimit: num(e.target.value, -1000, 0) })}
                />
              </label>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-label font-semibold">Leaving a game early</span>
            <Pick
              label="Forfeit rule"
              value={c.leave}
              onChange={(v) => set({ leave: v })}
              options={[
                { id: 'loss', label: 'Counts as a loss' },
                { id: 'no_points', label: 'Nobody gets points' },
              ]}
            />
          </div>
          <div className="flex justify-end">
            <Button loading={saving} onClick={() => void save()}>
              Save rules
            </Button>
          </div>
        </div>
      </Section>
      <ReviewQueue />
      <Section title="Rules history">
        {hist.data?.length ? (
          <ul className="flex flex-col gap-1 text-meta">
            {hist.data.map((h) => (
              <li key={h.version} className="flex justify-between">
                <span>
                  Version {h.version} · deductions {h.config.deductions ? 'on' : 'off'} · Hard{' '}
                  {h.config.table.hard.win}/{h.config.table.hard.loss}
                </span>
                <span className="text-text-muted">
                  {h.by} · {when(h.at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-meta text-text-muted">
            The defaults are in use; nothing has been changed yet.
          </p>
        )}
      </Section>
    </div>
  );
}

function ReviewQueue() {
  const pn = usePlayerName();
  const api = useCompetitionApi();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<'under_review' | 'deductions' | 'all'>('under_review');
  const read = React.useCallback(
    () => api.adminMatches(filter === 'deductions' ? { deductions: true } : { state: filter }),
    [api, filter],
  );
  const { data, reload } = useCompetitionLive(read);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const act = async (m: MatchView, what: 'uphold' | 'void' | 'reverse') => {
    const note = (notes[m.id] ?? '').trim();
    try {
      if (what === 'reverse') await api.reverse(m.id, note);
      else await api.decide(m.id, what, note);
      toast({ title: 'Done, and recorded in the audit log', tone: 'success' });
      void reload();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Section
      title={`Results and deductions${data?.underReview ? ` · ${data.underReview} to review` : ''}`}
      aside={
        <Pick
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'under_review', label: 'To review' },
            { id: 'deductions', label: 'Deductions' },
            { id: 'all', label: 'All' },
          ]}
        />
      }
    >
      {data ? (
        <div className="mb-2 text-meta text-text-muted">
          Settled points: +{data.totals.earned} earned, −{data.totals.deducted} deducted over{' '}
          {data.totals.matches} matches.
        </div>
      ) : null}
      {!data ? (
        <div className="text-meta text-text-muted">Loading…</div>
      ) : data.items.length ? (
        <ul className="flex flex-col gap-3">
          {data.items.map((m) => (
            <li key={m.id} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap justify-between gap-2 text-label font-semibold">
                <span>
                  {m.lines
                    .map((l) => `${pn(l.userId, l.name)} ${l.result === 'win' ? '🏆' : ''}`)
                    .join(' vs ')}{' '}
                  · {hubGameTitle(m.game)}
                </span>
                <span className="text-meta text-text-muted">
                  {when(m.at)} · {m.state.replace('_', ' ')}
                </span>
              </div>
              <div className="text-meta text-text-muted">
                {m.lines
                  .map(
                    (l) =>
                      `${pn(l.userId, l.name)}: ${l.earned ? `+${l.earned}` : ''}${l.deducted ? `−${l.deducted}` : ''}${!l.earned && !l.deducted ? '0' : ''}`,
                  )
                  .join(' · ')}
              </div>
              {m.dispute ? (
                <div className="text-meta">
                  Dispute by {m.dispute.by}: “{m.dispute.reason}”
                </div>
              ) : null}
              {m.decision ? (
                <div className="text-meta text-text-muted">
                  Decision: {m.decision.note} ({m.decision.by})
                </div>
              ) : null}
              {['under_review', 'settled', 'upheld'].includes(m.state) ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    className="h-8 min-w-48 flex-1 rounded-md border border-border bg-surface px-2 text-label"
                    placeholder="Reason (required, kept in the audit log)"
                    value={notes[m.id] ?? ''}
                    onChange={(e) => setNotes({ ...notes, [m.id]: e.target.value })}
                  />
                  {m.state === 'under_review' ? (
                    <>
                      <Button
                        size="sm"
                        disabled={(notes[m.id] ?? '').trim().length < 5}
                        onClick={() => void act(m, 'uphold')}
                      >
                        <Gavel /> Uphold
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={(notes[m.id] ?? '').trim().length < 5}
                        onClick={() => void act(m, 'void')}
                      >
                        Cancel result
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={(notes[m.id] ?? '').trim().length < 5}
                      onClick={() => void act(m, 'reverse')}
                    >
                      <Undo2 /> Reverse
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-muted">Nothing here.</p>
      )}
    </Section>
  );
}
