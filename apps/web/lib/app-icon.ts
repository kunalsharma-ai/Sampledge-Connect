import { DEFAULT_APP_ICON, isAppIconId, type AppIconId } from '@sampledge/contracts';

/**
 * Your app icon (Settings → Appearance → App icon) on this computer, for the parts the browser
 * and the operating system read without running the app: the tab icon, the installed desktop
 * app's manifest (taskbar, dock, Start menu, desktop shortcut) and the Apple touch icon.
 *
 * The page's links always point at the same addresses (`/app-icon/svg`, `/app-icon/180`,
 * `/manifest.webmanifest`). Those answer with the icon named in this cookie, which the app
 * keeps in step with your synced choice. So the browser's own update check for an installed
 * desktop app finds your icon even before any script runs.
 */
export const APP_ICON_COOKIE = 'samp-app-icon';

/** The icon named by `?icon=` (used to skip caches after a change), else the cookie. */
export function appIconFromRequest(req: Request): AppIconId {
  const url = new URL(req.url);
  const q = url.searchParams.get('icon');
  if (isAppIconId(q)) return q;
  const cookie = req.headers.get('cookie') ?? '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${APP_ICON_COOKIE}=([^;]+)`));
  const v = m ? decodeURIComponent(m[1]!) : null;
  return isAppIconId(v) ? v : DEFAULT_APP_ICON;
}

/** Remember the icon in this browser (one year), for the addresses above. */
export function rememberAppIcon(id: AppIconId) {
  if (typeof document === 'undefined') return;
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${APP_ICON_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** The icon's answers depend on the cookie: browsers must check again, never share them. */
export const PER_PERSON_HEADERS = {
  'cache-control': 'private, no-cache',
  vary: 'Cookie',
} as const;
