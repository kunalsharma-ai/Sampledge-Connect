'use client';
import * as React from 'react';
import type { Character } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { characterSvg, WALK_SECONDS, type CharacterCrop } from '@/lib/look/character';
import { loadImage, sized, svgUrl } from '@/lib/look/render';

/** Pictures in one round of steps. */
const FRAMES = 20;

/**
 * A 2D character that walks. The steps are painted once and then played, on a plain canvas, so it
 * needs no 3D and works on every device. It draws only while it is on the screen.
 */
export function WalkingFigure({
  look,
  crop = 'full',
  width = 360,
  onReady,
  className,
}: {
  look: Character;
  crop?: CharacterCrop;
  /** Pixels across; the memory it needs grows with it. */
  width?: number;
  onReady?: () => void;
  className?: string;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const steps = React.useRef<HTMLCanvasElement[]>([]);
  const [ready, setReady] = React.useState(false);
  const told = React.useRef(onReady);
  told.current = onReady;
  const height = crop === 'full' ? Math.round((width * 4) / 3) : width;

  React.useEffect(() => {
    let on = true;
    // Sliders send many changes a second: paint the last one.
    const wait = setTimeout(
      () =>
        void (async () => {
          const next: HTMLCanvasElement[] = [];
          for (let i = 0; i < FRAMES; i++) {
            const svg = characterSvg(look, { crop, step: i / FRAMES });
            const img = await loadImage(svgUrl(sized(svg, width, height)));
            if (!on) return;
            const c = document.createElement('canvas');
            c.width = width;
            c.height = height;
            c.getContext('2d')!.drawImage(img, 0, 0, width, height);
            next.push(c);
          }
          steps.current = next;
          setReady(true);
          told.current?.();
        })().catch(() => undefined),
      steps.current.length ? 150 : 0,
    );
    return () => {
      on = false;
      clearTimeout(wait);
    };
  }, [look, crop, width, height]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || !ready) return;
    const g = el.getContext('2d')!;
    let frame = 0;
    let shown: HTMLCanvasElement | null = null;
    let visible = true;
    const tick = (now: number) => {
      frame = visible ? requestAnimationFrame(tick) : 0;
      const at = Math.floor(((now / 1000 / WALK_SECONDS) % 1) * FRAMES);
      const next = steps.current[at];
      if (!next || next === shown) return;
      shown = next;
      if (el.width !== next.width || el.height !== next.height) {
        el.width = next.width;
        el.height = next.height;
      }
      g.clearRect(0, 0, el.width, el.height);
      g.drawImage(next, 0, 0);
    };
    const seen = new IntersectionObserver((e) => {
      visible = e.at(-1)!.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(tick);
    });
    seen.observe(el);
    frame = requestAnimationFrame(tick);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ready]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="walking-figure"
      data-ready={ready}
      className={cn('pointer-events-none size-full object-contain', className)}
    />
  );
}
