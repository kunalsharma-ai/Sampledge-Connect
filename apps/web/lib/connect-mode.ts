/**
 * Whether this page is SampConnect in a panel (lib/connect.tsx). On its own, so lib/api.ts can ask too. Kept for this
 * tab or frame only: the same address also serves everybody else's SampConnect, in the same browser too.
 */
const KEY = 'sampconnect.connect';
let marked: boolean | null = null;

const store = (get: (s: Storage) => string | null | void): string | null => {
  try {
    return get(sessionStorage) || null;
  } catch {
    return null; // storage blocked
  }
};

export function isConnect(): boolean {
  if (typeof window === 'undefined') return false;
  if (marked) return true;
  const said =
    new URLSearchParams(window.location.hash.slice(1)).get('connect') === '1' ||
    new URLSearchParams(window.location.search).get('connect') === '1';
  if (said) store((s) => s.setItem(KEY, '1'));
  // A tab opened from the member's page starts with a copy of its storage; another way in ends that.
  else if (window.location.pathname === '/launch' && /[#&]code=/.test(window.location.hash))
    store((s) => s.removeItem(KEY));
  marked = said || store((s) => s.getItem(KEY)) === '1';
  return marked;
}

/**
 * What the app asks for on every start and SampConnect in a panel does not have (panel-routes.ts in the API):
 * answered here, so thousands of members don't each send a dozen requests that are refused.
 */
const ABSENT =
  /^\/v1\/(calls|gifs|me\/(gifs|zone-themes|voice-effects|call-sounds|call-background)|translation|greetings|network\/(status-lists|status-settings|communities|posts))([/?]|$)/;
export const absentInConnect = (method: string, path: string) =>
  method === 'GET' && ABSENT.test(path) && isConnect();

/** Shared texts name some sections differently; members of the panels know them by these names. */
const NAMES: [RegExp, string][] = [
  [/My Learning Hub/g, 'Learning Hub'],
  [/3D Avatar Studio/g, 'Avatar Studio'],
  [/Vibe Live/g, 'Live'],
];
export const inConnect = (text: string) =>
  isConnect() ? NAMES.reduce((s, [from, to]) => s.replace(from, to), text) : text;
