'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  EyeOff,
  OctagonX,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  FEATURE_MODULES,
  FEATURE_ROLLOUTS,
  FEATURE_ROLLOUT_INFO,
  featureModuleLabel,
  type FeatureAccess,
  type FeatureBulkRequest,
  type FeatureControlRow,
  type FeatureControlView,
  type FeatureModule,
  type FeatureRollout,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn, useToast } from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';
import { DraftNotice, useDraft } from './draft';
import { AddFeatureDialog } from './feature-catalogue';
import { FeatureBulkDialog } from './feature-bulk-dialog';
import { FeatureDetailDialog } from './feature-detail-dialog';
import { ConfirmDialog } from '../platform/confirm-dialog';

type StatusFilter =
  'all' | 'live' | 'beta' | 'locked' | 'off' | 'hidden' | 'mandatory' | 'different';
type Sort = 'module' | 'name' | 'usage' | 'clients' | 'changed';

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'Any status' },
  { id: 'live', label: 'Live' },
  { id: 'beta', label: 'Beta' },
  { id: 'locked', label: 'Locked everywhere' },
  { id: 'off', label: 'Off everywhere' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'mandatory', label: 'Mandatory' },
  { id: 'different', label: 'Differs between clients' },
];

const differs = (f: FeatureControlRow) =>
  [f.clients.on + f.clients.limited, f.clients.locked, f.clients.off].filter((n) => n > 0).length >
    1 || f.clients.custom > 0;
const matches = (f: FeatureControlRow, s: StatusFilter) =>
  s === 'all' ||
  (s === 'hidden'
    ? f.hidden
    : s === 'mandatory'
      ? f.mandatory
      : s === 'different'
        ? differs(f)
        : f.rollout === s);

export const ACCESS_LABEL: Record<FeatureAccess, string> = {
  on: 'On',
  locked: 'Locked',
  off: 'Off',
};
export const accessTone = (a: FeatureAccess) =>
  a === 'on' ? ('success' as const) : a === 'locked' ? ('warning' as const) : ('danger' as const);
export const rolloutTone = (r: FeatureRollout) =>
  r === 'live'
    ? ('success' as const)
    : r === 'beta'
      ? ('accent' as const)
      : r === 'locked'
        ? ('warning' as const)
        : ('danger' as const);
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const selectClass =
  'h-10 min-w-0 rounded-md border border-border bg-surface px-3 text-label text-text outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60';

/**
 * Feature Management (docs/feature-control.md): every feature with its module, status, clients,
 * plans, usage, permissions and last change. Search, filter and sort, change many at once for
 * everyone, for plans or for clients, or open one to change everything about it. Changes reach
 * every workspace on web and phone straight away.
 */
export function FeatureControl({
  canEdit,
  onOpenDraft,
}: {
  canEdit: boolean;
  onOpenDraft?: () => void;
}) {
  const drafted = useDraft(canEdit);
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<FeatureControlView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [module, setModule] = React.useState<FeatureModule | 'all'>('all');
  const [status, setStatus] = React.useState<StatusFilter>('all');
  const [plan, setPlan] = React.useState('all');
  const [sort, setSort] = React.useState<{ by: Sort; down: boolean }>({
    by: 'module',
    down: false,
  });
  const [picked, setPicked] = React.useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = React.useState<string | null>(null);
  const [bulk, setBulk] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  /** The features the emergency switch is asked for, and which way. */
  const [emergency, setEmergency] = React.useState<{ keys: string[]; off: boolean } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    api
      .control()
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['entitlements', 'billing'], () => load());

  const order = React.useMemo(
    () => new Map(view?.features.map((f, i) => [f.key, i]) ?? []),
    [view],
  );
  const shown = React.useMemo(() => {
    const words = q.trim().toLowerCase();
    const place = (f: FeatureControlRow) =>
      FEATURE_MODULES.findIndex((m) => m.id === f.module) * 10_000 + (order.get(f.key) ?? 0);
    const value: Record<Sort, (f: FeatureControlRow) => number | string> = {
      module: place,
      name: (f) => f.label.toLowerCase(),
      usage: (f) => f.people30Days,
      clients: (f) => f.clients.on + f.clients.limited,
      changed: (f) => f.lastChange?.at ?? '',
    };
    const by = value[sort.by];
    return (view?.features ?? [])
      .filter(
        (f) =>
          (module === 'all' || f.module === module) &&
          matches(f, status) &&
          (plan === 'all' || f.plans.some((p) => p.planId === plan)) &&
          (!words ||
            `${f.label} ${f.builtInLabel ?? ''} ${f.key} ${f.description} ${featureModuleLabel(f.module)}`
              .toLowerCase()
              .includes(words)),
      )
      .sort((a, b) => {
        const [x, y] = [by(a), by(b)];
        const n = x < y ? -1 : x > y ? 1 : place(a) - place(b);
        return sort.down ? -n : n;
      });
  }, [view, q, module, status, plan, sort, order]);

  const run = async (body: FeatureBulkRequest, done: string): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await api.controlBulk(body);
      setView(r.view);
      toast(
        r.changed
          ? {
              title: done,
              description: 'It applies on web and phone straight away.',
              tone: 'success',
            }
          : { title: 'Nothing to change', description: 'It was already set that way.' },
      );
      return true;
    } catch (e) {
      toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!view)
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

  const stopped = view.features.filter((f) => f.emergency);
  const filtered = !!q || module !== 'all' || status !== 'all' || plan !== 'all';
  // Moving features works on one whole module in its own order.
  const canMove = canEdit && module !== 'all' && status === 'all' && plan === 'all' && !q;
  const movable = canMove && sort.by === 'module' && !sort.down;
  const move = async (i: number, by: -1 | 1) => {
    const keys = shown.map((f) => f.key);
    [keys[i], keys[i + by]] = [keys[i + by]!, keys[i]!];
    setBusy(true);
    try {
      setView(await api.controlOrder(keys));
    } catch (e) {
      toast({ title: 'That didn’t move', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const toggle = (key: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(key)) n.add(key);
      return n;
    });
  const allPicked = shown.length > 0 && shown.every((f) => picked.has(f.key));
  const named = (keys: string[]) =>
    keys.length === 1
      ? (view.features.find((f) => f.key === keys[0])?.label ?? 'this feature')
      : `${keys.length} features`;
  const stats: { label: string; value: number; filter: StatusFilter }[] = [
    {
      label: 'Live',
      value: view.features.filter((f) => f.rollout === 'live').length,
      filter: 'live',
    },
    {
      label: 'Beta',
      value: view.features.filter((f) => f.rollout === 'beta').length,
      filter: 'beta',
    },
    {
      label: 'Locked everywhere',
      value: view.features.filter((f) => f.rollout === 'locked').length,
      filter: 'locked',
    },
    {
      label: 'Off everywhere',
      value: view.features.filter((f) => f.rollout === 'off').length,
      filter: 'off',
    },
    { label: 'Hidden', value: view.features.filter((f) => f.hidden).length, filter: 'hidden' },
    {
      label: 'Differ between clients',
      value: view.features.filter(differs).length,
      filter: 'different',
    },
  ];
  const head = (by: Sort, label: string, className?: string) => (
    <th
      className={cn('px-3 py-3 font-medium', className)}
      aria-sort={sort.by === by ? (sort.down ? 'descending' : 'ascending') : 'none'}
    >
      <button
        type="button"
        className={cn(
          'inline-flex items-center gap-1 rounded-sm hover:text-text',
          sort.by === by && 'text-text',
        )}
        onClick={() =>
          setSort((s) =>
            s.by === by
              ? { by, down: !s.down }
              : { by, down: by === 'usage' || by === 'clients' || by === 'changed' },
          )
        }
      >
        {label}
        {sort.by !== by ? (
          <ArrowUpDown className="size-3 opacity-50" aria-hidden />
        ) : sort.down ? (
          <ArrowDown className="size-3" aria-hidden />
        ) : (
          <ArrowUp className="size-3" aria-hidden />
        )}
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-4 pb-20" data-testid="feature-control">
      <p className="max-w-3xl text-label font-normal text-text-muted">
        Every feature of SampConnect in one place. Change it for everyone, for a plan or for one
        client. This controls what the product offers. It never opens anyone’s messages, notes or
        files.
      </p>

      {stopped.length ? (
        <section
          className="rounded-xl border border-danger/40 bg-danger/10 p-4"
          data-testid="emergency-off"
        >
          <h3 className="flex items-center gap-2 text-label text-text">
            <OctagonX className="size-4 text-danger" aria-hidden /> Switched off for everyone
          </h3>
          <ul className="mt-2 divide-y divide-danger/20">
            {stopped.map((f) => (
              <li key={f.key} className="flex flex-wrap items-center gap-3 py-2 text-meta">
                <span className="min-w-0 flex-1 text-text">
                  <b>{f.label}</b> since {new Date(f.emergency!.at).toLocaleString()} by{' '}
                  {f.emergency!.byName}: “{f.emergency!.reason}”
                </span>
                {canEdit ? (
                  <Button
                    size="sm"
                    onClick={() => setEmergency({ keys: [f.key], off: false })}
                    data-testid={`switch-on-${f.key}`}
                  >
                    Switch back on
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {stats.map((s) => {
          const active = s.filter !== 'all' && status === s.filter;
          return (
            <button
              key={s.label}
              type="button"
              aria-pressed={active}
              onClick={() => setStatus(active ? 'all' : s.filter)}
              className={cn(
                'rounded-xl border bg-surface p-3 text-left transition-colors hover:border-accent/50',
                active ? 'border-accent ring-1 ring-accent' : 'border-border',
              )}
            >
              <span className="block text-h2 font-extrabold tabular-nums text-text">{s.value}</span>
              <span className="block text-meta text-text-muted">{s.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 basis-60 items-center gap-2 rounded-md border border-border bg-surface px-3 focus-within:ring-2 focus-within:ring-accent">
          <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${view.features.length} features`}
            aria-label="Search features"
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
        <select
          aria-label="Module"
          value={module}
          onChange={(e) => setModule(e.target.value as FeatureModule | 'all')}
          className={selectClass}
        >
          <option value="all">All modules</option>
          {FEATURE_MODULES.map((m) => {
            const n = view.features.filter((f) => f.module === m.id).length;
            return n ? (
              <option key={m.id} value={m.id}>
                {m.label} ({n})
              </option>
            ) : null;
          })}
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          className={selectClass}
        >
          {STATUS_FILTERS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {view.plans.length ? (
          <select
            aria-label="Plan"
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className={selectClass}
          >
            <option value="all">Any plan</option>
            {view.plans.map((p) => (
              <option key={p.planId} value={p.planId}>
                Set in {p.name}
              </option>
            ))}
          </select>
        ) : null}
        {filtered ? (
          <Button
            variant="ghost"
            onClick={() => {
              setQ('');
              setModule('all');
              setStatus('all');
              setPlan('all');
            }}
          >
            <X /> Clear
          </Button>
        ) : null}
        {canEdit ? (
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add a feature
          </Button>
        ) : null}
      </div>
      <DraftNotice
        items={drafted.items.filter((i) => i.part === 'features')}
        onOpen={onOpenDraft}
      />
      <p className="text-meta text-text-subtle" aria-live="polite">
        {shown.length === view.features.length
          ? `${shown.length} features`
          : `${shown.length} of ${view.features.length} features`}
        {canMove ? '. Use the arrows to change their order in this module.' : ''}
      </p>

      {shown.length ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[980px] border-collapse text-meta">
            <thead>
              <tr className="text-left text-text-subtle">
                {canEdit ? (
                  <th className="w-10 py-3 pl-4">
                    <input
                      type="checkbox"
                      aria-label="Select every feature shown"
                      checked={allPicked}
                      onChange={() =>
                        setPicked(allPicked ? new Set() : new Set(shown.map((f) => f.key)))
                      }
                    />
                  </th>
                ) : null}
                {head('name', 'Feature')}
                {head('module', 'Module')}
                <th className="px-3 py-3 font-medium">Status</th>
                {head('clients', 'Clients')}
                <th className="px-3 py-3 font-medium">Plans</th>
                {head('usage', 'Used, 30 days')}
                {head('changed', 'Last changed')}
                <th className="w-20" />
              </tr>
            </thead>
            <tbody>
              {shown.map((f, i) => (
                <tr
                  key={f.key}
                  data-feature={f.key}
                  className={cn(
                    'border-t border-border align-top',
                    picked.has(f.key) ? 'bg-accent-soft/60' : 'hover:bg-surface-raised/40',
                  )}
                >
                  {canEdit ? (
                    <td className="py-3 pl-4">
                      <input
                        type="checkbox"
                        aria-label={`Select ${f.label}`}
                        checked={picked.has(f.key)}
                        onChange={() => toggle(f.key)}
                      />
                    </td>
                  ) : null}
                  <td className="max-w-[340px] px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setOpen(f.key)}
                      className="mr-2 rounded-sm text-left text-label text-text hover:underline"
                    >
                      {f.label}
                    </button>
                    <span className="inline-flex flex-wrap gap-1 align-middle">
                      {f.hidden ? (
                        <Badge tone="neutral">
                          <EyeOff className="size-3" aria-hidden /> Hidden
                        </Badge>
                      ) : null}
                      {f.mandatory ? (
                        <Badge tone="accent">
                          <Lock className="size-3" aria-hidden /> Mandatory
                        </Badge>
                      ) : null}
                      {f.emergency ? <Badge tone="danger">Switched off now</Badge> : null}
                      {f.archived ? <Badge tone="warning">Archived</Badge> : null}
                    </span>
                    <span className="mt-0.5 block text-text-subtle">{f.description}</span>
                  </td>
                  <td className="px-3 py-3 text-text-muted">{featureModuleLabel(f.module)}</td>
                  <td className="px-3 py-2">
                    {canEdit ? (
                      <select
                        value={f.rollout}
                        disabled={busy || f.archived}
                        aria-label={`${f.label} status`}
                        title={FEATURE_ROLLOUT_INFO[f.rollout].hint}
                        onChange={(e) => {
                          const rollout = e.target.value as FeatureRollout;
                          void run(
                            { keys: [f.key], target: { kind: 'everyone' }, rollout },
                            `${f.label}: ${FEATURE_ROLLOUT_INFO[rollout].label.toLowerCase()}`,
                          );
                        }}
                        className={cn(
                          'h-8 rounded-md border bg-surface px-2 text-meta outline-none focus-visible:ring-2 focus-visible:ring-accent',
                          f.rollout === 'live'
                            ? 'border-success/40 text-success'
                            : f.rollout === 'beta'
                              ? 'border-accent-2/40 text-accent-2'
                              : f.rollout === 'locked'
                                ? 'border-warning/40 text-warning'
                                : 'border-danger/40 text-danger',
                        )}
                      >
                        {FEATURE_ROLLOUTS.map((r) => (
                          <option key={r} value={r}>
                            {FEATURE_ROLLOUT_INFO[r].label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge tone={rolloutTone(f.rollout)}>
                        {FEATURE_ROLLOUT_INFO[f.rollout].label}
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <ClientCounts f={f} />
                  </td>
                  <td className="max-w-[180px] px-3 py-2.5">
                    <PlanBadges f={f} />
                  </td>
                  <td className="px-3 py-3 tabular-nums text-text">
                    {f.enforcement === 'server' ? (
                      <>
                        {f.people30Days.toLocaleString()}{' '}
                        {f.people30Days === 1 ? 'person' : 'people'}
                        <span className="block text-text-subtle">
                          {f.uses30Days.toLocaleString()} {f.uses30Days === 1 ? 'time' : 'times'}
                        </span>
                      </>
                    ) : (
                      <span className="text-text-subtle">Not counted</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-text">
                    {f.lastChange ? (
                      <>
                        {shortDate(f.lastChange.at)}
                        <span className="block text-text-subtle">
                          {f.lastChange.byName ?? 'Console Admin'}
                        </span>
                      </>
                    ) : (
                      <span className="text-text-subtle">Never</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="flex justify-end gap-0.5">
                      {movable ? (
                        <>
                          <IconButton
                            label={`Move ${f.label} up`}
                            disabled={busy || i === 0}
                            onClick={() => void move(i, -1)}
                          >
                            <ArrowUp className="size-4" />
                          </IconButton>
                          <IconButton
                            label={`Move ${f.label} down`}
                            disabled={busy || i === shown.length - 1}
                            onClick={() => void move(i, 1)}
                          >
                            <ArrowDown className="size-4" />
                          </IconButton>
                        </>
                      ) : null}
                      {canEdit && !f.emergency && !f.archived ? (
                        <IconButton
                          label={`Switch ${f.label} off for everyone now`}
                          onClick={() => setEmergency({ keys: [f.key], off: true })}
                        >
                          <OctagonX className="size-4" />
                        </IconButton>
                      ) : null}
                      <IconButton
                        label={canEdit ? `Edit ${f.label}` : `Open ${f.label}`}
                        onClick={() => setOpen(f.key)}
                      >
                        <Pencil className="size-4" />
                      </IconButton>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <StateView
          state="empty"
          title="No features match"
          description="Try another word or clear the filters."
        />
      )}

      {canEdit && picked.size ? (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-surface-raised px-4 py-3 shadow-lg">
          <span className="min-w-0 flex-1 text-label text-text">
            {picked.size} feature{picked.size === 1 ? '' : 's'} selected
          </span>
          <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setEmergency({ keys: [...picked], off: true })}
          >
            <OctagonX /> Switch off for everyone now
          </Button>
          <Button size="sm" onClick={() => setBulk(true)}>
            <SlidersHorizontal /> Change them together
          </Button>
        </div>
      ) : null}

      <FeatureBulkDialog
        open={bulk}
        features={view.features.filter((f) => picked.has(f.key))}
        view={view}
        busy={busy}
        onClose={() => setBulk(false)}
        onDrafted={() => {
          drafted.load();
          setBulk(false);
          setPicked(new Set());
        }}
        onApply={async (body, done) => {
          if (!(await run(body, done))) return;
          setBulk(false);
          setPicked(new Set());
        }}
      />
      <FeatureDetailDialog
        featureKey={open}
        view={view}
        canEdit={canEdit}
        busy={busy}
        onClose={() => setOpen(null)}
        onRun={run}
        onSaved={load}
      />
      {emergency ? (
        <ConfirmDialog
          title={
            emergency.off
              ? `Switch ${named(emergency.keys)} off for everyone?`
              : `Switch ${named(emergency.keys)} back on?`
          }
          what={
            emergency.off
              ? 'It stops at once in every organization, on web, phone and desktop. Nothing anyone saved is deleted, and your settings for plans and clients are kept.'
              : 'Every organization gets back exactly what it had before.'
          }
          action={emergency.off ? 'Switch off now' : 'Switch back on'}
          danger={emergency.off}
          onClose={() => setEmergency(null)}
          onConfirm={async (reason) => {
            setView(await api.emergency({ ...emergency, reason }));
            setPicked(new Set());
            toast({
              title: emergency.off ? 'Switched off for everyone' : 'Switched back on',
              tone: 'success',
            });
          }}
        />
      ) : null}
      <AddFeatureDialog open={adding} onClose={() => setAdding(false)} onAdded={load} />
    </div>
  );
}

function IconButton({
  label,
  children,
  ...rest
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-8 place-items-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text disabled:opacity-30"
      {...rest}
    >
      {children}
    </button>
  );
}

/** How many clients have it, and how many are different. */
function ClientCounts({ f }: { f: FeatureControlRow }) {
  if (!f.audiences.includes('workspace'))
    return <span className="text-text-subtle">Personal accounts</span>;
  const c = f.clients;
  const have = c.on + c.limited;
  const total = have + c.locked + c.off;
  return (
    <span className="block">
      <span className="flex items-center gap-1 text-text">
        <Check className="size-3.5 text-success" aria-hidden />
        {have === total ? `All ${total}` : `${have} of ${total}`}
      </span>
      <span className="block text-text-subtle">
        {[
          c.limited && `${c.limited} with limits`,
          c.locked && `${c.locked} locked`,
          c.off && `${c.off} off`,
          f.narrowedIn && `${f.narrowedIn} narrowed inside`,
        ]
          .filter(Boolean)
          .join(', ')}
      </span>
    </span>
  );
}

function PlanBadges({ f }: { f: FeatureControlRow }) {
  if (!f.plans.length)
    return (
      <span className="text-text-subtle">
        {f.defaultAccess === 'on'
          ? 'On in every plan'
          : `${ACCESS_LABEL[f.defaultAccess]} in every plan`}
      </span>
    );
  return (
    <span className="flex flex-wrap gap-1">
      {f.plans.slice(0, 3).map((p) => (
        <Badge
          key={p.planId}
          tone={accessTone(p.access)}
          title={`${p.name}: ${ACCESS_LABEL[p.access]}${p.limits ? `, ${p.limits} limit${p.limits === 1 ? '' : 's'}` : ''}`}
        >
          {p.name}
          {p.limits ? <ShieldCheck className="size-3" aria-label="with limits" /> : null}
        </Badge>
      ))}
      {f.plans.length > 3 ? <Badge tone="neutral">+{f.plans.length - 3}</Badge> : null}
    </span>
  );
}
