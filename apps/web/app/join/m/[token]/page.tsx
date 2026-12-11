import type { Metadata } from 'next';
import { GuestLinkJoin } from '@/components/guest/guest-link-join';

export const metadata: Metadata = {
  title: 'Join meeting',
  // The token in the URL is the credential: keep the page out of search engines.
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestLinkJoin token={token} />;
}
