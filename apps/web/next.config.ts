import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

import { csp, launchCsp } from './csp';

const config: NextConfig = {
  reactStrictMode: true,
  // The Docker image (apps/web/Dockerfile) ships the self-contained server only.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? {
        output: 'standalone' as const,
        outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
      }
    : {}),
  poweredByHeader: false,
  /** Addresses people guess or used before. The Console → Website adds more (proxy.ts). */
  async redirects() {
    return Object.entries({
      '/home': '/',
      '/index.html': '/',
      '/faq': '/faqs',
      '/support': '/help',
      '/help-center': '/help',
      '/help-centre': '/help',
      '/contact-us': '/contact',
      '/why': '/why-sampconnect',
      '/games': '/gaming',
      '/notebook': '/digital-notebook',
      '/ebooks': '/e-books',
      '/articles': '/e-books',
      '/community': '/communities',
      '/privacy': '/terms#privacy',
      '/privacy-policy': '/terms#privacy',
      '/sign-in': '/login',
      '/signin': '/login',
      '/sign-up': '/signup',
      '/create-account': '/signup',
    }).map(([source, destination]) => ({ source, destination, statusCode: 301 as const }));
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            // `*` lets the Jitsi frame (only frames allowed by frame-src above) ask for the
            // camera and microphone; the browser still asks the person.
            value:
              'camera=*, microphone=*, display-capture=*, fullscreen=*, speaker-selection=*, geolocation=()',
          },
        ],
      },
      {
        // Jitsi calls offer SampConnect's photo backgrounds and draw them on a canvas, which
        // needs CORS on the images.
        source: '/backgrounds/:path*',
        headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
      },
      // The app and its personal links are no search results.
      ...[
        'app',
        'console',
        'activate',
        'appeal',
        'oidc',
        'preview',
        'embed',
        'design',
        'bookings',
        'connect-app',
        'open-full',
      ].map((p) => ({
        source: `/${p}/:path*`,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      })),
      {
        // Pictures of the public pages: asked for with ?v=, which changes with the picture.
        source: '/site/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }],
      },
      {
        // Scan Profile cards: shared on purpose, but not for search engines.
        source: '/p/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      {
        // Shared scores and achievements: the same.
        source: '/share/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      {
        // Avatars shared with a link: the same.
        source: '/avatar/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      {
        // Greeting cards sent with a link: the same.
        source: '/card/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      {
        source: '/oidc/launch',
        headers: [
          { key: 'Content-Security-Policy', value: launchCsp },
          // Apps accept a one-time code only from SampConnect's own address. no-referrer would send Origin: null.
          { key: 'Referrer-Policy', value: 'strict-origin' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // HTML cards run in a frame with an origin of its own; browsers want this for its fonts.
        source: '/fonts/studio/:path*',
        headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
      },
      {
        // The app's letters: a changed file gets a new name.
        source: '/fonts/app/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/creative/emoji/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // 3D avatar data; the app asks for it with ?v=, which changes with the art.
        source: '/avatar3d/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // A guest's link token is in the path: never send it to other sites.
        source: '/join/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        // The same for a game guest's link.
        source: '/g/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default config;
