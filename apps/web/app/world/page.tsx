import type { Metadata } from 'next';
import { WorldPage } from '@/components/learning/world-page';

export const metadata: Metadata = { title: 'My Learning Hub', robots: { index: false } };

/** My Learning Hub on its own, for the phone app (docs/learning-hub.md → The phone). Public facts only. */
export default function Page() {
  return <WorldPage />;
}
