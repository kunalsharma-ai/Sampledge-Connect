import type { Metadata } from 'next';
import { OrderPage } from '@/components/shop/order-page';

// The address is the key to the order: search engines and other sites must not get it.
export const metadata: Metadata = {
  title: 'Your order',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OrderPage token={token} />;
}
