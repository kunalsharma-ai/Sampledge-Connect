'use client';
import * as React from 'react';
import { SECTION_IDENTITIES, type SectionKey, type SectionScene } from '@sampledge/design-tokens';

/**
 * The ambient wash behind a section's header area: two soft radial glows in the section's
 * colours that fade out downwards. Never takes pointer events. Hidden when Background effects
 * is off. The moving motif (bubbles for Messages, pulse rings for Calls, a time grid for
 * Meetings...) is SectionAmbientArt, drawn in the top bar.
 */
export function SectionAmbient({ section }: { section: SectionKey }) {
  return (
    <div aria-hidden className="sc-ambient" data-scene={SECTION_IDENTITIES[section].scene}>
      <div className="sc-ambient-wash" />
    </div>
  );
}

/**
 * The section's moving motif, drawn inside the top bar (over its glass background, under its
 * content) so it reads as living, section-coloured light and never crosses page content.
 */
export function SectionAmbientArt({
  section,
  onHero = false,
  inBar = false,
}: {
  section: SectionKey;
  /** Drawn in the top bar: kept to the left, away from the buttons, so it never sits behind them. */
  inBar?: boolean;
  /** Drawn on a section-coloured hero: the motif turns to frosted white light. */
  onHero?: boolean;
}) {
  const scene = SECTION_IDENTITIES[section].scene;
  // The top bar may draw the same section in its own colours at the same time.
  const grad = `sc-amb-g-${section}${onHero ? '-hero' : ''}`;
  return (
    <svg
      aria-hidden
      className="sc-ambient-art"
      data-scene={scene}
      data-on-hero={onHero ? '' : undefined}
      data-in-bar={inBar ? '' : undefined}
      viewBox="0 0 1200 220"
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--sec-from)" />
          <stop offset="55%" stopColor="var(--sec-via)" />
          <stop offset="100%" stopColor="var(--sec-to)" />
        </linearGradient>
      </defs>
      <Motif scene={scene} grad={`url(#${grad})`} />
    </svg>
  );
}

/** Deterministic pseudo-random numbers so scenes look the same on every render. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function Motif({ scene, grad }: { scene: SectionScene; grad: string }) {
  const via = 'var(--sec-via)';
  const to = 'var(--sec-to)';
  switch (scene) {
    case 'sweep':
      return (
        <g>
          <rect
            className="sc-a-sweep"
            x="-400"
            y="-40"
            width="260"
            height="320"
            fill={to}
            opacity="0.18"
            transform="skewX(-24)"
          />
          <circle cx="1040" cy="40" r="120" fill={grad} opacity="0.18" className="sc-a-breathe" />
          <circle
            cx="1130"
            cy="150"
            r="46"
            fill={to}
            opacity="0.2"
            className="sc-a-float"
            style={{ animationDelay: '-3s' }}
          />
        </g>
      );
    case 'bubbles': {
      const r = seeded(7);
      return (
        <g>
          {Array.from({ length: 11 }, (_, i) => {
            const w = 56 + r() * 70;
            const x = 520 + i * 62 + r() * 30;
            const y = 30 + r() * 150;
            return (
              <g
                key={i}
                className="sc-a-float"
                style={{ animationDelay: `${-i * 1.3}s`, animationDuration: `${9 + r() * 6}s` }}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={w * 0.52}
                  rx={w * 0.26}
                  fill={i % 3 ? via : grad}
                  opacity={0.1 + r() * 0.14}
                />
                <path
                  d={`M${x + (i % 2 ? w - 12 : 10)} ${y + w * 0.5} l ${i % 2 ? 10 : -8} 9 l ${i % 2 ? -2 : 12} -9z`}
                  fill={via}
                  opacity={0.12}
                />
              </g>
            );
          })}
        </g>
      );
    }
    case 'rings':
      return (
        <g transform="translate(1020 110)">
          {[0, 1, 2, 3].map((i) => (
            <circle
              key={i}
              r="70"
              fill="none"
              stroke={i % 2 ? to : via}
              strokeWidth="2.5"
              className="sc-a-pulse"
              style={{ animationDelay: `${i * 0.9}s` }}
            />
          ))}
          <circle r="26" fill={grad} opacity="0.35" />
        </g>
      );
    case 'cards': {
      const r = seeded(3);
      return (
        <g>
          {[0, 1, 2, 3, 4].map((i) => (
            <g
              key={i}
              className="sc-a-tilt"
              style={{
                animationDelay: `${-i * 1.7}s`,
                transformOrigin: `${700 + i * 110}px 110px`,
              }}
            >
              <rect
                x={640 + i * 110}
                y={50 + r() * 50}
                width="96"
                height="120"
                rx="18"
                fill={i % 2 ? via : grad}
                opacity={0.14}
                transform={`rotate(${-8 + i * 4} ${688 + i * 110} 110)`}
              />
              <circle cx={688 + i * 110} cy={92 + r() * 30} r="16" fill={to} opacity="0.22" />
            </g>
          ))}
        </g>
      );
    }
    case 'stories':
      return (
        <g>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i} className="sc-a-rise" style={{ animationDelay: `${-i * 1.1}s` }}>
              <circle
                cx={600 + i * 96}
                cy={110}
                r="36"
                fill="none"
                stroke={grad}
                strokeWidth="5"
                opacity="0.35"
              />
              <circle cx={600 + i * 96} cy={110} r="26" fill={i % 2 ? to : via} opacity="0.14" />
            </g>
          ))}
        </g>
      );
    case 'layers':
      return (
        <g className="sc-a-stack">
          {[0, 1, 2].map((i) => (
            <rect
              key={i}
              x={820 - i * 46}
              y={40 + i * 34}
              width="280"
              height="120"
              rx="22"
              fill={i === 2 ? grad : i ? via : to}
              opacity={0.1 + i * 0.07}
              className="sc-a-layer"
              style={{ animationDelay: `${i * 0.6}s` }}
            />
          ))}
        </g>
      );
    case 'grid':
      return (
        <g>
          {Array.from({ length: 10 }, (_, i) => (
            <line
              key={`v${i}`}
              x1={560 + i * 66}
              y1="0"
              x2={560 + i * 66}
              y2="220"
              stroke={via}
              strokeOpacity="0.14"
            />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <line
              key={`h${i}`}
              x1="520"
              y1={20 + i * 46}
              x2="1200"
              y2={20 + i * 46}
              stroke={via}
              strokeOpacity="0.12"
            />
          ))}
          <rect x="692" y="66" width="130" height="40" rx="10" fill={grad} opacity="0.22" />
          <rect x="890" y="112" width="190" height="40" rx="10" fill={to} opacity="0.18" />
          <g className="sc-a-breathe">
            <line
              x1="520"
              y1="132"
              x2="1200"
              y2="132"
              stroke={to}
              strokeWidth="2.5"
              strokeOpacity="0.55"
            />
            <circle cx="760" cy="132" r="6" fill={to} />
          </g>
        </g>
      );
    case 'bars':
    case 'chart': {
      const r = seeded(scene === 'bars' ? 11 : 5);
      const hs = Array.from({ length: 12 }, () => 40 + r() * 130);
      if (scene === 'bars')
        return (
          <g>
            {hs.map((h, i) => (
              <rect
                key={i}
                x={620 + i * 46}
                y={200 - h}
                width="26"
                height={h}
                rx="8"
                fill={i % 3 ? via : grad}
                opacity="0.2"
                className="sc-a-fill"
                style={{
                  animationDelay: `${i * 0.12}s`,
                  transformOrigin: `${633 + i * 46}px 200px`,
                }}
              />
            ))}
          </g>
        );
      const pts = hs.map((h, i) => `${560 + i * 58},${210 - h}`).join(' ');
      return (
        <g>
          <polygon points={`560,220 ${pts} ${560 + 11 * 58},220`} fill={grad} opacity="0.14" />
          <polyline
            points={pts}
            fill="none"
            stroke={to}
            strokeWidth="3"
            strokeOpacity="0.6"
            strokeLinejoin="round"
            pathLength={1}
            className="sc-a-draw"
          />
          {hs.map((h, i) =>
            i % 3 === 2 ? (
              <circle key={i} cx={560 + i * 58} cy={210 - h} r="5" fill={to} opacity="0.7" />
            ) : null,
          )}
        </g>
      );
    }
    case 'ticks':
      return (
        <g>
          {[0, 1, 2, 3, 4].map((i) => (
            <g
              key={i}
              className="sc-a-pop"
              style={{
                animationDelay: `${i * 0.8}s`,
                transformOrigin: `${680 + i * 104}px ${80 + (i % 2) * 60}px`,
              }}
            >
              <circle
                cx={680 + i * 104}
                cy={80 + (i % 2) * 60}
                r="30"
                fill={i % 2 ? via : grad}
                opacity="0.2"
              />
              <path
                d={`M${666 + i * 104} ${80 + (i % 2) * 60} l10 10 l18 -20`}
                fill="none"
                stroke={to}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.6"
              />
            </g>
          ))}
        </g>
      );
    case 'waves':
      return (
        <g>
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              className="sc-a-wave"
              style={{ animationDelay: `${-i * 2}s` }}
              d={`M0 ${120 + i * 26} C 200 ${80 + i * 26}, 400 ${160 + i * 26}, 600 ${120 + i * 26} S 1000 ${80 + i * 26}, 1200 ${120 + i * 26} S 1600 ${160 + i * 26}, 1800 ${120 + i * 26}`}
              fill="none"
              stroke={i === 1 ? to : via}
              strokeWidth={10 - i * 3}
              strokeOpacity={0.16}
              strokeLinecap="round"
            />
          ))}
        </g>
      );
    case 'blocks':
      return (
        <g>
          {[0, 1, 2, 3, 4].map((i) => (
            <g
              key={i}
              className="sc-a-float"
              style={{ animationDelay: `${-i * 1.9}s`, animationDuration: '11s' }}
            >
              <path
                d={`M${700 + i * 100} ${70 + (i % 2) * 40} l40 -22 l40 22 l-40 22z`}
                fill={to}
                opacity="0.22"
              />
              <path
                d={`M${700 + i * 100} ${70 + (i % 2) * 40} l40 22 v46 l-40 -22z`}
                fill={via}
                opacity="0.2"
              />
              <path
                d={`M${780 + i * 100} ${70 + (i % 2) * 40} l-40 22 v46 l40 -22z`}
                fill={grad}
                opacity="0.26"
              />
            </g>
          ))}
        </g>
      );
    case 'confetti':
    case 'spark': {
      const r = seeded(scene === 'confetti' ? 19 : 23);
      return (
        <g>
          {Array.from({ length: scene === 'confetti' ? 26 : 14 }, (_, i) => {
            const x = 460 + r() * 740;
            const y = 10 + r() * 190;
            const s = 4 + r() * 9;
            const fill = i % 3 === 0 ? grad : i % 3 === 1 ? via : to;
            return (
              <g
                key={i}
                className="sc-a-twinkle"
                style={{ animationDelay: `${-r() * 4}s`, transformOrigin: `${x}px ${y}px` }}
              >
                {scene === 'spark' ? (
                  <path
                    d={`M${x} ${y - s * 1.6} Q ${x} ${y} ${x + s * 1.6} ${y} Q ${x} ${y} ${x} ${y + s * 1.6} Q ${x} ${y} ${x - s * 1.6} ${y} Q ${x} ${y} ${x} ${y - s * 1.6}z`}
                    fill={fill}
                    opacity="0.45"
                  />
                ) : i % 2 ? (
                  <rect
                    x={x}
                    y={y}
                    width={s}
                    height={s * 0.5}
                    rx="1.5"
                    fill={fill}
                    opacity="0.4"
                    transform={`rotate(${r() * 90} ${x} ${y})`}
                  />
                ) : (
                  <circle cx={x} cy={y} r={s * 0.4} fill={fill} opacity="0.4" />
                )}
              </g>
            );
          })}
        </g>
      );
    }
    case 'orbs':
      return (
        <g>
          <circle
            cx="860"
            cy="90"
            r="110"
            fill="var(--sec-from)"
            opacity="0.22"
            className="sc-a-orbit"
          />
          <circle
            cx="1040"
            cy="120"
            r="90"
            fill={via}
            opacity="0.2"
            className="sc-a-orbit"
            style={{ animationDelay: '-6s', animationDirection: 'reverse' }}
          />
          <circle
            cx="960"
            cy="40"
            r="60"
            fill={to}
            opacity="0.24"
            className="sc-a-orbit"
            style={{ animationDelay: '-11s' }}
          />
        </g>
      );
    case 'constellation': {
      const r = seeded(31);
      const pts = Array.from({ length: 10 }, () => [560 + r() * 620, 20 + r() * 180] as const);
      return (
        <g>
          {pts.slice(1).map((p, i) => (
            <line
              key={`l${i}`}
              x1={pts[i]![0]}
              y1={pts[i]![1]}
              x2={p[0]}
              y2={p[1]}
              stroke={via}
              strokeOpacity="0.2"
              strokeWidth="1.5"
            />
          ))}
          {pts.map((p, i) => (
            <circle
              key={i}
              cx={p[0]}
              cy={p[1]}
              r={4 + (i % 3) * 3}
              fill={i % 2 ? to : grad}
              opacity="0.5"
              className="sc-a-twinkle"
              style={{ animationDelay: `${-i * 0.7}s`, transformOrigin: `${p[0]}px ${p[1]}px` }}
            />
          ))}
        </g>
      );
    }
    case 'lines':
    default:
      return (
        <g>
          {Array.from({ length: 9 }, (_, i) => (
            <line
              key={i}
              x1={700 + i * 60}
              y1="0"
              x2={560 + i * 60}
              y2="220"
              stroke={i === 4 ? to : via}
              strokeOpacity={i === 4 ? 0.35 : 0.1}
              strokeWidth={i === 4 ? 2 : 1}
            />
          ))}
        </g>
      );
  }
}
