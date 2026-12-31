'use client';
import * as React from 'react';
import { Gauge, PackagePlus, Save, ShieldAlert, Sparkles } from 'lucide-react';
import {
  FEATURE_CATEGORY_INFO,
  type AccountEntitlements,
  type AddOn,
  type AllocationHistoryEntry,
  type CatalogueFeature,
  type EffectiveFeature,
} from '@sampledge/contracts';
import { Badge, Button, StateView, useToast } from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';
import { RulesBoard, cleanDraft, type RulesDraft } from './rule-editor';
import { UsageMeter } from './usage';
import { AllocationBoard } from './allocation-board';
import { AllocationHistoryList } from './allocation-history';

/**
 * One workspace's (or one person's) features in the SampConnect Console: its plan and
 * add-ons, live usage against every limit, the owner's restrictions, and SampConnect's own
 * override (grant more than the plan, or take something away, for this account only).
 */
export function AccountFeatures({
  tenantId,
  userId = null,
  canEdit,
}: {
  tenantId: string;
  userId?: string | null;
  canEdit: boolean;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [d, setD] = React.useState<AccountEntitlements | null>(null);
  const [features, setFeatures] = React.useState<CatalogueFeature[]>([]);
  const [addOns, setAddOns] = React.useState<AddOn[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<RulesDraft>({});
  const [note, setNote] = React.useState('');
  const [history, setHistory] = React.useState<AllocationHistoryEntry[]>([]);
  const [version, setVersion] = React.useState(0);
  const loadHistory = React.useCallback(
    (before: string | null) => api.orgHistory(tenantId, before),
    [api, tenantId],
  );
  const load = React.useCallback(() => {
    Promise.all([
      userId ? api.person(tenantId, userId) : api.org(tenantId),
      api.features(),
      api.addOns(),
    ])
      .then(([x, f, a]) => {
        setD(x);
        setFeatures(f);
        setAddOns(a);
        setDraft(x.override?.rules ?? {});
        setNote(x.override?.note ?? '');
        setError(null);
        setVersion((v) => v + 1);
        if (!userId)
          api
            .orgHistory(tenantId)
            .then((h) => setHistory(h.entries))
            .catch(() => undefined);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, tenantId, userId]);
  React.useEffect(load, [load]);
  usePlatformChange(['entitlements', 'billing', 'orgs'], (t) =>
    !t || t === tenantId ? load() : undefined,
  );

  if (!d)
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
      <StateView state="loading" title="Loading features" />
    );
  const label = (k: string) => features.find((f) => f.key === k)?.label ?? k;
  const metered = Object.values(d.effective).filter((e) => e.limits.length);
  const blocked = Object.values(d.effective).filter((e) => e.access !== 'on');
  const dirty =
    JSON.stringify(cleanDraft(draft, 'override')) !==
      JSON.stringify(cleanDraft(d.override?.rules ?? {}, 'override')) ||
    note !== (d.override?.note ?? '');
  const mine = addOns.filter((a) => a.audience === d.audience && a.active);
  const toggleAddOn = async (id: string, on: boolean) => {
    const next = on
      ? [
          ...d.addOns.map((a) => ({ addOnId: a.addOnId, quantity: a.quantity })),
          { addOnId: id, quantity: 1 },
        ]
      : d.addOns
          .filter((a) => a.addOnId !== id)
          .map((a) => ({ addOnId: a.addOnId, quantity: a.quantity }));
    try {
      setD(
        userId
          ? await api.setPersonAddOns(tenantId, userId, next)
          : await api.setOrgAddOns(tenantId, next),
      );
      toast({ title: on ? 'Add-on given' : 'Add-on removed', tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <div className="flex flex-col gap-4" data-testid="account-features">
      <div className="grid gap-3 md:grid-cols-3">
        <Tile
          icon={Sparkles}
          color="#10b981"
          label="Plan"
          value={d.plan?.name ?? 'No plan (everything on)'}
          note={
            d.source === 'default'
              ? 'The default plan'
              : d.source === 'none'
                ? 'Nothing is limited'
                : d.audience === 'workspace'
                  ? 'Applies to every member'
                  : 'Personal plan'
          }
        />
        <Tile
          icon={Gauge}
          color="#0ea5e9"
          label="Limited features"
          value={`${metered.length}`}
          note={`${metered.filter((m) => m.warning).length} at 80% or more`}
        />
        <Tile
          icon={ShieldAlert}
          color="#f59e0b"
          label="Locked or off"
          value={`${blocked.length}`}
          note={`${d.restrictions.length} owner rule${d.restrictions.length === 1 ? '' : 's'}`}
        />
      </div>

      {metered.length ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 text-label text-text">Usage this period</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {metered.map((e) => (
              <UsageRow
                key={e.key}
                e={e}
                label={label(e.key)}
                feature={features.find((f) => f.key === e.key)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {!userId || mine.length ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-2 flex items-center gap-2 text-label text-text">
            <PackagePlus className="size-4 text-accent" /> Add-ons
          </h3>
          {mine.length ? (
            <div className="flex flex-wrap gap-2">
              {mine.map((a) => {
                const on = d.addOns.some((x) => x.addOnId === a.addOnId);
                return (
                  <label
                    key={a.addOnId}
                    className="flex h-9 items-center gap-2 rounded-full border border-border px-3 text-label text-text"
                  >
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={!canEdit}
                      onChange={(e) => toggleAddOn(a.addOnId, e.target.checked)}
                    />
                    {a.name}
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-meta text-text-subtle">
              No add-ons in the catalogue yet (Plans → Add-ons).
            </p>
          )}
        </section>
      ) : null}

      {!userId ? (
        <AllocationBoard
          features={features}
          effective={d.effective}
          restrictions={d.restrictions}
          draft={draft}
          onDraft={setDraft}
          history={history}
          canEdit={canEdit}
        />
      ) : null}

      {d.restrictions.length ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-2 text-label text-text">How the workspace shares its features</h3>
          <p className="mb-2 text-meta text-text-subtle">
            Set by the workspace for its roles, groups and people. It can never go beyond what you
            allocate here.
          </p>
          <ul className="flex flex-col gap-1 text-meta text-text-muted">
            {d.restrictions.map((r) => (
              <li key={`${r.subject}:${r.subjectId}`}>
                <b className="text-text">
                  {r.subject === 'role'
                    ? `Everyone with the ${r.subjectId} role`
                    : r.subject === 'group'
                      ? `Group ${r.subjectName ?? ''}`
                      : (r.subjectName ?? 'One member')}
                </b>
                :{' '}
                {Object.entries(r.rules)
                  .map(([k, x]) => `${label(k)} ${x.access === 'off' ? 'off' : 'allowed'}`)
                  .join(', ')}
                {r.updatedByName ? ` (by ${r.updatedByName})` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 flex-1 text-label text-text">
            {userId ? 'This person only' : 'This workspace only'}: changes on top of the plan
          </h3>
          {d.override ? (
            <Badge tone="accent">Custom rules · {Object.keys(d.override.rules).length}</Badge>
          ) : null}
        </div>
        <p className="mb-3 text-meta text-text-muted">
          Give more than the plan (a pilot, a deal) or take something away. Anything you set here
          replaces the plan’s rule for that feature.
        </p>
        <RulesBoard
          features={features}
          rules={draft}
          onChange={setDraft}
          audience={d.audience}
          mode="override"
          readOnly={!canEdit}
        />
        {canEdit && dirty ? (
          <div className="sticky bottom-3 mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-surface-raised/95 p-3 shadow-xl backdrop-blur">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder="Why (shown in the audit log)"
              className="h-9 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-label text-text outline-none focus:border-accent"
            />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(d.override?.rules ?? {});
                setNote(d.override?.note ?? '');
              }}
            >
              Discard
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  const rules = cleanDraft(draft, 'override');
                  setD(
                    userId
                      ? await api.setPerson(tenantId, userId, rules, note)
                      : await api.setOrg(tenantId, rules, note),
                  );
                  toast({ title: 'Saved. It applies now.', tone: 'success' });
                  if (!userId) {
                    setVersion((v) => v + 1);
                    api
                      .orgHistory(tenantId)
                      .then((h) => setHistory(h.entries))
                      .catch(() => undefined);
                  }
                } catch (e) {
                  toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
                }
              }}
            >
              <Save /> Save
            </Button>
          </div>
        ) : null}
      </section>

      {!userId ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-1 text-label text-text">Allocation history</h3>
          <p className="mb-3 text-meta text-text-subtle">
            Everything SampConnect allocated, every limit and admin change, and how the workspace
            shared its features, with the value before and after.
          </p>
          <AllocationHistoryList load={loadHistory} refreshKey={version} />
        </section>
      ) : null}
    </div>
  );
}

function Tile({
  icon: Icon,
  color,
  label,
  value,
  note,
}: {
  icon: typeof Gauge;
  color: string;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-surface p-4">
      <span
        aria-hidden
        className="absolute -right-6 -top-6 size-20 rounded-full opacity-20 blur-xl"
        style={{ background: color }}
      />
      <span className="flex items-center gap-2 text-meta text-text-subtle">
        <Icon className="size-4" style={{ color }} /> {label}
      </span>
      <span className="mt-1 block truncate text-h3 font-bold text-text">{value}</span>
      <span className="block text-meta text-text-muted">{note}</span>
    </div>
  );
}

function UsageRow({
  e,
  label,
  feature,
}: {
  e: EffectiveFeature;
  label: string;
  feature?: CatalogueFeature;
}) {
  const color = feature ? FEATURE_CATEGORY_INFO[feature.category].color : '#10b981';
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="mb-2 flex items-center gap-2 text-label text-text">
        <span className="size-2 rounded-full" style={{ background: color }} /> {label}
        {e.access !== 'on' ? (
          <Badge tone="warning">{e.access === 'locked' ? 'Locked' : 'Off'}</Badge>
        ) : null}
      </p>
      <div className="flex flex-col gap-2">
        {e.limits.map((l, i) => (
          <UsageMeter key={i} l={l} color={color} />
        ))}
      </div>
    </div>
  );
}
