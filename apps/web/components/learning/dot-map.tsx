'use client';
import * as React from 'react';
import { LEARN_PALETTES, type LearnPaletteId, type LearnThing } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { loadWorld, useLoaded } from '@/lib/learning';
import { useKit } from './kit';

/**
 * The world in a category's colours with a light on every place of a list
 * (docs/learning-hub.md → Design). Drawn once, not per frame; the nearest light opens.
 */
const TOP = 80;
const LOW = -58;
export function DotMap({
  things,
  palette,
  label,
  onPick,
  onDark,
  className,
}: {
  things: LearnThing[];
  palette: LearnPaletteId;
  label: string;
  onPick: (t: LearnThing) => void;
  /** On a header, where the page behind is always dark. */
  onDark?: boolean;
  className?: string;
}) {
  const world = useLoaded(loadWorld).data;
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [near, setNear] = React.useState<{ t: LearnThing; x: number; y: number } | null>(null);
  const { motion } = useKit();
  const placed = React.useMemo(() => things.filter((t) => t.at), [things]);
  const [size, setSize] = React.useState(0);
  React.useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!el) return;
    const o = new ResizeObserver(() => setSize(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  React.useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !world || !size) return;
    const p = LEARN_PALETTES[palette];
    const k = Math.min(2, window.devicePixelRatio || 1);
    const w = size;
    const h = Math.round((w * (TOP - LOW)) / 360);
    c.width = w * k;
    c.height = h * k;
    g.setTransform(k, 0, 0, k, 0, 0);
    const x = (lon: number) => ((lon + 180) / 360) * w;
    const y = (lat: number) => ((TOP - lat) / (TOP - LOW)) * h;
    g.beginPath();
    for (const s of world.shapes)
      for (const r of s.rings) {
        for (let i = 0; i < r.length; i += 2)
          if (i) g.lineTo(x(r[i]!), y(r[i + 1]!));
          else g.moveTo(x(r[i]!), y(r[i + 1]!));
        g.closePath();
      }
    g.fillStyle = onDark ? '#ffffff' : p.mid;
    g.globalAlpha = onDark ? 0.16 : 0.2;
    g.fill('evenodd');
    // Few places shine large, thousands small.
    const r = Math.max(1.4, Math.min(3.4, 46 / Math.sqrt(placed.length || 1))) * Math.min(1, w / 700 + 0.35); // prettier-ignore
    for (const [grow, alpha, colour] of [
      [3.2, 0.16, p.spark],
      [1, 0.95, onDark ? p.bright : p.ink],
    ] as const) {
      g.fillStyle = colour;
      g.globalAlpha = alpha;
      g.beginPath();
      for (const t of placed) {
        const [lat, lon] = t.at!;
        g.moveTo(x(lon) + r * grow, y(lat));
        g.arc(x(lon), y(lat), r * grow, 0, 7);
      }
      g.fill();
    }
  }, [world, placed, palette, size, onDark]);
  const find = (e: React.PointerEvent | React.MouseEvent) => {
    const b = canvas.current!.getBoundingClientRect();
    const px = e.clientX - b.left;
    const py = e.clientY - b.top;
    let best: typeof near = null;
    let far = 20 ** 2;
    for (const t of placed) {
      const x = ((t.at![1] + 180) / 360) * b.width;
      const y = ((TOP - t.at![0]) / (TOP - LOW)) * b.height;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d < far) {
        far = d;
        best = { t, x, y };
      }
    }
    return best;
  };
  return (
    <div className={cn('relative', className)} style={{ aspectRatio: `360 / ${TOP - LOW}` }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className={cn('size-full', near && 'cursor-pointer')}
        onPointerMove={(e) => e.pointerType === 'mouse' && setNear(find(e))}
        onPointerLeave={() => setNear(null)}
        onClick={(e) => {
          const hit = find(e);
          if (hit) onPick(hit.t);
        }}
      />
      {near ? (
        <>
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2',
              onDark ? 'border-white' : 'border-text',
              motion === 'full' && 'lh-pop',
            )}
            style={{ left: near.x, top: near.y }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute z-10 max-w-52 -translate-x-1/2 truncate rounded-lg bg-slate-950/90 px-2.5 py-1 text-label text-white shadow-lg"
            style={{
              left: Math.max(80, Math.min(size - 80, near.x)),
              top: near.y > 46 ? near.y - 42 : near.y + 16,
            }}
          >
            {near.t.name}
          </span>
        </>
      ) : null}
    </div>
  );
}
