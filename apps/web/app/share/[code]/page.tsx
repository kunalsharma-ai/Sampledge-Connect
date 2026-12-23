import type { Metadata } from 'next';
import Link from 'next/link';
import { ANON_PLAYER } from '@sampledge/contracts';
import { ShareCard } from '@/components/games/share-card';
import { fetchGameShare, siteBase } from '@/lib/server-api';

type Props = { params: Promise<{ code: string }> };

/** Link previews (WhatsApp, LinkedIn, Facebook, X…) show the result and its picture. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const card = await fetchGameShare((await params).code);
  const robots = { index: false, follow: false };
  if (!card) return { title: 'Shared result · SampConnect', robots };
  const title = card.headline === card.title ? card.title : `${card.title}: ${card.headline}`;
  const description = `${card.name ?? ANON_PLAYER} · ${card.detail}`;
  return {
    metadataBase: await siteBase(),
    title,
    description,
    robots,
    openGraph: { type: 'website', title, description, siteName: 'SampConnect' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

/** A score or achievement someone shared (docs/game-sharing.md). Nothing else about them. */
export default async function Page({ params }: Props) {
  const card = await fetchGameShare((await params).code);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg p-4 text-text">
      <div className="w-full max-w-lg">
        {card ? (
          <ShareCard card={card} />
        ) : (
          <div className="rounded-3xl border border-border bg-surface p-8 text-center">
            <div className="text-6xl">🔗</div>
            <h1 className="mt-2 text-heading font-bold">This link is closed</h1>
            <p className="text-text-muted">The person who shared it may have taken it down.</p>
          </div>
        )}
      </div>
      <Link
        href="/"
        className="rounded-full bg-accent px-6 py-3 text-label font-semibold text-accent-fg"
      >
        Play on SampConnect
      </Link>
    </main>
  );
}
