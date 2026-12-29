'use client';
import * as React from 'react';
import {
  BRAND,
  LOGO_GEOMETRY,
  LOGO_ON_TILE,
  logoVariant,
  type LogoVariant,
} from '@sampledge/design-tokens';
import { cn } from '../cn.js';

/**
 * The official SampConnect logo, Together: two people linking arms (shapes and colours from
 * @sampledge/design-tokens BRAND / LOGO_GEOMETRY / LOGO_VARIANTS). Every logo in the web app
 * comes from this file; its motion is in apps/web/app/globals.css (.sc-logo).
 */
const G = LOGO_GEOMETRY;

/** The official green without its tile sits on the page itself, so it brightens in dark themes. */
const ON_PAGE = ['light-dark(#2BDCA6, #45E8B2)', 'light-dark(#0A8060, #14B083)'] as const;

function Gradients({ v, gid, tile }: { v: LogoVariant; gid: string; tile: boolean }) {
  const page = !tile && v.id === 'classic' ? ON_PAGE : null;
  return (
    <>
      <linearGradient id={`t${gid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={v.tile[0]} />
        <stop offset="1" stopColor={v.tile[1]} />
      </linearGradient>
      <linearGradient id={`l${gid}`} gradientUnits="userSpaceOnUse" {...G.leftGradient}>
        <stop offset="0" stopColor={v.left[0]} style={page ? { stopColor: page[0] } : undefined} />
        <stop offset="1" stopColor={v.left[1]} style={page ? { stopColor: page[1] } : undefined} />
      </linearGradient>
      <linearGradient id={`r${gid}`} gradientUnits="userSpaceOnUse" {...G.rightGradient}>
        <stop offset="0" stopColor={v.right[0]} />
        <stop offset="1" stopColor={v.right[1]} />
      </linearGradient>
    </>
  );
}

function TileRect({ gid }: { gid: string }) {
  return (
    <rect
      width="120"
      height="120"
      rx="34"
      fill={`url(#t${gid})`}
      stroke="rgba(6,40,29,0.12)"
      strokeWidth="1.5"
    />
  );
}

/** The two people and their linked arms; the classes carry the motion (globals.css). */
function People({ gid }: { gid: string }) {
  return (
    <>
      {(['right', 'left'] as const).map((side) => (
        <g key={side} className={`sc-logo__person sc-logo__person--${side}`}>
          <path
            className="sc-logo__arms"
            d={G[side].body}
            pathLength={100}
            fill="none"
            stroke={`url(#${side[0]}${gid})`}
            strokeWidth={G.width}
            strokeLinecap="round"
          />
          <g className="sc-logo__ball">
            <circle className="sc-logo__head" {...G[side].head} fill={`url(#${side[0]}${gid})`} />
          </g>
        </g>
      ))}
    </>
  );
}

/** The flash of light when the arms link: a ring and ten sparks from where they meet. */
function Spark() {
  const { cx, cy } = G.hands;
  return (
    <g className="sc-logo__flash">
      <circle className="sc-logo__ring" cx={cx} cy={cy} r="30" fill="none" />
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const far = i % 2 ? 62 : 78;
        return (
          <circle
            key={i}
            className="sc-logo__spark"
            cx={cx}
            cy={cy}
            r={i % 2 ? 3 : 4.5}
            fill={i % 2 ? BRAND.greenBright : BRAND.gold}
            style={
              {
                '--x': `${Math.round(Math.cos(a) * far)}px`,
                '--y': `${Math.round(Math.sin(a) * far)}px`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </g>
  );
}

/**
 * The logo at rest: every few seconds the two nod to each other, and when the button or card it
 * stands in is pointed at, they link arms again. `tile` draws the rounded app-icon tile.
 */
export function LogoMark({
  className,
  variant = 'classic',
  tile = true,
}: {
  className?: string;
  variant?: string;
  tile?: boolean;
}) {
  const gid = React.useId().replace(/:/g, '');
  const v = logoVariant(variant);
  return (
    <svg viewBox={G.viewBox} className={cn('sc-logo sc-logo--idle size-8', className)} aria-hidden>
      <defs>
        <Gradients v={v} gid={gid} tile={tile} />
      </defs>
      {tile ? <TileRect gid={gid} /> : null}
      <g transform={tile ? LOGO_ON_TILE : undefined}>
        <People gid={gid} />
      </g>
    </svg>
  );
}

/**
 * Animated logo for loading states, sign-in and the welcome greeting.
 * - `intro`: two balls of light bounce in from both sides and become the heads, the arms reach
 *   out and link with a flash and a ring of sparks, a shine runs over the tile, then they nod.
 * - `loading`: they bounce in turn and their arms sway, for as long as the work takes (no
 *   minimum time).
 * - `celebrate`: intro, then the whole logo keeps a gentle hop (welcome greeting).
 * `tile` false draws the people alone (as in the wordmark).
 * SVG + CSS transforms/opacity only; everything holds still under prefers-reduced-motion.
 */
export function AnimatedLogo({
  className,
  mode = 'loading',
  label,
  variant = 'classic',
  tile = true,
}: {
  className?: string;
  mode?: 'intro' | 'loading' | 'celebrate';
  /** Accessible name; omit when a visible label sits next to it. */
  label?: string;
  variant?: string;
  tile?: boolean;
}) {
  const gid = React.useId().replace(/:/g, '');
  const v = logoVariant(variant);
  return (
    <svg
      viewBox={tile ? '-14 -14 148 148' : G.viewBox}
      className={cn('sc-logo size-14 overflow-visible', `sc-logo--${mode}`, className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <Gradients v={v} gid={gid} tile={tile} />
        {tile ? (
          <>
            <radialGradient id={`h${gid}`}>
              <stop offset="0" stopColor={BRAND.greenBright} stopOpacity="0.9" />
              <stop offset="0.6" stopColor={BRAND.mint} stopOpacity="0.35" />
              <stop offset="1" stopColor={BRAND.gold} stopOpacity="0" />
            </radialGradient>
            <clipPath id={`c${gid}`}>
              <rect width="120" height="120" rx="34" />
            </clipPath>
          </>
        ) : null}
      </defs>
      {tile ? (
        <circle className="sc-logo__halo" cx="60" cy="60" r="70" fill={`url(#h${gid})`} />
      ) : null}
      <g className={tile ? 'sc-logo__tile' : undefined}>
        {tile ? <TileRect gid={gid} /> : null}
        <g clipPath={tile ? `url(#c${gid})` : undefined}>
          <g transform={tile ? LOGO_ON_TILE : undefined}>
            <People gid={gid} />
          </g>
          {tile ? (
            <rect className="sc-logo__shine" x="-50" y="-20" width="34" height="160" fill="#fff" />
          ) : null}
        </g>
        {mode === 'loading' ? null : (
          <g transform={tile ? LOGO_ON_TILE : undefined}>
            <Spark />
          </g>
        )}
      </g>
    </svg>
  );
}
