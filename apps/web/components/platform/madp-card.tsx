'use client';
import * as React from 'react';
import { CheckCircle2, Copy, Plug } from 'lucide-react';
import { makeConnectionCode, type MadpLinkCode, type MadpLinkView } from '@sampledge/contracts';
import { Badge, Button, Card, useToast } from '@sampledge/ui';
import { API_URL } from '@/lib/config';
import { SampAppLogo } from '../samp-app-logo';
import { errorText } from './api';

type Req = <T>(method: string, path: string, body?: unknown) => Promise<T>;
const PATH = '/v1/platform/madp';
const when = (d: string) => new Date(d).toLocaleString();

const STATUS = {
  none: { tone: 'neutral', label: 'Not connected' },
  waiting: { tone: 'warning', label: 'Waiting for MADP' },
  connected: { tone: 'success', label: 'Connected' },
} as const;

/**
 * MADP, which runs SampConnect for the members of its panels (docs/panel-network.md → Setting it up): the same card and
 * the same kind of code as the Samp apps. What members may do is set in MADP, never here.
 */
export function MadpCard({ online, req }: { online: boolean; req: Req }) {
  const { toast } = useToast();
  const [link, setLink] = React.useState<MadpLinkView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [code, setCode] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let gone = false;
    req<MadpLinkView>('GET', PATH).then(
      (v) => !gone && setLink(v),
      (e) => !gone && setError(errorText(e)),
    );
    return () => {
      gone = true;
    };
  }, [req]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const make = () =>
    run(async () => {
      const r = await req<MadpLinkCode>('POST', `${PATH}/code`);
      setLink(r.link);
      setCode(
        r.connectionCode ??
          makeConnectionCode(
            /^https?:/i.test(API_URL) ? API_URL : `${window.location.origin}${API_URL}`,
            r.key,
          ),
      );
    });
  const off = () =>
    run(async () => {
      setLink(await req<MadpLinkView>('DELETE', `${PATH}/code`));
      setCode(null);
      setAsking(false);
      toast({ title: 'MADP disconnected. SampConnect is closed for its members.' });
    });

  const status = STATUS[link?.state ?? 'none'];
  const live = !!link && link.state !== 'none';
  return (
    <Card
      className="flex flex-col gap-4 overflow-hidden p-0"
      data-testid="connected-app-madp"
      data-state={link?.state ?? 'loading'}
    >
      <div
        className="flex items-center gap-3 p-4 text-white"
        style={{ background: 'linear-gradient(135deg, #1e3a8a, #0f766e)' }}
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/95">
          <SampAppLogo app="madp" size={36} decorative />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">MADP</h2>
          <p className="text-meta text-white/85">
            {link?.people
              ? `${link.people.toLocaleString()} ${link.people === 1 ? 'member' : 'members'} · ${link.panels.length} ${link.panels.length === 1 ? 'panel' : 'panels'}`
              : 'The panels’ members'}
          </p>
        </div>
        <Badge tone={status.tone} className="gap-1.5 border-transparent bg-white/95 text-[#111827]">
          {status.tone === 'success' ? (
            <CheckCircle2 className="size-3.5 text-[#047857]" aria-hidden />
          ) : (
            <span
              className={`size-2 rounded-full ${status.tone === 'warning' ? 'bg-[#d97706]' : 'bg-[#6b7280]'}`}
              aria-hidden
            />
          )}
          {link ? status.label : 'Loading…'}
        </Badge>
      </div>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {code ? (
          <div
            className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-accent-soft/40 p-3"
            role="status"
          >
            <p className="text-sm font-medium">Copy this code now. It is shown once.</p>
            <code
              className="max-h-24 overflow-auto break-all rounded bg-surface p-2 text-meta"
              data-testid="madp-code"
            >
              {code}
            </code>
            <p className="text-meta text-text-muted">
              Paste it in MADP → SampConnect → Settings, then press Connect there. The panels are
              set up by themselves. Nothing opens for members until you switch it on in MADP.
            </p>
            <div>
              <Button
                onClick={() =>
                  void navigator.clipboard.writeText(code).then(() => toast({ title: 'Copied' }))
                }
              >
                <Copy /> Copy code
              </Button>
            </div>
          </div>
        ) : link ? (
          <p className="text-sm text-text-muted">
            {link.state === 'none'
              ? 'Connect MADP once. The members of its panels then use SampConnect from their dashboards, run from MADP.'
              : link.state === 'waiting'
                ? 'A code was made. Paste it in MADP → SampConnect → Settings.'
                : `MADP is connected. Last heard from ${when(link.lastUsedAt!)}. ${link.open ? 'Open for members.' : 'Still closed for members: switch it on in MADP.'}`}
          </p>
        ) : null}
        {link?.panels.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Panels">
            {link.panels.map((p) => (
              <li key={p.panel}>
                <Badge tone={p.enabled ? 'success' : 'neutral'}>
                  {p.name}: {p.enabled ? 'on' : 'off'}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        {asking ? (
          <div className="flex flex-wrap items-center gap-2 text-sm" role="alert">
            Disconnect? SampConnect closes for all members of the panels.
            <Button
              variant="danger"
              size="sm"
              disabled={!online || busy}
              onClick={() => void off()}
              data-testid="madp-disconnect"
            >
              Disconnect
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAsking(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!online || busy || !link}
              onClick={() => void make()}
              data-testid="connect-madp"
            >
              <Plug /> {live ? 'New connection code' : 'Connect'}
            </Button>
            {live ? (
              <Button
                variant="secondary"
                disabled={!online || busy}
                onClick={() => setAsking(true)}
              >
                Disconnect
              </Button>
            ) : null}
          </div>
        )}
        {live && !code ? (
          <p className="text-meta text-text-subtle">
            A new code replaces the old one at once: paste the new one in MADP too.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
