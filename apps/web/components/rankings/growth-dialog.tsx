'use client';
import * as React from 'react';
import { Heart, Swords, UserRound, UserRoundCheck, UserRoundPlus } from 'lucide-react';
import {
  HUB_GAMES,
  RANKING_INFO,
  type RankedPerson,
  type RankingGrowth,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { useCompetitionApi } from '@/lib/game-competition';
import { useRanking, useRankingsApi, useRankingsNav } from '@/lib/rankings';
import { Medal } from '../games/game-art';
import { PointsNote } from '../rewards/policy';
import { BOARD_LOOK, Face, scoreText } from './kit';

/** Somebody's growth beside yours: follow it, cheer for it, or challenge them (docs/rankings.md → Growth). */
export function GrowthDialog({
  person,
  onClose,
  onChanged,
}: {
  person: RankedPerson;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const api = useRankingsApi();
  const nav = useRankingsNav();
  const { toast } = useToast();
  const { data, error, reload } = useRanking(`growth ${person.id}`, (a) => a.growth(person.id));
  const [busy, setBusy] = React.useState<'follow' | 'cheer' | null>(null);
  const [picking, setPicking] = React.useState(false);
  const run = async (what: 'follow' | 'cheer', go: () => Promise<unknown>, said: string) => {
    setBusy(what);
    try {
      await go();
      toast({ title: said, tone: 'success' });
      await reload();
      onChanged?.();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const p = data?.person ?? person;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={p.me ? 'Your growth' : `${p.name}: growth`}
        description={
          p.me ? 'Your last eight weeks.' : 'Their last eight weeks, and yours beside them.'
        }
        className="max-w-2xl"
      >
        <div
          className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pe-1"
          data-testid="rank-growth"
        >
          <div
            className="flex flex-wrap items-center gap-3 rounded-2xl p-4 text-white"
            style={{ backgroundImage: BOARD_LOOK.overall }}
          >
            <Face p={p} size="lg" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-title font-black">{p.me ? 'You' : p.name}</p>
              <p className="text-label font-normal">
                {p.tier ? `${p.tier.emoji} ${p.tier.title} · ` : ''}Level {p.level}
              </p>
              <p className="text-meta text-white/90">
                🔥 {p.streak} day{p.streak === 1 ? '' : 's'} now
                {data ? ` · longest ${data.longest}` : ''}
                {data?.cheers ? ` · 👏 ${data.cheers} this week` : ''}
              </p>
            </div>
            <PointsNote onColour about="all" />
          </div>
          {error ? (
            <StateView
              state="error"
              title="This didn’t load"
              description={error}
              action={
                <Button size="sm" variant="secondary" onClick={() => void reload()}>
                  Try again
                </Button>
              }
            />
          ) : null}
          {!data && !error ? (
            <div aria-busy="true" className="h-52 animate-pulse rounded-2xl bg-surface-raised" />
          ) : null}
          {data ? (
            <>
              {p.me ? null : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={data.following ? 'secondary' : 'primary'}
                    aria-pressed={data.following}
                    loading={busy === 'follow'}
                    onClick={() =>
                      void run(
                        'follow',
                        () => api.follow(p.id, !data.following),
                        data.following
                          ? 'You no longer follow their growth'
                          : 'You follow their growth. They are not told.',
                      )
                    }
                  >
                    {data.following ? <UserRoundCheck /> : <UserRoundPlus />}
                    {data.following ? 'Following growth' : 'Follow growth'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={data.cheered}
                    loading={busy === 'cheer'}
                    onClick={() => void run('cheer', () => api.cheer(p.id), 'Cheer sent 👏')}
                  >
                    <Heart className={cn(data.cheered && 'fill-current')} />
                    {data.cheered ? 'Cheered this week' : 'Cheer'}
                  </Button>
                  {data.mayChallenge ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-expanded={picking}
                      onClick={() => setPicking((x) => !x)}
                    >
                      <Swords /> Challenge
                    </Button>
                  ) : null}
                  {p.known && nav ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        onClose();
                        nav.profile(p);
                      }}
                    >
                      <UserRound /> Profile
                    </Button>
                  ) : null}
                </div>
              )}
              {picking ? <Challenge to={p.id} onSent={() => setPicking(false)} /> : null}
              {data.places.length ? (
                <ul className="grid gap-2 sm:grid-cols-2" aria-label="Places">
                  {data.places.map((x) => (
                    <li
                      key={x.board}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
                    >
                      <span aria-hidden className="text-2xl">
                        {RANKING_INFO[x.board].emoji}
                      </span>
                      <span className="min-w-0 flex-1 text-meta text-text-muted">
                        {RANKING_INFO[x.board].title}
                        <b className="block text-label text-text">{scoreText(x.board, x.score)}</b>
                      </span>
                      <span className="text-title font-black text-text">#{x.rank}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <Weeks g={data} />
              {p.badges.length ? (
                <ul className="flex flex-wrap gap-1.5" aria-label="Badges">
                  {p.badges.map((b) => (
                    <li
                      key={b.title}
                      className="flex items-center gap-2 rounded-full border border-border bg-surface-raised py-1.5 pl-1.5 pr-3 text-meta font-semibold text-text"
                    >
                      <Medal id={b.title} emoji={b.emoji} size={28} /> {b.title}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Points per week, theirs beside yours. The numbers are in the table for screen readers. */
function Weeks({ g }: { g: RankingGrowth }) {
  const top = Math.max(1, ...g.weeks.flatMap((w) => [w.points, g.person.me ? 0 : w.mine]));
  const day = (w: string) =>
    new Date(`${w}T00:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const them = g.person.me ? 'You' : g.person.name;
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="flex-1 text-label font-bold text-text">SampCoins per week</h3>
        <span className="flex items-center gap-1.5 text-meta text-text-muted">
          <span aria-hidden className="size-2.5 rounded-full bg-[#7C3AED]" /> {them}
        </span>
        {g.person.me ? null : (
          <span className="flex items-center gap-1.5 text-meta text-text-muted">
            <span aria-hidden className="size-2.5 rounded-full bg-[#F59E0B]" /> You
          </span>
        )}
      </div>
      <div aria-hidden className="flex h-36 items-end gap-2">
        {g.weeks.map((w, i) => (
          <div key={w.week} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
            <div className="flex min-h-0 flex-1 items-end justify-center gap-0.5">
              {[
                [w.points, '#7C3AED'] as const,
                ...(g.person.me ? [] : [[w.mine, '#F59E0B'] as const]),
              ].map(([n, color], k) => (
                <span
                  key={k}
                  title={`${day(w.week)}: ${n.toLocaleString()}`}
                  className="sc-rise w-full max-w-5 rounded-t-md"
                  style={{
                    height: n ? `max(4px, ${(n / top) * 100}%)` : 2,
                    background: n ? color : 'var(--sc-color-border)',
                    animationDelay: `${i * 50}ms`,
                  }}
                />
              ))}
            </div>
            <span className="truncate text-center text-[10px] text-text-muted">{day(w.week)}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>SampCoins per week</caption>
        <thead>
          <tr>
            <th>Week of</th>
            <th>{them}</th>
            {g.person.me ? null : <th>You</th>}
          </tr>
        </thead>
        <tbody>
          {g.weeks.map((w) => (
            <tr key={w.week}>
              <td>{day(w.week)}</td>
              <td>{w.points}</td>
              {g.person.me ? null : <td>{w.mine}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const PLAYABLE = HUB_GAMES.filter((g) => g.room && g.modes.includes('two'));
/** A friendly match, with no points at stake; the other terms are in Games → Challenges. */
function Challenge({ to, onSent }: { to: string; onSent: () => void }) {
  const api = useCompetitionApi();
  const { toast } = useToast();
  const [game, setGame] = React.useState(PLAYABLE[0]!.id);
  const [busy, setBusy] = React.useState(false);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface-raised p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        api
          .challenge({ opponentId: to, game, type: 'friendly' })
          .then(
            () => {
              toast({ title: 'Challenge sent. They have a day to accept.', tone: 'success' });
              onSent();
            },
            (x: Error) => toast({ title: x.message, tone: 'danger' }),
          )
          .finally(() => setBusy(false));
      }}
    >
      <label className="min-w-0 flex-1 basis-48 text-meta font-semibold text-text-muted">
        Game
        <select
          value={game}
          onChange={(e) => setGame(e.target.value)}
          className="mt-1 h-10 w-full rounded-xl border border-border bg-surface px-3 text-label text-text"
        >
          {PLAYABLE.map((g) => (
            <option key={g.id} value={g.id}>
              {g.emoji} {g.title}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" loading={busy}>
        <Swords /> Send challenge
      </Button>
    </form>
  );
}
