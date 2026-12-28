import type { Metadata } from 'next';
import { ClientFrame } from '@/components/client-app/client-frame';

export const metadata: Metadata = {
  title: 'SampConnect',
  robots: { index: false, follow: false },
};

/** SampConnect inside a client's own app, put there by /chat.js (docs/client-apps.md). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ClientFrame id={(await params).id} />;
}
