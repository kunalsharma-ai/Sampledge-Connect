'use client';
import * as React from 'react';
import './games.css';

/** 3 · 2 · 1 · Go! over the board before a new game (the clock starts after it). */
export function Countdown({ onDone, accent = '#6366F1' }: { onDone: () => void; accent?: string }) {
  const [n, setN] = React.useState(3);
  const done = React.useRef(onDone);
  done.current = onDone;
  React.useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const step = reduced ? 250 : 800;
    if (n < 0) {
      done.current();
      return;
    }
    const id = setTimeout(() => setN((x) => x - 1), step);
    return () => clearTimeout(id);
  }, [n]);
  if (n < 0) return null;
  return (
    <div
      className="absolute inset-0 z-10 flex justify-center rounded-2xl bg-black/45 pt-[18vh] backdrop-blur-[2px]"
      role="status"
      aria-live="assertive"
      data-testid="game-countdown"
    >
      <span
        key={n}
        className="sc-game-count sticky top-[30vh] h-fit text-8xl font-black text-white"
        style={{ textShadow: `0 0 30px ${accent}, 0 6px 0 rgb(0 0 0 / 0.3)` }}
      >
        {n === 0 ? 'Go!' : n}
      </span>
    </div>
  );
}

const CONFETTI = [
  '#F43F5E',
  '#F59E0B',
  '#22C55E',
  '#3B82F6',
  '#A855F7',
  '#EC4899',
  '#FACC15',
  '#14B8A6',
];

/** A burst of confetti over the page (a win). Pure CSS, removed after a few seconds. */
export function Confetti({ pieces = 90 }: { pieces?: number }) {
  const [on, setOn] = React.useState(true);
  React.useEffect(() => {
    const id = setTimeout(() => setOn(false), 4200);
    return () => clearTimeout(id);
  }, []);
  const bits = React.useMemo(
    () =>
      Array.from({ length: pieces }, (_, i) => ({
        left: Math.random() * 100,
        color: CONFETTI[i % CONFETTI.length]!,
        delay: Math.random() * 0.6,
        dur: 2 + Math.random() * 1.6,
        dx: (Math.random() - 0.5) * 240,
        spin: 360 + Math.random() * 720,
        round: Math.random() < 0.3,
      })),
    [pieces],
  );
  if (!on) return null;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
    return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      aria-hidden
      data-testid="confetti"
    >
      {bits.map((b, i) => (
        <span
          key={i}
          className="sc-confetti"
          style={
            {
              left: `${b.left}%`,
              background: b.color,
              borderRadius: b.round ? '999px' : undefined,
              '--delay': `${b.delay}s`,
              '--dur': `${b.dur}s`,
              '--dx': `${b.dx}px`,
              '--spin': `${b.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Counts a number up from 0 (points on the result card). */
export function CountUp({
  to,
  ms = 900,
  prefix = '',
}: {
  to: number;
  ms?: number;
  prefix?: string;
}) {
  const [v, setV] = React.useState(0);
  React.useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || to <= 0) {
      setV(to);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return (
    <>
      {prefix}
      {v}
    </>
  );
}
