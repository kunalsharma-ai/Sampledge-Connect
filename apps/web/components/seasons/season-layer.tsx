'use client';
import './seasons.css';
import * as React from 'react';
import {
  SEASON_SCENES,
  SEASON_SHAPES,
  seasonColor,
  seasonScatter,
  type SeasonShape,
} from '@sampledge/design-tokens';
import type { SeasonDef } from '@sampledge/contracts';
import { useTheme } from '@sampledge/ui';
import { useActiveSeason, useSeasonPrefs } from '@/lib/seasons';

export function SeasonPicture({
  shape,
  colors,
  turn = 0,
  size,
  className,
  style,
}: {
  shape: SeasonShape;
  colors: readonly string[];
  turn?: number;
  size: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      style={style}
    >
      {SEASON_SHAPES[shape].map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={seasonColor(p.fill, colors, turn)}
          stroke={p.stroke === undefined ? undefined : seasonColor(p.stroke, colors, turn)}
          strokeWidth={p.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={p.opacity}
        />
      ))}
    </svg>
  );
}

const tones = (colors: readonly string[]) =>
  ({ '--se-a': colors[0], '--se-b': colors[1], '--se-c': colors[2] }) as React.CSSProperties;

function Garland({
  season,
  bulbs,
  size,
}: {
  season: Pick<SeasonDef, 'effect' | 'colors'>;
  bulbs: number;
  size: number;
}) {
  return (
    <div className="sc-season-garland">
      {Array.from({ length: bulbs }, (_, i) => (
        <span key={i} style={{ animationDelay: `${-(i % 5) * 0.7}s` }}>
          <SeasonPicture
            shape={SEASON_SCENES[season.effect]!.garland}
            colors={season.colors}
            turn={i % 3}
            size={size}
            style={{ marginTop: 1 + Math.abs(Math.sin((i / 4) * Math.PI)) * 5 }}
          />
        </span>
      ))}
    </div>
  );
}

/**
 * The garland on the header's top edge. It is drawn inside the header, behind its words and
 * buttons: over the whole app it covered "Feedback", the search box and the bell's count. A panel's
 * dashboard has the panel's own occasion theme, so none is drawn there (see SeasonLayer).
 */
export function SeasonGarland() {
  const active = useActiveSeason();
  const { season: prefs } = useSeasonPrefs();
  if (!active) return null;
  return (
    <div
      aria-hidden
      className="sc-season"
      data-bar=""
      data-motion-level={prefs.motion}
      style={tones(active.season.colors)}
    >
      <Garland season={active.season} bulbs={26} size={11} />
    </div>
  );
}

/** One occasion's decoration. `contained` draws it inside a card (settings and console). */
export function SeasonScene({
  season,
  motion,
  contained,
}: {
  season: Pick<SeasonDef, 'effect' | 'colors'>;
  motion: 'full' | 'calm' | 'off';
  contained?: boolean;
}) {
  const scene = SEASON_SCENES[season.effect]!;
  const { colors } = season;
  const count = contained ? Math.min(5, scene.count) : scene.count;
  return (
    <div
      aria-hidden
      className="sc-season"
      data-motion-level={motion}
      data-contained={contained ? '' : undefined}
      style={tones(colors)}
    >
      <div className="sc-season-glow" />
      {contained ? <Garland season={season} bulbs={9} size={10} /> : null}
      {motion === 'full'
        ? Array.from({ length: count }, (_, i) =>
            scene.move === 'burst' ? (
              <span
                key={i}
                className="sc-season-burst"
                style={{
                  left: `${12 + seasonScatter(i) * 76}%`,
                  top: `${10 + seasonScatter(i, 1) * 34}%`,
                  animationDelay: `${i * 2.3}s`,
                }}
              >
                {Array.from({ length: 10 }, (_, k) => (
                  <i
                    key={k}
                    style={
                      {
                        '--turn': `${k * 36}deg`,
                        background: colors[(i + k) % 3],
                        animationDelay: `${i * 2.3}s`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </span>
            ) : (
              <span
                key={i}
                className="sc-season-piece"
                data-move={scene.move}
                style={
                  {
                    left: `${seasonScatter(i) * 97}%`,
                    top:
                      scene.move === 'sway' || scene.move === 'twinkle' || scene.move === 'fly'
                        ? `${6 + seasonScatter(i, 2) * (scene.move === 'fly' ? 40 : 62)}%`
                        : undefined,
                    animationDuration: `${(scene.move === 'twinkle' ? 3 : 17) + seasonScatter(i, 3) * 12}s`,
                    animationDelay: `${-seasonScatter(i, 4) * 26}s`,
                    '--drift': `${(seasonScatter(i, 5) - 0.5) * 130}px`,
                  } as React.CSSProperties
                }
              >
                <SeasonPicture
                  shape={scene.piece}
                  colors={colors}
                  turn={i % 3}
                  size={
                    (scene.piece === 'puff' ? 46 : scene.piece === 'kite' ? 24 : 12) +
                    Math.round(seasonScatter(i, 6) * 10)
                  }
                />
              </span>
            ),
          )
        : null}
    </div>
  );
}

/**
 * The seasonal look over the whole app: a soft glow and a few slow pieces (the garland is in the
 * header, see SeasonGarland). It never takes a click, sits under every dialog, menu and call, moves only with
 * transform and opacity, and stands still for people who prefer reduced motion.
 */
export function SeasonLayer() {
  const active = useActiveSeason();
  const { season: prefs } = useSeasonPrefs();
  const { setGuestPalette, brand, appearance } = useTheme();
  // Only for people who asked for it, and never over a company's own colours.
  const palette =
    active && prefs.colours && !(brand && appearance.palette === 'brand')
      ? active.season.palette
      : null;
  React.useEffect(() => {
    setGuestPalette(palette);
    return () => setGuestPalette(null);
  }, [palette, setGuestPalette]);
  if (!active) return null;
  return (
    <div data-testid="season-layer" data-season={active.season.id}>
      <SeasonScene season={active.season} motion={prefs.motion} />
    </div>
  );
}
