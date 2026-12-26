'use client';
import { motion } from 'motion/react';
import { cn } from '@sampledge/ui';
import { motion as tokens } from '@sampledge/design-tokens';
import { useT } from '@sampledge/i18n/react';
import { MenuGlyph } from '../iconverse/icon-view';
import type { ModuleDef, ModuleId } from './modules';

/**
 * One row of tabs on top of a menu entry that holds related screens (Feed · My content,
 * Files · Recordings, Workspace admin · Integrations · Branding ·
 * Billing). Replaces separate menu items, so the side bar stays short.
 */
export function SectionTabs({
  tabs,
  active,
  onSelect,
}: {
  tabs: ModuleDef[];
  active: ModuleId;
  onSelect: (id: ModuleId) => void;
}) {
  const t = useT();
  return (
    <div
      role="tablist"
      aria-label={t('Sections')}
      data-testid="section-tabs"
      className="sc-zone-navigation flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-surface-glass px-4 backdrop-blur-xl scroll-fade-x"
    >
      {tabs.map((m) => {
        const on = m.id === active;
        return (
          <button
            key={m.id}
            role="tab"
            aria-selected={on}
            data-testid={`section-tab-${m.id}`}
            onClick={() => onSelect(m.id)}
            className={cn(
              'relative flex h-11 shrink-0 items-center gap-2 rounded-t-md px-3 text-label transition-colors',
              on ? 'text-text' : 'text-text-muted hover:text-text',
            )}
          >
            <MenuGlyph section={m.id} icon={m.icon} className={cn('size-4', on && 'text-accent')} />
            {t(m.tabLabel ?? m.label)}
            {on ? (
              <motion.span
                layoutId="section-tab-underline"
                className="sc-gradient-bar absolute inset-x-2 bottom-0 h-[2px] rounded-full"
                transition={tokens.spring.gentle}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
