'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CalendarClock, FileText, LifeBuoy, PartyPopper, RefreshCw, X } from 'lucide-react';
import { partnerAppName, uuidv7, type MyPlanExpiry } from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { useI18n } from '@sampledge/i18n/react';
import { OPEN_MODULE_EVENT, PLAN_LOCKED_EVENT, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Asked again this often, so a reminder turns into the expired card on the day. */
const EVERY_MS = 10 * 60_000;
const LS = 'sampconnect.plan-expiry.v1';

/** What this browser already showed: banners closed for a day, the expired card, "Welcome back!". */
function seen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
function remember(key: string) {
  try {
    const s = seen();
    // Older than 60 days is gone, so the store stays small.
    for (const [k, v] of Object.entries(s)) if (Date.now() - v > 60 * 86_400_000) delete s[k];
    localStorage.setItem(LS, JSON.stringify({ ...s, [key]: Date.now() }));
  } catch {
    /* private mode: shown again next time */
  }
}
const today = () => new Date().toISOString().slice(0, 10);

/** Calm blue far from the end, amber in the last week, red on the last days. */
export function urgencyColour(daysLeft: number | null): string {
  if (daysLeft === null || daysLeft >= 15) return '#3b82f6';
  if (daysLeft >= 3) return '#f59e0b';
  return '#ef4444';
}

/** Fewer moving parts on slow phones (few cores or little memory). */
function lowEnd(): boolean {
  if (typeof navigator === 'undefined') return true;
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 2;
}

const open = (module: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_MODULE_EVENT, { detail: module }));

/**
 * Plan expiry for the organization's people (docs/plan-expiry.md): reminder banners before the end date, the
 * "Your Subscription Has Expired!" card once it ends, and "Welcome back!" once after renewal. The server enforces
 * the lock; this shows where things stand and the way out. Every animation plays once and respects reduce motion.
 */
export function PlanExpiryGate() {
  const { tokenFor, personal } = useAuth();
  const [state, setState] = React.useState<MyPlanExpiry | null>(null);
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const [minimised, setMinimised] = React.useState(false);

  React.useEffect(() => {
    if (personal) return;
    let alive = true;
    const check = async () => {
      try {
        const token = await tokenFor('current');
        if (!token) return;
        const s = await apiRequest<MyPlanExpiry>('GET', '/v1/plan-expiry', { token });
        if (alive) setState(s);
      } catch {
        /* offline or an older server: asked again later */
      }
    };
    void check();
    const timer = setInterval(() => void check(), EVERY_MS);
    const on = () => {
      setMinimised(false);
      void check();
    };
    const onVisible = () => document.visibilityState === 'visible' && void check();
    window.addEventListener(PLAN_LOCKED_EVENT, on);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener(PLAN_LOCKED_EVENT, on);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [personal, tokenFor]);

  if (!state) return null;
  const s = seen();
  const close = (key: string) => {
    remember(key);
    bump();
  };

  if (
    state.renewedAt &&
    (state.stage === 'active' || state.stage === 'reminder' || state.stage === 'none')
  ) {
    const key = `welcome:${state.renewedAt}`;
    if (!s[key]) return <WelcomeBack state={state} onClose={() => close(key)} />;
  }
  if (state.stage === 'reminder' && state.reminderDay !== null) {
    const key = `reminder:${state.endsAt}:${state.reminderDay}:${today()}`;
    return s[key] ? null : <ReminderBanner state={state} onClose={() => close(key)} />;
  }
  if (state.stage === 'grace') {
    const key = `grace:${state.endsAt}:${today()}`;
    return s[key] ? null : <ExpiredCard state={state} onClose={() => close(key)} />;
  }
  if (state.stage === 'locked' && state.access !== 'full') {
    // Read only: the card can make room for reading history; a slim bar stays.
    if (minimised && state.access === 'read_only')
      return <LockedBar state={state} onOpen={() => setMinimised(false)} />;
    return (
      <ExpiredCard
        state={state}
        onClose={state.access === 'read_only' ? () => setMinimised(true) : undefined}
      />
    );
  }
  return null;
}

// ─── Reminder banner ─────────────────────────────────────────────────────────

function CountdownRing({
  daysLeft,
  colour,
  size = 36,
}: {
  daysLeft: number;
  colour: string;
  size?: number;
}) {
  const reduce = useReducedMotion();
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const part = Math.max(0.04, Math.min(1, daysLeft / 30));
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden
      className="shrink-0"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.15}
        strokeWidth={3}
      />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={colour}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={c}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        initial={{ strokeDashoffset: reduce ? c * (1 - part) : c }}
        animate={{ strokeDashoffset: c * (1 - part) }}
        transition={{ duration: reduce ? 0 : 1.1, ease: 'easeOut' }}
      />
      <text
        x="50%"
        y="54%"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={size * 0.34}
        fontWeight={600}
        fill={colour}
      >
        {Math.max(0, daysLeft)}
      </text>
    </svg>
  );
}

function RenewActions({ state, compact }: { state: MyPlanExpiry; compact?: boolean }) {
  const { t } = useI18n();
  if (!state.canRenew)
    return (
      <span className="text-label text-text-subtle" data-testid="plan-ask-owner">
        {state.ownerName
          ? t('Ask your organization owner ({name}) to renew.', { name: state.ownerName })
          : t('Ask your organization owner to renew.')}
      </span>
    );
  if (state.renewIn === 'sampforce')
    return (
      <span className="text-label text-text-subtle" data-testid="plan-renew-sampforce">
        {t('Renew in SampForce: Billing → Subscription.')}
      </span>
    );
  if (state.renewIn === 'sampbidx')
    return (
      <span className="text-label text-text-subtle" data-testid="plan-renew-sampbidx">
        {t('Renew in SampBidx.')}
      </span>
    );
  if (state.renewIn === 'samptrek')
    return (
      <span className="text-label text-text-subtle" data-testid="plan-renew-samptrek">
        {t('Renew in SampTrek.')}
      </span>
    );
  if (state.renewIn !== 'sampconnect')
    return (
      <span className="text-label text-text-subtle" data-testid="plan-renew-app">
        {t('Renew in {app}.', { app: partnerAppName(state.renewIn) })}
      </span>
    );
  return (
    <Button size="sm" onClick={() => open('billing')} data-testid="plan-renew">
      <RefreshCw className="size-3.5" aria-hidden />
      {compact ? t('Renew') : t('Renew now')}
    </Button>
  );
}

function ReminderBanner({ state, onClose }: { state: MyPlanExpiry; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const reduce = useReducedMotion();
  const colour = urgencyColour(state.daysLeft);
  const days = Math.max(0, state.daysLeft ?? 0);
  return (
    <motion.div
      role="status"
      data-testid="plan-reminder"
      initial={reduce ? false : { y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="fixed inset-x-0 top-0 z-[70] flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b bg-surface px-4 py-2 text-label font-normal text-text shadow-md"
      style={{ borderColor: colour, boxShadow: `inset 4px 0 0 ${colour}` }}
    >
      <CountdownRing daysLeft={days} colour={colour} />
      <span>
        {days === 0
          ? t('{plan} ends today ({date}).', {
              plan: state.planName ?? t('Your plan'),
              date: fmt.date(state.endsAt!),
            })
          : t('{plan} ends in {count, plural, one {# day} other {# days}} ({date}).', {
              plan: state.planName ?? t('Your plan'),
              count: days,
              date: fmt.date(state.endsAt!),
            })}
        {state.message ? <span className="ms-1 text-text-subtle">{state.message}</span> : null}
      </span>
      <RenewActions state={state} compact />
      <Button size="sm" variant="secondary" onClick={() => open('help')} data-testid="plan-support">
        <LifeBuoy className="size-3.5" aria-hidden />
        {t('Contact Support')}
      </Button>
      <button
        type="button"
        aria-label={t('Remind me tomorrow')}
        onClick={onClose}
        className="rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
      >
        <X className="size-4" />
      </button>
    </motion.div>
  );
}

// ─── Expired card ────────────────────────────────────────────────────────────

/** A padlock whose shackle closes once. */
function ClosingLock({ colour }: { colour: string }) {
  const reduce = useReducedMotion();
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
      <motion.path
        d="M20 30 V20 a12 12 0 0 1 24 0 V30"
        fill="none"
        stroke={colour}
        strokeWidth={5}
        strokeLinecap="round"
        initial={reduce ? false : { y: -9 }}
        animate={{ y: 0 }}
        transition={{ delay: 0.35, duration: 0.45, ease: [0.3, 1.4, 0.5, 1] }}
      />
      <rect x="12" y="29" width="40" height="28" rx="7" fill={colour} />
      <circle cx="32" cy="42" r="4" fill="white" />
      <rect x="30.5" y="43" width="3" height="7" rx="1.5" fill="white" />
    </svg>
  );
}

function ExpiredCard({ state, onClose }: { state: MyPlanExpiry; onClose?: () => void }) {
  const { t, fmt } = useI18n();
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const { tokenFor } = useAuth();
  const [asking, setAsking] = React.useState(false);
  const locked = state.stage === 'locked';
  const colour = locked ? '#ef4444' : '#f59e0b';

  const quotation = async () => {
    setAsking(true);
    try {
      const token = await tokenFor('current');
      await apiRequest('POST', '/v1/support/queries', {
        token,
        body: {
          clientId: uuidv7(),
          subject: t('Quotation to renew {plan}', { plan: state.planName ?? t('our plan') }),
          body: t('Please send us a quotation to renew {plan}. It ended on {date}.', {
            plan: state.planName ?? t('our plan'),
            date: fmt.date(state.endsAt!),
          }),
          topic: 'account',
          route: 'platform',
        },
      });
      toast({
        title: t('Quotation requested. SampConnect will answer in Help → Support.'),
        tone: 'success',
      });
    } catch {
      toast({ title: t('That didn’t go through. Please try Chat with Support.'), tone: 'danger' });
    } finally {
      setAsking(false);
    }
  };

  const paused = locked
    ? state.access === 'read_only'
      ? t('Calls, meetings and new messages are paused. You can still read every chat and file.')
      : t('SampConnect is locked until the plan is renewed.')
    : t('Everything still works during the grace period. After it, calls and new messages pause.');

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 p-3 sm:items-center"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-expired-title"
      data-testid="plan-expired"
    >
      <motion.div
        initial={reduce ? false : { y: 48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1, duration: 0.4, ease: 'easeOut' }}
        className="relative w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-2xl"
      >
        {onClose ? (
          <button
            type="button"
            aria-label={locked ? t('Read history') : t('Continue for now')}
            onClick={onClose}
            className="absolute end-3 top-3 rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
          >
            <X className="size-4" />
          </button>
        ) : null}
        <div className="mx-auto mb-3 flex justify-center">
          <ClosingLock colour={colour} />
        </div>
        <h2 id="plan-expired-title" className="text-title font-semibold text-text">
          {t('Your Subscription Has Expired!')}
        </h2>
        <dl className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-x-3 gap-y-1 text-start text-label">
          <dt className="text-text-subtle">{t('Plan')}</dt>
          <dd className="font-medium text-text">{state.planName ?? '—'}</dd>
          <dt className="text-text-subtle">{t('Ended on')}</dt>
          <dd className="font-medium text-text">{fmt.date(state.endsAt!)}</dd>
          <dt className="text-text-subtle">{t('Grace period')}</dt>
          <dd className="font-medium" style={{ color: colour }} data-testid="plan-grace-left">
            {locked
              ? t('Over')
              : t('{count, plural, one {# day left} other {# days left}}', {
                  count: state.graceDaysLeft ?? 0,
                })}
          </dd>
        </dl>
        <p className="mt-4 text-body text-text">{paused}</p>
        <p className="mt-1 text-label text-text-subtle">
          {t('Nothing has been deleted. Chat with Support keeps working.')}
        </p>
        {state.message ? <p className="mt-2 text-label text-text">{state.message}</p> : null}
        <div className="mt-5 flex flex-col items-center gap-2">
          <RenewActions state={state} />
          <div className="flex flex-wrap justify-center gap-2">
            {state.canRenew && state.renewIn === 'sampconnect' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void quotation()}
                disabled={asking}
                data-testid="plan-quotation"
              >
                <FileText className="size-3.5" aria-hidden />
                {t('Request quotation')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onClose?.();
                open('help');
              }}
              data-testid="plan-chat-support"
            >
              <LifeBuoy className="size-3.5" aria-hidden />
              {t('Chat with Support')}
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function LockedBar({ state, onOpen }: { state: MyPlanExpiry; onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      data-testid="plan-locked-bar"
      className="fixed inset-x-0 bottom-0 z-[70] flex flex-wrap items-center justify-center gap-3 border-t border-danger/40 bg-surface px-4 py-2 text-label text-text shadow-[0_-4px_12px_rgba(0,0,0,0.08)]"
    >
      <CalendarClock className="size-4 text-danger" aria-hidden />
      {t('Read only: the plan has ended. Calls and new messages are paused.')}
      <RenewActions state={state} compact />
      <Button size="sm" variant="secondary" onClick={onOpen}>
        {t('Details')}
      </Button>
    </div>
  );
}

// ─── Welcome back ────────────────────────────────────────────────────────────

const BITS = ['#3b82f6', '#22c55e', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

function WelcomeBack({ state, onClose }: { state: MyPlanExpiry; onClose: () => void }) {
  const { t, fmt } = useI18n();
  const reduce = useReducedMotion();
  const [bits] = React.useState(() => (reduce ? 0 : lowEnd() ? 8 : 18));
  React.useEffect(() => {
    const timer = setTimeout(onClose, 9000);
    return () => clearTimeout(timer);
  }, [onClose]);
  return (
    <motion.div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-3"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-welcome-title"
      data-testid="plan-welcome-back"
      onClick={onClose}
    >
      {Array.from({ length: bits }, (_, i) => {
        const angle = (i / bits) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            aria-hidden
            className="pointer-events-none absolute size-2.5 rounded-sm"
            style={{ background: BITS[i % BITS.length], left: '50%', top: '45%' }}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
            animate={{
              x: Math.cos(angle) * (140 + (i % 3) * 40),
              y: Math.sin(angle) * (110 + (i % 4) * 30) + 60,
              opacity: 0,
              rotate: 200,
            }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
          />
        );
      })}
      <motion.div
        initial={reduce ? false : { scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="relative w-full max-w-sm rounded-2xl border border-border bg-surface p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <PartyPopper className="mx-auto size-10 text-success" aria-hidden />
        <h2 id="plan-welcome-title" className="mt-2 text-title font-semibold text-text">
          {t('Welcome back!')}
        </h2>
        <p className="mt-2 text-body text-text">
          {state.endsAt
            ? t('{plan} is renewed until {date}. Everything is unlocked.', {
                plan: state.planName ?? t('Your plan'),
                date: fmt.date(state.endsAt),
              })
            : t('Your plan is renewed. Everything is unlocked.')}
        </p>
        <Button className="mt-4" onClick={onClose}>
          {t('Carry on')}
        </Button>
      </motion.div>
    </motion.div>
  );
}
