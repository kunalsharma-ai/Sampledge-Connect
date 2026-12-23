/**
 * Bridge for the SampConnect web app (main window only). Exposes a few narrow calls as
 * `window.sampconnectDesktop`; no Node.js or Electron objects reach the page.
 */
import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC,
  type DesktopBridge,
  type DesktopInfo,
  type DesktopNotification,
  type MuteChoice,
  type MuteState,
} from '../shared/ipc';

const info = ipcRenderer.sendSync(IPC.info) as DesktopInfo;

const bridge: DesktopBridge = {
  isDesktop: true,
  info: Object.freeze({ version: String(info.version), platform: String(info.platform) }),
  notify: (n: DesktopNotification) =>
    ipcRenderer.send(IPC.notify, {
      title: String(n.title ?? ''),
      body: n.body == null ? undefined : String(n.body),
      tag: n.tag == null ? undefined : String(n.tag),
      url: n.url == null ? undefined : String(n.url),
      silent: n.silent !== false,
      requireInteraction: !!n.requireInteraction,
      urgent: !!n.urgent,
    }),
  closeNotification: (tag: string) => ipcRenderer.send(IPC.closeNotification, String(tag)),
  setBadge: (count: number) => ipcRenderer.send(IPC.badge, Number(count) || 0),
  setMuteState: (s: MuteState) =>
    ipcRenderer.send(IPC.muteState, {
      until: s.until ? String(s.until) : null,
      forever: !!s.forever,
    }),
  setWorkspace: (name: string | null) =>
    ipcRenderer.send(IPC.workspace, name == null ? null : String(name).slice(0, 120)),
  onMuteRequest: (cb: (choice: MuteChoice) => void) => {
    const fn = (_e: unknown, choice: MuteChoice) => cb(choice);
    ipcRenderer.on(IPC.muteRequest, fn);
    return () => void ipcRenderer.removeListener(IPC.muteRequest, fn);
  },
  onShown: (cb: () => void) => {
    const fn = () => cb();
    ipcRenderer.on(IPC.shown, fn);
    return () => void ipcRenderer.removeListener(IPC.shown, fn);
  },
  onOpen: (cb: (url: string) => boolean) => {
    const fn = (_e: unknown, id: number, url: string) => {
      let handled = false;
      try {
        handled = cb(String(url)) === true;
      } catch {
        handled = false;
      }
      ipcRenderer.send(IPC.openAck, id, handled);
    };
    ipcRenderer.on(IPC.open, fn);
    return () => void ipcRenderer.removeListener(IPC.open, fn);
  },
};

contextBridge.exposeInMainWorld('sampconnectDesktop', bridge);
