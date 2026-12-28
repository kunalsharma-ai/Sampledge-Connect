import * as React from 'react';

/** The pictures of Trust & Safety, drawn with light and depth like the ones in the emails. */
export function HazardSign({ tone = 'red' }: { tone?: 'red' | 'amber' | 'orange' }) {
  const id = React.useId();
  const [a, b, c] =
    tone === 'red'
      ? ['#ff9aa0', '#f0304f', '#98102e']
      : tone === 'orange'
        ? ['#ffc29a', '#f56a1c', '#9a3405']
        : ['#ffe39a', '#f5a71c', '#9a5c05'];
  return (
    <svg viewBox="0 0 120 120" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}f`} x1=".2" y1="0" x2=".7" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".55" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".65" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M60 14c5 0 9 2.600 11.400 6.900l38 67.500c5 9-1.400 20-11.700 20H22.300c-10.300 0-16.700-11-11.700-20l38-67.500C51 16.600 55 14 60 14Z"
        fill={c}
        transform="translate(0 6)"
      />
      <path
        d="M60 10c5 0 9 2.600 11.400 6.900l38 67.500c5 9-1.400 20-11.700 20H22.300c-10.300 0-16.700-11-11.700-20l38-67.500C51 12.600 55 10 60 10Z"
        fill={`url(#${id}f)`}
        stroke="#fff"
        strokeWidth="4"
      />
      <path
        d="M60 18c2.600 0 4.700 1.300 6 3.500l24 42.500C74 56 46 56 30 64l24-42.500c1.300-2.200 3.400-3.500 6-3.500Z"
        fill={`url(#${id}s)`}
      />
      <path d="M60 40v27" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
      <circle cx="60" cy="86" r="6.500" fill="#fff" />
    </svg>
  );
}

export function LockShield({ open = false }: { open?: boolean }) {
  const id = React.useId();
  const [a, b, c] = open ? ['#8df0c0', '#16b37a', '#056142'] : ['#ff9aa0', '#e52a4a', '#7d0b25'];
  return (
    <svg viewBox="0 0 120 120" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}f`} x1=".1" y1="0" x2=".8" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".5" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#ffd3d9" />
        </linearGradient>
      </defs>
      <path
        d="M60 12c14 9.600 28 13.600 42 14.600v31c0 25-17 42-42 52-25-10-42-27-42-52v-31c14-1 28-5 42-14.600Z"
        fill={c}
        transform="translate(0 5)"
      />
      <path
        d="M60 8c14 9.600 28 13.600 42 14.600v31c0 25-17 42-42 52-25-10-42-27-42-52v-31c14-1 28-5 42-14.600Z"
        fill={`url(#${id}f)`}
        stroke="#fff"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M60 14c11 7.500 23 11 36 12.500V52C74 44 46 44 24 52V26.500C37 25 49 21.500 60 14Z"
        fill="#fff"
        opacity=".22"
      />
      {open ? (
        <path
          d="m42 56 13 13 25-27"
          fill="none"
          stroke="#fff"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path
            d="M47 52v-8a13 13 0 0 1 26 0v8"
            fill="none"
            stroke="#fff"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <rect x="38" y="50" width="44" height="33" rx="8" fill={`url(#${id}l)`} />
          <circle cx="60" cy="64" r="4.500" fill={c} />
          <path d="M60 65v8" stroke={c} strokeWidth="4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

const SHIELD =
  'M60 8c14 9.600 28 13.600 42 14.600v31c0 25-17 42-42 52-25-10-42-27-42-52v-31c14-1 28-5 42-14.600Z';
const TONES = {
  red: ['#ff9aa0', '#e52a4a', '#7d0b25'],
  amber: ['#ffe39a', '#f0a019', '#935604'],
  blue: ['#a5d4ff', '#2f80ed', '#123f86'],
} as const;

/** The security gate's shield (docs/security.md): a warning, malware behind bars, or a scan. */
export function WarnShield({
  tone,
  sign,
}: {
  tone: keyof typeof TONES;
  sign: 'warning' | 'bug' | 'scan';
}) {
  const id = React.useId();
  const [a, b, c] = TONES[tone];
  return (
    <svg viewBox="0 0 120 120" aria-hidden focusable="false">
      <defs>
        <linearGradient id={`${id}f`} x1=".1" y1="0" x2=".8" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".5" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <path d={SHIELD} />
        </clipPath>
      </defs>
      <path d={SHIELD} fill={c} transform="translate(0 5)" />
      <path d={SHIELD} fill={`url(#${id}f)`} stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
      <path
        d="M60 14c11 7.500 23 11 36 12.500V52C74 44 46 44 24 52V26.500C37 25 49 21.500 60 14Z"
        fill="#fff"
        opacity=".22"
      />
      {sign === 'warning' ? (
        <g data-part="sign">
          <path d="M60 32v26" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
          <circle cx="60" cy="76" r="6.500" fill="#fff" />
        </g>
      ) : sign === 'bug' ? (
        <g data-part="sign" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none">
          <ellipse cx="60" cy="59" rx="13" ry="17" fill="#fff" />
          <path d="M52 40l-6-8M68 40l6-8M46 52l-13-5M74 52l13-5M46 62H32M74 62h14M48 71l-11 8M72 71l11 8" />
          <path d="M60 45v29" stroke={b} strokeWidth="3" />
        </g>
      ) : (
        <g clipPath={`url(#${id}c)`}>
          <g data-part="scan">
            <rect x="14" y="52" width="92" height="5" rx="2.500" fill="#fff" />
            <rect x="14" y="57" width="92" height="22" fill="#fff" opacity=".18" />
          </g>
        </g>
      )}
    </svg>
  );
}
