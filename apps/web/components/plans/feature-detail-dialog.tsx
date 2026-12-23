'use client';
import * as React from 'react';
import { Archive, ArchiveRestore, ArrowRight, Save, Trash2 } from 'lucide-react';
import {
  FEATURE_ROLLOUTS,
  FEATURE_ROLLOUT_INFO,
  featureModuleLabel,
  type CatalogueFeature,
  type FeatureAccess,
  type FeatureBulkRequest,
  type FeatureClientRow,
  type FeatureControlDetail,
  type FeatureControlRow,
  type FeatureControlView,
  type FeatureRollout,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { errorText } from '../platform/api';
import { useEntitlementsApi } from './api';
import { ACCESS_LABEL, accessTone, selectClass } from './feature-control';

type Tab = 'settings' | 'clients' | 'plans' | 'history';
type Run = (body: FeatureBulkRequest, done: string) => Promise<boolean>;

const FROM: Record<FeatureClientRow['from'], string> = {
  everywhere: 'Set for everyone',
  client: 'Set for this client',
  'add-on': 'From an add-on',
  plan: 'From its plan',
  default: 'The usual setting',
  dependency: 'Needs another feature that is off',
};
const SCOPE = { feature: 'Everyone', plan: 'Plan', client: 'Client', person: 'Person' } as const;

/** Everything about one feature: its settings, who gets it, and who changed what. */
export function FeatureDetailDialog({
  featureKey,
  view,
  canEdit,
  busy,
  onClose,
  onRun,
  onSaved,
}: {
  featureKey: string | null;
  view: FeatureControlView;
  canEdit: boolean;
  busy: boolean;
  onClose: () => void;
  onRun: Run;
  onSaved: () => void;
}) {
  const api = useEntitlementsApi();
  const [tab, setTab] = React.useState<Tab>('settings');
  const [detail, setDetail] = React.useState<FeatureControlDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setTab('settings');
    setDetail(null);
    setError(null);
  }, [featureKey]);
  // `view` changes after every save, here or by another admin.
  React.useEffect(() => {
    if (!featureKey) return;
    let gone = false;
    api
      .controlDetail(featureKey)
      .then((d) => (gone ? null : setDetail(d)))
      .catch((e) => (gone ? null : setError(errorText(e))));
    return () => {
      gone = true;
    };
  }, [api, featureKey, view]);

  const f = view.features.find((x) => x.key === featureKey);
  if (!featureKey || !f) return null;
  const tabs: { id: Tab; label: string }[] = [
    { id: 'settings', label: 'Settings' },
    ...(f.audiences.includes('workspace') ? [{ id: 'clients' as const, label: 'Clients' }] : []),
    ...(view.plans.length ? [{ id: 'plans' as const, label: 'Plans' }] : []),
    { id: 'history', label: 'History' },
  ];
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        title={f.label}
        description={`${featureModuleLabel(f.module)}. ${f.description}`}
        className="w-[min(760px,calc(100vw-2rem))]"
      >
        <div role="tablist" aria-label="Feature" className="mb-4 flex gap-1 border-b border-border">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-label',
                tab === t.id
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        {error ? (
          <StateView state="error" description={error} />
        ) : !detail ? (
          <StateView state="loading" title="Loading" />
        ) : tab === 'settings' ? (
          <Settings
            key={f.key}
            f={f}
            detail={detail}
            canEdit={canEdit}
            busy={busy}
            onRun={onRun}
            onSaved={onSaved}
            onClose={onClose}
          />
        ) : tab === 'clients' ? (
          <Clients f={f} rows={detail.clients} canEdit={canEdit} busy={busy} onRun={onRun} />
        ) : tab === 'plans' ? (
          <Plans f={f} view={view} canEdit={canEdit} busy={busy} onRun={onRun} />
        ) : (
          <History detail={detail} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Settings({
  f,
  detail,
  canEdit,
  busy,
  onRun,
  onSaved,
  onClose,
}: {
  f: FeatureControlRow;
  detail: FeatureControlDetail;
  canEdit: boolean;
  busy: boolean;
  onRun: Run;
  onSaved: () => void;
  onClose: () => void;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [label, setLabel] = React.useState(f.label);
  const [description, setDescription] = React.useState(f.description);
  const [saving, setSaving] = React.useState(false);
  const off = !canEdit || busy || saving;
  const changed = label.trim() !== f.label || description.trim() !== f.description;
  const forAll = (body: Partial<FeatureBulkRequest>, done: string) =>
    void onRun({ keys: [f.key], target: { kind: 'everyone' }, ...body }, done);

  const act = async (work: () => Promise<unknown>, title: string) => {
    setSaving(true);
    try {
      await work();
      toast({ title, tone: 'success' });
      onSaved();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
      return false;
    } finally {
      setSaving(false);
    }
  };
  /** The name and description are saved with the rest of the definition as it is now. */
  const saveText = () =>
    act(async () => {
      const now = (await api.features()).find((x: CatalogueFeature) => x.key === f.key)!;
      await api.updateFeature(f.key, {
        label: label.trim(),
        description: description.trim(),
        category: now.category,
        audiences: [...now.audiences],
        units: [...now.units],
        rollout: now.rollout,
        addOnPrice: now.addOnPrice,
        dependsOn: [...(now.dependsOn ?? [])],
      });
    }, 'Name and description saved');

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Name"
          htmlFor="fc-name"
          hint={
            f.builtInLabel && f.builtInLabel !== f.label
              ? `SampConnect’s own name: ${f.builtInLabel}`
              : 'Shown on plans and in the apps’ upgrade messages.'
          }
        >
          <Input
            id="fc-name"
            value={label}
            maxLength={80}
            disabled={off}
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
        <Field label="Description" htmlFor="fc-desc">
          <Textarea
            id="fc-desc"
            value={description}
            maxLength={240}
            rows={2}
            disabled={off}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
      </div>
      {changed ? (
        <Button
          size="sm"
          className="self-end"
          loading={saving}
          disabled={!label.trim()}
          onClick={() => void saveText()}
        >
          <Save /> Save name and description
        </Button>
      ) : null}

      <div className="divide-y divide-border rounded-xl border border-border">
        <Row label="Status" hint={FEATURE_ROLLOUT_INFO[f.rollout].hint}>
          <select
            aria-label="Status"
            value={f.rollout}
            disabled={off || f.archived}
            onChange={(e) => {
              const rollout = e.target.value as FeatureRollout;
              forAll(
                { rollout },
                `${f.label}: ${FEATURE_ROLLOUT_INFO[rollout].label.toLowerCase()}`,
              );
            }}
            className={selectClass}
          >
            {FEATURE_ROLLOUTS.map((r) => (
              <option key={r} value={r}>
                {FEATURE_ROLLOUT_INFO[r].label}
              </option>
            ))}
          </select>
        </Row>
        <Row
          label="When a plan doesn’t mention it"
          hint="What clients get unless their plan, an add-on or their own setting says otherwise."
        >
          <select
            aria-label="When a plan doesn’t mention it"
            value={f.defaultAccess}
            disabled={off}
            onChange={(e) =>
              forAll({ defaultAccess: e.target.value as FeatureAccess }, `${f.label} changed`)
            }
            className={selectClass}
          >
            {(['on', 'locked', 'off'] as const).map((a) => (
              <option key={a} value={a}>
                {ACCESS_LABEL[a]}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Show it in the apps" hint="Hidden features keep working but have no buttons.">
          <Switch
            checked={!f.hidden}
            disabled={off}
            label="Show it in the apps"
            onChange={(on) =>
              forAll({ hidden: !on }, on ? `${f.label} shown` : `${f.label} hidden`)
            }
          />
        </Row>
        <Row
          label="Mandatory"
          hint="Workspace owners can’t switch it off for their roles, groups or people."
        >
          <Switch
            checked={f.mandatory}
            disabled={off}
            label="Mandatory"
            onChange={(mandatory) => forAll({ mandatory }, `${f.label} changed`)}
          />
        </Row>
      </div>

      <dl className="grid gap-3 text-meta sm:grid-cols-2">
        <Fact label="How it is enforced">
          {f.enforcement === 'server'
            ? 'The server refuses it, so no app or direct request gets around it.'
            : 'The apps follow it. The server doesn’t hold a check for it yet.'}
        </Fact>
        <Fact label="Limits, choices and one person">
          Set in Plans & billing, or on the client under Features & limits.
        </Fact>
        {detail.dependsOn.length ? (
          <Fact label="Needs">{detail.dependsOn.map((d) => d.label).join(', ')}</Fact>
        ) : null}
        {detail.neededBy.length ? (
          <Fact label="Needed by">{detail.neededBy.map((d) => d.label).join(', ')}</Fact>
        ) : null}
      </dl>

      {!f.builtIn && canEdit ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {f.archived ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                disabled={off}
                onClick={() => void act(() => api.restoreFeature(f.key), `${f.label} restored`)}
              >
                <ArchiveRestore /> Restore
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={off}
                onClick={async () => {
                  if (
                    window.confirm(
                      `Delete ${f.label} permanently? Plans and add-ons stop mentioning it and it can’t be restored.`,
                    ) &&
                    (await act(() => api.removeFeature(f.key, true), `${f.label} deleted`))
                  )
                    onClose();
                }}
              >
                <Trash2 /> Delete permanently
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={off}
              onClick={() => void act(() => api.removeFeature(f.key), `${f.label} archived`)}
            >
              <Archive /> Remove (archive)
            </Button>
          )}
          <span className="text-meta text-text-subtle">
            An archived feature is off everywhere and keeps its plan rules until you restore it.
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1 basis-60">
        <span className="block text-label text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
      {children}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-text-subtle">{label}</dt>
      <dd className="text-text">{children}</dd>
    </div>
  );
}

/** On, locked, off, or following whatever is above. */
function AccessSelect({
  label,
  value,
  follow,
  disabled,
  onChange,
}: {
  label: string;
  value: FeatureAccess | null;
  follow: string;
  disabled: boolean;
  onChange: (v: FeatureAccess | null) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? 'follow'}
      disabled={disabled}
      onChange={(e) =>
        onChange(e.target.value === 'follow' ? null : (e.target.value as FeatureAccess))
      }
      className={selectClass}
    >
      <option value="follow">{follow}</option>
      <option value="on">On</option>
      <option value="locked">Locked</option>
      <option value="off">Off</option>
    </select>
  );
}

function Clients({
  f,
  rows,
  canEdit,
  busy,
  onRun,
}: {
  f: FeatureControlRow;
  rows: FeatureClientRow[];
  canEdit: boolean;
  busy: boolean;
  onRun: Run;
}) {
  const [q, setQ] = React.useState('');
  const shown = rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));
  if (!rows.length)
    return (
      <StateView state="empty" title="No clients yet" description="Add one in Organizations." />
    );
  return (
    <div className="flex flex-col gap-3">
      {f.rollout === 'off' || f.rollout === 'locked' ? (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-meta text-text">
          It is {f.rollout} everywhere, so clients get it only once its status is Live again.
        </p>
      ) : null}
      {rows.length > 8 ? (
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${rows.length} clients`}
          aria-label="Search clients"
        />
      ) : null}
      <ul className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
        {shown.map((r) => (
          <li key={r.tenantId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate text-label text-text">{r.name}</span>
              <span className="block text-meta text-text-muted">
                {r.planName ?? 'No plan'} · {FROM[r.from]}
              </span>
            </span>
            <Badge tone={accessTone(r.access)}>
              {ACCESS_LABEL[r.access]}
              {r.limits ? `, ${r.limits} limit${r.limits === 1 ? '' : 's'}` : ''}
            </Badge>
            <AccessSelect
              label={`${f.label} for ${r.name}`}
              value={r.from === 'client' ? r.access : null}
              follow="Follow its plan"
              disabled={!canEdit || busy}
              onChange={(access) =>
                void onRun(
                  { keys: [f.key], target: { kind: 'clients', ids: [r.tenantId] }, access },
                  `${f.label} changed for ${r.name}`,
                )
              }
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Plans({
  f,
  view,
  canEdit,
  busy,
  onRun,
}: {
  f: FeatureControlRow;
  view: FeatureControlView;
  canEdit: boolean;
  busy: boolean;
  onRun: Run;
}) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {view.plans
        .filter((p) => f.audiences.includes(p.audience))
        .map((p) => {
          const rule = f.plans.find((x) => x.planId === p.planId);
          return (
            <li key={p.planId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block truncate text-label text-text">{p.name}</span>
                <span className="block text-meta text-text-muted">
                  {p.audience === 'personal'
                    ? 'Personal accounts'
                    : `${p.subscribers} client${p.subscribers === 1 ? '' : 's'}`}
                  {rule?.limits ? ` · ${rule.limits} limit${rule.limits === 1 ? '' : 's'}` : ''}
                </span>
              </span>
              <AccessSelect
                label={`${f.label} in ${p.name}`}
                value={rule?.access ?? null}
                follow={`Not mentioned (${ACCESS_LABEL[f.defaultAccess].toLowerCase()})`}
                disabled={!canEdit || busy}
                onChange={(access) =>
                  void onRun(
                    { keys: [f.key], target: { kind: 'plans', ids: [p.planId] }, access },
                    `${f.label} changed in ${p.name}`,
                  )
                }
              />
            </li>
          );
        })}
    </ul>
  );
}

function History({ detail }: { detail: FeatureControlDetail }) {
  if (!detail.history.length)
    return (
      <StateView
        state="empty"
        title="No changes yet"
        description="Every change to this feature shows here, with who made it and when."
      />
    );
  return (
    <ol className="max-h-[55vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
      {detail.history.map((h) => (
        <li key={h.id} className="px-4 py-3">
          <p className="flex flex-wrap items-center gap-2 text-label text-text">
            <Badge tone="neutral">{SCOPE[h.scope]}</Badge>
            {h.scopeName ?? 'Every client'}
          </p>
          {h.changes.map((c, i) => (
            <p
              key={i}
              className="mt-1 flex flex-wrap items-center gap-1.5 text-meta text-text-muted"
            >
              {c.field}: {c.before}
              <ArrowRight className="size-3" aria-label="to" />
              <span className="text-text">{c.after}</span>
            </p>
          ))}
          <p className="mt-1 text-meta text-text-subtle">
            {h.byName ?? 'Console admin'}, {new Date(h.at).toLocaleString()}
            {h.note ? `. ${h.note}` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}
