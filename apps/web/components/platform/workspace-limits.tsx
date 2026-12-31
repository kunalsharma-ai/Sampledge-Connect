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

/**
 * Console → organization → Features & limits: the total number of users, whatever
 * their roles, and the integrations. Who has which role is up to the organization itself
 * (docs/hierarchy.md). Empty box = no limit; a change applies at once everywhere.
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
      <StateView state="loading" title="Loading limits" />
    );

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const setNum = (k: 'userCapacity' | 'maxIntegrations', v: string) =>
    setDraft({
      ...draft,
      [k]:
        v.trim() === '' ? null : Math.max(k === 'userCapacity' ? 1 : 0, Math.floor(Number(v) || 0)),
    });
  const c = usage.capacity;
  const total = draft.userCapacity;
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
          <h3 className="text-label text-text">Users and integrations</h3>
          <p className="text-meta text-text-subtle">
            How many people this organization can have in total, in any mix of Super Admins, admins
            and members. Its Super Admins decide who has which role.
          </p>
        </div>
        {canEdit ? (
          <Button size="sm" disabled={!dirty || busy} onClick={() => void save()}>
            <Save /> {busy ? 'Saving…' : 'Save limits'}
          </Button>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field
          label="Total users"
          htmlFor="wl-userCapacity"
          hint="Everyone active or invited takes one place. Inactive and archived people take none. Empty = what the plan includes."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="wl-userCapacity"
              type="number"
              min={1}
              placeholder={c.source === 'plan' && c.max !== null ? `Plan: ${c.max}` : 'No limit'}
              disabled={!canEdit}
              value={total ?? ''}
              onChange={(e) => setNum('userCapacity', e.target.value)}
              className="w-32"
            />
            <Badge tone={total !== null && c.used > total ? 'warning' : 'neutral'}>
              {c.used} in use{c.max !== null ? ` of ${c.max}` : ''}
              {c.invited ? ` · ${c.invited} invited` : ''}
            </Badge>
          </div>
        </Field>
        <Field
          label="Integrations switched on"
          htmlFor="wl-maxIntegrations"
          hint="How many can be on at the same time. Empty = no limit."
        >
          <div className="flex items-center gap-2">
            <Input
              id="wl-maxIntegrations"
              type="number"
              min={0}
              placeholder="No limit"
              disabled={!canEdit}
              value={draft.maxIntegrations ?? ''}
              onChange={(e) => setNum('maxIntegrations', e.target.value)}
              className="w-32"
            />
            <Badge
              tone={
                draft.maxIntegrations !== null && usage.integrations > draft.maxIntegrations
                  ? 'warning'
                  : 'neutral'
              }
            >
              {usage.integrations} in use
            </Badge>
          </div>
        </Field>
      </div>
      {total !== null && c.used > total ? (
        <p role="status" className="mt-2 text-meta text-warning">
          {c.used} people are using it now. Nobody is removed; no one can be added until fewer than{' '}
          {total} places are in use.
        </p>
      ) : null}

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
