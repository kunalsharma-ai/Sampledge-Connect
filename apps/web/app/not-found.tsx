import type { Metadata } from 'next';
import { NotFoundPage } from '@/components/site/not-found-page';
import './site.css';
import './site-pages.css';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };
export default function NotFound() {
  return <NotFoundPage />;
}
