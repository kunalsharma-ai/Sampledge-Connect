'use client';
import * as React from 'react';
import { SOLAR_BODIES, solarBody } from '@sampledge/contracts';
import { placeOf, tripTimes } from '@/lib/solar-sky';
import { Globe } from './parts';

const ROUND = SOLAR_BODIES.filter(
  (b) => b.kind === 'planet' || b.id === 'pluto' || b.id === 'ceres',
);
/** Squeezed like the 3D overview, so that near and far planets both have room. */
const far = (au: number) => 9.6 * au ** 0.42;
const flat = (id: string, ms: number): [number, number] => {
  const [x, y] = placeOf(id, ms);
  const r = Math.hypot(x, y);
  const k = far(r) / r;
  return [x * k, -y * k];
};

/**
 * The solar system without 3D (docs/solar-system.md → Without 3D): seen from above, with the
 * planets where they really are. Used where a device can't draw 3D or it was switched off.
 */
export function Orrery({ ms, chosen, lineup, onPick }: { ms: number; chosen: string | null; lineup: string[] | null; onPick: (id: string) => void }) {
  const day = Math.floor(ms / 864e5);
  const year = Math.floor(day / 365);
  const paths = React.useMemo(
    () => ROUND.map((b) => ({ b, d: `M${tripTimes(b.id, year * 365 * 864e5, 90).map((t) => flat(b.id, Math.max(-22e11, Math.min(41e11, t))).map((n) => n.toFixed(2)).join(' ')).join('L')}Z` })),
    [year],
  );
  if (lineup) {
    const top = Math.max(...lineup.map((id) => solarBody(id)!.radius));
    return (
      <div className="flex h-full items-center justify-evenly gap-4 p-6" data-testid="solar-flat">
        {lineup.map((id) => (
          <button key={id} type="button" onClick={() => onPick(id)} className="flex flex-col items-center gap-3 text-label text-text">
            <Globe id={id} turn size={Math.max(5, (150 * solarBody(id)!.radius) / top)} className={id === 'saturn' ? 'mx-16' : ''} />
            {solarBody(id)!.name}
          </button>
        ))}
      </div>
    );
  }
  const one = chosen && !ROUND.some((b) => b.id === chosen) && chosen !== 'sun' ? chosen : null;
  return (
    <div className="flex h-full items-center justify-center p-3" data-testid="solar-flat">
      {one ? (
        <Globe id={one} size={200} turn />
      ) : (
        <div className="relative aspect-square h-full max-h-full max-w-full" style={{ width: 'min(100cqw, 100%)' }}>
          <svg viewBox="-50 -50 100 100" className="absolute inset-0 size-full" aria-hidden>
            {paths.map(({ b, d }) => <path key={b.id} d={d} className="sol-orbit-line" stroke={b.colour} vectorEffect="non-scaling-stroke" strokeWidth={b.id === chosen ? 2 : 1} />)}
          </svg>
          {[solarBody('sun')!, ...ROUND].map((b) => {
            const [x, y] = b.id === 'sun' ? [0, 0] : flat(b.id, day * 864e5);
            const size = b.id === 'sun' ? 30 : Math.max(9, 11 * (b.radius / 6371) ** 0.35);
            return (
              <button key={b.id} type="button" title={b.name} aria-label={b.name} aria-pressed={b.id === chosen} onClick={() => onPick(b.id)} className="absolute flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full aria-pressed:ring-2 aria-pressed:ring-white" style={{ left: `${50 + x}%`, top: `${50 + y}%` }}>
                <Globe id={b.id} size={size} />
                {(b.far ?? 0) > 500 ? <span className="pointer-events-none absolute top-full -mt-1.5 text-meta text-text">{b.name}</span> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
} // prettier-ignore
