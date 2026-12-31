'use client';
import * as React from 'react';
import { CalendarPlus, LockOpen, MessageSquare, RefreshCw, Save } from 'lucide-react';
import {
  PLAN_EXPIRY_STAGES,
  PLAN_EXPIRY_STAGE_LABEL,
  PLAN_LOCK_MODES,
  PLAN_LOCK_MODE_LABEL,
  PlanExpiryRulesSchema,
  type PlanExpiryConsoleView,
  type PlanExpiryOrgRow,
  type PlanExpiryRules,
  type PlanExpiryStage,
  type PlanLockMode,
} from '@sampledge/contracts';
import { Badge, Button, Input, Switch, useToast, LogoLoader } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { urgencyColour } from '@/components/workspace/plan-expiry-gate';
import { errorText, usePlatformChange } from './api';

const FIELD =
  'w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const STAGE_TONE: Record<PlanExpiryStage, string> = {
  none: '#64748b',
  active: '#22c55e',
  reminder: '#f59e0b',
  grace: '#f97316',
  locked: '#ef4444',
};

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
/** The date field speaks local dates; the end of that day is kept. */
const fromDay = (v: string) => new Date(`${v}T23:59:59`).toISOString();

/**
 * Console → Subscriptions & billing → Plan expiry (docs/plan-expiry.md): the default rules for every organization,
 * the "Expiring soon" list with Extend, Renew, Unlock and Message, and each organization's own rules.
 */
export function PlanExpiryTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<PlanExpiryConsoleView | null>(null);
  const [rules, setRules] = React.useState<PlanExpiryRules | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<PlanExpiryStage | 'all'>('all');
  const [busy, setBusy] = React.useState(false);

  const req = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const load = React.useCallback(() => {
    req<PlanExpiryConsoleView>('GET', '/v1/platform/plan-expiry')
      .then((v) => {
        setView(v);
        setRules((r) => r ?? v.rules);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [req]);
  React.useEffect(load, [load]);
  usePlatformChange(['billing'], () => load());

  const act = async (label: string, path: string, body: unknown, method = 'POST') => {
    setBusy(true);
    try {
      const v = await req<PlanExpiryConsoleView>(method, path, body);
      setView(v);
      toast({ title: label, tone: 'success' });
    } catch (e) {
      toast({ title: 'Not done', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-body text-danger">{error}</p>;
  if (!view || !rules) return <LogoLoader label="Loading…" size="sm" row />;
  const check = PlanExpiryRulesSchema.safeParse(rules);
  const rows = view.orgs.filter((o) => filter === 'all' || o.state.stage === filter);

  return (
    <div className="space-y-6" data-testid="console-plan-expiry">
      <section className="rounded-xl border border-border bg-surface p-4">
        <h3 className="text-title font-semibold text-text">Default rules</h3>
        <p className="mt-1 text-label text-text-subtle">
          Apply to every organization with an end date: plans the Console Admin assigned by hand,
          and organizations made by SampForce (they follow their SampForce plan dates). Reminders,
          grace, lock and unlock all happen by themselves from the end date, on the server&apos;s
          clock. Nothing is ever deleted.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-3 text-body text-text">
            <Switch
              checked={rules.enabled}
              onChange={(v) => setRules({ ...rules, enabled: v })}
              label="Lock when a plan ends"
            />
            Lock when a plan ends
          </label>
          <label className="flex items-center gap-3 text-body text-text">
            <Switch
              checked={rules.emails}
              onChange={(v) => setRules({ ...rules, emails: v })}
              label="Email Super Admins"
            />
            Email the Super Admins (owner and admins) at each stage
          </label>
          <label className="text-label text-text-subtle">
            Reminder days before the end
            <Input
              className="mt-1"
              value={rules.reminderDays.join(', ')}
              onChange={(e) =>
                setRules({
                  ...rules,
                  reminderDays: e.target.value
                    .split(/[,\s]+/)
                    .filter(Boolean)
                    .map(Number)
                    .filter((n) => Number.isFinite(n)),
                })
              }
              data-testid="rules-reminders"
            />
          </label>
          <label className="text-label text-text-subtle">
            Grace days after the end (everything still works)
            <Input
              className="mt-1"
              type="number"
              min={0}
              max={60}
              value={rules.graceDays}
              onChange={(e) => setRules({ ...rules, graceDays: Number(e.target.value) })}
            />
          </label>
          <label className="text-label text-text-subtle">
            After the grace period
            <select
              className={`${FIELD} mt-1`}
              value={rules.lockMode}
              onChange={(e) => setRules({ ...rules, lockMode: e.target.value as PlanLockMode })}
            >
              {PLAN_LOCK_MODES.map((m) => (
                <option key={m} value={m}>
                  {PLAN_LOCK_MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
          {(['reminder', 'expired', 'locked'] as const).map((k) => (
            <label key={k} className="text-label text-text-subtle">
              Extra words on the{' '}
              {k === 'reminder' ? 'reminders' : k === 'expired' ? 'expired card' : 'locked card'}
              <Input
                className="mt-1"
                value={rules.messages[k]}
                placeholder="Optional, e.g. a phone number"
                onChange={(e) =>
                  setRules({ ...rules, messages: { ...rules.messages, [k]: e.target.value } })
                }
              />
            </label>
          ))}
        </div>
        {!check.success ? (
          <p className="mt-2 text-label text-danger">{check.error.issues[0]?.message}</p>
        ) : null}
        <Button
          className="mt-4"
          disabled={!online || busy || !check.success}
          onClick={() =>
            void act('Rules saved', '/v1/platform/plan-expiry/rules', check.data, 'PUT')
          }
        >
          <Save className="size-4" aria-hidden /> Save rules
        </Button>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-title font-semibold text-text">Expiring soon</h3>
          <div className="flex flex-wrap gap-1">
            {(['all', ...PLAN_EXPIRY_STAGES] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`rounded-full border px-3 py-1 text-label ${filter === s ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-subtle'}`}
              >
                {s === 'all'
                  ? `All ${view.orgs.length}`
                  : `${PLAN_EXPIRY_STAGE_LABEL[s]} ${view.counts[s]}`}
              </button>
            ))}
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="mt-4 text-body text-text-subtle">No organizations here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {rows.map((o) => (
              <OrgRow key={o.tenantId} o={o} disabled={!online || busy} act={act} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-label text-text-subtle">
          Every change here is in the Audit log, and in the organization&apos;s own audit log.
        </p>
      </section>
    </div>
  );
}

function OrgRow({
  o,
  disabled,
  act,
}: {
  o: PlanExpiryOrgRow;
  disabled: boolean;
  act: (label: string, path: string, body: unknown, method?: string) => Promise<void>;
}) {
  const [date, setDate] = React.useState(() => inDays(30).slice(0, 10));
  const [text, setText] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const base = `/v1/platform/plan-expiry/orgs/${encodeURIComponent(o.tenantId)}`;
  const s = o.state;
  return (
    <li className="py-3" data-testid="expiry-row">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="inline-block size-2.5 rounded-full"
          style={{ background: STAGE_TONE[s.stage] }}
          aria-hidden
        />
        <span className="font-medium text-text">{o.name}</span>
        <Badge>{PLAN_EXPIRY_STAGE_LABEL[s.stage]}</Badge>
        {s.access !== 'full' ? (
          <Badge tone="danger">{s.access === 'read_only' ? 'Read only' : 'Locked'}</Badge>
        ) : null}
        {s.unlockedUntil ? <Badge>Unlocked until {day(s.unlockedUntil)}</Badge> : null}
        {o.partner ? <Badge>From {o.partner}</Badge> : null}
        <span className="text-label text-text-subtle">
          {o.planName ?? 'No plan'} · ends {day(s.endsAt)}
          {s.daysLeft !== null ? (
            <span style={{ color: urgencyColour(s.daysLeft) }}>
              {' '}
              ({s.daysLeft >= 0 ? `${s.daysLeft} days left` : `${-s.daysLeft} days ago`})
            </span>
          ) : null}
          {o.override ? ' · own rules' : ''}
        </span>
        <Button
          size="sm"
          variant="secondary"
          className="ms-auto"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Close' : 'Actions'}
        </Button>
      </div>
      {open ? (
        <div className="mt-3 grid gap-3 rounded-lg bg-surface-raised p-3 sm:grid-cols-2">
          <label className="text-label text-text-subtle">
            Date
            <input
              type="date"
              className={`${FIELD} mt-1`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <Button
              size="sm"
              disabled={disabled}
              onClick={() =>
                void act(`${o.name}: extended`, `${base}/extend`, { until: fromDay(date) })
              }
            >
              <CalendarPlus className="size-3.5" aria-hidden /> Extend
            </Button>
            <Button
              size="sm"
              disabled={disabled || !!o.partner}
              title={o.partner ? `Renew it in ${o.partner}` : undefined}
              onClick={() =>
                void act(`${o.name}: renewed`, `${base}/renew`, { endsAt: fromDay(date) })
              }
            >
              <RefreshCw className="size-3.5" aria-hidden /> Renew
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() =>
                void act(
                  s.unlockedUntil ? `${o.name}: unlock taken back` : `${o.name}: unlocked`,
                  `${base}/unlock`,
                  { until: s.unlockedUntil ? null : fromDay(date) },
                )
              }
            >
              <LockOpen className="size-3.5" aria-hidden />{' '}
              {s.unlockedUntil ? 'Take unlock back' : 'Unlock until date'}
            </Button>
          </div>
          <label className="text-label text-text-subtle sm:col-span-2">
            Message to everyone in {o.name} (in the app, and by email to its Super Admins)
            <div className="mt-1 flex gap-2">
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Your quotation is ready…"
              />
              <Button
                size="sm"
                disabled={disabled || !text.trim()}
                onClick={() =>
                  void act('Message sent', `${base}/message`, { text }).then(() => setText(''))
                }
              >
                <MessageSquare className="size-3.5" aria-hidden /> Message
              </Button>
            </div>
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <span className="text-label text-text-subtle">Own rules:</span>
            {PLAN_LOCK_MODES.map((m) => (
              <Button
                key={m}
                size="sm"
                variant={o.override?.lockMode === m ? 'primary' : 'secondary'}
                disabled={disabled}
                onClick={() =>
                  void act(
                    'Own rules saved',
                    `${base}/override`,
                    { override: { ...o.override, lockMode: m } },
                    'PUT',
                  )
                }
              >
                {m === 'read_only' ? 'Read only' : 'Full lock'}
              </Button>
            ))}
            <Button
              size="sm"
              variant={o.override?.enabled === false ? 'primary' : 'secondary'}
              disabled={disabled}
              onClick={() =>
                void act(
                  'Own rules saved',
                  `${base}/override`,
                  { override: { ...o.override, enabled: false } },
                  'PUT',
                )
              }
            >
              Never lock
            </Button>
            {o.override ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() =>
                  void act('Back to the defaults', `${base}/override`, { override: null }, 'PUT')
                }
              >
                Use the defaults
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}
