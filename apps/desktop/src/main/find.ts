import { ipcMain, WebContentsView, type BrowserWindow } from 'electron';
import { join } from 'node:path';
import { IPC } from '../shared/ipc';

/**
 * Find on page (Ctrl+F / Cmd+F), which a browser gives for free and Electron doesn't: a small
 * bar at the top right of the window (renderer/find.html, its own locked-down view) that drives
 * webContents.findInPage on SampConnect. Enter = next, Shift+Enter = previous, Esc closes.
 */
export function installFind(preloadDir: string, rendererDir: string) {
  let view: WebContentsView | null = null;
  let host: BrowserWindow | null = null;
  let last = '';

  const layout = () => {
    if (!view || !host || host.isDestroyed()) return;
    const w = host.getContentSize()[0] ?? 0;
    view.setBounds({ x: Math.max(0, w - 392), y: 10, width: 380, height: 56 });
  };

  const close = () => {
    if (!view) return;
    view.setVisible(false);
    last = '';
    if (host && !host.isDestroyed()) {
      host.webContents.stopFindInPage('keepSelection');
      host.webContents.focus();
    }
  };

  function attach(win: BrowserWindow) {
    if (view && host === win) return view;
    if (view) view.webContents.close();
    host = win;
    view = new WebContentsView({
      webPreferences: {
        preload: join(preloadDir, 'find.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
      },
    });
    view.setBackgroundColor('#00000000');
    view.setVisible(false);
    void view.webContents.loadFile(join(rendererDir, 'find.html'));
    win.contentView.addChildView(view);
    win.on('resize', layout);
    win.webContents.on('found-in-page', (_e, r) => {
      view?.webContents.send(IPC.findResult, { active: r.activeMatchOrdinal, total: r.matches });
    });
    // A new page has nothing to do with the old search.
    win.webContents.on('did-navigate', close);
    win.on('closed', () => {
      view = null;
      host = null;
    });
    return view;
  }

  ipcMain.on(IPC.findQuery, (e, q: { text?: unknown; forward?: unknown }) => {
    if (!view || e.sender !== view.webContents || !host || host.isDestroyed()) return;
    const text = typeof q?.text === 'string' ? q.text.slice(0, 500) : '';
    if (!text) {
      last = '';
      host.webContents.stopFindInPage('clearSelection');
      view.webContents.send(IPC.findResult, { active: 0, total: 0 });
      return;
    }
    host.webContents.findInPage(text, { forward: q.forward !== false, findNext: text !== last });
    last = text;
  });
  ipcMain.on(IPC.findClose, (e) => {
    if (view && e.sender === view.webContents) close();
  });

  return {
    open(win: BrowserWindow) {
      const v = attach(win);
      layout();
      v.setVisible(true);
      v.webContents.focus();
      v.webContents.send(IPC.findFocus);
    },
    close,
  };
}
