import type { Metadata } from 'next';
import { LaunchScreen } from '@/components/launch/launch-screen';

export const metadata: Metadata = {
  title: 'Opening SampConnect',
  robots: { index: false, follow: false },
};

/** Signed hand-off from SampForce (docs/sampforce-partner.md → Launch). */
export default function Page() {
  return <LaunchScreen />;
}
