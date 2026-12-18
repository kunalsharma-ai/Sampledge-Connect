import type { Metadata } from 'next';
import { OidcHandoff } from '@/components/apps/oidc-continue';

export const metadata: Metadata = {
  title: 'Opening your app',
  robots: { index: false, follow: false },
};

/** Phone app → system browser hand-off for one app (docs/applications.md). */
export default function Page() {
  return <OidcHandoff />;
}
