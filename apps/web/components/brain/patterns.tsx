'use client';
import * as React from 'react';
import type { BrainCategory } from '@sampledge/contracts';

/**
 * Each arena category has its own drawn backdrop (Kunal: no repeated card design everywhere).
 * Pure SVG, animated with CSS only (brain.css), still under reduced motion.
 */
export function CategoryBackdrop({
  cat,
  className,
  animated = true,
}: {
  cat: BrainCategory;
  className?: string;
  animated?: boolean;
}) {
  const id = `bp-${cat.id}`;
  const [a, b] = cat.colors;
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden
      data-animated={animated || undefined}
    >
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <radialGradient id={`${id}-r`} cx="0.8" cy="0.15" r="0.9">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#${id}-g)`} />
      <g className="sc-brain-pattern" stroke="#fff" fill="none" opacity="0.28">
        {PATTERNS[cat.pattern]?.()}
      </g>
      <rect width="320" height="180" fill={`url(#${id}-r)`} />
    </svg>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const PATTERNS: Record<string, () => React.ReactNode> = {
  neurons: () => (
    <>
      {[
        [40, 40, 110, 90],
        [110, 90, 200, 50],
        [110, 90, 170, 150],
        [200, 50, 280, 100],
        [170, 150, 280, 100],
        [40, 40, 60, 140],
        [60, 140, 170, 150],
      ].map(([x1, y1, x2, y2], i) => (
        <path
          key={i}
          d={`M${x1} ${y1} Q ${(x1! + x2!) / 2} ${y1! - 30} ${x2} ${y2}`}
          strokeWidth="2"
        />
      ))}
      {[
        [40, 40],
        [110, 90],
        [200, 50],
        [170, 150],
        [280, 100],
        [60, 140],
      ].map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={7}
          fill="#fff"
          className="sc-brain-pulse"
          style={{ animationDelay: `${i * 0.3}s` }}
        />
      ))}
    </>
  ),
  pulse: () => (
    <path
      d="M0 100 H70 L90 40 L115 150 L140 70 L160 100 H220 L235 80 L250 120 L265 100 H320"
      strokeWidth="4"
      className="sc-brain-dash"
    />
  ),
  grid: () => (
    <>
      {range(9).map((i) => (
        <text
          key={i}
          x={20 + (i % 3) * 110}
          y={50 + Math.floor(i / 3) * 55}
          fontSize="34"
          fill="#fff"
          stroke="none"
          fontWeight="800"
        >
          {['+', '−', '×', '÷', '=', '%', '√', 'π', '∑'][i]}
        </text>
      ))}
    </>
  ),
  keys: () => (
    <>
      {range(4).map((r) =>
        range(10 - r).map((c) => (
          <rect
            key={`${r}-${c}`}
            x={10 + r * 14 + c * 31}
            y={20 + r * 38}
            width="26"
            height="30"
            rx="6"
            strokeWidth="2"
            className={(r * 7 + c) % 5 === 0 ? 'sc-brain-key' : undefined}
            style={{ animationDelay: `${((r * 7 + c) % 9) * 0.25}s` }}
          />
        )),
      )}
    </>
  ),
  contours: () => (
    <>
      {range(6).map((i) => (
        <ellipse
          key={i}
          cx="200"
          cy="100"
          rx={30 + i * 28}
          ry={18 + i * 17}
          strokeWidth="2"
          transform={`rotate(${-12 + i * 4} 200 100)`}
        />
      ))}
    </>
  ),
  stripes: () => (
    <>
      {range(8).map((i) => (
        <path key={i} d={`M${-40 + i * 50} 180 L${40 + i * 50} 0`} strokeWidth="14" />
      ))}
    </>
  ),
  cards: () => (
    <>
      {range(6).map((i) => (
        <rect
          key={i}
          x={30 + i * 45}
          y={40 + (i % 2) * 30}
          width="50"
          height="70"
          rx="8"
          strokeWidth="3"
          transform={`rotate(${-15 + i * 6} ${55 + i * 45} ${75 + (i % 2) * 30})`}
        />
      ))}
    </>
  ),
  radar: () => (
    <>
      {range(4).map((i) => (
        <circle key={i} cx="240" cy="90" r={25 + i * 30} strokeWidth="2" />
      ))}
      <path
        d="M240 90 L330 40"
        strokeWidth="4"
        className="sc-brain-spin"
        style={{ transformOrigin: '240px 90px' }}
      />
    </>
  ),
  circuit: () => (
    <>
      {range(6).map((i) => (
        <path
          key={i}
          d={`M0 ${20 + i * 28} H${60 + i * 25} V${10 + ((i + 2) % 6) * 28} H320`}
          strokeWidth="2"
        />
      ))}
      {range(6).map((i) => (
        <circle key={`c${i}`} cx={60 + i * 25} cy={20 + i * 28} r="4" fill="#fff" />
      ))}
    </>
  ),
  spiral: () => (
    <path
      d="M200 90 m0 0 a10 10 0 1 1 20 0 a20 20 0 1 1 -40 0 a30 30 0 1 1 60 0 a40 40 0 1 1 -80 0 a50 50 0 1 1 100 0 a60 60 0 1 1 -120 0 a70 70 0 1 1 140 0"
      strokeWidth="3"
      className="sc-brain-spin-slow"
      style={{ transformOrigin: '210px 90px' }}
    />
  ),
  letters: () => (
    <>
      {range(12).map((i) => (
        <text
          key={i}
          x={15 + (i % 6) * 52}
          y={55 + Math.floor(i / 6) * 70}
          fontSize="40"
          fill="#fff"
          stroke="none"
          fontFamily="Georgia, serif"
          fontStyle={i % 2 ? 'italic' : 'normal'}
        >
          {'AaBbÇçÑñßéWz'[i]}
        </text>
      ))}
    </>
  ),
  dots: () => (
    <>
      {range(48).map((i) => (
        <circle
          key={i}
          cx={15 + (i % 12) * 27}
          cy={20 + Math.floor(i / 12) * 45}
          r={3 + ((i * 7) % 5)}
          fill="#fff"
          stroke="none"
        />
      ))}
    </>
  ),
  bolts: () => (
    <>
      {range(4).map((i) => (
        <path
          key={i}
          d={`M${50 + i * 75} 10 l-25 70 h25 l-20 80 l55 -100 h-28 l22 -50 z`}
          strokeWidth="3"
          className="sc-brain-pulse"
          style={{ animationDelay: `${i * 0.4}s` }}
        />
      ))}
    </>
  ),
  sun: () => (
    <>
      <circle cx="250" cy="60" r="34" strokeWidth="3" />
      {range(12).map((i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <path
            key={i}
            d={`M${250 + Math.cos(a) * 46} ${60 + Math.sin(a) * 46} L${250 + Math.cos(a) * 64} ${60 + Math.sin(a) * 64}`}
            strokeWidth="4"
            strokeLinecap="round"
          />
        );
      })}
      {range(7).map((i) => (
        <rect
          key={`d${i}`}
          x={20 + i * 30}
          y="120"
          width="22"
          height="22"
          rx="5"
          strokeWidth="2"
          fill={i < 5 ? '#fff' : 'none'}
          fillOpacity="0.5"
        />
      ))}
    </>
  ),
  versus: () => (
    <>
      <path d="M160 0 L140 180" strokeWidth="6" />
      <path d="M60 50 l70 70 M130 50 l-70 70" strokeWidth="6" strokeLinecap="round" />
      <path d="M190 60 h80 M230 20 v80" strokeWidth="6" strokeLinecap="round" />
      <circle cx="230" cy="130" r="22" strokeWidth="4" />
    </>
  ),
};
