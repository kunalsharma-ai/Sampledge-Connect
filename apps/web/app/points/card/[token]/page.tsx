import type { Metadata } from 'next';
import { CardPage } from '@/components/loyalty/points-pages';

// The address is the key: search engines and other sites must not get it.
export const metadata: Metadata = {
  title: 'Your card',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <CardPage token={token} />;
}
