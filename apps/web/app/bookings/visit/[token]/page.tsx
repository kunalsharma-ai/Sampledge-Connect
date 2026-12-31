import type { Metadata } from 'next';
import { VisitPage } from '@/components/bookings/visit-page';

// The address is the key to the booking: search engines and other sites must not get it.
export const metadata: Metadata = {
  title: 'Your booking',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <VisitPage token={token} />;
}
