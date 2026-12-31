import type { Metadata } from 'next';
import { FeedbackPage } from '@/components/loyalty/feedback-page';

// The address is the key: search engines and other sites must not get it.
export const metadata: Metadata = {
  title: 'How was it?',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FeedbackPage path={`/v1/feedback-pages/about/${encodeURIComponent(token)}`} />;
}
