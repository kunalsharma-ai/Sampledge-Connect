import { fetch as expoFetch } from 'expo/fetch';
import { Directory, File, Paths, UploadType } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Files you attach are copied into the app's document folder right away, so a message
 * queued offline still has its bytes after the picker's temporary copy is gone or the
 * app restarts.
 */
const folder = () => new Directory(Paths.document, 'outgoing-files');

export async function keepPickedFile(uri: string, fileName: string): Promise<string> {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safe = fileName.replace(/[^\w.\- ]+/g, '_').slice(-80) || 'file';
  const dest = new File(
    dir,
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${safe}`,
  );
  new File(uri).copy(dest);
  return dest.uri;
}

export function deleteLocalFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // already gone
  }
}

/** Copies in the outgoing folder that no message refers to any more. */
export function pruneLocalFiles(live: ReadonlySet<string>): number {
  const dir = folder();
  if (!dir.exists) return 0;
  let removed = 0;
  for (const entry of dir.list()) {
    if (entry instanceof File && !live.has(entry.uri)) {
      deleteLocalFile(entry.uri);
      removed++;
    }
  }
  return removed;
}

/** Streams the file as the raw request body (no multipart), as the upload endpoint expects. */
export async function putFileBytes(
  url: string,
  localUri: string,
  headers: Record<string, string>,
  method: 'PUT' | 'POST' = 'PUT',
): Promise<{ status: number; body: string }> {
  const r = await new File(localUri).upload(url, {
    httpMethod: method,
    uploadType: UploadType.BINARY_CONTENT,
    headers,
  });
  return { status: r.status, body: r.body };
}

/** Size in bytes of a file in app storage (0 if it is gone). */
export async function localFileSize(uri: string): Promise<number> {
  try {
    const f = new File(uri);
    return f.exists ? f.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Downloads a document the API makes (minutes, chat export) into the app's cache folder and
 * returns its address there. Errors come back as the API's own message.
 */
export async function downloadDocument(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
  fileName: string,
): Promise<string> {
  const res = await expoFetch(url, init);
  if (!res.ok) throw Object.assign(new Error(await documentError(res)), { status: res.status });
  return writeCacheFile(fileName, new Uint8Array(await res.arrayBuffer()));
}

/** Keeps bytes made or unpacked here as a file for a moment, to upload or share them. */
export async function writeCacheFile(fileName: string, bytes: Uint8Array): Promise<string> {
  const dir = new Directory(Paths.cache, 'documents');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, fileName.replace(/[\\/:*?"<>|]+/g, ' '));
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  return file.uri;
}

export async function readFileBytes(uri: string): Promise<Uint8Array> {
  return new File(uri).bytes();
}

async function documentError(res: { status: number; text(): Promise<string> }): Promise<string> {
  try {
    const j = JSON.parse(await res.text()) as { error?: { message?: string } };
    if (j.error?.message) return j.error.message;
  } catch {
    // not JSON
  }
  return `Download failed (HTTP ${res.status})`;
}

/** Opens the share sheet for a downloaded document (save to Files, send, open in another app). */
export async function shareDocument(uri: string, mimeType: string, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error('Sharing isn’t available on this device');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: title });
}
