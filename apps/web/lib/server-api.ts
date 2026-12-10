// Server only: imported by route metadata and the link-preview image.
import type { PublicCard } from '@sampledge/contracts';

/**
 * The API as the web server reaches it (for link previews built on the server). In Docker the
 * gateway answers on the private network as `samp-connect`; set INTERNAL_API_URL to override
 * (for example http://localhost:8080/api in development). Failures return null: the page then
 * uses generic text and loads the card in the browser.
 */
const INTERNAL_API = (process.env.INTERNAL_API_URL ?? 'http://samp-connect/api').replace(
  /\/+$/,
  '',
);

export async function fetchPublicCard(code: string): Promise<PublicCard | null> {
  if (!/^[a-z2-9]{10}$/i.test(code)) return null;
  try {
    const res = await fetch(`${INTERNAL_API}/v1/scan/public/${code.toLowerCase()}?s=m`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    return res.ok ? ((await res.json()) as PublicCard) : null;
  } catch {
    return null;
  }
}
