'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

/** A width remembered on this device (chat list and details panel sizes). */
export function useStoredWidth(key: string, initial: number, min: number, max: number) {
  const [w, setW] = React.useState(initial);
  React.useEffect(() => {
    try {
      const v = Number(localStorage.getItem(key));
      if (v >= min && v <= max) setW(v);
    } catch {
      /* storage unavailable */
    }
  }, [key, min, max]);
  const set = React.useCallback(
    (next: number) => {
      const v = Math.round(Math.min(max, Math.max(min, next)));
      setW(v);
      try {
        localStorage.setItem(key, String(v));
      } catch {
        /* ignore */
      }
    },
    [key, min, max],
  );
  return [w, set] as const;
}

/**
 * Drag to resize a column (the chat list or the details panel). Arrow keys resize too, and a
 * double-click goes back to the default size. `edge` is the side of the column it sits on.
 */
export function ResizeHandle({
  label,
  edge,
  width,
  onWidth,
  onReset,
  onCollapse,
  min,
  className,
}: {
  label: string;
  edge: 'left' | 'right';
  width: number;
  onWidth: (w: number) => void;
  onReset: () => void;
  /** Dragging well past the minimum hides the column. */
  onCollapse?: () => void;
  min: number;
  className?: string;
}) {
  const start = React.useRef<{ x: number; w: number } | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const sign = edge === 'right' ? 1 : -1;
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      title={`${label}. Drag to resize, double-click to reset.`}
      data-testid={`resize-${edge}`}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, w: width };
        setDragging(true);
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const next = start.current.w + sign * (e.clientX - start.current.x);
        if (onCollapse && next < min - 80) return;
        onWidth(next);
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        setDragging(false);
        if (s && onCollapse && s.w + sign * (e.clientX - s.x) < min - 80) onCollapse();
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onWidth(width - sign * 16);
        if (e.key === 'ArrowRight') onWidth(width + sign * 16);
      }}
      className={cn(
        'group absolute inset-y-0 z-30 hidden w-2 cursor-col-resize touch-none select-none lg:block',
        edge === 'right' ? '-right-1' : '-left-1',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 rounded-full transition-colors',
          dragging
            ? 'bg-accent'
            : 'bg-transparent group-hover:bg-accent/60 group-focus-visible:bg-accent',
        )}
      />
    </div>
  );
}
