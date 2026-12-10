import { PER_PERSON_HEADERS, appIconFromRequest } from '@/lib/app-icon';
import { manifestResponse } from '@/lib/app-manifest';

/**
 * The install manifest with your app icon (cookie, see lib/app-icon.ts). The page links it with
 * crossorigin="use-credentials" so the browser sends the cookie, including when it checks an
 * installed desktop app for updates.
 */
export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  return manifestResponse(appIconFromRequest(req), PER_PERSON_HEADERS);
}
