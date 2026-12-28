'use client';
import * as React from 'react';
import {
  isSafetyBlock,
  type SafetyAppealFile,
  type SafetyBlockDetails,
  type SafetyPortal,
} from '@sampledge/contracts';
import { API_URL } from './config';

/**
 * What the server decided about something you wrote, or about your account (docs/safety.md).
 * Every refused request passes here (lib/api.ts and the live connection), and one layer over the
 * whole app shows it: the warning, or the suspension screen.
 */
export type SafetyBlock = SafetyBlockDetails['safety'];
export interface SafetyLock {
  /** Opens the appeal page of this account and nothing else. */
  token: string;
}

const KEY = 'sampconnect.safety.lock';
let block: SafetyBlock | null = null;
let lock: SafetyLock | null = null;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

function readLock(): SafetyLock | null {
  if (!loaded && typeof window !== 'undefined') {
    loaded = true;
    try {
      const token = localStorage.getItem(KEY);
      lock = token ? { token } : null;
      // Another tab was locked, or found out that the account is back.
      window.addEventListener('storage', (e) => {
        if (e.key !== KEY) return;
        lock = e.newValue ? { token: e.newValue } : null;
        emit();
      });
    } catch {
      /* private mode: this tab only */
    }
  }
  return lock;
}

/** Remembered on this device, so the screen is still there after closing the app. */
export function setSafetyLock(token: string | null) {
  readLock();
  if (token === (lock?.token ?? null)) return;
  // The first key keeps working: a second refused request must not restart the page.
  if (token && lock) return;
  lock = token ? { token } : null;
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  emit();
}

export function dismissSafetyBlock() {
  block = null;
  emit();
}

/** Looks at the details of a refused request. `asked`: the person did something just now. */
export function noticeSafety(details: unknown, asked: boolean) {
  if (typeof window === 'undefined') return;
  if (isSafetyBlock(details)) {
    const s = details.safety;
    if (s.kind === 'suspended' && s.appealToken) setSafetyLock(s.appealToken);
    // Older servers send no `kind`; their message is shown where it was typed.
    else if (asked && s.kind) {
      block = s;
      emit();
    }
    return;
  }
  const d = details as { reason?: string; appealToken?: string } | null | undefined;
  if ((d?.reason === 'safety_suspended' || d?.reason === 'account_banned') && d.appealToken)
    setSafetyLock(d.appealToken);
}

export const useSafetyBlock = () =>
  React.useSyncExternalStore(
    subscribe,
    () => block,
    () => null,
  );
export const useSafetyLock = () => React.useSyncExternalStore(subscribe, readLock, () => null);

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

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/safety/portal${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Appeal ${token}` },
    });
  } catch {
    throw new PortalError('Can’t reach SampConnect. Check your connection.', false);
  }
  const json = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
  if (!res.ok)
    throw new PortalError(
      json?.error?.message ?? 'Something went wrong. Please try again.',
      res.status === 401,
    );
  return json as T;
}

export const safetyPortal = {
  open: (token: string) => call<SafetyPortal>(token, ''),
  send: (token: string, message: string, fileIds: string[]) =>
    call<SafetyPortal>(token, '/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message, fileIds }),
    }),
  upload: (token: string, file: File) =>
    call<SafetyAppealFile>(token, `/files?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'content-type': file.type || 'application/octet-stream' },
      body: file,
    }),
  /** Downloads one of your own files again. */
  async file(token: string, f: SafetyAppealFile) {
    const res = await fetch(`${API_URL}/v1/safety/portal/files/${encodeURIComponent(f.fileId)}`, {
      headers: { authorization: `Appeal ${token}` },
    });
    if (!res.ok) throw new PortalError('Couldn’t open the file', false);
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};
