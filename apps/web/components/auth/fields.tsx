'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Eye, EyeOff, X, type LucideIcon } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';

/**
 * Sign-in and sign-up fields with live, real validation: a green tick draws in only when the
 * value actually passes the same rule the server applies; a clear message appears otherwise
 * (after the person leaves the field or tries to submit, never while they're mid-word).
 */

export type FieldState = 'idle' | 'valid' | 'invalid';

const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[A-Za-z]{2,}$/;
export const isEmail = (v: string) => EMAIL.test(v.trim()) && v.trim().length <= 254;

export const PASSWORD_RULES: {
  id: string;
  label: string;
  test: (v: string) => boolean;
  required?: boolean;
}[] = [
  { id: 'len', label: msg('At least 12 characters'), test: (v) => v.length >= 12, required: true },
  {
    id: 'case',
    label: msg('Upper and lower case letters'),
    test: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  },
  { id: 'num', label: msg('A number'), test: (v) => /\d/.test(v) },
  { id: 'sym', label: msg('A symbol or a space'), test: (v) => /[^A-Za-z0-9]/.test(v) },
];
/** Only the length is required (as on the server); the others make it stronger. */
export const passwordOk = (v: string) => PASSWORD_RULES.every((r) => !r.required || r.test(v));

export function Tick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('sc-tick size-5 text-success', className)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M7.5 12.5l3 3 6-6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StateIcon({ state }: { state: FieldState }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {state === 'valid' ? (
        <motion.span
          key="ok"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
        >
          <Tick />
        </motion.span>
      ) : state === 'invalid' ? (
        <motion.span
          key="bad"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.6, opacity: 0 }}
          className="flex size-5 items-center justify-center rounded-full bg-danger/15 text-danger"
        >
          <X className="size-3.5" strokeWidth={3} />
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

interface AuthFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  icon?: LucideIcon;
  state?: FieldState;
  /** Shown in red when state is invalid. */
  error?: string | null;
  /** Shown in green when state is valid. */
  success?: string | null;
  hint?: string;
  /** Extra control inside the right edge (e.g. the eye toggle). */
  trailing?: React.ReactNode;
  /** Replaces the plain input (e.g. phone field with its country button). */
  leading?: React.ReactNode;
  labelExtra?: React.ReactNode;
}

export const AuthField = React.forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  {
    id,
    label,
    icon: Icon,
    state = 'idle',
    error,
    success,
    hint,
    trailing,
    leading,
    labelExtra,
    className,
    ...input
  },
  ref,
) {
  const msg = state === 'invalid' && error ? error : state === 'valid' && success ? success : hint;
  const msgId = msg ? `${id}-msg` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-label text-text">
          {label}
        </label>
        {labelExtra}
      </div>
      <div
        className={cn(
          'group relative flex h-12 items-center rounded-xl border bg-surface-sunken/80 backdrop-blur transition-[border-color,box-shadow,background-color] duration-200',
          'focus-within:border-accent focus-within:bg-surface focus-within:shadow-[0_0_0_4px_var(--sc-color-ring)]',
          state === 'valid' && 'border-success/60',
          state === 'invalid' && 'border-danger/70',
          state === 'idle' && 'border-border hover:border-border-strong',
          className,
        )}
      >
        {leading}
        {Icon && !leading ? (
          <Icon
            className={cn(
              'ml-3.5 size-[18px] shrink-0 transition-colors',
              state === 'valid'
                ? 'text-success'
                : state === 'invalid'
                  ? 'text-danger'
                  : 'text-text-subtle group-focus-within:text-accent',
            )}
            aria-hidden
          />
        ) : null}
        <input
          ref={ref}
          id={id}
          aria-invalid={state === 'invalid' || undefined}
          aria-describedby={msgId}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-body text-text outline-none placeholder:text-text-subtle"
          {...input}
        />
        <span className="mr-3 flex items-center gap-1.5">
          <StateIcon state={state} />
          {trailing}
        </span>
      </div>
      <AnimatePresence initial={false}>
        {msg ? (
          <motion.p
            key={msg}
            id={msgId}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role={state === 'invalid' ? 'alert' : undefined}
            className={cn(
              'text-meta',
              state === 'invalid'
                ? 'text-danger'
                : state === 'valid'
                  ? 'text-success'
                  : 'text-text-subtle',
            )}
          >
            {msg}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
});

export function EyeToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? t('Hide password') : t('Show password')}
      aria-pressed={shown}
      className="flex size-8 items-center justify-center rounded-lg text-text-subtle transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {shown ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
    </button>
  );
}

/** Live checklist and strength bar under a new password. */
export function PasswordChecklist({ value }: { value: string }) {
  const t = useT();
  const passed = PASSWORD_RULES.filter((r) => r.test(value)).length;
  const strength = value ? (passwordOk(value) ? passed : Math.min(passed, 1)) : 0;
  const colors = ['bg-border', 'bg-danger', 'bg-warning', 'bg-info', 'bg-success'];
  const words = ['', t('Weak'), t('Fair'), t('Good'), t('Strong')];
  return (
    <div className="-mt-1 flex flex-col gap-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-4 gap-1">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className="h-1.5 overflow-hidden rounded-full bg-border">
              <motion.span
                className={cn('block h-full rounded-full', colors[strength])}
                initial={false}
                animate={{ scaleX: strength >= i ? 1 : 0 }}
                style={{ originX: 0 }}
                transition={{ duration: 0.25 }}
              />
            </span>
          ))}
        </div>
        <span className="w-14 text-end text-meta text-text-muted">{words[strength]}</span>
      </div>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(value);
          return (
            <li
              key={r.id}
              className={cn(
                'flex items-center gap-1.5 text-meta transition-colors',
                ok ? 'text-success' : 'text-text-subtle',
              )}
            >
              <span
                className={cn(
                  'flex size-4 items-center justify-center rounded-full border transition-all',
                  ok ? 'scale-100 border-success bg-success text-bg' : 'border-border-strong',
                )}
              >
                {ok ? <Check className="size-3" strokeWidth={3} aria-hidden /> : null}
              </span>
              {t(r.label)}
              <span className="sr-only">{ok ? t(': done') : t(': not yet')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CheckRow({
  id,
  checked,
  onChange,
  children,
  invalid,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
  invalid?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-2.5 text-label font-normal text-text-muted',
        invalid && 'sc-shake',
      )}
    >
      <span className="relative mt-0.5 flex size-[18px] shrink-0">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={invalid || undefined}
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-[5px] border border-border-strong bg-surface-sunken transition-colors checked:border-accent checked:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-danger"
        />
        <Check
          className="pointer-events-none absolute inset-0 m-auto size-3.5 scale-0 text-accent-fg transition-transform peer-checked:scale-100"
          strokeWidth={3}
          aria-hidden
        />
      </span>
      <span>{children}</span>
    </label>
  );
}

/** The red banner for a failed request, with a gentle shake so it's noticed. */
export function FormError({
  message,
  testId,
  notice,
}: {
  message: string | null;
  testId?: string;
  /** Informational (e.g. "choose your workspace"), shown neutral instead of red. */
  notice?: boolean;
}) {
  return (
    <AnimatePresence>
      {message ? (
        <motion.p
          key={message}
          role="alert"
          data-testid={testId}
          initial={{ opacity: 0, x: 0 }}
          animate={{ opacity: 1, x: notice ? 0 : [0, -6, 6, -3, 0] }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className={
            notice
              ? 'rounded-xl border border-accent/30 bg-accent-soft px-3.5 py-2.5 text-label font-normal text-text'
              : 'rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-label font-normal text-danger'
          }
        >
          {message}
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}

/** Primary submit button with a gradient sheen; turns into a tick on success. */
export function SubmitButton({
  children,
  pending,
  done,
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean; done?: boolean }) {
  const t = useT();
  return (
    <button
      type="submit"
      disabled={pending || done || rest.disabled}
      aria-busy={pending || undefined}
      className={cn(
        'sc-submit group relative mt-1 flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl px-6 text-body font-semibold text-white shadow-lg',
        'bg-[linear-gradient(120deg,#0f6b4f,#12825c_55%,#0ea5a0)] shadow-[0_10px_30px_-10px_rgba(18,130,92,0.7)]',
        'transition-[transform,box-shadow,filter] duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-12px_rgba(18,130,92,0.85)] active:translate-y-0',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        'disabled:cursor-default',
        done && 'bg-[linear-gradient(120deg,#0f6b4f,#f5b83d)]',
        className,
      )}
      {...rest}
    >
      <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-white/20 transition-transform duration-700 group-hover:translate-x-[400%]" />
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.span
            key="done"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex items-center gap-2"
          >
            <Tick className="size-6 text-white" /> {t('Done')}
          </motion.span>
        ) : pending ? (
          <motion.span
            key="pending"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-2"
          >
            <span className="flex gap-1" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="size-1.5 animate-[sc-typing_1s_ease-in-out_infinite] rounded-full bg-white"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </span>
            {t('Please wait')}
          </motion.span>
        ) : (
          <motion.span key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {children}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}
