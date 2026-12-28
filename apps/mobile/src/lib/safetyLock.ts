import {
  apiUrl,
  isSafetyBlock,
  type ApiError,
  type SafetyAppealFile,
  type SafetyBlockDetails,
  type SafetyPortal,
} from '@sampledge/contracts';
import { putFileBytes } from '../lib/localFiles';

/**
 * What the server decided about something you wrote, or about your account (docs/safety.md).
 * Every refused request and live-connection answer passes `reportSafety`; components/safety
 * shows it over the whole app: the warning, or the suspension screen.
 */
export type SafetyBlock = SafetyBlockDetails['safety'];
export interface SafetyLock {
  /** The API base the key belongs to. */
  base: string;
  /** Opens the appeal page of this account and nothing else. */
  token: string;
}
interface State {
  block: SafetyBlock | null;
  lock: SafetyLock | null;
}

let state: State = { block: null, lock: null };
let base = '';
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export const safetyStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  /** The server the app talks to, for keys that come over the live connection. */
  server(b: string) {
    base = b;
  },
  setLock: (lock: SafetyLock | null) => set({ lock }),
  dismiss: () => set({ block: null }),
};

/** `asked`: the person did something just now (opening a screen shows no warning). */
export function reportSafety(details: unknown, asked: boolean): void {
  let token: string | undefined;
  if (isSafetyBlock(details)) {
    const s = details.safety;
    if (s.kind === 'suspended') token = s.appealToken;
    // Older servers send no `kind`; their message is shown under the message itself.
    else if (asked && s.kind) set({ block: s });
  } else {
    const d = details as { reason?: string; appealToken?: string } | null | undefined;
    if (d?.reason === 'safety_suspended' || d?.reason === 'account_banned') token = d.appealToken;
  }
  // The first key keeps working: a second refused request must not restart the page.
  if (token && base && !state.lock) set({ lock: { base, token }, block: null });
}

// ─── the appeal page ────────────────────────────────────────────────────────

export class PortalError extends Error {
  constructor(
    message: string,
    /** The key no longer opens anything. */
    readonly gone: boolean,
  ) {
    super(message);
  }
}
const failure = (status: number, json: unknown) =>
  new PortalError(
    (json as { error?: ApiError } | null)?.error?.message ??
      'Something went wrong. Please try again.',
    status === 401,
  );
const offline = () => new PortalError('Can’t reach SampConnect. Check your connection.', false);

async function call<T>(lock: SafetyLock, path: string, body?: unknown): Promise<T> {
  const res = await fetch(apiUrl(lock.base, `/v1/safety/portal${path}`), {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Appeal ${lock.token}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw offline();
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw failure(res.status, json);
  return json as T;
}

export const safetyPortal = {
  open: (lock: SafetyLock) => call<SafetyPortal>(lock, ''),
  send: (lock: SafetyLock, message: string, fileIds: string[]) =>
    call<SafetyPortal>(lock, '/messages', { message, fileIds }),
  async upload(lock: SafetyLock, f: { name: string; type: string; uri: string }) {
    const res = await putFileBytes(
      apiUrl(lock.base, `/v1/safety/portal/files?name=${encodeURIComponent(f.name)}`),
      f.uri,
      { authorization: `Appeal ${lock.token}`, 'content-type': f.type },
      'POST',
    ).catch(() => {
      throw offline();
    });
    let json: unknown = null;
    try {
      json = JSON.parse(res.body);
    } catch {
      /* a gateway page, not the API */
    }
    if (res.status < 200 || res.status >= 300) throw failure(res.status, json);
    return json as SafetyAppealFile;
  },
};
