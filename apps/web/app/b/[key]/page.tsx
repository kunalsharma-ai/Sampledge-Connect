import type { Metadata } from 'next';
import { OpenBusinessChat } from '@/components/webchat/chat-link-pages';

export const metadata: Metadata = {
  title: 'Chat with a business',
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <OpenBusinessChat chatKey={decodeURIComponent(key)} />;
}
