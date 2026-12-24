'use client';
import * as React from 'react';
import { INSIGHT_PERIODS, INSIGHT_PERIOD_LABEL, type InsightPeriod } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import type { InsightsSelection } from '@/lib/insights';

const PILLS: [InsightPeriod, string][] = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['last_7_days', '7 days'],
  ['last_30_days', '30 days'],
  ['last_90_days', '90 days'],
  ['last_6_months', '6 months'],
  ['last_12_months', '12 months'],
];
const field =
  'h-8 rounded-md border border-border bg-surface-raised px-2 text-meta text-text outline-none focus-visible:ring-2 focus-visible:ring-accent';

/** Laid out by its parent's row. The common periods as one tap, the calendar ones in a list, and any range of days. */
export function PeriodPicker({
  sel,
  onChange,
  id,
}: {
  sel: InsightsSelection;
  onChange: (s: InsightsSelection) => void;
  id: string;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  const pick = (period: InsightPeriod) =>
    onChange(
      period === 'custom'
        ? {
            period,
            from: sel.from ?? new Date(Date.now() - 13 * 86_400_000).toLocaleDateString('en-CA'),
            to: sel.to ?? today,
          }
        : { period },
    );
  const other = PILLS.some(([p]) => p === sel.period) ? '' : sel.period;
  return (
    <div className="contents">
      <div
        role="radiogroup"
        aria-label="Period"
        className="flex max-w-full overflow-x-auto rounded-lg bg-surface-sunken p-0.5 scroll-fade-x"
      >
        {PILLS.map(([p, label]) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={sel.period === p}
            onClick={() => pick(p)}
            className={cn(
              'shrink-0 rounded-md px-2.5 py-1.5 text-meta transition',
              sel.period === p
                ? 'bg-surface text-text shadow-sm'
                : 'text-text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <select
        id={id}
        aria-label="Another period"
        value={other}
        onChange={(e) => e.target.value && pick(e.target.value as InsightPeriod)}
        className={cn(field, other && 'border-accent')}
      >
        <option value="">Other…</option>
        {INSIGHT_PERIODS.filter((p) => !PILLS.some(([x]) => x === p)).map((p) => (
          <option key={p} value={p}>
            {INSIGHT_PERIOD_LABEL[p]}
          </option>
        ))}
      </select>
      {sel.period === 'custom' ? (
        <span className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="From"
            max={sel.to ?? today}
            value={sel.from ?? ''}
            onChange={(e) => onChange({ ...sel, from: e.target.value })}
            className={field}
          />
          <span className="text-meta text-text-subtle">to</span>
          <input
            type="date"
            aria-label="To"
            min={sel.from}
            max={today}
            value={sel.to ?? ''}
            onChange={(e) => onChange({ ...sel, to: e.target.value })}
            className={field}
          />
        </span>
      ) : null}
    </div>
  );
}
