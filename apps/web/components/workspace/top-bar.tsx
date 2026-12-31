'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Monitor,
  Moon,
  Palette as PaletteIcon,
  Search,
  Settings2,
  Sun,
} from 'lucide-react';
import {
  MUTE_OPTIONS,
  activeMute,
  muteUntilFor,
  type Conversation,
  type Notification,
} from '@sampledge/contracts';
import { PALETTES, PALETTE_IDS, THEMES, getTheme, paletteTheme } from '@sampledge/design-tokens';
import { Avatar, Tooltip, cn, useTheme, type AppearanceChoice } from '@sampledge/ui';
import { useConnect } from '@/lib/connect';
import { useShortcut } from '@/lib/shortcuts';
import { useT } from '@sampledge/i18n/react';
import type { DirectoryEntry } from '@/lib/engine';
import type { NotificationsApi } from '@/lib/notifications';
import { otherSpaceOf, useAccountEntry } from '@/lib/accounts';
import { useAccountView } from '@/lib/auth';
import { useAppearance } from '@/lib/appearance';
import { useLanguageSync } from '@/lib/language-sync';
import { usePanelNews } from '@/lib/panel-news';
import { PanelNewsRows } from '../connect/panel-news';
import { FullScreenButton } from '../connect/full-screen';
import { OrgLogo, useOrgBranding } from '@/lib/org-branding';
import { AnimatedLogo, BrandFoot, Wordmark } from '../brand';
import { isConnect } from '@/lib/connect-mode';
import { openAppearanceStudio } from '@/lib/appearance-studio';
import { conversationTitle, relativeShort } from './helpers';
import { actorOf, iconOf, verbOf, workBadge } from './notification-words';
import { LanguagePicker } from '../language-picker';
import { SectionIcon, SectionTitle } from '../section/section-identity';
import { SectionAmbientArt } from '../section/section-ambient';
import { sectionKeyFor } from '@sampledge/design-tokens';
import type { LucideIcon } from 'lucide-react';
import { SeasonGarland } from '../seasons/season-layer';
import { useWebPush } from '@/lib/web-push';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { Switch } from '../network/profile';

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
          data-state="open"
          aria-label={label}
          tabIndex={-1}
          initial={reduce ? false : { opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          className={cn(
            'absolute end-0 top-full z-50 mt-2 origin-top-right rounded-xl border border-border bg-surface-raised shadow-lg outline-none',
            className,
            // Phones: across the screen (the header is what `fixed` measures from), never past its edge.
            'max-sm:fixed max-sm:inset-x-3 max-sm:w-auto',
          )}
        >
          {children}
          <BrandFoot className="border-t border-border" />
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
          data-testid="open-trinity"
          onClick={() => {
            setOpen(false);
            openAppearanceStudio({ section: 'zones' });
          }}
          className="mt-3 flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left text-meta text-text transition-colors hover:border-accent hover:bg-accent-soft"
        >
          <span>
            <span className="block font-medium">Trinity Theme Studio</span>
            <span className="block text-text-subtle">
              A different look for the left, middle and right panel
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-text-subtle" aria-hidden />
        </button>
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

/** "Until 18:30", "Until Thu 08:00" or "Until you turn it back on". */
function mutedLabel(t: ReturnType<typeof useT>, until: Date, forever: boolean): string {
  if (forever) return t('Muted until you turn it back on');
  const sameDay = until.toDateString() === new Date().toDateString();
  const time = until.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return sameDay
    ? t('Muted until {time}', { time })
    : t('Muted until {time}', {
        time: `${until.toLocaleDateString([], { weekday: 'short' })} ${time}`,
      });
}

/**
 * One-tap mute in the header (docs/notifications.md → Mute from the header): silences
 * pop-ups, sounds and pushes on every device for a while, using the same `mutedUntil` and
 * "Mute calls too" as the Notification studio. Priority people still get through.
 */
function MuteButton({ onOpenSettings }: { onOpenSettings?: () => void }) {
  const t = useT();
  const { prefs, save } = useNotificationPrefs();
  const [open, setOpen] = React.useState(false);
  const [custom, setCustom] = React.useState('');
  const anchor = React.useRef<HTMLButtonElement>(null);
  // Re-check every 30 s so the icon flips back by itself when a mute runs out.
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);
  const mute = activeMute(prefs);
  const close = React.useCallback(() => setOpen(false), []);
  const label = mute ? mutedLabel(t, mute.until, mute.forever) : t('Mute notifications');
  const muteTo = (iso: string) => {
    save({ mutedUntil: iso });
    setOpen(false);
  };
  const minCustom = (() => {
    const d = new Date(Date.now() + 60_000);
    d.setSeconds(0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  })();
  return (
    <div className="relative">
      <Tooltip content={label} side="bottom">
        <button
          ref={anchor}
          type="button"
          data-testid="header-mute"
          data-muted={mute ? 'true' : 'false'}
          aria-label={label}
          aria-expanded={open}
          aria-pressed={!!mute}
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'relative flex size-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            mute
              ? 'bg-warning/15 text-warning hover:bg-warning/25'
              : 'text-text-muted hover:bg-surface-raised hover:text-text',
            open && !mute && 'bg-surface-raised text-text',
          )}
        >
          {mute ? <BellOff className="size-[18px]" /> : <BellRing className="size-[18px]" />}
        </button>
      </Tooltip>
      <Popover
        open={open}
        onClose={close}
        anchor={anchor}
        label={t('Mute notifications')}
        className="w-[min(300px,calc(100vw-24px))] p-2"
      >
        <div className="px-2 pb-2 pt-1">
          <p className="font-display text-h4 text-text">
            {mute ? t('Notifications muted') : t('Mute notifications')}
          </p>
          <p className="mt-0.5 text-meta text-text-subtle">
            {mute
              ? mutedLabel(t, mute.until, mute.forever)
              : t(
                  'No pop-ups, sounds or pushes on any of your devices. Priority people still get through.',
                )}
          </p>
        </div>
        {mute ? (
          <button
            type="button"
            data-testid="header-unmute"
            onClick={() => {
              save({ mutedUntil: null });
              setOpen(false);
            }}
            className="mb-1 flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-meta font-semibold text-accent-fg hover:opacity-90"
          >
            <BellRing className="size-4" aria-hidden /> {t('Unmute now')}
          </button>
        ) : null}
        <p className="px-2 pt-1 text-overline uppercase text-text-subtle">
          {mute ? t('Change to') : t('Mute for')}
        </p>
        <div role="menu" aria-label={t('Mute for')} className="mt-1">
          {MUTE_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              role="menuitem"
              data-testid={`header-mute-${o.id}`}
              onClick={() => muteTo(muteUntilFor(o.id))}
              className="block w-full rounded-lg px-3 py-1.5 text-left text-meta text-text hover:bg-surface"
            >
              {t(o.label)}
            </button>
          ))}
          <form
            className="flex items-center gap-1.5 px-3 py-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const at = new Date(custom);
              if (custom && at.getTime() > Date.now()) muteTo(at.toISOString());
            }}
          >
            <label className="sr-only" htmlFor="header-mute-custom">
              {t('Until a date and time')}
            </label>
            <input
              id="header-mute-custom"
              type="datetime-local"
              min={minCustom}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              data-testid="header-mute-custom"
              className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface-sunken px-2 text-meta text-text"
            />
            <button
              type="submit"
              disabled={!custom || new Date(custom).getTime() <= Date.now()}
              className="h-8 shrink-0 rounded-md border border-border px-2.5 text-meta font-medium text-text hover:bg-surface disabled:opacity-40"
            >
              {t('Mute')}
            </button>
          </form>
        </div>
        <label className="mt-1 flex items-center justify-between gap-2 border-t border-border px-3 pb-1 pt-2.5 text-meta text-text">
          {t('Mute calls too')}
          <Switch
            checked={prefs.muteCalls}
            onChange={(v) => save({ muteCalls: v })}
            label={t('Mute calls too')}
          />
        </label>
        {onOpenSettings ? (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-meta text-text-muted hover:bg-surface hover:text-text"
          >
            <Settings2 className="size-4" aria-hidden />
            <span className="flex-1">{t('Quiet periods and more')}</span>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </Popover>
    </div>
  );
}

/** Unread notifications of both accounts: the bell's count, also shown when the header is hidden. */
function useBellCount(api: NotificationsApi, me: string): number {
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  // New surveys and profiles of the dashboard, when this is a panel's frame.
  return api.unreadCount + (other?.notificationUnread ?? 0) + usePanelNews(me).unread;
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
  // In a panel they belong to the dashboard (Settings → Notifications → On this browser).
  const inPanel = isConnect();
  const outsideOff = !inPanel && (push.state === 'off' || push.state === 'blocked');
  const { prefs } = useNotificationPrefs();
  const quiet = inPanel && !!activeMute(prefs);
  const anchor = React.useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const close = React.useCallback(() => setOpen(false), []);
  // "Open notifications" key (docs/shortcuts.md); only the bell on screen answers.
  useShortcut('app.notifications', () => {
    if (!anchor.current?.offsetParent) return false;
    setOpen((o) => !o);
  });
  // One bell for both accounts (docs/unified-app.md): the other account's notifications are
  // listed here too, newest first, and open in that account.
  const account = useAccountView();
  const other = useAccountEntry(account.dual ? otherSpaceOf(account.space) : null);
  const networkEntry = useAccountEntry(account.dual ? 'network' : null);
  /** External unless it came from the network account and the person is a colleague. */
  const isExternal = (n: Notification, own: boolean) =>
    (own ? account.space : other?.space) === 'network' && !networkEntry?.colleagues.has(n.actorId);
  const count = useBellCount(api, me);
  const panelNews = usePanelNews(me);
  const panelRows = panelNews.items.some((i) => filter === 'all' || i.isNew);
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
    return c.kind === 'dm' ? t('a conversation') : c.kind === 'group' ? title : `#${title}`;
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
      <Tooltip content={t('Alert')} side="bottom">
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
            {quiet ? (
              <BellOff className="size-[18px]" data-testid="bell-muted" />
            ) : (
              <Bell className="size-[18px]" />
            )}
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
          <p className="font-display text-h4 text-text">{t('Alert')}</p>
          {count > 0 ? (
            <span className="rounded-full bg-accent px-2 text-meta font-semibold text-accent-fg">
              {t('{count} new', { count })}
            </span>
          ) : null}
          <button
            type="button"
            disabled={count === 0 || !api.online}
            onClick={() => {
              void api.markRead({ all: true });
              if (panelNews.unread) panelNews.readAll();
            }}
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
          <PanelNewsRows userId={me} onlyNew={filter === 'unread'} onOpened={close} />
          {items.length === 0 && panelRows ? null : items.length === 0 ? (
            <li className="px-4 py-10 text-center">
              <Bell className="mx-auto size-6 text-text-subtle" />
              <p className="mt-2 text-label text-text">
                {filter === 'unread' ? t('You’re all caught up') : t('No notifications yet')}
              </p>
              <p className="mt-1 text-meta text-text-subtle">
                {inPanel
                  ? 'Messages, connection requests and news from your people show here.'
                  : t(
                      'Mentions, replies, messages, connection requests, follows, tasks and approvals show up here.',
                    )}
              </p>
            </li>
          ) : (
            items.map(({ n, own }) => {
              const who = actorOf(n, own ? directory : other!.directory);
              const Icon = iconOf(n);
              const self = own && n.actorId === me;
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
                      <Avatar name={who.name} who={who.userId} src={who.avatar} size="sm" />
                      <span
                        className="absolute -bottom-1 -end-1 flex size-4 items-center justify-center rounded-full border-2 border-surface-raised bg-accent text-accent-fg"
                        style={workBadge(n)}
                      >
                        <Icon className="size-2.5" />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-meta text-text-muted">
                        <span className="font-semibold text-text">
                          {self ? t('You') : who.name}
                        </span>{' '}
                        {t(verbOf(n, self))}
                        {n.conversationId && !n.headline ? (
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
                        {account.dual && isExternal(n, own) ? (
                          <span
                            className={cn(
                              'rounded-full px-1.5 font-semibold leading-4',
                              isExternal(n, own)
                                ? 'bg-[color-mix(in_oklab,#F59E0B_22%,transparent)] text-text'
                                : 'bg-accent-soft text-text',
                            )}
                          >
                            {t('External')}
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
  onOpenNotificationSettings,
  sectionId,
  sectionIcon,
  shortcut,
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
  /** Opens Settings → Notifications and sounds (from the mute menu). */
  onOpenNotificationSettings?: () => void;
  /** The feedback shortcut (docs/your-voice.md): in the header, or in its slim strip. */
  shortcut?: (slim: boolean) => React.ReactNode;
}) {
  const { displayName } = useOrgBranding();
  const t = useT();
  // The language follows the account (work and personal) across devices.
  useLanguageSync();
  // Kunal 2026-12-18: the header starts hidden every time the app opens; the small tab at the
  // top shows it until the app is closed. Deliberately not saved, like the side menu.
  // SampConnect in a panel starts with it: the bell is how a member sees what is new.
  const connect = useConnect();
  const [shown, setShown] = React.useState(!!connect);
  const count = useBellCount(notifications, me);
  if (!shown)
    return (
      <div className="relative z-30 flex h-6 w-full shrink-0 items-start">
        {connect ? null : <SeasonGarland />}
        <ShowHeaderTab count={count} onShow={() => setShown(true)} />
        {/* Its own place at the end of the strip, so it covers nothing. */}
        <div className="absolute end-2 top-0 z-40 flex items-center gap-2">
          {connect ? <FullScreenButton slim /> : null}
          {shortcut?.(true)}
        </div>
      </div>
    );
  return (
    <div
      role="banner"
      data-testid="top-bar"
      data-full={connect ? undefined : ''}
      className="relative z-30 flex h-[52px] shrink-0 items-center gap-2 border-b border-border bg-surface-glass px-3 backdrop-blur-xl sm:px-4"
    >
      {connect ? null : <SeasonGarland />}
      {sectionId ? <SectionAmbientArt section={sectionKeyFor(sectionId)} inBar /> : null}
      <span className="sc-top-bar-logo flex items-center gap-2 md:hidden">
        {connect ? (
          <AnimatedLogo mode="intro" className="size-9 shrink-0" />
        ) : (
          <OrgLogo
            className="size-7 shrink-0 rounded-md object-contain"
            fallback={<AnimatedLogo mode="intro" className="size-8 shrink-0" />}
          />
        )}
      </span>
      {sectionIcon && sectionId ? (
        <span className="hidden sm:contents">
          <SectionIcon section={sectionId} icon={sectionIcon} size={26} />
        </span>
      ) : null}
      {/* Narrow windows show the section alone: "SampConnect / Messages" was cut to "Samp…"
      and the section name disappeared behind the buttons. The title gives way first (it
      shrinks): a long one such as "Calendar & Meetings" pushed the bell off phone screens. */}
      <p className="min-w-[4.5rem] max-w-[45%] truncate text-label text-text">
        <span className="hidden xl:inline">
          <span className="font-display font-semibold">
            {connect ? <Wordmark animated className="align-middle text-[16px]" /> : displayName}
          </span>
          <span className="mx-1.5 text-text-subtle" aria-hidden>
            /
          </span>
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
        className="ms-auto hidden h-9 min-w-0 flex-1 max-w-[280px] items-center gap-2 rounded-full border border-border bg-surface-sunken px-3 text-meta text-text-subtle transition-colors hover:border-border-strong hover:text-text-muted sm:flex"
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
      <div className="flex shrink-0 items-center gap-0.5">
        {/* Phones: light/dark is in the colours menu next to it, so the quick toggle steps aside. */}
        <span className={connect ? 'contents' : 'hidden sm:contents'}>
          <ModeToggle />
        </span>
        {/* In a panel colours and muting are in Settings: one bell, and no second place for the same. */}
        {connect ? null : <ThemeSwitcher />}
        <LanguagePicker />
        {shortcut?.(false)}
        {connect ? null : <MuteButton onOpenSettings={onOpenNotificationSettings} />}
        <NotificationBell
          api={notifications}
          conversations={conversations}
          me={me}
          directory={directory}
          onOpen={onOpenNotification}
          onOpenOther={onOpenOtherNotification}
          onSeeAll={onSeeAllNotifications}
        />
        {connect ? <FullScreenButton /> : null}
        <Tooltip content={t('Hide header')} side="bottom">
          <button
            type="button"
            data-testid="top-bar-hide"
            aria-label={t('Hide header')}
            onClick={() => setShown(false)}
            className="flex size-9 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronUp className="size-[18px]" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}

/**
 * What stays of the header while it is hidden: a slim strip with a small tab that shows it again,
 * carrying the unread notification count so nothing is missed. It has its own 24 px, because a tab
 * floating over the screen covered titles, tabs and search boxes. The whole strip can be tapped.
 */
function ShowHeaderTab({ count, onShow }: { count: number; onShow: () => void }) {
  const t = useT();
  const label =
    count > 0 ? t('Show header, {count} unread notifications', { count }) : t('Show header');
  return (
    <Tooltip content={t('Show header')} side="bottom">
      <button
        type="button"
        data-testid="top-bar-show"
        aria-label={label}
        onClick={onShow}
        className="group relative z-30 flex h-6 w-full shrink-0 items-start justify-center text-text-muted focus-visible:outline-none"
      >
        <span className="flex h-4 min-w-11 items-center justify-center gap-1 rounded-b-lg border border-t-0 border-border bg-surface px-2.5 transition-colors group-hover:bg-surface-raised group-hover:text-text group-focus-visible:ring-2 group-focus-visible:ring-ring">
          <ChevronDown className="size-3" />
          {count > 0 ? (
            <span
              data-testid="top-bar-show-count"
              className="flex h-3 min-w-3 items-center justify-center rounded-full bg-red-700 px-1 text-[9px] font-bold leading-none text-white"
              aria-hidden
            >
              {count > 99 ? '99+' : count}
            </span>
          ) : null}
        </span>
      </button>
    </Tooltip>
  );
}
