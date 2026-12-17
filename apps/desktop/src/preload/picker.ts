/** Bridge for the screen picker shown when a call shares the screen. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/ipc';

contextBridge.exposeInMainWorld('picker', {
  sources: () => ipcRenderer.invoke(IPC.pickerSources),
  choose: (id: string | null) => ipcRenderer.send(IPC.pickerChoose, id),
});
