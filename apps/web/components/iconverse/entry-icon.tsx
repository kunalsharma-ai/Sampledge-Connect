'use client';
import * as React from 'react';
import { isMenuIcon, resolveIcon, type IconEntry, type IconLook } from '@sampledge/contracts';
import { sectionCssVars, sectionKeyFor } from '@sampledge/design-tokens';
import { refOf, useIconSources, useIconStore, useIconTheme } from '@/lib/iconverse';
import { IconView, sectionBase, themeBase, type ShownState } from './icon-view';

/** The section whose colours an icon stands in. */
export const sectionOf = (e: IconEntry) =>
  e.id === 'side.work'
    ? 'messages'
    : e.id === 'side.connect'
      ? 'home'
      : e.id === 'side.business'
        ? 'crm'
        : e.id.startsWith('nav.')
          ? e.id.slice(4)
          : 'settings';

const PLAIN: IconLook = { stroke: 2.2 };

/**
 * Any icon of the registry as it looks with the choice being edited, SampConnect's own drawing
 * included. Used inside the studio; the app itself draws through SectionIcon and MenuGlyph.
 */
export function EntryIcon({
  entry,
  size = 32,
  state = null,
  inline = false,
  current = false,
  look: forced,
}: {
  entry: IconEntry;
  size?: number;
  state?: ShownState;
  inline?: boolean;
  /** In the colour of the text around it, unless it has colours of its own. */
  current?: boolean;
  /** Shows this look instead of the resolved one. */
  look?: IconLook;
}) {
  const sources = useIconSources();
  const theme = useIconTheme();
  const { glyphs } = useIconStore();
  const menu = isMenuIcon(entry);
  const resolved = React.useMemo(
    () => (forced ? { matched: false, ...forced } : resolveIcon(entry.id, sources)),
    [forced, entry.id, sources],
  );
  const section = sectionOf(entry);
  const base = React.useMemo(
    () => (menu ? sectionBase(section, 'work', theme) : themeBase(theme)),
    [menu, section, theme],
  );
  const own = glyphs.get(`lib:${entry.glyph}`);
  const parts = (resolved && glyphs.get(refOf(entry, resolved))) ?? own;
  const box = { width: size, height: size };
  if (!parts) return <span className="shrink-0 rounded-md bg-surface-sunken" style={box} />;
  if (!menu) {
    const colored = Object.values(resolved?.colors ?? {}).some(Boolean);
    return (
      <IconView
        look={resolved ?? {}}
        parts={parts}
        base={base}
        size={size}
        inline
        current={!colored && (current || !resolved)}
        state={state}
      />
    );
  }
  if (resolved)
    return (
      <IconView
        look={resolved}
        parts={parts}
        base={base}
        size={size}
        inline={inline}
        current={inline && current}
        state={state}
      />
    );
  if (inline) return <IconView look={{}} parts={parts} base={base} size={size} inline current />;
  return (
    <span
      aria-hidden
      className="sc-icon3d"
      style={
        {
          ...sectionCssVars(
            sectionKeyFor(section),
            'work',
            {
              dark: theme.mode === 'dark',
              surface: theme.colors.surface,
              surfaceRaised: theme.colors.surfaceRaised,
            },
            { overrideAccent: false },
          ),
          ...box,
          opacity: state === 'disabled' ? 0.45 : undefined,
        } as React.CSSProperties
      }
    >
      <IconView look={PLAIN} parts={parts} base={base} size={size * 0.54} inline current />
    </span>
  );
}
