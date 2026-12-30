// Server only: imported by route metadata and the link-preview image.
import { headers } from 'next/headers';
import {
  CARD_CODE,
  GAME_SHARE_CODE,
  type GameShareCard,
  type OpenCard,
  type PublicCard,
  type PublicWorldEvent,
  AVATAR_CODE,
  type PublicShownAvatar,
} from '@sampledge/contracts';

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

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${INTERNAL_API}${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function fetchPublicCard(code: string): Promise<PublicCard | null> {
  if (!/^[a-z2-9]{10}$/i.test(code)) return null;
  return get<PublicCard>(`/v1/scan/public/${code.toLowerCase()}?s=m`);
}

/** A shared score or achievement (docs/game-sharing.md). */
export async function fetchGameShare(code: string): Promise<GameShareCard | null> {
  return GAME_SHARE_CODE.test(code) ? get<GameShareCard>(`/v1/game-share/${code}`) : null;
}

/** An avatar somebody shares by link (docs/avatar-cover-studio.md). */
export async function fetchShownAvatar(code: string): Promise<PublicShownAvatar | null> {
  return AVATAR_CODE.test(code) ? get<PublicShownAvatar>(`/v1/avatar-share/${code}`) : null;
}

/** A shared greeting card (docs/creative-studio.md); looking for a preview isn't counted. */
export async function fetchCard(code: string): Promise<OpenCard | null> {
  return CARD_CODE.test(code) ? get<OpenCard>(`/v1/creative/open/${code}?peek=1`) : null;
}

/** A public event (docs/global-calendar.md); null for every other link. */
export async function fetchWorldEvent(id: string): Promise<PublicWorldEvent | null> {
  return /^[0-9a-f-]{36}$/i.test(id)
    ? get<PublicWorldEvent>(`/v1/calendy/world/public/${id.toLowerCase()}`)
    : null;
}

/** The address people opened, so link previews point at a picture the other app can load. */
export async function siteBase(): Promise<URL | undefined> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = (h.get('x-forwarded-proto') ?? 'https').split(',')[0]!.trim();
  try {
    return host ? new URL(`${proto}://${host}`) : undefined;
  } catch {
    return undefined;
  }
}
