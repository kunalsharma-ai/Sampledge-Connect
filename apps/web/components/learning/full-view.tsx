'use client';
import * as React from 'react';
import { Maximize, Minimize } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { useWholeScreen } from '@/lib/play-screen';

/**
 * Full view (docs/learning-hub.md → Books → Full view): the page of the book over the whole screen.
 * The bars wait outside: the mouse at the upper or lower edge, a tap on the page or the Tab key
 * brings them back.
 */
const EDGE = 56;

export function useFullView({
  page,
  busy,
  onEnter,
  onLeave,
}: {
  page: React.RefObject<HTMLElement | null>;
  /** The notepad or something beside the page is open: the bars don't come over it. */
  busy: boolean;
  onEnter: (how: string) => void;
  onLeave: () => void;
}) {
  const { full, enter, leave } = useWholeScreen();
  const [bars, setBars] = React.useState(false);
  const was = React.useRef(false);
  const left = React.useRef(onLeave);
  left.current = onLeave;
  React.useEffect(() => {
    // Whichever way it ends: the button, Escape, or the browser's own.
    if (was.current && !full) left.current();
    was.current = full;
  }, [full]);
  React.useEffect(() => {
    if (busy) setBars(false);
  }, [busy]);
  const toggle = () => {
    if (full) return leave();
    enter();
    setBars(false);
    // The keys belong to the page now, and the button that was pressed doesn't hold the bars.
    page.current?.focus({ preventScroll: true });
    onEnter(
      window.matchMedia('(pointer: coarse)').matches
        ? 'Tap the page for the buttons'
        : 'Move the mouse to the top for the buttons. Esc to leave',
    );
  };
  /** For the root of the reader. */
  const hold = {
    'data-play-full': full || undefined,
    'data-bars': full && bars ? 'yes' : undefined,
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!full || busy || e.pointerType !== 'mouse' || e.buttons) return;
      const box = e.currentTarget.getBoundingClientRect();
      const near = Math.min(e.clientY - box.top, box.bottom - e.clientY);
      setBars(near < (bars ? EDGE * 1.6 : EDGE / 2));
    },
  };
  /** For the page itself: a finger has no edge to go to. */
  const onTap = (e: React.MouseEvent) => {
    if (!full || (e.nativeEvent as PointerEvent).pointerType === 'mouse') return;
    if ((e.target as Element).closest('a, button, mark, [role=button]')) return;
    if (window.getSelection()?.isCollapsed === false) return;
    setBars((v) => !v);
  };
  return { full, leave, toggle, hold, onTap };
}

/** In the bar at the top with its name, in the one at the bottom of a phone as an icon. */
export const FullViewButton = ({
  full,
  onClick,
  className,
  phone,
}: {
  full: boolean;
  onClick: () => void;
  className: string;
  phone?: boolean;
}) => {
  const label = full ? 'Exit full view' : 'Full view';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={phone ? label : `${label} (F)`}
      data-testid={phone ? 'full-view-phone' : 'full-view'}
      className={cn(
        className,
        phone
          ? 'sm:hidden'
          : 'w-auto gap-2 border border-[var(--rd-edge)] px-3 text-label max-sm:hidden',
      )}
    >
      {full ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
      {phone ? null : <span className="whitespace-nowrap max-lg:hidden">{label}</span>}
    </button>
  );
};

/** The way out, on the page itself; on a narrow page only for the first moments (pages.css). */
export const ExitFullView = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Exit full view"
    title="Exit full view (Esc)"
    className="rd-exit text-label"
    data-testid="full-view-exit"
  >
    <Minimize aria-hidden className="size-4" /> <span>Exit full view</span>
  </button>
);
