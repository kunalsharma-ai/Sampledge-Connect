'use client';
import * as React from 'react';
import {
  DEFAULT_FILE_SHARING_POLICY,
  UPLOAD_CHUNK_BYTES,
  fileRejectReason,
  type FileSharingPolicy,
  type Attachment,
  type AttachmentUrl,
  type UploadProgress,
  type UploadTicket,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { API_URL, toApiUrl } from './config';
import { holdAppUpdate } from './app-update';

/**
 * Client-side checks that mirror the server's (docs/file-sharing.md), so the person hears about
 * a file the workspace doesn't allow before a byte is sent.
 */
export function rejectReason(
  file: Pick<File, 'name' | 'size' | 'type'>,
  policy: FileSharingPolicy = DEFAULT_FILE_SHARING_POLICY,
  recording = false,
): string | null {
  return fileRejectReason({ name: file.name, size: file.size, type: file.type, recording }, policy);
}

/** GB above 1000 MB, so a big video reads "1.4 GB". */
export function formatBytesLong(n: number): string {
  return n >= 1000 * 1024 * 1024 ? `${(n / 1024 ** 3).toFixed(2)} GB` : formatBytes(n);
}

export async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  if (!/^image\/(png|jpe?g|gif|webp|avif)$/.test(file.type)) return {};
  try {
    const bmp = await createImageBitmap(file);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close();
    return size;
  } catch {
    return {};
  }
}

export function putBytes(
  url: string,
  file: File,
  token: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', API_URL + url);
    xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let err = { code: 'INTERNAL', message: `Upload failed (HTTP ${xhr.status})` };
      try {
        err = JSON.parse(xhr.responseText).error ?? err;
      } catch {
        /* keep the generic error */
      }
      reject(new ApiFailure(xhr.status, err as ApiFailure['error']));
    };
    xhr.onerror = () =>
      reject(new ApiFailure(0, { code: 'UNAVAILABLE', message: 'Upload interrupted' }));
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

/** Ticket, then raw bytes, then complete. Returns the ready attachment. */
export async function uploadFile(
  file: File,
  conversationId: string,
  getToken: () => Promise<string | null>,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
  extra: { recording?: 'voice' | 'video' | 'screen'; durationMs?: number } = {},
): Promise<Attachment> {
  const token = await getToken();
  if (!token) throw new ApiFailure(401, { code: 'UNAUTHENTICATED', message: 'Sign in again' });
  const ticket = await apiRequest<UploadTicket>('POST', '/v1/uploads', {
    token,
    body: {
      conversationId,
      fileName: file.name,
      mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
      sizeBytes: file.size,
      ...(await imageSize(file)),
      ...(extra.recording ? { recording: extra.recording } : {}),
      ...(extra.durationMs ? { durationMs: Math.round(extra.durationMs) } : {}),
    },
  });
  await putBytes(ticket.uploadUrl, file, token, onProgress, signal);
  return apiRequest<Attachment>('POST', `/v1/uploads/${ticket.uploadId}/complete`, {
    token: (await getToken()) ?? token,
  });
}

/** What a resumable upload is doing right now (docs/file-sharing.md). */
export type UploadPhase = 'uploading' | 'paused' | 'offline' | 'retrying' | 'finishing';

export interface UploadHandle {
  /** Stops sending after the current piece is cut off; `resume` carries on from there. */
  pause(): void;
  resume(): void;
  /** Stops for good; the promise rejects with an AbortError. */
  cancel(): void;
  readonly promise: Promise<Attachment>;
}

function putPiece(
  path: string,
  blob: Blob,
  start: number,
  total: number,
  token: string,
  onProgress: (loaded: number) => void,
  register: (xhr: XMLHttpRequest) => void,
): Promise<UploadProgress> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    register(xhr);
    xhr.open('PUT', API_URL + path);
    xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.setRequestHeader('content-range', `bytes ${start}-${start + blob.size - 1}/${total}`);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as UploadProgress);
      const err = (body as { error?: ApiFailure['error'] } | null)?.error ?? {
        code: 'INTERNAL',
        message: `Upload failed (HTTP ${xhr.status})`,
      };
      reject(new ApiFailure(xhr.status, err as ApiFailure['error']));
    };
    xhr.onerror = () =>
      reject(new ApiFailure(0, { code: 'UNAVAILABLE', message: 'Upload interrupted' }));
    xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
    xhr.send(blob);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends a file in pieces (UPLOAD_CHUNK_BYTES), so it can be paused, resumed and cancelled, and a
 * dropped connection carries on from the last piece instead of starting again. Waits while the
 * device is offline. Pieces are read straight from the file (`slice`), so nothing big is held in
 * memory and the chat stays responsive. `resumeUploadId` continues an earlier attempt (Retry).
 */
let uploadSeq = 0;

export function startUpload(
  file: File,
  conversationId: string,
  getToken: () => Promise<string | null>,
  opts: {
    onProgress: (sent: number, total: number) => void;
    onPhase: (p: UploadPhase) => void;
    onTicket?: (uploadId: string) => void;
    resumeUploadId?: string | null;
    extra?: { recording?: 'voice' | 'video' | 'screen'; durationMs?: number };
    /** Into the Vault instead of a chat (docs/vault.md); `conversationId` is then not used. */
    vault?: { folderId: string | null };
  },
): UploadHandle {
  let paused = false;
  let cancelled = false;
  let xhr: XMLHttpRequest | null = null;
  let wake: (() => void) | null = null;
  const waitForResume = () =>
    new Promise<void>((r) => {
      wake = r;
    });
  const token = async () => {
    const t = await getToken();
    if (!t) throw new ApiFailure(401, { code: 'UNAUTHENTICATED', message: 'Sign in again' });
    return t;
  };
  const abortError = () => new DOMException('aborted', 'AbortError');

  const run = async (): Promise<Attachment> => {
    let uploadId = opts.resumeUploadId ?? null;
    let path = uploadId ? `/v1/uploads/${uploadId}/content` : null;
    let offset = 0;
    if (uploadId) {
      try {
        const p = await apiRequest<UploadProgress>('GET', `/v1/uploads/${uploadId}`, {
          token: await token(),
        });
        offset = p.received;
      } catch {
        uploadId = null; // expired or gone: start again
        path = null;
      }
    }
    if (!uploadId) {
      const ticket = await apiRequest<UploadTicket>(
        'POST',
        opts.vault ? '/v1/vault/uploads' : '/v1/uploads',
        {
          token: await token(),
          body: {
            ...(opts.vault ? { folderId: opts.vault.folderId } : { conversationId }),
            fileName: file.name,
            mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
            sizeBytes: file.size,
            ...(await imageSize(file)),
            ...(opts.extra?.recording ? { recording: opts.extra.recording } : {}),
            ...(opts.extra?.durationMs ? { durationMs: Math.round(opts.extra.durationMs) } : {}),
          },
        },
      );
      uploadId = ticket.uploadId;
      path = ticket.uploadUrl;
      opts.onTicket?.(uploadId);
    }
    let failures = 0;
    opts.onProgress(offset, file.size);
    while (offset < file.size) {
      if (cancelled) throw abortError();
      if (paused) {
        opts.onPhase('paused');
        await waitForResume();
        continue;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        opts.onPhase('offline');
        await new Promise<void>((r) => {
          const done = () => {
            window.removeEventListener('online', done);
            r();
          };
          window.addEventListener('online', done);
          wake = done;
        });
        continue;
      }
      opts.onPhase(failures ? 'retrying' : 'uploading');
      const piece = file.slice(offset, Math.min(file.size, offset + UPLOAD_CHUNK_BYTES));
      const at = offset;
      try {
        const r = await putPiece(
          path!,
          piece,
          at,
          file.size,
          await token(),
          (n) => opts.onProgress(at + n, file.size),
          (x) => (xhr = x),
        );
        offset = r.received;
        failures = 0;
        opts.onProgress(offset, file.size);
      } catch (e) {
        xhr = null;
        if (cancelled) throw abortError();
        if (paused) continue; // pause cut the piece off; it is sent again on resume
        if (e instanceof ApiFailure && e.status === 409) {
          // The server has a different amount (a retry raced): ask and carry on from there.
          const p = await apiRequest<UploadProgress>('GET', `/v1/uploads/${uploadId}`, {
            token: await token(),
          }).catch(() => null);
          if (!p) throw e;
          offset = p.received;
          continue;
        }
        if (e instanceof ApiFailure && e.transient && failures < 6) {
          failures++;
          opts.onPhase('retrying');
          await sleep(Math.min(15_000, 800 * 2 ** failures));
          continue;
        }
        throw e;
      }
    }
    opts.onPhase('finishing');
    return apiRequest<Attachment>(
      'POST',
      `/v1/${opts.vault ? 'vault/' : ''}uploads/${uploadId}/complete`,
      { token: await token() },
    );
  };

  // A new web build waits until the upload is done (lib/app-update.ts).
  const holdKey = `upload:${++uploadSeq}`;
  holdAppUpdate(holdKey, true);
  const promise = run().finally(() => holdAppUpdate(holdKey, false));
  return {
    promise,
    pause() {
      if (paused || cancelled) return;
      paused = true;
      xhr?.abort();
    },
    resume() {
      if (!paused) return;
      paused = false;
      const w = wake;
      wake = null;
      w?.();
    },
    cancel() {
      cancelled = true;
      xhr?.abort();
      const w = wake;
      wake = null;
      w?.();
    },
  };
}

/** Shares a file that is already in another chat into this one (drag between chats). */
export function shareAttachment(
  attachmentId: string,
  conversationId: string,
  getToken: () => Promise<string | null>,
  fromVault = false,
): Promise<Attachment> {
  const path = fromVault ? '/v1/vault/files' : '/v1/attachments';
  return getToken().then((token) =>
    apiRequest<Attachment>('POST', `${path}/${attachmentId}/share`, {
      token,
      body: { conversationId },
    }),
  );
}

/** MIME type carried when a file is dragged out of a SampConnect chat or the Vault. */
export const SAMPCONNECT_FILE_DRAG = 'application/x-sampconnect-file';
export interface DraggedFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Shared from the Vault (docs/vault.md). */
  fromVault?: boolean;
}

const urlCache = new Map<string, { url: string; expires: number }>();
const inflight = new Map<string, Promise<string>>();

/** Signed download URL for an attachment, cached until shortly before it expires. */
export async function attachmentUrl(
  attachmentId: string,
  getToken: () => Promise<string | null>,
): Promise<string> {
  const hit = urlCache.get(attachmentId);
  if (hit && hit.expires - Date.now() > 60_000) return hit.url;
  let p = inflight.get(attachmentId);
  if (!p) {
    p = new Promise<string>((resolve, reject) => {
      queue.set(attachmentId, { resolve, reject });
      queueToken = getToken;
      if (!queueTimer) queueTimer = setTimeout(flushQueue, 12);
    }).finally(() => inflight.delete(attachmentId));
    inflight.set(attachmentId, p);
  }
  return p;
}

/** Links asked for within a few milliseconds (a chat full of photos) go in one request. */
const queue = new Map<string, { resolve: (u: string) => void; reject: (e: unknown) => void }>();
let queueTimer: ReturnType<typeof setTimeout> | null = null;
let queueToken: () => Promise<string | null> = async () => null;
const remember = (id: string, r: AttachmentUrl) => {
  // Absolute when the API has PUBLIC_API_URL configured, otherwise a path on the API.
  const url = toApiUrl(r.url);
  urlCache.set(id, { url, expires: Date.parse(r.expiresAt) });
  return url;
};
const single = async (id: string, getToken: () => Promise<string | null>) =>
  remember(
    id,
    await apiRequest<AttachmentUrl>('GET', `/v1/attachments/${id}/url`, {
      token: await getToken(),
    }),
  );
async function flushQueue() {
  queueTimer = null;
  const batch = new Map(queue);
  queue.clear();
  const getToken = queueToken;
  const ids = [...batch.keys()];
  if (ids.length === 1) {
    const [id, w] = [ids[0]!, batch.get(ids[0]!)!];
    return single(id, getToken).then(w.resolve, w.reject);
  }
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    try {
      const r = await apiRequest<{ items: (AttachmentUrl & { attachmentId: string })[] }>(
        'POST',
        '/v1/attachments/urls',
        { token: await getToken(), body: { attachmentIds: chunk } },
      );
      const got = new Map(r.items.map((x) => [x.attachmentId, x]));
      for (const id of chunk) {
        const w = batch.get(id)!;
        const hit = got.get(id);
        // Left out (not ready, deleted, no access): the single request gives the real reason.
        if (hit) w.resolve(remember(id, hit));
        else single(id, getToken).then(w.resolve, w.reject);
      }
    } catch {
      // An older server without the batch route: one by one.
      for (const id of chunk)
        single(id, getToken).then(batch.get(id)!.resolve, batch.get(id)!.reject);
    }
  }
}

export function useAttachmentUrl(
  attachmentId: string | null,
  getToken: () => Promise<string | null>,
): { url: string | null; error: boolean } {
  const [state, setState] = React.useState<{ url: string | null; error: boolean }>({
    url: null,
    error: false,
  });
  React.useEffect(() => {
    if (!attachmentId) return;
    let live = true;
    attachmentUrl(attachmentId, getToken).then(
      (url) => live && setState({ url, error: false }),
      () => live && setState({ url: null, error: true }),
    );
    return () => {
      live = false;
    };
  }, [attachmentId, getToken]);
  return state;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
