import { isConnect } from './connect-mode';
import { CLIENT_APP_REF, isPartnerAppKey, type PartnerProduct } from '@sampledge/contracts';

/**
 * Workplace mode (docs/sampcrew-partner.md → Workplace mode). SampCrew opens SampConnect inside its own page as a
 * workplace view: the session the launch code gives is marked on the server and reaches only the organization (no
 * Network, personal chats, games or social; the API refuses those routes). This tab or frame keeps that session apart
 * from the person's full SampConnect (its own sign-in store, device id and broadcast channel), so opening one never
 * signs the other out or changes what it shows.
 *
 * The launch address carries `mode=workplace` (or `mode=full`) in its fragment; the choice is kept for this tab or
 * frame only (sessionStorage), so a reload stays in the same mode.
 */
const KEY = 'sampconnect.workplace';
const COMM_KEY = 'sampconnect.communication';

/** The frame inside a client's own app, and the window it signs people in with (docs/client-apps.md). */
export const CLIENT_FRAME = '/embed/';
export const CLIENT_SIGN_IN = '/connect-app/';
/** The full SampConnect, opened from a client's own app (docs/app-layout.md). */
export const CLIENT_FULL = '/open-full/';
const CLIENT_KEY = 'sampconnect.client-frame';
const inClientFrame = (path: string) => path.startsWith(CLIENT_FRAME);

/** The frame this tab started from, to go back to when the person is signed out: sign-in pages are never framed. */
export function rememberClientFrame(path: string) {
  try {
    sessionStorage.setItem(CLIENT_KEY, path);
  } catch {
    /* storage blocked */
  }
}
export function clientFrame(): string | null {
  try {
    const v = sessionStorage.getItem(CLIENT_KEY);
    return v && window.parent !== window && /^\/embed\/[\w-]{1,40}(\?auto=1)?$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

const FROM_KEY = 'sampconnect.opened-from';

/** The app this tab's full SampConnect was opened from (docs/app-layout.md), or null when opened on its own. */
export function openedFrom(): string | null {
  if (typeof window === 'undefined' || isWorkplace()) return null;
  try {
    const v = sessionStorage.getItem(FROM_KEY);
    return v && /^[\w:-]{1,80}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

let cached: boolean | null = null;

export function isWorkplace(): boolean {
  if (cached !== null) return cached;
  if (typeof window === 'undefined') return false;
  try {
    if (window.location.pathname === '/launch') {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const mode = hash.get('mode');
      const from = hash.get('from');
      if (from) sessionStorage.setItem(FROM_KEY, from);
      else sessionStorage.removeItem(FROM_KEY);
      // No mode means full. A tab opened from an app's page starts with a copy of its panel's storage, so the marks of
      // that panel are taken off here: "Open full SampConnect" would show the panel's short menu otherwise.
      if (mode === 'workplace' || mode === 'communication') sessionStorage.setItem(KEY, '1');
      else sessionStorage.removeItem(KEY);
      if (mode === 'communication') sessionStorage.setItem(COMM_KEY, '1');
      else sessionStorage.removeItem(COMM_KEY);
      // A client frame's own launch page is inside that frame; in a tab the frame's address means nothing.
      if (window.parent === window) sessionStorage.removeItem(CLIENT_KEY);
    } else if (inClientFrame(window.location.pathname)) {
      sessionStorage.setItem(KEY, '1');
      sessionStorage.setItem(COMM_KEY, '1');
    } else if (window.location.pathname.startsWith(CLIENT_SIGN_IN)) {
      // A window opened from the frame can start with a copy of its storage: this one is the person's own SampConnect.
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(COMM_KEY);
      sessionStorage.removeItem(CLIENT_KEY);
    }
    if (window.location.pathname.startsWith(CLIENT_FULL)) {
      for (const k of [KEY, COMM_KEY, CLIENT_KEY]) sessionStorage.removeItem(k);
      sessionStorage.setItem(
        FROM_KEY,
        CLIENT_APP_REF + window.location.pathname.slice(CLIENT_FULL.length),
      );
    }
    cached = sessionStorage.getItem(KEY) === '1';
  } catch {
    cached = false;
  }
  return cached;
}

const APP_KEY = 'sampconnect.launch-app';
let launchedIn: PartnerProduct | null | undefined;

/**
 * The Samp app whose page shows SampConnect in this tab or frame (`app=` in the launch address; docs/app-chats.md).
 * Such a session reaches only that app's chats, so its sign-in, device id and offline copy are kept apart from the
 * full SampConnect and from the other apps, even when they all run under one company domain.
 */
export function launchApp(): PartnerProduct | null {
  if (launchedIn !== undefined) return launchedIn;
  if (typeof window === 'undefined') return null;
  try {
    if (window.location.pathname === '/launch') {
      const app = new URLSearchParams(window.location.hash.slice(1)).get('app');
      if (app) sessionStorage.setItem(APP_KEY, app);
      else sessionStorage.removeItem(APP_KEY);
    }
    const kept = sessionStorage.getItem(APP_KEY);
    launchedIn = isPartnerAppKey(kept) ? kept : null;
  } catch {
    launchedIn = null;
  }
  return launchedIn;
}

/**
 * A store, lock or channel name of this tab or frame: its own inside a Samp app and in a panel of MADP (the browser may
 * hold the same person's own SampConnect too), unchanged everywhere else.
 */
export function ownName(name: string): string {
  if (isConnect()) return `${name}@madp`;
  const app = launchApp();
  // MADP's own team inside MADP is not a panel member: `@madp` is taken by Connect.
  return app ? `${name}@${app === 'madp' ? 'madp-team' : app}` : name;
}

/** Sections that belong to the person's personal SampConnect: left out of the workplace view. */
export const PERSONAL_MODULES: ReadonlySet<string> = new Set([
  'feed',
  'games',
  'brain',
  'streaks',
  'rankings',
  'benefits',
  'avatar',
  'people',
  'live-now',
  'community-posts',
  'jobs',
  'communities',
  'network-home',
]);

/**
 * Communication only (docs/sampforce-partner.md → Communication only): a workplace view that shows just chat, groups,
 * calls, contacts, meetings and their settings. SampForce opens SampConnect this way inside its own page.
 */
export function isCommunicationOnly(): boolean {
  if (!isWorkplace()) return false;
  try {
    return sessionStorage.getItem(COMM_KEY) === '1';
  } catch {
    return false;
  }
}

/** The sections a communication-only view shows (everything else is left out of the menu and links). */
export const COMMUNICATION_MODULES: ReadonlySet<string> = new Set([
  'messages',
  'channels',
  'calls',
  'call-records',
  'contacts',
  'team-status',
  'meetings',
  'settings',
  'settings-notifications',
  'settings-calls',
  'settings-appearance',
  'settings-icons',
  'settings-privacy',
  'settings-security',
  'settings-safety',
  'settings-threats',
  'settings-translation',
  'help',
]);
