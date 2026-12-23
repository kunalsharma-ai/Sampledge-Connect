'use client';
import * as React from 'react';
import { Copy, KeyRound, Link2 } from 'lucide-react';
import type { PartnerCredentials, PartnerView } from '@sampledge/contracts';
import { Button, Card, Field, Input, StateView, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText } from './api';

const when = (d: string | null) => (d ? new Date(d).toLocaleString() : 'Never');
const parseOrigins = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * SampForce link (docs/sampforce-partner.md): the partner key SampForce uses to create its
 * customers' organizations and people, and the SampForce addresses allowed to show SampConnect
 * inside their pages. The key is shown once. This page never shows anyone's messages.
 */
export function PartnersTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [rows, setRows] = React.useState<PartnerView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<string | null>(null);
  const [origins, setOrigins] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const req = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const load = React.useCallback(() => {
    req<PartnerView[]>('GET', '/v1/platform/partners').then(
      (r) => {
        setRows(r);
        setError(null);
        const live = r.find((p) => !p.revokedAt);
        if (live) setOrigins(live.origins.join('\n'));
      },
      (e) => setError(errorText(e)),
    );
  }, [req]);
  React.useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: done });
      load();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <StateView state="error" title="Could not load the SampForce link" description={error} />
    );
  if (!rows) return <p className="text-meta text-text-muted">Loading…</p>;
  const live = rows.find((p) => !p.revokedAt) ?? null;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-meta text-text-muted">
        SampForce creates a SampConnect organization for each of its clients and an account for each
        of their people, so nobody registers twice. People open SampConnect from SampForce already
        signed in. The key below can only manage organizations SampForce created; it never reads
        messages, files or calls.
      </p>
      {shown && (
        <Card className="flex flex-col gap-2 p-4" role="status">
          <p className="font-medium">Copy the key now: it is not shown again.</p>
          <code className="break-all rounded bg-surface-2 p-2 text-sm">{shown}</code>
          <p className="text-meta text-text-muted">
            Paste it in SampForce: Console → Providers → SampConnect, with this SampConnect address.
          </p>
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.clipboard.writeText(shown).then(() => toast({ title: 'Copied' }))
              }
            >
              <Copy /> Copy key
            </Button>
          </div>
        </Card>
      )}
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-4" aria-hidden /> Partner key
        </h2>
        {live ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-text-muted">Key</dt>
            <dd>{live.keyPrefix}…</dd>
            <dt className="text-text-muted">Last used</dt>
            <dd>{when(live.lastUsedAt)}</dd>
            <dt className="text-text-muted">Organizations made</dt>
            <dd>{live.orgCount}</dd>
            <dt className="text-text-muted">People linked</dt>
            <dd>{live.peopleCount}</dd>
          </dl>
        ) : (
          <p className="text-sm">No key yet. Make one, then paste it in SampForce.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {live ? (
            <>
              <Button
                variant="secondary"
                disabled={!online || busy}
                onClick={() =>
                  void act(async () => {
                    const r = await req<PartnerCredentials>(
                      'POST',
                      `/v1/platform/partners/${live.partnerId}/key`,
                    );
                    setShown(r.partnerKey);
                  }, 'New key made. The old one stopped working.')
                }
              >
                Make a new key
              </Button>
              <Button
                variant="secondary"
                disabled={!online || busy}
                onClick={() =>
                  void act(
                    () => req('DELETE', `/v1/platform/partners/${live.partnerId}/key`),
                    'Key turned off. SampForce can no longer create accounts.',
                  )
                }
              >
                Turn the key off
              </Button>
            </>
          ) : (
            <Button
              disabled={!online || busy}
              onClick={() =>
                void act(async () => {
                  const r = await req<PartnerCredentials>('POST', '/v1/platform/partners', {
                    name: 'SampForce',
                    origins: parseOrigins(origins),
                  });
                  setShown(r.partnerKey);
                }, 'Key made.')
              }
            >
              Make the SampForce key
            </Button>
          )}
        </div>
      </Card>
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Link2 className="size-4" aria-hidden /> SampForce addresses
        </h2>
        <Field
          label="Addresses allowed to show SampConnect inside their pages"
          htmlFor="partner-origins"
          hint="One per line, like https://sampforce.yourcompany.com. Every other site is refused."
        >
          <textarea
            id="partner-origins"
            className="min-h-20 rounded border border-border bg-surface p-2 text-sm"
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
            disabled={!online || busy}
          />
        </Field>
        {live && (
          <div>
            <Button
              disabled={!online || busy}
              onClick={() =>
                void act(
                  () =>
                    req('PATCH', `/v1/platform/partners/${live.partnerId}`, {
                      origins: parseOrigins(origins),
                    }),
                  'Saved. Takes effect within a minute.',
                )
              }
            >
              Save addresses
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
