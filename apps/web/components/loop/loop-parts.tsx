'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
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
import { cn, useZoneSurface } from '@sampledge/ui';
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
  const zone = useZoneSurface();
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const pop = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; maxHeight: number } | null>(
    null,
  );
  // Drawn at the page level next to its button: inside the card a table's sideways scroll and the
  // message list cut it off. Opens upwards when there is no room below, and stays on screen.
  React.useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const r = ref.current?.getBoundingClientRect();
    const m = pop.current;
    if (!r || !m) return;
    const w = m.offsetWidth;
    const h = m.scrollHeight + 2;
    const under = window.innerHeight - r.bottom - 12;
    const over = r.top - 12;
    const below = h <= under || under >= over;
    const height = Math.min(h, below ? under : over);
    const top = below ? r.bottom + 4 : r.top - height - 4;
    const left = Math.max(
      8,
      Math.min(align === 'right' ? r.right - w : r.left, window.innerWidth - w - 8),
    );
    // Inside a window ("Open larger") fixed means "from that window's corner", not the screen's.
    const host = ref.current?.closest<HTMLElement>('[role="dialog"]');
    const o = host?.getBoundingClientRect();
    setPos({
      top: host && o ? top - o.top - host.clientTop + host.scrollTop : top,
      left: host && o ? left - o.left - host.clientLeft + host.scrollLeft : left,
      maxHeight: height,
    });
  }, [open, align]);
  React.useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      !!ref.current?.contains(t as Node) || !!pop.current?.contains(t as Node);
    const down = (e: PointerEvent) => !inside(e.target) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only this menu closes, not the "Open larger" window around it.
      e.stopPropagation();
      setOpen(false);
    };
    const scroll = (e: Event) => !inside(e.target) && setOpen(false);
    const resize = () => setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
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
      {open
        ? createPortal(
            <div
              ref={pop}
              role="menu"
              aria-label={label}
              {...zone}
              style={{
                ...zone.style,
                position: 'fixed',
                zIndex: 95,
                top: pos?.top ?? 0,
                left: pos?.left ?? 0,
                maxHeight: pos?.maxHeight,
                visibility: pos ? 'visible' : 'hidden',
              }}
              className="sc-loop-pop min-w-48 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-xl"
            >
              {children(() => setOpen(false))}
            </div>,
            ref.current?.closest('[role="dialog"]') ?? document.body,
          )
        : null}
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
  // A wider or narrower card (resized window, column, full screen) wraps the words differently.
  React.useEffect(() => {
    const t = el.current;
    if (!t || typeof ResizeObserver === 'undefined') return;
    let width = t.clientWidth;
    const ro = new ResizeObserver(() => {
      if (t.clientWidth === width) return;
      width = t.clientWidth;
      t.style.height = '0px';
      t.style.height = `${t.scrollHeight}px`;
    });
    ro.observe(t);
    return () => ro.disconnect();
  }, []);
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
