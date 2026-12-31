import type { Metadata } from 'next';
import { ConnectWebchat } from '@/components/webchat/chat-link-pages';

export const metadata: Metadata = {
  title: 'Continue the chat',
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <ConnectWebchat chatKey={decodeURIComponent(key)} />;
}
