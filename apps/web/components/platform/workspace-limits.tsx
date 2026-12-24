'use client';
import { SampAppLogo } from '@/components/samp-app-logo';
import * as React from 'react';
import { Gauge, Save } from 'lucide-react';
import {
  DEFAULT_WORKSPACE_LIMITS,
  INTEGRATION_CATALOG,
  isOffByDefault,
  type WorkspaceLimits,
  type WorkspaceUsage,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, cn, useToast } from '@sampledge/ui';
import { useWorkspaceAdminApi } from '@/lib/workspace-access';
import { errorText, usePlatformChange } from './api';

type NumKey = 'maxSuperAdmins' | 'maxAdmins' | 'maxMembers' | 'maxIntegrations';

const NUMBERS: { key: NumKey; label: string; hint: string; used: keyof WorkspaceUsage }[] = [
  {
    key: 'maxSuperAdmins',
    label: 'Super Admins',
    hint: 'Includes the primary Super Admin (the owner). 5 means the owner plus 4.',
    used: 'superAdmins',
  },
  {
    key: 'maxAdmins',
    label: 'Admins (moderators)',
    hint: 'Members with the Admin role who are not Super Admins.',
    used: 'admins',
  },
  { key: 'maxMembers', label: 'Members', hint: 'Everyone except guests.', used: 'members' },
  {
    key: 'maxIntegrations',
    label: 'Integrations switched on',
    hint: 'How many integrations can be on at the same time.',
    used: 'integrations',
  },
];

/**
 * Console → organization → Features & limits: what this super workspace may have.
 * Empty box = no limit. Saved limits apply at once everywhere (docs/workspace-admins.md).
 */
export function WorkspaceLimitsCard({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [usage, setUsage] = React.useState<WorkspaceUsage | null>(null);
  const [draft, setDraft] = React.useState<WorkspaceLimits | null>(null);
  const [saved, setSaved] = React.useState<WorkspaceLimits | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    api
      .orgLimits(tenantId)
      .then((r) => {
        setUsage(r.usage);
        setSaved(r.limits);
        setDraft(r.limits);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], (t) => (!t || t === tenantId ? load() : undefined));

  if (!draft || !usage)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading limits" />
    );

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const setNum = (k: NumKey, v: string) =>
    setDraft({
      ...draft,
      [k]:
        v.trim() === ''
          ? null
          : Math.max(k === 'maxSuperAdmins' ? 1 : 0, Math.floor(Number(v) || 0)),
    });
  const allowed = draft.allowedIntegrations;
  const granted = draft.grantedIntegrations ?? [];
  const isOn = (id: string) =>
    (allowed === null || allowed.includes(id)) && (!isOffByDefault(id) || granted.includes(id));
  const toggleIntegration = (id: string) => {
    // Off by default (SampForce): hidden in the workspace until switched on here.
    if (isOffByDefault(id)) {
      const on = granted.includes(id);
      setDraft({
        ...draft,
        grantedIntegrations: on ? granted.filter((x) => x !== id) : [...granted, id],
        allowedIntegrations:
          !on && allowed !== null && !allowed.includes(id) ? [...allowed, id] : allowed,
      });
      return;
    }
    const all = INTEGRATION_CATALOG.map((e) => e.id);
    const cur = allowed ?? all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setDraft({ ...draft, allowedIntegrations: next.length === all.length ? null : next });
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await api.setOrgLimits(tenantId, draft);
      setSaved(r.limits);
      setDraft(r.limits);
      setUsage(r.usage);
      toast({
        title: 'Limits saved',
        description: 'They apply in this workspace now.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t save limits', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="workspace-limits"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent">
          <Gauge className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-label text-text">Workspace limits</h3>
          <p className="text-meta text-text-subtle">
            How many Super Admins, admins and members this workspace can have, and which
            integrations it can use. Leave a box empty for no limit.
          </p>
        </div>
        {canEdit ? (
          <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
            <Save /> {busy ? 'Saving…' : 'Save limits'}
          </Button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {NUMBERS.map((n) => {
          const limit = draft[n.key];
          const used = usage[n.used];
          const over = limit !== null && used > limit;
          return (
            <Field key={n.key} label={n.label} htmlFor={`wl-${n.key}`} hint={n.hint}>
              <div className="flex items-center gap-2">
                <Input
                  id={`wl-${n.key}`}
                  type="number"
                  min={n.key === 'maxSuperAdmins' ? 1 : 0}
                  placeholder="No limit"
                  disabled={!canEdit}
                  value={limit ?? ''}
                  onChange={(e) => setNum(n.key, e.target.value)}
                  className="w-32"
                />
                <Badge tone={over ? 'warning' : 'neutral'}>
                  {used} in use{limit !== null ? ` of ${limit}` : ''}
                </Badge>
              </div>
            </Field>
          );
        })}
      </div>

      <label className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-surface-raised p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
          disabled={!canEdit}
          checked={draft.allowDelegation}
          onChange={(e) => setDraft({ ...draft, allowDelegation: e.target.checked })}
        />
        <span>
          <span className="block text-label text-text">
            The Super Admin can make other Super Admins
          </span>
          <span className="block text-meta text-text-subtle">
            Off = only the owner has admin powers. Turning it off pauses every delegated Super Admin
            straight away.
          </span>
        </span>
      </label>

      <label className="mt-2 flex items-start gap-3 rounded-lg border border-border bg-surface-raised p-3">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
          disabled={!canEdit || !draft.allowDelegation}
          checked={draft.allowDelegation && draft.allowFullDelegation !== false}
          onChange={(e) => setDraft({ ...draft, allowFullDelegation: e.target.checked })}
          data-testid="allow-full-delegation"
        />
        <span>
          <span className="block text-label text-text">
            Super Admins can get full access (same rights as the owner)
          </span>
          <span className="block text-meta text-text-subtle">
            Off = the owner can only give chosen powers (custom access). Super Admins who have full
            access pause until this is on again. They never get console rights either way.
          </span>
        </span>
      </label>

      <div className="mt-4">
        <p className="text-label text-text">Integrations this workspace can use</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {INTEGRATION_CATALOG.map((e) => {
            const on = isOn(e.id);
            return (
              <button
                key={e.id}
                type="button"
                disabled={!canEdit}
                aria-pressed={on}
                data-testid={`limit-int-${e.id}`}
                title={
                  isOffByDefault(e.id)
                    ? on
                      ? 'Turned on for this workspace. Its admins choose who gets it.'
                      : 'Off by default: hidden in this workspace until you turn it on.'
                    : undefined
                }
                onClick={() => toggleIntegration(e.id)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors',
                  on
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted line-through',
                )}
              >
                <SampAppLogo app={e.name} size={18} entrance={false} still={!on} decorative />
                {e.name}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-meta text-text-subtle">
          {allowed === null
            ? 'All integrations allowed, except those off by default.'
            : `${INTEGRATION_CATALOG.filter((e) => isOn(e.id)).length} of ${INTEGRATION_CATALOG.length} allowed. Others show as locked in the workspace.`}
        </p>
        <p className="mt-1 text-meta text-text-subtle">
          SampForce is off by default: the workspace doesn’t see it until you turn it on here, and
          then only the people its owner or admins choose get it.
        </p>
        {canEdit && JSON.stringify(draft) !== JSON.stringify(DEFAULT_WORKSPACE_LIMITS) ? (
          <Button
            size="sm"
            variant="link"
            className="mt-1 px-0"
            onClick={() => setDraft({ ...DEFAULT_WORKSPACE_LIMITS })}
          >
            Remove all limits
          </Button>
        ) : null}
      </div>
    </section>
  );
}
