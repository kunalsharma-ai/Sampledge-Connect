'use client';
import * as React from 'react';
import {
  CircleCheck,
  CircleDashed,
  KeyRound,
  Plug,
  RotateCw,
  Save,
  Search,
  Send,
  TriangleAlert,
} from 'lucide-react';
import {
  EMAIL_CATEGORY_LABELS,
  EMAIL_STATUS_INFO,
  type EmailCheckResult,
  type EmailConnectionState,
  type EmailDelivery,
  type EmailLogPage,
  type EmailOverview,
  type EmailStatus,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, Switch, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FieldInput } from '../workspace/integrations-screen';
import { errorText, usePlatformChange } from './api';
import { when } from './console';
import { EmailTemplates } from './email-templates';

type Draft = Record<string, string | number | boolean | null>;
type View = 'settings' | 'templates' | 'log' | 'failed';

const STATE: Record<
  EmailConnectionState,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  connected: { label: 'Connected', tone: 'success' },
  verified: { label: 'Sign-in works, sending not tested', tone: 'warning' },
  not_verified: { label: 'Saved, not checked', tone: 'warning' },
  failing: { label: 'Not working', tone: 'danger' },
  off: { label: 'Off', tone: 'neutral' },
  not_set_up: { label: 'Not set up', tone: 'neutral' },
};

export const EMAIL_STATUS_TONE: Record<EmailStatus, 'success' | 'warning' | 'danger' | 'neutral'> =
  { sent: 'success', queued: 'warning', pending: 'neutral', failed: 'danger', bounced: 'danger' };

/** Console → Platform configuration → Email (SMTP), docs/email.md. */
export function EmailTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const [data, setData] = React.useState<EmailOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [view, setView] = React.useState<View>('settings');
  const call = React.useCallback(
    async <T,>(method: string, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/platform/email${path}`, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const load = React.useCallback(() => {
    call<EmailOverview>('GET')
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [call]);
  React.useEffect(load, [load]);
  usePlatformChange(['email'], () => load());

  if (!data)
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
      <StateView state="loading" title="Loading email settings" />
    );
  const s = STATE[data.connection.state];
  return (
    <div className="flex flex-col gap-4" data-testid="email-tab">
      <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-surface p-4">
        {data.connection.state === 'connected' ? (
          <CircleCheck className="size-6 text-success" aria-hidden />
        ) : data.connection.state === 'failing' ? (
          <TriangleAlert className="size-6 text-danger" aria-hidden />
        ) : (
          <CircleDashed className="size-6 text-text-subtle" aria-hidden />
        )}
        <div className="min-w-[220px] flex-1" role="status">
          <p className="flex flex-wrap items-center gap-2 text-label text-text">
            Connection status
            <Badge tone={s.tone} data-testid="email-state">
              {s.label}
            </Badge>
          </p>
          <p className="text-meta text-text-muted">
            {data.connection.message}
            {data.connection.checkedAt ? ` Last seen ${when(data.connection.checkedAt)}.` : ''}
          </p>
        </div>
        <dl className="flex gap-5 text-center">
          {(
            [
              ['Sent, last 24 h', data.counts.sent24h],
              ['Waiting', data.counts.queued],
              ['Failed', data.counts.failed],
            ] as const
          ).map(([l, n]) => (
            <div key={l}>
              <dd
                className={cn(
                  'font-display text-h3',
                  l === 'Failed' && n ? 'text-danger' : 'text-text',
                )}
              >
                {n}
              </dd>
              <dt className="text-meta text-text-subtle">{l}</dt>
            </div>
          ))}
        </dl>
      </section>
      {data.passwordUnreadable ? (
        <Warning>
          The saved password can’t be read any more because the server’s encryption key changed.
          Enter it again and save.
        </Warning>
      ) : null}
      {data.localLinks ? (
        <Warning>
          Links in emails start with {data.linkBase}, which only works on the server itself. Set
          PUBLIC_WEB_URL to the address people use.
        </Warning>
      ) : null}
      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border border-border bg-surface p-1">
        {(
          [
            ['settings', 'Settings'],
            ['templates', 'Templates'],
            ['log', 'Delivery log'],
            ['failed', `Failed emails${data.counts.failed ? ` (${data.counts.failed})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={cn(
              'h-8 rounded-md px-3 text-label',
              view === id
                ? 'bg-surface-raised text-text shadow-sm'
                : 'text-text-muted hover:text-text',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'settings' ? (
        <Settings
          key={data.smtp.saved?.updatedAt ?? 'new'}
          data={data}
          call={call}
          canEdit={data.canManage && online}
          onData={setData}
          reload={load}
        />
      ) : view === 'templates' ? (
        <EmailTemplates call={call} canSend={data.canManage && online} onSent={load} />
      ) : (
        <Log
          key={view}
          failedOnly={view === 'failed'}
          call={call}
          canRetry={data.canManage && online}
          version={data}
          reload={load}
        />
      )}
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-meta text-text"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export type Call = <T>(method: string, path?: string, body?: unknown) => Promise<T>;

function Settings({
  data,
  call,
  canEdit,
  onData,
  reload,
}: {
  data: EmailOverview;
  call: Call;
  canEdit: boolean;
  onData: (d: EmailOverview) => void;
  reload: () => void;
}) {
  const { session } = useAuth();
  const { toast } = useToast();
  const fields = data.smtp.provider.fields;
  const secretsSet = data.smtp.saved?.secretsSet ?? [];
  const [enabled, setEnabled] = React.useState(data.smtp.saved ? data.smtp.enabled : true);
  const [draft, setDraft] = React.useState<Draft>(() =>
    Object.fromEntries(
      fields
        .filter((f) => f.type !== 'secret')
        .map((f) => [f.key, data.smtp.saved?.values[f.key] ?? f.default ?? null]),
    ),
  );
  const [password, setPassword] = React.useState<string | null | undefined>(undefined);
  const [inviteDays, setInviteDays] = React.useState(String(data.options.inviteDays));
  const [support, setSupport] = React.useState(data.options.supportEmail ?? '');
  const [dirty, setDirty] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ ok: boolean; message: string } | null>(null);
  const [to, setTo] = React.useState(session?.user.email ?? '');

  const values = (): Draft => ({ ...draft, ...(password !== undefined ? { password } : {}) });
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setResult(null);
    try {
      await fn();
    } catch (e) {
      setResult({ ok: false, message: errorText(e) });
    } finally {
      setBusy(null);
    }
  };
  const check = (what: 'connection' | 'authentication') =>
    run(what, async () => {
      setResult(await call<EmailCheckResult>('POST', '/check', { what, values: values() }));
      if (!dirty) reload();
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run('save', async () => {
          const d = await call<EmailOverview>('PUT', '', {
            enabled,
            values: values(),
            options: { inviteDays: Number(inviteDays), supportEmail: support },
          });
          toast({
            title:
              d.connection.state === 'failing'
                ? 'Saved, but the check failed'
                : 'Email settings saved',
            description: d.connection.message,
            tone: d.connection.state === 'failing' ? 'danger' : 'success',
          });
          onData(d);
        });
      }}
    >
      <fieldset
        disabled={!canEdit}
        className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2"
      >
        <div className="flex items-center justify-between gap-4 sm:col-span-2">
          <span>
            <span className="block text-label text-text">Send emails</span>
            <span className="block text-meta text-text-subtle">
              Used by every organization that hasn’t set up its own mail server.
            </span>
          </span>
          <Switch
            checked={enabled}
            label="Send emails"
            onChange={(v) => {
              setEnabled(v);
              setDirty(true);
            }}
          />
        </div>
        {fields.map((f) => (
          <FieldInput
            key={f.key}
            field={f}
            idPrefix="smtp"
            value={draft[f.key] ?? null}
            stored={secretsSet.includes(f.key)}
            secretEdit={f.type === 'secret' ? password : undefined}
            onSecret={(v) => {
              setPassword(v);
              setDirty(true);
            }}
            onChange={(v) => {
              setDirty(true);
              setDraft((d) => ({
                ...d,
                [f.key]: v,
                // The two usual pairs: 465 speaks TLS from the start, 587 upgrades.
                ...(f.key === 'port' && v === 465 ? { security: 'tls' } : {}),
                ...(f.key === 'port' && v === 587 ? { security: 'starttls' } : {}),
              }));
            }}
          />
        ))}
      </fieldset>
      <fieldset
        disabled={!canEdit}
        className="grid gap-4 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2"
      >
        <Field
          label="Invitation links work for (days)"
          htmlFor="invite-days"
          hint="1 to 30. A reminder goes out a day before the end."
        >
          <Input
            id="invite-days"
            type="number"
            min={1}
            max={30}
            required
            value={inviteDays}
            onChange={(e) => {
              setInviteDays(e.target.value);
              setDirty(true);
            }}
          />
        </Field>
        <Field
          label="Support email address"
          htmlFor="support-email"
          hint="Shown in emails as who to ask for help. An organization’s own contact is used first."
        >
          <Input
            id="support-email"
            type="email"
            value={support}
            onChange={(e) => {
              setSupport(e.target.value);
              setDirty(true);
            }}
          />
        </Field>
      </fieldset>
      {result ? (
        <p
          role="status"
          data-testid="email-result"
          className={cn(
            'rounded-lg border p-3 text-meta text-text',
            result.ok ? 'border-success/40 bg-success/10' : 'border-danger/40 bg-danger/10',
          )}
        >
          {result.message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={busy === 'save'} disabled={!canEdit || !!busy}>
          <Save /> Save
        </Button>
        <Button
          type="button"
          variant="secondary"
          loading={busy === 'connection'}
          disabled={!canEdit || !!busy}
          onClick={() => void check('connection')}
        >
          <Plug /> Test connection
        </Button>
        <Button
          type="button"
          variant="secondary"
          loading={busy === 'authentication'}
          disabled={!canEdit || !!busy}
          onClick={() => void check('authentication')}
        >
          <KeyRound /> Verify authentication
        </Button>
        {dirty ? <span className="text-meta text-warning">Not saved yet</span> : null}
      </div>
      <section className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-4">
        <Field
          label="Send a test email to"
          htmlFor="test-to"
          hint={
            dirty
              ? 'Save first: the test uses the saved settings.'
              : 'Uses the saved settings. Check the inbox, and the spam folder too.'
          }
        >
          <Input
            id="test-to"
            type="email"
            value={to}
            className="min-w-[260px]"
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Button
          type="button"
          variant="secondary"
          loading={busy === 'test'}
          disabled={!canEdit || !!busy || !to || dirty}
          onClick={() =>
            void run('test', async () => {
              const d = await call<EmailDelivery>('POST', '/test', { to });
              setResult(
                d.status === 'sent'
                  ? {
                      ok: true,
                      message: `The mail server accepted the email to ${d.to} (${d.smtpResponse ?? 'OK'}). Check that it arrived.`,
                    }
                  : { ok: false, message: d.failureReason ?? 'The email wasn’t sent.' },
              );
              reload();
            })
          }
        >
          <Send /> Send test email
        </Button>
      </section>
    </form>
  );
}

function Log({
  failedOnly,
  call,
  canRetry,
  version,
  reload,
}: {
  failedOnly: boolean;
  call: Call;
  canRetry: boolean;
  version: unknown;
  reload: () => void;
}) {
  const { toast } = useToast();
  const [items, setItems] = React.useState<EmailDelivery[] | null>(null);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<'all' | EmailStatus>(failedOnly ? 'failed' : 'all');
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const gen = React.useRef(0);
  const load = React.useCallback(
    (before?: string) => {
      const mine = before ? gen.current : ++gen.current;
      const p = new URLSearchParams({ status, limit: '25' });
      if (q.trim()) p.set('q', q.trim());
      if (before) p.set('before', before);
      call<EmailLogPage>('GET', `/log?${p}`)
        .then((r) => {
          if (mine !== gen.current) return;
          setItems((xs) => (before ? [...(xs ?? []), ...r.items] : r.items));
          setCursor(r.nextCursor);
          setError(null);
        })
        .catch((e) => setError(errorText(e)));
    },
    [call, status, q],
  );
  React.useEffect(() => {
    const t = setTimeout(() => load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q, version]);

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(null);
      load();
      reload();
    }
  };

  return (
    <div className="flex flex-col gap-3" data-testid="email-log">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search emails</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by recipient or subject"
            className="pl-9"
          />
        </label>
        {failedOnly ? (
          <Button
            variant="secondary"
            loading={busy === 'all'}
            disabled={!canRetry || !!busy || !items?.some((i) => i.retryable)}
            onClick={() =>
              void run('all', async () => {
                const r = await call<{ queued: number }>('POST', '/log/retry-failed');
                toast({
                  title: r.queued
                    ? `${r.queued} email${r.queued === 1 ? '' : 's'} will be sent again within a minute`
                    : 'There is nothing to send again',
                  tone: 'success',
                });
              })
            }
          >
            <RotateCw /> Retry all failed
          </Button>
        ) : (
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
          >
            <option value="all">Every status</option>
            {(Object.keys(EMAIL_STATUS_INFO) as EmailStatus[]).map((x) => (
              <option key={x} value={x}>
                {EMAIL_STATUS_INFO[x].label}
              </option>
            ))}
          </select>
        )}
      </div>
      {!items ? (
        error ? (
          <StateView
            state="error"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void reload()}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" title="Loading emails" />
        )
      ) : !items.length ? (
        <StateView state="empty" title={failedOnly ? 'No failed emails' : 'No emails yet'} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {items.map((m) => (
            <li key={m.id}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <button
                  className="min-w-[220px] flex-1 text-left"
                  aria-expanded={open === m.id}
                  onClick={() => setOpen(open === m.id ? null : m.id)}
                >
                  <span className="block truncate text-label text-text">{m.subject}</span>
                  <span className="block truncate text-meta text-text-subtle">
                    {m.to} · {EMAIL_CATEGORY_LABELS[m.category]}
                    {m.organization ? ` · ${m.organization.name}` : ''}
                  </span>
                  {m.failureReason && m.status !== 'sent' ? (
                    <span className="block text-meta text-danger">{m.failureReason}</span>
                  ) : null}
                </button>
                <Badge tone={EMAIL_STATUS_TONE[m.status]}>
                  {EMAIL_STATUS_INFO[m.status].label}
                </Badge>
                <span className="text-meta text-text-muted">{when(m.createdAt)}</span>
                {m.retryable && canRetry ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busy === m.id}
                    disabled={!!busy}
                    onClick={() =>
                      void run(m.id, async () => {
                        const r = await call<EmailDelivery>('POST', `/log/${m.id}/retry`);
                        toast(
                          r.status === 'sent'
                            ? { title: `Sent to ${r.to}`, tone: 'success' }
                            : {
                                title: 'Still not sent',
                                description: r.failureReason ?? undefined,
                                tone: 'danger',
                              },
                        );
                      })
                    }
                  >
                    <RotateCw /> Retry
                  </Button>
                ) : null}
              </div>
              {open === m.id ? (
                <dl className="mx-4 mb-3 grid gap-x-6 gap-y-1 rounded-md bg-surface-sunken p-3 text-meta sm:grid-cols-2">
                  {(
                    [
                      ['What it means', EMAIL_STATUS_INFO[m.status].hint],
                      ['Sender', m.from],
                      ['Mail server said', m.smtpResponse],
                      ['Retries', String(m.retryCount)],
                      ['Last try', m.lastAttemptAt ? when(m.lastAttemptAt) : null],
                      ['Next try', m.nextAttemptAt ? when(m.nextAttemptAt) : null],
                      ['Organization ID', m.organization?.id ?? null],
                      ['Person ID', m.userId],
                    ] as const
                  ).map(([l, v]) =>
                    v ? (
                      <div key={l} className="min-w-0">
                        <dt className="text-text-subtle">{l}</dt>
                        <dd className="break-words text-text">{v}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {cursor ? (
        <Button variant="secondary" className="self-center" onClick={() => load(cursor)}>
          Load more
        </Button>
      ) : null}
    </div>
  );
}
