'use client';
import * as React from 'react';
import {
  Bell,
  Briefcase,
  Building2,
  Check,
  CornerLeftUp,
  EyeOff,
  HardDrive,
  Lock,
  MessagesSquare,
  Palette,
  Phone,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
  type LucideIcon,
  Store,
} from 'lucide-react';
import {
  APP_ICON_GROUPS,
  APP_ICON_GROUP_LABELS,
  APPEARANCE_PALETTES,
  FEATURE_ACCESS_INFO,
  FEATURE_CATEGORIES,
  FEATURE_CATEGORY_INFO,
  BUILT_IN_FEATURES,
  LIMIT_PERIOD_LABELS,
  LIMIT_UNIT_LABELS,
  STUDIO_ANIM_GROUP_LABELS,
  STUDIO_ANIMATION_CHOICES,
  STUDIO_FONT_CATEGORY_LABELS,
  STUDIO_FONTS,
  AVATAR_STICKER_PACKS,
  BRAIN_GAMES,
  HUB_GAMES,
  type EffectiveFeature,
  type FeatureAccess,
  type FeatureCategory,
  type FeatureDefinition,
  type FeatureLimit,
  type FeatureRuleInput,
  type FeatureRules,
  type LimitPeriod,
  type LimitScope,
  type LimitUnit,
  type PlanAudience,
  inEveryPlan,
} from '@sampledge/contracts';
import { PALETTES } from '@sampledge/design-tokens';
import { Badge, cn } from '@sampledge/ui';

/**
 * Editing a set of feature rules (a plan, an add-on, an override or an owner restriction):
 * category rail on the left, features on the right, each with Included / Locked / Off, usage
 * limits and, for app icons and colour themes, which choices are allowed.
 */

export const CATEGORY_ICONS: Record<FeatureCategory, LucideIcon> = {
  messaging: MessagesSquare,
  calls: Phone,
  social: Users,
  professional: Briefcase,
  workspace: Building2,
  ai: Sparkles,
  personalisation: Palette,
  notifications: Bell,
  storage: HardDrive,
  business: Store,
};

/**
 * `share`: how a Super Workspace shares its allocation with a role, group or person. Each
 * feature follows the level above unless set here (Allowed / Off), and nothing outside the
 * allocation (`ceiling`) can be allowed (docs/feature-allocation.md).
 */
export type RulesMode = 'plan' | 'addon' | 'override' | 'restrict' | 'share';
type RuleDraft = FeatureRuleInput;
export type RulesDraft = Record<string, RuleDraft>;

const ACCESS_ICON: Record<FeatureAccess, LucideIcon> = { on: Check, locked: Lock, off: EyeOff };
const ACCESS_TONE: Record<FeatureAccess, string> = {
  on: 'bg-success/15 text-success ring-success/30',
  locked: 'bg-warning/15 text-warning ring-warning/30',
  off: 'bg-danger/10 text-danger ring-danger/30',
};

export function choiceOptions(
  f: Pick<FeatureDefinition, 'choice'>,
): { id: string; label: string }[] {
  if (f.choice === 'appIconGroups')
    return APP_ICON_GROUPS.map((g) => ({ id: g, label: APP_ICON_GROUP_LABELS[g] }));
  if (f.choice === 'palettes')
    return APPEARANCE_PALETTES.filter((p) => p !== 'custom').map((p) => ({
      id: p,
      label: (PALETTES as Record<string, { name: string }>)[p]?.name ?? cap(p),
    }));
  if (f.choice === 'studioFonts')
    return STUDIO_FONTS.map((x) => ({
      id: x.id,
      label: `${x.label} (${STUDIO_FONT_CATEGORY_LABELS[x.category]})`,
    }));
  if (f.choice === 'games')
    return [
      ...HUB_GAMES.filter((g) => !g.retired).map((g) => ({ id: g.id, label: g.title })),
      ...BRAIN_GAMES.map((g) => ({ id: g.id, label: `Brain: ${g.title}` })),
    ];
  if (f.choice === 'avatarPacks')
    return AVATAR_STICKER_PACKS.map((p) => ({ id: p.id, label: `${p.icon} ${p.name}` }));
  if (f.choice === 'studioAnimations')
    return STUDIO_ANIMATION_CHOICES.map((x) => ({
      id: x.id,
      label: `${STUDIO_ANIM_GROUP_LABELS[x.group]}: ${x.label}`,
    }));
  return [];
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function limitText(l: Pick<FeatureLimit, 'amount' | 'unit' | 'period' | 'days' | 'scope'>) {
  const per = l.period === 'custom' ? `every ${l.days ?? 1} days` : LIMIT_PERIOD_LABELS[l.period];
  return `${l.amount.toLocaleString()} ${LIMIT_UNIT_LABELS[l.unit]} ${per}${l.scope === 'workspace' ? ' (shared)' : ''}`;
}

/** The whole board: rail + feature rows. */
export function RulesBoard({
  features,
  rules,
  onChange,
  audience,
  mode,
  readOnly,
  ceiling,
  yours = null,
  inheritLabel = 'As above',
}: {
  features: FeatureDefinition[];
  rules: RulesDraft;
  onChange: (next: RulesDraft) => void;
  audience: PlanAudience | null;
  mode: RulesMode;
  readOnly?: boolean;
  /** What the workspace was allocated (share mode): features not on can't be allowed. */
  ceiling?: Record<string, EffectiveFeature>;
  /**
   * Share mode: what the person sharing has themselves when that is less than the allocation
   * (null = everything allocated). Admins only pass on what they have.
   */
  yours?: Record<string, FeatureAccess> | null;
  /** Share mode: the label for "no rule here". */
  inheritLabel?: string;
}) {
  const [cat, setCat] = React.useState<FeatureCategory | 'all'>('all');
  const [q, setQ] = React.useState('');
  const [onlySet, setOnlySet] = React.useState(false);
  // A plan can't take the looks away, so it doesn't offer them.
  const byPlan = mode === 'plan' || mode === 'addon';
  const usable = features.filter(
    (f) => (!audience || f.audiences.includes(audience)) && !(byPlan && inEveryPlan(f)),
  );
  const shown = usable.filter(
    (f) =>
      (cat === 'all' || f.category === cat) &&
      (!onlySet || rules[f.key]) &&
      (!q || `${f.label} ${f.description} ${f.key}`.toLowerCase().includes(q.trim().toLowerCase())),
  );
  const counts = (c: FeatureCategory) => {
    const list = usable.filter((f) => f.category === c);
    return {
      total: list.length,
      changed: list.filter((f) => rules[f.key]).length,
    };
  };
  const set = (key: string, r: RuleDraft | null) => {
    const next = { ...rules };
    if (r) next[key] = r;
    else delete next[key];
    onChange(next);
  };
  return (
    <div className="grid gap-4 md:grid-cols-[250px_minmax(0,1fr)]">
      <nav
        aria-label="Feature categories"
        className="flex gap-1 overflow-x-auto md:flex-col scroll-fade-x"
      >
        <RailButton
          active={cat === 'all'}
          color="var(--sc-color-accent)"
          icon={Sparkles}
          label="All features"
          count={`${usable.filter((f) => rules[f.key]).length}/${usable.length}`}
          onClick={() => setCat('all')}
        />
        {FEATURE_CATEGORIES.map((c) => {
          const n = counts(c);
          if (!n.total) return null;
          return (
            <RailButton
              key={c}
              active={cat === c}
              color={FEATURE_CATEGORY_INFO[c].color}
              icon={CATEGORY_ICONS[c]}
              label={FEATURE_CATEGORY_INFO[c].label}
              count={n.changed ? `${n.changed}/${n.total}` : `${n.total}`}
              onClick={() => setCat(c)}
            />
          );
        })}
      </nav>
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-surface px-3">
            <Search className="size-4 shrink-0 text-text-subtle" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search features"
              className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
            />
          </label>
          <button
            onClick={() => setOnlySet((v) => !v)}
            aria-pressed={onlySet}
            className={cn(
              'h-9 shrink-0 rounded-md border px-3 text-label',
              onlySet
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted',
            )}
          >
            {mode === 'plan' ? 'Only customised' : 'Only set here'}
          </button>
        </div>
        {byPlan ? (
          <p className="mb-3 text-meta text-text-muted">
            Looks (app icons, themes, backgrounds, avatars, text designs) are in every plan.
          </p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {shown.map((f) => (
            <FeatureRow
              key={f.key}
              f={f}
              rule={rules[f.key] ?? null}
              mode={mode}
              readOnly={readOnly}
              allocated={ceiling ? (ceiling[f.key]?.access ?? 'on') : null}
              notYours={!!yours && (yours[f.key] ?? 'on') !== 'on'}
              inheritLabel={inheritLabel}
              onChange={(r) => set(f.key, r)}
            />
          ))}
          {!shown.length ? (
            <li className="rounded-lg border border-dashed border-border p-6 text-center text-meta text-text-subtle">
              No features match.
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

function RailButton({
  active,
  color,
  icon: Icon,
  label,
  count,
  onClick,
}: {
  active: boolean;
  color: string;
  icon: LucideIcon;
  label: string;
  count: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'group flex min-h-9 shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-label transition-colors',
        active
          ? 'bg-surface-raised text-text shadow-sm'
          : 'text-text-muted hover:bg-surface-raised/60 hover:text-text',
      )}
    >
      <span
        className="grid size-6 shrink-0 place-items-center rounded-md transition-transform group-hover:scale-110"
        style={{ background: `${color}22`, color }}
      >
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="shrink-0 text-meta tabular-nums text-text-subtle">{count}</span>
    </button>
  );
}

function FeatureRow({
  f,
  rule,
  mode,
  readOnly,
  allocated = null,
  notYours = false,
  inheritLabel = 'As above',
  onChange,
}: {
  f: FeatureDefinition;
  rule: RuleDraft | null;
  mode: RulesMode;
  readOnly?: boolean;
  allocated?: FeatureAccess | null;
  notYours?: boolean;
  inheritLabel?: string;
  onChange: (r: RuleDraft | null) => void;
}) {
  if (mode === 'share')
    return (
      <ShareRow
        f={f}
        rule={rule}
        readOnly={readOnly}
        allocated={allocated ?? 'on'}
        notYours={notYours}
        inheritLabel={inheritLabel}
        onChange={onChange}
      />
    );
  // Business features are off until a rule turns them on (docs/business.md).
  const base: FeatureAccess = f.defaultAccess ?? 'on';
  const access: FeatureAccess = rule?.access ?? base;
  const limits = (rule?.limits ?? []) as FeatureLimit[];
  const allow = rule?.allow ?? null;
  const color = FEATURE_CATEGORY_INFO[f.category].color;
  const accessChoices: FeatureAccess[] =
    mode === 'addon' ? ['on'] : mode === 'restrict' ? ['on', 'off'] : ['on', 'locked', 'off'];
  const patch = (p: Partial<RuleDraft>) => {
    const next: RuleDraft = { access, limits, allow, ...p };
    const empty =
      (next.access ?? base) === base &&
      !(next.limits ?? []).length &&
      !next.allow &&
      mode !== 'addon';
    onChange(empty ? null : next);
  };
  return (
    <li
      className={cn(
        'rounded-lg border bg-surface p-3 transition-[border-color,box-shadow] sm:p-4',
        rule ? 'border-border-strong shadow-sm' : 'border-border',
      )}
      style={rule ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
      data-feature={f.key}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label text-text">{f.label}</span>
            {f.enforcement === 'server' ? (
              <Badge tone="success" title="The server enforces this and counts its use">
                Enforced
              </Badge>
            ) : f.enforcement === 'app' ? (
              <Badge tone="accent2" title="The apps hide or lock it from the plan">
                In app
              </Badge>
            ) : (
              <Badge tone="planned">Catalogue</Badge>
            )}
            {!f.builtIn ? <Badge tone="accent">Custom</Badge> : null}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">{f.description}</p>
        </div>
        {mode === 'addon' ? (
          <label className="flex h-8 items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={!!rule}
              disabled={readOnly}
              onChange={(e) =>
                onChange(e.target.checked ? { access: 'on', limits: [], allow: null } : null)
              }
            />
            Unlocks
          </label>
        ) : (
          <div
            role="radiogroup"
            aria-label={`${f.label} access`}
            className="flex shrink-0 rounded-md border border-border bg-bg/40 p-0.5"
          >
            {accessChoices.map((a) => {
              const Icon = ACCESS_ICON[a];
              const on = access === a;
              return (
                <button
                  key={a}
                  role="radio"
                  aria-checked={on}
                  disabled={readOnly}
                  title={FEATURE_ACCESS_INFO[a].hint}
                  onClick={() => patch({ access: a })}
                  className={cn(
                    'flex h-7 items-center gap-1 rounded-sm px-2.5 text-meta font-medium transition-all',
                    on ? `${ACCESS_TONE[a]} ring-1` : 'text-text-muted hover:text-text',
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {mode === 'restrict' && a === 'on' ? 'As plan' : FEATURE_ACCESS_INFO[a].label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(access === 'on' || mode === 'addon') &&
      (f.units.length > 0 || f.choice) &&
      (rule || mode !== 'addon') ? (
        <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
          {f.units.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {limits.map((l, i) => (
                <LimitChip
                  key={i}
                  l={l}
                  units={f.units}
                  readOnly={readOnly}
                  addon={mode === 'addon'}
                  onChange={(nl) => patch({ limits: limits.map((x, j) => (j === i ? nl : x)) })}
                  onRemove={() => patch({ limits: limits.filter((_, j) => j !== i) })}
                />
              ))}
              {!readOnly && limits.length < 6 ? (
                <button
                  onClick={() =>
                    patch({
                      limits: [
                        ...limits,
                        {
                          unit: f.units[0]!,
                          period: limits.length ? 'day' : 'month',
                          days: null,
                          amount: mode === 'addon' ? 50 : 100,
                          scope: 'member',
                        },
                      ],
                    })
                  }
                  className="flex h-8 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-meta text-text-muted hover:border-accent hover:text-accent"
                >
                  <Plus className="size-3.5" aria-hidden />
                  {mode === 'addon' ? 'Add extra allowance' : 'Add a limit'}
                </button>
              ) : null}
              {!limits.length && mode !== 'addon' ? (
                <span className="text-meta text-text-subtle">Unlimited</span>
              ) : null}
            </div>
          ) : null}
          {f.choice ? (
            <ChoicePicker
              options={choiceOptions(f)}
              allow={allow}
              readOnly={readOnly}
              onChange={(a) => patch({ allow: a })}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

const PERIODS: LimitPeriod[] = ['day', 'week', 'month', 'custom'];

function LimitChip({
  l,
  units,
  readOnly,
  addon,
  onChange,
  onRemove,
}: {
  l: FeatureLimit;
  units: readonly LimitUnit[];
  readOnly?: boolean;
  addon: boolean;
  onChange: (l: FeatureLimit) => void;
  onRemove: () => void;
}) {
  const sel =
    'h-7 rounded-sm border border-border bg-surface px-1.5 text-meta text-text outline-none focus:border-accent';
  return (
    <span className="flex flex-wrap items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft/50 py-0.5 pl-1.5 pr-1 animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]">
      {addon ? <span className="pl-1 text-meta text-accent">+</span> : null}
      <input
        type="number"
        min={0}
        value={l.amount}
        disabled={readOnly}
        aria-label="Amount"
        onChange={(e) =>
          onChange({ ...l, amount: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
        }
        className={cn(sel, 'w-20 tabular-nums')}
      />
      {units.length > 1 ? (
        <select
          value={l.unit}
          disabled={readOnly}
          aria-label="Counts"
          onChange={(e) => onChange({ ...l, unit: e.target.value as LimitUnit })}
          className={sel}
        >
          {units.map((u) => (
            <option key={u} value={u}>
              {LIMIT_UNIT_LABELS[u]}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-meta text-text-muted">{LIMIT_UNIT_LABELS[l.unit]}</span>
      )}
      <select
        value={l.period}
        disabled={readOnly}
        aria-label="Period"
        onChange={(e) => {
          const period = e.target.value as LimitPeriod;
          onChange({ ...l, period, days: period === 'custom' ? (l.days ?? 14) : null });
        }}
        className={sel}
      >
        {PERIODS.map((p) => (
          <option key={p} value={p}>
            {LIMIT_PERIOD_LABELS[p]}
          </option>
        ))}
      </select>
      {l.period === 'custom' ? (
        <input
          type="number"
          min={1}
          max={366}
          value={l.days ?? 14}
          disabled={readOnly}
          aria-label="Days"
          onChange={(e) =>
            onChange({
              ...l,
              days: Math.min(366, Math.max(1, Math.floor(Number(e.target.value) || 1))),
            })
          }
          className={cn(sel, 'w-16 tabular-nums')}
        />
      ) : null}
      <select
        value={l.scope}
        disabled={readOnly}
        aria-label="Whose allowance"
        onChange={(e) => onChange({ ...l, scope: e.target.value as LimitScope })}
        className={sel}
      >
        <option value="member">each person</option>
        <option value="workspace">shared pool</option>
      </select>
      {!readOnly ? (
        <button
          onClick={onRemove}
          aria-label="Remove limit"
          className="grid size-6 place-items-center rounded-full text-text-subtle hover:bg-danger/15 hover:text-danger"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}

function ChoicePicker({
  options,
  allow,
  readOnly,
  onChange,
}: {
  options: { id: string; label: string }[];
  allow: string[] | null;
  readOnly?: boolean;
  onChange: (a: string[] | null) => void;
}) {
  const all = allow === null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-meta text-text-subtle">Allowed:</span>
      <button
        disabled={readOnly}
        onClick={() => onChange(all ? [options[0]!.id] : null)}
        className={cn(
          'h-7 rounded-full border px-3 text-meta',
          all ? 'border-accent bg-accent-soft text-accent' : 'border-border text-text-muted',
        )}
      >
        Everything
      </button>
      {options.map((o) => {
        const on = all || allow.includes(o.id);
        return (
          <button
            key={o.id}
            disabled={readOnly}
            aria-pressed={on}
            onClick={() => {
              const cur = all ? options.map((x) => x.id) : allow;
              const next = on ? cur.filter((x) => x !== o.id) : [...cur, o.id];
              onChange(next.length === options.length ? null : next.length ? next : [o.id]);
            }}
            className={cn(
              'h-7 rounded-full border px-3 text-meta transition-colors',
              on && !all
                ? 'border-success/40 bg-success/15 text-success'
                : on
                  ? 'border-border bg-surface-raised text-text'
                  : 'border-dashed border-border text-text-subtle line-through',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** One feature in share mode: follow the level above, allow, or turn off, plus limits. */
function ShareRow({
  f,
  rule,
  readOnly,
  allocated,
  notYours = false,
  inheritLabel,
  onChange,
}: {
  f: FeatureDefinition;
  rule: RuleDraft | null;
  readOnly?: boolean;
  allocated: FeatureAccess;
  notYours?: boolean;
  inheritLabel: string;
  onChange: (r: RuleDraft | null) => void;
}) {
  const inAllocation = allocated === 'on';
  const canAllow = inAllocation && !notYours;
  const state: 'inherit' | 'on' | 'off' = !rule ? 'inherit' : rule.access === 'off' ? 'off' : 'on';
  const limits = (rule?.limits ?? []) as FeatureLimit[];
  const color = FEATURE_CATEGORY_INFO[f.category].color;
  const choices = [
    {
      id: 'inherit' as const,
      label: inheritLabel,
      icon: CornerLeftUp,
      tone: 'bg-surface-raised text-text ring-border-strong',
    },
    { id: 'on' as const, label: 'Allowed', icon: Check, tone: ACCESS_TONE.on },
    { id: 'off' as const, label: 'Off', icon: EyeOff, tone: ACCESS_TONE.off },
  ];
  const pick = (id: 'inherit' | 'on' | 'off') =>
    onChange(
      id === 'inherit' ? null : { access: id, limits: id === 'on' ? limits : [], allow: null },
    );
  return (
    <li
      className={cn(
        'rounded-lg border bg-surface p-3 sm:p-4',
        rule ? 'border-border-strong shadow-sm' : 'border-border',
        !canAllow && 'opacity-75',
      )}
      style={rule ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
      data-feature={f.key}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label text-text">{f.label}</span>
            {!inAllocation ? (
              <Badge
                tone={allocated === 'locked' ? 'warning' : 'danger'}
                title="SampConnect decides this for your workspace"
              >
                <Lock className="size-3" aria-hidden />
                {allocated === 'locked' ? 'Locked by SampConnect' : 'Not allocated'}
              </Badge>
            ) : notYours ? (
              <Badge tone="warning" title="Admins can only share features they have themselves">
                <Lock className="size-3" aria-hidden />
                You don’t have this
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">{f.description}</p>
        </div>
        <div
          role="radiogroup"
          aria-label={`${f.label} sharing`}
          className="flex shrink-0 flex-wrap rounded-md border border-border bg-bg/40 p-0.5"
        >
          {choices.map((c) => {
            const Icon = c.icon;
            const on = state === c.id;
            const blocked = c.id === 'on' && !canAllow;
            return (
              <button
                key={c.id}
                role="radio"
                aria-checked={on}
                disabled={readOnly || blocked}
                title={
                  blocked
                    ? inAllocation
                      ? 'You can only share features you have yourself'
                      : 'Not in what SampConnect allocated to your workspace'
                    : undefined
                }
                onClick={() => pick(c.id)}
                className={cn(
                  'flex h-7 items-center gap-1 whitespace-nowrap rounded-sm px-2.5 text-meta font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50',
                  on ? `${c.tone} ring-1` : 'text-text-muted hover:text-text',
                )}
              >
                <Icon className="size-3.5" aria-hidden />
                {c.label}
              </button>
            );
          })}
        </div>
      </div>
      {state === 'on' && f.units.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {limits.map((l, i) => (
            <LimitChip
              key={i}
              l={l}
              units={f.units}
              readOnly={readOnly}
              addon={false}
              onChange={(nl) =>
                onChange({ ...rule!, limits: limits.map((x, j) => (j === i ? nl : x)) })
              }
              onRemove={() => onChange({ ...rule!, limits: limits.filter((_, j) => j !== i) })}
            />
          ))}
          {!readOnly && limits.length < 6 ? (
            <button
              onClick={() =>
                onChange({
                  ...rule!,
                  limits: [
                    ...limits,
                    {
                      unit: f.units[0]!,
                      period: 'month',
                      days: null,
                      amount: 100,
                      scope: 'member',
                    },
                  ],
                })
              }
              className="flex h-8 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-meta text-text-muted hover:border-accent hover:text-accent"
            >
              <Plus className="size-3.5" aria-hidden />
              Add a limit
            </button>
          ) : null}
          {!limits.length ? (
            <span className="text-meta text-text-subtle">
              No extra limit (your workspace’s own limits still apply)
            </span>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Removes rules the server would read as "on, unlimited" (except add-on unlocks). */
export function cleanDraft(d: RulesDraft, mode: RulesMode): FeatureRules {
  const out: Record<string, unknown> = {};
  for (const [k, r] of Object.entries(d)) {
    const base = BUILT_IN_FEATURES.find((f) => f.key === k)?.defaultAccess ?? 'on';
    const plain = (r.access ?? base) === base && !(r.limits ?? []).length && !r.allow;
    if (plain && mode !== 'addon' && mode !== 'share') continue;
    out[k] = { access: r.access ?? 'on', limits: r.limits ?? [], allow: r.allow ?? null };
  }
  return out as FeatureRules;
}
