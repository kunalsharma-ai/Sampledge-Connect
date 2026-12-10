import { APP_ICONS, isAppIconId } from '@sampledge/contracts';
import { manifestResponse } from '@/lib/app-manifest';

/**
 * The manifest for one named icon. Kept for pages and installs from before the per-person
 * `/manifest.webmanifest` (lib/app-icon.ts); new pages link that one.
 */
export function generateStaticParams() {
  return APP_ICONS.map((i) => ({ icon: i.id }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ icon: string }> }) {
  const { icon } = await ctx.params;
  return manifestResponse(isAppIconId(icon) ? icon : 'original', {
    'cache-control': 'public, max-age=3600',
  });
}
