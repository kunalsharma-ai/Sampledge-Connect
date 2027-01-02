import { preload } from 'react-dom';
import { HUB_GAMES } from '@sampledge/contracts';
import { HomePage } from '@/components/site/home-page';
import { SiteExtras } from '@/components/site/site-extras';
import { pageMetadata } from '@/lib/site/seo';
import './site.css';

export const generateMetadata = pageMetadata('/');

export default function Page() {
  for (const f of ['fredoka-600', 'dm-sans-400'])
    preload(`/fonts/studio/${f}.woff2`, {
      as: 'font',
      type: 'font/woff2',
      crossOrigin: 'anonymous',
    });
  return (
    <>
      {/* Counted from the product itself, so the number is always true. */}
      <HomePage games={HUB_GAMES.length} />
      <SiteExtras path="/" />
    </>
  );
}
