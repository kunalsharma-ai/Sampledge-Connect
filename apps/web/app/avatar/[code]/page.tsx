import type { Metadata } from 'next';
import Link from 'next/link';
import { SharedAvatar } from '@/components/avatar/shared-avatar';
import { fetchShownAvatar } from '@/lib/server-api';

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await fetchShownAvatar((await params).code);
  const robots = { index: false, follow: false };
  const title = a ? `${a.name} · SampConnect avatar` : 'Shared avatar · SampConnect';
  const description = a?.by ? `An avatar by ${a.by}` : 'An avatar made on SampConnect';
  return {
    title,
    description,
    robots,
    openGraph: { type: 'website', title, description, siteName: 'SampConnect' },
  };
}

/** An avatar somebody shared (docs/avatar-cover-studio.md). Nothing else about them. */
export default async function Page({ params }: Props) {
  const a = await fetchShownAvatar((await params).code);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg p-4 text-text">
      {a ? (
        <SharedAvatar a={a} />
      ) : (
        <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-8 text-center">
          <h1 className="font-display text-h2 font-extrabold">This link is closed</h1>
          <p className="mt-1 text-text-muted">The person who shared it may have taken it down.</p>
        </div>
      )}
      <Link
        href="/"
        className="rounded-full bg-accent px-6 py-3 text-label font-semibold text-accent-fg"
      >
        Make yours on SampConnect
      </Link>
    </main>
  );
}
