'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Contact,
  Eye,
  Fingerprint,
  Link2,
  ScanLine,
  Share2,
  Smartphone,
  Monitor,
  Tablet,
} from 'lucide-react';
import {
  INSIGHT_RANGES,
  SHARE_CHANNEL_LABELS,
  type CardInsightTotals,
  type CardInsights,
  type InsightRange,
} from '@sampledge/contracts';
import { Button, Skeleton, cn } from '@sampledge/ui';

const RANGE_LABEL: Record<InsightRange, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
  '12m': '12 months',
};
const TILES: {
  key: keyof CardInsightTotals;
  label: string;
  icon: React.ElementType;
  color: string;
}[] = [
  { key: 'scans', label: 'QR scans', icon: ScanLine, color: '#5B8CFF' },
  { key: 'linkVisits', label: 'Link visits', icon: Link2, color: '#8B5CF6' },
  { key: 'uniqueVisitors', label: 'Unique visitors', icon: Fingerprint, color: '#0D9488' },
  { key: 'visits', label: 'Profile views', icon: Eye, color: '#2563EB' },
  { key: 'shares', label: 'Shares', icon: Share2, color: '#DB2777' },
  { key: 'contactsSaved', label: 'Contacts saved', icon: Contact, color: '#D97706' },
];

const regionName = (code: string) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};
const flag = (code: string) =>
  /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '🌐';

function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="text-meta text-text-subtle">No change</span>;
  if (!before) return <span className="text-meta text-success">New</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-meta',
        up ? 'text-success' : 'text-danger',
      )}
    >
      {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
      {Math.abs(pct)}%
    </span>
  );
}

/** Stacked bars: scans and link visits per day (or month). Keyboard and screen-reader friendly. */
function SeriesChart({ data, monthly }: { data: CardInsights['series']; monthly: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.scans + d.link));
  const [hover, setHover] = React.useState<number | null>(null);
  const label = (d: string) =>
    new Date(monthly ? `${d}-01T00:00:00Z` : `${d}T00:00:00Z`).toLocaleDateString(
      undefined,
      monthly
        ? { month: 'short', year: '2-digit', timeZone: 'UTC' }
        : { day: 'numeric', month: 'short', timeZone: 'UTC' },
    );
  const h = hover !== null ? data[hover] : null;
  return (
    <div>
      <div
        className="mb-2 flex h-5 items-center gap-4 text-meta text-text-muted"
        aria-live="polite"
      >
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-[#5B8CFF]" /> Scans
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-[#8B5CF6]" /> Link visits
        </span>
        {h ? (
          <span className="ml-auto text-text">
            {label(h.date)}: {h.scans} scans, {h.link} link visits
          </span>
        ) : null}
      </div>
      <div className="flex h-44 items-end gap-[3px]" role="list" aria-label="Visits over time">
        {data.map((d, i) => {
          const total = d.scans + d.link;
          return (
            <button
              type="button"
              role="listitem"
              key={d.date}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              aria-label={`${label(d.date)}: ${d.scans} scans, ${d.link} link visits`}
              className="group flex h-full flex-1 flex-col justify-end rounded-t-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <motion.span
                className="flex w-full flex-col justify-end overflow-hidden rounded-t-md"
                initial={{ height: 0 }}
                animate={{ height: `${Math.max(total ? 4 : 1.5, (total / max) * 100)}%` }}
                transition={{ delay: i * 0.008, type: 'spring', stiffness: 140, damping: 22 }}
              >
                <span
                  className="w-full bg-[#8B5CF6] transition group-hover:brightness-110"
                  style={{ height: total ? `${(d.link / total) * 100}%` : 0 }}
                />
                <span
                  className={cn(
                    'w-full transition group-hover:brightness-110',
                    total ? 'bg-[#5B8CFF]' : 'bg-border',
                  )}
                  style={{ height: total ? `${(d.scans / total) * 100}%` : '100%' }}
                />
              </motion.span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-text-subtle">
        <span>{data[0] ? label(data[0].date) : ''}</span>
        <span>{data.at(-1) ? label(data.at(-1)!.date) : ''}</span>
      </div>
    </div>
  );
}

function Bars({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { key: string; label: React.ReactNode; count: number }[];
  empty: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="mb-3 text-label font-semibold text-text">{title}</h3>
      {rows.length ? (
        <ul className="flex flex-col gap-2.5">
          {rows.map((r, i) => (
            <li key={r.key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-meta text-text">
                <span className="flex items-center gap-1.5">{r.label}</span>
                <span className="tabular-nums text-text-muted">{r.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-border/60">
                <motion.div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#5B8CFF,#8B5CF6)]"
                  initial={{ width: 0 }}
                  animate={{ width: `${(r.count / max) * 100}%` }}
                  transition={{ delay: i * 0.05 }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">{empty}</p>
      )}
    </section>
  );
}

const DEVICE_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Monitor } as const;

export function InsightsPanel({
  data,
  range,
  onRange,
  onClear,
}: {
  data: CardInsights | null;
  range: InsightRange;
  onRange: (r: InsightRange) => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Period"
          className="flex rounded-xl border border-border bg-surface p-1"
        >
          {INSIGHT_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={r === range}
              onClick={() => onRange(r)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-meta transition',
                r === range ? 'bg-accent text-accent-fg shadow' : 'text-text-muted hover:text-text',
              )}
            >
              {RANGE_LABEL[r]}
            </button>
          ))}
        </div>
        {data && !data.tracking.insights ? (
          <span className="rounded-full bg-warning/15 px-3 py-1 text-meta text-warning">
            Insights are off: nothing new is counted
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {TILES.map((t, i) => (
          <motion.div
            key={t.key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}
            className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm"
          >
            <span
              className="absolute -right-5 -top-5 size-20 rounded-full opacity-15"
              style={{ background: t.color }}
            />
            <t.icon className="size-5" style={{ color: t.color }} aria-hidden />
            <p className="mt-2 text-meta text-text-muted">{t.label}</p>
            {data ? (
              <>
                <p className="font-display text-h2 tabular-nums text-text">{data.totals[t.key]}</p>
                <Delta now={data.totals[t.key]} before={data.previous[t.key]} />
              </>
            ) : (
              <Skeleton className="mt-1 h-8 w-12" />
            )}
          </motion.div>
        ))}
      </div>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h3 className="mb-2 text-label font-semibold text-text">
          {range === '12m' ? 'Monthly engagement' : 'Daily engagement'}
        </h3>
        {data ? (
          <SeriesChart data={data.series} monthly={range === '12m'} />
        ) : (
          <Skeleton className="h-44 w-full" />
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        <Bars
          title="Shared on"
          rows={(data?.shares ?? []).map((s) => ({
            key: s.channel,
            label: SHARE_CHANNEL_LABELS[s.channel],
            count: s.count,
          }))}
          empty="Share your code to see where it goes."
        />
        <Bars
          title="Devices"
          rows={(data?.devices ?? []).map((d) => {
            const I = DEVICE_ICON[d.device];
            return {
              key: d.device,
              label: (
                <>
                  <I className="size-3.5" aria-hidden />{' '}
                  {d.device[0]!.toUpperCase() + d.device.slice(1)}
                </>
              ),
              count: d.count,
            };
          })}
          empty="No visits with device details yet."
        />
        <Bars
          title="Countries and regions"
          rows={(data?.regions ?? []).map((r) => ({
            key: r.region,
            label: (
              <>
                <span aria-hidden>{flag(r.region)}</span> {regionName(r.region)}
              </>
            ),
            count: r.count,
          }))}
          empty="No regions yet."
        />
      </div>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-label font-semibold text-text">Scan history</h3>
          <Button size="sm" variant="ghost" onClick={onClear}>
            Clear insights
          </Button>
        </div>
        {data?.recent.length ? (
          <ul className="divide-y divide-border">
            {data.recent.slice(0, 20).map((r, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-meta">
                <span
                  className={cn(
                    'grid size-8 place-items-center rounded-full',
                    r.kind === 'visit'
                      ? 'bg-accent/15 text-accent'
                      : r.kind === 'share'
                        ? 'bg-[#DB2777]/15 text-[#DB2777]'
                        : 'bg-warning/15 text-warning',
                  )}
                >
                  {r.kind === 'visit' ? (
                    r.source === 'link' ? (
                      <Link2 className="size-4" />
                    ) : (
                      <ScanLine className="size-4" />
                    )
                  ) : r.kind === 'share' ? (
                    <Share2 className="size-4" />
                  ) : (
                    <Contact className="size-4" />
                  )}
                </span>
                <span className="flex-1 text-text">
                  {r.kind === 'visit'
                    ? r.source === 'qr'
                      ? 'Someone scanned your code'
                      : r.source === 'app'
                        ? 'Someone scanned you in SampConnect'
                        : 'Someone opened your link'
                    : r.kind === 'share'
                      ? `You shared on ${SHARE_CHANNEL_LABELS[r.channel!]}`
                      : 'Someone saved your contact'}
                  <span className="text-text-subtle">
                    {[r.device, r.os, r.region ? regionName(r.region) : null].filter(Boolean).length
                      ? ` · ${[r.device, r.os, r.region ? regionName(r.region) : null].filter(Boolean).join(' · ')}`
                      : ''}
                  </span>
                </span>
                <time className="text-text-subtle" dateTime={r.at}>
                  {new Date(r.at).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-meta text-text-subtle">
            Nothing yet. When someone scans your code it shows here (never who they are).
          </p>
        )}
      </section>
    </div>
  );
}
