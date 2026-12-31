'use client';
import * as React from 'react';
import { SOLAR_PLANETS, learnFile, oceanLife } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Scene } from './cover';
import { Backdrop, useKit } from './kit';
import { Portrait } from './ocean/portrait';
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

export type PreviewKind =
  | 'world'
  | 'earth'
  | 'solar'
  | 'galaxy'
  | 'spots'
  | 'facts'
  | 'labs'
  | 'ocean'
  | 'dive'
  | 'peaks'
  | 'climb'
  | 'island'
  | 'hole'
  | 'warming'
  | 'flood';
/** Where the lights of `spots` stand on the ball, in hundredths. */
const SPOTS = [[30, 34], [52, 24], [66, 46], [42, 58], [24, 56], [58, 70]] as const; // prettier-ignore

export function LivePreview({
  kind,
  colour = '#7bcfff',
  view = 0,
  className,
}: {
  kind: PreviewKind;
  /** Of the lights on the Earth. */
  colour?: string;
  /** Another side of the Earth, nearer or farther, so cards beside each other differ. */
  view?: number;
  className?: string;
}) {
  const { motion } = useKit();
  const turn = motion === 'full';
  if (kind === 'facts' || kind === 'labs')
    return (
      <Scene
        {...(kind === 'facts'
          ? { hero: 'bulb', side: ['magnifier'], scene: 'rays', tone: 'gold' }
          : { hero: 'headgears', side: ['target'], scene: 'cogs', tone: 'wine' })}
        sizes="260px"
        className={cn('cv-slow cv-lift !absolute inset-0 -z-20', className)}
      />
    );
  if (kind === 'island' || kind === 'hole')
    return (
      <span aria-hidden data-turn={turn || undefined} className={cn('live absolute inset-0 -z-20 overflow-hidden bg-[#05060f]', className)}>
        {/* Pictures of Galaxy Explorer itself (docs/galaxy-explorer.md → Cards). */}
        <span className="live-peak" style={{ backgroundImage: `url(${learnFile(`/learn/galaxy/card-${kind}.webp`)})` }} />
      </span>
    ); // prettier-ignore
  if (kind === 'warming' || kind === 'flood')
    return (
      <span aria-hidden data-turn={turn || undefined} className={cn('live absolute inset-0 -z-20 overflow-hidden bg-[#07131a]', className)}>
        {/* Pictures of Climate Explorer itself (docs/climate-explorer.md → Cards). */}
        <span className="live-peak" style={{ backgroundImage: `url(${learnFile(`/learn/climate/card-${kind}.webp`)})` }} />
      </span>
    ); // prettier-ignore
  if (kind === 'peaks' || kind === 'climb')
    return (
      <span aria-hidden data-turn={turn || undefined} className={cn('live absolute inset-0 -z-20 overflow-hidden bg-[#7fa8cf]', className)}>
        {/* Pictures of Mountain Explorer itself (docs/mountain-explorer.md → Cards). */}
        <span className="live-peak" style={{ backgroundImage: `url(${learnFile(`/learn/mountains/card-${kind}.webp`)})` }} />
      </span>
    ); // prettier-ignore
  if (kind === 'dive')
    return (
      <span aria-hidden data-turn={turn || undefined} className={cn('live live-deep absolute inset-0 -z-20 overflow-hidden', className)}>
        {(['turtle', 'blue-whale', 'dumbo', 'anglerfish'] as const).map((id, i) => (
          <span key={id} className="live-swim" style={{ '--y': `${8 + i * 15}%`, '--s': `${15 + i * 4}s`, '--from': `${-i * 6.3 - 4}s` } as React.CSSProperties}>
            <Portrait id={id} colour={oceanLife(id)!.colour} size={i === 1 ? 86 : 46} />
          </span>
        ))}
        {[14, 32, 55, 71, 88].map((x, i) => (
          <span key={x} className="live-bubble" style={{ '--x': `${x}%`, '--s': `${6 + (i % 3) * 2}s`, '--from': `${-i * 1.7}s` } as React.CSSProperties} />
        ))}
      </span>
    ); // prettier-ignore
  return (
    <span
      aria-hidden
      data-turn={turn || undefined}
      className={cn('live absolute inset-0 -z-20 overflow-hidden bg-[#040818]', className)}
    >
      <Backdrop kind="stars" />
      {kind === 'galaxy' ? (
        <span className="live-galaxy">
          <i />
          <i />
          <b />
        </span>
      ) : kind === 'ocean' ? (
        <span className="live-earth live-air">
          <span
            className="live-floor"
            style={{ backgroundImage: `url(${learnFile('/learn/ocean/floor-2048.webp')})` }}
          />
        </span>
      ) : kind !== 'solar' ? (
        <span
          className={cn('live-earth', kind === 'earth' && 'live-air')}
          data-near={(kind === 'spots' && view % 3) || undefined}
          style={{ '--turn': `${-view * 5.3}s` } as React.CSSProperties}
        >
          <Globe id="earth" size={190} turn={turn} />
          {kind === 'earth' ? <span className="live-night" /> : null}
          {kind === 'spots'
            ? SPOTS.map(([x, y], i) => (
                <span
                  key={i}
                  className="live-spot"
                  style={
                    { left: `${x}%`, top: `${y}%`, '--c': colour, animationDelay: `${-i * 0.6}s` } as React.CSSProperties // prettier-ignore
                  }
                />
              ))
            : null}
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
