import { Menu, Tray, type MenuItemConstructorOptions } from 'electron';
import type { MuteChoice, MuteState } from '../shared/ipc';
import { trayIcon } from './assets';
import type { DesktopConfig } from './config';
import { muteLabel, unreadLabel } from './labels';

export interface TrayState {
  unread: number;
  mute: MuteState;
  /** The signed-in company's name (white-label), shown after the product name. */
  workspace?: string | null;
}

interface TrayDeps {
  state: TrayState;
  show: () => void;
  toggle: () => void;
  mute: (choice: MuteChoice) => void;
  canMute: () => boolean;
  openSetup: () => void;
  checkUpdates: () => void;
  loadLatest: () => void;
  quit: () => void;
  getConfig: () => DesktopConfig;
  setOption: (patch: Partial<DesktopConfig>) => void;
}

/** Same choices as the header mute (MUTE_OPTIONS in contracts). */
const MUTE: { id: MuteChoice; label: string }[] = [
  { id: '15m', label: '15 minutes' },
  { id: '1h', label: '1 hour' },
  { id: '8h', label: '8 hours' },
  { id: 'tomorrow', label: 'Until tomorrow 8:00' },
  { id: '1w', label: '1 week' },
  { id: 'forever', label: 'Until I turn it back on' },
];

/**
 * The tray (Windows notification area, macOS menu bar, Linux status area): click opens
 * SampConnect (Windows/Linux), the menu has open, unread, mute (the same synced mute as the
 * header button), the startup options, change server, updates and quit.
 */
export function createTray(d: TrayDeps) {
  const tray = new Tray(trayIcon(false));
  tray.setToolTip('SampConnect');
  if (process.platform !== 'darwin') tray.on('click', d.toggle);
  // Re-check when a mute runs out.
  setInterval(() => refresh(), 60_000).unref();

  function refresh() {
    const { unread, mute } = d.state;
    const cfg = d.getConfig();
    const muted = muteLabel(mute);
    tray.setImage(trayIcon(unread > 0));
    tray.setToolTip(
      ['SampConnect', d.state.workspace || null, unread ? unreadLabel(unread) : null, muted]
        .filter(Boolean)
        .join(' · '),
    );
    if (process.platform === 'darwin')
      tray.setTitle(unread > 0 ? String(unread > 99 ? '99+' : unread) : '');
    const canMute = d.canMute();
    const items: MenuItemConstructorOptions[] = [
      { label: 'Open SampConnect', click: d.show },
      { label: unreadLabel(unread), enabled: false },
      { type: 'separator' },
      muted
        ? { label: `${muted} · Unmute now`, enabled: canMute, click: () => d.mute('off') }
        : {
            label: 'Mute notifications',
            enabled: canMute,
            submenu: MUTE.map((m) => ({ label: m.label, click: () => d.mute(m.id) })),
          },
      {
        label: 'Show desktop notifications',
        type: 'checkbox',
        checked: cfg.showNotifications,
        click: (i) => d.setOption({ showNotifications: i.checked }),
      },
      { type: 'separator' },
      {
        label: 'Start SampConnect when I sign in',
        type: 'checkbox',
        checked: cfg.launchAtLogin,
        click: (i) => d.setOption({ launchAtLogin: i.checked }),
      },
      {
        label: 'Keep running when the window is closed',
        type: 'checkbox',
        checked: cfg.closeToTray,
        click: (i) => d.setOption({ closeToTray: i.checked }),
      },
      { label: 'Change server…', click: d.openSetup },
      { label: 'Load latest version', click: d.loadLatest },
      { label: 'Check for desktop app updates…', click: d.checkUpdates },
      { type: 'separator' },
      { label: 'Quit SampConnect', click: d.quit },
    ];
    tray.setContextMenu(Menu.buildFromTemplate(items));
  }

  refresh();
  return { tray, refresh };
}
