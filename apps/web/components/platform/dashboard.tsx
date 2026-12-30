'use client';
import * as React from 'react';
import { Briefcase, Crown, Rocket, TrendingUp, UserPlus, UserRound, Users } from 'lucide-react';
import {
  FEATURE_CATEGORY_INFO,
  formatMoney,
  signInMethodLabel,
  type PlatformDashboard,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';

const WORK = 'var(--sc-color-accent)';
const PERSONAL = 'var(--sc-color-accent-2)';
const METHOD_COLORS: Record<string, string> = {
  password: '#64748B',
  sso: '#0EA5E9',
  'social:google': '#4285F4',
  'social:linkedin': '#0A66C2',
  'social:facebook': '#1877F2',
  'social:microsoft': '#00A4EF',
  'social:apple': '#111111',
  'social:x': '#111111',
  'social:github': '#24292F',
};

/**
 * People and growth at the top of the Console Admin overview: work and personal accounts,
 * active people, sign-ups, sign-in methods, plans, feature adoption and the largest workspaces.
 */
export function PlatformInsights({
  onOpenOrg,
  onOpenUsers,
}: {
  onOpenOrg?: (tenantId: string) => void;
  onOpenUsers?: () => void;
}) {
  const api = usePlatformApi();
  const [d, setD] = React.useState<PlatformDashboard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .dashboard()
      .then((x) => {
        setD(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs', 'billing', 'entitlements'], () => load());

  if (!d)
    return error ? (
      <p className="rounded-md border border-border bg-surface px-3 py-2 text-meta text-text-muted">
        People and growth couldn’t load: {error}
      </p>
    ) : (
      <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
    );

  const p = d.people;
  const maxDay = Math.max(1, ...d.signups.map((s) => s.work + s.personal));
  const totalMethods = d.signInMethods.reduce((a, m) => a + m.count, 0);
  const maxPlan = Math.max(1, ...d.plans.map((x) => x.subscribers));
  const maxUse = Math.max(1, ...d.adoption.map((a) => a.users));
  const mrr = d.monthlyRevenue.length
    ? d.monthlyRevenue.map((r) => formatMoney(r.amount, r.currency)).join(' · ')
    : '—';
  const workPct = p.total ? Math.round((p.work / p.total) * 100) : 0;

  return (
    <section className="flex flex-col gap-3" data-testid="platform-insights">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div
          className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--sc-color-accent), transparent 70%)' }}
          aria-hidden
        />
        <div className="relative grid gap-5 lg:grid-cols-[1.1fr_1.4fr]">
          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-meta uppercase tracking-wide text-text-subtle">
                  People on SampConnect
                </p>
                <button
                  onClick={onOpenUsers}
                  disabled={!onOpenUsers}
                  className="mt-1 font-display text-[2.5rem] font-extrabold leading-none text-text enabled:hover:text-accent"
                >
                  {p.total.toLocaleString()}
                </button>
                <p className="mt-1 flex items-center gap-1 text-meta text-success">
                  <TrendingUp className="size-3.5" aria-hidden />
                  {p.newLast30Days.toLocaleString()} joined in 30 days
                </p>
              </div>
              <div className="text-right">
                <p className="text-meta text-text-subtle">Monthly revenue</p>
                <p className="font-display text-h2 text-text">{mrr}</p>
              </div>
            </div>
            <div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-raised">
                <span
                  className="transition-[width] duration-700"
                  style={{ width: `${workPct}%`, background: WORK }}
                />
                <span
                  className="transition-[width] duration-700"
                  style={{ width: `${100 - workPct}%`, background: PERSONAL }}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-meta">
                <Legend color={WORK} icon={Briefcase}>
                  {p.work.toLocaleString()} work accounts
                </Legend>
                <Legend color={PERSONAL} icon={UserRound}>
                  {p.personal.toLocaleString()} personal accounts
                </Legend>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Pulse label="Today" value={p.activeToday} of={p.total} />
              <Pulse label="7 days" value={p.active7Days} of={p.total} />
              <Pulse label="30 days" value={p.active30Days} of={p.total} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-meta">
              <Mini label="Workspaces" value={d.workspaces.total} />
              <Mini label="Active" value={d.workspaces.active} />
              <Mini label="New (30 d)" value={d.workspaces.newLast30Days} />
            </div>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-label text-text">
                <UserPlus className="size-4 text-accent" aria-hidden /> New people, last 30 days
              </p>
              <div className="flex gap-3 text-meta">
                <Legend color={WORK}>Work</Legend>
                <Legend color={PERSONAL}>Personal</Legend>
              </div>
            </div>
            <div
              className="mt-3 flex h-36 items-end gap-[3px]"
              role="img"
              aria-label="Sign-ups per day for the last 30 days"
            >
              {d.signups.map((s, i) => {
                const total = s.work + s.personal;
                return (
                  <div
                    key={s.day}
                    className="group relative flex h-full flex-1 flex-col justify-end"
                    title={`${s.day}: ${s.work} work, ${s.personal} personal`}
                  >
                    <div
                      className="flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] transition-[height] duration-700 ease-out"
                      style={{
                        height: `${total ? Math.max(6, (total / maxDay) * 100) : 2}%`,
                        transitionDelay: `${i * 12}ms`,
                      }}
                    >
                      {total ? (
                        <>
                          <span style={{ flex: s.personal, background: PERSONAL }} />
                          <span style={{ flex: s.work, background: WORK }} />
                        </>
                      ) : (
                        <span className="h-full bg-border" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-text-subtle">
              <span>{d.signups[0]?.day.slice(5)}</span>
              <span>Today</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card title="How people sign in" note="Last 30 days">
          {totalMethods ? (
            <>
              <div className="flex h-3 overflow-hidden rounded-full">
                {d.signInMethods.map((m) => (
                  <span
                    key={m.method}
                    title={`${signInMethodLabel(m.method)}: ${m.count}`}
                    style={{
                      flex: m.count,
                      background: METHOD_COLORS[m.method] ?? 'var(--sc-color-accent-2)',
                    }}
                  />
                ))}
              </div>
              <ul className="mt-3 flex flex-col gap-1.5">
                {d.signInMethods.slice(0, 6).map((m) => (
                  <li key={m.method} className="flex items-center gap-2 text-meta">
                    <span
                      className="size-2.5 rounded-sm"
                      style={{ background: METHOD_COLORS[m.method] ?? 'var(--sc-color-accent-2)' }}
                      aria-hidden
                    />
                    <span className="flex-1 text-text">{signInMethodLabel(m.method)}</span>
                    <span className="tabular-nums text-text-muted">
                      {Math.round((m.count / totalMethods) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-meta text-text-subtle">No sign-ins in the last 30 days.</p>
          )}
        </Card>

        <Card title="Plans" note="Workspaces and personal accounts">
          <ul className="flex flex-col gap-2">
            {d.plans.slice(0, 7).map((x) => (
              <li key={`${x.planId}:${x.name}`} className="text-meta">
                <div className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{
                      background:
                        x.color ??
                        (x.audience === 'personal' ? PERSONAL : 'var(--sc-color-text-subtle)'),
                    }}
                    aria-hidden
                  />
                  <span className="flex-1 truncate text-text">{x.name}</span>
                  <span className="text-text-subtle">
                    {x.audience === 'personal' ? 'people' : 'workspaces'}
                  </span>
                  <span className="w-10 text-right tabular-nums text-text">{x.subscribers}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-raised">
                  <span
                    className="block h-full rounded-full transition-[width] duration-700"
                    style={{
                      width: `${(x.subscribers / maxPlan) * 100}%`,
                      background:
                        x.color ??
                        (x.audience === 'personal' ? PERSONAL : 'var(--sc-color-accent)'),
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Most used features" note="People, last 30 days">
          {d.adoption.length ? (
            <ul className="flex flex-col gap-1.5">
              {d.adoption.slice(0, 7).map((a) => (
                <li key={a.key} className="flex items-center gap-2 text-meta">
                  <span className="w-[42%] truncate text-text" title={a.label}>
                    {a.label}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised">
                    <span
                      className="block h-full rounded-full transition-[width] duration-700"
                      style={{
                        width: `${(a.users / maxUse) * 100}%`,
                        background:
                          FEATURE_CATEGORY_INFO[a.category]?.color ?? 'var(--sc-color-accent)',
                      }}
                    />
                  </div>
                  <span className="w-8 text-right tabular-nums text-text-muted">{a.users}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-meta text-text-subtle">
              <Rocket className="size-4" aria-hidden /> Usage appears here as people use features.
            </p>
          )}
        </Card>
      </div>

      {d.topWorkspaces.length ? (
        <Card title="Largest workspaces" note="Console Admin and plan">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {d.topWorkspaces.map((w) => (
              <button
                key={w.tenantId}
                onClick={() => onOpenOrg?.(w.tenantId)}
                disabled={!onOpenOrg}
                className="flex flex-col items-start gap-1 rounded-lg border border-border bg-surface-raised/40 p-3 text-left transition-colors enabled:hover:border-border-strong"
              >
                <span className="w-full truncate text-label text-text">{w.name}</span>
                <span className="flex items-center gap-1 text-meta text-text-muted">
                  <Crown className="size-3.5 text-[#D4A017]" aria-hidden />
                  {w.ownerName ?? 'No owner'}
                </span>
                <span className="flex w-full items-center justify-between text-meta text-text-subtle">
                  <span className="flex items-center gap-1">
                    <Users className="size-3.5" aria-hidden /> {w.members}
                  </span>
                  <span className="truncate">{w.planName ?? 'No plan'}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>
      ) : null}
    </section>
  );
}

function Legend({
  color,
  icon: Icon,
  children,
}: {
  color: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5 text-text-muted">
      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      {Icon ? <Icon className="size-3.5" /> : null}
      {children}
    </span>
  );
}

function Pulse({ label, value, of }: { label: string; value: number; of: number }) {
  const pct = of ? Math.min(100, Math.round((value / of) * 100)) : 0;
  return (
    <div className="rounded-lg border border-border bg-surface-raised/40 px-3 py-2">
      <p className="text-meta text-text-subtle">Active {label.toLowerCase()}</p>
      <p className="font-display text-h3 text-text">{value.toLocaleString()}</p>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-border">
        <span
          className="block h-full rounded-full bg-success transition-[width] duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-surface-raised/50 px-3 py-1.5">
      <span className="font-display text-label text-text">{value.toLocaleString()}</span>{' '}
      <span className="text-text-subtle">{label}</span>
    </div>
  );
}

function Card({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-xl border border-border bg-surface p-4 shadow-sm', className)}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-label text-text">{title}</h3>
        {note ? <span className="text-meta text-text-subtle">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}
