import type { Metadata } from 'next';
import { BookingPage } from '@/components/bookings/booking-page';

export const metadata: Metadata = { title: 'Book a time' };

/** The booking page of a business (docs/bookings.md): anybody with the link, no account needed. */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <BookingPage slug={slug} />;
}
