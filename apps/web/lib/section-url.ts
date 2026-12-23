/**
 * The open section and conversation live in the address bar, so a refresh (or a copied link)
 * opens the same place instead of Home: /app?s=<section>[&c=<conversationId>].
 * Back and Forward move between sections. See docs/navigation.md → "Refresh keeps your place".
 */

export const SECTION_KEY = 's';
export const CHAT_KEY = 'c';
const RETURN_KEY = 'sampconnect.returnTo';
const SAFE = /^[a-z0-9-]{1,40}$/;
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Friendly names that open a section under its id (/app?s=myspace opens MySpace). */
const SECTION_ALIASES: Record<string, string> = {
  myspace: 'home',
  connect: 'home',
  // The old Files section is part of Vault (docs/vault.md).
  files: 'vault',
};

export interface SectionPlace {
  section: string | null;
  chat: string | null;
}

export function readPlace(search = typeof window === 'undefined' ? '' : window.location.search) {
  const q = new URLSearchParams(search);
  const raw = q.get(SECTION_KEY);
  // MySpace (the Connect side's dashboard) keeps the id 'home'; its new names link there too.
  const s = raw && SECTION_ALIASES[raw] ? SECTION_ALIASES[raw] : raw;
  const c = q.get(CHAT_KEY);
  return {
    section: s && SAFE.test(s) ? s : null,
    chat: c && SAFE_ID.test(c) ? c : null,
  } satisfies SectionPlace;
}

/** The address for a place, keeping every other query key and the hash. */
export function placeUrl(place: SectionPlace): string {
  const q = new URLSearchParams(window.location.search);
  if (place.section) q.set(SECTION_KEY, place.section);
  else q.delete(SECTION_KEY);
  if (place.chat) q.set(CHAT_KEY, place.chat);
  else q.delete(CHAT_KEY);
  const rest = q.toString();
  return window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash;
}

/** Show a place in the address bar. `push` adds a Back step (a new section). */
export function showPlace(place: SectionPlace, push: boolean) {
  const url = placeUrl(place);
  const now = window.location.pathname + window.location.search + window.location.hash;
  if (url === now) return;
  if (push) window.history.pushState(null, '', url);
  else window.history.replaceState(null, '', url);
}

/** Remove one-shot link keys (meeting=, post=, billing=…) but keep the place. */
export function dropQueryKeys(...keys: string[]) {
  const q = new URLSearchParams(window.location.search);
  for (const k of keys) q.delete(k);
  const rest = q.toString();
  window.history.replaceState(
    null,
    '',
    window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash,
  );
}

/** Single sign-on to another app waits on /oidc/continue?rid=… while you sign in (docs/applications.md). */
const isOidcContinue = (v: string) => /^\/oidc\/continue\?rid=[A-Za-z0-9_-]{32}$/.test(v);

/** Signed out on /app?s=calls: come back to Calls after signing in. */
export function rememberReturnTo() {
  try {
    const here = window.location.pathname + window.location.search;
    if (here.startsWith('/app?') || isOidcContinue(here)) sessionStorage.setItem(RETURN_KEY, here);
  } catch {
    /* storage blocked */
  }
}

export function returnToApp(): string {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    if (v && (v.startsWith('/app?') || isOidcContinue(v)) && !v.includes('//')) return v;
  } catch {
    /* storage blocked */
  }
  return '/app';
}

export function clearReturnTo() {
  try {
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* storage blocked */
  }
}
