import type { Metadata } from 'next';
import { PublicCardPage } from '@/components/scan-profile/public-card';
import { fetchPublicCard, siteBase } from '@/lib/server-api';

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Link previews (LinkedIn, WhatsApp, X, Slack…) show the name, role and a card picture. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const card = await fetchPublicCard(code);
  if (!card) return { title: 'Profile · SampConnect', robots: { index: false, follow: false } };
  const role = [card.title, card.headline, card.organizationName].filter(Boolean).join(' · ');
  const title = `${card.displayName} · SampConnect`;
  const description =
    role || card.bio?.slice(0, 160) || `Connect with ${card.displayName} on SampConnect.`;
  return {
    metadataBase: await siteBase(),
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { type: 'profile', title, description, siteName: 'SampConnect' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function Page({ params, searchParams }: Props) {
  const { code } = await params;
  const sp = await searchParams;
  return <PublicCardPage code={code.toLowerCase()} fromQr={sp.s === 'q'} />;
}
