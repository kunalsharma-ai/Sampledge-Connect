'use client';
import * as React from 'react';
import type { EngagementConfig } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/** The small parts every pane of Streaks & rewards in the Console is made of. */

export type P = { draft: EngagementConfig; change: (f: (c: EngagementConfig) => void) => void };

export const box = 'rounded-2xl border border-border bg-surface p-4';
export const field =
  'h-9 rounded-md border border-border bg-surface-sunken px-2 text-label text-text';

export function Num({
  value,
  onChange,
  min = 0,
  max = 10_000,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText(String(value)), [value]);
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
      onBlur={() => {
        const n = Math.max(min, Math.min(max, Math.round(Number(text) || 0)));
        setText(String(n));
        if (n !== value) onChange(n);
      }}
      className={cn(field, 'w-20 text-right tabular-nums')}
    />
  );
}

export function Line({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3 first:border-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <p className="text-label font-semibold text-text">{title}</p>
        {body ? <p className="text-meta text-text-muted">{body}</p> : null}
      </div>
      <div className="flex items-center gap-2 text-meta text-text-muted">{children}</div>
    </div>
  );
}

export function Title({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-3">
      <h3 className="text-label font-bold text-text">{children}</h3>
      {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * Console → Features & modules → Streaks & rewards (docs/streaks.md → Console): every rule of
 * the streak engine. Changes are a draft until saved; a save is a new version and applies to
 * everyone within seconds. Points and badges already earned never change.
 */
