'use client';
import * as React from 'react';
import {
  Activity,
  ClipboardList,
  FileQuestion,
  Gavel,
  Infinity as InfinityIcon,
  List,
  ListChecks,
  ListOrdered,
  ListTodo,
  MessageCircleQuestion,
  MoreHorizontal,
  NotebookPen,
  Pilcrow,
  Quote,
  Rocket,
  Table,
  Vote,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@sampledge/ui';
import type { LoopType } from '@sampledge/contracts';

export const LOOP_ICONS: Record<string, LucideIcon> = {
  Table,
  List,
  ListChecks,
  ClipboardList,
  Vote,
  ListOrdered,
  Pilcrow,
  Quote,
  MessageCircleQuestion,
  Gavel,
  NotebookPen,
  ListTodo,
  Rocket,
  Activity,
  FileQuestion,
};

export function LoopTypeIcon({ icon, className }: { icon: string; className?: string }) {
  const I = LOOP_ICONS[icon] ?? Table;
  return <I className={cn('size-4', className)} aria-hidden />;
}

/** The Loop identity: a gradient tile with the loop mark. */
export function LoopMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-accent to-accent-2 text-accent-fg shadow-sm',
        size === 'sm' ? 'size-5' : 'size-7',
      )}
    >
      <InfinityIcon className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2.5} />
    </span>
  );
}

/** Tone classes for enum chips. */
export const TONE: Record<string, string> = {
  neutral: 'border-border bg-surface text-text-muted',
  accent: 'border-accent/40 bg-accent-soft text-text',
  success: 'border-success/40 bg-success/10 text-text',
  warning: 'border-warning/50 bg-warning/10 text-text',
  danger: 'border-danger/40 bg-danger/10 text-text',
};

/** A small popover menu (closes on outside click and Escape). */
export function LoopMenu({
  label,
  trigger,
  children,
  align = 'right',
  className,
  testId,
}: {
  label: string;
  trigger?: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div ref={ref} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex min-h-8 min-w-8 items-center justify-center gap-1 rounded-md text-text-muted hover:bg-surface hover:text-text',
          open && 'bg-surface text-text',
        )}
      >
        {trigger ?? <MoreHorizontal className="size-4" />}
      </button>
      {open ? (
        <div
          role="menu"
          className={cn(
            'sc-loop-pop absolute top-full z-30 mt-1 min-w-48 overflow-hidden rounded-lg border border-border bg-surface p-1 shadow-lg',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({
  onClick,
  children,
  danger,
  disabled,
  icon: Icon,
}: {
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-label text-text hover:bg-surface-raised disabled:opacity-40',
        danger && 'text-danger',
      )}
    >
      {Icon ? <Icon className="size-4 shrink-0 text-text-muted" aria-hidden /> : null}
      {children}
    </button>
  );
}

/**
 * Text that saves as you go: shows the shared value, keeps what you type while you type (even
 * if the shared value changes meanwhile), saves after a short pause, on Enter and on leaving.
 * `base` is the field version you started from, so the server can spot a clash.
 */
export function LoopText({
  value,
  version,
  onCommit,
  placeholder,
  multiline,
  readOnly,
  className,
  onKeyDown,
  inputRef,
  label,
  onPaste,
  testId,
}: {
  value: string;
  version: number;
  onCommit: (value: string, base: number) => void;
  placeholder?: string;
  multiline?: boolean;
  readOnly?: boolean;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>, current: string) => void;
  inputRef?: (el: HTMLTextAreaElement | null) => void;
  label: string;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  testId?: string;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const base = React.useRef(version);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const el = React.useRef<HTMLTextAreaElement | null>(null);
  const shown = draft ?? value;
  const commit = React.useCallback(
    (v: string | null) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (v !== null && v !== value) onCommit(v, base.current);
    },
    [onCommit, value],
  );
  React.useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = '0px';
    t.style.height = `${t.scrollHeight}px`;
  }, [shown]);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <textarea
      ref={(t) => {
        el.current = t;
        inputRef?.(t);
      }}
      rows={1}
      aria-label={label}
      data-testid={testId}
      value={shown}
      readOnly={readOnly}
      placeholder={readOnly ? '' : placeholder}
      onFocus={() => {
        base.current = version;
      }}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => commit(v), 900);
      }}
      onBlur={() => {
        commit(draft);
        setDraft(null);
      }}
      onPaste={onPaste}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !multiline && !e.shiftKey) {
          commit(draft);
        }
        onKeyDown?.(e, shown);
      }}
      className={cn(
        'block w-full resize-none overflow-hidden bg-transparent text-message text-text outline-none placeholder:text-text-subtle',
        readOnly && 'cursor-default',
        className,
      )}
    />
  );
}

export function typeIconName(t: LoopType, icons: Record<LoopType, string>) {
  return icons[t];
}
