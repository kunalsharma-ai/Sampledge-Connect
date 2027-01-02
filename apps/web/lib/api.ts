import { absentInConnect } from './connect-mode';
import {
  TWO_STEP_REQUIRED,
  closedBySwitch,
  isMaintenanceError,
  isPlanLockedError,
  isPlanBlock,
  type ApiError,
} from '@sampledge/contracts';

/**
 * Fired on window when the server refuses something because of the person's plan
 * (docs/entitlements.md); the upgrade prompt listens for it. `detail` is the ApiError.
 */
export const PLAN_BLOCK_EVENT = 'sampconnect:plan-block';
import { API_URL } from './config';
import { noticeSafety } from './safety-lock';
import {
  askSecurity,
  securityFinished,
  securityNoticeOf,
  showSecurityNotice,
} from './security-gate';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
    /** The request was cut off waiting for an answer. */
    readonly timedOut = false,
  ) {
    super(error.message);
  }
  /** The server said this sign-in or session is not valid (not a network or server problem). */
  get isAuth(): boolean {
    return this.status === 401;
  }
  /** Worth trying again later: no answer, a timeout, rate limiting or a server/gateway error. */
  get transient(): boolean {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

/** Requests that get no answer in this long fail as "taking too long" instead of hanging. */
const TIMEOUT_MS = 30_000;

/**
 * Identical GETs already on their way (same path, same sign-in). Both accounts stay mounted and
 * several screens read the same settings, so one change used to send the same GET up to eight
 * times at once; now they share one request. Each caller gets its own copy of the answer.
 */
const inFlight = new Map<string, Promise<unknown>>();

/**
 * JSON request. A network failure surfaces as UNAVAILABLE so screens can show their offline state.
 * `quiet`: the app asks by itself, so nobody is told that it isn't in their plan.
 */
export function apiRequest<T>(
  method: string,
  path: string,
  opts: {
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
    keepalive?: boolean;
    quiet?: boolean;
  } = {},
): Promise<T> {
  if (method !== 'GET' || opts.body !== undefined) return send<T>(method, path, opts);
  const key = `${opts.token ?? ''} ${path}`;
  let shared = inFlight.get(key) as Promise<T> | undefined;
  if (!shared) {
    shared = send<T>(method, path, opts).finally(() => inFlight.delete(key));
    inFlight.set(key, shared);
  }
  return shared.then((v) => (v === undefined || v === null ? v : structuredClone(v)));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** How long a screen waits for a file's security check before it says "try again later". */
const SCAN_PATIENCE_MS = 10 * 60_000;

/**
 * One request, and the questions of the security gate around it (docs/security.md), so every
 * screen that sends something has them: a mild warning is asked here and the request repeated
 * when the person agrees; an unfinished file check is waited for.
 */
async function send<T>(
  method: string,
  path: string,
  opts: {
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
    keepalive?: boolean;
    quiet?: boolean;
  },
): Promise<T> {
  if (absentInConnect(method, path))
    throw new ApiFailure(404, {
      code: 'NOT_FOUND',
      message: 'This is not part of SampConnect here.',
    });
  const since = Date.now();
  let waitingFor: string | null = null;
  try {
    for (;;) {
      try {
        return await sendOnce<T>(method, path, opts);
      } catch (e) {
        const notice = e instanceof ApiFailure ? securityNoticeOf(e.error.details) : null;
        if (!notice || method === 'GET' || typeof window === 'undefined') throw e;
        if (notice.level === 'pending') {
          if (Date.now() - since > SCAN_PATIENCE_MS) throw e;
          if (!waitingFor) showSecurityNotice(notice);
          waitingFor = notice.item;
          await wait((e as ApiFailure).error.retryAfterMs ?? 5000);
        } else if (notice.ackToken) {
          if (!(await askSecurity(notice))) throw e;
          await sendOnce('POST', '/v1/security/acknowledge', {
            token: opts.token,
            body: { token: notice.ackToken },
          });
        } else {
          showSecurityNotice(notice);
          throw e;
        }
      }
    }
  } finally {
    if (waitingFor) securityFinished(waitingFor);
  }
}

async function sendOnce<T>(
  method: string,
  path: string,
  opts: {
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
    keepalive?: boolean;
    quiet?: boolean;
  },
): Promise<T> {
  let res: Response;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS);
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      ...(opts.keepalive ? { keepalive: true } : {}),
      signal: ctrl.signal,
    });
  } catch {
    clearTimeout(timer);
    const timedOut = ctrl.signal.aborted;
    throw new ApiFailure(
      0,
      {
        code: 'UNAVAILABLE',
        message: timedOut
          ? 'SampConnect is taking too long to answer. Please try again.'
          : "Can't reach SampConnect. Check your connection.",
      },
      timedOut,
    );
  }
  let text = '';
  try {
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }
  let json: { error?: ApiError } | undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // A proxy or gateway page (HTML) instead of the API's JSON: report the status, not a crash.
    json = undefined;
  }
  if (!res.ok) {
    // Blocked words, or a suspended account (docs/safety.md): one layer over the app shows it.
    noticeSafety(json?.error?.details, method !== 'GET');
    // Only for something the person did: a screen that loads something switched off says so itself.
    if (
      method !== 'GET' &&
      !opts.quiet &&
      json?.error &&
      isPlanBlock(json.error.details) &&
      typeof window !== 'undefined'
    )
      window.dispatchEvent(new CustomEvent(PLAN_BLOCK_EVENT, { detail: json.error }));
    // The workspace's two-step rule (docs/sign-in.md): the app shows the set-up.
    if (
      json?.error &&
      (json.error.details as { reason?: string } | undefined)?.reason === TWO_STEP_REQUIRED &&
      typeof window !== 'undefined'
    )
      window.dispatchEvent(new CustomEvent(TWO_STEP_REQUIRED_EVENT));
    // The organization's plan ended (docs/plan-expiry.md): the app shows the expired card.
    if (isPlanLockedError(json?.error) && typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent(PLAN_LOCKED_EVENT));
    // Maintenance began (docs/maintenance.md): the app says so.
    if (isMaintenanceError(json?.error) && typeof window !== 'undefined')
      window.dispatchEvent(new CustomEvent(MAINTENANCE_EVENT));
    // Switched off in the Master Console (docs/master-console.md → Switches): the workspace closes.
    if (json?.error && closedBySwitch(json.error.details)) noticeClosed(json.error.message);
    // Storage full (docs/storage-quotas.md): the app offers Manage storage.
    if (
      json?.error &&
      (json.error.details as { reason?: string } | undefined)?.reason === 'storage' &&
      typeof window !== 'undefined'
    )
      window.dispatchEvent(new CustomEvent(STORAGE_FULL_EVENT, { detail: json.error }));
    throw new ApiFailure(
      res.status,
      json?.error ?? {
        code:
          res.status >= 500 ? 'UNAVAILABLE' : res.status === 401 ? 'UNAUTHENTICATED' : 'INTERNAL',
        message: `HTTP ${res.status}`,
      },
    );
  }
  return json as T;
}

/** POST a caption clip (raw audio) and return the recognized text. */
/** Fired when an upload is refused because storage is full. */
export const STORAGE_FULL_EVENT = 'sc:storage-full';
/** Fired when the server refuses a request until two-step verification is set up. */
export const TWO_STEP_REQUIRED_EVENT = 'sc:two-step-required';
/** Fired when the server refuses something because the organization's plan ended. */
export const PLAN_LOCKED_EVENT = 'sc:plan-locked';
/** Fired when the server refuses a request because of maintenance. */
export const MAINTENANCE_EVENT = 'sc:maintenance';
/** Fired when SampConnect was switched off for this person; `detail` is what to tell them. */
export const CLOSED_EVENT = 'sc:closed';
export function noticeClosed(message: string) {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(CLOSED_EVENT, { detail: message }));
}
/** Asks the workspace to open a section (e.g. Manage storage from Settings). */
export const OPEN_MODULE_EVENT = 'sc:open-module';
/** Asks the workspace to open an event in My Calendar (its id). */
export const OPEN_ACHIEVEMENT_EVENT = 'sc:open-achievement';
export const OPEN_CALENDAR_EVENT = 'sc:open-calendar-event';

export async function postCaptionClip(path: string, clip: Blob, token?: string | null) {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: 'POST',
      headers: {
        'content-type': clip.type || 'audio/webm',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: clip,
    });
  } catch {
    throw new Error("Can't reach SampConnect for captions.");
  }
  const json = (await res.json().catch(() => null)) as {
    text?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok) throw new Error(json?.error?.message ?? `Captions failed (HTTP ${res.status})`);
  return json?.text ?? '';
}

/** PUT/POST a raw binary body (an image) and return the JSON answer, failing with ApiFailure. */
export async function apiUpload<T>(
  method: 'PUT' | 'POST',
  path: string,
  body: Blob,
  token?: string | null,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'content-type': body.type || 'application/octet-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body,
    });
  } catch {
    throw new ApiFailure(0, {
      code: 'UNAVAILABLE',
      message: "Can't reach SampConnect. Check your connection.",
    });
  }
  const json = (await res.json().catch(() => undefined)) as { error?: ApiError } | undefined;
  if (!res.ok)
    throw new ApiFailure(
      res.status,
      json?.error ?? { code: 'INTERNAL', message: `Upload failed (HTTP ${res.status})` },
    );
  return json as T;
}
