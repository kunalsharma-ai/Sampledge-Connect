'use client';
import { CLIENT_ERROR_REPORTS_PER_LOAD, type ClientErrorReport } from '@sampledge/contracts';
import { API_URL } from './config';

/**
 * Screen errors go to the server so they show up in monitoring (docs/monitoring.md → Errors
 * in the apps). Only the error name and message and the section on screen are sent, a few per
 * page load, and never when signed out.
 */
let tokenGetter: (() => Promise<string | null>) | null = null;
let sent = 0;
const seen = new Set<string>();

export function setClientErrorToken(get: (() => Promise<string | null>) | null) {
  tokenGetter = get;
}

/** Browser noise that says nothing about the app. */
const IGNORE = [/ResizeObserver loop/i, /^Script error\.?$/i, /AbortError/i, /NetworkError/i];

function section(): string {
  try {
    const s = new URLSearchParams(window.location.search).get('s');
    return (s ? `${window.location.pathname}?s=${s}` : window.location.pathname).slice(0, 80);
  } catch {
    return '';
  }
}

export function describeError(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`.slice(0, 300);
  return String(e).slice(0, 300);
}

export function reportClientError(kind: ClientErrorReport['kind'], e: unknown): void {
  const message = describeError(e);
  if (IGNORE.some((r) => r.test(message))) return;
  const key = `${kind}|${message}`;
  if (seen.has(key) || sent >= CLIENT_ERROR_REPORTS_PER_LOAD || !tokenGetter) return;
  seen.add(key);
  sent++;
  const get = tokenGetter;
  void (async () => {
    const token = await get().catch(() => null);
    if (!token) return;
    const body: ClientErrorReport = { app: 'web', kind, message, where: section() };
    await fetch(`${API_URL}/v1/client-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => undefined);
  })();
}

/** A new version was deployed while this tab was open: its old script files are gone. */
export function isStaleBuildError(e: unknown): boolean {
  const m = describeError(e);
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module/i.test(m);
}

/** Reloads once to pick up the new version; false without a connection or when it already tried. */
export function reloadForNewVersion(): boolean {
  if (!navigator.onLine) return false;
  try {
    const at = Number(sessionStorage.getItem('sc.reloadedForVersion') ?? 0);
    if (Date.now() - at < 60_000) return false;
    sessionStorage.setItem('sc.reloadedForVersion', String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
