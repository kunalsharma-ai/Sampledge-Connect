import { BrowserWindow, desktopCapturer, ipcMain, type Session } from 'electron';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';
import { isAppUrl } from './urls';

/**
 * Screen sharing in calls (docs/calls.md → Share screen). Browsers show their own picker for
 * getDisplayMedia; Electron leaves that to the app, so we show a small picker of screens and
 * windows. "Share sound" uses system audio loopback, which only Windows supports; on macOS
 * and Linux the share has no computer sound (the call's own audio is unaffected).
 */
export function installScreenShare(
  ses: Session,
  parent: () => BrowserWindow | null,
  origins: () => string[],
  preloadDir: string,
  rendererDir: string,
): void {
  ses.setDisplayMediaRequestHandler(
    async (request, callback) => {
      if (!isAppUrl(request.securityOrigin ?? request.frame?.url ?? '', origins())) {
        callback({});
        return;
      }
      const id = await pick(parent(), preloadDir, rendererDir);
      if (!id) {
        callback({});
        return;
      }
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const video = sources.find((s) => s.id === id);
      if (!video) {
        callback({});
        return;
      }
      callback({
        video,
        ...(request.audioRequested && process.platform === 'win32' ? { audio: 'loopback' } : {}),
      });
    },
    // macOS 15+ has a system picker (with per-app audio); elsewhere this falls back to ours.
    { useSystemPicker: process.platform === 'darwin' },
  );
}

function pick(
  parent: BrowserWindow | null,
  preloadDir: string,
  rendererDir: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 720,
      height: 520,
      ...(parent ? { parent, modal: true } : {}),
      title: 'Share your screen',
      resizable: false,
      minimizable: false,
      maximizable: false,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: join(preloadDir, 'picker.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    let done = false;
    const finish = (id: string | null) => {
      if (done) return;
      done = true;
      ipcMain.removeHandler(IPC.pickerSources);
      ipcMain.removeAllListeners(IPC.pickerChoose);
      resolve(id);
      if (!win.isDestroyed()) win.close();
    };
    ipcMain.handle(IPC.pickerSources, async (e) => {
      if (e.sender !== win.webContents) return [];
      const list = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 200 },
        fetchWindowIcons: false,
      });
      return list.map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.id.startsWith('screen:') ? 'screen' : 'window',
        thumbnail: s.thumbnail.toDataURL(),
      }));
    });
    ipcMain.on(IPC.pickerChoose, (e, id: unknown) => {
      if (e.sender !== win.webContents) return;
      finish(typeof id === 'string' ? id : null);
    });
    win.on('closed', () => finish(null));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    void win.loadFile(join(rendererDir, 'picker.html'));
    win.once('ready-to-show', () => win.show());
  });
}
