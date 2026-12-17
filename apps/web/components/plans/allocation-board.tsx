'use client';
import * as React from 'react';
import { Check, EyeOff, Lock, Search } from 'lucide-react';
import {
  ALLOCATION_STATUS_INFO,
  FEATURE_CATEGORY_INFO,
  allocationStatus,
  describeLimit,
  type AllocationHistoryEntry,
  type AllocationStatus,
  type CatalogueFeature,
  type EffectiveFeature,
  type EntitlementOverride,
  type FeatureAccess,
} from '@sampledge/contracts';
import { Badge, cn } from '@sampledge/ui';
import type { RulesDraft } from './rule-editor';

const STATUS_TONE: Record<AllocationStatus, 'success' | 'accent' | 'warning' | 'danger'> = {
  enabled: 'success',
  limited: 'accent',
  locked: 'warning',
  disabled: 'danger',
};
type Filter = 'all' | AllocationStatus | 'custom';

const ROLE_NAMES: Record<string, string> = { admin: 'Admins', member: 'Members', guest: 'Guests' };

/**
 * The console's feature allocation board for one Super Workspace (docs/feature-allocation.md):
 * every feature with its status for the workspace, limits, how the workspace shares it, when it
 * last changed and by whom, and quick Enable / Lock / Disable controls that edit the same
 * draft the full editor below saves.
 */
export function AllocationBoard({
  features,
  effective,
  restrictions,
  draft,
  onDraft,
  history,
  canEdit,
}: {
  features: CatalogueFeature[];
  effective: Record<string, EffectiveFeature>;
  restrictions: EntitlementOverride[];
  draft: RulesDraft;
  onDraft: (d: RulesDraft) => void;
  history: AllocationHistoryEntry[];
  canEdit: boolean;
}) {
  const [filter, setFilter] = React.useState<Filter>('all');
  const [q, setQ] = React.useState('');
  const list = features.filter((f) => f.audiences.includes('workspace'));
  const statusOf = (k: string): AllocationStatus =>
    effective[k] ? allocationStatus(effective[k]!) : 'enabled';
  const counts: Record<Filter, number> = {
    all: list.length,
    enabled: 0,
    limited: 0,
    locked: 0,
    disabled: 0,
    custom: list.filter((f) => draft[f.key]).length,
  };
  for (const f of list) counts[statusOf(f.key)]++;
  const shown = list.filter(
    (f) =>
      (filter === 'all' || (filter === 'custom' ? !!draft[f.key] : statusOf(f.key) === filter)) &&
      (!q || `${f.label} ${f.key}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const lastChange = (k: string) =>
    history.find((e) => e.changes.some((c) => c.feature === k)) ?? null;
  const sharing = (k: string) =>
    restrictions
      .filter((r) => r.rules[k])
      .map(
        (r) =>
          `${r.subject === 'role' ? (ROLE_NAMES[r.subjectId ?? ''] ?? r.subjectId) : (r.subjectName ?? 'Someone')}: ${
            r.rules[k]!.access === 'off' ? 'off' : 'allowed'
          }`,
      );
  const set = (k: string, access: FeatureAccess) => {
    const f = list.find((x) => x.key === k)!;
    const next = { ...draft };
    const base = f.defaultAccess ?? 'on';
    if (access === base && !draft[k]?.limits?.length) delete next[k];
    else next[k] = { access, limits: access === 'on' ? (draft[k]?.limits ?? []) : [], allow: null };
    onDraft(next);
  };

  return (
    <section
      className="rounded-xl border border-border bg-surface p-4"
      data-testid="allocation-board"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-label text-text">Feature allocation</h3>
        <label className="flex h-9 w-full items-center gap-2 rounded-md border border-border bg-surface px-3 sm:w-64">
          <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search features"
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
      </div>
      <p className="mb-3 text-meta text-text-muted">
        What this Super Workspace has. It can share only these with its admins, members and guests;
        a feature you lock or disable disappears for all of them at once.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
        {(['all', 'enabled', 'limited', 'locked', 'disabled', 'custom'] as Filter[]).map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full border px-3 text-meta font-medium',
              filter === id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {id === 'all'
              ? 'Available'
              : id === 'custom'
                ? 'Set for this workspace'
                : ALLOCATION_STATUS_INFO[id].label}
            <span className="tabular-nums text-text-subtle">{counts[id]}</span>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border scroll-fade-x">
        <table className="w-full min-w-[860px] text-left text-meta">
          <thead className="bg-surface-raised text-text-subtle">
            <tr>
              <th className="px-3 py-2 font-medium">Feature</th>
              <th className="px-3 py-2 font-medium">Module</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Limits</th>
              <th className="px-3 py-2 font-medium">Shared in workspace</th>
              <th className="px-3 py-2 font-medium">Last changed</th>
              <th className="px-3 py-2 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((f) => {
              const st = statusOf(f.key);
              const e = effective[f.key];
              const last = lastChange(f.key);
              const sh = sharing(f.key);
              const pending = draft[f.key]?.access ?? f.defaultAccess ?? 'on';
              return (
                <tr key={f.key} className="align-top" data-feature={f.key}>
                  <td className="px-3 py-2">
                    <span className="block text-label text-text">{f.label}</span>
                    {draft[f.key] ? <Badge tone="accent">Set here</Badge> : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1.5 text-text-muted">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: FEATURE_CATEGORY_INFO[f.category].color }}
                        aria-hidden
                      />
                      {FEATURE_CATEGORY_INFO[f.category].label}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={STATUS_TONE[st]} title={ALLOCATION_STATUS_INFO[st].hint}>
                      {ALLOCATION_STATUS_INFO[st].label}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-text-muted">
                    {e?.limits.length
                      ? e.limits.map((l, i) => (
                          <span key={i} className="block">
                            {describeLimit(l)} · {l.used.toLocaleString()} used
                          </span>
                        ))
                      : '—'}
                  </td>
                  <td className="px-3 py-2 text-text-muted">
                    {sh.length
                      ? sh.map((x) => (
                          <span key={x} className="block">
                            {x}
                          </span>
                        ))
                      : 'Everyone'}
                  </td>
                  <td className="px-3 py-2 text-text-muted">
                    {last ? (
                      <>
                        <span className="block">{new Date(last.at).toLocaleDateString()}</span>
                        <span className="block text-text-subtle">{last.actorName}</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div
                      role="radiogroup"
                      aria-label={`${f.label} for this workspace`}
                      className="ml-auto flex w-max rounded-md border border-border bg-bg/40 p-0.5"
                    >
                      {(
                        [
                          ['on', 'Enable', Check, 'bg-success/15 text-success ring-success/30'],
                          ['locked', 'Lock', Lock, 'bg-warning/15 text-warning ring-warning/30'],
                          ['off', 'Disable', EyeOff, 'bg-danger/10 text-danger ring-danger/30'],
                        ] as const
                      ).map(([a, text, Icon, tone]) => (
                        <button
                          key={a}
                          role="radio"
                          aria-checked={pending === a}
                          disabled={!canEdit}
                          onClick={() => set(f.key, a)}
                          className={cn(
                            'flex h-7 items-center gap-1 rounded-sm px-2 font-medium',
                            pending === a ? `${tone} ring-1` : 'text-text-muted hover:text-text',
                          )}
                        >
                          <Icon className="size-3.5" aria-hidden />
                          {text}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!shown.length ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-text-subtle">
                  No features match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
