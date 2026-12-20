/** Bridge for the find-on-page bar (renderer/find.html). */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';

contextBridge.exposeInMainWorld('finder', {
  find: (text: string, forward: boolean) => ipcRenderer.send(IPC.findQuery, { text, forward }),
  close: () => ipcRenderer.send(IPC.findClose),
  onResult: (cb: (r: { active: number; total: number }) => void) =>
    void ipcRenderer.on(IPC.findResult, (_e, r) => cb(r)),
  onFocus: (cb: () => void) => void ipcRenderer.on(IPC.findFocus, () => cb()),
});
