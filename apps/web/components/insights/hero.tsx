'use client';
import * as React from 'react';
import { Pause, Play, Sparkles } from 'lucide-react';
import {
  INSIGHT_PERIOD_LABEL,
  hubHeadline,
  hubMetric,
  hubUpdates,
  hubValueText,
  smoothPath,
  type HubLiveChange,
  type HubMetricId,
  type HubSectionData,
  type HubSectionId,
  type HubSectionInfo,
  type HubUpdate,
} from '@sampledge/contracts';
import { INSIGHT_LOOKS } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { AnimatedLogo } from '../brand';
import { SectionAmbientArt } from '../section/section-ambient';
import { Ring } from './charts';
import { sideTrends } from './here';
import { HubIcon, useOffScreen } from './look';
import { ChangePill, longDate } from './parts';

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export interface LiveNews {
  since: string;
  changes: HubLiveChange[];
}

/**
 * What a section opens with: where you are, what stands out in words, how many figures improved,
 * what just changed, and every change in a moving line. The curve behind it is the section's own
 * first figure, day by day; with nothing recorded there is no curve.
 */
export function Hero({
  info,
  d,
  compare,
  live,
  online,
  onOpen,
}: {
  info: HubSectionInfo;
  /** Absent for Goals and Reports, which have no figures of their own. */
  d?: HubSectionData;
  compare?: boolean;
  live?: LiveNews | null;
  online: boolean;
  onOpen?: (id: HubMetricId) => void;
}) {
  const id = info.id as HubSectionId;
  const [ref, off] = useOffScreen<HTMLElement>();
  const updates = React.useMemo(() => (d && compare ? hubUpdates(d.metrics) : []), [d, compare]);
  const judged = updates.filter((u) => u.good !== null);
  const better = judged.filter((u) => u.good).length;
  const head = d && (compare || d.section === 'insights') ? hubHeadline(updates, d.findings) : null;
  const wave = d
    ? sideTrends(d.section, 'social')
        .map((m) => d.metrics[m]?.series)
        .find((s) => s && s.filter((x) => x).length > 2)
    : undefined;
  return (
    <section
      ref={ref}
      data-off-screen={off}
      data-testid="insights-hero"
      aria-label={info.label}
      className="sc-ins-vivid relative isolate overflow-hidden rounded-3xl p-5 shadow-lg sm:p-7"
    >
      <span className="sc-ins-orb -right-16 -top-28 size-80" aria-hidden />
      <span className="sc-ins-orb -bottom-40 left-1/3 size-96" aria-hidden />
      {/* The section's own curve, or its motif. Never a made-up chart (the overview's motif). */}
      {wave ? (
        <Wave key={id} values={wave} />
      ) : id === 'overview' ? null : (
        <SectionAmbientArt section={INSIGHT_LOOKS[id]} onHero />
      )}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="min-w-0 flex-1 basis-80">
          <div className="flex items-center gap-3">
            {id === 'overview' && !isConnect() ? (
              <AnimatedLogo mode="intro" className="size-14 shrink-0" />
            ) : (
              <HubIcon section={id} size={48} />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-h2">{info.label}</h2>
              <p className="text-meta">
                {d
                  ? `${INSIGHT_PERIOD_LABEL[d.range.period]}: ${
                      d.range.from === d.range.to
                        ? longDate(d.range.from)
                        : `${longDate(d.range.from)} to ${longDate(d.range.to)}`
                    }`
                  : info.blurb}
              </p>
            </div>
          </div>
          {d ? (
            <div className="mt-4" data-testid="insights-headline">
              <p className="font-display text-h1">{head?.title ?? info.blurb}</p>
              {head ? <p className="mt-1 text-label">{head.detail}</p> : null}
            </div>
          ) : null}
          {d ? (
            <div
              className="mt-4 flex flex-wrap items-center gap-2 text-meta"
              role="status"
              data-testid="insights-live"
            >
              <span className="flex items-center gap-2 rounded-full bg-black/30 px-3 py-1">
                {online ? <span className="sc-ins-live-dot" aria-hidden /> : null}
                {online ? 'Live' : 'Offline'}, counted at {clock(d.generatedAt)}
              </span>
              {live?.changes.slice(0, 4).map((c) => (
                <button
                  type="button"
                  key={`${c.id}${c.delta}`}
                  onClick={() => onOpen?.(c.id)}
                  className="sc-ins-rise flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-medium text-[#111827]"
                >
                  <Sparkles className="size-3.5" aria-hidden /> {c.text}
                  <span className="sr-only"> since {clock(live.since)}</span>
                </button>
              ))}
              {live?.changes.length ? (
                <span>
                  since {clock(live.since)}
                  {live.changes.length > 4 ? `, and ${live.changes.length - 4} more` : ''}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {judged.length ? (
          <div
            className="flex w-full items-center gap-4 rounded-2xl bg-black/25 p-4 sm:w-auto"
            data-testid="insights-better"
          >
            <Ring
              percent={(better / judged.length) * 100}
              size={104}
              stroke={11}
              color="#fff"
              track="rgb(255 255 255 / 0.24)"
              label={`${better} of ${judged.length} figures improved`}
            >
              <span className="font-display text-h3 tabular-nums">
                {better}/{judged.length}
              </span>
            </Ring>
            <div className="sm:max-w-36">
              <p className="font-display text-h4">Improved</p>
              <p className="text-meta">
                {better} of {judged.length} figures beat {longDate(d!.range.compareFrom)} to{' '}
                {longDate(d!.range.compareTo)}
              </p>
            </div>
          </div>
        ) : null}
      </div>
      {updates.length > 3 && onOpen ? <Ticker updates={updates} onOpen={onOpen} /> : null}
    </section>
  );
}

/** The section's first figure as a curve along the bottom. Decoration: the chart below reads it. */
function Wave({ values }: { values: number[] }) {
  const top = Math.max(...values);
  const pts = values.map(
    (v, i) => [(i / (values.length - 1)) * 1000, 100 - (v / top) * 88] as [number, number],
  );
  const line = smoothPath(pts);
  return (
    <svg
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-1/2 w-full"
    >
      <path d={`${line} L1000,100 L0,100 Z`} fill="rgb(255 255 255 / 0.1)" />
      <path
        d={line}
        fill="none"
        stroke="rgb(255 255 255 / 0.4)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Every change on one moving line. It stops while pointed at, focused or paused. */
function Ticker({ updates, onOpen }: { updates: HubUpdate[]; onOpen: (id: HubMetricId) => void }) {
  const [paused, setPaused] = React.useState(false);
  const row = (copy: boolean) => (
    <ul
      className={cn('flex shrink-0 gap-2 pr-2', copy && 'sc-ins-ticker-copy')}
      aria-hidden={copy || undefined}
    >
      {updates.map((u) => (
        <li key={u.id}>
          <button
            type="button"
            tabIndex={copy ? -1 : undefined}
            onClick={() => onOpen(u.id)}
            className="flex items-center gap-2 whitespace-nowrap rounded-full bg-black/30 py-1 pl-3 pr-1 text-meta outline-none transition hover:bg-black/45 focus-visible:ring-2 focus-visible:ring-white"
          >
            {hubMetric(u.id).label}
            <span className="font-semibold tabular-nums">
              {hubValueText(u.value, hubMetric(u.id).unit)}
            </span>
            <ChangePill u={u} />
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mt-5 flex items-center gap-2" data-testid="insights-ticker">
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Play the moving line of changes' : 'Pause the moving line of changes'}
        className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-black/30 transition hover:bg-black/45"
      >
        {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
      </button>
      <div
        className="sc-ins-ticker min-w-0 flex-1"
        data-paused={paused ? '' : undefined}
        style={{ ['--ticker-time' as string]: `${updates.length * 4.5}s` }}
      >
        <div className="sc-ins-ticker-track">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </div>
  );
}
