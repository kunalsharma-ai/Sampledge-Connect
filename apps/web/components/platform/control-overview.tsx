'use client';
import * as React from 'react';
import { Download } from 'lucide-react';
import {
  ACCOUNT_STATE_INFO,
  ORG_STATES,
  ORG_STATE_INFO,
  passwordProblem,
  platformCan,
  type AccountState,
  type ControlOverview,
  type PasswordPolicy,
  type PlatformMe,
  type SecurityAlert,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, Switch, useToast } from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { day, gb, when } from './console';
import { Row as SettingRow } from './health-alerts';
import { AlertList } from './org-control';

/**
 * Governance at a glance on the Command centre (docs/console-control.md → Dashboard): what state
 * every organization and account is in, what needs attention and what Console Admins did. Every
 * number is counted from the platform's own data.
 */

const n = (v: number) => v.toLocaleString();
const RANGES = [7, 30, 90, 365];
const USER_STATES: AccountState[] = [
  'active',
  'invited',
  'suspended',
  'locked',
  'deactivated',
  'terminated',
  'archived',
];
const SUB_LABEL: Record<string, string> = {
  none: 'No plan',
  trialing: 'On trial',
  active: 'Active',
  past_due: 'Payment due',
  canceled: 'Ended',
  suspended: 'Suspended',
};

function useOverview(days: number) {
  const api = usePlatformApi();
  const [d, setD] = React.useState<ControlOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.controlOverview(days).then(
      (x) => (setD(x), setError(null)),
      (e) => setError(errorText(e)),
    );
  }, [api, days]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs', 'billing', 'entitlements', 'audit'], () => load());
  return { d, error };
}

export function ControlOverviewPanel({
  me,
  onOpenOrg,
  onOpenAudit,
  onOpenFeatures,
}: {
  me: PlatformMe;
  onOpenOrg?: (tenantId: string) => void;
  onOpenAudit?: () => void;
  onOpenFeatures?: () => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [days, setDays] = React.useState(30);
  const { d, error } = useOverview(days);
  if (!d)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
    );
  const save = (f: () => Promise<void>) =>
    void f().catch((e) =>
      toast({ title: 'Export didn’t work', description: errorText(e), tone: 'danger' }),
    );
  return (
    <section className="flex flex-col gap-3" data-testid="control-overview">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-display text-h3 text-text">Governance</h2>
        <select
          aria-label="Period"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="h-9 rounded-md border border-border bg-surface px-2 text-meta text-text"
        >
          {RANGES.map((r) => (
            <option key={r} value={r}>
              Last {r} days
            </option>
          ))}
        </select>
        {platformCan(me.role, 'orgs.view') ? (
          <Button size="sm" variant="secondary" onClick={() => save(api.exportOrgs)}>
            <Download /> Organizations
          </Button>
        ) : null}
        {platformCan(me.role, 'orgs.manage') ? (
          <Button size="sm" variant="secondary" onClick={() => save(() => api.exportUsers())}>
            <Download /> Users
          </Button>
        ) : null}
      </div>

      {d.features.emergency.length ? (
        <button
          onClick={onOpenFeatures}
          disabled={!onOpenFeatures}
          className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-left text-label font-normal text-text"
        >
          Switched off for everyone right now:{' '}
          <b>{d.features.emergency.map((f) => f.label).join(', ')}</b>
        </button>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-3">
        <Block title="Organizations" total={d.organizations.total}>
          {ORG_STATES.map((s) => (
            <Row key={s} label={ORG_STATE_INFO[s].label} value={d.organizations[s]} />
          ))}
        </Block>
        <Block title="Users" total={d.users.total}>
          {USER_STATES.map((s) => (
            <Row key={s} label={ACCOUNT_STATE_INFO[s].label} value={d.users[s]} />
          ))}
          <Row label="Open invitations" value={d.pendingInvitations} />
        </Block>
        <Block title="Subscriptions">
          {d.subscriptions.map((s) => (
            <Row key={s.status} label={SUB_LABEL[s.status] ?? s.status} value={s.organizations} />
          ))}
          {d.plans
            .filter((p) => p.name !== 'No plan')
            .map((p) => (
              <Row key={p.name} label={`Plan: ${p.name}`} value={p.organizations} />
            ))}
          {d.endingSoon.map((o) => (
            <li key={o.tenantId} className="pt-1.5 text-meta text-warning">
              <button onClick={() => onOpenOrg?.(o.tenantId)} className="hover:underline">
                {o.name} ends {day(o.at)}
              </button>
            </li>
          ))}
        </Block>
        <Block title="User places">
          <Row
            label="In use, where there is a limit"
            value={`${n(d.capacity.used)} of ${n(d.capacity.places)}`}
          />
          <Row label="Organizations without a limit" value={d.capacity.unlimited} />
          {d.capacity.nearlyFull.map((o) => (
            <li key={o.tenantId} className="pt-1.5 text-meta text-warning">
              <button onClick={() => onOpenOrg?.(o.tenantId)} className="hover:underline">
                {o.name}: {o.used} of {o.max}
              </button>
            </li>
          ))}
        </Block>
        <Block title={`Use, last ${d.days} days`}>
          <Row
            label="Voice calls"
            value={`${n(d.calls.voice.calls)} · ${n(d.calls.voice.minutes)} min`}
          />
          <Row
            label="Video calls"
            value={`${n(d.calls.video.calls)} · ${n(d.calls.video.minutes)} min`}
          />
          <Row label="Emails sent" value={d.email.sent} />
          <Row label="Emails waiting" value={d.email.queued} />
          <Row label="Emails not delivered" value={d.email.failed} />
          <Row label="Files stored" value={gb(d.storageBytes)} />
        </Block>
        <Block title="Features" total={d.features.total}>
          <Row label="Live" value={d.features.live} />
          <Row label="Limited, locked or off" value={d.features.limited} />
          <Row label="Emergency switch on" value={d.features.emergency.length} />
        </Block>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="text-label text-text">Security alerts</h3>
          <AlertList alerts={d.alerts.slice(0, 8)} onOpenOrg={onOpenOrg} />
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-label text-text">What Console Admins did</h3>
            {onOpenAudit ? (
              <button className="text-meta text-accent hover:underline" onClick={onOpenAudit}>
                Whole audit log
              </button>
            ) : null}
          </div>
          <ul className="mt-2 divide-y divide-border">
            {d.recent.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3 py-2 text-meta">
                <span className="min-w-0 flex-1 text-text">
                  {e.label}
                  {e.org ? <span className="text-text-muted"> · {e.org.name}</span> : null}
                </span>
                <span className="text-text-subtle">
                  {e.actor?.name ?? 'SampConnect'} · {when(e.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </section>
  );
}

function Block({
  title,
  total,
  children,
}: {
  title: string;
  total?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h3 className="flex items-baseline justify-between text-label text-text">
        {title}
        {total !== undefined ? (
          <span className="font-display text-h3 tabular-nums">{n(total)}</span>
        ) : null}
      </h3>
      <ul className="mt-2 flex flex-col">{children}</ul>
    </section>
  );
}
const Row = ({ label, value }: { label: string; value: number | string }) => (
  <li className="flex justify-between gap-3 py-1 text-meta">
    <span className="text-text-muted">{label}</span>
    <span className="tabular-nums text-text">{typeof value === 'number' ? n(value) : value}</span>
  </li>
);

// ─── Security & compliance → Sign-in security ───────────────────────────────

/** Alerts across every organization, and the password rules for everyone. */
export function SignInSecurityTab({
  me,
  online,
  onOpenOrg,
}: {
  me: PlatformMe;
  online: boolean;
  onOpenOrg: (tenantId: string) => void;
}) {
  const { d, error } = useOverview(30);
  return (
    <div className="flex flex-col gap-4" data-testid="sign-in-security">
      <section className="rounded-xl border border-border bg-surface p-5">
        <h2 className="text-label text-text">Alerts, last 30 days</h2>
        {d ? (
          <AlertList alerts={d.alerts as SecurityAlert[]} onOpenOrg={onOpenOrg} />
        ) : (
          <p className="mt-2 text-meta text-text-subtle">{error ?? 'Loading…'}</p>
        )}
      </section>
      <PasswordPolicyCard canEdit={online && platformCan(me.role, 'permissions.manage')} />
      <CopyProtectionCard canEdit={online && platformCan(me.role, 'system.manage')} />
      <p className="text-meta text-text-subtle">
        Sessions, two-step verification and sign-in rules of one organization are under
        Organizations, then its Security &amp; rules tab.
      </p>
    </div>
  );
}

/** Copying limited to messages, for everyone (docs/copy-protection.md). */
function CopyProtectionCard({ canEdit }: { canEdit: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [on, setOn] = React.useState<boolean | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    api.copyProtection().then(
      (c) => setOn(c.on),
      (e) => setError(errorText(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  const change = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setOn((await api.setCopyProtection({ on: next })).on);
      toast({ title: next ? 'Copy protection is on' : 'Copy protection is off', tone: 'success' });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5"
      data-testid="copy-protection"
    >
      <SettingRow
        label="Copy protection"
        hint="Only messages can be selected and copied, in every workspace, on web, desktop and phone. Typing and pasting in text fields, and the Copy buttons for links, keys and codes, keep working. It applies at once."
        control={
          <Switch
            checked={!!on}
            disabled={!canEdit || busy || on === null}
            label="Copy protection"
            onChange={(v) => void change(v)}
          />
        }
      />
      <p className="text-meta text-text-subtle">
        This discourages copying. It can’t stop screenshots, photos of the screen, or someone who
        uses a browser’s developer tools.
      </p>
      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function PasswordPolicyCard({ canEdit }: { canEdit: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [p, setP] = React.useState<PasswordPolicy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    api.passwordPolicy().then(setP, (e) => setError(errorText(e)));
  }, [api]);
  if (!p)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading password rules" />
    );
  const box = (k: 'mixedCase' | 'number' | 'symbol', label: string) => (
    <label className="flex items-center gap-2 text-label font-normal text-text">
      <input
        type="checkbox"
        className="size-4"
        disabled={!canEdit}
        checked={p[k]}
        onChange={(e) => setP({ ...p, [k]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="password-rules"
    >
      <h2 className="text-label text-text">Password rules for everyone</h2>
      <p className="mt-1 text-meta text-text-muted">
        Checked whenever someone chooses a password, in every organization and in the console.
        Nobody is signed out; passwords people already have keep working.
      </p>
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            setP(await api.setPasswordPolicy(p));
            toast({ title: 'Password rules saved', tone: 'success' });
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="max-w-[220px]">
          <Field label="Shortest length" htmlFor="pp-min">
            <Input
              id="pp-min"
              type="number"
              min={12}
              max={64}
              disabled={!canEdit}
              value={p.minLength}
              onChange={(e) => setP({ ...p, minLength: Number(e.target.value) })}
            />
          </Field>
        </div>
        {box('mixedCase', 'A small and a capital letter')}
        {box('number', 'A number')}
        {box('symbol', 'A symbol')}
        <p className="text-meta text-text-subtle">
          Someone who types “hello” will read: {passwordProblem('hello', p)}
        </p>
        {error ? (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        ) : null}
        {canEdit ? (
          <div>
            <Button type="submit" size="sm" loading={busy}>
              Save password rules
            </Button>
          </div>
        ) : (
          <Badge>Only a Console owner can change these</Badge>
        )}
      </form>
    </section>
  );
}
