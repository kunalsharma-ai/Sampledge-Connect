'use client';
import * as React from 'react';
import { Download, Search, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import {
  PLATFORM_AUDIT_AREAS,
  PLATFORM_ROLES,
  PLATFORM_ROLE_INFO,
  platformCan,
  type AuditVerification,
  type PlatformAdmin,
  type PlatformAuditArea,
  type PlatformAuditEntry,
  type PlatformMe,
  type PlatformRole,
} from '@sampledge/contracts';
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
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { day, when } from './console';
import { InviteLinkCard } from './clients';
import { OpenInvitations } from '../workspace/invitations';
import { useAuth } from '@/lib/auth';
import type { CreatedConsoleAdmin } from '@sampledge/contracts';

// ─── Console Admins ────────────────────────────────────────────────────────

export function AdminsTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [rows, setRows] = React.useState<PlatformAdmin[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const { session } = useAuth();
  const manage = platformCan(me.role, 'admins.manage') && online;
  const load = React.useCallback(() => {
    api
      .admins()
      .then((r) => {
        setRows(r);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['admins'], () => load());

  const run = async (f: () => Promise<unknown>, done: string) => {
    try {
      await f();
      toast({ title: done, tone: 'success' });
      load();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="platform-admins">
      <div className="flex flex-wrap items-start gap-3">
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          The SampConnect team. Each person has their own console sign-in (separate from any
          organization) and one role. Two-step verification is optional. There is always at least
          one Console Admin with full access.
        </p>
        {manage ? (
          <Button onClick={() => setAdding(true)}>
            <UserPlus /> Add Console Admin
          </Button>
        ) : null}
      </div>
      {!rows ? (
        error ? (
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
          <StateView state="loading" title="Loading Console Admins" />
        )
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {rows.map((a) => (
            <li key={a.adminId} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-[200px] flex-1">
                <span className="flex items-center gap-2 text-label text-text">
                  {a.name}
                  {a.you ? <Badge>You</Badge> : null}
                  {a.twoStep ? (
                    <ShieldCheck className="size-4 text-success" aria-label="Two-step sign-in on" />
                  ) : (
                    <Badge tone="warning">No two-step sign-in</Badge>
                  )}
                </span>
                <span className="block text-meta text-text-subtle">
                  {a.email} · added {day(a.addedAt)}
                  {a.bootstrap
                    ? ' from server settings'
                    : a.addedByName
                      ? ` by ${a.addedByName}`
                      : ''}
                </span>
              </span>
              {manage ? (
                <select
                  aria-label={`Role for ${a.name}`}
                  value={a.role}
                  onChange={(e) =>
                    run(
                      () => api.setRole(a.adminId, e.target.value as PlatformRole),
                      `${a.name} is now ${PLATFORM_ROLE_INFO[e.target.value as PlatformRole].label}`,
                    )
                  }
                  className="h-8 rounded-md border border-border bg-surface-sunken px-2 text-meta text-text"
                >
                  {PLATFORM_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {PLATFORM_ROLE_INFO[r].label}
                    </option>
                  ))}
                </select>
              ) : (
                <Badge tone={a.role === 'owner' ? 'accent' : 'neutral'}>
                  {PLATFORM_ROLE_INFO[a.role].label}
                </Badge>
              )}
              {manage ? (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove ${a.name}`}
                  onClick={() =>
                    run(() => api.removeAdmin(a.adminId), `${a.name} is no longer a Console Admin`)
                  }
                >
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {session && platformCan(me.role, 'admins.manage') ? (
        <OpenInvitations
          base={`/v1/platform/orgs/${session.tenant.tenantId}/invitations`}
          canManage={manage}
          version={rows}
        />
      ) : null}
      <section className="rounded-xl border border-border bg-surface p-5">
        <h3 className="text-label text-text">Roles</h3>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {PLATFORM_ROLES.map((r) => (
            <div key={r}>
              <dt className="text-label text-text">{PLATFORM_ROLE_INFO[r].label}</dt>
              <dd className="text-meta text-text-muted">{PLATFORM_ROLE_INFO[r].description}</dd>
            </div>
          ))}
        </dl>
      </section>
      <ConsoleAdminDialog
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={() => (setAdding(false), load())}
      />
    </div>
  );
}

// ─── audit log ──────────────────────────────────────────────────────────────

const AREA_LABEL: Record<PlatformAuditArea, string> = {
  organizations: 'Organizations',
  accounts: 'Accounts',
  features: 'Features',
  billing: 'Billing',
  moderation: 'Moderation',
  admins: 'Console Admins',
  integrations: 'Integrations',
  support: 'Support',
  permissions: 'Permissions',
  activity: 'Activity',
  system: 'System',
};

export function AuditTab({ onOpenOrg }: { onOpenOrg: (tenantId: string) => void }) {
  const api = usePlatformApi();
  const [area, setArea] = React.useState<PlatformAuditArea | null>(null);
  const [q, setQ] = React.useState('');
  const [items, setItems] = React.useState<PlatformAuditEntry[] | null>(null);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [check, setCheck] = React.useState<AuditVerification | null>(null);
  const gen = React.useRef(0);
  const filter = React.useMemo(
    () => ({
      area: area ?? undefined,
      q: q.trim() || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
    [area, q, from, to],
  );
  const load = React.useCallback(
    (before?: string) => {
      const mine = before ? gen.current : ++gen.current;
      api
        .audit({ ...filter, before, limit: 50 })
        .then((p) => {
          if (mine !== gen.current) return;
          setItems((xs) => (before ? [...(xs ?? []), ...p.items] : p.items));
          setCursor(p.nextCursor);
          setError(null);
        })
        .catch((e) => setError(errorText(e)));
    },
    [api, filter],
  );
  React.useEffect(() => {
    const t = setTimeout(() => load(), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  usePlatformChange(['audit'], () => load());

  return (
    <div className="flex flex-col gap-4" data-testid="platform-audit">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search the audit log</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by person, organization or action"
            className="pl-9"
          />
        </label>
        <Input
          type="date"
          aria-label="From"
          className="w-40"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          type="date"
          aria-label="To"
          className="w-40"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Button
          variant="secondary"
          onClick={() => void api.exportAudit(filter).catch((e) => setError(errorText(e)))}
        >
          <Download /> Export
        </Button>
        <Button
          variant="secondary"
          data-testid="verify-audit"
          onClick={() => void api.verifyAudit().then(setCheck, (e) => setError(errorText(e)))}
        >
          <ShieldCheck /> Check for tampering
        </Button>
        <div className="flex w-full flex-wrap gap-1">
          {[null, ...PLATFORM_AUDIT_AREAS].map((a) => (
            <button
              key={a ?? 'all'}
              aria-pressed={area === a}
              onClick={() => setArea(a)}
              className={cn(
                'h-8 rounded-full border px-3 text-meta',
                area === a
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {a ? AREA_LABEL[a] : 'Everything'}
            </button>
          ))}
        </div>
      </div>
      {check ? (
        <p
          role="status"
          data-testid="audit-check"
          className={cn(
            'rounded-lg border px-4 py-3 text-label font-normal text-text',
            check.ok ? 'border-success/40 bg-success/10' : 'border-danger/40 bg-danger/10',
          )}
        >
          {check.ok
            ? `Nothing was changed or removed: ${check.checked} entries checked.`
            : `This log was tampered with. ${check.problem}`}
          {check.unprotected
            ? ` ${check.unprotected} older entries are from before this protection.`
            : ''}
        </p>
      ) : null}
      {!items ? (
        error ? (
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
          <StateView state="loading" title="Loading the audit log" />
        )
      ) : items.length === 0 ? (
        <StateView state="empty" title="Nothing recorded yet" />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {items.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => setOpen(open === e.id ? null : e.id)}
                aria-expanded={open === e.id}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-surface-raised/50"
              >
                <span className="min-w-[220px] flex-1">
                  <span className="block text-label text-text">
                    {e.label}
                    {e.target && e.target.type !== 'tenant' ? (
                      <span className="text-text-muted"> · {e.target.label}</span>
                    ) : null}
                  </span>
                  <span className="block text-meta text-text-subtle">
                    {e.actor ? `${e.actor.name} (${e.actor.email})` : 'SampConnect (automatic)'}
                  </span>
                </span>
                {e.org ? (
                  <span
                    role="link"
                    tabIndex={0}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onOpenOrg(e.org!.tenantId);
                    }}
                    onKeyDown={(ev) => ev.key === 'Enter' && onOpenOrg(e.org!.tenantId)}
                    className="text-meta text-accent hover:underline"
                  >
                    {e.org.name}
                  </span>
                ) : null}
                <Badge>{AREA_LABEL[e.area]}</Badge>
                <span className="w-40 text-right text-meta text-text-muted">{when(e.at)}</span>
              </button>
              {open === e.id ? <AuditDetail entry={e} /> : null}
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

/** Why it was done, and each value before and after. */
function AuditDetail({ entry: e }: { entry: PlatformAuditEntry }) {
  const { reason: _r, fields: _f, before: _b, after: _a, ...rest } = e.metadata;
  const more = Object.keys(rest).length > 0;
  return (
    <div className="mx-4 mb-3 flex flex-col gap-2 rounded-md bg-surface-sunken p-3 text-meta text-text-muted">
      {e.reason ? (
        <p>
          Reason: <span className="text-text">“{e.reason}”</span>
        </p>
      ) : null}
      {e.changes.length ? (
        <table className="w-full text-left">
          <thead className="text-text-subtle">
            <tr>
              <th className="py-1 pr-3 font-medium">What</th>
              <th className="py-1 pr-3 font-medium">Before</th>
              <th className="py-1 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {e.changes.map((c, i) => (
              <tr key={i} className="border-t border-border align-top text-text">
                <td className="py-1 pr-3">{c.label}</td>
                <td className="break-words py-1 pr-3">{c.before ?? 'Nothing'}</td>
                <td className="break-words py-1">{c.after ?? 'Nothing'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <p>
        {new Date(e.at).toLocaleString()}
        {e.ip ? ` · from ${e.ip}` : ''}
      </p>
      {more ? (
        <details>
          <summary className="cursor-pointer">Technical details</summary>
          <pre className="mt-1 overflow-x-auto">{JSON.stringify(rest, null, 2)}</pre>
        </details>
      ) : null}
    </div>
  );
}

/** A colleague gets their own console account; they choose a password from the invitation. */
function ConsoleAdminDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const api = usePlatformApi();
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState<PlatformRole>('support');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<CreatedConsoleAdmin | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setName('');
    setEmail('');
    setRole('support');
    setError(null);
    setDone(null);
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? (done ? onAdded() : onClose()) : undefined)}>
      <DialogContent
        title={done ? `${done.admin.name} is invited` : 'Add a Console Admin'}
        description={
          done
            ? 'They open the link in the invitation, choose a password and sign in at /console.'
            : 'Creates a console-only account. It can’t open any workspace, and workspace accounts can’t open the console.'
        }
        className="w-[min(520px,calc(100vw-2rem))]"
      >
        {done ? (
          <div className="flex flex-col gap-4">
            <InviteLinkCard invite={done.invite} email={done.admin.email} />
            <div className="flex justify-end">
              <Button onClick={onAdded}>Done</Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                setDone(await api.createConsoleAdmin({ name, email, role }));
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Name" htmlFor="ca-name">
              <Input id="ca-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Email" htmlFor="ca-email">
              <Input
                id="ca-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Role" htmlFor="ca-role" hint={PLATFORM_ROLE_INFO[role].description}>
              <select
                id="ca-role"
                value={role}
                onChange={(e) => setRole(e.target.value as PlatformRole)}
                className="h-10 w-full rounded-md border border-border bg-surface-sunken px-3 text-label text-text"
              >
                {PLATFORM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {PLATFORM_ROLE_INFO[r].label}
                  </option>
                ))}
              </select>
            </Field>
            {error ? (
              <p role="alert" className="text-label font-normal text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                <UserPlus /> Send invitation
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
