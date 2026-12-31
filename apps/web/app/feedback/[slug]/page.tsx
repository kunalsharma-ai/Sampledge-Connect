import type { Metadata } from 'next';
import { FeedbackPage } from '@/components/loyalty/feedback-page';

export const metadata: Metadata = { title: 'Feedback' };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <FeedbackPage path={`/v1/feedback-pages/${encodeURIComponent(slug)}`} />;
}
