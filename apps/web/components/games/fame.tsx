'use client';
import * as React from 'react';
import { Award, Gift, Pin, PinOff, Sparkles, Star, Trophy } from 'lucide-react';
import {
  hubGameTitle,
  type FameRow,
  type FameSettings,
  type TrophyView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, Switch, cn } from '@sampledge/ui';
import { useCompetitionLive } from '@/lib/game-competition';
import { useFameApi, type FameAdminView } from '@/lib/game-fame';
import { useTimeLeft } from './missions';
import { Card, useAct } from './teams';

const MEDALS = ['🥇', '🥈', '🥉'];

// ---------------------------------------------------------------- trophies tab

/** Games → Trophies: weekly mystery box and your trophy room. */
export function TrophiesTab() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="trophies-tab">
      <div className="lg:col-span-2">
        <TrophyRoom userId="me" />
      </div>
      <MysteryBoxCard />
    </div>
  );
}

function MysteryBoxCard() {
  const api = useFameApi();
  const act = useAct();
  const read = React.useCallback(() => api.mystery(), [api]);
  const { data: m, setData } = useCompetitionLive(read);
  const left = useTimeLeft(m?.endsAt);
  const [shaking, setShaking] = React.useState(false);
  if (!m || !m.enabled) return null;
  const open = async () => {
    setShaking(true);
    const r = await act(() => api.openMystery());
    setTimeout(() => setShaking(false), 600);
    if (r) setData(r);
  };
  return (
    <Card
      title="Weekly mystery box"
      icon={<Gift />}
      testId="mystery-box"
      className="self-start"
      aside={<span className="text-meta text-text-muted">{left}</span>}
    >
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <span
          aria-hidden
          className={cn(
            'text-7xl transition-transform',
            shaking && 'animate-bounce',
            m.status === 'locked' && 'grayscale opacity-60',
          )}
        >
          {m.status === 'opened' ? (m.reward?.emoji ?? '🎁') : '🎁'}
        </span>
        {m.status === 'opened' && m.reward ? (
          <div data-testid="mystery-reward">
            <div className="text-title font-black">{m.reward.label}!</div>
            <div className="text-body text-text-muted">
              +{m.reward.points} points added to your wallet. A new box next week.
            </div>
          </div>
        ) : m.status === 'ready' ? (
          <>
            <div className="text-body">You played {m.daysPlayed} days this week. It’s yours!</div>
            <Button onClick={() => void open()}>
              <Sparkles className="size-4" /> Open the box
            </Button>
          </>
        ) : (
          <>
            <div className="text-body">
              Play on {m.daysNeeded} different days this week to unlock it.
            </div>
            <div
              className="flex gap-1"
              role="img"
              aria-label={`${m.daysPlayed} of ${m.daysNeeded} days`}
            >
              {Array.from({ length: m.daysNeeded }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'size-4 rounded-full',
                    i < m.daysPlayed ? 'bg-emerald-500' : 'bg-border',
                  )}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <details className="mt-2 text-meta">
        <summary className="cursor-pointer font-semibold">What can be inside?</summary>
        <p className="mt-1 text-text-muted">
          Free, no purchase. Your box’s prize is fixed for the week, so there’s nothing to re-roll.
          Chances:
        </p>
        <ul className="mt-1 grid gap-0.5">
          {m.odds.map((o) => (
            <li key={o.label} className="flex justify-between">
              <span>
                {o.emoji} {o.label} · {o.points} pts
              </span>
              <span className="tabular-nums text-text-muted">{o.chance}%</span>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

/** A person's trophy room (yours can pin up to three to show first). */
export function TrophyRoom({ userId }: { userId: string }) {
  const api = useFameApi();
  const act = useAct();
  const read = React.useCallback(() => api.trophies(userId), [api, userId]);
  const { data: r, error, setData } = useCompetitionLive(read);
  if (error && !r)
    return <StateView state="error" title="The trophy room didn’t load" description={error} />;
  if (!r) return <StateView state="loading" title="Loading trophies…" />;
  if (r.hidden)
    return (
      <StateView
        state="empty"
        title={`${r.name} keeps their trophies private`}
        description="They’ve chosen not to appear on leaderboards."
      />
    );
  const pinned = new Set(r.showcase.map((x) => x.id));
  const pin = (t: TrophyView) => {
    const ids = pinned.has(t.id)
      ? r.showcase.filter((x) => x.id !== t.id).map((x) => x.id)
      : [...r.showcase.map((x) => x.id), t.id].slice(-3);
    void act(() => api.showcase(ids)).then((x) => x && setData(x));
  };
  const tiles: [string, number, string][] = [
    ['🥇', r.counts.gold, 'Gold'],
    ['🥈', r.counts.silver, 'Silver'],
    ['🥉', r.counts.bronze, 'Bronze'],
    ['⚔️', r.counts.battles, 'Battles won'],
    ['🤺', r.counts.challenges, '1v1 wins'],
    ['🏅', r.counts.achievements, 'Badges'],
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="trophy-room">
      <section className="rounded-3xl bg-gradient-to-br from-[#78350F] via-[#B45309] to-[#1E1B4B] p-5 text-white shadow-lg">
        <div className="text-meta font-semibold uppercase tracking-widest opacity-90">
          Trophy room
        </div>
        <h2 className="text-display font-black">{r.mine ? 'Your trophies' : r.name}</h2>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {tiles.map(([e, n, label]) => (
            <div key={label} className="rounded-xl bg-white/15 p-2 text-center">
              <div className="text-2xl">{e}</div>
              <div className="text-title font-black tabular-nums">{n}</div>
              <div className="text-meta opacity-90">{label}</div>
            </div>
          ))}
        </div>
      </section>
      {r.showcase.length ? (
        <Card title="Showcase" icon={<Star />} testId="showcase">
          <div className="grid gap-2 sm:grid-cols-3">
            {r.showcase.map((t) => (
              <TrophyCard key={t.id} t={t} big />
            ))}
          </div>
        </Card>
      ) : null}
      <Card
        title={`All trophies (${r.trophies.length})`}
        icon={<Trophy />}
        aside={
          r.mine ? (
            <span className="text-meta text-text-muted">Pin up to three to show first</span>
          ) : null
        }
      >
        {r.trophies.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {r.trophies.map((t) => (
              <TrophyCard
                key={t.id}
                t={t}
                pinned={pinned.has(t.id)}
                onPin={r.mine ? () => pin(t) : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="text-body text-text-muted">
            {r.mine
              ? 'No trophies yet. Win a tournament, a team battle or earn badges to fill this room.'
              : 'No trophies yet.'}
          </p>
        )}
      </Card>
      {r.records.length ? (
        <Card title="Personal bests" icon={<Award />}>
          <ul className="grid gap-1 sm:grid-cols-2">
            {r.records.map((x) => (
              <li
                key={x.game}
                className="flex justify-between rounded-lg bg-surface-raised px-3 py-2"
              >
                <span>{hubGameTitle(x.game)}</span>
                <span className="font-bold tabular-nums">{x.best} pts</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function TrophyCard({
  t,
  big,
  pinned,
  onPin,
}: {
  t: TrophyView;
  big?: boolean;
  pinned?: boolean;
  onPin?: () => void;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-xl border border-border bg-surface-raised p-3',
        big && 'flex-col text-center',
      )}
    >
      <span className={big ? 'text-5xl' : 'text-3xl'} aria-hidden>
        {t.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t.title}</span>
        <span className="block text-meta text-text-muted">{t.detail}</span>
        <span className="block text-meta text-text-muted">
          {new Date(t.at).toLocaleDateString()}
        </span>
      </span>
      {onPin ? (
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={onPin}
          aria-label={pinned ? `Unpin ${t.title}` : `Pin ${t.title}`}
          aria-pressed={pinned}
        >
          {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </Button>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Hall of Fame tab

/** Games → Hall of Fame: recent moments with cheers, and the all-time greats. */
export function HallOfFameTab() {
  const api = useFameApi();
  const act = useAct();
  const readFeed = React.useCallback(() => api.feed(), [api]);
  const feed = useCompetitionLive(readFeed);
  const readHof = React.useCallback(() => api.hallOfFame(), [api]);
  const hof = useCompetitionLive(readHof);
  const [person, setPerson] = React.useState<FameRow | null>(null);
  const cheer = async (id: string) => {
    const r = await act(() => api.cheer(id));
    if (r && feed.data)
      feed.setData({
        items: feed.data.items.map((i) =>
          i.id === id ? { ...i, cheered: r.cheered, cheers: r.cheers } : i,
        ),
      });
  };
  const h = hof.data;
  const board = (title: string, emoji: string, rows: FameRow[], unit: string, id: string) =>
    rows.length ? (
      <Card title={`${emoji} ${title}`} testId={id}>
        <ol className="flex flex-col gap-1">
          {rows.map((r, i) => (
            <li key={r.userId}>
              <button
                type="button"
                onClick={() => setPerson(r)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-raised"
              >
                <span className="w-7 text-center font-black">{i < 3 ? MEDALS[i] : i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="font-bold tabular-nums">
                  {r.value} {r.value === 1 && unit === 'wins' ? 'win' : unit}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </Card>
    ) : null;
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="hall-of-fame-tab">
      <Card
        title="Recent moments"
        icon={<Sparkles />}
        className="self-start lg:col-span-1"
        testId="games-feed"
      >
        {feed.data?.items.length ? (
          <ul className="flex flex-col gap-2">
            {feed.data.items.map((i) => (
              <li key={i.id} className="flex items-start gap-2 rounded-xl bg-surface-raised p-2">
                <span className="text-2xl" aria-hidden>
                  {i.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body">{i.text}</span>
                  <span className="text-meta text-text-muted">
                    {new Date(i.at).toLocaleString(undefined, {
                      day: 'numeric',
                      month: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </span>
                {i.canCheer ? (
                  <Button
                    size="sm"
                    variant={i.cheered ? 'primary' : 'secondary'}
                    onClick={() => void cheer(i.id)}
                    aria-pressed={i.cheered}
                    aria-label={i.cheered ? 'Take back your cheer' : 'Cheer'}
                  >
                    👏 {i.cheers || ''}
                  </Button>
                ) : i.cheers ? (
                  <span className="text-meta text-text-muted">👏 {i.cheers}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-text-muted">
            Tournament wins, season champions, team battles and new badges show up here.
          </p>
        )}
      </Card>
      <div className="flex flex-col gap-4 lg:col-span-2">
        {hof.error && !h ? (
          <StateView state="empty" title="Hall of Fame" description={hof.error} />
        ) : !h ? (
          <StateView state="loading" title="Loading the Hall of Fame…" />
        ) : (
          <>
            <section className="rounded-3xl bg-gradient-to-br from-[#1E1B4B] via-[#4C1D95] to-[#B45309] p-5 text-white shadow-lg">
              <div className="text-meta font-semibold uppercase tracking-widest opacity-90">
                Hall of Fame
              </div>
              <h2 className="text-display font-black">Legends of the workspace</h2>
              {h.seasons.length ? (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="season-champions">
                  {h.seasons.map((s) => (
                    <li key={s.key} className="rounded-xl bg-white/15 p-3">
                      <div className="font-bold">{s.label}</div>
                      <div className="text-label opacity-90">
                        {s.champions.map((c) => `${MEDALS[c.place - 1]} ${c.name}`).join('  ')}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 opacity-90">
                  Season champions appear here when the first season ends.
                </p>
              )}
            </section>
            <div className="grid gap-4 md:grid-cols-2">
              {board('Tournament champions', '🏆', h.tournaments, 'wins', 'hof-tournaments')}
              {board('All-time points', '💰', h.points, 'pts', 'hof-points')}
              {board('Longest win streaks', '🔥', h.winStreaks, 'in a row', 'hof-streaks')}
              {board('Most badges', '🏅', h.achievers, '', 'hof-badges')}
              {board('Most cheered', '👏', h.cheered, '', 'hof-cheered')}
              {h.teams.length ? (
                <Card title="⚔️ Greatest teams" testId="hof-teams">
                  <ol className="flex flex-col gap-1">
                    {h.teams.map((t, i) => (
                      <li key={t.teamId} className="flex items-center gap-2 px-2 py-1.5">
                        <span className="w-7 text-center font-black">
                          {i < 3 ? MEDALS[i] : i + 1}
                        </span>
                        <span
                          className="flex size-7 items-center justify-center rounded-lg"
                          style={{ background: t.color }}
                        >
                          {t.emoji}
                        </span>
                        <span className="flex-1">{t.name}</span>
                        <span className="text-meta text-text-muted">best run {t.bestRun}</span>
                        <span className="font-bold tabular-nums">
                          {t.wins} {t.wins === 1 ? 'win' : 'wins'}
                        </span>
                      </li>
                    ))}
                  </ol>
                </Card>
              ) : null}
            </div>
          </>
        )}
      </div>
      {person ? (
        <Dialog open onOpenChange={(o) => !o && setPerson(null)}>
          <DialogContent title={`${person.name}’s trophies`} className="max-w-3xl">
            <TrophyRoom userId={person.userId} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- owner rules

export function FameAdmin() {
  const api = useFameApi();
  const act = useAct();
  const [v, setV] = React.useState<FameAdminView | null>(null);
  const [d, setD] = React.useState<FameSettings | null>(null);
  React.useEffect(() => {
    void api.admin().then((x) => {
      setV(x);
      setD(x.settings);
    });
  }, [api]);
  if (!v || !d) return null;
  const sw = (
    label: string,
    hint: string,
    key: 'trophyRoom' | 'feed' | 'cheers' | 'hallOfFame',
  ) => (
    <div className="flex items-center justify-between gap-3">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="text-meta text-text-muted">{hint}</span>
      </span>
      <Switch label={label} checked={d[key]} onChange={(x) => setD({ ...d, [key]: x })} />
    </div>
  );
  return (
    <Card title="Trophies, mystery box and Hall of Fame" icon={<Award />} testId="fame-admin">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          {sw('Trophy room', 'Everyone’s podiums, battles and badges in one place.', 'trophyRoom')}
          {sw('Moments feed', 'Wins, champions and badges from the last two weeks.', 'feed')}
          {sw('Cheers', 'People can cheer each other’s moments.', 'cheers')}
          {sw('Hall of Fame', 'Season champions and all-time greats.', 'hallOfFame')}
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Weekly mystery box</span>
              <span className="text-meta text-text-muted">
                Free; fixed prize per week; odds shown to everyone.
              </span>
            </span>
            <Switch
              label="Weekly mystery box"
              checked={d.mystery.enabled}
              onChange={(x) => setD({ ...d, mystery: { ...d.mystery, enabled: x } })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-meta">
              Days played to unlock
              <input
                type="number"
                min={1}
                max={7}
                className="rounded-lg border border-border bg-surface px-2 py-1"
                value={d.mystery.days}
                onChange={(e) =>
                  setD({
                    ...d,
                    mystery: {
                      ...d.mystery,
                      days: Math.min(7, Math.max(1, Number(e.target.value) || 1)),
                    },
                  })
                }
              />
            </label>
            <label className="flex flex-col gap-1 text-meta">
              Prize size (%)
              <input
                type="number"
                min={0}
                max={300}
                className="rounded-lg border border-border bg-surface px-2 py-1"
                value={d.mystery.percent}
                onChange={(e) =>
                  setD({
                    ...d,
                    mystery: {
                      ...d.mystery,
                      percent: Math.min(300, Math.max(0, Number(e.target.value) || 0)),
                    },
                  })
                }
              />
            </label>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-meta text-text-muted">
          {v.version ? `Version ${v.version}` : 'Using the defaults'}
          {v.history[0]
            ? ` · last changed by ${v.history[0].by}, ${new Date(v.history[0].at).toLocaleString()}`
            : ''}
        </span>
        <Button
          size="sm"
          onClick={() =>
            void act(() => api.setAdmin(d), 'Saved').then((r) => {
              if (!r) return;
              setV(r);
              setD(r.settings);
            })
          }
        >
          Save
        </Button>
      </div>
    </Card>
  );
}
