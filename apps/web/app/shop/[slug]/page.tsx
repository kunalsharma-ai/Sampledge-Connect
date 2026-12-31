import type { Metadata } from 'next';
import { ShopPage } from '@/components/shop/shop-page';

export const metadata: Metadata = { title: 'Shop' };

/** A business's shop (docs/shop.md): anybody with the link, no account needed. */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ShopPage slug={slug} />;
}
