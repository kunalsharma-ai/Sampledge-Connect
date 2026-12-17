import * as React from 'react';
import { cn } from '../cn.js';

const fieldBase =
  'w-full rounded-md border border-border bg-surface-sunken px-3 text-body text-text placeholder:text-text-subtle ' +
  'transition-[border-color,box-shadow] duration-[var(--sc-duration-fast)] ' +
  'hover:border-border-strong focus-visible:outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-ring ' +
  'disabled:opacity-50 aria-[invalid=true]:border-danger';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBase, 'h-10', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBase, 'py-2', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

/** Label + control + hint/error with correct aria wiring. */
export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-label text-text">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-meta text-text-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "13:30" → minutes after midnight, or null when it isn't a time. */
const toMinutes = (v: unknown): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? ''));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};

/** 570 → "09:30" (the value format of `<input type="time">`, which the server expects). */
const toValue = (mins: number) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

/** "9:30 AM" or "09:30", following the person's locale. */
const timeLabel = (mins: number, hour12?: boolean) =>
  new Date(2000, 0, 1, Math.floor(mins / 60), mins % 60).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    ...(hour12 === undefined ? {} : { hour12 }),
  });

export interface TimeSelectProps extends Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  'value' | 'children'
> {
  /** "HH:MM" (24-hour), like `<input type="time">`; empty for no time. */
  value: string;
  /** Minutes between choices (default 15). */
  stepMinutes?: number;
  /** Shown as the first choice and lets the time be cleared (value ""). */
  placeholder?: string;
  /** Force 12- or 24-hour labels; the locale decides when left out. */
  hour12?: boolean;
}

/**
 * A time chosen from one dropdown ("9:00 AM", "9:15 AM"…). Replaces `<input type="time">`,
 * whose browser picker split hours and minutes into columns with odd gaps and ignored the
 * theme. The value and the change event are the same as the input's (`e.target.value` is
 * "HH:MM"), so it drops in where a time input was. A saved time that is off the grid stays
 * selectable.
 */
export const TimeSelect = React.forwardRef<HTMLSelectElement, TimeSelectProps>(
  ({ className, value, stepMinutes = 15, placeholder, hour12, ...props }, ref) => {
    const step = Math.min(60, Math.max(1, Math.round(stepMinutes)));
    const options = React.useMemo(() => {
      const list: number[] = [];
      for (let m = 0; m < 24 * 60; m += step) list.push(m);
      const cur = toMinutes(value);
      if (cur !== null && !list.includes(cur)) {
        list.push(cur);
        list.sort((a, b) => a - b);
      }
      return list;
    }, [step, value]);
    const cur = toMinutes(value);
    return (
      <select
        ref={ref}
        value={cur === null ? '' : toValue(cur)}
        className={cn(fieldBase, 'h-10 cursor-pointer px-2 tabular-nums', className)}
        {...props}
      >
        {placeholder !== undefined || cur === null ? (
          <option value="">{placeholder ?? '—'}</option>
        ) : null}
        {options.map((m) => (
          <option key={m} value={toValue(m)}>
            {timeLabel(m, hour12)}
          </option>
        ))}
      </select>
    );
  },
);
TimeSelect.displayName = 'TimeSelect';
