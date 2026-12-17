'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Building2,
  CalendarClock,
  CreditCard,
  Flag,
  HardDrive,
  MessagesSquare,
  MonitorSmartphone,
  PhoneCall,
  Plus,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { formatMoney, type PlatformOverview, type PlatformPermission } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { LogoMark } from '../brand';

const fmt = (v: number) => v.toLocaleString();

/** Counts up to `value` once (instantly when reduced motion is on). */
export function CountUp({
  value,
  format = fmt,
}: {
  value: number;
  format?: (v: number) => string;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = React.useState(reduce ? value : 0);
  const from = React.useRef(0);
  React.useEffect(() => {
    if (reduce) return setShown(value);
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

interface Metric {
  id: string;
  label: string;
  value: number;
  /** Shown instead of a counter (money in several currencies). */
  text?: string;
  note: string;
  icon: LucideIcon;
  color: string;
  warn?: string;
  open?: string;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/**
 * The console's landing view: a hero with live platform state and real counts only. Every
 * number comes from the platform's own data (GET /v1/platform/overview); nothing is estimated.
 */
export function CommandCentre({
  o,
  name,
  healthy,
  can,
  onOpen,
}: {
  o: PlatformOverview;
  name: string;
  healthy: boolean;
  can: (p: PlatformPermission) => boolean;
  onOpen: (tab: string) => void;
}) {
  const reduce = useReducedMotion();
  const a = o.activity;
  const subs = o.subscriptions;
  const paying = subs.active + subs.pastDue;
  const metrics: Metric[] = [
    {
      id: 'orgs',
      label: 'Client workspaces',
      value: o.organizations.total,
      note: `${fmt(o.organizations.active)} active · ${fmt(o.organizations.suspended)} suspended`,
      icon: Building2,
      color: '#3b82f6',
      open: can('orgs.view') ? 'orgs' : undefined,
    },
    {
      id: 'people',
      label: 'People in workspaces',
      value: o.people.active,
      note: a ? `${fmt(a.inactivePeople)} inactive or not joined yet` : 'active accounts',
      icon: UsersRound,
      color: '#8b5cf6',
      open: can('support.view') ? 'users' : undefined,
    },
    {
      id: 'subs',
      label: 'Subscriptions',
      value: paying + subs.trialing,
      note: `${fmt(subs.active)} active · ${fmt(subs.trialing)} trial${a ? ` · ${fmt(a.canceledSubscriptions)} ended` : ''}`,
      warn: subs.pastDue ? `${fmt(subs.pastDue)} payment due` : undefined,
      icon: CreditCard,
      color: '#22c55e',
      open: can('billing.manage') ? 'billing' : undefined,
    },
    {
      id: 'mrr',
      label: 'Monthly recurring revenue',
      value: 0,
      text: o.monthlyRevenue.length
        ? o.monthlyRevenue.map((r) => formatMoney(r.amount, r.currency)).join(' · ')
        : 'No paid plans yet',
      note: o.monthlyRevenue.length
        ? `Yearly ${o.monthlyRevenue.map((r) => formatMoney(r.amount * 12, r.currency)).join(' · ')}`
        : 'Shows once a client pays',
      icon: Wallet,
      color: '#10b981',
      open: can('billing.manage') ? 'billing' : undefined,
    },
    {
      id: 'messages',
      label: 'Messages this week',
      value: o.messagesLast7Days,
      note: a ? `${fmt(a.activeConversations7Days)} active chats this week` : 'across workspaces',
      icon: MessagesSquare,
      color: '#0ea5e9',
    },
    ...(a
      ? [
          {
            id: 'groups',
            label: 'Chats & groups',
            value: a.conversations,
            note: `${fmt(a.groups)} groups and channels`,
            icon: UsersRound,
            color: '#ec4899',
          },
          {
            id: 'meetings',
            label: 'Meetings',
            value: a.meetings.upcoming,
            note: `upcoming · ${fmt(a.meetings.last30Days)} held in 30 days`,
            icon: CalendarClock,
            color: '#f59e0b',
          },
          {
            id: 'calls',
            label: 'Calls this week',
            value: a.callsLast7Days,
            note: 'voice and video',
            icon: PhoneCall,
            color: '#14b8a6',
          },
        ]
      : []),
    {
      id: 'devices',
      label: 'Devices seen this week',
      value: o.devices.seenLast7Days,
      note: `of ${fmt(o.devices.active)} signed in`,
      icon: MonitorSmartphone,
      color: '#6366f1',
    },
    {
      id: 'storage',
      label: 'Files stored',
      value: o.storageBytes,
      text: bytes(o.storageBytes),
      note: 'across all workspaces',
      icon: HardDrive,
      color: '#64748b',
    },
    {
      id: 'reports',
      label: 'Open Network reports',
      value: o.moderation.openReports,
      note: o.moderation.openReports ? 'waiting for review' : 'nothing waiting',
      warn: o.moderation.openReports ? 'needs review' : undefined,
      icon: Flag,
      color: '#f43f5e',
      open: can('moderation') ? 'moderation' : undefined,
    },
  ];

  return (
    <div className="flex flex-col gap-5" data-testid="command-centre">
      <section className="sc-console-hero relative overflow-hidden rounded-[24px] p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="sc-grid-bg absolute inset-0 opacity-50" />
          <div
            className="sc-console-ring right-[-60px] top-[-60px] size-[260px]"
            style={{ ['--dot' as string]: '#fbbf24' }}
          />
          <div
            className="sc-console-ring right-[-10px] top-[-10px] size-[160px]"
            style={{
              ['--dot' as string]: '#34d399',
              animationDirection: 'reverse',
              animationDuration: '24s',
            }}
          />
        </div>
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-meta font-semibold uppercase tracking-[0.24em] text-emerald-300">
              Command centre
            </p>
            <h2 className="mt-2 font-display text-[30px] font-bold leading-tight tracking-tight sm:text-[34px]">
              {greeting()}
              {name ? `, ${name.split(' ')[0]}` : ''}
            </h2>
            <p className="mt-1.5 text-label font-normal text-white/70">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}{' '}
              · {fmt(o.organizations.newLast30Days)} new client
              {o.organizations.newLast30Days === 1 ? '' : 's'} in the last 30 days
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => onOpen('system')}
                className={cn(
                  'flex items-center gap-2 rounded-full border px-3 py-1.5 text-label backdrop-blur',
                  healthy
                    ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-200'
                    : 'border-rose-300/40 bg-rose-500/20 text-rose-100',
                )}
              >
                <span className="relative flex size-2.5">
                  {!reduce ? (
                    <span
                      className={cn(
                        'absolute inline-flex size-full animate-ping rounded-full opacity-70',
                        healthy ? 'bg-emerald-300' : 'bg-rose-300',
                      )}
                    />
                  ) : null}
                  <span
                    className={cn(
                      'relative inline-flex size-2.5 rounded-full',
                      healthy ? 'bg-emerald-300' : 'bg-rose-300',
                    )}
                  />
                </span>
                {healthy ? 'All systems normal' : 'System needs attention'}
              </button>
              {can('orgs.manage') ? (
                <button
                  onClick={() => onOpen('orgs:new')}
                  className="flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-label font-semibold text-[#0b1324] shadow-lg transition-transform hover:-translate-y-0.5"
                >
                  <Plus className="size-4" /> New client
                </button>
              ) : null}
            </div>
          </div>
          <motion.div
            className="relative hidden size-28 shrink-0 place-items-center sm:grid"
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden
          >
            <div className="absolute inset-2 rounded-full bg-emerald-400/30 blur-2xl" />
            <LogoMark className="relative size-20 drop-shadow-[0_14px_30px_rgba(16,185,129,0.6)]" />
          </motion.div>
        </div>
        <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { k: 'Workspaces', v: o.organizations.total },
            { k: 'People', v: o.people.active },
            { k: 'Paying', v: paying },
            { k: 'On trial', v: subs.trialing },
          ].map((x) => (
            <div
              key={x.k}
              className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 backdrop-blur"
            >
              <dt className="text-meta text-white/60">{x.k}</dt>
              <dd className="font-display text-[26px] font-bold leading-tight">
                <CountUp value={x.v} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <ul
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Platform numbers"
      >
        {metrics.map((m, i) => {
          const body = (
            <>
              <div className="flex w-full items-start justify-between gap-3">
                <span className="min-w-0 pt-1 text-meta text-text-muted">{m.label}</span>
                <span
                  className="sc-console-tile size-10 shrink-0"
                  style={{ ['--tile' as string]: m.color }}
                >
                  <m.icon className="size-5" />
                </span>
              </div>
              <span className="mt-1 block max-w-full truncate font-display text-h2 text-text">
                {m.text ?? <CountUp value={m.value} />}
              </span>
              <span
                className={cn(
                  'mt-1 block max-w-full truncate text-meta',
                  m.warn ? 'text-warning' : 'text-text-subtle',
                )}
                title={m.warn ? `${m.warn} · ${m.note}` : m.note}
              >
                {m.warn ? `${m.warn} · ` : ''}
                {m.note}
              </span>
              <span
                className="absolute inset-x-0 bottom-0 h-[3px] rounded-b-2xl opacity-80"
                style={{ background: `linear-gradient(90deg, ${m.color}, transparent)` }}
                aria-hidden
              />
            </>
          );
          const cls =
            'group relative flex h-full w-full flex-col items-start overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition-[transform,box-shadow,border-color] duration-200';
          return (
            <li
              key={m.id}
              className="sc-console-kpi"
              style={{ animationDelay: `${i * 40}ms` }}
              data-testid={`metric-${m.id}`}
            >
              {m.open ? (
                <button
                  onClick={() => onOpen(m.open!)}
                  className={cn(
                    cls,
                    'hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md',
                  )}
                >
                  {body}
                </button>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="flex items-center gap-1.5 text-meta text-text-subtle">
        <Activity className="size-3.5" aria-hidden /> Real counts from the platform’s own data,
        refreshed every 30 seconds. SampConnect Network and the console team aren’t counted.
      </p>
    </div>
  );
}

const bytes = (b: number) =>
  b >= 1024 ** 4
    ? `${(b / 1024 ** 4).toFixed(1)} TB`
    : b >= 1024 ** 3
      ? `${(b / 1024 ** 3).toFixed(1)} GB`
      : `${Math.round(b / 1024 ** 2)} MB`;
