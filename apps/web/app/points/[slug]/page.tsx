import type { Metadata } from 'next';
import { PointsPage } from '@/components/loyalty/points-pages';

export const metadata: Metadata = { title: 'Points' };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PointsPage slug={slug} />;
}
