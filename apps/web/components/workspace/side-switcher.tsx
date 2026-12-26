'use client';
import { BriefcaseBusiness, PartyPopper, Store } from 'lucide-react';
import { Tooltip, cn } from '@sampledge/ui';
import { SIDE_SWITCH_SOUNDS } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { preloadUiSound } from '../../lib/notification-sounds';
import { iconEntry } from '@sampledge/contracts';
import { customizeIcon } from '../iconverse/customize-icon';
import { MenuGlyph } from '../iconverse/icon-view';
import type { MenuSide } from './modules';

/**
 * Work | Connect (internal id 'social'), in the spot where the old Work ⇄ Network switch was (under the side bar's
 * header; at the top of the More sheet on a phone-size screen). It only changes which entries
 * the menu shows: one inbox, one bell and calls keep running on both sides
 * (docs/navigation.md → "Work and Social").
 */
export function SideSwitcher({
  side,
  onChange,
  expanded,
  workBadge = 0,
  socialBadge = 0,
  showBusiness = false,
  showConnect = true,
  className,
}: {
  side: MenuSide;
  /** `origin` is the middle of the tapped button, where the switch animation starts. */
  onChange: (side: MenuSide, origin?: { x: number; y: number }) => void;
  expanded: boolean;
  /** Unread chats and missed calls, shown on Work while Social is open. */
  workBadge?: number;
  /** New social things (requests...), shown on Social while Work is open. */
  socialBadge?: number;
  /**
   * Business (docs/business.md): a third option only for people the workspace owner gave a
   * Business seat. Everyone else sees Work | Social as before.
   */
  showBusiness?: boolean;
  /** Off in SampCrew's workplace view, which has no personal side (lib/workplace.ts). */
  showConnect?: boolean;
  className?: string;
}) {
  const t = useT();
  const items = [
    { id: 'work' as const, label: t('Work'), icon: BriefcaseBusiness, badge: workBadge },
    ...(showConnect
      ? [{ id: 'social' as const, label: t('Connect'), icon: PartyPopper, badge: socialBadge }]
      : []),
    ...(showBusiness
      ? [{ id: 'business' as const, label: t('Business'), icon: Store, badge: 0 }]
      : []),
  ];
  if (items.length < 2) return null;
  // Every side gets the same share, and the highlight is exactly one share: nothing here depends
  // on the length of a label, so the highlight can never cover a neighbour, in any language or at
  // any width. Three sides stack the icon over a small name, so all three names stay readable in
  // the side bar.
  const stacked = expanded && items.length > 2;
  const at = Math.max(
    0,
    items.findIndex((it) => it.id === side),
  );
  const unit = 100 / items.length;
  const thumb = expanded
    ? { insetInlineStart: `${at * unit}%`, width: `${unit}%`, top: 0, height: '100%' }
    : { insetInlineStart: 0, width: '100%', top: `${at * unit}%`, height: `${unit}%` };
  return (
    <div
      role="radiogroup"
      aria-label={showBusiness ? t('Work, Connect or Business') : t('Work or Connect')}
      data-testid="side-switcher"
      // The sounds load as the pointer arrives, so the tap plays without a wait.
      onPointerEnter={() => items.forEach((it) => preloadUiSound(SIDE_SWITCH_SOUNDS[it.id]))}
      className={cn(
        'sc-side-switch rounded-xl border border-border bg-surface p-1 shadow-sm',
        className ?? 'mx-3 mb-1',
      )}
    >
      <div
        className={cn('relative isolate grid', !expanded && 'auto-rows-fr')}
        style={
          expanded ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined
        }
      >
        {/* The highlight slides to the open side and turns into its colours. */}
        <span aria-hidden className="sc-side-thumb" style={thumb} data-side={side}>
          <span className="sc-side-work-on" />
          <span className="sc-side-social-on" />
          <span className="sc-side-business-on" />
        </span>
        {items.map((it) => {
          const on = side === it.id;
          const waiting = on ? 0 : it.badge;
          const btn = (
            <button
              key={it.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                onChange(it.id, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                customizeIcon(`side.${it.id === 'social' ? 'connect' : it.id}`, {
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
              aria-label={`${it.label}${waiting ? `, ${t('{count} new', { count: waiting })}` : ''}`}
              data-testid={`side-${it.id}`}
              data-side={it.id}
              className={cn(
                'relative flex min-w-0 items-center justify-center rounded-lg font-semibold transition-[background-color,color] duration-[var(--sc-duration-base)]',
                stacked
                  ? 'flex-col gap-0.5 px-0.5 py-1.5 text-[11px] leading-4'
                  : 'gap-1.5 px-2 py-2 text-label',
                on
                  ? it.id === 'work'
                    ? 'text-accent-fg'
                    : 'text-white'
                  : 'text-text-muted hover:bg-surface-raised hover:text-text',
              )}
            >
              <MenuGlyph
                entry={iconEntry(`side.${it.id === 'social' ? 'connect' : it.id}`)}
                section={it.id === 'social' ? 'home' : 'messages'}
                icon={it.icon}
                size={stacked ? 18 : 16}
                // On the coloured highlight a customized icon takes the label's colour.
                current={on}
                className={cn('size-4 shrink-0', on && 'sc-side-icon-on')}
              />
              {expanded ? (
                <span className={cn('truncate', stacked && 'max-w-full')} title={it.label}>
                  {it.label}
                </span>
              ) : null}
              {waiting ? (
                <span
                  aria-hidden
                  data-testid={`side-${it.id}-badge`}
                  className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white"
                >
                  {waiting > 99 ? '99+' : waiting}
                </span>
              ) : null}
            </button>
          );
          return expanded ? (
            btn
          ) : (
            <Tooltip key={it.id} content={it.label}>
              {btn}
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
