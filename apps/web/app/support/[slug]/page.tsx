import type { Metadata } from 'next';
import { SupportPage } from '@/components/enquiry/support-page';

export const metadata: Metadata = { title: 'Help' };

/** The support page of a business (docs/support-tickets.md). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ article?: string | string[] }>;
}) {
  const [{ slug }, { article }] = await Promise.all([params, searchParams]);
  return <SupportPage slug={slug} start={typeof article === 'string' ? article : null} />;
}
