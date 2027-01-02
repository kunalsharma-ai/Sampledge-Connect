'use client';
import * as React from 'react';
import { useInView } from 'motion/react';
import { useStill } from './motion';

/** Turned off by "Pause motion" on the home page (and by the device's own setting). */
const Paused = React.createContext<{ paused: boolean; setPaused: (v: boolean) => void }>({
  paused: false,
  setPaused: () => undefined,
});
export const usePaused = () => React.useContext(Paused);

/** Wraps a page whose scenes move by themselves: one switch holds all of them. */
export function MotionStage({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [paused, setPaused] = React.useState(false);
  const value = React.useMemo(() => ({ paused, setPaused }), [paused]);
  return (
    <Paused.Provider value={value}>
      <div className={className} data-paused={paused || undefined}>
        {children}
      </div>
    </Paused.Provider>
  );
}

/**
 * A scene that goes on by itself while it is on the screen. `hold` stops it for good (a person
 * chose something), so nothing changes under their hands. `data-live` starts the CSS motion inside.
 */
export function useTurns<T extends HTMLElement>(count: number, ms: number) {
  const ref = React.useRef<T>(null);
  const live = useInView(ref, { amount: 0.3 });
  const still = useStill();
  const { paused } = usePaused();
  const [at, setAt] = React.useState(0);
  const [held, setHeld] = React.useState(false);
  const going = live && !still && !paused && !held;
  React.useEffect(() => {
    if (!going) return;
    const id = setTimeout(() => setAt((a) => (a + 1) % count), ms);
    return () => clearTimeout(id);
  }, [going, at, count, ms]);
  const pick = React.useCallback((i: number) => {
    setHeld(true);
    setAt(i);
  }, []);
  return { ref, at, pick, going, live };
}

/** Marks its box with `data-live` while it is on the screen, for motion made in CSS only. */
export function Live({
  as: Tag = 'div',
  once,
  className,
  children,
  ...rest
}: {
  as?: 'div' | 'li' | 'section';
  once?: boolean;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  const ref = React.useRef<HTMLElement>(null);
  const live = useInView(ref, { amount: 0.25, once });
  return (
    <Tag ref={ref as never} className={className} data-live={live || undefined} {...rest}>
      {children}
    </Tag>
  );
}
