import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { OpenedCard } from '@/components/creative/opened-card';
import { toApiUrl } from '@/lib/config';
import { fetchCard, siteBase } from '@/lib/server-api';

type Props = { params: Promise<{ code: string }> };
const card = cache(fetchCard);

/** Link previews (WhatsApp, LinkedIn, Slack…) show the front of the card. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await card((await params).code);
  const robots = { index: false, follow: false };
  if (!found) return { title: 'A card for you · SampConnect', robots };
  const c = found.creative;
  const name = 'card' in c ? c.card.to : '';
  const title = `${'card' in c ? c.card.title : 'A sticker'}${name ? `, ${name}` : ''}`;
  const description = 'Tap to open your card.';
  const base = await siteBase();
  const images = found.picture && base ? [new URL(toApiUrl(found.picture), base).href] : [];
  return {
    metadataBase: base,
    title,
    description,
    robots,
    openGraph: { type: 'website', title, description, siteName: 'SampConnect', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** A greeting card somebody shared (docs/creative-studio.md → Sending); no account needed. */
export default async function Page({ params }: Props) {
  const { code } = await params;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg p-4 text-text">
      <OpenedCard code={code} first={await card(code)} />
      <Link
        href="/"
        className="text-label font-semibold text-text-muted underline-offset-4 hover:text-text hover:underline"
      >
        Made with SampConnect. Send one back
      </Link>
    </main>
  );
}
