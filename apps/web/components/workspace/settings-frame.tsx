'use client';
import { BrandFoot } from '../brand';
import * as React from 'react';
import { Search } from 'lucide-react';
import { cn, ZonePanel } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import { MenuGlyph } from '../iconverse/icon-view';
import { settingsTabs, type ModuleDef, type ModuleId } from './modules';

/**
 * The one Settings area (docs/settings.md): a grouped side list of every settings tab the person
 * may open (their own settings, app and communication, and the workspace areas the owner or a
 * delegated admin manages), with the open tab on the right. On a phone-width window the groups
 * become a row of chips on top. Each tab is a section id, so the address bar (?s=<tab>), Back,
 * refresh and links keep the tab.
 */
export function SettingsFrame({
  active,
  menu,
  onSelect,
  children,
}: {
  /** The open Settings tab, or null when the open section isn't part of Settings. */
  active: ModuleId | null;
  /** The menu the person sees (already filtered by who may open what). */
  menu: ModuleDef[];
  onSelect: (id: ModuleId) => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const [q, setQ] = React.useState('');
  const groups = React.useMemo(() => settingsTabs(menu), [menu]);
  // Narrow windows: bring the open tab's chip into view (links can open any tab).
  React.useEffect(() => {
    if (!active) return;
    document
      .querySelector(`[data-testid="settings-chip-${active}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active]);
  if (!active) return <>{children}</>;
  const needle = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({
      ...g,
      tabs: needle
        ? g.tabs.filter((m) =>
            `${t(m.tabLabel ?? m.label)} ${m.hint ? t(m.hint) : ''} ${t(g.group.label)}`
              .toLowerCase()
              .includes(needle),
          )
        : g.tabs,
    }))
    .filter((g) => g.tabs.length);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row" data-testid="settings-area">
      {/* Wide screens: grouped side list */}
      <ZonePanel
        as="nav"
        zone="list"
        aria-label={t('Settings')}
        className="hidden w-[272px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-surface-glass p-3 backdrop-blur-xl lg:flex"
      >
        <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-meta text-text-muted focus-within:border-accent">
          <Search className="size-4 shrink-0" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Find a setting')}
            aria-label={t('Find a setting')}
            data-testid="settings-find"
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
        {shown.map((g) => (
          <div key={g.group.id} data-testid={`settings-group-${g.group.id}`}>
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
              {t(g.group.label)}
            </p>
            <ul className="flex flex-col gap-0.5">
              {g.tabs.map((m) => {
                const on = m.id === active;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(m.id)}
                      aria-current={on ? 'page' : undefined}
                      data-testid={`settings-tab-${m.id}`}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors',
                        on ? 'bg-accent/12 text-text' : 'text-text-muted hover:bg-surface-raised',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-md border',
                          on
                            ? 'border-accent/40 bg-accent/15 text-accent'
                            : 'border-border bg-surface text-text-muted',
                        )}
                      >
                        <MenuGlyph section={m.id} icon={m.icon} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label text-text">
                          {t(m.tabLabel ?? m.label)}
                        </span>
                        {m.hint ? (
                          <span className="block truncate text-meta text-text-subtle">
                            {t(m.hint)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {!shown.length ? (
          <p className="px-2 text-meta text-text-subtle">{t('No setting matches that.')}</p>
        ) : null}
        <BrandFoot className="mt-auto" />
      </ZonePanel>
      {/* Narrow screens: one scrolling row of chips */}
      <ZonePanel
        as="div"
        zone="list"
        role="tablist"
        aria-label={t('Settings')}
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-surface-glass px-3 py-2 backdrop-blur-xl scroll-fade-x scrollbar-none lg:hidden"
      >
        {groups.flatMap((g, gi) => [
          gi > 0 ? (
            <span key={`sep-${g.group.id}`} className="mx-1 h-5 w-px shrink-0 bg-border" />
          ) : null,
          ...g.tabs.map((m) => {
            const on = m.id === active;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => onSelect(m.id)}
                data-testid={`settings-chip-${m.id}`}
                className={cn(
                  'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta',
                  on
                    ? 'border-accent bg-accent/15 text-text'
                    : 'border-border bg-surface text-text-muted',
                )}
              >
                <MenuGlyph
                  section={m.id}
                  icon={m.icon}
                  size={14}
                  className={cn('size-3.5', on && 'text-accent')}
                />
                {t(m.tabLabel ?? m.label)}
              </button>
            );
          }),
        ])}
      </ZonePanel>
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}

/** The Settings tabs that are your own settings (the workspace tabs are their own screens). */
export const PERSONAL_PANEL_IDS = [
  'settings',
  'settings-appearance',
  'settings-icons',
  'settings-notifications',
  'settings-calls',
  'settings-privacy',
  'settings-profile-privacy',
  'settings-security',
  'settings-safety',
  'settings-threats',
  'settings-apps',
  'settings-shortcuts',
  'settings-translation',
] as const;
export type PersonalPanelId = (typeof PERSONAL_PANEL_IDS)[number];
export const isPersonalPanel = (id: string): id is PersonalPanelId =>
  (PERSONAL_PANEL_IDS as readonly string[]).includes(id);
