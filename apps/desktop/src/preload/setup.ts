/** Bridge for the local "Connect to your server" page. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';

contextBridge.exposeInMainWorld('setup', {
  current: () => ipcRenderer.invoke(IPC.setupCurrent),
  check: (url: string) => ipcRenderer.invoke(IPC.setupCheck, String(url)),
  save: (origin: string) => ipcRenderer.invoke(IPC.setupSave, String(origin)),
});
