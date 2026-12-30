'use client';
import * as React from 'react';
import {
  WHEEL_BULBS,
  partArt,
  wheelStop,
  wheelSvg,
  wheelTurn,
  type BenefitGame,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { benefitPicture } from '@/lib/benefits';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { useArtId } from './parts';

/**
 * The prize wheel (docs/rewards-benefits.md → The wheel): a stand and a rim, the disc that turns, and
 * gloss, hub and pointer on top, drawn in the contracts. It only shows where the server says it stops.
 */
export type Part = BenefitGame['parts'][number];
const SPIN_MS = 5400;

export function Wheel({
  parts,
  to = null,
  spinning = false,
  won = false,
  onTick,
  onStop,
  className,
}: {
  parts: Part[];
  /** The part the server drew. */
  to?: string | null;
  spinning?: boolean;
  /** Standing still on it: the part lights up. */
  won?: boolean;
  /** One part went past the pointer. */
  onTick?: () => void;
  onStop?: () => void;
  className?: string;
}) {
  const id = useArtId();
  const n = Math.max(1, parts.length);
  const svg = React.useMemo(
    () =>
      wheelSvg(
        parts.map((p) => ({
          label: p.label,
          color: p.color,
          art: partArt(p),
          picture: benefitPicture(p.pictureId),
        })),
        id,
      ),
    [parts, id],
  );
  const disc = React.useRef<HTMLDivElement>(null);
  const angle = React.useRef(0);
  const calls = React.useRef({ onTick, onStop });
  calls.current = { onTick, onStop };
  const place = (deg: number) => {
    angle.current = deg;
    if (disc.current) disc.current.style.transform = `rotate(${deg}deg)`;
  };
  React.useEffect(() => {
    const i = parts.findIndex((p) => p.id === to);
    if (!spinning || i < 0) return;
    const from = angle.current % 360;
    const end = 360 * 7 + wheelStop(i, n);
    // Told once, by the last frame or by the clock: a hidden tab draws no frames.
    let told = false;
    const stop = () => {
      if (told) return;
      told = true;
      place(end);
      calls.current.onStop?.();
    };
    if (prefersReducedMotion()) {
      const t = setTimeout(stop, 300);
      return () => clearTimeout(t);
    }
    const start = performance.now();
    let last = Math.floor((from * n) / 360);
    let frame = requestAnimationFrame(function step(now) {
      const x = Math.min(1, Math.max(0, (now - start) / SPIN_MS));
      const deg = from + (end - from) * wheelTurn(x);
      place(deg);
      const at = Math.floor((deg * n) / 360);
      if (at !== last) calls.current.onTick?.();
      last = at;
      if (x < 1) frame = requestAnimationFrame(step);
      else stop();
    });
    const t = setTimeout(stop, SPIN_MS + 400);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(t);
    };
    // The parts stand still while it turns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinning, to]);
  // Shown again after it stopped somewhere: it stands there from the start.
  React.useLayoutEffect(() => {
    const i = parts.findIndex((p) => p.id === to);
    if (won && i >= 0) place(wheelStop(i, n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const half = Math.PI / n;
  const layer = 'absolute inset-0';
  return (
    <div
      role="img"
      aria-label={`Wheel with ${n} results`}
      className={cn('rb-wheel relative aspect-[400/452] w-full', spinning && 'rb-fast', className)}
    >
      <div className={layer} dangerouslySetInnerHTML={{ __html: svg.back }} />
      <div
        ref={disc}
        className={cn(layer, 'rb-disc')}
        dangerouslySetInnerHTML={{ __html: svg.disc }}
      />
      <svg viewBox="0 0 400 452" className={layer}>
        {won ? (
          n === 1 ? (
            <circle cx="200" cy="200" r="158" fill="#fff" className="rb-won" />
          ) : (
            <path
              className="rb-won"
              fill="#fff"
              d={`M200 200L${200 - 158 * Math.sin(half)} ${200 - 158 * Math.cos(half)}A158 158 0 0 1 ${200 + 158 * Math.sin(half)} ${200 - 158 * Math.cos(half)}Z`}
            />
          )
        ) : null}
        <g>
          {WHEEL_BULBS.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r="5.5" className="rb-bulb" />
          ))}
        </g>
      </svg>
      <div className={layer} dangerouslySetInnerHTML={{ __html: svg.front }} />
    </div>
  );
}

const KEY = 'sc.rewards.sound';
/** Short sounds of the wheel, made in the browser; off with one press, and it stays off. */
export function useWheelSound() {
  const [on, setOn] = React.useState(true);
  React.useEffect(() => {
    try {
      setOn(localStorage.getItem(KEY) !== 'off');
    } catch {
      // A browser that keeps nothing: sound stays as it is.
    }
  }, []);
  const ctx = React.useRef<AudioContext | null>(null);
  React.useEffect(() => () => void ctx.current?.close().catch(() => undefined), []);
  const live = React.useRef(on);
  live.current = on;
  return React.useMemo(() => {
    const beep = (hz: number, seconds: number, loud: number, wait = 0) => {
      if (!live.current) return;
      try {
        const a = (ctx.current ??= new AudioContext());
        const o = a.createOscillator();
        const g = a.createGain();
        const t = a.currentTime + wait;
        o.type = 'triangle';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0, a.currentTime);
        g.gain.setValueAtTime(loud, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
        o.connect(g).connect(a.destination);
        o.start(t);
        o.stop(t + seconds);
      } catch {
        // No sound here: the wheel turns all the same.
      }
    };
    let last = 0;
    return {
      on,
      set: (v: boolean) => {
        setOn(v);
        try {
          localStorage.setItem(KEY, v ? 'on' : 'off');
        } catch {
          // Only for this visit then.
        }
      },
      tick: () => {
        const now = performance.now();
        if (now - last < 45) return;
        last = now;
        beep(880, 0.05, 0.05);
      },
      win: () => [523, 659, 784, 1047].forEach((hz, i) => beep(hz, 0.35, 0.14, i * 0.11)),
      over: () => beep(330, 0.3, 0.08),
    };
  }, [on]);
}
