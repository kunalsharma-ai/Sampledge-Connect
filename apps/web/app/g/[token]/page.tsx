import type { Metadata } from 'next';
import { GuestGame } from '@/components/games/guest-game';

export const metadata: Metadata = {
  title: 'Join a game',
  description: 'You’re invited to play a game on SampConnect. No account needed.',
  // The token in the URL is the credential: keep the page out of search engines.
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestGame token={decodeURIComponent(token)} />;
}
