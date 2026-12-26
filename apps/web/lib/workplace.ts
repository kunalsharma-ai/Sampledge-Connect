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

let cached: boolean | null = null;

export function isWorkplace(): boolean {
  if (cached !== null) return cached;
  if (typeof window === 'undefined') return false;
  try {
    if (window.location.pathname === '/launch') {
      const mode = new URLSearchParams(window.location.hash.slice(1)).get('mode');
      if (mode === 'workplace' || mode === 'communication') sessionStorage.setItem(KEY, '1');
      else if (mode === 'full') sessionStorage.removeItem(KEY);
      if (mode === 'communication') sessionStorage.setItem(COMM_KEY, '1');
      else if (mode) sessionStorage.removeItem(COMM_KEY);
    }
    cached = sessionStorage.getItem(KEY) === '1';
  } catch {
    cached = false;
  }
  return cached;
}

/** Sections that belong to the person's personal SampConnect: left out of the workplace view. */
export const PERSONAL_MODULES: ReadonlySet<string> = new Set([
  'feed',
  'games',
  'brain',
  'streaks',
  'avatar',
  'people',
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
  'settings-translation',
  'help',
]);
