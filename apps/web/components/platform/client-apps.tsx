'use client';
import * as React from 'react';
import { Check, Copy, Globe, KeyRound, Mail, MessageCircle, Plug, Trash2 } from 'lucide-react';
import {
  BUILT_IN_PARTNER_APPS,
  CLIENT_APP_REF,
  clientAppOrigin,
  partnerApp,
  type ClientAppView,
  type ConnectClientAppRequest,
  type PartnerAppInfo,
} from '@sampledge/contracts';
import { AppLayoutButton } from './app-layout';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { withLogoUrls } from '@/lib/partner-apps';
import { PartnerAppMark } from '../samp-app-logo';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { when } from './console';

/** Clients' own apps (docs/client-apps.md): the last step of New client, and the card on every client's page. */
export interface ConnectDraft {
  kind: 'none' | 'samp' | 'own';
  product: string;
  name: string;
  address: string;
}
export const noApp: ConnectDraft = { kind: 'none', product: '', name: '', address: '' };

/** What to send; null = nothing to connect, undefined = not filled in yet. */
export function connectBody(d: ConnectDraft): ConnectClientAppRequest | null | undefined {
  if (d.kind === 'none') return null;
  if (d.kind === 'samp') return d.product ? { kind: 'samp', product: d.product } : undefined;
  return d.name.trim().length >= 2 && clientAppOrigin(d.address)
    ? { kind: 'own', name: d.name, address: d.address }
    : undefined;
}

export function ConnectChoice({
  title,
  value,
  onChange,
  none = true,
  samp = true,
}: {
  title: string;
  value: ConnectDraft;
  onChange: (d: ConnectDraft) => void;
  /** Offer "In SampConnect only". */
  none?: boolean;
  /** Offer "In a Samp app" (New client picks Samp apps with the Super Admin instead). */
  samp?: boolean;
}) {
  const api = usePlatformApi();
  const id = React.useId();
  const [apps, setApps] = React.useState<PartnerAppInfo[]>([...BUILT_IN_PARTNER_APPS]);
  React.useEffect(() => {
    // Without the right to see the list, the apps that came with SampConnect are still there.
    api.sampApps().then(
      (list) => setApps(withLogoUrls(list)),
      () => undefined,
    );
  }, [api]);
  const set = (p: Partial<ConnectDraft>) => onChange({ ...value, ...p });
  const badAddress = value.address.trim().length > 3 && !clientAppOrigin(value.address);
  const options = [
    {
      kind: 'none' as const,
      icon: MessageCircle,
      label: 'In SampConnect only',
      text: 'Nothing to connect. You can add an app later.',
    },
    {
      kind: 'own' as const,
      icon: Globe,
      label: 'In their own app or website',
      text: 'You get one line to send to the client.',
    },
    {
      kind: 'samp' as const,
      icon: Plug,
      label: 'In a Samp app',
      text: 'Connects by itself. Nothing to send.',
    },
  ].filter((o) => (none || o.kind !== 'none') && (samp || o.kind !== 'samp'));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-body font-semibold text-text">{title}</legend>
      {options.map((o) => {
        const on = value.kind === o.kind;
        return (
          <div
            key={o.kind}
            className={cn(
              'rounded-xl border transition-colors',
              on ? 'border-accent bg-accent/10' : 'border-border hover:border-border-strong',
            )}
          >
            <label className="flex cursor-pointer items-center gap-3 p-4">
              <input
                type="radio"
                name={`${id}-kind`}
                checked={on}
                onChange={() => set({ kind: o.kind })}
                className="size-4 shrink-0 accent-[var(--sc-color-accent)]"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">{o.label}</span>
                <span className="block text-meta text-text-muted">{o.text}</span>
              </span>
              <o.icon className="size-5 shrink-0 text-text-subtle" aria-hidden />
            </label>
            {on && o.kind === 'own' ? (
              <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
                <Field label="App name" htmlFor={`${id}-name`}>
                  <Input
                    id={`${id}-name`}
                    value={value.name}
                    maxLength={60}
                    placeholder="Client Portal"
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </Field>
                <Field
                  label="Web address"
                  htmlFor={`${id}-address`}
                  error={badAddress ? 'Use an address like https://portal.client.com' : undefined}
                >
                  <Input
                    id={`${id}-address`}
                    value={value.address}
                    inputMode="url"
                    placeholder="https://portal.client.com"
                    onChange={(e) => set({ address: e.target.value })}
                  />
                </Field>
              </div>
            ) : null}
            {on && o.kind === 'samp' ? (
              <div
                role="radiogroup"
                aria-label="Which Samp app"
                className="flex flex-wrap gap-2 px-4 pb-4"
              >
                {apps.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    role="radio"
                    aria-checked={value.product === a.key}
                    onClick={() => set({ product: a.key })}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-3 py-2 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      value.product === a.key
                        ? 'border-accent bg-accent/15'
                        : 'border-border bg-surface',
                    )}
                  >
                    <PartnerAppMark app={a} size={24} /> {a.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}

/**
 * The Samp apps a new client uses, picked with its Super Admin (Kunal 2026-12-28): one step, any number of apps, the
 * same for every app. Each joins by itself when the app adds the client with the same Super Admin email.
 */
export function AppPicker({
  value,
  onChange,
  email,
}: {
  value: string[];
  onChange: (apps: string[]) => void;
  email: string;
}) {
  const api = usePlatformApi();
  const [apps, setApps] = React.useState<PartnerAppInfo[]>([...BUILT_IN_PARTNER_APPS]);
  React.useEffect(() => {
    api.sampApps().then(
      (list) => setApps(withLogoUrls(list)),
      () => undefined,
    );
  }, [api]);
  const flip = (key: string) =>
    onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <fieldset className="flex flex-col gap-2" data-testid="new-client-apps">
      <legend className="mb-1 text-label font-semibold text-text">Apps this client uses</legend>
      <p className="text-meta text-text-muted">
        Tick every app. Their people get SampConnect accounts by themselves when the app adds this
        client with the same Super Admin email{email.trim() ? ` (${email.trim()})` : ''}. Nothing
        else to connect.
      </p>
      <div className="flex flex-wrap gap-2">
        {apps.map((a) => {
          const on = value.includes(a.key);
          return (
            <button
              key={a.key}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => flip(a.key)}
              data-app={a.key}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                on ? 'border-accent bg-accent/15' : 'border-border bg-surface',
              )}
            >
              <PartnerAppMark app={a} size={24} /> {a.name}
              {on ? <Check className="size-4 text-accent" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const STATE = {
  connected: { tone: 'success', label: 'Connected' },
  waiting: { tone: 'warning', label: 'Waiting' },
  off: { tone: 'neutral', label: 'Off' },
} as const;
const StateBadge = ({ app }: { app: ClientAppView }) => (
  <Badge tone={STATE[app.state].tone}>{STATE[app.state].label}</Badge>
);

/** A Samp app waits until it adds this client itself; there is nothing to copy. */
export function SampAppNote({ app, email }: { app: ClientAppView; email: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface-sunken/60 p-4 text-label font-normal text-text">
      <p>
        {app.appReady
          ? `Now add this client in ${app.name} with the same Super Admin email${email ? ` (${email})` : ''}. The two connect by themselves.`
          : `${app.name} has no key yet. Connect it once under Platform configuration → Connected apps, then add this client in ${app.name} with the same Super Admin email.`}
      </p>
    </div>
  );
}

function CopyBox({
  text,
  label,
  children,
}: {
  text: string;
  label: string;
  children?: React.ReactNode;
}) {
  const { toast } = useToast();
  return (
    <div className="flex flex-col gap-2">
      <code className="block break-all rounded-lg border border-border bg-surface-sunken p-3 text-meta text-text">
        {text}
      </code>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => toast({ title: 'Copied', tone: 'success' }),
              () => toast({ title: 'Select the text and copy it yourself', tone: 'danger' }),
            )
          }
        >
          <Copy /> {label}
        </Button>
        {children}
      </div>
    </div>
  );
}

/** The line, sending it, whether it works, and (folded away) automatic sign-in. Follows live changes. */
export function OwnAppSetup({
  tenantId,
  app: given,
  email,
  manage,
}: {
  tenantId: string;
  app: ClientAppView;
  email: string;
  manage: boolean;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [app, setApp] = React.useState(given);
  React.useEffect(() => setApp(given), [given]);
  usePlatformChange(['orgs'], (t) => {
    if (t && t !== tenantId) return;
    void api
      .clientApps(tenantId)
      .then((list) => setApp((a) => list.find((x) => x.id === a.id) ?? a))
      .catch(() => undefined);
  });
  const [to, setTo] = React.useState(email);
  const [mailing, setMailing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [key, setKey] = React.useState<string | null>(null);
  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const line = app.line!;
  const base = /src="(.+?)\/chat\.js"/.exec(line)?.[1] ?? '';
  const host = app.address!.replace(/^https?:\/\//, '');
  const box = 'rounded-xl border border-border p-4';
  return (
    <div className="flex flex-col gap-3" data-testid="own-app-setup">
      <section className={box}>
        <h3 className="text-label text-text">1. Send this line to the client</h3>
        <p className="mb-3 mt-1 text-meta text-text-muted">
          The person who looks after {app.name} pastes it once, just before{' '}
          <code>&lt;/body&gt;</code>.
        </p>
        <CopyBox text={line} label="Copy line">
          {manage && !mailing ? (
            <Button type="button" size="sm" variant="secondary" onClick={() => setMailing(true)}>
              <Mail /> Email it
            </Button>
          ) : null}
        </CopyBox>
        {manage && mailing ? (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <Field label="Email it to" htmlFor={`mail-${app.id}`}>
                <Input
                  id={`mail-${app.id}`}
                  type="email"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </Field>
            </div>
            <Button
              type="button"
              loading={busy}
              disabled={!/^\S+@\S+\.\S+$/.test(to.trim())}
              onClick={() =>
                void run(async () => {
                  await api.emailApp(tenantId, app.id, to.trim());
                  setMailing(false);
                }, `Sent to ${to.trim()}`)
              }
            >
              Send
            </Button>
          </div>
        ) : null}
      </section>
      <section className={box}>
        <h3 className="text-label text-text">2. Check that it works</h3>
        <p
          role="status"
          data-testid="app-state"
          className={cn(
            'mt-2 rounded-lg border px-3 py-2 text-label font-normal text-text',
            app.state === 'connected'
              ? 'border-success/40 bg-success/10'
              : 'border-border bg-surface-sunken/60',
          )}
        >
          {app.state === 'connected'
            ? `Connected. The chat is live on ${host}.`
            : app.state === 'off'
              ? 'Switched off. The chat is hidden in this app.'
              : `Waiting for the line on ${host}. This changes by itself when somebody opens the page.`}
        </p>
      </section>
      <details className={box}>
        <summary className="cursor-pointer text-label text-text">
          Sign people in automatically <span className="text-text-subtle">(optional)</span>
        </summary>
        <div className="mt-3 flex flex-col gap-3 text-meta text-text-muted">
          <p>
            Without this, each person signs in once with their SampConnect account. With it, whoever
            is signed in to {app.name} is signed in to the chat. The client’s developer sets it up.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Keep the key below on the client’s server, never in a page. It can sign in every
              member of this client.
            </li>
            <li>
              Add an address to the app, for example <code>/chat-sign-in</code>. It calls{' '}
              <code className="break-all">POST {base}/api/v1/client-apps/launch</code> with{' '}
              <code>Authorization: Bearer</code> and the key, and <code>{'{ "email": "…" }'}</code>{' '}
              of the person signed in. Then it returns the answer.
            </li>
            <li>
              Add <code>data-sign-in=&quot;/chat-sign-in&quot;</code> to the line above.
            </li>
          </ol>
          {key ? (
            <div role="status">
              <p className="mb-2 text-label text-text">Copy the key now. It is not shown again.</p>
              <CopyBox text={key} label="Copy key" />
            </div>
          ) : null}
          {app.keyPrefix && !key ? <p>Key in use: {app.keyPrefix}…</p> : null}
          {manage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void run(
                    async () => {
                      const r = await api.makeAppKey(tenantId, app.id);
                      setKey(r.key);
                      setApp(r.app);
                    },
                    app.keyPrefix ? 'New key made. The old one stopped working.' : 'Key made',
                  )
                }
              >
                <KeyRound /> {app.keyPrefix ? 'Make a new key' : 'Make a key'}
              </Button>
              {app.keyPrefix ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      setApp(await api.removeAppKey(tenantId, app.id));
                      setKey(null);
                    }, 'Key removed. People sign in themselves now.')
                  }
                >
                  Remove the key
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}

/** On every client's page: where they use the chat, and connecting one more app. */
export function ClientAppsCard({
  tenantId,
  email,
  manage,
}: {
  tenantId: string;
  email: string;
  manage: boolean;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [apps, setApps] = React.useState<ClientAppView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState<ConnectDraft>(noApp);
  const [setup, setSetup] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<{
    id: string;
    name: string;
    address: string;
  } | null>(null);
  const [removing, setRemoving] = React.useState<ClientAppView | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    api.clientApps(tenantId).then(
      (r) => (setApps(r), setError(null)),
      (e) => setError(errorText(e)),
    );
  }, [api, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));

  const run = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await f();
      toast({ title: done, tone: 'success' });
      load();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const body = connectBody(draft);
  const shown = apps?.find((a) => a.id === setup) ?? null;
  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="client-apps"
      aria-labelledby="client-apps-title"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h3 id="client-apps-title" className="text-label text-text">
            App connections
          </h3>
          <p className="text-meta text-text-muted">
            Where this client uses the chat besides SampConnect itself.
          </p>
        </div>
        {manage ? (
          <Button
            size="sm"
            onClick={() => {
              setDraft({ ...noApp, kind: 'own' });
              setAdding(true);
            }}
          >
            <Plug /> Connect app
          </Button>
        ) : null}
      </div>
      {error ? (
        <StateView
          state="error"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : null}
      {apps?.length ? (
        <ul className="mt-3 divide-y divide-border">
          {apps.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
              {a.product ? (
                <PartnerAppMark app={partnerApp(a.product)} size={32} />
              ) : (
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                  <Globe className="size-4" aria-hidden />
                </span>
              )}
              <div className="min-w-40 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-label text-text">
                  {a.name} <StateBadge app={a} />
                </p>
                <p className="break-words text-meta text-text-muted">
                  {a.kind === 'own'
                    ? `${a.address!.replace(/^https?:\/\//, '')} · ${a.lastSeenAt ? `last used ${when(a.lastSeenAt)}` : 'not used yet'}`
                    : a.state === 'waiting'
                      ? a.appReady
                        ? `Add this client in ${a.name} with the same Super Admin email.`
                        : `${a.name} must be connected first (Connected apps).`
                      : `Managed by ${a.name}`}
                </p>
              </div>
              {manage && a.kind === 'own' ? (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setSetup(a.id)}>
                    Show line
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditing({ id: a.id, name: a.name, address: a.address! })}
                  >
                    Change
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => api.changeApp(tenantId, a.id, { on: a.state === 'off' }),
                        a.state === 'off'
                          ? `The chat is on in ${a.name}`
                          : `The chat is off in ${a.name}`,
                      )
                    }
                  >
                    {a.state === 'off' ? 'Turn on' : 'Turn off'}
                  </Button>
                </div>
              ) : null}
              {manage && (a.kind === 'own' || a.state !== 'waiting') ? (
                <AppLayoutButton
                  app={a.product ?? CLIENT_APP_REF + a.id}
                  name={a.name}
                  tenantId={a.product ? tenantId : undefined}
                  canEdit
                  size="sm"
                />
              ) : null}
              {manage && (a.kind === 'own' || a.state === 'waiting') ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${a.name}`}
                  onClick={() => setRemoving(a)}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : apps ? (
        <p className="mt-3 text-meta text-text-subtle">None yet. They use SampConnect itself.</p>
      ) : null}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Connect app" className="w-[min(640px,calc(100vw-2rem))]">
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!body) return;
              await run(async () => {
                const made = await api.connectApp(tenantId, body);
                setApps((l) => [...(l ?? []), made]);
                setAdding(false);
                if (made.kind === 'own') setSetup(made.id);
              }, 'App added');
            }}
          >
            <ConnectChoice
              title="Where will they use the chat?"
              value={draft}
              onChange={setDraft}
              none={false}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!body}>
                Connect
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!shown} onOpenChange={(o) => (!o ? setSetup(null) : undefined)}>
        <DialogContent
          title={shown ? `Connect ${shown.name}` : ''}
          className="w-[min(640px,calc(100vw-2rem))]"
        >
          {shown ? (
            <OwnAppSetup tenantId={tenantId} app={shown} email={email} manage={manage} />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(o) => (!o ? setEditing(null) : undefined)}>
        <DialogContent
          title="Change the app"
          description="A new address works within a minute. The line stays the same."
        >
          {editing ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const { id, name, address } = editing;
                if (await run(() => api.changeApp(tenantId, id, { name, address }), 'Saved'))
                  setEditing(null);
              }}
            >
              <Field label="App name" htmlFor="ca-name">
                <Input
                  id="ca-name"
                  value={editing.name}
                  maxLength={60}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </Field>
              <Field label="Web address" htmlFor="ca-address">
                <Input
                  id="ca-address"
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                />
              </Field>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  loading={busy}
                  disabled={editing.name.trim().length < 2 || !clientAppOrigin(editing.address)}
                >
                  Save
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={!!removing} onOpenChange={(o) => (!o ? setRemoving(null) : undefined)}>
        <DialogContent
          title={removing ? `Remove ${removing.name}?` : ''}
          description={
            removing?.kind === 'own'
              ? 'The chat disappears from this app and its line stops working for good. People, chats and files stay in SampConnect.'
              : 'SampConnect stops waiting for this app. Nothing else changes.'
          }
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                const a = removing!;
                if (await run(() => api.removeApp(tenantId, a.id), `${a.name} removed`))
                  setRemoving(null);
              }}
            >
              Remove
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
