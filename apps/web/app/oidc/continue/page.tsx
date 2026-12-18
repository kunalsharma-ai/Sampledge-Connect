import type { Metadata } from 'next';
import { OidcContinue } from '@/components/apps/oidc-continue';

export const metadata: Metadata = {
  title: 'Signing you in',
  robots: { index: false, follow: false },
};

/** SampConnect single sign-on for another app (docs/applications.md). */
export default function Page() {
  return <OidcContinue />;
}
