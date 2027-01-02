import * as React from 'react';
import type { SafetyNoticeLook } from '@sampledge/contracts';
import css from './protection.module.css';

const SHIELD =
  'M60 10c14 9.600 28 13.600 42 14.600v29c0 25-17 42-42 52-25-10-42-27-42-52v-29c14-1 28-5 42-14.600Z';

const COLOURS: Record<SafetyNoticeLook | 'done', [string, string, string]> = {
  shield: ['#92d8b5', '#0e8c5c', '#004f31'],
  alert: ['#ffd08a', '#f2701d', '#9a3405'],
  card: ['#fec267', '#b0572a', '#054c30'],
  glass: ['#d7f3e5', '#40ad7b', '#02603d'],
  scan: ['#a9f3d2', '#12a372', '#065a40'],
  done: ['#a9f3d2', '#12a372', '#065a40'],
};

/** What stands on the shield: a hidden eye, a warning, a hand, a frosted picture, a file. */
const SIGNS: Record<SafetyNoticeLook | 'done', React.ReactNode> = {
  shield: (
    <>
      <path d="M34 56s10-16 26-16 26 16 26 16-10 16-26 16-26-16-26-16Z" />
      <circle cx="60" cy="56" r="7" />
      <path d="M38 78 82 34" />
    </>
  ),
  alert: <path d="M60 34v26M60 74v1" strokeWidth="11" />,
  card: (
    <path d="M46 62V46a5 5 0 0 1 10 0v-5a5 5 0 0 1 10 0v5a5 5 0 0 1 10 0v18c0 12-7 19-16 19-7 0-11-3-15-9l-7-11c-2-4 3-8 6-5l2 4Z" />
  ),
  glass: (
    <>
      <rect x="34" y="36" width="52" height="40" rx="9" />
      <path d="m36 70 14-14 10 9 8-7 16 14" />
      <path d="M34 80 88 32" />
    </>
  ),
  scan: (
    <>
      <path d="M46 32h20l12 12v32a5 5 0 0 1-5 5H46a5 5 0 0 1-5-5V37a5 5 0 0 1 5-5Z" />
      <path d="m51 53 17 17M68 53 51 70" />
    </>
  ),
  done: <path d="m40 57 14 14 27-29" strokeWidth="10" />,
};

/** The pictures of "Your Safety Matters": one shield, a different sign and light per look. */
export function ProtectionArt({ look }: { look: SafetyNoticeLook | 'done' }) {
  const id = React.useId();
  const [a, b, c] = COLOURS[look];
  return (
    <div className={css.art} aria-hidden>
      <span className={css.ring} />
      <span className={css.ring} />
      <svg viewBox="0 0 120 120" focusable="false">
        <defs>
          <linearGradient id={`${id}f`} x1=".1" y1="0" x2=".8" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset=".5" stopColor={b} />
            <stop offset="1" stopColor={c} />
          </linearGradient>
        </defs>
        <path d={SHIELD} fill={c} transform="translate(0 6)" />
        <path d={SHIELD} fill={`url(#${id}f)`} stroke="#fff" strokeWidth="4" />
        <path
          d="M60 16c11 7.500 23 11 36 12.500V54C74 46 46 46 24 54V28.500C37 27 49 23.500 60 16Z"
          fill="#fff"
          opacity=".2"
        />
        <g
          fill="none"
          stroke="#fff"
          strokeWidth="5.500"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {SIGNS[look]}
        </g>
      </svg>
      {look === 'scan' ? <span className={css.beam} /> : null}
    </div>
  );
}
