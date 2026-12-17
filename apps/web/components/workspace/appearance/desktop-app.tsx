'use client';
import * as React from 'react';
import { CheckCircle2, Download, Monitor } from 'lucide-react';
import { activeMute, appIconById, muteUntilFor, type AppIconId } from '@sampledge/contracts';
import { appIconSvg } from '@sampledge/design-tokens';
import { Button, cn, useToast } from '@sampledge/ui';
import { desktopApp } from '@/lib/desktop';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { Block } from './controls';

/**
 * The SampConnect desktop app is the web app installed from Chrome or Edge (Windows, Mac,
 * Linux, ChromeOS) or added to the Dock from Safari (Mac). Its taskbar, dock, Start menu and
 * shortcut icon come from the install manifest, which follows your chosen app icon
 * (lib/app-icon.ts).
 */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferredPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// The browser offers installing once, early: keep the offer for the Install button.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
}

type Browser = 'chromium' | 'safari' | 'firefox' | 'other';
type Os = 'windows' | 'mac' | 'linux' | 'chromeos' | 'other';

function detect(): { browser: Browser; os: Os } {
  if (typeof navigator === 'undefined') return { browser: 'other', os: 'other' };
  const ua = navigator.userAgent;
  const os: Os = /CrOS/.test(ua)
    ? 'chromeos'
    : /Windows/.test(ua)
      ? 'windows'
      : /Macintosh|Mac OS X/.test(ua)
        ? 'mac'
        : /Linux/.test(ua)
          ? 'linux'
          : 'other';
  const browser: Browser = /Firefox\//.test(ua)
    ? 'firefox'
    : /Chrome\/|Chromium\/|Edg\//.test(ua)
      ? 'chromium'
      : /Safari\//.test(ua)
        ? 'safari'
        : 'other';
  return { browser, os };
}

/** True inside the installed desktop app's own window. */
export function isInstalledApp() {
  if (typeof window === 'undefined') return false;
  if (desktopApp()) return true; // the SampConnect desktop app (Electron)
  return ['standalone', 'window-controls-overlay', 'minimal-ui'].some(
    (m) => window.matchMedia?.(`(display-mode: ${m})`).matches,
  );
}

export function useDesktopApp() {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    listeners.add(force);
    return () => void listeners.delete(force);
  }, []);
  const [env] = React.useState(detect);
  const installed = isInstalledApp();
  const install = async () => {
    const p = deferredPrompt;
    if (!p) return 'unavailable' as const;
    await p.prompt();
    const { outcome } = await p.userChoice;
    deferredPrompt = null;
    notify();
    return outcome;
  };
  return { ...env, installed, canInstall: !!deferredPrompt, install };
}

/**
 * Your unread count on the desktop app's taskbar or dock icon (Chrome and Edge on Windows, Mac
 * and Linux; Safari web apps on Mac). Browsers without badges ignore it.
 */
export function useAppBadge(count: number) {
  React.useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    // The SampConnect desktop app (Electron): tray, dock and taskbar badge.
    desktopApp()?.setBadge(count);
    if (!nav.setAppBadge) return;
    if (count > 0) nav.setAppBadge(count).catch(() => undefined);
    else nav.clearAppBadge?.().catch(() => undefined);
  }, [count]);
}

/**
 * Ties the SampConnect desktop app's tray to the account on screen (docs/desktop-app.md):
 * the tray shows the synced mute and its Mute menu sets it (same `mutedUntil` as the header
 * button, so every device follows), and notification clicks open inside the running app.
 * Does nothing in a browser.
 */
export function useDesktopShell(opts: { active: () => boolean; open: (url: string) => boolean }) {
  const { prefs, save } = useNotificationPrefs();
  const live = React.useRef(opts);
  live.current = opts;
  const mute = activeMute(prefs);
  const until = mute ? mute.until.toISOString() : null;
  const forever = !!mute?.forever;
  React.useEffect(() => {
    const desktop = desktopApp();
    if (desktop && live.current.active()) desktop.setMuteState({ until, forever });
  }, [until, forever]);
  React.useEffect(() => {
    const desktop = desktopApp();
    if (!desktop) return;
    const offMute = desktop.onMuteRequest((choice) => {
      if (!live.current.active()) return;
      save({ mutedUntil: choice === 'off' ? null : muteUntilFor(choice) });
    });
    const offOpen = desktop.onOpen((url) => live.current.active() && live.current.open(url));
    return () => {
      offMute();
      offOpen();
    };
  }, [save]);
}

const stillIcon = (id: string, size: number) =>
  `data:image/svg+xml,${encodeURIComponent(appIconSvg(id, { size }))}`;

function Icon({ id, size, className }: { id: string; size: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={stillIcon(id, size * 2)}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={cn('shrink-0', className)}
    />
  );
}

/** A computer screen with the icon on the desktop, the app window and the taskbar or dock. */
export function DesktopPreview({ id }: { id: AppIconId }) {
  const [{ os }] = React.useState(detect);
  const mac = os === 'mac';
  const name = appIconById(id).name;
  return (
    <div className="flex flex-col items-center" data-testid="desktop-preview">
      <div
        className="relative h-[200px] w-[290px] overflow-hidden rounded-xl border-[6px] border-[#1b1b1f] shadow-lg"
        style={{ background: 'linear-gradient(135deg,#0f766e,#1e3a8a 55%,#7c3aed)' }}
        role="img"
        aria-label={`Computer preview with the ${name} icon on the desktop, window and ${mac ? 'dock' : 'taskbar'}`}
      >
        {/* Desktop shortcut */}
        <span className="absolute left-2.5 top-2.5 flex w-14 flex-col items-center gap-0.5">
          <Icon id={id} size={30} className="drop-shadow" />
          <span className="text-[8px] font-medium text-white drop-shadow">SampConnect</span>
        </span>
        {/* App window */}
        <div className="absolute left-[74px] top-4 h-[118px] w-[196px] overflow-hidden rounded-md bg-white shadow-xl">
          <div className="flex h-5 items-center gap-1 bg-[#eef1f6] px-1.5">
            {mac ? (
              <span className="mr-1 flex gap-0.5">
                <span className="size-1.5 rounded-full bg-[#ff5f57]" />
                <span className="size-1.5 rounded-full bg-[#febc2e]" />
                <span className="size-1.5 rounded-full bg-[#28c840]" />
              </span>
            ) : null}
            <Icon id={id} size={12} />
            <span className="text-[8px] font-semibold text-[#334]">SampConnect</span>
          </div>
          <div className="grid h-full grid-cols-[40px_1fr]">
            <div className="space-y-1 bg-[#0b1324] p-1.5">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="block h-2 rounded bg-white/20" />
              ))}
            </div>
            <div className="space-y-1.5 p-2">
              <span className="block h-2 w-3/4 rounded bg-[#e3e8f0]" />
              <span className="block h-2 w-1/2 rounded bg-[#d1fae5]" />
              <span className="block h-2 w-2/3 rounded bg-[#e3e8f0]" />
            </div>
          </div>
        </div>
        {/* Taskbar (Windows, Linux) or dock (Mac) */}
        {mac ? (
          <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
            <div className="flex items-end gap-1.5 rounded-xl border border-white/30 bg-white/25 px-2 py-1 backdrop-blur">
              {['#60A5FA', '#FBBF24', '#F87171'].map((c) => (
                <span key={c} className="size-6 rounded-md" style={{ background: c }} />
              ))}
              <span className="relative">
                <Icon id={id} size={26} />
                <span className="absolute -right-1 -top-1 rounded-full bg-[#ff3b30] px-1 text-[7px] font-bold leading-[11px] text-white">
                  3
                </span>
                <span className="absolute -bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-white/80" />
              </span>
            </div>
          </div>
        ) : (
          <div className="absolute inset-x-0 bottom-0 flex h-7 items-center justify-center gap-2 bg-[#1f2533]/85 backdrop-blur">
            <span className="size-4 rounded-sm bg-[#60A5FA]" />
            <span className="size-4 rounded-sm bg-[#FBBF24]" />
            <span className="relative flex h-full items-center border-b-2 border-[#60A5FA] px-1">
              <Icon id={id} size={18} />
              <span className="absolute right-0 top-0.5 rounded-full bg-[#ef4444] px-1 text-[7px] font-bold leading-[11px] text-white">
                3
              </span>
            </span>
            <span className="size-4 rounded-sm bg-[#F87171]" />
          </div>
        )}
      </div>
      <span className="mt-2 text-meta text-text-muted">Desktop app</span>
    </div>
  );
}

/** Settings → Appearance → App icon → Desktop app: install it and how its icon updates. */
export function DesktopAppPanel({ active }: { active: AppIconId }) {
  const app = useDesktopApp();
  const { toast } = useToast();
  const onInstall = async () => {
    const r = await app.install();
    if (r === 'accepted')
      toast({
        title: 'SampConnect desktop app installed',
        description: `It uses your ${appIconById(active).name} icon.`,
        tone: 'success',
      });
  };
  const howTo =
    app.browser === 'safari'
      ? 'In Safari choose File → Add to Dock.'
      : app.browser === 'chromium'
        ? 'Use the install icon at the right of the address bar, or the browser menu → Install SampConnect.'
        : 'Open SampConnect in Chrome or Edge to install it.';
  return (
    <Block
      title="Desktop app"
      hint="Install SampConnect on this computer. Its icon in the taskbar, dock, Start menu and desktop shortcut follows the icon you choose here."
    >
      <div className="rounded-2xl border border-border p-4" data-testid="desktop-app-panel">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Monitor className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            {app.installed ? (
              <span className="flex items-center gap-1.5 text-label text-text">
                <CheckCircle2 className="size-4 text-success" aria-hidden />
                You’re using the SampConnect desktop app
              </span>
            ) : (
              <span className="block text-label text-text">
                {app.canInstall ? 'Install the SampConnect desktop app' : 'Desktop app'}
              </span>
            )}
            <span className="block text-meta text-text-muted">
              {app.installed
                ? 'Unread messages show as a number on its taskbar or dock icon.'
                : app.canInstall
                  ? 'Opens in its own window, with your icon and an unread count on it.'
                  : howTo}
            </span>
          </span>
          {!app.installed && app.canInstall ? (
            <Button onClick={() => void onInstall()} data-testid="install-desktop-app">
              <Download className="size-4" aria-hidden /> Install
            </Button>
          ) : null}
        </div>
        <ul className="mt-4 grid gap-2 text-meta text-text-muted md:grid-cols-3">
          <li className="rounded-xl bg-surface-sunken p-3">
            <strong className="block text-text">Chrome and Edge</strong>
            Windows, Mac, Linux and Chromebook. An installed app switches to your new icon by itself
            the next time it opens. The browser looks for a new icon about once a day, and Chrome
            may ask you to confirm it. To see it straight away, quit the browser fully and open the
            app again.
          </li>
          <li className="rounded-xl bg-surface-sunken p-3">
            <strong className="block text-text">Safari on Mac</strong>
            Safari keeps the icon the app had when you added it to the Dock. After choosing a new
            icon, remove SampConnect from the Dock and choose File → Add to Dock again.
          </li>
          <li className="rounded-xl bg-surface-sunken p-3">
            <strong className="block text-text">Everywhere</strong>
            The browser tab icon and SampConnect notifications change at once, on every computer
            you’re signed in on, in your work and personal accounts. Firefox doesn’t install web
            apps, so there only the tab changes.
          </li>
        </ul>
      </div>
    </Block>
  );
}
