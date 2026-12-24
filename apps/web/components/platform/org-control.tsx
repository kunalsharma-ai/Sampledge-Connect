'use client';
import * as React from 'react';
import { Archive, ArchiveRestore, LogOut, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  ORG_RESET_AREAS,
  SECURITY_ALERT_KINDS,
  SESSION_IDLE_DAYS,
  SESSION_MAX_AGE_DAYS,
  TENANT_PERMISSIONS,
  TENANT_PERMISSION_INFO,
  type BillingPlan,
  type ManagedAccount,
  type OrgResetArea,
  type OrgRules,
  type OrgSecurity,
  type OrgStructure,
  type PlatformOrg,
  type PlatformOrgDetail,
  type SecurityAlert,
  type SessionPolicy,
  type SubscriptionAction,
  type TenantPermission,
  type UpdateClientProfileRequest,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  useToast,
} from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { ConfirmDialog } from './confirm-dialog';
import { day, when } from './console';

/**
 * One organization under full console control (docs/console-control.md): its details, the rules
 * it can't undo, sign-in security and sessions, teams and chats, and subscription actions. Names
 * and counts only: nothing here opens a message or a file.
 */

const card = 'rounded-xl border border-border bg-surface p-5';
const select =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-3 text-label text-text disabled:opacity-60';

/** Loads one part of the organization and keeps it current. */
function useOrgPart<T>(tenantId: string, get: (id: string) => Promise<T>) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    get(tenantId).then(
      (x) => (setData(x), setError(null)),
      (e) => setError(errorText(e)),
    );
  }, [get, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));
  return { data, setData, error, load };
}

const Waiting = ({ error, title }: { error: string | null; title: string }) =>
  error ? (
    <StateView state="error" description={error} />
  ) : (
    <StateView state="loading" title={title} />
  );

// ─── details ────────────────────────────────────────────────────────────────

const DETAILS = [
  ['legalName', 'Legal name'],
  ['industry', 'Industry'],
  ['country', 'Country (two letters)'],
  ['website', 'Website'],
  ['taxId', 'Tax ID'],
  ['address', 'Address'],
] as const;

export function EditClientDialog({
  detail: d,
  onClose,
  onSaved,
}: {
  detail: PlatformOrgDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = usePlatformApi();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const c = d.client;
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={`Edit ${d.org.name}`}
        description="Company details the SampConnect team keeps. Every change is recorded with the value before."
        className="max-w-2xl"
        bodyClassName="max-h-[70vh] overflow-y-auto"
      >
        <form
          className="grid gap-3 sm:grid-cols-2"
          data-testid="edit-client"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const v = (k: string) => String(f.get(k) ?? '').trim() || null;
            const body: UpdateClientProfileRequest = {
              name: v('name') ?? d.org.name,
              legalName: v('legalName'),
              industry: v('industry'),
              country: v('country'),
              website: v('website'),
              taxId: v('taxId'),
              address: v('address'),
              notes: v('notes'),
              billingContact: { name: v('bName'), email: v('bEmail'), phone: v('bPhone') },
            };
            setBusy(true);
            setError(null);
            try {
              await api.updateClient(d.org.tenantId, body);
              onSaved();
              onClose();
            } catch (err) {
              setError(errorText(err));
              setBusy(false);
            }
          }}
        >
          <Field label="Name" htmlFor="ec-name">
            <Input id="ec-name" name="name" required minLength={2} defaultValue={d.org.name} />
          </Field>
          {DETAILS.map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`ec-${k}`}>
              <Input
                id={`ec-${k}`}
                name={k}
                maxLength={k === 'country' ? 2 : 300}
                defaultValue={c?.[k] ?? ''}
              />
            </Field>
          ))}
          <Field label="Billing contact" htmlFor="ec-bn">
            <Input id="ec-bn" name="bName" defaultValue={c?.billingContact.name ?? ''} />
          </Field>
          <Field label="Billing email" htmlFor="ec-be">
            <Input
              id="ec-be"
              name="bEmail"
              type="email"
              defaultValue={c?.billingContact.email ?? ''}
            />
          </Field>
          <Field label="Billing phone" htmlFor="ec-bp">
            <Input id="ec-bp" name="bPhone" defaultValue={c?.billingContact.phone ?? ''} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Notes (only the SampConnect team sees these)" htmlFor="ec-notes">
              <Textarea
                id="ec-notes"
                name="notes"
                rows={3}
                maxLength={2000}
                defaultValue={c?.notes ?? ''}
              />
            </Field>
          </div>
          {error ? (
            <p role="alert" className="text-meta text-danger sm:col-span-2">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ResetSettingsDialog({
  org,
  onClose,
  onDone,
}: {
  org: PlatformOrg;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = usePlatformApi();
  const [areas, setAreas] = React.useState<OrgResetArea[]>([]);
  return (
    <ConfirmDialog
      title={`Reset ${org.name}’s settings`}
      what="The areas you tick go back to SampConnect’s standard at once. People, messages and files are not touched."
      action="Reset"
      ready={areas.length > 0}
      onClose={onClose}
      onConfirm={async (reason) => {
        await api.resetSettings(org.tenantId, areas, reason);
        onDone();
      }}
    >
      <Checks
        items={Object.entries(ORG_RESET_AREAS).map(([id, label]) => ({
          id: id as OrgResetArea,
          label,
        }))}
        value={areas}
        onChange={setAreas}
      />
    </ConfirmDialog>
  );
}

function Checks<T extends string>({
  items,
  value,
  onChange,
  disabled,
}: {
  items: { id: T; label: string }[];
  value: readonly T[];
  onChange: (v: T[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      {items.map((i) => (
        <label key={i.id} className="flex items-center gap-2 text-label font-normal text-text">
          <input
            type="checkbox"
            className="size-4"
            disabled={disabled}
            checked={value.includes(i.id)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, i.id] : value.filter((x) => x !== i.id))
            }
          />
          {i.label}
        </label>
      ))}
    </div>
  );
}

// ─── rules an organization can't undo ───────────────────────────────────────

const PERMISSION_GROUPS = [
  ...new Set(TENANT_PERMISSIONS.map((p) => TENANT_PERMISSION_INFO[p].group)),
];

/** Permissions to take away, by group; ticked = taken away. */
export function DeniedPicker({
  value,
  onChange,
  disabled,
}: {
  value: TenantPermission[];
  onChange: (v: TenantPermission[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="denied-picker">
      {PERMISSION_GROUPS.map((g) => (
        <fieldset key={g} className="rounded-lg border border-border p-3">
          <legend className="px-1 text-meta font-semibold text-text-subtle">{g}</legend>
          <Checks
            items={TENANT_PERMISSIONS.filter((p) => TENANT_PERMISSION_INFO[p].group === g).map(
              (p) => ({ id: p, label: TENANT_PERMISSION_INFO[p].label }),
            )}
            value={value}
            onChange={onChange}
            disabled={disabled}
          />
        </fieldset>
      ))}
    </div>
  );
}

export function OrgRulesCard({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const { data, setData, error } = useOrgPart(tenantId, api.orgRules);
  const [draft, setDraft] = React.useState<OrgRules | null>(null);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => setDraft(data), [data]);
  if (!data || !draft) return <Waiting error={error} title="Loading restrictions" />;
  const changed =
    JSON.stringify([[...draft.denied].sort(), draft.lockRolePermissions, draft.lockSignIn]) !==
    JSON.stringify([[...data.denied].sort(), data.lockRolePermissions, data.lockSignIn]);
  return (
    <section className={card} data-testid="org-rules">
      <h3 className="text-label text-text">Restrictions set by SampConnect</h3>
      <p className="mt-1 text-meta text-text-muted">
        These win over everything the organization sets itself, for its Super Admins too. They can
        see them, but only the console can change them.
        {data.updatedAt ? ` Last changed ${when(data.updatedAt)} by ${data.byName}.` : ''}
      </p>
      <div className="mt-4 grid gap-2">
        <Checks
          disabled={!canEdit}
          items={[
            { id: 'roles', label: 'They can’t change what admins and members may do' },
            { id: 'signIn', label: 'They can’t change the sign-in and session rules' },
          ]}
          value={[
            ...(draft.lockRolePermissions ? ['roles'] : []),
            ...(draft.lockSignIn ? ['signIn'] : []),
          ]}
          onChange={(v) =>
            setDraft({
              ...draft,
              lockRolePermissions: v.includes('roles'),
              lockSignIn: v.includes('signIn'),
            })
          }
        />
      </div>
      <details className="mt-4" open={data.denied.length > 0}>
        <summary className="cursor-pointer text-label text-text">
          Permissions taken away from everyone there ({draft.denied.length})
        </summary>
        <div className="mt-3">
          <DeniedPicker
            value={draft.denied}
            onChange={(denied) => setDraft({ ...draft, denied })}
            disabled={!canEdit}
          />
        </div>
      </details>
      {canEdit ? (
        <div className="mt-4 flex justify-end gap-2">
          {changed ? (
            <Button size="sm" variant="ghost" onClick={() => setDraft(data)}>
              Undo changes
            </Button>
          ) : null}
          <Button size="sm" disabled={!changed} onClick={() => setSaving(true)}>
            Save restrictions
          </Button>
        </div>
      ) : null}
      {saving ? (
        <ConfirmDialog
          title="Change these restrictions?"
          what="They apply to everyone in the organization on their next click, on every device."
          action="Apply"
          danger={false}
          needsReason={false}
          onClose={() => setSaving(false)}
          onConfirm={async (reason) => {
            setData(
              await api.setOrgRules(tenantId, {
                denied: draft.denied,
                lockRolePermissions: draft.lockRolePermissions,
                lockSignIn: draft.lockSignIn,
                reason,
              }),
            );
            toast({ title: 'Restrictions applied', tone: 'success' });
          }}
        />
      ) : null}
    </section>
  );
}

// ─── security ───────────────────────────────────────────────────────────────

export function AlertList({
  alerts,
  onOpenOrg,
}: {
  alerts: SecurityAlert[];
  onOpenOrg?: (tenantId: string) => void;
}) {
  if (!alerts.length)
    return <p className="mt-2 text-meta text-text-subtle">Nothing needs attention.</p>;
  return (
    <ul className="mt-2 divide-y divide-border" data-testid="security-alerts">
      {alerts.map((a, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-meta">
          <Badge tone={a.kind === 'failed_sign_ins' ? 'warning' : 'danger'}>
            {SECURITY_ALERT_KINDS[a.kind]}
          </Badge>
          <span className="min-w-0 flex-1 text-text">
            {a.person ?? a.orgName}
            {a.kind === 'failed_sign_ins' ? ` · ${a.count} in one day` : ''}
          </span>
          {onOpenOrg ? (
            <button className="text-accent hover:underline" onClick={() => onOpenOrg(a.tenantId)}>
              {a.orgName}
            </button>
          ) : null}
          <span className="text-text-subtle">{when(a.lastAt)}</span>
        </li>
      ))}
    </ul>
  );
}

const ago = (n: number) => (n >= 365 ? `${n / 365} year${n === 365 ? '' : 's'}` : `${n} days`);

export function SecurityPanel({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const { data, error, load } = useOrgPart<OrgSecurity>(tenantId, api.orgSecurity);
  const [policy, setPolicy] = React.useState<SessionPolicy | null>(null);
  const [q, setQ] = React.useState('');
  const [endAll, setEndAll] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setPolicy(data?.policy ?? null), [data]);
  if (!data || !policy) return <Waiting error={error} title="Loading security" />;
  const run = async (fn: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await fn();
      toast({ title, tone: 'success' });
      load();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const words = q.trim().toLowerCase();
  const rows = data.sessions.filter((s) =>
    `${s.userName} ${s.email} ${s.device} ${s.platform}`.toLowerCase().includes(words),
  );
  return (
    <div className="flex flex-col gap-4" data-testid="org-security">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h3 className="text-label text-text">Alerts, last 30 days</h3>
          <AlertList alerts={data.alerts} />
          <p className="mt-3 text-meta text-text-muted">
            {data.failedSignIns7Days} failed sign-in{data.failedSignIns7Days === 1 ? '' : 's'} this
            week. {data.twoStep.on} of {data.twoStep.people} people use two-step verification.
            Invitation links work for {data.invitationDays} days.
          </p>
        </section>
        <section className={card}>
          <h3 className="text-label text-text">Sign-in rules</h3>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => api.setSignIn(tenantId, policy), 'Sign-in rules saved');
            }}
          >
            <Field label="Sign out after no use for" htmlFor="sr-idle">
              <select
                id="sr-idle"
                className={select}
                disabled={!canEdit}
                value={policy.idleDays}
                onChange={(e) => setPolicy({ ...policy, idleDays: Number(e.target.value) })}
              >
                {SESSION_IDLE_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {ago(n)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Always sign out after" htmlFor="sr-max">
              <select
                id="sr-max"
                className={select}
                disabled={!canEdit}
                value={policy.maxAgeDays ?? ''}
                onChange={(e) =>
                  setPolicy({ ...policy, maxAgeDays: Number(e.target.value) || null })
                }
              >
                <option value="">Never</option>
                {SESSION_MAX_AGE_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {ago(n)}
                  </option>
                ))}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-label font-normal text-text sm:col-span-2">
              <input
                type="checkbox"
                className="size-4"
                disabled={!canEdit}
                checked={!!policy.requireTwoStep}
                onChange={(e) => setPolicy({ ...policy, requireTwoStep: e.target.checked })}
              />
              Everyone must use two-step verification
            </label>
            {canEdit ? (
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={busy}>
                  Save sign-in rules
                </Button>
              </div>
            ) : null}
          </form>
        </section>
      </div>
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-label text-text">
            Signed in now ({data.sessionsTotal} device{data.sessionsTotal === 1 ? '' : 's'})
          </h3>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search person or device"
            aria-label="Search sessions"
            className="h-9 w-56"
          />
          {canEdit && data.sessionsTotal ? (
            <Button size="sm" variant="danger" onClick={() => setEndAll(true)}>
              <LogOut /> Sign everyone out
            </Button>
          ) : null}
        </div>
        <ul className="mt-3 divide-y divide-border" data-testid="org-sessions">
          {rows.map((s) => (
            <li key={s.sessionId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="min-w-[200px] flex-1">
                <span className="block text-label text-text">{s.userName}</span>
                <span className="block text-meta text-text-subtle">{s.email}</span>
              </span>
              <span className="text-meta text-text-muted">
                {s.device} · {s.platform}
              </span>
              <span className="text-meta text-text-subtle">seen {when(s.lastSeenAt)}</span>
              {canEdit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={`Sign ${s.userName} out of ${s.device}`}
                  onClick={() =>
                    void run(
                      () => api.endSession(tenantId, s.sessionId),
                      `${s.userName} was signed out of ${s.device}`,
                    )
                  }
                >
                  Sign out
                </Button>
              ) : null}
            </li>
          ))}
          {!rows.length ? (
            <li className="py-2 text-meta text-text-subtle">
              {q ? 'No session matches.' : 'Nobody is signed in.'}
            </li>
          ) : null}
        </ul>
        {data.sessionsTotal > data.sessions.length ? (
          <p className="mt-2 text-meta text-text-subtle">
            Showing the {data.sessions.length} most recent.
          </p>
        ) : null}
      </section>
      {endAll ? (
        <ConfirmDialog
          title="Sign everyone out?"
          what="Every device in this organization is signed out at once. People can sign in again; to keep them out, use Emergency lockdown."
          action="Sign everyone out"
          needsReason={false}
          onClose={() => setEndAll(false)}
          onConfirm={async (reason) => {
            const r = await api.endAllSessions(tenantId, reason);
            toast({
              title: `${r.ended} device${r.ended === 1 ? '' : 's'} signed out`,
              tone: 'success',
            });
            load();
          }}
        />
      ) : null}
    </div>
  );
}

// ─── teams and chats ────────────────────────────────────────────────────────

const CHAT_KIND = {
  group: 'Group',
  channel_public: 'Channel',
  channel_private: 'Private channel',
} as const;

export function StructurePanel({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const { data, setData, error } = useOrgPart<OrgStructure>(tenantId, api.structure);
  const [people, setPeople] = React.useState<ManagedAccount[]>([]);
  const [team, setTeam] = React.useState<OrgStructure['teams'][number] | 'new' | null>(null);
  const [remove, setRemove] = React.useState<OrgStructure['teams'][number] | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    api.orgAccounts(tenantId).then(
      (r) => setPeople(r.accounts.filter((a) => a.state !== 'archived')),
      () => undefined,
    );
  }, [api, tenantId]);
  if (!data) return <Waiting error={error} title="Loading teams and chats" />;
  const run = async (fn: () => Promise<OrgStructure>, title: string) => {
    setBusy(true);
    try {
      setData(await fn());
      toast({ title, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="org-structure">
      <section className={card}>
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-label text-text">Teams ({data.teams.length})</h3>
          {canEdit ? (
            <Button size="sm" onClick={() => setTeam('new')}>
              <Plus /> New team
            </Button>
          ) : null}
        </div>
        <ul className="mt-2 divide-y divide-border">
          {data.teams.map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-2 text-label text-text">
              <span className="size-3 rounded-full" style={{ background: t.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="text-meta text-text-subtle">
                {t.memberIds.length} {t.memberIds.length === 1 ? 'person' : 'people'}
              </span>
              {canEdit ? (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Edit ${t.name}`}
                    onClick={() => setTeam(t)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${t.name}`}
                    onClick={() => setRemove(t)}
                  >
                    <Trash2 />
                  </Button>
                </>
              ) : null}
            </li>
          ))}
          {!data.teams.length ? (
            <li className="py-2 text-meta text-text-subtle">No teams yet.</li>
          ) : null}
        </ul>
        {data.removedTeams.length ? (
          <>
            <h4 className="mt-4 text-meta font-semibold text-text-subtle">Removed</h4>
            <ul className="divide-y divide-border">
              {data.removedTeams.map((t) => (
                <li key={t.id} className="flex items-center gap-2 py-2 text-meta text-text-muted">
                  <span className="min-w-0 flex-1 truncate">
                    {t.name} · {t.members} {t.members === 1 ? 'person' : 'people'} ·{' '}
                    {day(t.removedAt)}
                    {t.byName ? ` by ${t.byName}` : ''}
                  </span>
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(() => api.restoreTeam(tenantId, t.id), `${t.name} is back`)
                      }
                    >
                      <RotateCcw /> Restore
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <h4 className="mt-4 text-meta font-semibold text-text-subtle">Departments</h4>
        <p className="mt-1 text-meta text-text-muted">
          {data.departments.map((x) => `${x.name} (${x.people})`).join(', ') ||
            'None. A department is set on each person.'}
        </p>
      </section>
      <section className={card}>
        <h3 className="text-label text-text">Groups and channels ({data.chatsTotal})</h3>
        <p className="mt-1 text-meta text-text-muted">
          Names and sizes only. What is written in them stays private, and one-to-one chats are
          never listed.
        </p>
        <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto">
          {data.chats.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-label text-text">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{c.name}</span>
                <span className="block text-meta font-normal text-text-subtle">
                  {CHAT_KIND[c.kind]} · {c.members} {c.members === 1 ? 'person' : 'people'}
                </span>
              </span>
              {c.archived ? <Badge>Archived</Badge> : null}
              {canEdit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () =>
                        api.chatAction(tenantId, c.id, {
                          action: c.archived ? 'unarchive' : 'archive',
                        }),
                      c.archived ? `${c.name} is open again` : `${c.name} is archived`,
                    )
                  }
                >
                  {c.archived ? <ArchiveRestore /> : <Archive />}
                  {c.archived ? 'Reopen' : 'Archive'}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {data.removedChats.length ? (
          <>
            <h4 className="mt-4 text-meta font-semibold text-text-subtle">Recently deleted</h4>
            <ul className="divide-y divide-border">
              {data.removedChats.map((c) => (
                <li key={c.id} className="flex items-center gap-2 py-2 text-meta text-text-muted">
                  <span className="min-w-0 flex-1 truncate">
                    {c.name} · gone for good {day(c.purgeAt)}
                  </span>
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => api.chatAction(tenantId, c.id, { action: 'restore' }),
                          `${c.name} is back`,
                        )
                      }
                    >
                      <RotateCcw /> Restore
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
      {team ? (
        <TeamDialog
          team={team === 'new' ? null : team}
          people={people}
          onClose={() => setTeam(null)}
          onSave={async (body) => {
            setData(await api.saveTeam(tenantId, team === 'new' ? null : team.id, body));
            toast({ title: `${body.name} is saved`, tone: 'success' });
          }}
        />
      ) : null}
      {remove ? (
        <ConfirmDialog
          title={`Remove ${remove.name}?`}
          what="Its people stay in the organization. Admins of only this team manage nobody until you restore it. You can restore it here."
          action="Remove team"
          needsReason={false}
          onClose={() => setRemove(null)}
          onConfirm={async () => setData(await api.removeTeam(tenantId, remove.id))}
        />
      ) : null}
    </div>
  );
}

function TeamDialog({
  team,
  people,
  onClose,
  onSave,
}: {
  team: OrgStructure['teams'][number] | null;
  people: ManagedAccount[];
  onClose: () => void;
  onSave: (b: {
    name: string;
    description: string;
    color?: string;
    memberIds: string[];
  }) => Promise<void>;
}) {
  const [name, setName] = React.useState(team?.name ?? '');
  const [description, setDescription] = React.useState(team?.description ?? '');
  const [ids, setIds] = React.useState<string[]>(team?.memberIds ?? []);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={team ? `Edit ${team.name}` : 'New team'}>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await onSave({ name: name.trim(), description, color: team?.color, memberIds: ids });
              onClose();
            } catch (err) {
              setError(errorText(err));
              setBusy(false);
            }
          }}
        >
          <Field label="Name" htmlFor="tm-name">
            <Input
              id="tm-name"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="What it is for (optional)" htmlFor="tm-desc">
            <Input
              id="tm-desc"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <fieldset className="max-h-60 overflow-y-auto rounded-md border border-border p-3">
            <legend className="px-1 text-meta text-text-subtle">People ({ids.length})</legend>
            <Checks
              items={people.map((p) => ({ id: p.userId, label: p.displayName }))}
              value={ids}
              onChange={setIds}
            />
          </fieldset>
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save team
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── subscription ───────────────────────────────────────────────────────────

type SubStep = SubscriptionAction['action'];
const SUB_STEP: Record<SubStep, { label: string; what: string; danger?: boolean }> = {
  extend: { label: 'Extend', what: 'Adds days to the end of the current period.' },
  renew: {
    label: 'Renew',
    what: 'Starts a new period of the same length where the current one ends.',
  },
  trial: { label: 'Start a trial', what: 'Gives them a plan for some days without paying.' },
  suspend: {
    label: 'Suspend subscription',
    what: 'Paid features lock at once. Basic messaging keeps working and nothing is deleted. People can still sign in.',
    danger: true,
  },
  resume: { label: 'Resume', what: 'Everything in their plan works again.' },
  terminate: {
    label: 'End subscription',
    what: 'The plan ends now. The organization stays open with what is free. To close it too, use Terminate at the top.',
    danger: true,
  },
};

export function SubscriptionActions({
  org,
  plans,
  onSaved,
}: {
  org: PlatformOrg;
  plans: BillingPlan[];
  onSaved: () => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [step, setStep] = React.useState<SubStep | null>(null);
  const [days, setDays] = React.useState('30');
  const [planId, setPlanId] = React.useState('');
  const s = org.subscription;
  const has = s.status !== 'none' && s.status !== 'canceled';
  const offered: SubStep[] = has
    ? s.suspended
      ? ['resume', 'terminate']
      : ['extend', 'renew', 'suspend', 'terminate']
    : ['trial'];
  const number = Number(days);
  return (
    <div className="mt-4 border-t border-border pt-4" data-testid="subscription-actions">
      {s.suspended ? (
        <p className="mb-3 rounded-md border border-warning/40 bg-warning/10 p-2 text-meta text-text">
          Subscription suspended {day(s.suspended.at)}: “{s.suspended.reason}”. Paid features are
          locked.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {offered.map((a) => (
          <Button key={a} size="sm" variant="secondary" onClick={() => setStep(a)}>
            {SUB_STEP[a].label}
          </Button>
        ))}
      </div>
      {step ? (
        <ConfirmDialog
          title={`${SUB_STEP[step].label}: ${org.name}`}
          what={SUB_STEP[step].what}
          action={SUB_STEP[step].label}
          danger={!!SUB_STEP[step].danger}
          needsReason={step === 'suspend' || step === 'terminate'}
          ready={
            step === 'extend'
              ? number >= 1
              : step === 'trial'
                ? number >= 1 && number <= 365 && !!planId
                : true
          }
          onClose={() => setStep(null)}
          onConfirm={async (reason) => {
            await api.subscriptionAction(
              org.tenantId,
              step === 'extend'
                ? { action: step, days: number, reason }
                : step === 'trial'
                  ? { action: step, days: number, planId, reason }
                  : { action: step, reason },
            );
            toast({ title: `${SUB_STEP[step].label}: done`, tone: 'success' });
            onSaved();
          }}
        >
          {step === 'trial' ? (
            <Field label="Plan" htmlFor="sa-plan">
              <select
                id="sa-plan"
                className={select}
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                <option value="">Choose a plan</option>
                {plans.map((p) => (
                  <option key={p.planId} value={p.planId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {step === 'trial' || step === 'extend' ? (
            <Field label="Days" htmlFor="sa-days">
              <Input
                id="sa-days"
                type="number"
                min={1}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </Field>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
