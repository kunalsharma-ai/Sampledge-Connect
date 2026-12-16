/**
 * Phone downloads with progress, pause and resume (docs/storage.md → "Downloads").
 * A file is saved once under the app's cache, so opening it again is instant and works offline;
 * then the system sheet opens it (Files, Drive, WhatsApp, any viewer).
 * The web build of the phone app keeps opening files in a new tab.
 */
import { Directory, File, Paths } from 'expo-file-system';
import type { DownloadTask } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export interface PhoneDownload {
  id: string;
  loaded: number;
  total: number;
  state: 'running' | 'paused' | 'done' | 'failed';
}

const state = new Map<string, PhoneDownload>();
const tasks = new Map<string, DownloadTask>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, PhoneDownload> = new Map();
const emit = () => {
  snapshot = new Map(state);
  for (const l of listeners) l();
};
const set = (id: string, p: Partial<PhoneDownload>) => {
  const prev = state.get(id) ?? { id, loaded: 0, total: 0, state: 'running' as const };
  state.set(id, { ...prev, ...p });
  emit();
};

export function usePhoneDownload(id: string | null): PhoneDownload | undefined {
  const all = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
  return id ? all.get(id) : undefined;
}

const safeName = (n: string) => n.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120) || 'file';

function target(id: string, fileName: string) {
  const dir = new Directory(Paths.cache, 'downloads', id);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return new File(dir, safeName(fileName));
}

async function openSaved(file: File, mimeType: string) {
  if (await Sharing.isAvailableAsync())
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: file.name });
}

/**
 * Tap on a file: download it with progress (or open the saved copy), tap again while it runs
 * to pause, and again to resume where it stopped.
 */
export async function tapFile(
  a: { attachmentId: string; fileName: string; mimeType: string; sizeBytes: number },
  getUrl: (id: string) => Promise<string>,
  openInBrowser: (url: string) => void,
): Promise<void> {
  const id = a.attachmentId;
  if (Platform.OS === 'web') return openInBrowser(await getUrl(id));
  const file = target(id, a.fileName);
  const current = state.get(id);
  const task = tasks.get(id);
  if (task && current?.state === 'running') {
    await task.pauseAsync().catch(() => undefined);
    return set(id, { state: 'paused' });
  }
  if (file.exists && file.size === a.sizeBytes) {
    set(id, { state: 'done', loaded: a.sizeBytes, total: a.sizeBytes });
    return openSaved(file, a.mimeType);
  }
  try {
    let done: File | null;
    if (task && current?.state === 'paused') {
      set(id, { state: 'running' });
      done = await task.resumeAsync();
    } else {
      if (file.exists) file.delete();
      const url = await getUrl(id);
      const t = File.createDownloadTask(url, file, {
        onProgress: ({ bytesWritten, totalBytes }) =>
          set(id, { loaded: bytesWritten, total: totalBytes || a.sizeBytes }),
      });
      tasks.set(id, t);
      set(id, { state: 'running', loaded: 0, total: a.sizeBytes });
      done = await t.downloadAsync();
    }
    if (!done) return; // paused or cancelled
    tasks.delete(id);
    set(id, { state: 'done', loaded: a.sizeBytes, total: a.sizeBytes });
    await openSaved(done, a.mimeType);
  } catch {
    if (state.get(id)?.state !== 'paused') set(id, { state: 'failed' });
  }
}
