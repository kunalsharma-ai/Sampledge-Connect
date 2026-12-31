'use client';
import * as React from 'react';
import { SOLAR_PLANETS } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Backdrop, useKit } from './kit';
import { Globe } from './solar/parts';
import './live-preview.css';

/**
 * The moving picture on an explorer's card: real maps on turning balls, drawn by the browser's own
 * layers. A card takes no 3D context, so any number of them can stand on a page.
 */
const SHOWN = [
  { id: 'mercury', size: 10, orbit: 84, seconds: 9 },
  { id: 'venus', size: 14, orbit: 116, seconds: 14 },
  { id: 'earth', size: 16, orbit: 150, seconds: 20 },
  { id: 'mars', size: 12, orbit: 184, seconds: 28 },
  { id: 'jupiter', size: 30, orbit: 240, seconds: 44 },
] as const;

export function LivePreview({ kind, className }: { kind: 'world' | 'solar'; className?: string }) {
  const { motion } = useKit();
  const turn = motion === 'full';
  return (
    <span
      aria-hidden
      data-turn={turn || undefined}
      className={cn('live absolute inset-0 -z-20 overflow-hidden bg-[#040818]', className)}
    >
      <Backdrop kind="stars" />
      {kind === 'world' ? (
        <span className="live-earth">
          <Globe id="earth" size={190} turn={turn} />
        </span>
      ) : (
        <span className="live-system">
          <Globe id="sun" size={44} turn={turn} className="live-sun" />
          {SHOWN.filter((s) => SOLAR_PLANETS.some((p) => p.id === s.id)).map((s, i) => (
            <span
              key={s.id}
              className="live-orbit"
              style={
                { '--o': `${s.orbit}px`, '--s': `${s.seconds}s`, '--from': `${-i * 0.37 * s.seconds}s` } as React.CSSProperties // prettier-ignore
              }
            >
              <span className="live-planet">
                <Globe id={s.id} size={s.size} turn={turn} />
              </span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
