'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BriefcaseBusiness, UsersRound, type LucideIcon } from 'lucide-react';
import {
  DEFAULT_MODE_LOOKS,
  PROFILE_MODE_INFO,
  PROFILE_MODES,
  modeColors,
  type ModeLook,
  type ProfileMode,
} from '@sampledge/contracts';
import { ensureContrast, type Theme } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';

/**
 * How a side's own look (palette, accent, cards, shape, pattern) is drawn: CSS variables and
 * data attributes on the profile, styled in globals.css (.sc-look). docs/identity.md.
 */
export function lookStyle(look: ModeLook | undefined, mode: ProfileMode, theme?: Theme) {
  const l = look ?? DEFAULT_MODE_LOOKS[mode];
  const { colors, accent: picked, ink } = modeColors(l);
  // Links in the look's accent stay readable on the theme or panel around them.
  const accent = theme
    ? ensureContrast(picked, theme.colors.surface, 4.5, theme.colors.text)
    : picked;
  const [a, b, c] = colors;
  return {
    look: l,
    gradient: `linear-gradient(135deg, ${a}, ${b} 55%, ${c})`,
    bar: `linear-gradient(90deg, ${a}, ${b}, ${c})`,
    wash: `radial-gradient(60% 60% at 25% 10%, ${b} 0%, transparent 70%), radial-gradient(45% 45% at 85% 0%, ${c} 0%, transparent 70%)`,
    ink,
    accent,
    /** Spread on the element that holds the side's content. */
    attrs: {
      'data-look-cards': l.cards,
      'data-look-shape': l.shape,
      'data-look-pattern': l.pattern,
      style: {
        '--sc-color-accent': accent,
        '--sc-color-accent-hover': accent,
        '--sc-color-accent-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
        '--sc-look-a': a,
        '--sc-look-b': b,
        '--sc-look-c': c,
      } as React.CSSProperties,
    },
  };
}

const ABOUT: Record<ProfileMode, { icon: LucideIcon; text: string }> = {
  career: { icon: BriefcaseBusiness, text: 'Work and skills' },
  social: { icon: UsersRound, text: 'Friends and highlights' },
};

/**
 * The CareerSpace | SocialSphere switch. The open side takes more room, wears its own colours and
 * says what is in it; the other one stays a quiet button. Arrow keys move between the two (it is
 * a tab list), and the content below changes without leaving the page.
 */
export function IdentityToggle({
  mode,
  onChange,
  id,
  looks,
}: {
  mode: ProfileMode;
  onChange: (m: ProfileMode) => void;
  /** The owner's look per side (colours the open one). */
  looks?: Record<ProfileMode, ModeLook>;
  /** Unique per profile on screen (the sliding shape's layout id). */
  id: string;
}) {
  return (
    <SideSwitch
      label="Profile mode"
      id={id}
      testId="identity-toggle"
      value={mode}
      onChange={onChange}
      sides={PROFILE_MODES.map((m) => {
        const look = lookStyle(looks?.[m], m);
        return {
          id: m,
          testId: `identity-${m}`,
          title: PROFILE_MODE_INFO[m].name,
          text: ABOUT[m].text,
          icon: ABOUT[m].icon,
          background: look.gradient,
          ink: look.ink,
        };
      })}
    />
  );
}

export interface Side<T extends string> {
  id: T;
  title: string;
  /** What somebody finds there. */
  text: string;
  icon: LucideIcon;
  background: string;
  ink: string;
  testId?: string;
  /** Something new waits there. */
  badge?: number;
}

/** Two places to choose from, told apart at a glance: colour, shape and words. */
export function SideSwitch<T extends string>({
  sides,
  value,
  onChange,
  label,
  id,
  testId,
  className,
}: {
  sides: Side<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  id: string;
  testId?: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const refs = React.useRef(new Map<T, HTMLButtonElement | null>());
  const onKey = (e: React.KeyboardEvent) => {
    const at = sides.findIndex((s) => s.id === value);
    const to =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? sides.length - 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowRight'
            ? (at + 1) % sides.length
            : -1;
    const next = sides[to];
    if (!next) return;
    e.preventDefault();
    onChange(next.id);
    refs.current.get(next.id)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKey}
      data-testid={testId}
      className={cn(
        'flex gap-1.5 rounded-full border border-border bg-surface p-1.5 shadow-sm',
        className,
      )}
    >
      {sides.map((s) => {
        const on = s.id === value;
        return (
          <button
            key={s.id}
            ref={(el) => void refs.current.set(s.id, el)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${s.title}: ${s.text}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(s.id)}
            data-testid={s.testId}
            style={{ color: on ? s.ink : undefined }}
            className={cn(
              'relative flex h-[52px] min-w-0 basis-0 items-center gap-2 rounded-full px-2 text-start @2xl:gap-2.5 outline-none transition-[flex-grow] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none sm:pe-4',
              on
                ? 'grow-[1.3] @2xl:grow-[1.7]'
                : 'grow text-text-muted hover:bg-surface-raised hover:text-text',
            )}
          >
            {on ? (
              <motion.span
                aria-hidden
                layoutId={`side-${id}`}
                className="absolute inset-0 rounded-full"
                style={{ background: s.background }}
                transition={
                  reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 36 }
                }
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                'relative grid size-9 shrink-0 place-items-center rounded-full',
                on ? 'bg-white/20' : 'text-white',
              )}
              style={on ? undefined : { background: s.background, opacity: 0.85 }}
            >
              <s.icon className="size-[18px]" />
              {s.badge ? (
                <span className="absolute -end-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white ring-2 ring-surface">
                  {s.badge}
                </span>
              ) : null}
            </span>
            <span className="relative min-w-0">
              <span className="block truncate text-meta font-semibold @2xl:text-label">
                {s.title}
              </span>
              <span
                className={cn(
                  'line-clamp-2 text-[11.5px] leading-[13px] @2xl:line-clamp-1 @2xl:text-[12px] @2xl:leading-4',
                  on ? 'opacity-95' : 'hidden text-text-subtle @2xl:[display:-webkit-box]',
                )}
              >
                {s.text}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
