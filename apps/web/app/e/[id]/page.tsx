import type { Metadata } from 'next';
import Link from 'next/link';
import { calendarLink, worldCategory } from '@sampledge/contracts';
import { PublicEvent } from '@/components/calendy/public-event';
import { fetchWorldEvent, siteBase } from '@/lib/server-api';

type Props = { params: Promise<{ id: string }> };

/** Link previews in other apps: public events only; any other link says nothing about itself. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await fetchWorldEvent((await params).id);
  if (!e) return { title: 'An event on SampConnect', robots: { index: false, follow: false } };
  const base = await siteBase();
  const day = new Date(`${e.nextDate ?? e.date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const description = [
    day,
    [e.location, e.city].filter(Boolean).join(', ') || worldCategory(e.category).label,
    `by ${e.organizer.name}`,
  ].join(' · ');
  const images = e.coverUrl && base ? [new URL(`/api${e.coverUrl}`, base).href] : undefined;
  return {
    metadataBase: base,
    title: `${e.title} · SampConnect`,
    description,
    openGraph: { type: 'website', title: e.title, description, siteName: 'SampConnect', images },
    twitter: { card: images ? 'summary_large_image' : 'summary', title: e.title, description },
  };
}

/** A shared event outside the app (docs/global-calendar.md → Sharing). */
export default async function Page({ params }: Props) {
  const id = (await params).id;
  const e = await fetchWorldEvent(id);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg p-4 text-text">
      {e ? (
        <PublicEvent e={e} />
      ) : (
        <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 text-center shadow-lg">
          <div className="text-5xl" aria-hidden>
            🗓️
          </div>
          <h1 className="mt-3 font-display text-h3 font-bold">This event isn’t public</h1>
          <p className="mt-1 text-body text-text-muted">
            Sign in to see it, if it was shared with you.
          </p>
          <Link
            href={calendarLink(id)}
            className="mt-5 inline-flex rounded-full bg-accent px-6 py-3 text-label font-semibold text-accent-fg"
          >
            Open in SampConnect
          </Link>
        </div>
      )}
    </main>
  );
}
