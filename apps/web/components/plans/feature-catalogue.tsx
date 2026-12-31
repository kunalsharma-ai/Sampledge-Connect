'use client';
import * as React from 'react';
import { Archive, ArchiveRestore, Plus, Search, Trash2, TrendingUp } from 'lucide-react';
import {
  FEATURE_CATEGORIES,
  FEATURE_CATEGORY_INFO,
  FEATURE_ROLLOUTS,
  FEATURE_ROLLOUT_INFO,
  LIMIT_UNITS,
  LIMIT_UNIT_LABELS,
  PLAN_AUDIENCES,
  PLAN_AUDIENCE_INFO,
  type CatalogueFeature,
  type FeatureCategory,
  type FeatureRollout,
  type LimitUnit,
  type PlanAudience,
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
  cn,
  useToast,
} from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';
import { CATEGORY_ICONS } from './rule-editor';

/**
 * Feature control centre: every SampConnect feature, by category, with its rollout (live,
 * beta or off everywhere), how plans treat it and how many people used it in 30 days.
 * Console Admins add their own features here as SampConnect grows.
 */
export function FeatureCatalogue({
  canEdit,
  only,
}: {
  canEdit: boolean;
  /** Show only these categories (a console section such as Communication or AI). */
  only?: FeatureCategory[];
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [list, setList] = React.useState<CatalogueFeature[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cat, setCat] = React.useState<FeatureCategory | 'all'>('all');
  const [q, setQ] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const load = React.useCallback(() => {
    api
      .features()
      .then((x) => {
        setList(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['entitlements', 'billing'], () => load());

  if (!list)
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

  const maxUsers = Math.max(1, ...list.map((f) => f.usersLast30Days));
  const cats = only?.length
    ? FEATURE_CATEGORIES.filter((c) => only.includes(c))
    : FEATURE_CATEGORIES;
  const shown = list.filter(
    (f) =>
      cats.includes(f.category) &&
      (cat === 'all' || f.category === cat) &&
      (!q || `${f.label} ${f.key} ${f.description}`.toLowerCase().includes(q.toLowerCase())),
  );
  const setRollout = async (f: CatalogueFeature, rollout: FeatureRollout) => {
    try {
      await api.updateFeature(f.key, {
        label: f.label,
        category: f.category,
        description: f.description,
        audiences: [...f.audiences],
        units: [...f.units],
        rollout,
        addOnPrice: f.addOnPrice,
        dependsOn: [...(f.dependsOn ?? [])],
      });
      toast({
        title:
          rollout === 'off'
            ? `${f.label} is off for everyone`
            : `${f.label} is ${FEATURE_ROLLOUT_INFO[rollout].label.toLowerCase()}`,
        tone: 'success',
      });
      load();
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="feature-catalogue">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {cats.map((c, i) => {
          const items = list.filter((f) => f.category === c);
          const Icon = CATEGORY_ICONS[c];
          const color = FEATURE_CATEGORY_INFO[c].color;
          const active = cat === c;
          return (
            <button
              key={c}
              onClick={() => setCat(active ? 'all' : c)}
              aria-pressed={active}
              className={cn(
                'group relative overflow-hidden rounded-xl border bg-surface p-3 text-left transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md',
                'animate-[sc-fade-in_var(--sc-duration-slow)_var(--sc-ease-standard)_both]',
                active ? 'border-transparent ring-2' : 'border-border',
              )}
              style={{
                animationDelay: `${i * 40}ms`,
                ...(active ? { ['--tw-ring-color' as string]: color } : {}),
              }}
            >
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-1 opacity-70"
                style={{ background: `linear-gradient(90deg, ${color}, transparent)` }}
              />
              <span className="flex items-center gap-2">
                <span
                  className="grid size-8 place-items-center rounded-lg transition-transform group-hover:rotate-6 group-hover:scale-110"
                  style={{ background: `${color}22`, color }}
                >
                  <Icon className="size-4" />
                </span>
                <span className="text-h3 font-bold tabular-nums text-text">{items.length}</span>
              </span>
              <span className="mt-2 block truncate text-label text-text">
                {FEATURE_CATEGORY_INFO[c].label}
              </span>
              <span className="block truncate text-meta text-text-subtle">
                {items.filter((f) => f.rollout === 'off').length
                  ? `${items.filter((f) => f.rollout === 'off').length} off everywhere`
                  : `${items.filter((f) => f.enforcement === 'server').length} enforced by the server`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-surface px-3">
          <Search className="size-4 text-text-subtle" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${list.length} features`}
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
        {canEdit ? (
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add a feature
          </Button>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[760px] border-collapse text-meta">
          <thead>
            <tr className="text-left text-text-subtle">
              <th className="px-4 py-3 font-medium">Feature</th>
              <th className="px-3 py-3 font-medium">For</th>
              <th className="px-3 py-3 font-medium">In plans</th>
              <th className="px-3 py-3 font-medium">
                <span className="flex items-center gap-1">
                  <TrendingUp className="size-3.5" /> People, 30 days
                </span>
              </th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {shown.map((f) => {
              const color = FEATURE_CATEGORY_INFO[f.category].color;
              return (
                <tr key={f.key} className="border-t border-border hover:bg-surface-raised/40">
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: color }}
                      />
                      <span className="text-label text-text">{f.label}</span>
                      {!f.builtIn ? <Badge tone="accent">Custom</Badge> : null}
                      {f.enforcement === 'server' ? <Badge tone="success">Enforced</Badge> : null}
                    </span>
                    <span className="mt-0.5 block pl-4 text-text-subtle">
                      {f.description}
                      <code className="ml-2 text-[11px] opacity-70">{f.key}</code>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-text-muted">
                    {f.audiences.length === 2
                      ? 'Both'
                      : f.audiences[0] === 'workspace'
                        ? 'Enterprise'
                        : 'Social'}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex gap-1">
                      <Badge tone="success" title="Plans that include it">
                        {f.plans.on}
                      </Badge>
                      {f.plans.locked ? (
                        <Badge tone="warning" title="Plans that lock it">
                          {f.plans.locked}
                        </Badge>
                      ) : null}
                      {f.plans.off ? (
                        <Badge tone="danger" title="Plans that turn it off">
                          {f.plans.off}
                        </Badge>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-raised">
                        <span
                          className="block h-full rounded-full transition-[width] duration-700"
                          style={{
                            width: `${(f.usersLast30Days / maxUsers) * 100}%`,
                            background: color,
                          }}
                        />
                      </span>
                      <span className="tabular-nums text-text">{f.usersLast30Days}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      value={f.rollout}
                      disabled={!canEdit}
                      onChange={(e) => setRollout(f, e.target.value as FeatureRollout)}
                      aria-label={`${f.label} status`}
                      className={cn(
                        'h-8 rounded-md border bg-surface px-2 text-meta outline-none',
                        f.rollout === 'off'
                          ? 'border-danger/40 text-danger'
                          : f.rollout === 'beta'
                            ? 'border-accent-2/40 text-accent-2'
                            : 'border-success/40 text-success',
                      )}
                    >
                      {FEATURE_ROLLOUTS.map((r) => (
                        <option key={r} value={r}>
                          {FEATURE_ROLLOUT_INFO[r].label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="pr-3">
                    {!f.builtIn && canEdit && f.archivedAt ? (
                      <span className="flex items-center gap-1">
                        <Badge tone="warning" title="Off everywhere until restored">
                          Archived
                        </Badge>
                        <button
                          aria-label={`Restore ${f.label}`}
                          title="Restore with every plan rule it had"
                          onClick={async () => {
                            try {
                              await api.restoreFeature(f.key);
                              toast({ title: `${f.label} restored`, tone: 'success' });
                              load();
                            } catch (e) {
                              toast({
                                title: 'Couldn’t restore',
                                description: errorText(e),
                                tone: 'danger',
                              });
                            }
                          }}
                          className="grid size-8 place-items-center rounded-md text-text-subtle hover:bg-success/15 hover:text-success"
                        >
                          <ArchiveRestore className="size-4" />
                        </button>
                        <button
                          aria-label={`Delete ${f.label} permanently`}
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Delete ${f.label} permanently? Plans and add-ons stop mentioning it and it can’t be restored.`,
                              )
                            )
                              return;
                            try {
                              await api.removeFeature(f.key, true);
                              load();
                            } catch (e) {
                              toast({
                                title: 'Couldn’t delete',
                                description: errorText(e),
                                tone: 'danger',
                              });
                            }
                          }}
                          className="grid size-8 place-items-center rounded-md text-text-subtle hover:bg-danger/15 hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </span>
                    ) : !f.builtIn && canEdit ? (
                      <button
                        aria-label={`Archive ${f.label}`}
                        title="Archive: off everywhere, can be restored"
                        onClick={async () => {
                          try {
                            await api.removeFeature(f.key);
                            toast({
                              title: `${f.label} archived`,
                              description: 'Off everywhere. Restore it any time.',
                              tone: 'success',
                            });
                            load();
                          } catch (e) {
                            toast({
                              title: 'Couldn’t archive',
                              description: errorText(e),
                              tone: 'danger',
                            });
                          }
                        }}
                        className="grid size-8 place-items-center rounded-md text-text-subtle hover:bg-warning/15 hover:text-warning"
                      >
                        <Archive className="size-4" />
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <AddFeatureDialog open={adding} onClose={() => setAdding(false)} onAdded={load} />
    </div>
  );
}

export function AddFeatureDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [label, setLabel] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [category, setCategory] = React.useState<FeatureCategory>('messaging');
  const [audiences, setAudiences] = React.useState<PlanAudience[]>(['workspace', 'personal']);
  const [units, setUnits] = React.useState<LimitUnit[]>(['uses']);
  const key = `custom.${label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50)}`;
  const submit = async () => {
    try {
      await api.addFeature({ key, label, description, category, audiences, units });
      toast({ title: `${label} added. Open a plan to include it.`, tone: 'success' });
      setLabel('');
      setDescription('');
      onAdded();
      onClose();
    } catch (e) {
      toast({ title: 'Couldn’t add it', description: errorText(e), tone: 'danger' });
    }
  };
  const toggle = <T,>(arr: T[], v: T) =>
    arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        title="Add a feature"
        description="New SampConnect capabilities become plan options straight away. Apps read them from each person’s entitlements."
      >
        <div className="flex flex-col gap-4">
          <Field label="Name" htmlFor="feat-name" hint={label ? `Key: ${key}` : undefined}>
            <Input
              id="feat-name"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Description" htmlFor="feat-desc">
            <Textarea
              id="feat-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={240}
            />
          </Field>
          <Field label="Category" htmlFor="feat-cat">
            <select
              id="feat-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as FeatureCategory)}
              className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
            >
              {FEATURE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {FEATURE_CATEGORY_INFO[c].label}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex flex-wrap gap-6">
            <fieldset>
              <legend className="mb-1 text-label text-text">For</legend>
              {PLAN_AUDIENCES.map((a) => (
                <label key={a} className="flex items-center gap-2 text-label text-text-muted">
                  <input
                    type="checkbox"
                    checked={audiences.includes(a)}
                    onChange={() => setAudiences((x) => toggle(x, a))}
                  />
                  {PLAN_AUDIENCE_INFO[a].short}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-label text-text">Can be limited in</legend>
              {LIMIT_UNITS.map((u) => (
                <label key={u} className="flex items-center gap-2 text-label text-text-muted">
                  <input
                    type="checkbox"
                    checked={units.includes(u)}
                    onChange={() => setUnits((x) => toggle(x, u))}
                  />
                  {LIMIT_UNIT_LABELS[u]}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={submit}
              disabled={!label.trim() || !audiences.length || key === 'custom.'}
            >
              <Plus /> Add feature
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
