import type { Metadata } from 'next';
import { TicketPage } from '@/components/enquiry/ticket-page';

// The address is the key to the ticket: no search engine, and no other site learns it.
export const metadata: Metadata = {
  title: 'Your ticket',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/** One ticket, for its customer (docs/support-tickets.md). */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TicketPage token={token} />;
}
