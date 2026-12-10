import { APP_ICONS, isAppIconId } from '@sampledge/contracts';
import { appIconBackground } from '@sampledge/design-tokens';

/**
 * The web app manifest with one of the SampConnect app icons (Settings → Appearance → App
 * icon). The page points its manifest link here, so installing SampConnect from the browser
 * uses the chosen icon. The PNGs are generated from the same artwork as the phone icons.
 */
export function generateStaticParams() {
  return APP_ICONS.map((i) => ({ icon: i.id }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ icon: string }> }) {
  const { icon } = await ctx.params;
  const id = isAppIconId(icon) ? icon : 'original';
  const body = {
    id: '/app',
    name: 'SampConnect',
    short_name: 'SampConnect',
    description: 'One Workspace. Every Conversation. Connected.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#080F1F',
    theme_color: appIconBackground(id),
    icons: [
      { src: `/app-icons/${id}-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `/app-icons/${id}-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: `/app-icons/${id}-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/manifest+json',
      'cache-control': 'public, max-age=3600',
    },
  });
}
