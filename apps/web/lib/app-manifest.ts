import { DEFAULT_APP_ICON, type AppIconId } from '@sampledge/contracts';
import { appIconBackground } from '@sampledge/design-tokens';

/**
 * The installable web app's manifest with one of the SampConnect app icons. `id` never changes,
 * so browsers treat every icon as the same installed app and update its icon in place.
 */
export function appManifest(id: AppIconId) {
  return {
    id: '/app',
    name: 'SampConnect',
    short_name: 'SampConnect',
    description: 'One Workspace. Every Conversation. Connected.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#080F1F',
    theme_color: id === DEFAULT_APP_ICON ? '#080F1F' : appIconBackground(id),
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
}

export function manifestResponse(id: AppIconId, headers: Record<string, string>) {
  return new Response(JSON.stringify(appManifest(id)), {
    headers: { 'content-type': 'application/manifest+json', ...headers },
  });
}
