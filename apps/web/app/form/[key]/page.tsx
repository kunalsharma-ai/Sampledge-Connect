import type { Metadata } from 'next';
import { EnquiryPage } from '@/components/enquiry/public-pages';

export const metadata: Metadata = { title: 'Write to us' };

/** An enquiry form of a business (docs/business-integrations.md), also inside its own website. */
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <EnquiryPage formKey={key} />;
}
