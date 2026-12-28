'use client';
import * as React from 'react';
import { ExternalLink } from 'lucide-react';
import {
  SOCIAL_METRICS,
  SOCIAL_PLATFORM_BY_ID,
  socialEngagement,
  socialReports,
  type SocialAnalytics,
  type SocialMetrics,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { compact, useSocialApi } from '@/lib/social-publishing';
import { Sparkline, TrendChart } from '../insights/charts';
import { PlatformMark } from './platform-ui';

/** The numbers a platform gave, in one line; nothing for the ones it didn't. */
export function metricLine(m: SocialMetrics) {
  return SOCIAL_METRICS.flatMap(({ id, label }) => {
    const n = m[id];
    return n == null ? [] : [`${compact(n)} ${label.toLowerCase()}`];
  }).join(' · ');
}

const CARD = 'rounded-2xl border border-border bg-surface p-4 shadow-sm';
const TRENDS = [
  ['posts', 'Posts published'],
  ['views', 'Views'],
  ['engagement', 'Engagement'],
] as const;

/** Only what the platforms themselves report; a number nobody gives says "Unavailable". */
export function AnalyticsTab() {
  const api = useSocialApi();
  const [days, setDays] = React.useState(30);
  const [a, setA] = React.useState<SocialAnalytics | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [trend, setTrend] = React.useState<(typeof TRENDS)[number][0]>('posts');
  const asked = React.useRef(0);
  const read = React.useCallback(async () => {
    asked.current = days;
    setError(null);
    try {
      const got = await api.analytics(days);
      if (asked.current === days) setA(got);
    } catch (e) {
      if (asked.current === days) setError((e as Error).message);
    }
  }, [api, days]);
  React.useEffect(() => {
    setA(null);
    void read();
  }, [read]);
  const on = a?.byPlatform.map((p) => p.platform) ?? [];
  const engagement = a && socialEngagement(a.totals);
  const known = a?.trend.some((d) => d[trend] !== null) ?? false;
  const short = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  return (
    <div className="space-y-4" data-testid="social-analytics">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === days}
            onClick={() => setDays(d)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-label',
              d === days
                ? 'border-accent bg-accent-soft font-semibold text-text'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            Last {d} days
          </button>
        ))}
      </div>
      {!a ? (
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t load the numbers' : 'Loading'}
          description={error ?? undefined}
          action={error ? <Button onClick={() => void read()}>Try again</Button> : undefined}
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Tile label="Posts published" value={a.trend.reduce((n, d) => n + d.posts, 0)} />
            <Tile
              label="Engagement"
              value={engagement}
              hint="Likes, comments, shares and saves together"
              why="No platform reported any yet"
            />
            {SOCIAL_METRICS.map((m) => {
              const tells = on.filter((p) => socialReports(p, m.id));
              return (
                <Tile
                  key={m.id}
                  label={m.label}
                  value={a.totals[m.id] ?? null}
                  hint={m.hint}
                  why={
                    tells.length
                      ? 'Not reported yet'
                      : on.length
                        ? 'The platforms you published on don’t share this'
                        : 'Nothing published in this time'
                  }
                />
              );
            })}
          </dl>
          <section className={CARD}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-label font-semibold text-text">Day by day</h3>
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
                {TRENDS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={trend === id}
                    onClick={() => setTrend(id)}
                    className={cn(
                      'rounded-full px-3 py-1 text-meta',
                      trend === id
                        ? 'bg-accent-soft font-semibold text-text'
                        : 'text-text-muted hover:text-text',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {known ? (
              <>
                <TrendChart
                  labels={a.trend.map((d) => d.day)}
                  series={[
                    {
                      label: TRENDS.find(([id]) => id === trend)![1],
                      values: a.trend.map((d) => d[trend] ?? 0),
                      area: true,
                    },
                  ]}
                  height={220}
                  formatLabel={short}
                />
                {trend === 'posts' ? null : (
                  <p className="mt-2 text-meta text-text-subtle">
                    Counted on the day a post was published.
                  </p>
                )}
              </>
            ) : (
              <p className="py-8 text-center text-label font-normal text-text-muted">
                Unavailable: no platform reported this for the chosen time.
              </p>
            )}
          </section>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={CARD}>
              <h3 className="mb-1 text-label font-semibold text-text">Follower growth</h3>
              {a.followers.length ? (
                <ul className="divide-y divide-border">
                  {a.followers.map((f) => {
                    const from = f.points[0]!.followers;
                    const to = f.points.at(-1)!.followers;
                    const diff = to - from;
                    return (
                      <li key={f.accountId} className="flex items-center gap-3 py-2.5">
                        <PlatformMark platform={f.platform} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label text-text">{f.name}</span>
                          <span className="block text-meta text-text-muted">
                            {to.toLocaleString()} followers
                            {f.points.length > 1
                              ? ` · ${diff > 0 ? '+' : ''}${diff.toLocaleString()} since ${short(f.points[0]!.day)}`
                              : ' · growth shows after a few days'}
                          </span>
                        </span>
                        {f.points.length > 1 ? (
                          <span className="w-28 shrink-0" aria-hidden>
                            <Sparkline values={f.points.map((p) => p.followers - from)} />
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-4 text-label font-normal text-text-muted">
                  Unavailable: none of your platforms has reported a follower number yet.
                </p>
              )}
            </section>
            <section className={CARD}>
              <h3 className="mb-1 text-label font-semibold text-text">Best posts</h3>
              {a.top.length ? (
                <ul className="divide-y divide-border">
                  {a.top.map((t, i) => (
                    <li
                      key={`${t.postId}-${t.platform}-${i}`}
                      className="flex items-center gap-3 py-2.5"
                    >
                      <PlatformMark platform={t.platform} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label text-text">
                          {t.caption || 'Post without words'}
                        </span>
                        <span className="block text-meta text-text-muted">
                          {metricLine(t.metrics)}
                        </span>
                      </span>
                      {t.remoteUrl ? (
                        <a
                          href={t.remoteUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open on ${SOCIAL_PLATFORM_BY_ID[t.platform].name}`}
                          className="rounded p-1.5 text-accent hover:bg-surface-raised"
                        >
                          <ExternalLink className="size-4" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-4 text-label font-normal text-text-muted">No numbers yet.</p>
              )}
            </section>
          </div>
          {a.byAccount.length ? (
            <section
              tabIndex={0}
              aria-label="Numbers by account"
              className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <table className="w-full text-label">
                <caption className="px-4 pt-4 text-left text-label font-semibold text-text">
                  By account
                </caption>
                <thead className="text-meta text-text-subtle">
                  <tr className="border-b border-border">
                    <th scope="col" className="p-3 text-left">
                      Account
                    </th>
                    <th scope="col" className="p-3 text-right">
                      Posts
                    </th>
                    {SOCIAL_METRICS.map((m) => (
                      <th key={m.id} scope="col" className="p-3 text-right" title={m.hint}>
                        {m.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.byAccount.map((r) => (
                    <tr key={r.accountId} className="border-b border-border last:border-0">
                      <th scope="row" className="p-3 text-left font-normal text-text">
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <PlatformMark platform={r.platform} size="sm" />
                          {r.name}
                        </span>
                      </th>
                      <td className="p-3 text-right tabular-nums text-text">{r.posts}</td>
                      {SOCIAL_METRICS.map((m) => {
                        const v = r[m.id] ?? null;
                        return (
                          <td key={m.id} className="p-3 text-right tabular-nums text-text">
                            {v !== null ? (
                              compact(v)
                            ) : (
                              <span className="text-meta text-text-subtle">
                                {socialReports(r.platform, m.id) ? 'Not yet' : 'Unavailable'}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          <p className="text-meta text-text-subtle">
            Every number comes from the platforms themselves and is refreshed regularly. SampConnect
            never estimates. “Unavailable” means that the platform doesn’t give this number to apps.
          </p>
        </>
      )}
    </div>
  );
}

function Tile({
  label,
  value,
  hint,
  why,
}: {
  label: string;
  value: number | null;
  hint?: string;
  why?: string;
}) {
  return (
    <div className={CARD} title={hint}>
      <dt className="text-meta text-text-muted">{label}</dt>
      <dd>
        {value !== null ? (
          <span className="text-h1 text-text">{compact(value)}</span>
        ) : (
          <>
            <span className="mt-1 block text-label font-semibold text-text-muted">Unavailable</span>
            <span className="block text-meta text-text-subtle">{why}</span>
          </>
        )}
      </dd>
    </div>
  );
}
