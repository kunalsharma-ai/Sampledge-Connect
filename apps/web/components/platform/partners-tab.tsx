'use client';
import * as React from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Link2,
  Plug,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  makeConnectionCode,
  partnerAppName,
  setPartnerApps,
  type CompanyDoubleDecision,
  type CompanyDoubleOrg,
  type CompanyDoubleView,
  type CompanyMatchDecision,
  type CompanyMatchView,
  type PartnerAppView,
  type PartnerCredentials,
  type PartnerOrgLinkView,
  type PartnerProduct,
  type PartnerSafetyNoticeSaved,
  type PartnerSafetyNoticeView,
  type PartnerView,
} from '@sampledge/contracts';
import { Badge, Button, Card, Field, Input, StateView, useToast, LogoLoader } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { SampAppLogo } from '../samp-app-logo';
import { useAuth } from '@/lib/auth';
import { withLogoUrls } from '@/lib/partner-apps';
import { errorText } from './api';
import { AppLayoutButton } from './app-layout';
import { MadpCard } from './madp-card';
import { MadpUsers } from './madp-users';
import { SampApps } from './samp-apps';

const when = (d: string | null) => (d ? new Date(d).toLocaleString() : 'Never');
const parseOrigins = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Where each app's Console Admin pastes the connection code. Every app has one such place. */
const PASTE_AT: Record<string, string> = {
  sampforce: 'SampForce Console → SampConnect',
  sampcrew: 'SampCrew Console Admin → Integrations → SampConnect',
  sampbidx: 'SampBidx Console → Feature & Integration Permissions → SampConnect',
  samptrek: 'SampTrek Console → Integrations → SampConnect',
  samp360diy: 'Samp360 DIY → Integrations → SampConnect',
  madp: 'MADP → SampConnect → Settings → Team connection',
  sampbuzz: 'SampBuzz → Console Admin → SampConnect',
};

/** The code to paste in the app; made here from this page's own API address when the server has none set. */
const codeOf = (r: PartnerCredentials) =>
  r.connectionCode ??
  makeConnectionCode(
    /^https?:/i.test(API_URL) ? API_URL : `${window.location.origin}${API_URL}`,
    r.partnerKey,
  );

/**
 * Partner links (docs/sampforce-partner.md, docs/sampcrew-partner.md, docs/sampbidx-partner.md,
 * docs/samptrek-partner.md): one key per Samp app (docs/app-chats.md → Adding an app) that creates its customers' organizations and people, and the
 * product's addresses allowed to show SampConnect inside their pages. Keys are shown once. This
 * page never shows anyone's messages.
 */
export function PartnersTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const [rows, setRows] = React.useState<PartnerView[] | null>(null);
  const [apps, setApps] = React.useState<PartnerAppView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const req = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const takeApps = React.useCallback((list: PartnerAppView[]) => {
    const shown = withLogoUrls(list);
    setPartnerApps(shown);
    setApps(shown);
  }, []);
  const load = React.useCallback(() => {
    Promise.all([
      req<PartnerView[]>('GET', '/v1/platform/partners'),
      req<PartnerAppView[]>('GET', '/v1/platform/samp-apps'),
    ]).then(
      ([r, a]) => {
        setRows(r);
        takeApps(a);
        setError(null);
      },
      (e) => setError(errorText(e)),
    );
  }, [req, takeApps]);
  React.useEffect(load, [load]);

  if (error)
    return (
      <StateView
        state="error"
        title="Could not load the partner links"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!rows || !apps) return <LogoLoader label="Loading…" size="sm" row />;
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <section aria-labelledby="connected-apps" className="flex flex-col gap-4">
        <div>
          <h1 id="connected-apps" className="text-xl font-semibold">
            Connected apps
          </h1>
          <p className="text-meta text-text-muted">
            Every Samp app connects the same way, once. After that, every company and every person
            the app creates gets a SampConnect account by itself. Someone who already has one with
            the same email keeps it: no second account. Everyone shows in SampConnect Network.
          </p>
        </div>
        <ol className="grid gap-2 sm:grid-cols-3" data-testid="connect-steps">
          <ConnectStep n={1} icon={Plug}>
            Press <strong>Connect</strong> on the app below.
          </ConnectStep>
          <ConnectStep n={2} icon={Copy}>
            Copy the <strong>connection code</strong>.
          </ConnectStep>
          <ConnectStep n={3} icon={ClipboardPaste}>
            Paste it in the app&apos;s Console and press <strong>Connect</strong>. Done.
          </ConnectStep>
        </ol>
        <div className="grid gap-4 md:grid-cols-2">
          {apps.map((a) => (
            <AppCard
              key={a.key}
              app={a}
              rows={rows.filter((p) => p.product === a.key && !p.copyFor)}
              copies={rows.filter((p) => p.product === a.key && p.copyFor && !p.revokedAt)}
              online={online}
              req={req}
              reload={load}
            />
          ))}
          <MadpCard online={online} req={req} />
        </div>
      </section>
      <MadpUsers req={req} />
      <CompanyMatches online={online} req={req} onDecided={load} />
      <CompanyDoubles online={online} req={req} onDecided={load} />
      <SampApps
        apps={apps}
        online={online}
        req={req}
        onChange={(list) => {
          takeApps(list);
          load();
        }}
      />
    </div>
  );
}

function ConnectStep({
  n,
  icon: Icon,
  children,
}: {
  n: number;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-meta font-semibold text-accent">
        {n}
      </span>
      <span className="flex-1">{children}</span>
      <Icon className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
    </li>
  );
}

/**
 * One app (docs/connecting-apps.md): the same card, steps and code for every app. "More" keeps what only some need:
 * the full SampConnect layout, the suspension notice and the companies list.
 */
function AppCard({
  app,
  rows,
  copies,
  online,
  req,
  reload,
}: {
  app: PartnerAppView;
  rows: PartnerView[];
  copies: PartnerView[];
  online: boolean;
  req: Req;
  reload: () => void;
}) {
  const { toast } = useToast();
  const live = rows.find((p) => !p.revokedAt) ?? null;
  // MADP has two connections: this one for its own team, and MadpCard for the members of its panels.
  const team = app.key === 'madp';
  const title = team ? `${app.name} team` : app.name;
  const testId = team ? 'madp-team' : app.key;
  const [code, setCode] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const used = !!live?.lastUsedAt;
  const status = !live
    ? { tone: 'neutral' as const, label: 'Not connected' }
    : used
      ? { tone: 'success' as const, label: 'Connected' }
      : { tone: 'warning' as const, label: 'Waiting for the app' };
  const make = async () => {
    setBusy(true);
    try {
      const r = live
        ? await req<PartnerCredentials>('POST', `/v1/platform/partners/${live.partnerId}/key`)
        : await req<PartnerCredentials>('POST', '/v1/platform/partners', { product: app.key });
      setCode(codeOf(r));
      reload();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const off = async () => {
    if (!live) return;
    setBusy(true);
    try {
      await req('DELETE', `/v1/platform/partners/${live.partnerId}/key`);
      setCode(null);
      toast({ title: `${app.name} disconnected. Its people's accounts stay as they are.` });
      reload();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      className="flex flex-col gap-4 overflow-hidden p-0"
      data-testid={`connected-app-${testId}`}
      data-state={!live ? 'none' : used ? 'connected' : 'waiting'}
    >
      <div
        className="flex items-center gap-3 p-4 text-white"
        style={{ background: `linear-gradient(135deg, ${app.colors[0]}, ${app.colors[1]})` }}
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/95">
          <SampAppLogo app={app.key} size={36} decorative initial />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{title}</h2>
          <p className="text-meta text-white/85">
            {live
              ? `${live.orgCount} ${live.orgCount === 1 ? 'company' : 'companies'} · ${live.peopleCount} people`
              : 'Not connected yet'}
          </p>
        </div>
        {/* Dark text on a white chip: readable on every app's colours. */}
        <Badge tone={status.tone} className="gap-1.5 border-transparent bg-white/95 text-[#111827]">
          {status.tone === 'success' ? (
            <CheckCircle2 className="size-3.5 text-[#047857]" aria-hidden />
          ) : (
            <span
              className={`size-2 rounded-full ${status.tone === 'warning' ? 'bg-[#d97706]' : 'bg-[#6b7280]'}`}
              aria-hidden
            />
          )}
          {status.label}
        </Badge>
      </div>
      <div className="flex flex-col gap-3 px-4">
        {code ? (
          <div
            className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-accent-soft/40 p-3"
            role="status"
          >
            <p className="text-sm font-medium">Copy this code now. It is shown once.</p>
            <code
              className="max-h-24 overflow-auto break-all rounded bg-surface p-2 text-meta"
              data-testid="connection-code"
            >
              {code}
            </code>
            <p className="text-meta text-text-muted">
              Paste it in {PASTE_AT[app.key] ?? `${app.name}'s Console → SampConnect`}, then press
              Connect there.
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
        ) : (
          <p className="text-sm text-text-muted">
            {!live
              ? team
                ? 'Connect MADP’s own team once, so they open MADP from My applications. Members of the panels use the other MADP card.'
                : `Connect ${app.name} once. Its companies and people come here by themselves.`
              : used
                ? `${app.name} is connected. Last heard from ${when(live.lastUsedAt)}.`
                : `A code was made. Paste it in ${PASTE_AT[app.key] ?? `${app.name}'s Console`}.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!online || busy}
            onClick={() => void make()}
            data-testid={`connect-${testId}`}
          >
            <Plug /> {live ? 'New connection code' : 'Connect'}
          </Button>
          {live && (
            <Button variant="secondary" disabled={!online || busy} onClick={() => void off()}>
              Disconnect
            </Button>
          )}
        </div>
        {live && !code && (
          <p className="text-meta text-text-subtle">
            A new code replaces the old one at once: paste the new one in {app.name} too.
          </p>
        )}
      </div>
      <details className="border-t border-border px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">More for {title}</summary>
        <div className="flex flex-col gap-4 pt-3">
          <ClientCopies app={app} copies={copies} online={online} req={req} reload={reload} />
          <PartnerSection product={app.key} rows={rows} online={online} req={req} reload={reload} />
        </div>
      </details>
    </Card>
  );
}

/**
 * A client that runs its own copy of the app (docs/connecting-apps.md): one code for that copy, pasted there once.
 * The app's own connection, used by every other client, is not touched.
 */
function ClientCopies({
  app,
  copies,
  online,
  req,
  reload,
}: {
  app: PartnerAppView;
  copies: PartnerView[];
  online: boolean;
  req: Req;
  reload: () => void;
}) {
  const { toast } = useToast();
  const [client, setClient] = React.useState('');
  const [made, setMade] = React.useState<{ client: string; code: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      reload();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const make = () =>
    run(async () => {
      const copyFor = client.trim();
      const r = await req<PartnerCredentials>('POST', '/v1/platform/partners', {
        product: app.key,
        copyFor,
      });
      setMade({ client: copyFor, code: codeOf(r) });
      setClient('');
    });
  const renew = (c: PartnerView) =>
    run(async () => {
      const r = await req<PartnerCredentials>('POST', `/v1/platform/partners/${c.partnerId}/key`);
      setMade({ client: c.copyFor!, code: codeOf(r) });
    });
  const off = (c: PartnerView) =>
    run(async () => {
      await req('DELETE', `/v1/platform/partners/${c.partnerId}/key`);
      setMade(null);
      toast({ title: `${c.copyFor}'s ${app.name} disconnected. Its people's accounts stay.` });
    });
  return (
    <Card className="flex flex-col gap-3 p-4" data-testid={`client-copies-${app.key}`}>
      <h3 className="flex items-center gap-2 font-semibold">
        <Building2 className="size-4" aria-hidden /> Client with its own copy
      </h3>
      <p className="text-meta text-text-muted">
        Only for a client that runs its own {app.name} at its own web address. Clients on your{' '}
        {app.name} need nothing: they are connected already.
      </p>
      {copies.length ? (
        <ul className="flex flex-col gap-2">
          {copies.map((c) => (
            <li
              key={c.partnerId}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.copyFor}</span>
                <span className="text-meta text-text-muted">
                  {c.lastUsedAt
                    ? `Connected · ${c.peopleCount} people`
                    : 'Waiting for the code to be pasted'}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={!online || busy}
                onClick={() => void renew(c)}
              >
                New code
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={!online || busy}
                onClick={() => void off(c)}
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {made ? (
        <div
          className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-accent-soft/40 p-3"
          role="status"
        >
          <p className="text-sm font-medium">
            Copy this code now. Paste it once in {made.client}&apos;s {app.name}.
          </p>
          <code className="break-all rounded bg-surface p-2 text-xs">{made.code}</code>
          <div>
            <Button
              size="sm"
              onClick={() =>
                void navigator.clipboard.writeText(made.code).then(() => toast({ title: 'Copied' }))
              }
            >
              <Copy /> Copy code
            </Button>
          </div>
        </div>
      ) : null}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <div className="min-w-48 flex-1">
          <Field label="Client name" htmlFor={`copy-client-${app.key}`}>
            <Input
              id={`copy-client-${app.key}`}
              value={client}
              maxLength={80}
              placeholder="e.g. Acme Ltd"
              onChange={(e) => setClient(e.target.value)}
              disabled={!online || busy}
            />
          </Field>
        </div>
        <Button type="submit" disabled={!online || busy || client.trim().length < 2}>
          <Plug /> Make a code
        </Button>
      </form>
    </Card>
  );
}

type Req = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/**
 * "Is this the same company?" (docs/company-chat.md): a new client of one Samp app that another app may already have
 * here waits until this is answered once. Together means one organization: their people can chat with each other.
 */
function CompanyMatches({
  online,
  req,
  onDecided,
}: {
  online: boolean;
  req: Req;
  onDecided: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = React.useState<CompanyMatchView[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [joining, setJoining] = React.useState<{ requestId: string; tenantId: string } | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    req<CompanyMatchView[]>('GET', '/v1/platform/partners/company-matches').then(setRows, (e) =>
      setError(errorText(e)),
    );
  }, [req]);
  const decide = async (requestId: string, body: CompanyMatchDecision, done: string) => {
    setBusy(true);
    try {
      setRows(
        await req<CompanyMatchView[]>(
          'POST',
          `/v1/platform/partners/company-matches/${requestId}`,
          body,
        ),
      );
      setJoining(null);
      toast({ title: done });
      onDecided();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        Could not load the companies that wait for you: {error}
      </p>
    );
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="company-matches">
      <div>
        <h2 id="company-matches" className="flex items-center gap-2 text-lg font-semibold">
          <Users className="size-5" aria-hidden /> Same company?
        </h2>
        <p className="text-meta text-text-muted">
          A company that uses several Samp apps shares one organization here, so its people can chat
          with each other whichever app they work in. When the app has proved the owner’s email and
          that person already owns one organization here, it is joined by itself and never shows up
          here. Answer once for each company below. Its chat starts by itself after that.
        </p>
      </div>
      {rows.map((r) => {
        const app = partnerAppName(r.product);
        return (
          <Card key={r.requestId} className="flex flex-col gap-3 p-4" data-testid="company-match">
            <p>
              <span className="font-semibold">{r.name}</span> is new from {app}
              <span className="text-text-muted"> (owner {r.ownerEmail})</span>
            </p>
            {r.candidates.map((c) => {
              // Nothing named = the company uses SampConnect by itself so far.
              const also = c.products.map(partnerAppName).join(' and ');
              const asking = joining?.requestId === r.requestId && joining.tenantId === c.tenantId;
              return (
                <div
                  key={c.tenantId}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm"
                >
                  <p>
                    <span className="font-medium">{c.name}</span>,{' '}
                    {also ? `already here from ${also}` : 'already uses SampConnect'}
                    <span className="text-text-muted">
                      {' '}
                      ({c.people} {c.people === 1 ? 'person' : 'people'}
                      {c.ownerEmail ? `, owner ${c.ownerEmail}` : ''})
                    </span>
                  </p>
                  {asking ? (
                    <div className="flex flex-col gap-2" role="group" aria-label="Confirm">
                      <p>
                        Everyone from {r.name} in {app} joins {c.name} and can see and message its
                        people. Anyone who already has an account here keeps it. This cannot be
                        undone here.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={!online || busy}
                          onClick={() =>
                            void decide(
                              r.requestId,
                              { decision: 'join', tenantId: c.tenantId },
                              `${r.name} now shares one chat in ${also || 'SampConnect'} and ${app}.`,
                            )
                          }
                        >
                          Yes, put them together
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setJoining(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <Button
                        disabled={!online || busy}
                        onClick={() => setJoining({ requestId: r.requestId, tenantId: c.tenantId })}
                      >
                        Same company
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            <div>
              <Button
                variant="secondary"
                disabled={!online || busy}
                onClick={() =>
                  void decide(
                    r.requestId,
                    { decision: 'separate' },
                    `${r.name} gets its own organization.`,
                  )
                }
              >
                {r.candidates.length > 1 ? 'None of these' : 'A different company'}
              </Button>
            </div>
          </Card>
        );
      })}
    </section>
  );
}

const fromApps = (o: CompanyDoubleOrg) =>
  o.products.length
    ? `made by ${o.products.map(partnerAppName).join(', ')}`
    : 'made in SampConnect';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/**
 * "Here twice" (docs/company-chat.md): a company whose Samp app made a second organization, with second accounts. Put
 * together once, everyone has one account and every chat of both is kept.
 */
function CompanyDoubles({
  online,
  req,
  onDecided,
}: {
  online: boolean;
  req: Req;
  onDecided: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = React.useState<CompanyDoubleView[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  React.useEffect(() => {
    req<CompanyDoubleView[]>('GET', '/v1/platform/partners/company-doubles').then(setRows, (e) =>
      setError(errorText(e)),
    );
  }, [req]);
  const decide = async (key: string, body: CompanyDoubleDecision, done: string) => {
    setBusy(key);
    try {
      setRows(
        await req<CompanyDoubleView[]>('POST', '/v1/platform/partners/company-doubles', body),
      );
      setAsking(null);
      toast({ title: done });
      onDecided();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  if (error)
    return (
      <p role="alert" className="text-sm text-danger">
        Could not load the companies that are here twice: {error}
      </p>
    );
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="company-doubles">
      <div>
        <h2 id="company-doubles" className="flex items-center gap-2 text-lg font-semibold">
          <Users className="size-5" aria-hidden /> Here twice
        </h2>
        <p className="text-meta text-text-muted">
          These companies have two organizations, so the same person has two accounts. Put them
          together and everyone has one account in every app. All chats, calls and files are kept.
        </p>
      </div>
      {rows.map(({ into, from, samePeople, blocked, unfinished }) => {
        const key = `${into.tenantId}:${from.tenantId}`;
        const go = () =>
          void decide(
            key,
            {
              decision: 'together',
              intoTenantId: into.tenantId,
              fromTenantId: from.tenantId,
            },
            `${into.name} is one organization now. Everyone has one account.`,
          );
        return (
          <Card key={key} className="flex flex-col gap-3 p-4 text-sm" data-testid="company-double">
            <ul className="flex flex-col gap-1">
              {[into, from].map((o) => (
                <li key={o.tenantId}>
                  <span className="font-semibold">{o.name}</span>, {fromApps(o)}
                  <span className="text-text-muted">
                    {' '}
                    ({people(o.people)}
                    {o.ownerEmail ? `, owner ${o.ownerEmail}` : ''})
                  </span>
                </li>
              ))}
            </ul>
            <p>
              {samePeople
                ? `${people(samePeople)} ${samePeople === 1 ? 'has' : 'have'} an account in both.`
                : 'Nobody has an account in both.'}
            </p>
            {blocked ? (
              <p role="status" className="text-text-muted">
                {blocked}
              </p>
            ) : unfinished ? (
              <div className="flex flex-col gap-2">
                <p role="status">
                  {busy === key
                    ? 'Moving chats and files. You can leave this page open.'
                    : 'This stopped half way. Nothing is lost. Finish it here.'}
                </p>
                <div>
                  <Button disabled={!online || !!busy} onClick={go}>
                    Finish
                  </Button>
                </div>
              </div>
            ) : asking === key ? (
              <div className="flex flex-col gap-2" role="group" aria-label="Confirm">
                <p>
                  Everyone moves into the one {fromApps(into)}, with their chats and files, and
                  signs in there from now on. Who is in both keeps that account and its password.
                  People of the other one are signed out once. This cannot be undone here.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={!online || !!busy} onClick={go}>
                    {busy === key ? 'Putting them together…' : 'Yes, put them together'}
                  </Button>
                  <Button variant="secondary" disabled={!!busy} onClick={() => setAsking(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button disabled={!online || !!busy} onClick={() => setAsking(key)}>
                  Same company
                </Button>
                <Button
                  variant="secondary"
                  disabled={!online || !!busy}
                  onClick={() =>
                    void decide(
                      key,
                      {
                        decision: 'separate',
                        intoTenantId: into.tenantId,
                        fromTenantId: from.tenantId,
                      },
                      'They stay two organizations.',
                    )
                  }
                >
                  Different companies
                </Button>
              </div>
            )}
          </Card>
        );
      })}
    </section>
  );
}

function PartnerSection({
  product,
  rows,
  online,
  req,
  reload,
}: {
  product: PartnerProduct;
  rows: PartnerView[];
  online: boolean;
  req: Req;
  reload: () => void;
}) {
  const { toast } = useToast();
  const name = partnerAppName(product);
  const live = rows.find((p) => !p.revokedAt) ?? null;
  const [origins, setOrigins] = React.useState(live ? live.origins.join('\n') : '');
  const [busy, setBusy] = React.useState(false);
  const load = reload;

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

  return (
    <section className="flex flex-col gap-4" aria-label={`More for ${name}`}>
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Full SampConnect</h3>
          <p className="text-meta text-text-muted">
            What people see after “Open full SampConnect” in {name}.
          </p>
        </div>
        <AppLayoutButton app={product} name={name} canEdit={online} />
      </Card>
      <Card className="flex flex-col gap-3 p-4">
        <h2 className="flex items-center gap-2 font-semibold">
          <Link2 className="size-4" aria-hidden /> Where {name} shows SampConnect
        </h2>
        <Field
          label="Addresses allowed to show SampConnect inside their pages"
          htmlFor={`partner-origins-${product}`}
          hint={`${name} adds its own address when it connects. Add one here only if it is missing.`}
        >
          <textarea
            id={`partner-origins-${product}`}
            className="min-h-20 rounded border border-border bg-surface p-2 text-sm"
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
            disabled={!online || busy}
          />
        </Field>
        {live && live.origins.length === 0 && (
          <p role="alert" className="text-sm text-danger">
            No address is saved, so SampConnect cannot open inside {name}. Add the address people
            see in their browser when they use {name}.
          </p>
        )}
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
      {live && <SafetyNotice key={live.partnerId} partner={live} online={online} req={req} />}
      {live && <PartnerOrgs partner={live} online={online} req={req} />}
    </section>
  );
}

/**
 * Suspensions in the other app too (docs/safety.md → Connected apps): the address SampConnect tells
 * when someone is suspended, banned or let back in, its signing secret (shown once) and a test.
 */
function SafetyNotice({
  partner,
  online,
  req,
}: {
  partner: PartnerView;
  online: boolean;
  req: Req;
}) {
  const { toast } = useToast();
  const name = partnerAppName(partner.product);
  const [notice, setNotice] = React.useState<PartnerSafetyNoticeView>(partner.safetyNotice);
  const [url, setUrl] = React.useState(partner.safetyNotice.url ?? '');
  const [secret, setSecret] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const path = `/v1/platform/partners/${partner.partnerId}/safety-notice`;
  const id = `partner-safety-${partner.product}`;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const r = await req<PartnerSafetyNoticeSaved>('PUT', path, { url: url.trim() || null });
      setNotice(r.notice);
      setSecret(r.secret);
      toast({ title: r.notice.url ? 'Saved. Send a test next.' : `${name} is no longer told.` });
    });
  const renew = () =>
    run(async () => {
      const r = await req<PartnerSafetyNoticeSaved>('POST', `${path}/secret`);
      setNotice(r.notice);
      setSecret(r.secret);
      toast({ title: `New secret made. ${name} refuses notices until it has it.` });
    });
  const test = () =>
    run(async () => {
      const r = await req<PartnerSafetyNoticeView>('POST', `${path}/test`);
      setNotice(r);
      toast(
        r.lastOk
          ? { title: `${name} answered. It will hear about suspensions.` }
          : { title: `${name} did not accept the test: ${r.lastError}`, tone: 'danger' },
      );
    });

  return (
    <Card className="flex flex-col gap-3 p-4" data-testid={id}>
      <h2 className="flex items-center gap-2 font-semibold">
        <ShieldAlert className="size-4" aria-hidden /> Suspensions in {name}
      </h2>
      <p className="text-meta text-text-muted">
        When Trust &amp; Safety suspends, bans or reinstates someone, {name} is told at once so it
        can lock or open the same person there. Only their id, the status, the end time and the case
        number are sent, never what they wrote. {name} has to be built to act on it.
      </p>
      <Field
        label={`Address in ${name} that receives the notice`}
        htmlFor={id}
        hint="Starts with https://. Leave it empty to turn this off."
      >
        <Input
          id={id}
          type="url"
          value={url}
          placeholder={`https://${partner.product}.yourcompany.com/api/sampconnect/safety`}
          onChange={(e) => setUrl(e.target.value)}
          disabled={!online || busy}
        />
      </Field>
      {secret && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3" role="status">
          <p className="font-medium">Copy the signing secret now: it is not shown again.</p>
          <code className="break-all rounded bg-surface-2 p-2 text-sm">{secret}</code>
          <div>
            <Button
              variant="secondary"
              onClick={() =>
                void navigator.clipboard.writeText(secret).then(() => toast({ title: 'Copied' }))
              }
            >
              <Copy /> Copy secret
            </Button>
          </div>
        </div>
      )}
      {notice.url && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-muted">Last notice</dt>
          <dd>
            {notice.lastAt
              ? `${when(notice.lastAt)}, ${notice.lastOk ? 'received' : 'not received'}`
              : 'None sent yet'}
          </dd>
          {notice.lastError && (
            <>
              <dt className="text-text-muted">What went wrong</dt>
              <dd className="break-words text-danger">{notice.lastError}</dd>
            </>
          )}
          <dt className="text-text-muted">Waiting to be received</dt>
          <dd>{notice.waiting}</dd>
          {notice.failed > 0 && (
            <>
              <dt className="text-text-muted">Given up</dt>
              <dd className="text-danger">
                {notice.failed}. A test that works sends {notice.failed === 1 ? 'it' : 'them'}{' '}
                again.
              </dd>
            </>
          )}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!online || busy || url.trim() === (notice.url ?? '')}
          onClick={() => void save()}
        >
          Save
        </Button>
        {notice.url && (
          <>
            <Button variant="secondary" disabled={!online || busy} onClick={() => void test()}>
              Send a test
            </Button>
            <Button variant="secondary" disabled={!online || busy} onClick={() => void renew()}>
              Make a new secret
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

/**
 * The organizations a partner reaches, and linking one that used SampConnect before the partner:
 * its people keep their accounts, and the partner's people are linked to them by email inside
 * that organization (never a second account).
 */
function PartnerOrgs({
  partner,
  online,
  req,
}: {
  partner: PartnerView;
  online: boolean;
  req: Req;
}) {
  const { toast } = useToast();
  const name = partnerAppName(partner.product);
  const [orgs, setOrgs] = React.useState<PartnerOrgLinkView[] | null>(null);
  const [slug, setSlug] = React.useState('');
  const [externalOrgId, setExternalOrgId] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    req<PartnerOrgLinkView[]>('GET', `/v1/platform/partners/${partner.partnerId}/orgs`).then(
      setOrgs,
      (e) => toast({ title: errorText(e), tone: 'danger' }),
    );
  }, [req, partner.partnerId, toast]);
  React.useEffect(load, [load]);
  const adopt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await req('POST', `/v1/platform/partners/${partner.partnerId}/orgs`, {
        tenantSlug: slug,
        externalOrgId,
      });
      toast({ title: `Linked. ${name} now manages its people there.` });
      setSlug('');
      setExternalOrgId('');
      load();
    } catch (err) {
      toast({ title: errorText(err), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <Building2 className="size-4" aria-hidden /> {name} organizations
      </h2>
      {!orgs ? (
        <LogoLoader label="Loading…" size="sm" row />
      ) : orgs.length === 0 ? (
        <p className="text-sm">None yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-text-muted">
              <th className="py-1 font-normal">Organization</th>
              <th className="py-1 font-normal">{name} id</th>
              <th className="py-1 font-normal">People</th>
              <th className="py-1 font-normal">How</th>
              <th className="py-1 font-normal">Also in</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((o) => (
              <tr key={o.tenantId} className="border-t border-border">
                <td className="py-1">
                  {o.name} <span className="text-text-muted">({o.slug})</span>
                  {o.status !== 'active' && <span className="text-text-muted"> · {o.status}</span>}
                </td>
                <td className="py-1 break-all">{o.externalOrgId}</td>
                <td className="py-1">{o.people}</td>
                <td className="py-1">
                  {o.origin === 'adopted' ? 'Linked here' : `Made by ${name}`}
                </td>
                <td className="py-1">{o.alsoIn.map(partnerAppName).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form className="flex flex-col gap-2" onSubmit={(e) => void adopt(e)}>
        <p className="text-meta text-text-muted">
          A client that already used SampConnect before {name}: link its organization here instead
          of letting {name} make a new one. Nothing in it changes, and its people keep their
          accounts, chats and connections.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field
            label="SampConnect organization (address name)"
            htmlFor={`adopt-slug-${partner.product}`}
          >
            <Input
              id={`adopt-slug-${partner.product}`}
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="frequent-research"
              disabled={!online || busy}
            />
          </Field>
          <Field label={`The client's id in ${name}`} htmlFor={`adopt-ext-${partner.product}`}>
            <Input
              id={`adopt-ext-${partner.product}`}
              value={externalOrgId}
              onChange={(e) => setExternalOrgId(e.target.value)}
              disabled={!online || busy}
            />
          </Field>
        </div>
        <div>
          <Button type="submit" disabled={!online || busy || !slug.trim() || !externalOrgId.trim()}>
            Link existing organization
          </Button>
        </div>
      </form>
    </Card>
  );
}
