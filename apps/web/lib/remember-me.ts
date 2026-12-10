/**
 * "Remember me" on the sign-in page, and the welcome greeting after it.
 *
 * Checked (default): you stay signed in on this device, as before.
 * Unchecked: the sign-in ends when the browser is closed. A session cookie (no expiry, shared
 * by all tabs, dropped by the browser on exit) marks the browser session as alive; on the next
 * start without it, the app signs out.
 */
const REMEMBER = 'sampledge.remember';
const ALIVE_COOKIE = 'sc_alive';
const GREET = 'sampledge.greet';
const LAST_EMAIL = 'sampledge.lastEmail';

function ls(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export function rememberChoice(): boolean {
  return ls()?.getItem(REMEMBER) !== '0';
}

/** Call right after a successful sign-in. */
export function setRememberChoice(remember: boolean, email?: string) {
  const s = ls();
  s?.setItem(REMEMBER, remember ? '1' : '0');
  if (email && remember) s?.setItem(LAST_EMAIL, email);
  if (!remember) s?.removeItem(LAST_EMAIL);
  document.cookie = `${ALIVE_COOKIE}=1; path=/; SameSite=Lax`;
}

export function rememberedEmail(): string {
  return ls()?.getItem(LAST_EMAIL) ?? '';
}

/** True when the person asked not to be remembered and the browser has since been closed. */
export function browserSessionEnded(): boolean {
  if (rememberChoice()) return false;
  return !document.cookie.split(/;\s*/).some((c) => c === `${ALIVE_COOKIE}=1`);
}

export type GreetingKind = 'login' | 'signup';

/** Ask the app to greet the person once, right after this sign-in or sign-up. */
export function requestGreeting(kind: GreetingKind = 'login') {
  try {
    sessionStorage.setItem(GREET, kind);
  } catch {
    /* storage blocked: no greeting, nothing else changes */
  }
}

/** Reads and clears the request (so a reload doesn't greet again). */
export function takeGreeting(): GreetingKind | null {
  try {
    const v = sessionStorage.getItem(GREET);
    sessionStorage.removeItem(GREET);
    return v === 'login' || v === 'signup' ? v : null;
  } catch {
    return null;
  }
}
