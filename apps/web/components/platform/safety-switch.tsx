'use client';
import * as React from 'react';
import { LockOpen, Power, Search, ShieldCheck, ShieldAlert } from 'lucide-react';
import {
  SAFETY_CATEGORY_INFO,
  platformCan,
  type PlatformMe,
  type SafetyAccountPage,
  type SafetyAccountRow,
  type SafetyCategory,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { useSafetyApi } from '@/lib/safety';
import { ConfirmAction } from './safety-account';
import { Loading, PersonLine, useLoad, when } from './safety';

/**
 * Activate or deactivate any account (docs/safety.md → Activate or deactivate). One coloured panel
 * and one button: green gives the account back at once, however long the suspension still runs;
 * red closes it for a chosen time. Both ask once, take a reason and are kept in the history.
 */

export const isBlocked = (a: SafetyAccountRow) =>
  !!a.bannedAt || !!a.lock || a.restrictions.length > 0;

const HOUR = 3_600_000;
/** "5 days and 3 hours", for a time still to go. */
export function timeLeft(until: string, now = Date.now()): string {
  const h = Math.max(1, Math.ceil((Date.parse(until) - now) / HOUR));
  const d = Math.floor(h / 24);
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return [d ? unit(d, 'day') : '', h % 24 ? unit(h % 24, 'hour') : '']
    .filter(Boolean)
    .join(' and ');
}

/** What closes the account now, and when that would end by itself. */
function closed(a: SafetyAccountRow): { title: string; text: string } {
  if (a.bannedAt)
    return {
      title: 'Permanently disabled',
      text: `Since ${when(a.bannedAt)}. It stays closed until you activate it.`,
    };
  if (a.lock) {
    const { until, kind, needsApproval } = a.lock;
    const title = kind === 'review' ? 'Under security review' : 'Account deactivated';
    if (!until)
      return { title, text: 'Until further notice. It stays closed until you activate it.' };
    if (Date.parse(until) <= Date.now())
      return { title, text: `The time ended ${when(until)}. It waits for you to activate it.` };
    return {
      title,
      text: `${timeLeft(until)} left, until ${when(until)}. ${
        needsApproval ? 'Then it waits for your approval.' : 'Then it opens by itself.'
      }`,
    };
  }
  const end = a.restrictions.map((r) => r.until).find(Boolean);
  return {
    title: 'Partly limited',
    text: `The person can sign in, but ${a.restrictions
      .map((r) => r.kind)
      .join(' and ')} is switched off${end ? ` until ${when(end)}` : ''}.`,
  };
}

const wide = 'h-12 w-full justify-center px-6 text-label font-bold tracking-wide sm:w-auto';

/** Gives an account back, at any point of a suspension or after a permanent one. */
export function UnblockUser({
  a,
  big,
  online = true,
  onDone,
}: {
  a: SafetyAccountRow;
  big?: boolean;
  online?: boolean;
  onDone?: () => void;
}) {
  const api = useSafetyApi();
  const [ask, setAsk] = React.useState(false);
  const [mistake, setMistake] = React.useState(false);
  const until = a.lock?.until && Date.parse(a.lock.until) > Date.now() ? a.lock.until : null;
  return (
    <>
      <Button
        size={big ? undefined : 'sm'}
        disabled={!online}
        className={cn(
          'bg-[#15803d] text-white hover:bg-[#166534]',
          big && cn(wide, 'shadow-[0_10px_30px_-8px_#16a34a]'),
        )}
        data-testid="unblock-user"
        onClick={() => setAsk(true)}
      >
        <LockOpen className={big ? 'size-5' : 'size-4'} /> {big ? 'ACTIVATE NOW' : 'Activate'}
      </Button>
      {ask ? (
        <ConfirmAction
          title={`Activate ${a.person.name}`}
          text={
            until
              ? `The suspension would run for another ${timeLeft(until)}. It ends now instead, on every device and in connected apps.`
              : 'The account works again right away, on every device and in connected apps.'
          }
          button="Yes, activate now"
          onClose={() => setAsk(false)}
          run={(note) =>
            api
              .actOnAccount(a.person.tenantId, a.person.userId, {
                action: a.bannedAt ? 'reactivate' : 'lift',
                note,
                clearRecord: mistake,
              })
              .then(onDone)
          }
        >
          <label className="flex items-start gap-2 text-meta text-text">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={mistake}
              onChange={(e) => setMistake(e.target.checked)}
            />
            It was a mistake: the violations behind it no longer count
          </label>
          <p className="text-meta text-text-muted">
            The person is told by email and in the app. Warnings, violations and suspensions stay in
            the history.
          </p>
        </ConfirmAction>
      ) : null}
    </>
  );
}

const LENGTHS = [
  [24, '1 day'],
  [48, '2 days'],
  [168, '1 week'],
  [336, '2 weeks'],
  [720, '1 month'],
  [2160, '3 months'],
] as const;
/** The person reads the category; the words are for the Console. */
const REASONS: readonly (readonly [string, SafetyCategory])[] = [
  ['Abusive or offensive messages', 'harassment'],
  ['Threats', 'violence_threats'],
  ['Scam or fraud', 'fraud_scams'],
  ['Spam or fake account', 'spam'],
  ['Workplace misconduct', 'organizational'],
];
const chip = (on: boolean) =>
  cn(
    'rounded-full border px-3 py-1.5 text-meta font-medium transition',
    on
      ? 'border-danger bg-danger/15 text-danger'
      : 'border-border text-text-muted hover:border-border-strong hover:text-text',
  );

/** Closes an account for a chosen time, or moves the end of a suspension that already runs. */
export function DeactivateUser({
  a,
  big,
  online = true,
  label,
  onDone,
}: {
  a: SafetyAccountRow;
  big?: boolean;
  online?: boolean;
  /** Another word on the button, such as "Change the end". */
  label?: string;
  onDone?: () => void;
}) {
  const api = useSafetyApi();
  const [ask, setAsk] = React.useState(false);
  const [hours, setHours] = React.useState<number | null>(168);
  const [notify, setNotify] = React.useState(true);
  const [reason, setReason] = React.useState('');
  const [category, setCategory] = React.useState<SafetyCategory | null>(null);
  const moving = !!a.lock && a.lock.kind !== 'review';
  const first = a.person.name.split(' ')[0] ?? a.person.name;
  return (
    <>
      <Button
        size={big ? undefined : 'sm'}
        variant={big ? 'danger' : 'secondary'}
        disabled={!online}
        className={cn(
          big && cn(wide, 'shadow-[0_10px_30px_-8px_var(--sc-color-danger)]'),
          !big && !label && 'text-danger',
        )}
        data-testid="deactivate-user"
        onClick={() => setAsk(true)}
      >
        {label ? null : <Power className={big ? 'size-5' : 'size-4'} />}
        {label ?? (big ? 'DEACTIVATE ACCOUNT' : 'Deactivate')}
      </Button>
      {ask ? (
        <ConfirmAction
          title={moving ? `Change the end for ${a.person.name}` : `Deactivate ${a.person.name}`}
          text={
            moving
              ? 'The new time runs from now. The person is told about it.'
              : `${first} is signed out on every device and in connected apps at once, and can’t get in until the time is up or you activate the account. Nothing is deleted.`
          }
          button={moving ? 'Yes, change the end' : 'Yes, deactivate now'}
          danger
          ready={moving || !!category}
          reason={reason}
          onReason={setReason}
          onClose={() => (setAsk(false), setReason(''), setCategory(null))}
          run={(note) =>
            api
              .actOnAccount(a.person.tenantId, a.person.userId, {
                action: 'suspend',
                note,
                hours: hours ?? undefined,
                noEnd: hours === null,
                notify,
                category: category ?? undefined,
              })
              .then(onDone)
          }
        >
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common reasons">
            {REASONS.map(([words, c]) => (
              <button
                key={c}
                type="button"
                className={chip(category === c)}
                aria-pressed={category === c}
                onClick={() => {
                  setCategory(c);
                  // Words of your own stay.
                  if (!reason.trim() || REASONS.some(([w]) => w === reason)) setReason(words);
                }}
              >
                {words}
              </button>
            ))}
          </div>
          <p className="text-meta text-text-muted">
            {category
              ? `The person reads “${SAFETY_CATEGORY_INFO[category].label}” as the reason. Your words above stay in the Console.`
              : 'Pick one so the person knows why. Your words above stay in the Console.'}
          </p>
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-label text-text">For how long?</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {LENGTHS.map(([h, l]) => (
                <button
                  key={h}
                  type="button"
                  className={chip(hours === h)}
                  aria-pressed={hours === h}
                  onClick={() => setHours(h)}
                >
                  {l}
                </button>
              ))}
              <button
                type="button"
                className={chip(hours === null)}
                aria-pressed={hours === null}
                onClick={() => setHours(null)}
              >
                Until I activate it
              </button>
              <label className="inline-flex items-center gap-1.5 text-meta text-text-muted">
                or
                <Input
                  type="number"
                  min={1}
                  max={365}
                  className="h-8 w-20"
                  aria-label="Days"
                  value={hours === null ? '' : Math.max(1, Math.round(hours / 24))}
                  onChange={(e) =>
                    setHours(
                      Math.min(365, Math.max(1, Math.round(Number(e.target.value)) || 1)) * 24,
                    )
                  }
                />
                days
              </label>
            </div>
            <p className="text-meta text-text-muted" aria-live="polite">
              {hours === null
                ? 'It stays closed until a Console Admin activates it.'
                : `Closed until ${when(new Date(Date.now() + hours * HOUR).toISOString())}. A Console Admin can activate it earlier at any time.`}
            </p>
          </fieldset>
          <label className="flex items-start gap-2 text-meta text-text">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
            />
            Tell the people who recently wrote with this person. They learn the status, never why.
          </label>
        </ConfirmAction>
      ) : null}
    </>
  );
}

/** The panel on a person's screen: what the account is now, and the one button that changes it. */
export function AccountSwitch({
  a,
  me,
  online,
  onDone,
}: {
  a: SafetyAccountRow;
  me: PlatformMe;
  online: boolean;
  onDone?: () => void;
}) {
  const canActivate = platformCan(me.role, 'safety.ban');
  const off = isBlocked(a);
  /** Can still sign in, so it can also be closed. */
  const partly = off && !a.lock && !a.bannedAt;
  const now = off ? closed(a) : null;
  const Sign = off ? ShieldAlert : ShieldCheck;
  return (
    <section
      className={cn(
        'relative isolate overflow-hidden rounded-2xl p-5 text-white shadow-lg',
        partly
          ? 'bg-gradient-to-br from-[#78350f] to-[#3b1a06]'
          : off
            ? 'bg-gradient-to-br from-[#7f1027] to-[#2a0710]'
            : 'bg-gradient-to-br from-[#0f5132] to-[#062417]',
      )}
      aria-label="Activate or deactivate"
      data-testid="account-switch"
      data-state={partly ? 'limited' : off ? 'off' : 'on'}
    >
      <div
        aria-hidden
        className={cn(
          'absolute -right-8 -top-16 -z-10 size-52 rounded-full opacity-40 blur-3xl',
          partly ? 'bg-[#f59e0b]' : off ? 'bg-[#ff4860]' : 'bg-[#22c55e]',
        )}
      />
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25">
          <Sign
            className={cn('size-8', off && 'motion-safe:animate-pulse')}
            strokeWidth={1.8}
            aria-hidden
          />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-h3 font-bold">{now?.title ?? 'Account active'}</p>
          <p className="mt-0.5 text-meta text-white/85">
            {now?.text ?? 'The person can sign in and use everything.'}
          </p>
          {a.lock ? (
            <p className="mt-0.5 text-meta text-white/70">
              {SAFETY_CATEGORY_INFO[a.lock.category].label} · since {when(a.lock.at)} · by{' '}
              {a.lock.by}
              {a.lock.caseNo ? ` · ${a.lock.caseNo}` : ''}
            </p>
          ) : null}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {off && canActivate ? <UnblockUser a={a} big online={online} onDone={onDone} /> : null}
          {!off || partly ? <DeactivateUser a={a} big online={online} onDone={onDone} /> : null}
          {a.lock ? (
            <DeactivateUser a={a} online={online} label="Change the end" onDone={onDone} />
          ) : null}
        </div>
      </div>
      {off && !canActivate ? (
        <p className="mt-3 text-meta text-white/85">
          Only a Console Admin can activate this account.
        </p>
      ) : null}
    </section>
  );
}

/** The same panel for a person opened somewhere else in the Console (Users & access). */
export function AccountSwitchFor({
  tenantId,
  userId,
  me,
  online,
}: {
  tenantId: string;
  userId: string;
  me: PlatformMe;
  online: boolean;
}) {
  const api = useSafetyApi();
  const { data, error, reload } = useLoad(
    () => api.account(tenantId, userId),
    [api, tenantId, userId],
  );
  return data ? (
    <AccountSwitch a={data} me={me} online={online} onDone={reload} />
  ) : (
    <Loading error={error} />
  );
}

/** Dashboard: type a name, press the button. */
export function QuickSwitch({
  me,
  online,
  onOpen,
  onDone,
}: {
  me: PlatformMe;
  online: boolean;
  onOpen: (who: { tenantId: string; userId: string }) => void;
  onDone: () => void;
}) {
  const api = useSafetyApi();
  const [q, setQ] = React.useState('');
  const [asked, setAsked] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const { data, error, reload } = useLoad<SafetyAccountPage | null>(
    () =>
      asked.length < 2 ? Promise.resolve(null) : api.accounts({ status: 'all', q: asked, page: 1 }),
    [api, asked],
  );
  const canActivate = platformCan(me.role, 'safety.ban');
  const done = () => (reload(), onDone());
  return (
    <section
      className="grid gap-3 rounded-2xl border-2 border-accent/40 bg-gradient-to-br from-accent/10 to-transparent p-5"
      data-testid="quick-switch"
    >
      <div>
        <h3 className="flex items-center gap-2 text-h3 font-bold text-text">
          <Power className="size-5 text-accent" aria-hidden /> Activate or deactivate an account
        </h3>
        <p className="text-meta text-text-muted">
          Any account, at any time, also before a suspension ends.
        </p>
      </div>
      <div className="relative">
        <Search className="absolute left-3.5 top-3.5 size-5 text-text-subtle" aria-hidden />
        <Input
          className="h-12 pl-11 text-body"
          placeholder="Name, email, user ID, workspace or department"
          aria-label="Find a person"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {asked.length < 2 ? null : !data ? (
        <Loading error={error} />
      ) : !data.items.length ? (
        <p className="text-meta text-text-muted">No one found for “{asked}”.</p>
      ) : (
        <ul className="grid gap-2">
          {data.items.slice(0, 6).map((a) => {
            const off = isBlocked(a);
            return (
              <li
                key={`${a.person.tenantId}:${a.person.userId}`}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <span
                  aria-hidden
                  className={cn('size-2.5 rounded-full', off ? 'bg-danger' : 'bg-success')}
                />
                <button
                  className="min-w-0 flex-1 basis-60 text-left hover:underline"
                  onClick={() => onOpen(a.person)}
                >
                  <PersonLine p={a.person} />
                  <span className="block text-meta text-text-muted">
                    {off ? `${closed(a).title}. ${closed(a).text}` : 'Active'}
                  </span>
                </button>
                {off ? (
                  canActivate ? (
                    <UnblockUser a={a} online={online} onDone={done} />
                  ) : null
                ) : (
                  <DeactivateUser a={a} online={online} onDone={done} />
                )}
              </li>
            );
          })}
          {data.total > 6 ? (
            <li className="text-meta text-text-muted">
              {data.total - 6} more. Type more of the name or email.
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}
