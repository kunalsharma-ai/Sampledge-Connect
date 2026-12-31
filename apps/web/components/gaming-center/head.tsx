'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  Award,
  Brain,
  ChartNoAxesColumn,
  Gamepad2,
  IdCard,
  Play,
  Settings2,
  Swords,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import {
  CENTER_TABS,
  DIVISIONS,
  GAMING_CENTER,
  type CenterTab,
  type Division,
} from '@sampledge/contracts';
import { motion as tokens } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { WalletButton } from '../coin/wallet';
import { PointsNote } from '../rewards/policy';
import './gaming-center.css';

const TAB_ICON: Record<CenterTab, LucideIcon> = {
  play: Play,
  multiplayer: Swords,
  tournaments: Trophy,
  achievements: Award,
  leaderboard: ChartNoAxesColumn,
};
const DIVISION_ICON = { games: Gamepad2, brain: Brain } as const;

/** Which page of the Gaming Center is open: kept while going from one division to the other. */
let openTab: CenterTab = 'play';
const listeners = new Set<() => void>();
export function setCenterTab(t: CenterTab) {
  openTab = t;
  listeners.forEach((l) => l());
}
export function useCenterTab(): CenterTab {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => openTab,
    () => 'play',
  );
}

/**
 * The top of the Gaming Center, the same in both divisions (docs/gaming-center.md): the name, your
 * gaming card, Your Games | Brain Arena, and the five pages.
 */
export function CenterHead({
  division,
  onDivision,
  tab,
  onTab,
  onProfile,
  onSettings,
  card,
}: {
  division: Division;
  /** Not given: this person has only one of the two. */
  onDivision?: () => void;
  tab: CenterTab;
  onTab: (t: CenterTab) => void;
  onProfile: () => void;
  /** The workspace owner's settings of this division. */
  onSettings?: () => void;
  /** Your gaming card. */
  card: React.ReactNode;
}) {
  const divisions = DIVISIONS.filter((d) => onDivision || d.id === division);
  return (
    <header className="flex flex-col gap-4" data-testid="gaming-center">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 max-sm:-mb-1">
        <h1 className="font-display text-headline font-medium text-text">{GAMING_CENTER}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PointsNote />
          <button
            type="button"
            onClick={onProfile}
            data-testid="open-gaming-profile"
            // On a phone the card right below opens it.
            className="hidden min-h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-label text-text hover:border-accent sm:inline-flex"
          >
            <IdCard className="size-4 text-accent" aria-hidden /> My Gaming Profile
          </button>
          <WalletButton />
          {onSettings ? (
            <button
              type="button"
              onClick={onSettings}
              aria-label="Game settings"
              title="Game settings"
              data-testid="center-settings"
              className="grid size-9 place-items-center rounded-full border border-border bg-surface text-text-muted hover:border-accent hover:text-text"
            >
              <Settings2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>

      {card}

      {divisions.length > 1 ? (
        <div className="grid grid-cols-2 gap-2 sm:gap-3" role="group" aria-label="Division">
          {divisions.map((d) => {
            const on = d.id === division;
            const Icon = DIVISION_ICON[d.id];
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={on}
                onClick={on ? undefined : onDivision}
                data-testid={`division-${d.id}`}
                className={cn(
                  'sc-division group relative flex min-h-16 items-center gap-3 overflow-hidden rounded-2xl px-3 py-2.5 text-start transition sm:px-5 sm:py-3.5',
                  on
                    ? 'text-white shadow-md'
                    : 'border border-border bg-surface text-text hover:border-accent',
                )}
                data-division={d.id}
                data-on={on || undefined}
              >
                <span
                  className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-xl sm:size-11',
                    on ? 'bg-white/20' : 'bg-accent-soft text-accent',
                  )}
                >
                  <Icon className="size-5 sm:size-6" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-label font-medium sm:text-title">{d.title}</span>
                  <span
                    className={cn(
                      'hidden text-meta sm:block',
                      on ? 'text-white/85' : 'text-text-muted',
                    )}
                  >
                    {d.tagline}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        className="grid grid-cols-5 gap-1 rounded-2xl border border-border bg-surface p-1"
        role="tablist"
        aria-label={GAMING_CENTER}
      >
        {CENTER_TABS.map((t, i) => {
          const on = tab === t.id;
          const Icon = TAB_ICON[t.id];
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`center-tab-${t.id}`}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onTab(t.id)}
              onKeyDown={(e) => {
                const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
                if (!step) return;
                e.preventDefault();
                const next = CENTER_TABS[(i + step + CENTER_TABS.length) % CENTER_TABS.length]!;
                onTab(next.id);
                document.getElementById(`center-tab-${next.id}`)?.focus();
              }}
              data-testid={`center-${t.id}`}
              className={cn(
                'relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0 text-[10px] tracking-tight sm:tracking-normal transition-colors sm:flex-row sm:gap-2 sm:text-label',
                on ? 'text-accent-fg' : 'text-text-muted hover:text-text',
              )}
            >
              {on ? (
                <motion.span
                  layoutId="center-tab"
                  transition={tokens.spring.gentle}
                  className="absolute inset-0 rounded-xl bg-accent"
                />
              ) : null}
              <Icon className="relative size-[18px] shrink-0" aria-hidden />
              <span className="relative max-w-full truncate">{t.title}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}

/** A second row of pages inside one of the five. */
export function SubTabs<T extends string>({
  list,
  value,
  onChange,
  label,
}: {
  list: readonly { id: T; title: string; count?: number }[];
  value: T;
  onChange: (t: T) => void;
  label: string;
}) {
  if (list.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label={label}>
      {list.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          data-testid={`sub-${t.id}`}
          className={cn(
            'min-h-9 rounded-full border px-4 text-label transition',
            value === t.id
              ? 'border-accent bg-accent-soft font-medium text-text'
              : 'border-border bg-surface text-text-muted hover:border-accent hover:text-text',
          )}
        >
          {t.title}
          {t.count ? (
            <span className="ms-1.5 rounded-full bg-accent px-1.5 text-[11px] text-accent-fg">
              {t.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
