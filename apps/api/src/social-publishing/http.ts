import { Readable } from 'node:stream';
import { randomBytes } from 'node:crypto';

/**
 * Small HTTP helpers for the platform adapters (docs/social-publishing.md). Media is never
 * read whole into memory: uploads stream from storage, and chunked uploads read one chunk
 * (a few MB) at a time.
 */

export class PublishError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** A later retry can help (network, rate limit, platform hiccup). */
    readonly retryable = false,
    /** The account must be connected again (token revoked/expired, permission removed). */
    readonly reconnect = false,
  ) {
    super(message);
  }
}

export type FetchLike = typeof fetch;

const TIMEOUT_MS = 60_000;

export interface CallOptions {
  method?: string;
  headers?: Record<string, string>;
  /** JSON body. */
  json?: unknown;
  /** Form body (application/x-www-form-urlencoded). */
  form?: Record<string, string | undefined>;
  /** Raw body: a buffer or a stream (sent with `duplex: 'half'`). */
  body?: Buffer | Readable | string;
  bearer?: string;
  timeoutMs?: number;
  /** What the platform is called in error messages. */
  platform: string;
}

/** Calls a platform API and returns parsed JSON (or text), mapping errors to plain words. */
export async function call<T = Record<string, unknown>>(
  fetcher: FetchLike,
  url: string,
  o: CallOptions,
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json', ...o.headers };
  let body: NonNullable<RequestInit['body']> | undefined;
  if (o.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(o.json);
  } else if (o.form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(
      Object.entries(o.form).filter((e): e is [string, string] => e[1] !== undefined),
    ).toString();
  } else if (o.body instanceof Readable) {
    body = Readable.toWeb(o.body) as unknown as NonNullable<RequestInit['body']>;
  } else if (o.body !== undefined) {
    body = o.body as NonNullable<RequestInit['body']>;
  }
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  let res: Response;
  try {
    res = await fetcher(url, {
      method: o.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
      signal: AbortSignal.timeout(o.timeoutMs ?? TIMEOUT_MS),
      ...(o.body instanceof Readable ? { duplex: 'half' } : {}),
    } as RequestInit);
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    if (e.name === 'TimeoutError')
      throw new PublishError('timeout', `${o.platform} took too long to answer`, true);
    throw new PublishError(
      'network',
      `Couldn’t reach ${o.platform} (${e.cause?.code ?? e.message})`,
      true,
    );
  }
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* keep text */
  }
  if (!res.ok) throw httpError(o.platform, res.status, data, res.headers);
  return data as T;
}

/** Turns a platform error into a PublishError with a message a person can act on. */
export function httpError(
  platform: string,
  status: number,
  data: unknown,
  headers?: Headers,
): PublishError {
  const msg = platformMessage(data);
  if (status === 401)
    return new PublishError(
      'unauthorized',
      `${platform} no longer accepts this connection${msg ? ` (${msg})` : ''}. Reconnect the account.`,
      false,
      true,
    );
  if (status === 403)
    return new PublishError(
      'forbidden',
      `${platform} refused: ${msg || 'the app or account doesn’t have permission to post'}`,
    );
  if (status === 429) {
    const after = Number(headers?.get('retry-after') ?? 0);
    return new PublishError(
      'rate_limited',
      `${platform} limit reached${msg ? ` (${msg})` : ''}; trying again ${after ? `in ${Math.ceil(after / 60)} min` : 'later'}`,
      true,
    );
  }
  if (status >= 500)
    return new PublishError('platform_error', `${platform} had a problem (${status})`, true);
  return new PublishError('rejected', `${platform}: ${msg || `request refused (${status})`}`);
}

function platformMessage(data: unknown): string {
  if (!data) return '';
  if (typeof data === 'string') return data.slice(0, 300);
  const d = data as Record<string, unknown>;
  const pick = (v: unknown): string | null => {
    if (!v) return null;
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return pick(v[0]);
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return (
        pick(o.message) ??
        pick(o.error_user_msg) ??
        pick(o.detail) ??
        pick(o.description) ??
        pick(o.error_description) ??
        pick(o.title) ??
        null
      );
    }
    return null;
  };
  return (
    pick(d.error) ??
    pick(d.errors) ??
    pick(d.message) ??
    pick(d.detail) ??
    pick(d.description) ??
    pick(d.error_description) ??
    ''
  ).slice(0, 300);
}

/** A media file the adapters can read: streamed, ranged or as a public link. */
export interface MediaHandle {
  attachmentId: string;
  mimeType: string;
  size: number;
  fileName: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  open(range?: { start: number; end: number }): Readable;
  /** A signed public https link (Instagram and Threads download from it). */
  publicUrl(): Promise<string>;
}

/** Reads a whole small file (photos for Bluesky/Pinterest; bounded by the platform limit). */
export async function readSmall(m: MediaHandle, maxBytes = 25 * 1024 * 1024): Promise<Buffer> {
  if (m.size > maxBytes) throw new PublishError('too_large', `${m.fileName} is too large`);
  const parts: Buffer[] = [];
  for await (const c of m.open()) parts.push(Buffer.from(c as Buffer));
  return Buffer.concat(parts);
}

/** Reads bytes [start, end] (inclusive) of a file: one chunk of a chunked upload. */
export async function readRange(m: MediaHandle, start: number, end: number): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const c of m.open({ start, end })) parts.push(Buffer.from(c as Buffer));
  return Buffer.concat(parts);
}

export interface MultipartPart {
  name: string;
  value?: string;
  file?: { media: MediaHandle; fileName?: string };
  /** A small in-memory file (JSON blobs, thumbnails). */
  buffer?: { data: Buffer; fileName: string; contentType: string };
}

/**
 * A streamed multipart/form-data body with an exact Content-Length (some APIs refuse chunked
 * uploads). Files are piped from storage one after another; nothing is buffered whole.
 */
export function multipart(parts: MultipartPart[]): {
  body: Readable;
  headers: Record<string, string>;
} {
  const boundary = `----sampconnect${randomBytes(12).toString('hex')}`;
  const head = (p: MultipartPart) => {
    const fname = p.file
      ? (p.file.fileName ?? p.file.media.fileName)
      : p.buffer
        ? p.buffer.fileName
        : null;
    const type = p.file ? p.file.media.mimeType : p.buffer?.contentType;
    return Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"${
        fname ? `; filename="${fname.replace(/["\r\n]/g, '_')}"` : ''
      }\r\n${type ? `Content-Type: ${type}\r\n` : ''}\r\n`,
    );
  };
  const tail = Buffer.from(`--${boundary}--\r\n`);
  const crlf = Buffer.from('\r\n');
  let length = tail.length;
  for (const p of parts) {
    length += head(p).length + crlf.length;
    if (p.file) length += p.file.media.size;
    else if (p.buffer) length += p.buffer.data.length;
    else length += Buffer.byteLength(p.value ?? '');
  }
  async function* gen() {
    for (const p of parts) {
      yield head(p);
      if (p.file) {
        for await (const c of p.file.media.open()) yield c as Buffer;
      } else if (p.buffer) yield p.buffer.data;
      else yield Buffer.from(p.value ?? '');
      yield crlf;
    }
    yield tail;
  }
  return {
    body: Readable.from(gen()),
    headers: {
      'content-type': `multipart/form-data; boundary=${boundary}`,
      'content-length': String(length),
    },
  };
}

/** Hashtags as "#one #two" (no spaces inside a tag). */
export function hashtagLine(tags: string[]): string {
  return tags
    .map((t) => t.trim().replace(/^#*/, '').replace(/\s+/g, ''))
    .filter(Boolean)
    .map((t) => `#${t}`)
    .join(' ');
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
