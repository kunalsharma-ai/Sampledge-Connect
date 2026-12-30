import type { Metadata } from 'next';
import { WorldPage } from '@/components/learning/world-page';

export const metadata: Metadata = { title: 'My Library', robots: { index: false } };

/** The two hubs of My Library on their own, for the phone app (docs/learning-hub.md → The phone). Public facts only. */
export default function Page() {
  return <WorldPage />;
}
