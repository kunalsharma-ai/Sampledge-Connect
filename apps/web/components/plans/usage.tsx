'use client';
import * as React from 'react';
import { ArrowUpRight, Crown, Gauge, Lock, Sparkles } from 'lucide-react';
import {
  BUILT_IN_FEATURES,
  LIMIT_PERIOD_LABELS,
  LIMIT_UNIT_LABELS,
  type ApiError,
  type LimitUsage,
  type MyEntitlements,
  type PlanBlockDetails,
  withAppLayout,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, cn } from '@sampledge/ui';
import { PLAN_BLOCK_EVENT } from '@/lib/api';
import { isConnect } from '@/lib/connect-mode';
import { useAppLayout } from '@/lib/app-layout';
import { useEngineChange } from '@/lib/engine';
import { useEntitlementsApi } from './api';
import { useOnScreenEvent } from '@/lib/account-events';

const labelOf = (key: string) => BUILT_IN_FEATURES.find((f) => f.key === key)?.label ?? key;

/**
 * The signed-in person's plan, features and usage (GET /v1/me/entitlements), kept live:
 * plan changes, catalogue changes and usage warnings arrive as `entitlements:changed`.
 */
export function useMyEntitlements(opts: { skipUsage?: boolean } = {}): MyEntitlements | null {
  const api = useEntitlementsApi();
  const [e, setE] = React.useState<MyEntitlements | null>(null);
  const load = React.useCallback(() => {
    api
      .mine()
      .then(setE)
      .catch(() => undefined);
  }, [api]);
  React.useEffect(load, [load]);
  // The menu doesn't change with usage: it skips those (frequent) events.
  const skipUsage = !!opts.skipUsage;
  useEngineChange(['entitlements'], (ev) => {
    if (skipUsage && ev.type === 'entitlements' && ev.reason === 'usage') return;
    load();
  });
  const layout = useAppLayout();
  return React.useMemo(() => withAppLayout(e, layout), [e, layout]);
}

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function UsageMeter({
  l,
  color = 'var(--sc-color-accent)',
}: {
  l: LimitUsage;
  color?: string;
}) {
  const pct = l.amount ? Math.min(100, (l.used / l.amount) * 100) : 100;
  const tone = pct >= 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : color;
  const per = l.period === 'custom' ? `every ${l.days} days` : LIMIT_PERIOD_LABELS[l.period];
  return (
    <div>
      <div className="mb-1 flex items-baseline gap-2 text-meta">
        <span className="tabular-nums text-text">
          {l.used.toLocaleString()} / {l.amount.toLocaleString()} {LIMIT_UNIT_LABELS[l.unit]}
        </span>
        <span className="text-text-subtle">
          {per}
          {l.scope === 'workspace' ? ', shared' : ''}
        </span>
        <span className="ml-auto text-text-subtle">resets {when(l.resetsAt)}</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-raised"
        role="meter"
        aria-valuenow={l.used}
        aria-valuemax={l.amount}
        aria-valuemin={0}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%`, background: tone }}
        />
      </div>
    </div>
  );
}

/** Settings → Plan & usage: what your plan includes and how much you have left. */
export function PlanUsageCard() {
  const e = useMyEntitlements();
  if (!e) return null;
  const limited = Object.values(e.features).filter((f) => f.limits.length);
  const locked = Object.values(e.features).filter((f) => f.access === 'locked');
  if (!e.plan && !limited.length && !locked.length) return null;
  return (
    <section
      className="mb-4 overflow-hidden rounded-xl border border-border bg-surface"
      data-testid="plan-usage"
    >
      <div
        className="flex flex-wrap items-center gap-3 p-4"
        style={{
          background: `linear-gradient(120deg, ${e.plan?.color ?? '#12825c'}26, transparent 70%)`,
        }}
      >
        <span
          className="grid size-10 place-items-center rounded-xl text-white shadow"
          style={{ background: e.plan?.color ?? '#12825c' }}
        >
          <Crown className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-meta text-text-subtle">
            {e.audience === 'workspace' ? 'Your workspace plan' : 'Your personal plan'}
          </span>
          <span className="block font-display text-h3 text-text">
            {e.plan?.name ?? 'SampConnect'}
          </span>
        </span>
        {e.upgradeBy && e.audience === 'workspace' ? <UpgradeHint by={e.upgradeBy} /> : null}
      </div>
      {limited.length ? (
        <div className="grid gap-3 border-t border-border p-4 sm:grid-cols-2">
          {limited.map((f) => (
            <div
              key={f.key}
              className={cn(
                'rounded-lg border p-3',
                f.exhausted
                  ? 'border-danger/40'
                  : f.warning
                    ? 'border-warning/40'
                    : 'border-border',
              )}
            >
              <p className="mb-2 flex items-center gap-2 text-label text-text">
                <Gauge className="size-4 text-accent" /> {labelOf(f.key)}
                {f.exhausted ? (
                  <Badge tone="danger">Used up</Badge>
                ) : f.warning ? (
                  <Badge tone="warning">Almost used</Badge>
                ) : null}
              </p>
              <div className="flex flex-col gap-2">
                {f.limits.map((l, i) => (
                  <UsageMeter key={i} l={l} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {locked.length ? (
        <div className="border-t border-border p-4">
          <p className="mb-2 text-meta text-text-subtle">Available on a higher plan</p>
          <div className="flex flex-wrap gap-1.5">
            {locked.map((f) => (
              <span
                key={f.key}
                className="flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-meta text-text"
              >
                <Lock className="size-3 text-warning" /> {labelOf(f.key)}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function UpgradeHint({ by }: { by: 'me' | 'owner' }) {
  return by === 'me' ? (
    <Button
      size="sm"
      onClick={() => window.dispatchEvent(new CustomEvent('sampconnect:open-billing'))}
    >
      <Sparkles /> Upgrade
    </Button>
  ) : (
    <span className="text-meta text-text-muted">Ask your workspace owner to upgrade</span>
  );
}

/**
 * The upgrade prompt: shown whenever the server refuses something because of the plan,
 * with what was blocked, the limit and when it resets, and the plans that include more.
 */
export function UpgradePrompt() {
  const [block, setBlock] = React.useState<(ApiError & { details: PlanBlockDetails }) | null>(null);
  const e = useMyEntitlements();
  useOnScreenEvent<ApiError & { details: PlanBlockDetails }>(PLAN_BLOCK_EVENT, setBlock);
  const d = block?.details;
  // Members of a panel have no plans.
  if (isConnect()) return null;
  return (
    <Dialog open={!!block} onOpenChange={(o) => (o ? null : setBlock(null))}>
      <DialogContent
        title={
          d?.kind === 'limit'
            ? `You’ve reached your ${d.label.toLowerCase()} limit`
            : `${d?.label ?? 'This'} isn’t in your plan`
        }
        description={block?.message}
      >
        <div className="flex flex-col gap-4" data-testid="upgrade-prompt">
          {d?.limit ? <UsageMeter l={d.limit} /> : null}
          {e?.upgrades.length ? (
            <div>
              <p className="mb-2 text-meta text-text-subtle">Plans with more</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {e.upgrades.slice(0, 4).map((p) => (
                  <div
                    key={p.planId}
                    className="flex items-center gap-2 rounded-lg border border-border p-3"
                  >
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: p.color ?? '#12825c' }}
                    />
                    <span className="min-w-0 flex-1 truncate text-label text-text">{p.name}</span>
                    {p.highlight ? <Badge tone="accent">{p.highlight}</Badge> : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBlock(null)}>
              Not now
            </Button>
            {d?.upgradeBy === 'me' && e?.audience === 'workspace' ? (
              <Button
                onClick={() => {
                  setBlock(null);
                  window.dispatchEvent(new CustomEvent('sampconnect:open-billing'));
                }}
              >
                <ArrowUpRight /> See plans
              </Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
