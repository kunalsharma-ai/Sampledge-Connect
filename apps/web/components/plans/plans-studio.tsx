'use client';
import * as React from 'react';
import {
  Check,
  Copy,
  Crown,
  EyeOff,
  LayoutGrid,
  Lock,
  Minus,
  Pencil,
  Save,
  Star,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import {
  FEATURE_CATEGORIES,
  FEATURE_CATEGORY_INFO,
  PLAN_AUDIENCE_INFO,
  formatMoney,
  planIsFree,
  type ConfigDraftItem,
  type CatalogueFeature,
  type PlanAudience,
  type PlanEntitlements,
  type StudioPlan,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn, useToast } from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';
import { DraftNotice, SaveAsDraft, useDraft } from './draft';
import { RulesBoard, cleanDraft, limitText, type RulesDraft } from './rule-editor';

export const PLAN_COLORS = [
  '#10b981',
  '#0ea5e9',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#ef4444',
  '#14b8a6',
  '#64748b',
];

/**
 * Plan studio (docs/entitlements.md): every plan as a card, then the chosen plan's features,
 * locks, limits and choices, or all plans side by side. Prices, seats and trials stay in
 * "Prices, seats and trials" below (the existing plan catalog).
 */
export function PlansStudio({
  canEdit,
  onOpenDraft,
}: {
  canEdit: boolean;
  onOpenDraft?: () => void;
}) {
  const drafted = useDraft(canEdit);
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [plans, setPlans] = React.useState<StudioPlan[] | null>(null);
  const [features, setFeatures] = React.useState<CatalogueFeature[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [audience, setAudience] = React.useState<PlanAudience>('workspace');
  const [selected, setSelected] = React.useState<string | null>(null);
  const [view, setView] = React.useState<'edit' | 'compare'>('edit');
  const load = React.useCallback(() => {
    Promise.all([api.plans(), api.features()])
      .then(([p, f]) => {
        setPlans(p);
        setFeatures(f);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['billing', 'entitlements'], () => load());

  if (!plans)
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
      <StateView state="loading" title="Loading plans" />
    );

  const list = plans.filter((p) => p.audience === audience);
  const current = list.find((p) => p.planId === selected) ?? list[0] ?? null;
  return (
    <div className="flex flex-col gap-5" data-testid="plans-studio">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" className="flex rounded-lg border border-border bg-surface p-1">
          {(['workspace', 'personal'] as const).map((a) => (
            <button
              key={a}
              role="tab"
              aria-selected={audience === a}
              onClick={() => {
                setAudience(a);
                setSelected(null);
              }}
              className={cn(
                'flex h-9 items-center gap-2 rounded-md px-3 text-label transition-colors',
                audience === a
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-muted hover:text-text',
              )}
            >
              {a === 'workspace' ? <Crown className="size-4" /> : <Users className="size-4" />}
              {a === 'workspace' ? 'Enterprise plans' : 'Social plans'}
              <span className="rounded-full bg-black/15 px-1.5 text-meta tabular-nums">
                {plans.filter((p) => p.audience === a).length}
              </span>
            </button>
          ))}
        </div>
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          {audience === 'workspace'
            ? 'Assigned to a workspace, they apply automatically to every member. Nobody is configured one by one.'
            : 'For personal SampConnect accounts. Separate from workspace plans: work access never changes a person’s personal experience.'}
        </p>
        <div className="flex rounded-md border border-border bg-surface p-0.5">
          {(['edit', 'compare'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-sm px-3 text-label',
                view === v ? 'bg-surface-raised text-text shadow-sm' : 'text-text-muted',
              )}
            >
              {v === 'edit' ? <Pencil className="size-3.5" /> : <LayoutGrid className="size-3.5" />}
              {v === 'edit' ? 'Edit a plan' : 'Compare plans'}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong p-8 text-center">
          <p className="text-label text-text">
            No {audience === 'workspace' ? 'enterprise' : 'social'} plans yet
          </p>
          <p className="mt-1 text-meta text-text-muted">
            Add a plan in “Prices, seats and trials” below, then open it here and choose{' '}
            {audience === 'personal' ? '“Social plan”' : 'its features'}.
            {audience === 'personal'
              ? ' Any plan can be switched to a social plan from its settings.'
              : ''}
          </p>
          {audience === 'personal' && plans.length ? (
            <p className="mt-3 text-meta text-text-subtle">
              Tip: open an enterprise plan, then set “Who it’s for” to Social.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {list.map((p, i) => (
            <PlanCard
              key={p.planId}
              p={p}
              index={i}
              active={view === 'edit' && current?.planId === p.planId}
              onClick={() => {
                setSelected(p.planId);
                setView('edit');
              }}
            />
          ))}
        </div>
      )}

      {view === 'compare' ? (
        <CompareMatrix plans={list} features={features} audience={audience} />
      ) : current ? (
        <PlanEditor
          key={current.planId + current.updatedAt}
          plan={current}
          features={features}
          canEdit={canEdit}
          drafted={drafted.items.find((i) => i.id === `plans:${current.planId}`)}
          onDrafted={drafted.load}
          onOpenDraft={onOpenDraft}
          onSaved={(p) => {
            if (p.audience !== audience) setAudience(p.audience);
            setSelected(p.planId);
            load();
          }}
          onDuplicate={async () => {
            try {
              const copy = await api.duplicatePlan(current.planId);
              toast({
                title: `${copy.name} added (hidden until you make it public)`,
                tone: 'success',
              });
              setSelected(copy.planId);
              load();
            } catch (e) {
              toast({ title: 'Couldn’t duplicate', description: errorText(e), tone: 'danger' });
            }
          }}
          onDelete={async () => {
            if (!window.confirm(`Delete the ${current.name} plan? This can’t be undone.`)) return;
            try {
              await api.deletePlan(current.planId);
              toast({ title: `${current.name} deleted`, tone: 'success' });
              setSelected(null);
              load();
            } catch (e) {
              toast({ title: 'Couldn’t delete', description: errorText(e), tone: 'danger' });
            }
          }}
        />
      ) : null}
    </div>
  );
}

function PlanCard({
  p,
  index,
  active,
  onClick,
}: {
  p: StudioPlan;
  index: number;
  active: boolean;
  onClick: () => void;
}) {
  const color = p.color ?? PLAN_COLORS[index % PLAN_COLORS.length]!;
  const rules = Object.values(p.rules);
  const locked = rules.filter((r) => r.access !== 'on').length;
  const limited = rules.filter((r) => r.limits.length).length;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'group relative flex flex-col gap-2 overflow-hidden rounded-xl border bg-surface p-4 text-left transition-all duration-300',
        'hover:-translate-y-0.5 hover:shadow-lg',
        active ? 'border-transparent shadow-lg ring-2' : 'border-border',
      )}
      style={active ? ({ '--tw-ring-color': color } as React.CSSProperties) : undefined}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40"
        style={{ background: color }}
      />
      <span className="flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1 truncate font-display text-h3 text-text">{p.name}</span>
        {p.isDefault ? (
          <Star className="size-4 fill-current text-warning" aria-label="Default plan" />
        ) : null}
      </span>
      <span className="text-h2 font-extrabold tabular-nums text-text">
        {monthly(p)}
        {p.monthlyPerSeat ? (
          <span className="text-meta font-normal text-text-subtle">
            {' '}
            / {p.audience === 'workspace' ? 'member' : 'person'} / month
          </span>
        ) : null}
      </span>
      <span className="flex flex-wrap gap-1.5">
        {p.highlight ? <Badge tone="accent">{p.highlight}</Badge> : null}
        {!p.active ? (
          <Badge tone="danger">Inactive</Badge>
        ) : !p.public ? (
          <Badge>Hidden</Badge>
        ) : null}
        <Badge tone="neutral">
          {p.subscribers} {p.audience === 'workspace' ? 'workspace' : 'account'}
          {p.subscribers === 1 ? '' : 's'}
        </Badge>
      </span>
      <span className="flex gap-3 text-meta text-text-muted">
        <span className="flex items-center gap-1">
          <Lock className="size-3.5" /> {locked} locked
        </span>
        <span className="flex items-center gap-1">
          <Minus className="size-3.5" /> {limited} limited
        </span>
      </span>
    </button>
  );
}

const monthly = (p: StudioPlan) =>
  p.priceText ||
  (planIsFree(p)
    ? 'Free'
    : p.monthlyOff
      ? 'No monthly price'
      : formatMoney(p.monthlyPerSeat, p.currency));

function PlanEditor({
  plan,
  features,
  canEdit,
  drafted,
  onDrafted,
  onOpenDraft,
  onSaved,
  onDuplicate,
  onDelete,
}: {
  plan: StudioPlan;
  features: CatalogueFeature[];
  canEdit: boolean;
  drafted?: ConfigDraftItem;
  onDrafted: () => void;
  onOpenDraft?: () => void;
  onSaved: (p: StudioPlan) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [rules, setRules] = React.useState<RulesDraft>(plan.rules);
  const [audience, setAudience] = React.useState<PlanAudience>(plan.audience);
  const [isDefault, setIsDefault] = React.useState(plan.isDefault);
  const [highlight, setHighlight] = React.useState(plan.highlight ?? '');
  const [color, setColor] = React.useState<string | null>(plan.color);
  const [saving, setSaving] = React.useState(false);
  const dirty =
    JSON.stringify(cleanDraft(rules, 'plan')) !== JSON.stringify(cleanDraft(plan.rules, 'plan')) ||
    audience !== plan.audience ||
    isDefault !== plan.isDefault ||
    (highlight || null) !== plan.highlight ||
    color !== plan.color;
  const show = (p: Omit<PlanEntitlements, 'planId'>) => {
    setRules(p.rules);
    setAudience(p.audience);
    setIsDefault(p.isDefault);
    setHighlight(p.highlight ?? '');
    setColor(p.color);
  };
  const body = () => ({
    audience,
    isDefault,
    highlight: highlight.trim() || null,
    color,
    rules: cleanDraft(rules, 'plan'),
  });
  const save = async () => {
    setSaving(true);
    try {
      const p = await api.setPlan(plan.planId, body());
      toast({ title: `${p.name} saved. Everyone on it has the new rules now.`, tone: 'success' });
      onSaved(p);
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="rounded-2xl border border-border bg-surface/60 p-4 backdrop-blur sm:p-5">
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h2 text-text">{plan.name}: features and limits</h2>
          <p className="text-meta text-text-muted">
            Anything you don’t change is included and unlimited. Locked features show an upgrade
            prompt; Off hides them.
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onDuplicate}>
              <Copy /> Duplicate
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={onDelete}
              disabled={plan.subscribers > 0}
              title={plan.subscribers > 0 ? 'Move everyone to another plan first' : undefined}
            >
              <Trash2 /> Delete
            </Button>
          </div>
        ) : null}
      </div>

      <DraftNotice
        className="mb-5"
        items={drafted ? [drafted] : []}
        onOpen={onOpenDraft}
        onEdit={() => show(drafted!.plan!)}
      />
      <div className="mb-5 grid gap-3 rounded-xl border border-border bg-surface p-4 md:grid-cols-4">
        <div>
          <p className="mb-1.5 text-meta text-text-subtle">Who it’s for</p>
          <div className="flex rounded-md border border-border p-0.5">
            {(['workspace', 'personal'] as const).map((a) => (
              <button
                key={a}
                disabled={!canEdit || plan.subscribers > 0}
                onClick={() => setAudience(a)}
                title={PLAN_AUDIENCE_INFO[a].label}
                className={cn(
                  'h-8 flex-1 rounded-sm text-label',
                  audience === a ? 'bg-surface-raised text-text shadow-sm' : 'text-text-muted',
                )}
              >
                {a === 'workspace' ? 'Enterprise' : 'Social'}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-meta text-text-subtle">Card label</span>
          <input
            value={highlight}
            maxLength={40}
            disabled={!canEdit}
            onChange={(e) => setHighlight(e.target.value)}
            placeholder="e.g. Most popular"
            className="h-9 rounded-md border border-border bg-bg/40 px-3 text-label text-text outline-none focus:border-accent"
          />
        </label>
        <div>
          <p className="mb-1.5 text-meta text-text-subtle">Colour</p>
          <div className="flex flex-wrap gap-1.5">
            {PLAN_COLORS.map((c) => (
              <button
                key={c}
                disabled={!canEdit}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(color === c ? null : c)}
                className={cn(
                  'size-6 rounded-full transition-transform hover:scale-110',
                  color === c && 'ring-2 ring-offset-2 ring-offset-surface',
                )}
                style={{ background: c, ['--tw-ring-color' as string]: c }}
              />
            ))}
          </div>
        </div>
        <label className="flex items-start gap-2 pt-1 text-label text-text">
          <input
            type="checkbox"
            className="mt-1"
            checked={isDefault}
            disabled={!canEdit}
            onChange={(e) => setIsDefault(e.target.checked)}
          />
          <span>
            Default plan
            <span className="block text-meta font-normal text-text-subtle">
              Everyone {audience === 'workspace' ? 'in a workspace' : 'with a personal account'}{' '}
              without a plan gets this one
            </span>
          </span>
        </label>
      </div>

      <RulesBoard
        features={features}
        rules={rules}
        onChange={setRules}
        audience={audience}
        mode="plan"
        readOnly={!canEdit}
      />

      {dirty && canEdit ? (
        <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-surface-raised/95 px-4 py-3 shadow-xl backdrop-blur animate-[sc-dialog-in_var(--sc-duration-base)_var(--sc-ease-emphasized)]">
          <span className="min-w-0 flex-1 text-label text-text">
            Unsaved changes to {plan.name}
            {plan.subscribers ? (
              <span className="block text-meta font-normal text-text-muted">
                Applies straight away to {plan.subscribers}{' '}
                {plan.audience === 'workspace' ? 'workspace' : 'account'}
                {plan.subscribers === 1 ? '' : 's'} on it
              </span>
            ) : null}
          </span>
          <Button size="sm" variant="ghost" onClick={() => show(plan)}>
            <Undo2 /> Discard
          </Button>
          <SaveAsDraft
            change={() => ({ kind: 'plan', planId: plan.planId, body: body() })}
            onSaved={() => (show(plan), onDrafted())}
          />
          <Button size="sm" onClick={save} disabled={saving}>
            <Save /> {saving ? 'Saving…' : 'Save plan'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** Every feature down the side, every plan across the top. */
function CompareMatrix({
  plans,
  features,
  audience,
}: {
  plans: StudioPlan[];
  features: CatalogueFeature[];
  audience: PlanAudience;
}) {
  const list = features.filter((f) => f.audiences.includes(audience));
  if (!plans.length) return null;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full min-w-[640px] border-collapse text-meta">
        <thead className="sticky top-0 bg-surface">
          <tr>
            <th className="w-[34%] px-4 py-3 text-left text-label text-text">Feature</th>
            {plans.map((p, i) => (
              <th key={p.planId} className="px-3 py-3 text-left">
                <span className="flex items-center gap-2 text-label text-text">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: p.color ?? PLAN_COLORS[i % PLAN_COLORS.length] }}
                  />
                  {p.name}
                </span>
                <span className="text-meta font-normal text-text-subtle">{monthly(p)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FEATURE_CATEGORIES.map((c) => {
            const rows = list.filter((f) => f.category === c);
            if (!rows.length) return null;
            return (
              <React.Fragment key={c}>
                <tr>
                  <td
                    colSpan={plans.length + 1}
                    className="border-t border-border px-4 pb-1 pt-4 text-meta font-semibold uppercase tracking-wide"
                    style={{ color: FEATURE_CATEGORY_INFO[c].color }}
                  >
                    {FEATURE_CATEGORY_INFO[c].label}
                  </td>
                </tr>
                {rows.map((f) => (
                  <tr key={f.key} className="border-t border-border/60 hover:bg-surface-raised/40">
                    <td className="px-4 py-2 text-text">{f.label}</td>
                    {plans.map((p) => {
                      const r = p.rules[f.key];
                      const on = r ? r.access === 'on' : (f.defaultAccess ?? 'on') === 'on';
                      return (
                        <td key={p.planId} className="px-3 py-2 align-top">
                          {on ? (
                            r?.limits.length ? (
                              <span className="flex flex-col gap-0.5 text-text">
                                {r.limits.map((l, i) => (
                                  <span key={i}>{limitText(l)}</span>
                                ))}
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-success">
                                <Check className="size-4" />
                                {r?.allow ? `${r.allow.length} allowed` : 'Unlimited'}
                              </span>
                            )
                          ) : r?.access === 'locked' ? (
                            <span className="flex items-center gap-1 text-warning">
                              <Lock className="size-3.5" /> Locked
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-text-subtle">
                              <EyeOff className="size-3.5" /> Off
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
