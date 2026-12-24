'use client';
import * as React from 'react';
import { Activity, CheckCircle2, Gauge, Hourglass, TriangleAlert, XCircle } from 'lucide-react';
import {
  HEALTH_LIMITS,
  HEALTH_RANGES,
  formatBytes,
  healthErrorShare,
  healthModuleLabel,
  healthTime,
  type HealthRange,
  type HealthState,
  type PlatformHealthHistory,
  type PlatformUsageDay,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn } from '@sampledge/ui';
import { BarChart } from '../insights/charts';
import { errorText, usePlatformApi } from './api';

const RANGE_LABEL: Record<HealthRange, string> = {
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
};
const n = (x: number) => x.toLocaleString();
const card = 'rounded-xl border border-border bg-surface p-5';

const STATE: Record<
  HealthState,
  { label: string; tone: 'success' | 'warning' | 'danger'; icon: typeof CheckCircle2 }
> = {
  ok: { label: 'Normal', tone: 'success', icon: CheckCircle2 },
  slow: { label: 'Slow', tone: 'warning', icon: Hourglass },
  failing: { label: 'Failing', tone: 'danger', icon: XCircle },
};

/**
 * Console → System health, over time (docs/monitoring.md): how every part of SampConnect
 * answered, uptime, failed background work, and use per day. Counts and times only.
 */
export function SystemHealthHistory() {
  const api = usePlatformApi();
  const [range, setRange] = React.useState<HealthRange>('24h');
  const [d, setD] = React.useState<PlatformHealthHistory | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const wanted = React.useRef(range);
  const load = React.useCallback(() => {
    wanted.current = range;
    api
      .healthHistory(range)
      .then((x) => {
        // A slower answer for a range that was left must not replace the current one.
        if (wanted.current !== x.range) return;
        setD(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, range]);
  React.useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  if (!d)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button variant="secondary" onClick={load}>
            Try again
          </Button>
        }
      />
    ) : (
      <div className="h-64 animate-pulse rounded-xl border border-border bg-surface" />
    );

  const at = (iso: string) =>
    new Date(iso).toLocaleString(
      undefined,
      d.range === '24h'
        ? { hour: '2-digit', minute: '2-digit' }
        : d.range === '7d'
          ? { weekday: 'short', hour: '2-digit', minute: '2-digit' }
          : { day: 'numeric', month: 'short' },
    );
  const labels = d.series.map((s) => s.at);
  const troubled = d.modules.filter((m) => m.state !== 'ok');
  const appErrors = d.appErrors.web + d.appErrors.phone + d.appErrors.desktop;
  const a = d.availability;

  return (
    <>
      <section className={card} data-testid="platform-health-history">
        <div className="flex flex-wrap items-center gap-2">
          <Activity className="size-4 text-accent" aria-hidden />
          <h2 className="text-label text-text">Over time</h2>
          {d.modules.length ? (
            <Badge tone={troubled.length ? 'warning' : 'success'}>
              {troubled.length
                ? `${troubled.length} part${troubled.length === 1 ? '' : 's'} to look at`
                : 'Every part normal'}
            </Badge>
          ) : null}
          <div
            className="ml-auto flex rounded-lg border border-border p-0.5"
            role="group"
            aria-label="Period"
          >
            {HEALTH_RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={cn(
                  'rounded-md px-3 py-1 text-meta',
                  range === r
                    ? 'bg-surface-raised font-medium text-text'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {RANGE_LABEL[r]}
              </button>
            ))}
          </div>
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-meta text-danger">
            Couldn’t refresh: {error}
          </p>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Availability"
            value={a.percent === null ? '–' : `${a.percent}%`}
            note={
              a.percent === null
                ? 'Nothing recorded yet'
                : a.downMinutes
                  ? `${n(a.downMinutes)} min unavailable`
                  : 'No downtime'
            }
          />
          <Tile
            label="Requests"
            value={n(d.totals.requests)}
            note={d.before ? `${n(d.before.requests)} before` : 'No earlier period yet'}
          />
          <Tile
            label="Failed on our side"
            value={healthErrorShare(d.totals)}
            note={
              d.before ? `${healthErrorShare(d.before)} before` : `${n(d.totals.errors)} requests`
            }
          />
          <Tile
            label="95% answered within"
            value={healthTime(d.totals.p95Ms)}
            note={
              d.before
                ? `${healthTime(d.before.p95Ms)} before`
                : `${healthTime(d.totals.avgMs)} on average`
            }
          />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <figure className="min-w-0">
            <figcaption className="mb-2 text-meta text-text-muted">
              Response time: 95% answered within, in milliseconds
            </figcaption>
            <BarChart
              labels={labels}
              formatLabel={at}
              height={170}
              series={[{ label: 'Milliseconds', values: d.series.map((s) => s.p95Ms ?? 0) }]}
            />
          </figure>
          <figure className="min-w-0">
            <figcaption className="mb-2 text-meta text-text-muted">
              Requests that failed on our side
            </figcaption>
            <BarChart
              labels={labels}
              formatLabel={at}
              height={170}
              series={[
                {
                  label: 'Failed',
                  values: d.series.map((s) => s.errors),
                  color: 'var(--sc-color-danger)',
                },
              ]}
            />
          </figure>
        </div>
        {d.since ? (
          <p className="mt-3 text-meta text-text-subtle">
            Recorded since {new Date(d.since).toLocaleString()}. Hourly figures are kept for 90
            days.
          </p>
        ) : null}
      </section>

      <section className={card} data-testid="platform-health-modules">
        <div className="flex items-center gap-2">
          <Gauge className="size-4 text-accent" aria-hidden />
          <h2 className="text-label text-text">Parts of SampConnect</h2>
        </div>
        <p className="mt-1 text-meta text-text-muted">
          Failing: {HEALTH_LIMITS.errorRate * 100}% or more failed. Slow: 5% took longer than{' '}
          {healthTime(HEALTH_LIMITS.p95Ms)}. Fewer than {HEALTH_LIMITS.minRequests} requests are too
          few to judge.
        </p>
        {d.modules.length ? (
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Parts">
            <table className="w-full min-w-[640px] text-body">
              <thead>
                <tr className="border-b border-border text-left text-meta text-text-subtle">
                  <th className="py-2 pr-3 font-medium">Part</th>
                  <th className="py-2 pr-3 font-medium">State</th>
                  <th className="py-2 pr-3 text-right font-medium">Requests</th>
                  <th className="py-2 pr-3 text-right font-medium">Failed</th>
                  <th className="py-2 pr-3 text-right font-medium">Average</th>
                  <th className="py-2 text-right font-medium">95% within</th>
                </tr>
              </thead>
              <tbody>
                {d.modules.map((m) => {
                  const s = STATE[m.state];
                  return (
                    <tr key={m.id} className="border-b border-border last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-text">
                        {healthModuleLabel(m.id)}
                      </th>
                      <td className="py-2 pr-3">
                        {m.requests < HEALTH_LIMITS.minRequests ? (
                          <Badge tone="neutral">Too few to judge</Badge>
                        ) : (
                          <Badge tone={s.tone}>
                            <s.icon className="size-3" aria-hidden /> {s.label}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-text-muted">
                        {n(m.requests)}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-text-muted">
                        {healthErrorShare(m)}
                        {m.before ? <Before>{healthErrorShare(m.before)}</Before> : null}
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-text-muted">
                        {healthTime(m.avgMs)}
                      </td>
                      <td className="py-2 text-right tabular-nums text-text-muted">
                        {healthTime(m.p95Ms)}
                        {m.before ? <Before>{healthTime(m.before.p95Ms)}</Before> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-3 text-body text-text-muted">
            Nothing recorded yet. The first figures appear about half a minute after the server
            starts.
          </p>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Fact
            ok={!d.failedJobs.length}
            title="Background jobs"
            detail={
              d.failedJobs.length
                ? d.failedJobs
                    .slice(0, 4)
                    .map((j) => `${j.job} failed ${n(j.failures)}×`)
                    .join(', ')
                : 'None failed'
            }
          />
          <Fact
            ok={!appErrors}
            title="Errors on people’s screens"
            detail={
              appErrors
                ? `Web ${n(d.appErrors.web)}, phone ${n(d.appErrors.phone)}, desktop ${n(d.appErrors.desktop)}`
                : 'None reported'
            }
          />
          <Fact
            ok={!a.cacheDownMinutes}
            title="Live updates"
            detail={
              a.cacheDownMinutes
                ? `Cache away for ${n(a.cacheDownMinutes)} min`
                : `Up to ${n(d.peakConnections)} connected at once`
            }
          />
        </div>
      </section>

      <Usage days={d.days} />
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-sunken/50 p-3">
      <p className="text-meta text-text-muted">{label}</p>
      <p className="mt-1 font-display text-h2 text-text">{value}</p>
      <p className="mt-0.5 text-meta text-text-subtle">{note}</p>
    </div>
  );
}

const Before = ({ children }: { children: React.ReactNode }) => (
  <span className="block text-meta text-text-subtle">was {children}</span>
);

function Fact({ ok, title, detail }: { ok: boolean; title: string; detail: string }) {
  const Icon = ok ? CheckCircle2 : TriangleAlert;
  return (
    <div className="flex gap-3 rounded-lg border border-border bg-surface-sunken/50 p-3">
      <Icon
        className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-success' : 'text-warning')}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="text-label text-text">{title}</p>
        <p className="break-words text-meta text-text-muted">{detail}</p>
      </div>
    </div>
  );
}

function Usage({ days }: { days: PlatformUsageDay[] }) {
  const today = days.at(-1);
  if (!today) return null;
  const total = (k: 'messages' | 'calls' | 'games' | 'uploads' | 'uploadBytes' | 'filesOpened') =>
    days.reduce((s, x) => s + x[k], 0);
  const charts: { label: string; head: string; note: string; values: number[] }[] = [
    {
      label: 'Active people',
      head: n(today.people ?? 0),
      note: `today, ${n(today.people30 ?? 0)} in 30 days`,
      values: days.map((x) => x.people ?? 0),
    },
    {
      label: 'Messages',
      head: n(total('messages')),
      note: 'in 30 days',
      values: days.map((x) => x.messages),
    },
    {
      label: 'Calls',
      head: n(total('calls')),
      note: 'in 30 days',
      values: days.map((x) => x.calls),
    },
    {
      label: 'Games played',
      head: n(total('games')),
      note: 'in 30 days',
      values: days.map((x) => x.games),
    },
    {
      label: 'Files uploaded',
      head: n(total('uploads')),
      note: `in 30 days, ${formatBytes(total('uploadBytes'))}`,
      values: days.map((x) => x.uploads),
    },
    {
      label: 'Files opened or downloaded',
      head: n(total('filesOpened')),
      note: 'in 30 days',
      values: days.map((x) => x.filesOpened),
    },
  ];
  const day = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const unknown = days.findIndex((x) => x.people !== null);
  return (
    <section className={card} data-testid="platform-usage">
      <h2 className="text-label text-text">Use per day, last 30 days</h2>
      <p className="mt-1 text-meta text-text-muted">
        Counts only, without names or content. Days start at 00:00 UTC.
        {unknown > 0 ? ` Active people are counted from ${day(days[unknown]!.day)}.` : ''}
      </p>
      <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {charts.map((c) => (
          <figure key={c.label} className="min-w-0">
            <figcaption>
              <span className="text-meta text-text-muted">{c.label}</span>
              <span className="mt-0.5 flex items-baseline gap-2">
                <span className="font-display text-h3 text-text">{c.head}</span>
                <span className="text-meta text-text-subtle">{c.note}</span>
              </span>
            </figcaption>
            <BarChart
              labels={days.map((x) => x.day)}
              formatLabel={day}
              height={110}
              series={[{ label: c.label, values: c.values }]}
            />
          </figure>
        ))}
      </div>
    </section>
  );
}
