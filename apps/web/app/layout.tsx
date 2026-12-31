import type { Metadata, Viewport } from 'next';
import { themeInitScript } from '@sampledge/ui';
import { Providers } from '@/components/providers';
import { languageInitScript } from '@/lib/language-init';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'SampConnect', template: '%s · SampConnect' },
  description: 'One Workspace. Every Conversation. Connected.',
  applicationName: 'SampConnect',
  // Your app icon (lib/app-icon.ts): the same addresses answer with the icon you chose.
  icons: {
    icon: { url: '/app-icon/svg', type: 'image/svg+xml' },
    apple: { url: '/app-icon/180', sizes: '180x180' },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080F1F' },
    { media: '(prefers-color-scheme: light)', color: '#F6F8FC' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="midnight-executive" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: languageInitScript }} />
        {['latin-400', 'latin-500'].map((f) => (
          <link
            key={f}
            rel="preload"
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
            href={`/fonts/app/poppins/${f}.woff2`}
          />
        ))}
        {/* With your cookie, so the installed desktop app gets your icon (lib/app-icon.ts). */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
