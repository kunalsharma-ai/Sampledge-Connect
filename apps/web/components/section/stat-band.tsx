import * as React from 'react';
import { HeroLife } from './hero-life';

export interface BandStat {
  label: string;
  value: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  /** Needs somebody: the number gets a warm tile so it is seen first. */
  alert?: boolean;
}

/**
 * The numbers at the top of a page, in one card in the section's own colours with its waves and rays
 * (docs/section-looks.md → Large cards). Numbers come from the page; nothing is worked out here.
 */
export function StatBand({ stats, className = '' }: { stats: BandStat[]; className?: string }) {
  return (
    <div className={`sc-band ${className}`}>
      <HeroLife />
      <dl className="relative flex flex-wrap gap-2.5">
        {stats.map((s) => (
          <div
            key={s.label}
            className="sc-band-stat flex min-w-32 max-w-full flex-auto items-center gap-3"
            data-alert={s.alert || undefined}
          >
            {s.icon ? (
              <span className="sc-band-icon" aria-hidden>
                <s.icon className="size-5" />
              </span>
            ) : null}
            <div className="flex min-w-0 flex-col-reverse">
              <dt className="text-meta leading-tight">{s.label}</dt>
              <dd className="font-display text-h2 leading-tight tabular-nums">{s.value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}
