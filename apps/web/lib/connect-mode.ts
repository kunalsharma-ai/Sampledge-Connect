/** Whether this page is SAM Connect (lib/connect.tsx). On its own, so lib/api.ts can ask too. */
const KEY = 'sampconnect.connect';
let marked: boolean | null = null;

const store = (get: (s: Storage) => string | null | void): string | null => {
  for (const s of ['localStorage', 'sessionStorage'] as const)
    try {
      const v = get(window[s]);
      if (v) return v;
    } catch {
      /* storage blocked */
    }
  return null;
};

export function isConnect(): boolean {
  if (typeof window === 'undefined') return false;
  if (marked) return true;
  const said =
    new URLSearchParams(window.location.hash.slice(1)).get('connect') === '1' ||
    new URLSearchParams(window.location.search).get('connect') === '1';
  if (said) store((s) => s.setItem(KEY, '1'));
  marked = said || store((s) => s.getItem(KEY)) === '1';
  return marked;
}

/**
 * What the app asks for on every start and SAM Connect does not have (panel-routes.ts in the API):
 * answered here, so thousands of members don't each send a dozen requests that are refused.
 */
const ABSENT =
  /^\/v1\/(calls|gifs|me\/(gifs|zone-themes|voice-effects|call-sounds|call-background)|translation|greetings|network\/(statuses|status-lists|communities|posts))([/?]|$)/;
export const absentInConnect = (method: string, path: string) =>
  method === 'GET' && ABSENT.test(path) && isConnect();

/** Shared texts name the product and its sections; members of the panels know them by these names. */
const NAMES: [RegExp, string][] = [
  [/SampConnect/g, 'SAM Connect'],
  [/My Learning Hub/g, 'Learning Hub'],
  [/3D Avatar Studio/g, 'Avatar Studio'],
  [/Vibe Live/g, 'Live'],
];
export const inConnect = (text: string) =>
  isConnect() ? NAMES.reduce((s, [from, to]) => s.replace(from, to), text) : text;
