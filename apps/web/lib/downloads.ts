'use client';
/**
 * Downloads with progress (docs/storage.md → "Downloads"). Files up to IN_APP_LIMIT are fetched
 * here so the Downloads tray shows a live percentage, speed and Cancel; bigger files go to the
 * browser's own downloader, which can pause and resume them (the server supports ranges).
 * "Download all" asks the API for one ZIP of the chosen files.
 */
import * as React from 'react';
import { apiRequest } from './api';
import { toApiUrl } from './config';
import { attachmentUrl } from './uploads';

const IN_APP_LIMIT = 300 * 1024 * 1024;

export interface DownloadJob {
  id: string;
  fileName: string;
  total: number;
  loaded: number;
  /** Bytes per second, smoothed. */
  speed: number;
  state: 'running' | 'done' | 'failed' | 'cancelled' | 'browser';
  cancel: () => void;
}

let jobs: DownloadJob[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  jobs = [...jobs];
  for (const l of listeners) l();
};
const patch = (id: string, p: Partial<DownloadJob>) => {
  const j = jobs.find((x) => x.id === id);
  if (j) Object.assign(j, p);
  emit();
};

export function useDownloads(): DownloadJob[] {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => jobs,
    () => jobs,
  );
}

export function clearFinishedDownloads() {
  jobs = jobs.filter((j) => j.state === 'running');
  emit();
}

/** Save a URL through a temporary link (no new tab). */
function saveVia(href: string, fileName: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function withDownloadFlag(url: string) {
  const u = new URL(url, window.location.origin);
  u.searchParams.set('download', '1');
  return u.toString();
}

/** Download one chat file, showing progress in the Downloads tray. */
export async function downloadAttachment(
  a: { attachmentId: string; fileName: string; sizeBytes: number },
  getToken: () => Promise<string | null>,
): Promise<void> {
  const running = jobs.find((j) => j.id === a.attachmentId && j.state === 'running');
  if (running) return;
  jobs = jobs.filter((j) => j.id !== a.attachmentId);
  const ctrl = new AbortController();
  const job: DownloadJob = {
    id: a.attachmentId,
    fileName: a.fileName,
    total: a.sizeBytes,
    loaded: 0,
    speed: 0,
    state: 'running',
    cancel: () => ctrl.abort(),
  };
  jobs.push(job);
  emit();
  let url: string;
  try {
    url = withDownloadFlag(await attachmentUrl(a.attachmentId, getToken));
  } catch {
    return patch(job.id, { state: 'failed' });
  }
  if (a.sizeBytes > IN_APP_LIMIT || typeof ReadableStream === 'undefined') {
    saveVia(url, a.fileName);
    return patch(job.id, { state: 'browser' });
  }
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok || !res.body) throw new Error(String(res.status));
    const total = Number(res.headers.get('content-length')) || a.sizeBytes;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let loaded = 0;
    let lastT = performance.now();
    let lastLoaded = 0;
    let speed = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      const now = performance.now();
      if (now - lastT > 250) {
        const inst = ((loaded - lastLoaded) * 1000) / (now - lastT);
        speed = speed ? speed * 0.6 + inst * 0.4 : inst;
        lastT = now;
        lastLoaded = loaded;
        patch(job.id, { loaded, total, speed });
      }
    }
    const blob = new Blob(parts as BlobPart[], {
      type: res.headers.get('content-type') ?? 'application/octet-stream',
    });
    const href = URL.createObjectURL(blob);
    saveVia(href, a.fileName);
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
    patch(job.id, { loaded: total, total, state: 'done' });
  } catch {
    patch(job.id, { state: ctrl.signal.aborted ? 'cancelled' : 'failed' });
  }
}

/** Download several files as one ZIP, named after the chat or screen. */
export async function downloadAll(
  attachmentIds: string[],
  name: string,
  getToken: () => Promise<string | null>,
): Promise<number> {
  const r = await apiRequest<{ url: string; count: number }>('POST', '/v1/attachments/bundle', {
    token: await getToken(),
    body: { attachmentIds: attachmentIds.slice(0, 200) },
  });
  const u = new URL(toApiUrl(r.url), window.location.origin);
  u.searchParams.set('name', name);
  saveVia(u.toString(), `${name}.zip`);
  return r.count;
}
