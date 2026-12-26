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

/** open: SampConnect was opened (not reloaded, and not just moved to another section). */
export type GreetingKind = 'login' | 'signup' | 'open';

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

const OPENED = 'sampledge.opened';
const LAST_OPEN = 'sampledge.lastOpen';
const LAST_GREETED = 'sampledge.lastGreeted';

/** First look at this visit: false for a reload, which keeps the tab's session storage. */
function firstInThisWindow(): boolean {
  try {
    if (sessionStorage.getItem(OPENED)) return false;
    sessionStorage.setItem(OPENED, '1');
    return true;
  } catch {
    return false;
  }
}

/** A quick look, changing nothing: is this window just being opened or signed in to? */
export function greetingLikely(): boolean {
  try {
    return !!sessionStorage.getItem(GREET) || !sessionStorage.getItem(OPENED);
  } catch {
    return false;
  }
}

/** Another window or tab of SampConnect is already open: this one isn't "opening the app". */
async function openElsewhere(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) return false;
  try {
    const { held } = await navigator.locks.query();
    return !!held?.some((l) => l.name === OPENED);
  } catch {
    return false;
  } finally {
    // Held until this window closes.
    void navigator.locks
      .request(OPENED, { mode: 'shared' }, () => new Promise<void>(() => undefined))
      .catch(() => undefined);
  }
}

/** Days since the app was last opened here (null = never), remembering this visit. */
export function daysAway(now = Date.now()): number | null {
  const s = ls();
  const last = Number(s?.getItem(LAST_OPEN));
  s?.setItem(LAST_OPEN, String(now));
  return last ? Math.floor((now - last) / 86_400_000) : null;
}

/**
 * Whether to greet now, and how (docs/occasion-themes.md → Greeting). `show` is the person's
 * choice: every time the app opens, once a day, or never. Moving around the app never greets.
 */
export async function greetingDue(
  show: 'open' | 'daily' | 'off',
  opts: { reopened?: boolean; now?: Date } = {},
): Promise<GreetingKind | null> {
  const asked = opts.reopened ? null : takeGreeting();
  const first = firstInThisWindow() || !!opts.reopened;
  const other = opts.reopened ? false : await openElsewhere();
  // A new account is always welcomed; everything else follows the setting.
  if (asked === 'signup') return asked;
  if (show === 'off' || (!asked && (!first || other))) return null;
  const today = (opts.now ?? new Date()).toDateString();
  const s = ls();
  if (show === 'daily' && s?.getItem(LAST_GREETED) === today) return null;
  s?.setItem(LAST_GREETED, today);
  return asked ?? 'open';
}
