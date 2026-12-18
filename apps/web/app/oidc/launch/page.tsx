import type { Metadata } from 'next';
import { OidcLaunch } from '@/components/apps/oidc-continue';

export const metadata: Metadata = {
  title: 'Opening your app',
  robots: { index: false, follow: false },
};

/** Signed launch for apps without OpenID Connect (docs/applications.md). */
export default function Page() {
  return <OidcLaunch />;
}
