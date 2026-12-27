'use client';
import * as React from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { GEO_COUNTRIES, type GeoContinent } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { geoProject, useGeoWorld, type GeoWorld } from './geo-assets';

type Box = { x: number; y: number; w: number; h: number };

/** Bounds of a continent's countries (their main bodies), padded. */
function continentBox(world: GeoWorld, c: GeoContinent): Box {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const k of GEO_COUNTRIES) {
    if (k.continents[0] !== c) continue;
    const b = world.countries[k.code]?.box;
    if (!b) continue;
    // Pacific islands across the date line would stretch Oceania round the world.
    if (c === 'OC' && b[0] < world.w * 0.3) continue;
    // Russia would stretch Europe across Asia.
    if (b[2] > world.w * 0.3) continue;
    x0 = Math.min(x0, b[0]);
    y0 = Math.min(y0, b[1]);
    x1 = Math.max(x1, b[0] + b[2]);
    y1 = Math.max(y1, b[1] + b[3]);
  }
  return fit(world, { x: x0 - 20, y: y0 - 20, w: x1 - x0 + 40, h: y1 - y0 + 40 });
}

/** Grows a box to the map's shape and keeps it on the map. */
function fit(world: GeoWorld, b: Box): Box {
  const ratio = world.w / world.h;
  let { x, y, w, h } = b;
  if (w / h > ratio) {
    const nh = w / ratio;
    y -= (nh - h) / 2;
    h = nh;
  } else {
    const nw = h * ratio;
    x -= (nw - w) / 2;
    w = nw;
  }
  w = Math.min(Math.max(w, world.w / 12), world.w);
  h = w / ratio;
  x = Math.min(Math.max(x, 0), world.w - w);
  y = Math.min(Math.max(y, 0), world.h - h);
  return { x, y, w, h };
}

/** Every country path, drawn once (selection and highlights are overlays on top). */
const BaseLayer = React.memo(function BaseLayer({
  world,
  noBorders,
}: {
  world: GeoWorld;
  noBorders: boolean;
}) {
  return (
    <g>
      {world.others.map((d, i) => (
        <path
          key={i}
          d={d}
          fill={noBorders ? 'var(--geo-land)' : 'var(--geo-other)'}
          stroke="none"
        />
      ))}
      {Object.entries(world.countries).map(([code, c]) =>
        c.d ? (
          <path
            key={code}
            d={c.d}
            data-code={code}
            className="geo-country"
            fill="var(--geo-land)"
            stroke={noBorders ? 'none' : 'var(--geo-border)'}
            strokeWidth={0.35}
            vectorEffect="non-scaling-stroke"
          />
        ) : null,
      )}
    </g>
  );
});

export interface WorldMapProps {
  highlight?: string;
  pin?: [number, number];
  focus?: GeoContinent | null;
  noBorders?: boolean;
  /** Tapping a country calls onPick. */
  onPick?: (code: string) => void;
  selected?: readonly string[];
  /** After answering: right country(ies) in green, a wrong pick in red. */
  reveal?: { right?: readonly string[]; wrong?: string | null };
  className?: string;
}

export function WorldMap({
  highlight,
  pin,
  focus,
  noBorders = false,
  onPick,
  selected = [],
  reveal,
  className,
}: WorldMapProps) {
  const { data: world, error } = useGeoWorld();
  const svgRef = React.useRef<SVGSVGElement>(null);
  const home = React.useMemo<Box | null>(
    () =>
      world ? (focus ? continentBox(world, focus) : { x: 0, y: 0, w: world.w, h: world.h }) : null,
    [world, focus],
  );
  const [vb, setVb] = React.useState<Box | null>(null);
  React.useEffect(() => setVb(home), [home]);
  const [hover, setHover] = React.useState<string | null>(null);
  const drag = React.useRef<{ id: number; x: number; y: number; vb: Box; moved: boolean } | null>(
    null,
  );
  const pinch = React.useRef<Map<number, { x: number; y: number }>>(new Map());

  if (error) return <div className="p-6 text-center text-body text-danger">{error}</div>;
  if (!world || !vb)
    return (
      <div
        className={cn(
          'aspect-[1000/520] w-full animate-pulse rounded-2xl bg-sky-900/40',
          className,
        )}
      />
    );

  const toMap = (cx: number, cy: number, b = vb): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [b.x + ((cx - r.left) / r.width) * b.w, b.y + ((cy - r.top) / r.height) * b.h];
  };
  const zoomAt = (k: number, mx?: number, my?: number) =>
    setVb((b) => {
      if (!b) return b;
      const cx = mx ?? b.x + b.w / 2;
      const cy = my ?? b.y + b.h / 2;
      const w = Math.min(world.w, Math.max(world.w / 40, b.w * k));
      const h = (w * world.h) / world.w;
      return fit(world, { x: cx - ((cx - b.x) * w) / b.w, y: cy - ((cy - b.y) * h) / b.h, w, h });
    });

  const onWheel = (e: React.WheelEvent) => {
    const [mx, my] = toMap(e.clientX, e.clientY);
    zoomAt(e.deltaY > 0 ? 1.2 : 1 / 1.2, mx, my);
  };
  const onDown = (e: React.PointerEvent) => {
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 1)
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, vb, moved: false };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pinch.current.get(e.pointerId);
    if (pinch.current.size === 2 && prev) {
      const [a, b] = [...pinch.current.values()];
      const d0 = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...pinch.current.values()];
      const d1 = Math.hypot(c!.x - d!.x, c!.y - d!.y);
      if (d0 > 0 && d1 > 0) {
        const [mx, my] = toMap((c!.x + d!.x) / 2, (c!.y + d!.y) / 2);
        zoomAt(d0 / d1, mx, my);
      }
      if (drag.current) drag.current.moved = true;
      return;
    }
    const g = drag.current;
    if (!g || g.id !== e.pointerId) {
      const code = (e.target as Element).getAttribute?.('data-code');
      setHover(onPick && code ? code : null);
      return;
    }
    const r = svgRef.current!.getBoundingClientRect();
    const dx = ((e.clientX - g.x) / r.width) * g.vb.w;
    const dy = ((e.clientY - g.y) / r.height) * g.vb.h;
    if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 6) g.moved = true;
    if (g.moved) setVb(fit(world, { ...g.vb, x: g.vb.x - dx, y: g.vb.y - dy }));
  };
  const onUp = (e: React.PointerEvent) => {
    pinch.current.delete(e.pointerId);
    const g = drag.current;
    drag.current = null;
    if (!g || g.moved || !onPick) return;
    // Pointer capture retargets events to the svg: find what is under the finger.
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const code = el?.getAttribute('data-code');
    if (code) onPick(code);
  };

  const unit = vb.w / world.w;
  const rightSet = new Set(reveal?.right ?? []);
  const overlay = (code: string, fill: string, stroke = 'none', key = code) => {
    const c = world.countries[code];
    if (!c) return null;
    return (
      <g key={`${key}-${fill}`} pointerEvents="none">
        {c.d ? (
          <path
            d={c.d}
            fill={fill}
            stroke={stroke}
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {c.dot || !c.d ? (
          <circle
            cx={(c.dot ?? c.cap)[0]}
            cy={(c.dot ?? c.cap)[1]}
            r={5 * unit}
            fill={fill}
            stroke="#fff"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </g>
    );
  };
  const pinAt = pin ? geoProject(world, pin[0], pin[1]) : null;

  return (
    <div
      className={cn('relative w-full overflow-hidden rounded-2xl ring-1 ring-black/20', className)}
      data-testid="geo-map"
    >
      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        className="geo-map block aspect-[1000/520] w-full touch-none select-none"
        onWheel={onWheel}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="World map"
        style={{ cursor: onPick ? (hover ? 'pointer' : 'grab') : 'grab' }}
      >
        <rect x={0} y={0} width={world.w} height={world.h} fill="var(--geo-space)" />
        <path d={world.sphere} fill="var(--geo-sea)" />
        <path
          d={world.graticule}
          fill="none"
          stroke="var(--geo-grid)"
          strokeWidth={0.4}
          vectorEffect="non-scaling-stroke"
        />
        <BaseLayer world={world} noBorders={noBorders} />
        {/* Tiny countries get a dot you can tap. */}
        {Object.entries(world.countries).map(([code, c]) =>
          c.dot || !c.d ? (
            <circle
              key={code}
              data-code={code}
              className="geo-country"
              cx={(c.dot ?? c.cap)[0]}
              cy={(c.dot ?? c.cap)[1]}
              r={Math.max(1.6, 3.2 * unit)}
              fill="var(--geo-land)"
              stroke="var(--geo-border)"
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
            />
          ) : null,
        )}
        {hover && !rightSet.size ? overlay(hover, 'var(--geo-hover)') : null}
        {highlight ? overlay(highlight, 'var(--geo-highlight)', '#fff', 'hl') : null}
        {selected.map((c) => overlay(c, 'var(--geo-selected)', '#fff', 'sel'))}
        {[...rightSet].map((c) => overlay(c, 'var(--geo-right)', '#fff', 'ok'))}
        {reveal?.wrong ? overlay(reveal.wrong, 'var(--geo-wrong)', '#fff', 'bad') : null}
        {/* Rings so a small right answer can't be missed. */}
        {[...rightSet].map((code) => {
          const b = world.countries[code]?.box;
          if (!b) return null;
          return (
            <circle
              key={`ring-${code}`}
              cx={b[0] + b[2] / 2}
              cy={b[1] + b[3] / 2}
              r={Math.max(b[2], b[3]) / 2 + 10 * unit}
              fill="none"
              stroke="var(--geo-right)"
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
              className="geo-ring"
              pointerEvents="none"
            />
          );
        })}
        {pinAt ? (
          <g transform={`translate(${pinAt[0]} ${pinAt[1]}) scale(${unit})`} pointerEvents="none">
            <circle r={14} fill="#F43F5E" opacity={0.25} className="geo-pin-pulse" />
            <path
              d="M0 0 C-7 -10 -9 -14 -9 -19 A9 9 0 1 1 9 -19 C9 -14 7 -10 0 0 Z"
              fill="#F43F5E"
              stroke="#fff"
              strokeWidth={1.5}
            />
            <circle cy={-19} r={3.4} fill="#fff" />
          </g>
        ) : null}
      </svg>
      <ZoomButtons zoom={zoomAt} home={() => setVb(home)} what="map" />
    </div>
  );
}

export function ZoomButtons({
  zoom,
  home,
  what,
}: {
  /** Below 1 = closer. */
  zoom: (k: number) => void;
  home: () => void;
  what: string;
}) {
  return (
    <div className="absolute bottom-2 right-2 flex flex-col gap-1">
      <Button size="icon-sm" variant="secondary" aria-label="Zoom in" onClick={() => zoom(1 / 1.5)}>
        <Plus className="h-4 w-4" />
      </Button>
      <Button size="icon-sm" variant="secondary" aria-label="Zoom out" onClick={() => zoom(1.5)}>
        <Minus className="h-4 w-4" />
      </Button>
      <Button size="icon-sm" variant="secondary" aria-label={`Reset the ${what}`} onClick={home}>
        <RotateCcw className="h-4 w-4" />
      </Button>
    </div>
  );
}
