import type { MetadataRoute } from 'next';
import { siteLive, siteOrigin } from '@/lib/site/settings';

/** Pages of the app and personal links say `noindex` themselves (next.config.ts), so crawlers may see that. */
// Asked now, never kept from the build, where the address is not known yet.
export const dynamic = 'force-dynamic';
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = siteOrigin(await siteLive());
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/console'] },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
