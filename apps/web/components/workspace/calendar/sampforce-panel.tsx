'use client';
import { SampAppLogo } from '@/components/samp-app-logo';
import * as React from 'react';
import { Check, Copy, KeyRound, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import type { CalendarAdminOverview, CalendarApiKeyIssued } from '@sampledge/contracts';
import { Badge, Button, Input, cn, useToast } from '@sampledge/ui';
import { useCalendarApi } from '@/lib/calendar';
import { useEngineChange } from '@/lib/engine';

const when = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const fmt = (iso: string | null) => (iso ? when.format(new Date(iso)) : 'Never');

function CopyBox({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="flex items-center gap-2">
      <code
        aria-label={label}
        className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface-sunken px-3 py-2 font-mono text-meta text-text"
      >
        {value}
      </code>
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard?.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

/**
 * Admin → Integrations → SampForce calendar, under the settings form: the address SampForce
 * calls, API keys (shown once, stored hashed), webhook deliveries and the sync log.
 */
export function SampforcePanel({ online }: { online: boolean }) {
  const api = useCalendarApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<CalendarAdminOverview | null>(null);
  const [issued, setIssued] = React.useState<CalendarApiKeyIssued | null>(null);
  const [name, setName] = React.useState('SampForce');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(
    () =>
      api.admin
        .overview()
        .then(setData)
        .catch((e) => setError((e as Error).message)),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useEngineChange(['calendar', 'meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'calendar' && e.area === 'sync')) void load();
  });

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!data)
    return (
      <p className="mt-6 text-meta text-text-subtle">{error ?? 'Loading the SampForce panel…'}</p>
    );

  const active = data.keys.filter((k) => !k.revokedAt);
  return (
    <div className="mt-6 space-y-6" data-testid="sampforce-panel">
      <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-label text-text">
          <SampAppLogo app="sampforce" size={22} decorative /> Give SampForce these details
        </h3>
        <p className="text-meta text-text-subtle">
          In SampForce, open Integrations → SampConnect calendar and paste the address and an API
          key. Then copy SampForce’s webhook address and signing secret into the form above.
        </p>
        <CopyBox value={data.apiBaseUrl} label="API base URL" />
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Badge tone={data.sync.connected ? 'success' : 'warning'}>
            {data.sync.connected ? 'Sync on' : 'Sync off'}
          </Badge>
          <span className="text-meta text-text-muted">
            Last good sync {fmt(data.sync.lastSuccessAt)} · {data.sync.pending} waiting ·{' '}
            {data.sync.failed} failed
          </span>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="secondary"
            disabled={!online || !!busy}
            loading={busy === 'ping'}
            onClick={() =>
              void run('ping', async () => {
                const r = await api.admin.ping();
                toast({
                  title: r.ok ? 'SampForce answered' : 'Ping failed',
                  description: r.message,
                });
              })
            }
          >
            <Send /> Send test webhook
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!online || !!busy || data.sync.failed === 0}
            loading={busy === 'retry'}
            onClick={() =>
              void run('retry', async () => {
                const r = await api.admin.retry();
                toast({ title: `Retrying ${r.queued} update${r.queued === 1 ? '' : 's'}` });
              })
            }
          >
            <RefreshCw /> Retry failed
          </Button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-label text-text">
          <KeyRound className="size-4" /> API keys
        </h3>
        {issued ? (
          <div className="space-y-2 rounded-lg border border-success/40 bg-success/10 p-3">
            <p className="text-label text-text">Copy this key now. It won’t be shown again.</p>
            <CopyBox value={issued.key} label="New API key" />
            <Button size="sm" variant="ghost" onClick={() => setIssued(null)}>
              Done
            </Button>
          </div>
        ) : null}
        {active.length === 0 ? (
          <p className="text-meta text-text-subtle">No keys yet. SampForce needs one to connect.</p>
        ) : (
          <ul className="divide-y divide-border">
            {active.map((k) => (
              <li key={k.keyId} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">{k.name}</p>
                  <p className="text-meta text-text-subtle">
                    <span className="font-mono">{k.prefix}…</span> · made {fmt(k.createdAt)} · last
                    used {fmt(k.lastUsedAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger hover:bg-danger/10 hover:text-danger"
                  disabled={!online || !!busy}
                  aria-label={`Revoke ${k.name}`}
                  onClick={() => void run(`revoke:${k.keyId}`, () => api.admin.revokeKey(k.keyId))}
                >
                  <Trash2 /> Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Input
            aria-label="Key name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            disabled={!online || !!busy || !name.trim()}
            loading={busy === 'issue'}
            onClick={() =>
              void run('issue', async () => setIssued(await api.admin.issueKey(name.trim())))
            }
          >
            <Plus /> New key
          </Button>
        </div>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-label text-text">
          <SampAppLogo app="sampforce" size={22} decorative /> Updates sent to SampForce
        </h3>
        {data.deliveries.length === 0 ? (
          <p className="text-meta text-text-subtle">Nothing sent yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.deliveries.slice(0, 20).map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2 text-meta">
                <Badge
                  tone={
                    d.status === 'delivered'
                      ? 'success'
                      : d.status === 'failed'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {d.status === 'delivered' ? 'Sent' : d.status === 'failed' ? 'Failed' : 'Waiting'}
                </Badge>
                <span className="min-w-0 flex-1 truncate font-mono text-text">{d.event}</span>
                <span className="shrink-0 text-text-subtle">
                  {d.attempts} tr{d.attempts === 1 ? 'y' : 'ies'} ·{' '}
                  {fmt(d.deliveredAt ?? d.createdAt)}
                </span>
                {d.lastError && d.status !== 'delivered' ? (
                  <span
                    className="hidden max-w-48 truncate text-danger sm:inline"
                    title={d.lastError}
                  >
                    {d.lastError}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <h3 className="text-label text-text">Sync log (last 90 days)</h3>
        {data.log.length === 0 ? (
          <p className="text-meta text-text-subtle">No activity yet.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {data.log.slice(0, 50).map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-1.5 text-meta">
                <span
                  className={cn('size-2 shrink-0 rounded-full', l.ok ? 'bg-success' : 'bg-danger')}
                />
                <span className="w-10 shrink-0 text-text-subtle">
                  {l.direction === 'in' ? 'In' : 'Out'}
                </span>
                <span className="min-w-0 flex-1 truncate text-text">
                  {l.action}
                  {l.message ? <span className="text-text-subtle"> · {l.message}</span> : null}
                </span>
                <span className="shrink-0 text-text-subtle">{fmt(l.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
    </div>
  );
}
