'use client';
import * as React from 'react';
import {
  PERF_CATEGORY_INFO,
  PERF_MODE_LABELS,
  type CategoryScore,
  type TrendPoint,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';

/** Counts up to `to` over `ms` (once per change). Respects reduced motion. */
export function useCountUp(to: number | null, ms = 1400) {
  const [v, setV] = React.useState(0);
  React.useEffect(() => {
    if (to == null) return setV(0);
    if (prefersReducedMotion()) return setV(to);
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}

/** The animated score ring (the dashboard's centrepiece and the category minis). */
export function ScoreRing({
  value,
  max = 100,
  size = 240,
  stroke = 16,
  colors,
  children,
  id,
  ticks = true,
}: {
  value: number | null;
  max?: number;
  size?: number;
  stroke?: number;
  colors: [string, string];
  children?: React.ReactNode;
  id: string;
  ticks?: boolean;
}) {
  const r = (size - stroke) / 2 - 6;
  const c = 2 * Math.PI * r;
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => {
    const t = setTimeout(() => setShown(Math.max(0, Math.min(1, (value ?? 0) / max))), 60);
    return () => clearTimeout(t);
  }, [value, max]);
  return (
    <div
      className="bp-ring relative grid place-items-center"
      style={{ width: size, height: size, ['--bp-a' as string]: colors[0] }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colors[0]} />
            <stop offset="100%" stopColor={colors[1]} />
          </linearGradient>
        </defs>
        {ticks
          ? Array.from({ length: 60 }, (_, i) => {
              const a = (i / 60) * 2 * Math.PI - Math.PI / 2;
              const r1 = size / 2 - 2;
              const r2 = r1 - (i % 5 === 0 ? 6 : 3);
              return (
                <line
                  key={i}
                  x1={size / 2 + r1 * Math.cos(a)}
                  y1={size / 2 + r1 * Math.sin(a)}
                  x2={size / 2 + r2 * Math.cos(a)}
                  y2={size / 2 + r2 * Math.sin(a)}
                  stroke="currentColor"
                  className={i / 60 <= shown ? 'text-text' : 'text-border'}
                  strokeOpacity={i / 60 <= shown ? 0.55 : 0.6}
                  strokeWidth={1}
                />
              );
            })
          : null}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          className="text-border"
          strokeOpacity={0.5}
          strokeWidth={stroke}
        />
        <circle
          className="bp-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="bp-ring-core absolute inset-[18%] grid place-items-center rounded-full text-center">
        {children}
      </div>
    </div>
  );
}

/** One stat tile in the hero strip. */
export function Stat({
  icon,
  label,
  value,
  hint,
  delay = 0,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: string;
  delay?: number;
}) {
  return (
    <div
      className="bp-card rounded-2xl border border-border bg-surface/80 p-3 backdrop-blur"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-2 text-meta text-text-muted">
        <span aria-hidden>{icon}</span>
        {label}
      </div>
      <div className="mt-1 text-title font-bold tabular-nums">{value}</div>
      {hint ? <div className="text-meta text-text-subtle">{hint}</div> : null}
    </div>
  );
}

const fmtMs = (ms: number | null) =>
  ms == null ? '–' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);

/** What each category card shows, in that category's own words. */
function metricRows(c: CategoryScore): [string, string][] {
  const m = (label: string, v: string): [string, string] => [label, v];
  const common = {
    accuracy: m('Accuracy', pct(c.accuracy)),
    avgSolveMs: m(
      c.category === 'memory' ? 'Avg recall time' : 'Avg solving time',
      fmtMs(c.avgSolveMs),
    ),
    correct: m(
      c.category === 'geography'
        ? 'Identified'
        : c.category === 'attention'
          ? 'Objects found'
          : 'Correct answers',
      String(c.correct),
    ),
    consistency: m('Consistency', c.consistency == null ? '–' : `${c.consistency}/100`),
    hardestMode: m(
      c.category === 'memory' ? 'Highest level done' : 'Hardest cleared',
      c.hardestMode ? PERF_MODE_LABELS[c.hardestMode] : '–',
    ),
    completionPct: m('Completion', c.completionPct == null ? '–' : `${c.completionPct}%`),
    wpm: m('Words per minute', c.wpm == null ? '–' : `${Math.round(c.wpm)} (best ${c.bestWpm})`),
    errorPct: m('Errors', c.errorPct == null ? '–' : `${c.errorPct}%`),
    improvement: m(
      'Improvement',
      c.improvement == null ? '–' : `${c.improvement > 0 ? '+' : ''}${c.improvement} pts`,
    ),
  } as Record<string, [string, string]>;
  return PERF_CATEGORY_INFO[c.category].metrics.map((k) => common[k]!).filter(Boolean);
}

export function CategoryCard({
  c,
  delay,
  onPractise,
}: {
  c: CategoryScore;
  delay: number;
  onPractise?: () => void;
}) {
  const info = PERF_CATEGORY_INFO[c.category];
  const score = useCountUp(c.score);
  return (
    <div
      className="bp-card flex flex-col gap-3 rounded-3xl border border-border p-4"
      data-testid={`bp-cat-${c.category}`}
      style={{
        animationDelay: `${delay}ms`,
        ['--bp-a' as string]: info.colors[0],
        background: `linear-gradient(160deg, color-mix(in srgb, ${info.colors[0]} 16%, transparent), color-mix(in srgb, ${info.colors[1]} 6%, transparent) 60%), var(--sc-color-surface)`,
      }}
    >
      <div className="flex items-center gap-3">
        <ScoreRing
          id={`cat-${c.category}`}
          value={c.score}
          size={84}
          stroke={8}
          colors={info.colors}
          ticks={false}
        >
          <span className="text-title font-extrabold tabular-nums">
            {c.score == null ? '–' : Math.round(score)}
          </span>
        </ScoreRing>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-2xl" aria-hidden>
              {info.emoji}
            </span>
            <span className="text-body font-bold">{info.label}</span>
          </div>
          <div className="text-meta text-text-muted">
            {c.score == null
              ? 'Not played yet'
              : `${c.runs} game${c.runs === 1 ? '' : 's'}${c.provisional ? ' · early estimate' : ''}`}
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
        {metricRows(c).map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="truncate text-meta text-text-muted">{k}</dt>
            <dd className="text-label font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {onPractise ? (
        <button
          type="button"
          onClick={onPractise}
          className="mt-auto self-start rounded-full px-3 py-1 text-meta font-semibold text-white"
          style={{ background: `linear-gradient(90deg, ${info.colors[0]}, ${info.colors[1]})` }}
        >
          Practise {info.label}
        </button>
      ) : null}
    </div>
  );
}

/** Line chart of score per week/month with accuracy as soft bars behind it. */
export function TrendChart({ points, label }: { points: TrendPoint[]; label: string }) {
  const w = 560;
  const h = 200;
  const pad = { l: 34, r: 12, t: 12, b: 28 };
  const x = (i: number) =>
    pad.l + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (w - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / 100) * (h - pad.t - pad.b);
  const have = points.map((p, i) => ({ p, i })).filter(({ p }) => p.score != null);
  const path = have.map(({ p, i }, k) => `${k ? 'L' : 'M'}${x(i)},${y(p.score!)}`).join(' ');
  const bw = (w - pad.l - pad.r) / Math.max(points.length, 1) / 2;
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={label}>
        <defs>
          <linearGradient id="bp-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--sc-color-accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--sc-color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={w - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="currentColor"
              className="text-border"
              strokeOpacity={0.6}
            />
            <text
              x={pad.l - 6}
              y={y(v) + 4}
              textAnchor="end"
              className="fill-current text-text-muted"
              fontSize={10}
            >
              {v}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          p.accuracy != null ? (
            <rect
              key={`a${i}`}
              x={x(i) - bw / 2}
              width={bw}
              y={y(p.accuracy * 100)}
              height={h - pad.b - y(p.accuracy * 100)}
              rx={4}
              fill="var(--sc-color-accent)"
              opacity={0.14}
            >
              <title>{`Accuracy ${Math.round(p.accuracy * 100)}%`}</title>
            </rect>
          ) : null,
        )}
        {have.length > 1 ? (
          <path
            d={`${path} L${x(have[have.length - 1]!.i)},${h - pad.b} L${x(have[0]!.i)},${h - pad.b} Z`}
            fill="url(#bp-area)"
          />
        ) : null}
        {have.length ? (
          <path
            className="bp-line"
            d={path}
            fill="none"
            stroke="var(--sc-color-accent)"
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {have.map(({ p, i }) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(p.score!)}
            r={4.5}
            fill="var(--sc-color-surface)"
            stroke="var(--sc-color-accent)"
            strokeWidth={2.5}
          >
            <title>{`${p.from}: score ${p.score}, ${p.runs} games`}</title>
          </circle>
        ))}
        {points.map((p, i) => (
          <text
            key={`l${i}`}
            x={x(i)}
            y={h - 8}
            textAnchor="middle"
            className="fill-current text-text-muted"
            fontSize={10}
          >
            {p.from.slice(5)}
          </text>
        ))}
      </svg>
      <figcaption className="flex gap-4 text-meta text-text-muted">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-0.5 w-4 rounded bg-accent" /> Average game score
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block size-3 rounded-sm bg-accent/20" /> Accuracy
        </span>
      </figcaption>
    </figure>
  );
}

export function Section({
  title,
  subtitle,
  children,
  right,
  className,
  testId,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-3', className)} data-testid={testId}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-heading font-bold">{title}</h2>
          {subtitle ? <p className="text-meta text-text-muted">{subtitle}</p> : null}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export { fmtMs, pct };
