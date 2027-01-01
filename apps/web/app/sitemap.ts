import type { MetadataRoute } from 'next';
import { words } from '@/lib/site/seo';
import { SEO_PAGES } from '@/lib/site/seo-pages';
import { siteLive, siteOrigin } from '@/lib/site/settings';

/** Every public page that may be found and is its own original, with its picture. */
// Asked now, never kept from the build, where the address is not known yet.
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const live = await siteLive();
  if (!siteOrigin(live)) return [];
  return SEO_PAGES.flatMap((p) => {
    const w = words(p, live);
    return w.hidden || w.canonical !== w.url ? [] : [{ url: w.url, images: [w.image] }];
  });
}
