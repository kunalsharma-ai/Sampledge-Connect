import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { normalizeServerUrl } from './urls';

/**
 * Desktop settings, kept on this computer only (userData/config.json). They are about this
 * install (where the server is, tray behaviour), not about the person, so they are not synced;
 * everything about the person (themes, notification prefs, mute) stays in their account.
 */
export interface DesktopConfig {
  /** The SampConnect address (one origin, e.g. https://connect.example.com). */
  serverUrl: string | null;
  /** Other origins allowed inside the window, e.g. the Jitsi host (https://meet.example.com). */
  extraOrigins: string[];
  /** Start with the computer, in the tray. */
  launchAtLogin: boolean;
  /** Closing the window keeps SampConnect running in the tray. */
  closeToTray: boolean;
  /** Native notifications (the page still plays its own tones, as set in the studio). */
  showNotifications: boolean;
  updates: {
    /** Off by default: needs a release feed you host (docs/desktop-app.md → Auto-update). */
    enabled: boolean;
    /** electron-updater "generic" feed, e.g. https://downloads.example.com/desktop/. */
    feedUrl: string | null;
  };
  window?: { width: number; height: number; x?: number; y?: number; maximized?: boolean };
  /** The desktop app version that last ran here: a new one starts from fresh page caches. */
  shellVersion?: string;
}

const DEFAULTS: DesktopConfig = {
  serverUrl: null,
  extraOrigins: [],
  launchAtLogin: false,
  closeToTray: true,
  showNotifications: true,
  updates: { enabled: false, feedUrl: null },
};

const file = () => join(app.getPath('userData'), 'config.json');

/** Optional defaults shipped inside a build (resources/default-config.json), e.g. your server. */
function packagedDefaults(): Partial<DesktopConfig> {
  const candidates = [
    join(process.resourcesPath ?? '', 'default-config.json'),
    join(app.getAppPath(), 'resources', 'default-config.json'),
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8')) as Partial<DesktopConfig>;
    } catch {
      /* ignore a broken defaults file */
    }
  }
  return {};
}

function clean(raw: Partial<DesktopConfig>): DesktopConfig {
  const server = raw.serverUrl ? normalizeServerUrl(raw.serverUrl) : null;
  const extra = (Array.isArray(raw.extraOrigins) ? raw.extraOrigins : [])
    .map((o) => (typeof o === 'string' ? normalizeServerUrl(o) : null))
    .flatMap((r) => (r && r.ok ? [r.origin] : []));
  const feed = raw.updates?.feedUrl ? normalizeServerUrl(raw.updates.feedUrl) : null;
  return {
    serverUrl: server && server.ok ? server.origin : null,
    extraOrigins: [...new Set(extra)],
    launchAtLogin: raw.launchAtLogin === true,
    closeToTray: raw.closeToTray !== false,
    showNotifications: raw.showNotifications !== false,
    updates: {
      enabled: raw.updates?.enabled === true,
      // Keep the path: a generic feed is a folder URL.
      feedUrl: feed && feed.ok ? raw.updates!.feedUrl!.trim() : null,
    },
    ...(raw.window && typeof raw.window.width === 'number' ? { window: raw.window } : {}),
    ...(typeof raw.shellVersion === 'string' ? { shellVersion: raw.shellVersion } : {}),
  };
}

let current: DesktopConfig | null = null;

export function loadConfig(): DesktopConfig {
  if (current) return current;
  let saved: Partial<DesktopConfig> = {};
  try {
    saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<DesktopConfig>;
  } catch {
    /* first start */
  }
  const env = process.env.SAMPCONNECT_SERVER_URL;
  const flag = process.argv.find((a) => a.startsWith('--server-url='))?.slice(13);
  const merged: Partial<DesktopConfig> = { ...DEFAULTS, ...packagedDefaults(), ...saved };
  if (flag || env) merged.serverUrl = flag || env || null;
  current = clean(merged);
  return current;
}

export function saveConfig(patch: Partial<DesktopConfig>): DesktopConfig {
  current = clean({ ...loadConfig(), ...patch });
  const p = file();
  mkdirSync(dirname(p), { recursive: true });
  // Write then rename, so a crash never leaves half a file.
  writeFileSync(`${p}.tmp`, JSON.stringify(current, null, 2), { mode: 0o600 });
  renameSync(`${p}.tmp`, p);
  return current;
}

/** Server plus extra origins: the only pages the window may show. */
export function appOrigins(c: DesktopConfig = loadConfig()): string[] {
  return c.serverUrl ? [c.serverUrl, ...c.extraOrigins] : [];
}
