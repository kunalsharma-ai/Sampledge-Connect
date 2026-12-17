'use client';
import * as React from 'react';
import { ArrowRight, Building2, History, ShieldCheck } from 'lucide-react';
import {
  describeLimit,
  type AllocationHistoryEntry,
  type AllocationHistoryPage,
  type FeatureRule,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;

/** "Allowed · 40 times a month" / "Off" / "Follows the level above". */
export function ruleText(r: FeatureRule | null, inherit = 'Follows the level above'): string {
  if (!r) return inherit;
  if (r.access === 'off') return 'Off (hidden)';
  if (r.access === 'locked') return 'Locked';
  const parts = ['Allowed'];
  for (const l of r.limits)
    parts.push(`${describeLimit(l)}${l.scope === 'workspace' ? ' (shared)' : ''}`);
  if (r.allow) parts.push(`${r.allow.length} choices`);
  return parts.join(' · ');
}

const valueText = (v: unknown): string =>
  v === null || v === undefined
    ? 'No limit'
    : typeof v === 'boolean'
      ? v
        ? 'On'
        : 'Off'
      : Array.isArray(v)
        ? `${v.length} selected`
        : String(v);

const SUBJECT_KIND: Record<AllocationHistoryEntry['subject']['kind'], string> = {
  workspace: 'Workspace allocation',
  member: 'Person',
  role: 'Role',
  group: 'Group',
  limits: 'Limits',
  admin: 'Admin access',
};

/**
 * Feature allocation history (docs/feature-allocation.md): what SampConnect allocated and how
 * the workspace shared it, newest first, each change with its value before and after.
 */
export function AllocationHistoryList({
  load,
  refreshKey,
  compact,
}: {
  load: (before: string | null) => Promise<AllocationHistoryPage>;
  refreshKey?: unknown;
  compact?: boolean;
}) {
  const [entries, setEntries] = React.useState<AllocationHistoryEntry[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    load(null)
      .then((p) => {
        if (!live) return;
        setEntries(p.entries);
        setNext(p.nextBefore);
        setError(null);
      })
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [load, refreshKey]);

  if (!entries)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading history" />
    );
  if (!entries.length)
    return (
      <p className="rounded-lg border border-dashed border-border p-6 text-center text-meta text-text-subtle">
        No changes yet. Every allocation, sharing rule, limit and admin change will appear here.
      </p>
    );

  const more = async () => {
    setBusy(true);
    try {
      const p = await load(next);
      setEntries((x) => [...(x ?? []), ...p.entries]);
      setNext(p.nextBefore);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="allocation-history">
      <ol className="flex flex-col gap-2">
        {entries.map((e) => (
          <li key={e.id} className="rounded-lg border border-border bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full',
                  e.by === 'sampconnect'
                    ? 'bg-accent-soft text-accent'
                    : 'bg-success/15 text-success',
                )}
                aria-hidden
              >
                {e.by === 'sampconnect' ? (
                  <ShieldCheck className="size-4" />
                ) : (
                  <Building2 className="size-4" />
                )}
              </span>
              <span className="text-label text-text">{e.actorName}</span>
              <Badge tone={e.by === 'sampconnect' ? 'accent' : 'neutral'}>
                {SUBJECT_KIND[e.subject.kind]}
              </Badge>
              <span className="min-w-0 truncate text-label text-text-muted">{e.subject.name}</span>
              <span className="ml-auto shrink-0 text-meta text-text-subtle">
                {new Date(e.at).toLocaleString()}
                {e.ip && !compact ? ` · ${e.ip}` : ''}
              </span>
            </div>
            {e.note ? <p className="mt-1 text-meta text-text-subtle">“{e.note}”</p> : null}
            <ul className="mt-2 flex flex-col gap-1">
              {e.changes.map((c) => (
                <Change
                  key={c.feature}
                  label={c.label}
                  before={ruleText(c.before)}
                  after={ruleText(c.after)}
                />
              ))}
              {e.fields.map((f) => (
                <Change
                  key={f.field}
                  label={f.label}
                  before={valueText(f.before)}
                  after={valueText(f.after)}
                />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {next ? (
        <Button variant="ghost" size="sm" onClick={more} disabled={busy} className="self-center">
          <History /> Older changes
        </Button>
      ) : null}
    </div>
  );
}

function Change({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <li className="grid gap-1 text-meta sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-3">
      <span className="truncate text-text">{label}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="rounded bg-danger/10 px-1.5 py-0.5 text-text-muted line-through decoration-danger/50">
          {before}
        </span>
        <ArrowRight className="size-3 shrink-0 text-text-subtle" aria-hidden />
        <span className="rounded bg-success/10 px-1.5 py-0.5 text-text">{after}</span>
      </span>
    </li>
  );
}
