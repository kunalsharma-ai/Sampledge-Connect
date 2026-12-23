/**
 * SampConnect desktop app (Electron). It shows the SampConnect web app from your server in a
 * locked-down window and adds what a browser tab can't: a tray icon with the unread count,
 * close-to-tray and start at login, native notifications with sound while hidden,
 * sampconnect:// links and a screen picker for calls. See docs/desktop-app.md.
 */
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  net,
  Notification,
  screen,
  session,
  shell,
  type IpcMainEvent,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron';
import { join } from 'node:path';
import {
  IPC,
  type DesktopInfo,
  type DesktopNotification,
  type MuteChoice,
  type MuteState,
} from '../shared/ipc';
import { appIcon, badgeImage } from './assets';
import { setLaunchAtLogin, startedHidden } from './autostart';
import { appOrigins, loadConfig, saveConfig } from './config';
import { installFind } from './find';
import { installScreenShare } from './screen-share';
import { createTray, type TrayState } from './tray';
import { checkNow, startUpdater } from './updater';
import {
  decideNavigation,
  deepLinkToUrl,
  findDeepLink,
  isAppUrl,
  isInAppTarget,
  normalizeServerUrl,
  PROTOCOL,
  resolveAppLink,
} from './urls';

/** Must equal appId in electron-builder.yml: Windows ties notifications and the taskbar to it. */
const APP_ID = 'com.sampledge.sampconnect';
const here = __dirname; // dist/main
const preloadDir = join(here, '..', 'preload');
const rendererDir = join(here, '..', 'renderer');
const log = (msg: string) => console.log(`[sampconnect] ${msg}`);

// ---- One copy only -------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId(APP_ID);
// Calls, sockets and tones must keep running with the window hidden in the tray. These keep
// Chromium from slowing hidden pages while the page still sees itself as hidden (so messages
// aren't marked read and notifications are shown), unlike backgroundThrottling: false.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'IntensiveWakeUpThrottling');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// sampconnect:// opens this app (a dev run registers electron + this folder).
if (process.defaultApp && process.argv[1])
  app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [join(process.argv[1])]);
else app.setAsDefaultProtocolClient(PROTOCOL);

let win: BrowserWindow | null = null;
let setupWin: BrowserWindow | null = null;
let quitting = false;
let pendingLink: string | null = findDeepLink(process.argv);
const state: TrayState = { unread: 0, mute: { until: null, forever: false } };
const notes = new Map<string, Notification>();
let tray: ReturnType<typeof createTray> | null = null;
let finder: ReturnType<typeof installFind> | null = null;

// ---- Window --------------------------------------------------------------------------------

const securePrefs = (preload?: string): Electron.WebPreferences => ({
  ...(preload ? { preload } : {}),
  contextIsolation: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  spellcheck: true,
  autoplayPolicy: 'no-user-gesture-required',
});

function savedBounds() {
  const w = loadConfig().window;
  if (!w) return { width: 1280, height: 820 };
  // Ignore a position on a screen that is no longer attached.
  const onScreen =
    w.x !== undefined &&
    w.y !== undefined &&
    screen.getAllDisplays().some((d) => {
      const b = d.workArea;
      return w.x! >= b.x - 50 && w.y! >= b.y - 50 && w.x! < b.x + b.width && w.y! < b.y + b.height;
    });
  return {
    width: Math.max(800, w.width),
    height: Math.max(560, w.height),
    ...(onScreen ? { x: w.x, y: w.y } : {}),
  };
}

function rememberBounds() {
  if (!win || win.isDestroyed()) return;
  const b = win.getNormalBounds();
  saveConfig({ window: { ...b, maximized: win.isMaximized() } });
}

/** Closed to the tray (or started there): opening it next is "opening the app". */
let closedToTray = false;

function createWindow(hidden: boolean) {
  const cfg = loadConfig();
  closedToTray = hidden;
  win = new BrowserWindow({
    ...savedBounds(),
    minWidth: 800,
    minHeight: 560,
    show: false,
    title: 'SampConnect',
    icon: appIcon(),
    backgroundColor: '#0B1F18',
    autoHideMenuBar: true,
    webPreferences: securePrefs(join(preloadDir, 'preload.cjs')),
  });
  if (cfg.window?.maximized) win.maximize();
  win.once('ready-to-show', () => {
    if (!hidden) showWindow();
  });
  win.on('close', (e) => {
    rememberBounds();
    if (!quitting && loadConfig().closeToTray) {
      e.preventDefault();
      closedToTray = true;
      win?.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });
  // Browser keys SampConnect's shortcut list promises (docs/shortcuts.md → Typing) that a bare
  // Electron window lacks: Find on page and Print. SampConnect's own shortcuts never use them.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.alt || input.shift) return;
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    if (!mod || !win || !isAppUrl(win.webContents.getURL(), appOrigins())) return;
    const key = input.key.toLowerCase();
    if (key === 'f') {
      e.preventDefault();
      finder?.open(win);
    } else if (key === 'p') {
      e.preventDefault();
      win.webContents.print();
    }
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`renderer gone: ${d.reason}`);
    if (d.reason !== 'clean-exit') setTimeout(() => win?.webContents.reload(), 1000);
  });
  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */) return;
    log(`load failed ${code} ${desc} ${url}`);
    openSetup(`Can't reach ${loadConfig().serverUrl ?? 'the server'} (${desc}).`);
  });
  const start = pendingLink && cfg.serverUrl ? deepLinkToUrl(pendingLink, cfg.serverUrl) : null;
  pendingLink = null;
  void win.loadURL(start ?? `${cfg.serverUrl}/app`);
}

function showWindow() {
  if (!win) {
    if (loadConfig().serverUrl) createWindow(false);
    else openSetup();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (closedToTray) {
    closedToTray = false;
    win.webContents.send(IPC.shown);
  }
}

// ---- Staying up to date -------------------------------------------------------------------

/**
 * The window shows the web app from your server, so new features arrive with a server update.
 * The page itself notices a new build and reloads (apps/web/lib/app-update.ts); this also drops
 * the page caches (HTTP cache, service worker and its caches) so nothing old can be served.
 * Sign-in, settings and offline messages (cookies, local storage, IndexedDB) are kept.
 */
async function clearPageCaches() {
  const ses = session.defaultSession;
  await Promise.allSettled([
    ses.clearCache(),
    ses.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }),
  ]);
}

/** Tray / View menu → "Load latest version": fresh caches, then the same screen again. */
async function loadLatest() {
  await clearPageCaches();
  if (!win) return showWindow();
  const url = win.webContents.getURL();
  if (url && isAppUrl(url, appOrigins())) win.webContents.reloadIgnoringCache();
  else void win.loadURL(`${loadConfig().serverUrl}/app`);
  showWindow();
}

/** A new desktop version starts from fresh page caches once. */
async function freshCachesAfterUpgrade() {
  if (loadConfig().shellVersion === app.getVersion()) return;
  await clearPageCaches();
  saveConfig({ shellVersion: app.getVersion() });
  log(`page caches cleared for desktop ${app.getVersion()}`);
}

// ---- Links ---------------------------------------------------------------------------------

let openSeq = 0;
const openWaiters = new Map<number, (handled: boolean) => void>();

/** Opens an app link: inside the running app when it can, else by loading the page. */
async function openLink(url: string) {
  showWindow();
  if (!win) return;
  const server = loadConfig().serverUrl!;
  if (isInAppTarget(url, server) && isAppUrl(win.webContents.getURL(), [server])) {
    const id = ++openSeq;
    const handled = await new Promise<boolean>((resolve) => {
      openWaiters.set(id, resolve);
      win!.webContents.send(IPC.open, id, url);
      setTimeout(() => resolve(false), 1500);
    });
    openWaiters.delete(id);
    if (handled) return;
  }
  void win.loadURL(url);
}

function handleDeepLink(link: string) {
  const server = loadConfig().serverUrl;
  if (!server || !app.isReady()) {
    pendingLink = link;
    return;
  }
  const url = deepLinkToUrl(link, server);
  if (url) void openLink(url);
  else showWindow();
}

app.on('second-instance', (_e, argv) => {
  const link = findDeepLink(argv);
  if (link) handleDeepLink(link);
  else showWindow();
});
app.on('open-url', (e, link) => {
  e.preventDefault();
  handleDeepLink(link);
});

// ---- Security for every page ---------------------------------------------------------------

/** Allowed only for SampConnect pages (and frames inside them, which the server's CSP limits). */
const GRANTED = new Set([
  'media',
  'notifications',
  'fullscreen',
  'clipboard-sanitized-write',
  'clipboard-read',
  'display-capture',
  'speaker-selection',
  'pointerLock',
]);

function lockDown() {
  const ses = session.defaultSession;
  const topIsApp = (wc: WebContents | null | undefined) =>
    !!wc && isAppUrl(wc.getURL(), appOrigins());
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const ok =
      GRANTED.has(permission) &&
      (isAppUrl(details.requestingUrl, appOrigins()) || (!details.isMainFrame && topIsApp(wc)));
    callback(ok);
  });
  ses.setPermissionCheckHandler(
    (wc, permission, origin) =>
      GRANTED.has(permission) && (isAppUrl(origin, appOrigins()) || topIsApp(wc)),
  );
  ses.setDevicePermissionHandler(() => false); // no USB / HID / serial
  installScreenShare(ses, () => win, appOrigins, preloadDir, rendererDir);

  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', (e) => e.preventDefault());
    const guard = (e: Electron.Event, url: string, external: boolean) => {
      if (wc === setupWin?.webContents) return; // local page, own rules below
      const d = decideNavigation(url, appOrigins());
      if (d === 'allow') return;
      e.preventDefault();
      if (d === 'external' && external) void shell.openExternal(url);
    };
    wc.on('will-navigate', (e, url) => guard(e, url, true));
    wc.on('will-redirect', (e, url) => guard(e, url, false));
    wc.setWindowOpenHandler(({ url }) => {
      const d = decideNavigation(url, appOrigins());
      if (d === 'allow')
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            icon: appIcon(),
            autoHideMenuBar: true,
            webPreferences: securePrefs(),
          },
        };
      if (d === 'external') void shell.openExternal(url);
      return { action: 'deny' };
    });
  });
}

// ---- Bridge (preload → main) ---------------------------------------------------------------

/** Only the main window, while it shows a SampConnect page, may talk to the shell. */
const fromApp = (e: IpcMainEvent | Electron.IpcMainInvokeEvent) =>
  !!win &&
  e.sender === win.webContents &&
  isAppUrl(e.senderFrame?.url ?? '', appOrigins()) &&
  e.senderFrame === win.webContents.mainFrame;

function updateBadge() {
  const n = state.unread;
  // macOS dock and Linux launchers (Unity/KDE) take a number.
  if (process.platform !== 'win32') app.setBadgeCount(n);
  if (process.platform === 'darwin') app.dock?.setBadge(n > 0 ? String(n > 99 ? '99+' : n) : '');
  if (process.platform === 'win32' && win)
    win.setOverlayIcon(n > 0 ? badgeImage(n) : null, n > 0 ? `${n} unread` : '');
  tray?.refresh();
}

function notify(n: DesktopNotification) {
  if (!loadConfig().showNotifications || !Notification.isSupported()) return;
  const server = loadConfig().serverUrl;
  const link = server ? resolveAppLink(n.url, server) : null;
  const note = new Notification({
    title: String(n.title).slice(0, 200),
    body: String(n.body ?? '').slice(0, 500),
    silent: n.silent !== false, // the page plays the person's own tone
    icon: appIcon(),
    urgency: n.urgent ? 'critical' : 'normal',
    timeoutType: n.requireInteraction ? 'never' : 'default',
  });
  if (n.tag) {
    notes.get(n.tag)?.close();
    notes.set(n.tag, note);
    note.on('close', () => notes.get(n.tag!) === note && notes.delete(n.tag!));
  }
  note.on('click', () => {
    if (link) void openLink(link);
    else showWindow();
  });
  note.show();
}

function installBridge() {
  ipcMain.on(IPC.info, (e) => {
    e.returnValue = { version: app.getVersion(), platform: process.platform } satisfies DesktopInfo;
  });
  ipcMain.on(IPC.notify, (e, n: DesktopNotification) => {
    if (fromApp(e) && n && typeof n.title === 'string') notify(n);
  });
  ipcMain.on(IPC.closeNotification, (e, tag: unknown) => {
    if (!fromApp(e) || typeof tag !== 'string') return;
    notes.get(tag)?.close();
    notes.delete(tag);
  });
  ipcMain.on(IPC.badge, (e, count: unknown) => {
    if (!fromApp(e) || typeof count !== 'number' || !Number.isFinite(count)) return;
    state.unread = Math.max(0, Math.min(99_999, Math.floor(count)));
    updateBadge();
  });
  ipcMain.on(IPC.muteState, (e, s: MuteState) => {
    if (!fromApp(e) || !s) return;
    state.mute = { until: typeof s.until === 'string' ? s.until : null, forever: !!s.forever };
    tray?.refresh();
  });
  ipcMain.on(IPC.workspace, (e, name: unknown) => {
    if (!fromApp(e)) return;
    state.workspace = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : null;
    tray?.refresh();
  });
  ipcMain.on(IPC.openAck, (e, id: unknown, handled: unknown) => {
    // Each signed-in account answers; only a "handled" counts (the timeout covers the rest).
    if (fromApp(e) && typeof id === 'number' && handled === true) openWaiters.get(id)?.(true);
  });

  // Setup page (local file) → main.
  const fromSetup = (e: Electron.IpcMainInvokeEvent) =>
    !!setupWin && e.sender === setupWin.webContents;
  ipcMain.handle(IPC.setupCurrent, (e) =>
    fromSetup(e) ? { serverUrl: loadConfig().serverUrl, error: setupError } : null,
  );
  ipcMain.handle(IPC.setupCheck, async (e, input: unknown) => {
    if (!fromSetup(e) || typeof input !== 'string') return { ok: false, reason: 'Not allowed.' };
    const r = normalizeServerUrl(input);
    if (!r.ok) return r;
    try {
      const res = await net.fetch(`${r.origin}/api/health/live`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return { ok: false, reason: `The server answered ${res.status}.` };
      return { ok: true, origin: r.origin };
    } catch (err) {
      return { ok: false, reason: `Can't reach ${r.origin}: ${(err as Error).message}` };
    }
  });
  ipcMain.handle(IPC.setupSave, (e, origin: unknown) => {
    if (!fromSetup(e) || typeof origin !== 'string') return false;
    const r = normalizeServerUrl(origin);
    if (!r.ok) return false;
    const changed = r.origin !== loadConfig().serverUrl;
    saveConfig({ serverUrl: r.origin });
    setupWin?.close();
    if (win && changed) void win.loadURL(`${r.origin}/app`);
    else if (win) win.webContents.reload();
    else createWindow(false);
    showWindow();
    return true;
  });
}

function sendMute(choice: MuteChoice) {
  if (!win) return;
  win.webContents.send(IPC.muteRequest, choice);
}

// ---- Setup page ----------------------------------------------------------------------------

let setupError: string | null = null;

function openSetup(error?: string) {
  setupError = error ?? null;
  if (setupWin) {
    setupWin.webContents.reload();
    setupWin.show();
    setupWin.focus();
    return;
  }
  setupWin = new BrowserWindow({
    width: 520,
    height: 600,
    resizable: false,
    maximizable: false,
    title: 'SampConnect',
    icon: appIcon(),
    autoHideMenuBar: true,
    backgroundColor: '#0B1F18',
    show: false,
    webPreferences: securePrefs(join(preloadDir, 'setup.cjs')),
  });
  setupWin.webContents.on('will-navigate', (e) => e.preventDefault());
  setupWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  setupWin.once('ready-to-show', () => setupWin?.show());
  setupWin.on('closed', () => {
    setupWin = null;
  });
  void setupWin.loadFile(join(rendererDir, 'setup.html'));
}

// ---- Menus ---------------------------------------------------------------------------------

function appMenu() {
  const mac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Change server…', click: () => openSetup() },
        { type: 'separator' },
        mac
          ? { role: 'close' }
          : { label: 'Close window', accelerator: 'Ctrl+W', click: () => win?.close() },
        { label: 'Quit SampConnect', accelerator: 'CmdOrCtrl+Q', click: quit },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { label: 'Load latest version', click: () => void loadLatest() },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function quit() {
  quitting = true;
  rememberBounds();
  app.quit();
}

// ---- Start ---------------------------------------------------------------------------------

app.on('before-quit', () => {
  quitting = true;
});
app.on('activate', () => showWindow()); // macOS dock click
app.on('window-all-closed', () => {
  // Stay in the tray; quitting is explicit (tray → Quit, or Cmd/Ctrl+Q).
  if (!tray) app.quit();
});

void app.whenReady().then(async () => {
  lockDown();
  finder = installFind(preloadDir, rendererDir);
  await freshCachesAfterUpgrade();
  installBridge();
  appMenu();
  const cfg = loadConfig();
  setLaunchAtLogin(cfg.launchAtLogin);
  tray = createTray({
    state,
    show: showWindow,
    toggle: () => (win?.isVisible() && win.isFocused() ? win.hide() : showWindow()),
    mute: sendMute,
    canMute: () => !!win && isAppUrl(win.webContents.getURL(), appOrigins()),
    openSetup: () => openSetup(),
    checkUpdates: () => void checkNow(loadConfig()),
    loadLatest: () => void loadLatest(),
    quit,
    getConfig: loadConfig,
    setOption: (patch) => {
      const next = saveConfig(patch);
      if ('launchAtLogin' in patch) setLaunchAtLogin(next.launchAtLogin);
      tray?.refresh();
    },
  });
  if (!cfg.serverUrl) openSetup();
  else createWindow(startedHidden());
  startUpdater(cfg, log);
});
