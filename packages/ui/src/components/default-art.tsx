'use client';
import * as React from 'react';
import { cn } from '../cn.js';
import { identityVars, seedNumber } from '../identity.js';

/** What stands where somebody has no photo or cover yet (docs/profiles.md → Without a photo). */

/** The two people of the logo, plain enough for 14 pixels. */
export function SmallMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 92" aria-hidden className={className}>
      <g fill="none" strokeWidth="13" strokeLinecap="round">
        <path d="M45 49v2a29 29 0 0 0 58 0v-2" stroke="#ff9d34" />
        <path d="M17 49v2a29 29 0 0 0 58 0v-2" stroke="#12a87c" />
      </g>
      <circle cx="79" cy="23" r="13" fill="#ffa53a" />
      <circle cx="41" cy="23" r="13" fill="#16b487" />
    </svg>
  );
}

/** First letters of the first and the last name, whole letters of any script. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = (word: string) => firstLetter(word);
  return (first(parts[0]!) + (parts.length > 1 ? first(parts.at(-1)!) : '')).toUpperCase();
}
const letters =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;
function firstLetter(word: string): string {
  const whole = letters?.segment(word)[Symbol.iterator]().next().value?.segment;
  return whole ?? [...word][0] ?? '';
}

/** Fills its parent: a person, their initials and their own colours. */
export function DefaultFace({
  name,
  seed,
  figure = true,
  letters: spelled = true,
}: {
  name: string;
  /** Their id. The same id, the same colours. */
  seed: string;
  /** false for what is no person (a group, a client). */
  figure?: boolean;
  /** false for a drawing that stands for nobody. */
  letters?: boolean;
}) {
  return (
    <span aria-hidden className="sc-face" data-figure={figure} style={identityVars(seed)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="sc-face-rings">
        <circle cx="92" cy="10" r="26" />
        <circle cx="92" cy="10" r="40" />
      </svg>
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="sc-face-figure">
        {figure ? (
          <>
            <circle cx="50" cy="31" r="17.5" />
            <path d="M12 104c0-30 15-49 38-49s38 19 38 49z" />
          </>
        ) : null}
      </svg>
      {/* Part of the drawing, so CSS writes them: a button with its own label need not say them. */}
      {spelled ? (
        <span className="sc-face-letters">
          <b data-letters={initials(name)} />
        </span>
      ) : null}
    </span>
  );
}

/**
 * The small logo at the top left of a default photo, in every language: the presence badge and the
 * buttons keep the right. Not drawn where it would be a smudge.
 */
export function FaceMark({ box }: { box?: boolean }) {
  return (
    // Not a span: callers move the presence badge with `span:last-child`.
    <i aria-hidden className="sc-face-mark" data-box={!!box}>
      <b>
        <SmallMark />
      </b>
    </i>
  );
}

const PATTERNS = [
  <>
    <circle cx="330" cy="20" r="70" opacity=".13" />
    <circle cx="330" cy="20" r="44" opacity=".16" />
    <circle cx="60" cy="130" r="60" opacity=".1" />
  </>,
  <>
    <path d="M0 90C80 50 140 120 230 80S360 40 400 70V130H0z" opacity=".15" />
    <path d="M0 110C90 70 160 130 250 98S370 70 400 95V130H0z" opacity=".18" />
  </>,
  <>
    <path d="M260 0l70 50-30 80h-90z" opacity=".12" />
    <path d="M330 50l70-40v120H300z" opacity=".17" />
    <path d="M20 0l60 40-40 60-60-20z" opacity=".1" />
  </>,
  <>
    <g fill="none" stroke="#fff" strokeWidth="1.4" opacity=".28">
      {[20, 38, 56, 74, 92].map((r) => (
        <circle key={r} cx="320" cy="110" r={r} />
      ))}
    </g>
    <circle cx="70" cy="20" r="34" opacity=".14" />
  </>,
  <>
    <path d="M-10 130L120 0h50L40 130z" opacity=".1" />
    <path d="M190 130L320 0h70L260 130z" opacity=".15" />
    <circle cx="352" cy="96" r="20" opacity=".14" />
  </>,
];

/** Fills its parent, in the colours of the person's default photo. */
export function DefaultCover({
  seed,
  sign = true,
  className,
}: {
  seed: string;
  /** The small signature, where there is room for it. */
  sign?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn('sc-cover', className)} style={identityVars(seed)}>
      <svg viewBox="0 0 400 130" preserveAspectRatio="xMidYMid slice" fill="#fff">
        {PATTERNS[seedNumber(`${seed}~`) % PATTERNS.length]}
      </svg>
      {sign ? (
        <span className="sc-cover-sign">
          <i>
            <SmallMark />
          </i>
          SampConnect
        </span>
      ) : null}
    </span>
  );
}
