import type { Metadata } from 'next';
import { CardMaker } from '@/components/creative/card-maker';

export const metadata: Metadata = { title: 'SampConnect', robots: { index: false, follow: false } };

/** Where the phone app turns a card into a picture, GIF or video (docs/creative-studio.md). */
export default function Page() {
  return <CardMaker />;
}
