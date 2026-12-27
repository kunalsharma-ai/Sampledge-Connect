'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn, useZoneSurface } from '@sampledge/ui';

/**
 * A panel or menu next to its button. It is drawn on top of the page in fixed coordinates, so no
 * scrolling pane, toolbar or full-screen note can cut it off or cover it, and it always stays
 * inside the window: it flips above the button, moves sideways and scrolls when it has to.
 */
export function Pop({
  anchor,
  label,
  onClose,
  children,
  className,
  align = 'start',
  role = 'dialog',
  testId,
}: {
  anchor: React.RefObject<HTMLElement | null>;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  align?: 'start' | 'end';
  role?: 'dialog' | 'menu';
  testId?: string;
}) {
  const zone = useZoneSurface();
  const ref = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const close = React.useRef(onClose);
  close.current = onClose;

  React.useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      const gap = 6;
      const edge = 8;
      const w = el.offsetWidth;
      const h = el.scrollHeight + 2;
      const below = window.innerHeight - a.bottom - gap - edge;
      const above = a.top - gap - edge;
      const up = h > below && above > below;
      const maxHeight = Math.max(120, up ? above : below);
      const left = align === 'end' ? a.right - w : a.left;
      setAt({
        left: Math.max(edge, Math.min(left, window.innerWidth - w - edge)),
        top: up ? Math.max(edge, a.top - gap - Math.min(h, maxHeight)) : a.bottom + gap,
        maxHeight,
      });
    };
    place();
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, align]);

  React.useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Only the panel closes, not the full-screen page behind it.
        e.stopPropagation();
        close.current();
        anchor.current?.focus();
        return;
      }
      if (role !== 'menu' || !ref.current?.contains(document.activeElement)) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...ref.current.querySelectorAll<HTMLElement>('[role^=menuitem]')].filter(
        (x) => !x.hasAttribute('disabled'),
      );
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    if (role === 'menu')
      ref.current?.querySelector<HTMLElement>('[role^=menuitem]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor, role]);

  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      data-testid={testId}
      {...zone}
      style={{
        ...zone.style,
        left: at?.left ?? 0,
        top: at?.top ?? 0,
        maxHeight: at?.maxHeight,
        visibility: at ? undefined : 'hidden',
      }}
      className={cn(
        'fixed z-[70] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-2 text-text shadow-xl',
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

export interface KhMenuItem {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Shown as chosen (a setting with a few values). */
  checked?: boolean;
  hint?: string;
}

export function MenuRow({ it, onDone }: { it: KhMenuItem; onDone: () => void }) {
  return (
    <button
      type="button"
      role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={it.checked}
      disabled={it.disabled}
      onClick={() => {
        onDone();
        it.run();
      }}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-label hover:bg-surface-raised focus-visible:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-45',
        it.danger ? 'text-danger' : 'text-text',
        it.checked && 'bg-accent/12 font-semibold',
      )}
    >
      <it.icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{it.label}</span>
        {it.hint ? <span className="block text-[11px] text-text-muted">{it.hint}</span> : null}
      </span>
    </button>
  );
}
