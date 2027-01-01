import { preload } from 'react-dom';
import { CHAT_THEMES, HUB_GAMES, LANGUAGES } from '@sampledge/contracts';
import { PALETTES } from '@sampledge/design-tokens';
import { HomePage } from '@/components/site/home-page';
import './site.css';

export default function Page() {
  preload('/fonts/app/lexend/latin-500.woff2', {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  preload('/site/photos/friends.avif?v=1', {
    as: 'image',
    type: 'image/avif',
    media: '(min-width: 768px)',
    fetchPriority: 'high',
  });
  preload('/site/photos/friends-small.avif?v=1', {
    as: 'image',
    type: 'image/avif',
    media: '(max-width: 767px)',
    fetchPriority: 'high',
  });
  return (
    <HomePage
      // Counted from the product itself, so the site can never claim a number that is not true.
      numbers={{
        languages: LANGUAGES.length,
        palettes: Object.keys(PALETTES).length,
        themes: CHAT_THEMES.length,
        games: HUB_GAMES.length,
      }}
    />
  );
}
