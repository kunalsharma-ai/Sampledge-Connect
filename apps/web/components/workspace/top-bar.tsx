'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronRight,
  Monitor,
  Moon,
  Palette as PaletteIcon,
  Search,
  Sun,
} from 'lucide-react';
import type { Conversation, Notification } from '@sampledge/contracts';
import { PALETTES, PALETTE_IDS, THEMES, getTheme, paletteTheme } from '@sampledge/design-tokens';
import { Avatar, Tooltip, cn, useTheme, type AppearanceChoice } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import type { DirectoryEntry } from '@/lib/engine';
import type { NotificationsApi } from '@/lib/notifications';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { useAccountView, useAuth } from '@/lib/auth';
import { useAppearance } from '@/lib/appearance';
import { useLanguageSync } from '@/lib/language-sync';
import { OrgLogo, useOrgBranding } from '@/lib/org-branding';
import { LogoMark } from '../brand';
import { openAppearanceStudio } from './appearance-studio';
import { conversationTitle, relativeShort } from './helpers';
import { NOTIFICATION_KIND, actorOf } from './notifications-screen';
import { LanguagePicker } from '../language-picker';
import { SectionIcon, SectionTitle } from '../section/section-identity';
import { SectionAmbientArt } from '../section/section-ambient';
import { sectionKeyFor } from '@sampledge/design-tokens';
import type { LucideIcon } from 'lucide-react';
import { useWebPush } from '@/lib/web-push';

/** A small anchored panel: closes on outside click and Escape, and returns focus. */
function Popover({
  open,
  onClose,
  anchor,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onClose();
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchor]);
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          ref={ref}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          initial={reduce ? false : { opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          className={cn(
            'absolute end-0 top-full z-50 mt-2 origin-top-right rounded-xl border border-border bg-surface-raised shadow-lg outline-none',
            className,
          )}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

const MODES: { id: AppearanceChoice['mode']; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

/** One click between light and dark, keeping the palette. */
function ModeToggle() {
  const { appearance, choose, locked } = useAppearance();
  const { theme } = useTheme();
  const t = useT();
  const dark = theme.mode === 'dark';
  const label = dark ? t('Switch to light mode') : t('Switch to dark mode');
  if (appearance.palette === 'brand') return null;
  return (
    <Tooltip content={locked ? t('Your organization sets the theme') : label} side="bottom">
      <button
        type="button"
        data-testid="mode-toggle"
        disabled={locked}
        aria-label={label}
        onClick={() => choose({ ...appearance, mode: dark ? 'light' : 'dark', schedule: null })}
        className="relative flex size-9 items-center justify-center overflow-hidden rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={dark ? 'moon' : 'sun'}
            initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
            animate={{ rotate: 0, opacity: 1, scale: 1 }}
            exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.2 }}
          >
            {dark ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
          </motion.span>
        </AnimatePresence>
      </button>
    </Tooltip>
  );
}

/** Palette and mode chooser. Each swatch previews the palette in the current mode. */
function ThemeSwitcher() {
  const { appearance, choose, locked } = useAppearance();
  const { theme, brand } = useTheme();
  const { branding } = useOrgBranding();
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const anchor = React.useRef<HTMLButtonElement>(null);
  const shownMode = theme.mode;
  const palettes = [
    ...PALETTE_IDS.map((p) => ({
      id: p as AppearanceChoice['palette'],
      name: t(PALETTES[p].name),
      colors: THEMES[paletteTheme(p, shownMode)].colors,
    })),
    ...(brand || branding
      ? [
          {
            id: 'brand' as const,
            name: branding?.displayName
              ? t('{name} brand', { name: branding.displayName })
              : t('Organization brand'),
            colors: getTheme('custom-brand', brand ?? undefined).colors,
          },
        ]
      : []),
  ];
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <div className="relative">
      <Tooltip content={t('Theme and colours')} side="bottom">
        <button
          ref={anchor}
          type="button"
          data-testid="theme-switcher"
          aria-label={t('Theme and colours')}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex size-9 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            open && 'bg-surface-raised text-text',
          )}
        >
          <PaletteIcon className="size-[18px]" />
        </button>
      </Tooltip>
      <Popover
        open={open}
        onClose={close}
        anchor={anchor}
        label={t('Theme')}
        className="w-[min(400px,calc(100vw-24px))] p-4"
      >
        <p className="font-display text-h4 text-text">{t('Appearance')}</p>
        <p className="mt-0.5 text-meta text-text-subtle">
          {locked
            ? t('Your organization sets the theme for everyone.')
            : t('Saved to your account and synced to all your devices.')}
        </p>
        <div
          role="radiogroup"
          aria-label={t('Mode')}
          className="mt-3 grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface-sunken p-1"
        >
          {MODES.map((m) => {
            const on = appearance.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={locked || appearance.palette === 'brand'}
                onClick={() => choose({ ...appearance, mode: m.id, schedule: null })}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-md py-1.5 text-meta font-medium transition-colors disabled:opacity-50',
                  on ? 'bg-accent text-accent-fg shadow-sm' : 'text-text-muted hover:text-text',
                )}
              >
                <m.icon className="size-3.5" />
                {t(m.label)}
              </button>
            );
          })}
        </div>
        <p className="mt-4 flex items-baseline justify-between text-overline uppercase text-text-subtle">
          {t('Colour palette')}
          <span className="normal-case tracking-normal">
            {t('{count} to choose from', { count: palettes.length })}
          </span>
        </p>
        <div
          role="radiogroup"
          aria-label={t('Colour palette')}
          className="-mx-1 mt-2 grid max-h-[min(380px,55dvh)] grid-cols-4 gap-2 overflow-y-auto px-1 pb-1"
        >
          {palettes.map((p) => {
            const on = appearance.palette === p.id;
            const c = p.colors;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                data-testid={`palette-${p.id}`}
                disabled={locked}
                onClick={() =>
                  choose({ palette: p.id, mode: p.id === 'brand' ? 'dark' : appearance.mode })
                }
                className={cn(
                  'group flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-[border-color,transform] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                  on ? 'border-accent' : 'border-border',
                )}
              >
                <span
                  className="relative flex h-10 w-full items-end gap-1 overflow-hidden rounded-md p-1.5"
                  style={{
                    background: `linear-gradient(135deg, ${c.bg} 30%, ${c.bgGradientTo}), ${c.bg}`,
                  }}
                  aria-hidden
                >
                  <span className="h-full w-2 rounded-sm" style={{ background: c.surface }} />
                  <span className="flex flex-1 flex-col justify-end gap-0.5">
                    <span
                      className="h-1.5 w-3/4 rounded-full"
                      style={{ background: c.bubbleOther }}
                    />
                    <span
                      className="ms-auto h-1.5 w-1/2 rounded-full"
                      style={{ background: c.accent }}
                    />
                    <span className="h-1.5 w-1/3 rounded-full" style={{ background: c.accent2 }} />
                  </span>
                  {on ? (
                    <span
                      className="absolute end-1 top-1 flex size-4 items-center justify-center rounded-full"
                      style={{ background: c.accent, color: c.accentFg }}
                    >
                      <Check className="size-3" />
                    </span>
                  ) : null}
                </span>
                <span className="w-full truncate text-center text-meta text-text">{p.name}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          data-testid="more-appearance"
          onClick={() => {
            setOpen(false);
            openAppearanceStudio({ section: 'app' });
          }}
          className="mt-3 flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-meta text-text transition-colors hover:border-accent hover:bg-accent-soft"
        >
          <span>
            <span className="block font-medium">More appearance settings</span>
            <span className="block text-text-subtle">
              Chat themes, presets, text size, density, app icon…
            </span>
          </span>
          <ChevronRight className="size-4 text-text-subtle" aria-hidden />
        </button>
      </Popover>
    </div>
  );
}

/** Every kind of notification in one place, with the newest on top. */
function NotificationBell({
  api,
  conversations,
  me,
  directory,
  onOpen,
  onOpenOther,
  onSeeAll,
}: {
  api: NotificationsApi;
  /** A notification of your other account: opens it there. */
  onOpenOther?: (n: Notification) => void;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpen: (n: Notification) => void;
  onSeeAll: () => void;
}) {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const [filter, setFilter] = React.useState<'all' | 'unread'>('all');
  // Notifications outside the app are off on this browser: say so where people look for them.
  const push = useWebPush();
  const outsideOff = push.state === 'off' || push.state === 'blocked';
  const anchor = React.useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const close = React.useCallback(() => setOpen(false), []);
  // One bell for both accounts (docs/unified-app.md): the other account's notifications are
  // listed here too, newest first, and open in that account.
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  const otherCount = other?.notificationUnread ?? 0;
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  /** External unless it came from the network account and the person is a colleague. */
  const isExternal = (n: Notification, own: boolean) =>
    (own ? account.space : other?.space) === 'network' && !networkEntry?.colleagues.has(n.actorId);
  const count = api.unreadCount + otherCount;
  // Ring the bell when something new arrives.
  const [ring, setRing] = React.useState(0);
  const last = React.useRef(count);
  React.useEffect(() => {
    if (count > last.current) setRing((r) => r + 1);
    last.current = count;
  }, [count]);

  const byId = React.useMemo(
    () => new Map(conversations.map((c) => [c.conversationId, c])),
    [conversations],
  );
  const otherById = React.useMemo(
    () => new Map((other?.conversations ?? []).map((c) => [c.conversationId, c])),
    [other?.conversations],
  );
  const where = (id: string, own = true) => {
    const c = own ? byId.get(id) : otherById.get(id);
    if (!c) return t('a conversation');
    const title = conversationTitle(c, own ? me : other!.me, own ? directory : other!.directory);
    return c.kind === 'dm' ? t('a direct message') : c.kind === 'group' ? title : `#${title}`;
  };
  const items = [
    ...(api.items ?? []).map((n) => ({ n, own: true })),
    ...(other?.notifications ?? []).map((n) => ({ n, own: false })),
  ]
    .filter(({ n }) => filter === 'all' || !n.readAt)
    .sort((a, b) => b.n.createdAt.localeCompare(a.n.createdAt))
    .slice(0, 15);
  const label = count > 0 ? t('Notifications, {count} unread', { count }) : t('Notifications');

  return (
    <div className="relative">
      <Tooltip content={t('Notifications')} side="bottom">
        <button
          ref={anchor}
          type="button"
          data-testid="notification-bell"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'relative flex size-9 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            open && 'bg-surface-raised text-text',
          )}
        >
          <motion.span
            key={ring}
            animate={reduce || ring === 0 ? undefined : { rotate: [0, -18, 16, -12, 8, -4, 0] }}
            transition={{ duration: 0.7 }}
            style={{ transformOrigin: '50% 10%' }}
          >
            <Bell className="size-[18px]" />
          </motion.span>
          {outsideOff && count === 0 ? (
            <span
              className="absolute end-1 top-1 size-2.5 rounded-full border-2 border-bg bg-warning"
              aria-hidden
              data-testid="bell-outside-off"
            />
          ) : null}
          {count > 0 ? (
            <motion.span
              key={`b${count}`}
              initial={reduce ? false : { scale: 0.4 }}
              animate={{ scale: 1 }}
              className="absolute -end-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-bg bg-danger px-1 text-[10px] font-bold leading-none text-white"
              aria-hidden
            >
              {count > 99 ? '99+' : count}
            </motion.span>
          ) : null}
        </button>
      </Tooltip>
      <Popover
        open={open}
        onClose={close}
        anchor={anchor}
        label={t('Notifications')}
        className="flex max-h-[min(560px,80dvh)] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden"
      >
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <p className="font-display text-h4 text-text">{t('Notifications')}</p>
          {count > 0 ? (
            <span className="rounded-full bg-accent px-2 text-meta font-semibold text-accent-fg">
              {t('{count} new', { count })}
            </span>
          ) : null}
          <button
            type="button"
            disabled={count === 0 || !api.online}
            onClick={() => void api.markRead({ all: true })}
            className="ms-auto flex items-center gap-1 rounded-md px-2 py-1 text-meta text-text-muted hover:bg-surface hover:text-text disabled:opacity-40"
          >
            <CheckCheck className="size-3.5" /> {t('Mark all read')}
          </button>
        </div>
        {outsideOff ? (
          <div
            className="mx-3 mt-2 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2"
            data-testid="bell-push-off"
          >
            <BellOff className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p className="min-w-0 flex-1 text-meta text-text-muted">
              {push.state === 'blocked'
                ? t(
                    'Notifications are blocked for this site, so you won’t hear SampConnect when it’s closed. Allow them from the lock icon next to the address.',
                  )
                : t('You won’t hear SampConnect when it’s closed or you’re in another app.')}
            </p>
            {push.state === 'off' ? (
              <button
                type="button"
                onClick={() => void push.enable()}
                className="shrink-0 rounded-md bg-accent px-2 py-1 text-meta font-semibold text-accent-fg"
              >
                {t('Turn on')}
              </button>
            ) : null}
          </div>
        ) : null}
        <div role="tablist" aria-label={t('Filter')} className="flex gap-1 px-3 pt-2">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-full px-3 py-1 text-meta capitalize transition-colors',
                filter === f ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
              )}
            >
              {f === 'all' ? t('All') : t('Unread')}
            </button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {items.length === 0 ? (
            <li className="px-4 py-10 text-center">
              <Bell className="mx-auto size-6 text-text-subtle" />
              <p className="mt-2 text-label text-text">
                {filter === 'unread' ? t('You’re all caught up') : t('No notifications yet')}
              </p>
              <p className="mt-1 text-meta text-text-subtle">
                {t(
                  'Mentions, replies, messages, connection requests, follows, tasks and approvals show up here.',
                )}
              </p>
            </li>
          ) : (
            items.map(({ n, own }) => {
              const who = actorOf(n, own ? directory : other!.directory);
              const k = NOTIFICATION_KIND[n.kind] ?? NOTIFICATION_KIND.alert;
              const Icon = k.icon;
              return (
                <li key={`${own ? 'o' : 'x'}${n.notificationId}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (own) onOpen(n);
                      else onOpenOther?.(n);
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg px-2.5 py-2.5 text-start transition-colors hover:bg-surface',
                      !n.readAt && 'bg-accent-soft',
                    )}
                  >
                    <span className="relative shrink-0">
                      <Avatar name={who.name} src={who.avatar} size="sm" />
                      <span className="absolute -bottom-1 -end-1 flex size-4 items-center justify-center rounded-full border-2 border-surface-raised bg-accent text-accent-fg">
                        <Icon className="size-2.5" />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-meta text-text-muted">
                        <span className="font-semibold text-text">{who.name}</span> {t(k.verb)}
                        {n.conversationId ? (
                          <>
                            {' '}
                            <span className="font-semibold text-text">
                              {where(n.conversationId, own)}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {n.preview ? (
                        <span className="mt-0.5 line-clamp-1 block text-meta text-text">
                          {n.preview}
                        </span>
                      ) : null}
                      <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-text-subtle">
                        {account.dual ? (
                          <span
                            className={cn(
                              'rounded-full px-1.5 font-semibold leading-4',
                              isExternal(n, own)
                                ? 'bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] text-text'
                                : 'bg-accent-soft text-text',
                            )}
                          >
                            {isExternal(n, own) ? t('External') : t('Internal')}
                          </span>
                        ) : null}
                        {relativeShort(n.createdAt)}
                      </span>
                    </span>
                    {!n.readAt ? (
                      <span
                        className="mt-1.5 size-2 shrink-0 rounded-full bg-accent"
                        aria-label={t('Unread')}
                      />
                    ) : null}
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onSeeAll();
          }}
          className="border-t border-border px-4 py-2.5 text-label text-accent hover:bg-surface"
        >
          {t('See all notifications')}
        </button>
      </Popover>
    </div>
  );
}

/**
 * The app header across every screen: SampConnect (or the organization's) mark, the
 * current section, search, light/dark, colour palettes and the notification bell.
 */
export function TopBar({
  section,
  onSearch,
  notifications,
  conversations,
  me,
  directory,
  onOpenNotification,
  onOpenOtherNotification,
  onSeeAllNotifications,
  sectionId,
  sectionIcon,
}: {
  section: string;
  /** The current section (module id) and its icon, drawn as a 3D tile before the title. */
  sectionId?: string;
  sectionIcon?: LucideIcon;
  onSearch: () => void;
  notifications: NotificationsApi;
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenNotification: (n: Notification) => void;
  onOpenOtherNotification?: (n: Notification) => void;
  onSeeAllNotifications: () => void;
}) {
  const { displayName } = useOrgBranding();
  const t = useT();
  // The language follows the account (work and personal) across devices.
  useLanguageSync();
  return (
    <div
      role="banner"
      data-testid="top-bar"
      className="relative z-30 flex h-[52px] shrink-0 items-center gap-2 border-b border-border bg-surface-glass px-3 backdrop-blur-xl sm:px-4"
    >
      {sectionId ? <SectionAmbientArt section={sectionKeyFor(sectionId)} /> : null}
      <span className="flex items-center gap-2 md:hidden">
        <OrgLogo
          className="size-7 shrink-0 rounded-md object-contain"
          fallback={<LogoMark className="size-7 shrink-0" />}
        />
      </span>
      {sectionIcon && sectionId ? (
        <SectionIcon
          section={sectionId}
          icon={sectionIcon}
          size={26}
          className="hidden sm:inline-flex"
        />
      ) : null}
      <p className="min-w-0 truncate text-label text-text">
        <span className="font-display font-semibold">{displayName}</span>
        <span className="mx-1.5 text-text-subtle" aria-hidden>
          /
        </span>
        <SectionTitle className="font-semibold">{t(section)}</SectionTitle>
      </p>
      <span
        aria-hidden
        className="sc-gradient-bar pointer-events-none absolute inset-x-0 bottom-[-1px] h-[2px] opacity-70"
      />
      <button
        type="button"
        onClick={onSearch}
        className="ms-auto hidden h-9 w-full max-w-[280px] items-center gap-2 rounded-full border border-border bg-surface-sunken px-3 text-meta text-text-subtle transition-colors hover:border-border-strong hover:text-text-muted sm:flex"
      >
        <Search className="size-3.5" />
        <span className="flex-1 text-start">{t('Search or jump to…')}</span>
        <kbd className="rounded border border-border px-1.5 text-[10px]">⌘K</kbd>
      </button>
      <button
        type="button"
        onClick={onSearch}
        aria-label={t('Search')}
        className="ms-auto flex size-9 items-center justify-center rounded-full text-text-muted hover:bg-surface-raised sm:hidden"
      >
        <Search className="size-[18px]" />
      </button>
      <div className="flex items-center gap-0.5">
        <ModeToggle />
        <ThemeSwitcher />
        <LanguagePicker />
        <NotificationBell
          api={notifications}
          conversations={conversations}
          me={me}
          directory={directory}
          onOpen={onOpenNotification}
          onOpenOther={onOpenOtherNotification}
          onSeeAll={onSeeAllNotifications}
        />
      </div>
    </div>
  );
}
