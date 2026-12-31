import type { Metadata } from 'next';
import { LinksPage } from '@/components/enquiry/public-pages';

export const metadata: Metadata = { title: 'Links' };

/** Everything a business offers on SampConnect, on one page (docs/business-integrations.md). */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <LinksPage slug={slug} />;
}
