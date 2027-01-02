import { LAUNCH_SECTIONS } from '@sampledge/contracts';

/**
 * The open section and conversation live in the address bar, so a refresh (or a copied link)
 * opens the same place instead of Home: /app?s=<section>[&c=<conversationId>].
 * Back and Forward move between sections. See docs/navigation.md → "Refresh keeps your place".
 */

export const SECTION_KEY = 's';
export const CHAT_KEY = 'c';
/** A section pinned by the page that embeds SampConnect (docs/sampforce-partner.md → One section inside SampForce). */
export const PIN_KEY = 'pin';
const RETURN_KEY = 'sampconnect.returnTo';
const SAFE = /^[a-z0-9-]{1,40}$/;
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Friendly names that open a section under its id (/app?s=myspace opens MySpace). */
const SECTION_ALIASES: Record<string, string> = {
  myspace: 'home',
  connect: 'home',
  // The old Files section is part of Vault (docs/vault.md).
  files: 'vault',
  // My work insights was removed; Work Analytics is Work's one section (docs/analytics.md).
  'work-insights': 'analytics',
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

/** The sign-in window of a client's own app (docs/client-apps.md). */
const isClientSignIn = (v: string) => /^\/connect-app\/[\w-]{1,40}$/.test(v);

/** Signed out on /app?s=calls: come back to Calls after signing in. */
export function rememberReturnTo() {
  try {
    const here = window.location.pathname + window.location.search;
    if (here.startsWith('/app?') || isOidcContinue(here) || isClientSignIn(here))
      sessionStorage.setItem(RETURN_KEY, here);
  } catch {
    /* storage blocked */
  }
}

const isReturn = (v: string) =>
  (v === '/app' || v.startsWith('/app?') || isOidcContinue(v) || isClientSignIn(v)) &&
  !v.includes('//');

/** The Sampledge website asked to open this place (/sampledge?return=…). Another address is ignored. */
export function returnToPlace(raw: string | null) {
  if (!raw) return;
  try {
    const u = new URL(raw, window.location.origin);
    const v = u.pathname + u.search;
    if (u.origin === window.location.origin && isReturn(v)) sessionStorage.setItem(RETURN_KEY, v);
  } catch {
    /* not an address, or storage blocked */
  }
}

export function returnToApp(): string {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    if (v && isReturn(v)) return v;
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

/**
 * Where a launch from SampForce opens (docs/sampforce-partner.md → Launch): a conversation, or one of the sections a
 * partner may open. Embedded, the section is pinned (`pin=`), so SampConnect shows only it inside SampForce's page.
 */
export function launchTarget(chat: string | null, section: string | null, embed: boolean): string {
  const q = new URLSearchParams();
  if (chat && SAFE_ID.test(chat)) q.set(CHAT_KEY, chat);
  else if (section && (LAUNCH_SECTIONS as readonly string[]).includes(section)) {
    q.set(SECTION_KEY, section);
    if (embed) q.set(PIN_KEY, section);
  }
  const rest = q.toString();
  return rest ? `/app?${rest}` : '/app';
}

/**
 * The section this frame is pinned to, read once from the address it opened with (the address keeps every other
 * query key, so it stays there while the person works). Only inside another page: opened on its own, nothing is pinned.
 */
let pinnedCache: string | null | undefined;
export function pinnedSection(): string | null {
  if (pinnedCache !== undefined) return pinnedCache;
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location?.search ?? '').get(PIN_KEY);
  pinnedCache =
    window.parent !== window && v && (LAUNCH_SECTIONS as readonly string[]).includes(v) ? v : null;
  return pinnedCache;
}

/** Tests only. */
export function resetPinnedSection() {
  pinnedCache = undefined;
}
