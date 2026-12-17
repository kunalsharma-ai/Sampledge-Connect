import { app, dialog } from 'electron';
import electronUpdater from 'electron-updater';
import type { DesktopConfig } from './config';

/**
 * Auto-update hook (off by default). When an admin turns it on with a feed URL
 * (docs/desktop-app.md → Auto-update), the app checks at start and every 6 hours, downloads in
 * the background and installs on the next quit. Nothing is ever published by our CI.
 */
let timer: NodeJS.Timeout | null = null;

export function startUpdater(cfg: DesktopConfig, log: (msg: string) => void): boolean {
  if (!app.isPackaged || !cfg.updates.enabled || !cfg.updates.feedUrl) return false;
  // Linux .deb/.rpm are updated by the package manager; AppImage, NSIS and dmg/zip update here.
  if (process.platform === 'linux' && !process.env.APPIMAGE) return false;
  const { autoUpdater } = electronUpdater;
  autoUpdater.setFeedURL({ provider: 'generic', url: cfg.updates.feedUrl });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: log, warn: log, error: log, debug: () => undefined } as never;
  autoUpdater.on('error', (e) => log(`update error: ${e?.message ?? e}`));
  const check = () => autoUpdater.checkForUpdates().catch((e) => log(`update check: ${e}`));
  void check();
  if (timer) clearInterval(timer);
  timer = setInterval(check, 6 * 3_600_000);
  return true;
}

export async function checkNow(cfg: DesktopConfig): Promise<void> {
  if (!startUpdater(cfg, () => undefined)) {
    await dialog.showMessageBox({
      type: 'info',
      message: 'Automatic updates are off',
      detail:
        'Your administrator hands out new versions of the SampConnect desktop app. See docs/desktop-app.md to turn automatic updates on.',
    });
    return;
  }
  const r = await electronUpdater.autoUpdater.checkForUpdates().catch(() => null);
  await dialog.showMessageBox({
    type: 'info',
    message: r?.isUpdateAvailable
      ? `Version ${r.updateInfo.version} is downloading. It installs when you quit SampConnect.`
      : `You have the latest version (${app.getVersion()}).`,
  });
}
