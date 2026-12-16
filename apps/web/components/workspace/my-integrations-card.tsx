'use client';
import * as React from 'react';
import { CheckCircle2, KeyRound, Plug, Trash2 } from 'lucide-react';
import { Badge, Button, cn, useToast } from '@sampledge/ui';
import type { MyIntegrationKeyIssued, MyIntegrations } from '@sampledge/contracts';
import { ApiFailure } from '@/lib/api';
import { useTenantChange } from '@/lib/engine';
import { useWorkspaceAdminApi } from '@/lib/workspace-access';
import { BrandTile, CopyRow } from './integration-hub';
import { ConnectedCalendars } from './calendar/dialogs';

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.message : e instanceof Error ? e.message : 'Something went wrong.';

/**
 * Settings → My integrations: the apps your admin gave you, and your own connection to each.
 * A personal SampForce key only reaches your own calendar, never anyone else's.
 */
export function MyIntegrationsCard() {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<MyIntegrations | null>(null);
  const [issued, setIssued] = React.useState<MyIntegrationKeyIssued | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    api.mine().then(setData, () => setData(null));
  }, [api]);
  React.useEffect(load, [load]);
  useTenantChange('access', load);
  useTenantChange('integrations', load);

  if (!data) return null;

  const createKey = async () => {
    setBusy(true);
    try {
      setIssued(await api.issueMyKey());
      load();
    } catch (e) {
      toast({ title: 'Couldn’t create your key', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    try {
      await api.revokeMyKey(id);
      if (issued?.keyInfo.keyId === id) setIssued(null);
      toast({ title: 'Key turned off', tone: 'success' });
      load();
    } catch (e) {
      toast({ title: 'Couldn’t turn the key off', description: errText(e), tone: 'danger' });
    }
  };
  const hasCalendars = data.items.some((i) => i.entry.personal === 'calendar_link');

  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="my-integrations">
      <h3 className="flex items-center gap-2 text-label text-text">
        <Plug className="size-4 text-accent" /> My integrations
      </h3>
      <p className="mt-1 text-meta text-text-subtle">
        Apps your admin has given you. Your connection is yours alone: nobody else uses it.
      </p>
      {data.items.length === 0 ? (
        <p className="mt-3 rounded-lg bg-surface-sunken px-3 py-2.5 text-meta text-text-muted">
          Your admin hasn’t given you any integrations yet.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {data.items.map((it) => (
            <li
              key={it.entry.id}
              className="rounded-lg border border-border bg-surface-raised p-3"
              data-testid={`my-integration-${it.entry.id}`}
            >
              <div className="flex flex-wrap items-center gap-3">
                <BrandTile entry={it.entry} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">{it.entry.name}</p>
                  <p className="text-meta text-text-subtle">{it.connection.detail}</p>
                </div>
                {it.connection.connected ? (
                  <Badge tone="success">
                    <CheckCircle2 className="size-3" /> Connected
                  </Badge>
                ) : it.workspaceReady ? (
                  <Badge tone="warning">Not connected yet</Badge>
                ) : (
                  <Badge>Waiting for your admin</Badge>
                )}
              </div>
              {it.features.length ? (
                <p className="mt-2 text-meta text-text-muted">
                  You can use:{' '}
                  {it.entry.features
                    .filter((f) => it.features.includes(f.key))
                    .map((f) => f.label)
                    .join(', ')}
                </p>
              ) : null}

              {it.entry.personal === 'sampforce_key' ? (
                <div className="mt-3 flex flex-col gap-3">
                  {issued ? (
                    <div className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success/5 p-3">
                      <p className="text-meta text-text">
                        Copy both into <b>your own</b> SampForce account (Settings → Integrations →
                        SampConnect). The key is shown only now.
                      </p>
                      <CopyRow label="SampConnect address" value={issued.apiBaseUrl} />
                      <CopyRow label="Your key" value={issued.key} secret />
                      {issued.check ? (
                        <p
                          className={cn(
                            'text-meta',
                            issued.check.ok ? 'text-success' : 'text-warning',
                          )}
                        >
                          {issued.check.message}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  {it.connection.keys.filter((k) => !k.revokedAt).length ? (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {it.connection.keys
                        .filter((k) => !k.revokedAt)
                        .map((k) => (
                          <li key={k.keyId} className="flex items-center gap-3 px-3 py-2">
                            <KeyRound className="size-4 text-text-muted" />
                            <span className="min-w-0 flex-1 text-meta">
                              <span className="font-mono text-text">{k.prefix}…</span>{' '}
                              <span className="text-text-subtle">
                                {k.lastUsedAt
                                  ? `last used ${new Date(k.lastUsedAt).toLocaleString()}`
                                  : 'not used yet'}
                              </span>
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Turn this key off"
                              onClick={() => void revoke(k.keyId)}
                            >
                              <Trash2 /> Turn off
                            </Button>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                  <div>
                    <Button
                      size="sm"
                      variant={it.connection.connected ? 'secondary' : 'primary'}
                      disabled={busy || !it.workspaceReady}
                      onClick={() => void createKey()}
                    >
                      <KeyRound /> {busy ? 'Creating…' : 'Create my SampForce key'}
                    </Button>
                    {!it.workspaceReady ? (
                      <p className="mt-1 text-meta text-text-subtle">
                        Your admin needs to finish connecting SampForce first.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {hasCalendars ? (
        <div className="mt-4">
          <p className="mb-2 text-label text-text">Your calendars</p>
          <ConnectedCalendars />
        </div>
      ) : null}
    </section>
  );
}
