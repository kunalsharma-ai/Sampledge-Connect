import type { Metadata } from 'next';
import { OpenFull } from '@/components/client-app/open-full';

export const metadata: Metadata = {
  title: 'SampConnect',
  robots: { index: false, follow: false },
};

/** "Open full SampConnect" in a client's own app (docs/app-layout.md). */
export default function Page() {
  return <OpenFull />;
}
