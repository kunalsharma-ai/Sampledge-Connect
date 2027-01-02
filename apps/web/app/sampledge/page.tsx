import type { Metadata } from 'next';
import { SampledgeScreen } from '@/components/auth/sampledge-screen';

export const metadata: Metadata = {
  title: 'Sampledge account',
  robots: { index: false, follow: false },
};

/** Signs in with the Sampledge account (docs/sampledge-account.md). Opened by the Sampledge website too. */
export default function Page() {
  return <SampledgeScreen />;
}
