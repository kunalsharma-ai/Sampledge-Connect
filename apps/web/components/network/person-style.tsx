'use client';
import * as React from 'react';
import { DEFAULT_COVER_FRAMING, LEGACY_COVER_SIZE, type DiscoverCard } from '@sampledge/contracts';
import { DefaultCover, cn, identityOf, identityVars, useTheme } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { FramedImage } from '../profile/profile-cover';

/**
 * The colours of one person (docs/discovery.md → Looks) for a card, a row or a whole stage: the
 * same as their default photo, in every look. Buttons, links and tints inside follow by themselves,
 * because the tokens change, not the parts.
 */

/** Deep enough for white words on both ends. */
const button = (deep: string, mid: string) =>
  `linear-gradient(120deg, ${deep}, color-mix(in srgb, ${deep} 60%, ${mid}))`;

export function personStyle(userId: string, dark: boolean): React.CSSProperties {
  const { deep, mid, light } = identityOf(userId);
  const accent = dark ? light : deep;
  const soft = `color-mix(in srgb, ${dark ? light : mid} ${dark ? 14 : 11}%, var(--sc-color-surface))`;
  const ink = dark ? 'var(--sc-color-text)' : `color-mix(in srgb, ${deep} 82%, #012015)`;
  return {
    ...identityVars(userId),
    '--p-button': button(deep, mid),
    '--p-ink': ink,
    '--sc-color-accent': accent,
    '--sc-color-accent-fg': dark ? `color-mix(in srgb, ${deep} 40%, #040907)` : '#ffffff',
    '--sc-color-accent-hover': `color-mix(in oklab, ${accent} 88%, ${dark ? '#fff' : '#000'})`,
    '--sc-color-accent-soft': soft,
    '--sc-color-button': deep,
    '--sc-color-button-fg': '#ffffff',
    '--sc-color-button-hover': deep,
    '--sc-color-ring': accent,
  } as React.CSSProperties;
}

/** The colours of a person by their id, for the theme that is on. */
export function usePersonStyle() {
  const dark = useTheme().theme.mode === 'dark';
  return React.useCallback((userId: string) => personStyle(userId, dark), [dark]);
}

/** On a stage of a full colour: words are white, the main button is white. */
export function stageStyle(base: string): React.CSSProperties {
  const over = (part: number) => `color-mix(in srgb, #fff ${part}%, ${base})`;
  return {
    '--p-button': 'none',
    '--p-ink': '#ffffff',
    '--sc-color-bg': base,
    '--sc-color-text': '#ffffff',
    '--sc-color-text-muted': over(86),
    '--sc-color-text-subtle': over(80),
    '--sc-color-surface': over(12),
    // White words stay readable (4.5:1) on every colour somebody can have.
    '--sc-color-surface-raised': over(16),
    '--sc-color-surface-sunken': over(8),
    '--sc-color-border': over(32),
    '--sc-color-border-strong': over(50),
    '--sc-color-accent': '#ffffff',
    '--sc-color-accent-fg': base,
    '--sc-color-accent-hover': over(88),
    '--sc-color-accent-soft': over(18),
    '--sc-color-button': '#ffffff',
    '--sc-color-button-fg': base,
    '--sc-color-button-hover': over(90),
    '--sc-color-ring': '#ffffff',
    color: '#ffffff',
  } as React.CSSProperties;
}
/** A stage in somebody's own colours. */
export const personStage = (userId: string): React.CSSProperties => ({
  ...identityVars(userId),
  ...stageStyle(identityOf(userId).deep),
});

/** The banner of a card: their own picture, or the drawing in their colours. Fills its parent. */
export function CardCover({
  userId,
  card,
  sign = false,
  className,
}: {
  userId: string;
  card?: DiscoverCard;
  /** The small signature, where the banner is large. */
  sign?: boolean;
  className?: string;
}) {
  const f = card?.coverFraming ?? { ...DEFAULT_COVER_FRAMING, ...LEGACY_COVER_SIZE };
  const box = React.useRef<HTMLSpanElement>(null);
  const [aspect, setAspect] = React.useState(3);
  const url = card?.coverUrl ? toApiUrl(card.coverUrl) : null;
  React.useLayoutEffect(() => {
    const el = box.current;
    if (el?.clientHeight) setAspect(el.clientWidth / el.clientHeight);
  }, [url]);
  return (
    <span
      ref={box}
      aria-hidden
      data-testid="card-cover"
      className={cn('absolute inset-0 block overflow-hidden rounded-[inherit]', className)}
    >
      {url ? (
        <FramedImage src={url} framing={f} size={f} aspect={aspect} />
      ) : (
        <DefaultCover seed={userId} sign={sign} />
      )}
    </span>
  );
}
