import type { Metadata } from 'next';
import { ClientSignIn } from '@/components/client-app/client-sign-in';

export const metadata: Metadata = {
  title: 'Sign in to the chat',
  robots: { index: false, follow: false },
};

/** The window that signs somebody in to the chat inside a client's own app (docs/client-apps.md). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ClientSignIn id={(await params).id} />;
}
