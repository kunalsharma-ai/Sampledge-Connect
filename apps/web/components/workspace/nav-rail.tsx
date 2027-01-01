'use client';
import type * as React from 'react';
import { StatusMenu } from './status';
import { motion } from 'motion/react';
import { ChevronsLeft, ChevronsRight, ListOrdered, Lock, Plus } from 'lucide-react';
import { Badge, Tooltip, cn, ZoneMotion, ZoneScope, useZoneProps } from '@sampledge/ui';
import { motion as tokens } from '@sampledge/design-tokens';
import { AnimatedLogo, BrandFoot } from '../brand';
import { OrgLogo, useOrgBranding } from '@/lib/org-branding';
import { MODULES, type ModuleDef, type ModuleId } from './modules';
import { useT } from '@sampledge/i18n/react';
import { navIconId } from '@sampledge/contracts';
import { customizeIcon } from '../iconverse/customize-icon';
import { SectionIcon, useSectionStyles } from '../section/section-identity';

export function NavRail(props: React.ComponentProps<typeof NavRailBody>) {
  return (
    <ZoneScope zone="nav">
      <NavRailBody {...props} />
    </ZoneScope>
  );
}

function NavRailBody({
  active,
  onSelect,
  expanded,
  onToggle,
  tenantName,
  userName,
  userAvatar,
  isAdmin,
  unreadTotal,
  notificationCount = 0,
  onSignOut,
  modules: override,
  spaceSwitcher,
  networkBadge = 0,
  missedCalls = 0,
  inCall = false,
  space = 'work',
  onArrange,
  moreSections,
}: {
  /** Business sections missing from this menu: opens why, and who can add them. */
  moreSections?: { count: number; onOpen: () => void };
  /** Opens "Arrange your menu"; absent when the console turned it off. */
  onArrange?: () => void;
  active: ModuleId;
  onSelect: (m: ModuleId) => void;
  expanded: boolean;
  onToggle: () => void;
  tenantName: string;
  userName: string;
  /** Profile photo URL, or null for initials. */
  userAvatar?: string | null;
  /** The workspace owner: sees the owner-only admin entries. */
  isAdmin: boolean;
  unreadTotal: number;
  notificationCount?: number;
  onSignOut: () => void;
  /** SampConnect Network shows its own module list. */
  modules?: ModuleDef[];
  /** Work ⇄ Network switcher under the header. */
  spaceSwitcher?: React.ReactNode;
  /** Requests waiting in the network (shown on its entry). */
  networkBadge?: number;
  /** Missed calls since Calls was last opened (red badge on Calls). */
  missedCalls?: number;
  /** A call is live right now (Calls glows green). */
  inCall?: boolean;
  /** Work or Network: section colours are deeper in Work, warmer in Network. */
  space?: 'work' | 'network';
}) {
  const t = useT();
  const zone = useZoneProps('nav');
  // The company's current name and logo come from its brand (live); the session's copy is the
  // fallback before the brand has loaded once on this device.
  const { workspace } = useOrgBranding();
  const companyName = workspace?.organizationName ?? tenantName;
  const modules = (override ?? MODULES).filter((m) => !m.hidden && (!m.ownerOnly || isAdmin));
  const secStyles = useSectionStyles(
    modules.map((m) => m.id),
    space,
  );
  return (
    <motion.nav
      {...zone}
      aria-label={t('Modules')}
      animate={{ width: expanded ? 240 : 72 }}
      transition={tokens.spring.gentle}
      className="relative z-20 hidden h-full shrink-0 flex-col border-e border-border bg-surface-glass backdrop-blur-xl md:flex"
    >
      <ZoneMotion zone="nav" />
      <div className="flex h-[60px] items-center gap-3 px-[18px]">
        <OrgLogo
          className="size-9 shrink-0 rounded-lg object-contain"
          fallback={<AnimatedLogo mode="intro" className="size-9 shrink-0" />}
        />
        {expanded ? (
          <div className="min-w-0">
            <p className="truncate text-label text-text" title={companyName}>
              {companyName}
            </p>
            <p className="text-meta text-text-subtle">
              {space === 'network' ? t('Across organizations') : t('Workspace')}
            </p>
          </div>
        ) : null}
      </div>
      {spaceSwitcher}
      {/* Collapsed, a scrollbar would squeeze the 48px tiles off-centre and cut the active
          ring, so it scrolls without one; expanded keeps its gutter so rows never shift. */}
      <div
        className={cn(
          'flex-1 overflow-y-auto overflow-x-hidden py-2',
          expanded ? 'ps-3 pe-0.5 [scrollbar-gutter:stable]' : 'scrollbar-none px-3',
        )}
      >
        <ul className="sc-rail-list flex flex-col gap-1">
          {modules.map((m, index) => {
            const Icon = m.icon;
            const isActive = active === m.id;
            const count =
              m.id === 'messages'
                ? unreadTotal
                : m.id === 'notifications'
                  ? notificationCount
                  : m.id === 'people'
                    ? networkBadge
                    : m.id === 'calls'
                      ? missedCalls
                      : 0;
            const alert = m.id === 'calls' && count > 0;
            const item = (
              <button
                onClick={() => onSelect(m.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  customizeIcon(navIconId(m.id), { x: e.clientX, y: e.clientY });
                }}
                aria-current={isActive ? 'page' : undefined}
                data-active={isActive ? '' : undefined}
                data-section-item={m.id}
                style={secStyles[m.id]}
                className={cn(
                  'sc-nav-item group relative flex h-11 w-full items-center gap-3 rounded-lg text-label outline-offset-[-2px] transition-[background-color,color,box-shadow] duration-[var(--sc-duration-fast)]',
                  expanded ? 'px-2.5' : 'justify-center px-0',
                  isActive
                    ? 'text-text'
                    : 'text-text-muted hover:bg-surface-raised hover:text-text',
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="nav-active"
                    className="sc-nav-bar absolute start-0 top-2.5 bottom-2.5 w-[3px] rounded-full"
                    transition={tokens.spring.gentle}
                  />
                ) : null}
                <span className="relative flex shrink-0">
                  {alert || (inCall && m.id === 'calls') ? (
                    <span
                      aria-hidden
                      className={cn(
                        'absolute inset-0 animate-ping rounded-[30%] opacity-40',
                        alert ? 'bg-rose-500' : 'bg-emerald-400',
                      )}
                    />
                  ) : null}
                  <SectionIcon
                    section={m.id}
                    icon={Icon}
                    size={28}
                    space={space}
                    muted={!isActive && !m.highlight}
                    alert={alert}
                    notify={count > 0}
                    interactive
                    className={cn(!m.built && 'opacity-60')}
                  />
                </span>
                {expanded ? (
                  <>
                    <span
                      className={cn(
                        'sc-nav-label flex-1 truncate text-start',
                        !m.built && 'opacity-70',
                        m.highlight && 'font-semibold',
                        alert && 'text-danger',
                      )}
                    >
                      {t(m.label)}
                    </span>
                    {m.highlight && inCall && !alert ? (
                      <span className="rounded-full bg-success px-1.5 text-[10px] font-semibold uppercase text-white">
                        Live
                      </span>
                    ) : null}
                    {count > 0 ? (
                      <span
                        aria-label={alert ? `${count} missed calls` : undefined}
                        className={cn(
                          'rounded-full px-1.5 text-[11px] font-semibold',
                          alert ? 'bg-danger text-white' : 'bg-badge text-badge-fg',
                        )}
                      >
                        {count > 99 ? '99+' : count}
                      </span>
                    ) : !m.built ? (
                      <Badge tone="planned" className="px-1.5 text-[10px]">
                        {t('Planned')}
                      </Badge>
                    ) : m.locked ? (
                      <Lock
                        className="size-3.5 shrink-0 text-warning"
                        aria-label={t('Locked: not in your plan')}
                      />
                    ) : null}
                  </>
                ) : null}
                {/* Collapsed rail: icons only, so the section name is screen-reader text. */}
                {expanded ? null : <span className="sr-only">{t(m.label)}</span>}
                {!expanded && count > 0 ? (
                  <span
                    className={cn(
                      'absolute end-2 top-2 rounded-full',
                      alert
                        ? 'min-w-4 bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white'
                        : 'size-2 bg-accent',
                    )}
                  >
                    {alert ? (count > 9 ? '9+' : count) : null}
                  </span>
                ) : null}
              </button>
            );
            const heads = !!m.group && m.group !== modules[index - 1]?.group;
            return (
              <li key={m.id} style={{ '--i': index } as React.CSSProperties}>
                {heads ? (
                  expanded ? (
                    <p className="px-2.5 pb-1 pt-3 text-meta text-text-subtle">{t(m.group!)}</p>
                  ) : (
                    <span aria-hidden className="mx-2 my-2 block h-px bg-border" />
                  )
                ) : null}
                {expanded ? (
                  item
                ) : (
                  <Tooltip content={m.built ? t(m.label) : `${t(m.label)} · ${t('Planned')}`}>
                    {item}
                  </Tooltip>
                )}
              </li>
            );
          })}
          {moreSections?.count ? (
            <li>
              <Tooltip content={t('Sections you don’t have yet')}>
                <button
                  type="button"
                  onClick={moreSections.onOpen}
                  data-testid="more-business-sections"
                  aria-label={t('Sections you don’t have yet')}
                  className={cn(
                    'flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-label text-text-muted hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    !expanded && 'justify-center',
                  )}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-dashed border-border">
                    <Plus className="size-4" aria-hidden />
                  </span>
                  {expanded ? (
                    <>
                      <span className="flex-1 truncate text-start">{t('More sections')}</span>
                      <span className="text-meta text-text-subtle">{moreSections.count}</span>
                    </>
                  ) : null}
                </button>
              </Tooltip>
            </li>
          ) : null}
        </ul>
      </div>
      {expanded ? <BrandFoot className="pb-1" /> : null}
      <div className="flex flex-col gap-1 border-t border-border p-3">
        <div className={cn('flex items-center gap-1 rounded-md', expanded ? '' : 'justify-center')}>
          <StatusMenu
            userName={userName}
            userAvatar={userAvatar}
            expanded={expanded}
            onOpenSettings={() => onSelect('settings')}
            onOpenProfile={() => onSelect('profile')}
            onOpenScanProfile={() => onSelect('scan-profile')}
            onOpenSaved={() => onSelect('saved')}
            onOpenHelp={() => onSelect('help')}
            onSignOut={onSignOut}
          />
        </div>
        <div className={cn('flex gap-1', expanded ? '' : 'flex-col')}>
          {onArrange ? (
            <Tooltip content={t('Arrange menu')}>
              <button
                onClick={onArrange}
                aria-label={t('Arrange menu')}
                data-testid="arrange-menu"
                className={cn(
                  'flex h-8 items-center justify-center gap-2 rounded-md text-meta text-text-subtle hover:bg-surface-raised hover:text-text',
                  expanded && 'min-w-0 flex-1 px-2',
                )}
              >
                <ListOrdered className="size-4 shrink-0" aria-hidden />
                {expanded ? <span className="truncate">{t('Arrange menu')}</span> : null}
              </button>
            </Tooltip>
          ) : null}
          <button
            onClick={onToggle}
            aria-label={expanded ? t('Collapse sidebar') : t('Expand sidebar')}
            className={cn(
              'flex h-8 items-center justify-center rounded-md text-text-subtle hover:bg-surface-raised hover:text-text',
              expanded && (onArrange ? 'w-10 shrink-0' : 'flex-1'),
            )}
          >
            {expanded ? (
              <ChevronsLeft className="size-4 rtl:-scale-x-100" />
            ) : (
              <ChevronsRight className="size-4 rtl:-scale-x-100" />
            )}
          </button>
        </div>
      </div>
    </motion.nav>
  );
}
