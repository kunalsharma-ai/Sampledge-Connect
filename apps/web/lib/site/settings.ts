import { DEFAULT_SITE_SETTINGS, SiteSettingsSchema, type SiteLive } from '@sampledge/contracts';

/**
 * What the Console → Website says, for pages made on the server. Kept a minute. While the image is
 * built there is nobody to ask, so the pages start with nothing set and are made again on the first
 * visits. When the running API does not answer, this fails on purpose: Next.js then keeps showing
 * the last good page instead of one without its support chat.
 */
const API = (process.env.INTERNAL_API_URL ?? 'http://samp-connect/api').replace(/\/+$/, '');
export const SITE_REVALIDATE = 60;
export async function siteLive(): Promise<SiteLive> {
  try {
    const res = await fetch(`${API}/v1/site`, {
      next: { revalidate: SITE_REVALIDATE },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) throw new Error(String(res.status));
    const live = (await res.json()) as SiteLive;
    return { origin: live.origin, settings: SiteSettingsSchema.parse(live.settings) };
  } catch (e) {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.NEXT_PHASE !== 'phase-production-build'
    )
      throw e;
    return { origin: '', settings: DEFAULT_SITE_SETTINGS };
  }
}
/** The address search engines should know: the one in the Console, or this installation's own. */
export const siteOrigin = (s: SiteLive) => s.settings.seo.origin || s.origin;
