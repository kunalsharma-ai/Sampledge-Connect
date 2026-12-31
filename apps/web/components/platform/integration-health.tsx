'use client';
import * as React from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { PlatformIntegrationHealth } from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useEntitlementsApi } from '../plans/api';
import { StatusPill } from '../workspace/integration-hub';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * Console → Platform configuration → Workspace integrations (docs/integration-hub.md →
 * Console health): every client workspace's connections, who may use them, last sync and
 * errors. Which workspaces may use an integration is set in each workspace's limits and its
 * plan; who inside the workspace gets it is the workspace's own choice.
 */
export function IntegrationHealthTab() {
  const api = useEntitlementsApi();
  const [d, setD] = React.useState<PlatformIntegrationHealth | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [onlyProblems, setOnlyProblems] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    setBusy(true);
    api
      .integrationHealth()
      .then((x) => (setD(x), setError(null)))
      .catch((e) => setError(errorText(e)))
      .finally(() => setBusy(false));
  }, [api]);
  React.useEffect(load, [load]);

  if (!d)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Checking every workspace" />
    );

  const needle = q.trim().toLowerCase();
  const rows = d.workspaces
    .map((w) => ({
      ...w,
      integrations: onlyProblems
        ? w.integrations.filter((i) => i.status === 'failed' || i.status === 'pending')
        : w.integrations,
    }))
    .filter(
      (w) =>
        (!needle ||
          w.name.toLowerCase().includes(needle) ||
          w.integrations.some((i) => i.name.toLowerCase().includes(needle))) &&
        (!onlyProblems || w.integrations.length > 0),
    );
  const stats = [
    { label: 'Connected', value: d.totals.connected, tone: 'text-success' },
    { label: 'Need attention', value: d.totals.failed, tone: 'text-danger' },
    { label: 'Pending', value: d.totals.pending, tone: 'text-warning' },
    { label: 'Not allowed', value: d.totals.locked, tone: 'text-text-muted' },
  ];

  return (
    <div className="flex flex-col gap-5" data-testid="integration-health">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 basis-72">
            <h2 className="font-display text-h3 text-text">Workspace integrations</h2>
            <p className="mt-1 text-label font-normal text-text-muted">
              Every client workspace’s connections, who may use them, the last sync and any error.
              Allow or take away an integration in a workspace’s limits or its plan.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={load} loading={busy}>
            <RefreshCw /> Check again
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-border bg-bg/40 p-3">
              <div className={cn('font-display text-h2 tabular-nums', s.tone)}>{s.value}</div>
              <div className="text-meta text-text-subtle">{s.label}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-meta text-text-subtle">Checked {when(d.checkedAt)}.</p>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-64">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a workspace or integration"
            aria-label="Find a workspace or integration"
            className="ps-9"
          />
        </div>
        <label className="flex items-center gap-2 text-label text-text-muted">
          <input
            type="checkbox"
            checked={onlyProblems}
            onChange={(e) => setOnlyProblems(e.target.checked)}
          />
          Only problems
        </label>
      </div>

      {!rows.length ? (
        <StateView
          state="empty"
          title={onlyProblems ? 'Nothing needs attention' : 'No integrations in use yet'}
          description="Workspaces appear here once they set up or give out an integration."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((w) => (
            <li
              key={w.tenantId}
              className="rounded-2xl border border-border bg-surface p-4"
              data-workspace={w.tenantId}
            >
              <h3 className="text-label text-text">{w.name}</h3>
              {!w.integrations.length ? (
                <p className="mt-1 text-meta text-text-subtle">No integrations set up yet.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-meta">
                    <thead className="text-text-subtle">
                      <tr>
                        <th className="py-1.5 pe-3 font-medium">Integration</th>
                        <th className="py-1.5 pe-3 font-medium">Status</th>
                        <th className="py-1.5 pe-3 font-medium">Who can use it</th>
                        <th className="py-1.5 pe-3 font-medium">Last sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      {w.integrations.map((i) => (
                        <tr key={i.id} className="border-t border-border align-top">
                          <td className="py-2 pe-3 text-text">{i.name}</td>
                          <td className="py-2 pe-3">
                            <StatusPill status={i.status} />
                            {i.statusText ? (
                              <p className="mt-1 max-w-xs text-text-subtle">{i.statusText}</p>
                            ) : null}
                          </td>
                          <td className="py-2 pe-3 text-text-muted">
                            {i.assignedCount === null
                              ? 'Everyone'
                              : `${i.assignedCount} ${i.assignedCount === 1 ? 'person' : 'people'}`}
                            {i.personalConnections
                              ? ` · ${i.personalConnections} connected their own`
                              : ''}
                          </td>
                          <td className="py-2 pe-3">
                            {i.lastSync ? (
                              <span className={i.lastSync.ok ? 'text-text-muted' : 'text-danger'}>
                                {when(i.lastSync.at)}
                                {i.lastSync.message ? ` · ${i.lastSync.message}` : ''}
                              </span>
                            ) : (
                              <span className="text-text-subtle">Never</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
