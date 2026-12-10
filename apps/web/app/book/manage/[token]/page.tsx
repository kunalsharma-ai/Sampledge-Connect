import type { Metadata } from 'next';
import { ManageBooking } from '@/components/booking/public-booking';

export const metadata: Metadata = {
  title: 'Your booking',
  robots: { index: false, follow: false },
};

export default async function ManageBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ManageBooking token={token} />;
}
