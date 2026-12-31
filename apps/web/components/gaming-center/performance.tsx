'use client';
import * as React from 'react';
import {
  GAMING_CENTER,
  type Division,
  type GamingProgress,
  type MyGamingProfile,
  type ProgressWeek,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { useEngineChange } from '@/lib/engine';
import { GameTable, Matches, Tiles } from '../gaming-profile/screen';
import './gaming-center.css';

const n = (v: number) => v.toLocaleString('en');
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const SHOWS = [
  { id: 'matches', title: 'Matches against people' },
  { id: 'finished', title: 'All finished games' },
] as const;
type Show = (typeof SHOWS)[number]['id'];
const PARTS: Record<Show, { key: 'won' | 'drawn' | 'lost' | 'finished'; title: string }[]> = {
  matches: [
    { key: 'won', title: 'Won' },
    { key: 'drawn', title: 'Draw' },
    { key: 'lost', title: 'Lost' },
  ],
  finished: [{ key: 'finished', title: 'Finished' }],
};

/** One column a week; the numbers of the week you point at, and all of them as a table. */
function Weeks({ weeks }: { weeks: ProgressWeek[] }) {
  const [show, setShow] = React.useState<Show>(
    weeks.some((w) => w.won + w.drawn + w.lost) ? 'matches' : 'finished',
  );
  const [at, setAt] = React.useState(weeks.length - 1);
  const parts = PARTS[show];
  const sum = (w: ProgressWeek) => parts.reduce((a, p) => a + w[p.key], 0);
  const top = Math.max(4, ...weeks.map(sum));
  const w = weeks[at]!;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body font-medium">Your last {weeks.length} weeks</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="What to show">
          {SHOWS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={show === s.id}
              onClick={() => setShow(s.id)}
              className={cn(
                'min-h-8 rounded-full border px-3 text-meta',
                show === s.id
                  ? 'border-accent bg-accent-soft'
                  : 'border-border text-text-muted hover:border-accent',
              )}
            >
              {s.title}
            </button>
          ))}
        </div>
      </div>
      <p className="text-label tabular-nums" aria-live="polite" data-testid="week-line">
        <span className="text-text-muted">Week of {day(w.from)}: </span>
        {parts.map((p) => `${n(w[p.key])} ${p.title.toLowerCase()}`).join(' · ')}
        {w.coins ? ` · ${n(w.coins)} SC` : ''}
      </p>
      <div className="flex h-44 gap-1 border-b border-border" data-testid="weeks-chart">
        {weeks.map((x, i) => (
          <button
            key={x.from}
            type="button"
            aria-label={`Week of ${day(x.from)}: ${sum(x)}`}
            aria-pressed={i === at}
            onPointerEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onClick={() => setAt(i)}
            className={cn(
              'flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-t-lg pt-5',
              i === at && 'bg-surface-raised',
            )}
          >
            <span
              className="gc-col flex w-full max-w-6 flex-col justify-end gap-0.5"
              style={{ height: `${(sum(x) / top) * 100}%` }}
            >
              {parts
                .filter((p) => x[p.key])
                .map((p) => (
                  <span
                    key={p.key}
                    className={`gc-part gc-${p.key} block w-full`}
                    style={{ flex: x[p.key] }}
                  />
                ))}
            </span>
          </button>
        ))}
      </div>
      <div className="flex justify-between text-meta text-text-muted">
        <span>{day(weeks[0]!.from)}</span>
        <span>This week</span>
      </div>
      {parts.length > 1 ? (
        <ul className="flex flex-wrap gap-4 text-meta">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-1.5">
              <i className={`gc-${p.key} size-2.5 rounded-sm`} aria-hidden /> {p.title}
            </li>
          ))}
        </ul>
      ) : null}
      <details className="text-meta">
        <summary className="cursor-pointer text-text-muted">Show as a table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-80 text-end tabular-nums">
            <thead className="text-text-muted">
              <tr>
                {['Week of', 'Finished', 'Won', 'Draw', 'Lost', 'SC'].map((h) => (
                  <th key={h} className="py-1 font-normal first:text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...weeks].reverse().map((x) => (
                <tr key={x.from} className="border-t border-border">
                  <td className="py-1 text-start">{day(x.from)}</td>
                  {[x.finished, x.won, x.drawn, x.lost, x.coins].map((v, i) => (
                    <td key={i}>{n(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/** Where somebody plays most and how often it ends well: from finished games only. */
function Kinds({ kinds }: { kinds: GamingProgress['kinds'] }) {
  const top = Math.max(...kinds.map((k) => k.finished));
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <h3 className="text-body font-medium">What you play</h3>
      <ul className="flex flex-col gap-3">
        {kinds.map((k) => (
          <li key={k.id}>
            <div className="flex items-baseline justify-between gap-3 text-label">
              <span className="min-w-0 truncate">
                <span aria-hidden>{k.emoji}</span> {k.title}
              </span>
              <span className="shrink-0 text-meta tabular-nums text-text-muted">
                {n(k.finished)} finished · {n(k.won)} won
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-surface-raised" aria-hidden>
              <div
                className="gc-finished h-full rounded-full"
                style={{ width: `${(k.finished / top) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The performance centre of one half: weeks, kinds of games, every game and the last matches. */
export function PerformancePage({ p, division }: { p: MyGamingProfile; division: Division }) {
  const api = useGamesApi();
  const [data, setData] = React.useState<GamingProgress | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(
    () =>
      void api.match.progress(division).then(
        (x) => {
          setData(x);
          setError(null);
        },
        (e) => setError((e as Error).message),
      ),
    [api, division],
  );
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  const s = p[division];
  const pct = (v: number | null) => (v === null ? '–' : `${v}%`);
  return (
    <div className="flex flex-col gap-5" data-testid="center-performance">
      <Tiles
        of={[
          ['Matches', n(s.people.played)],
          ['Won', n(s.people.wins)],
          ['Lost', n(s.people.losses)],
          ['Win rate', pct(s.people.winRate)],
          ['Longest win run', n(s.people.bestRun)],
          ['All finished games', n(s.played)],
        ]}
      />
      <p className="text-meta text-text-muted">
        The first five count finished matches against people. Games alone and against the computer
        are only in the last one.
      </p>
      {error && !data ? (
        <StateView
          state="error"
          title="Your progress didn’t load"
          description={error}
          action={<Button onClick={load}>Try again</Button>}
        />
      ) : !data ? (
        <StateView state="loading" title="Loading your progress…" />
      ) : data.kinds.length ? (
        <>
          <Weeks weeks={data.weeks} />
          <Kinds kinds={data.kinds} />
        </>
      ) : (
        <p className="rounded-2xl border border-border bg-surface p-4 text-body text-text-muted">
          Finish a game in the {GAMING_CENTER} and your weeks show here.
        </p>
      )}
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <h3 className="text-body font-medium">Game by game</h3>
        <GameTable s={s} />
      </section>
      <Matches sections={[division]} only={division} />
    </div>
  );
}
