/** "Remember me" for the SampConnect Console, kept apart from the app's own choice. */
const REMEMBER = 'sampconnect-console.remember';
const EMAIL = 'sampconnect-console.lastEmail';
const ALIVE = 'sc_console_alive';

const ls = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export function consoleRemember(): { remember: boolean; email: string } {
  const s = ls();
  return { remember: s?.getItem(REMEMBER) !== '0', email: s?.getItem(EMAIL) ?? '' };
}

/** Call right after a successful console sign-in. */
export function setConsoleRemember(remember: boolean, email: string) {
  const s = ls();
  s?.setItem(REMEMBER, remember ? '1' : '0');
  if (remember) s?.setItem(EMAIL, email);
  else s?.removeItem(EMAIL);
  // A browser-session cookie: gone when the browser closes.
  document.cookie = `${ALIVE}=1; path=/console; SameSite=Strict`;
}

/** True when the person chose not to be remembered and the browser has been closed since. */
export function consoleSessionEnded(): boolean {
  if (consoleRemember().remember) return false;
  return !document.cookie.split(/;\s*/).some((c) => c === `${ALIVE}=1`);
}

/** Marks a console sign-in that leaves the person's own "Remember me" choice as it was. */
export function consoleSessionStarted() {
  document.cookie = `${ALIVE}=1; path=/console; SameSite=Strict`;
}
