import { afterEach, describe, expect, it } from 'vitest';
import { CardDesignSchema } from './card.js';
import * as cards from './card-studio.js';
import { setCreativeLibrary, type LibraryOccasion } from './creative-library.js';
import { LibraryOccasionSchema } from './creative-library-schema.js';
import { greetingAllowed, greetingOccasion } from './greetings.js';
import * as html from './html-studio.js';
import * as stickers from './sticker-library.js';

const kites: LibraryOccasion = LibraryOccasionSchema.parse({
  id: 'kite-day',
  name: 'Kite Day',
  category: 'india',
  emoji: '🪁',
  months: [1],
  titles: ['Happy Kite Day', 'Fly high'],
  messages: [{ tone: 'warm', text: 'May your year fly as high as your kite.' }],
  keywords: ['wind'],
  look: {
    a: '#0b3d63',
    b: '#ff8a3d',
    c: '#ffe9c9',
    art: ['🪁', '☀️', '🎉', '🌈', '✨'],
    ambient: 'fall',
    fall: ['🪁'],
    obj: 'gift',
    tune: 'none',
  },
});
const empty = { occasions: [], designs: [], stickers: [] };
afterEach(() => setCreativeLibrary({ version: '', ...empty }));

describe('adding to the studio library while it runs', () => {
  it('gives a new occasion its cards, HTML cards and search, and takes them away again', () => {
    const before = [cards.CARD_TEMPLATES.length, html.HTML_TEMPLATES.length];
    setCreativeLibrary({ version: '1', ...empty, occasions: [kites] });
    const mine = cards.CARD_TEMPLATES.filter((t) => t.occasion.id === 'kite-day');
    expect(mine.length).toBeGreaterThanOrEqual(5);
    for (const t of mine) {
      const card = CardDesignSchema.parse(cards.templateCard(t, { to: 'Asha', from: 'Kabir' }));
      expect(card.occasion).toBe('kite-day');
      expect(JSON.stringify(card)).toContain('🪁');
    }
    expect(cards.searchCardTemplates(cards.CARD_TEMPLATES, 'kite wind')).toHaveLength(mine.length);
    expect(html.HTML_TEMPLATES.filter((t) => t.occasion.id === 'kite-day').length).toBe(
      html.HTML_LAYOUTS.length,
    );
    expect(greetingOccasion('kite-day')?.name).toBe('Kite Day');
    expect(greetingAllowed({ enabled: true, hiddenCategories: ['india'] }, 'kite-day')).toBe(false);
    setCreativeLibrary({ version: '2', ...empty });
    expect([cards.CARD_TEMPLATES.length, html.HTML_TEMPLATES.length]).toEqual(before);
  });

  it('puts finished designs first and stickers in their pack', () => {
    const card = cards.buildCard('diwali', 'luxury');
    setCreativeLibrary({
      version: '3',
      occasions: [],
      designs: [
        {
          id: 'gold',
          name: 'Gold lamps',
          occasionId: 'diwali',
          creative: { kind: 'card', card: { ...card, title: 'Golden Diwali' } },
        },
      ],
      stickers: [
        { id: 'kite', name: 'Kite', pack: 'Kites', spec: stickers.STUDIO_STICKERS[0]!.spec },
        { id: 'two', name: 'Second', pack: 'words', spec: stickers.STUDIO_STICKERS[0]!.spec },
      ],
    });
    expect(cards.CARD_TEMPLATES[0]!.id).toBe('x.gold');
    expect(cards.templateCard(cards.cardTemplate('x.gold')!, { from: 'Me' })).toMatchObject({
      title: 'Golden Diwali',
      from: 'Me',
    });
    expect(stickers.studioSticker('x.kite')?.pack).toBe('x.kites');
    expect(stickers.STUDIO_STICKER_PACKS[0]!.name).toBe('Kites');
    expect(stickers.studioSticker('x.two')?.pack).toBe('words');
  });
});
