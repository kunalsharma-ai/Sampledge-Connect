import { app } from 'electron';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Started by the computer at login: open straight into the tray. */
export const HIDDEN_FLAG = '--hidden';

export function startedHidden(): boolean {
  if (process.argv.includes(HIDDEN_FLAG)) return true;
  // macOS login items don't pass arguments; Electron tells us instead.
  if (process.platform === 'darwin') {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  }
  return false;
}

const linuxFile = () =>
  join(
    process.env.XDG_CONFIG_HOME || join(homedir(), '.config'),
    'autostart',
    'sampconnect.desktop',
  );

/** The command that starts this install (AppImage path when run from an AppImage). */
function linuxExec(): string {
  const bin = process.env.APPIMAGE || process.execPath;
  const quoted = /[\s"'\\]/.test(bin) ? `"${bin.replace(/(["\\`$])/g, '\\$1')}"` : bin;
  return `${quoted} ${HIDDEN_FLAG}`;
}

/**
 * Launch at login. Windows and macOS use the system login items; Linux has no API for it,
 * so we write an XDG autostart entry (~/.config/autostart/sampconnect.desktop).
 */
export function setLaunchAtLogin(on: boolean): void {
  if (!app.isPackaged) return; // a dev run would register the bare Electron binary
  if (process.platform === 'linux') {
    const f = linuxFile();
    if (!on) {
      if (existsSync(f)) rmSync(f);
      return;
    }
    mkdirSync(join(f, '..'), { recursive: true });
    writeFileSync(
      f,
      [
        '[Desktop Entry]',
        'Type=Application',
        'Name=SampConnect',
        `Exec=${linuxExec()}`,
        'Icon=sampconnect',
        'X-GNOME-Autostart-enabled=true',
        'Terminal=false',
        '',
      ].join('\n'),
    );
    return;
  }
  app.setLoginItemSettings({
    openAtLogin: on,
    // macOS registers through SMAppService and passes no arguments (see startedHidden).
    args: [HIDDEN_FLAG],
  });
}
