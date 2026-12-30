import {
  LEARN_GENRE_IDS,
  LEARN_TONES,
  learnChapterArt,
  type LearnTone,
} from '@sampledge/contracts';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  dropsCap,
  LOOKS,
  pageColours,
  pageDesign,
  pictureSpots,
  type Look,
} from './page-look';

const tones = Object.keys(LEARN_TONES) as LearnTone[];
const looks = Object.keys(LOOKS) as Look[];

describe('pages of a book', () => {
  it.each(looks)('can be read in every colour a cover has: %s', (look) => {
    for (const tone of [null, ...tones]) {
      const c = pageColours(tone, look);
      const at = `${tone} ${look}`;
      for (const on of [c.paper, c.card, c.tint]) {
        expect(contrast(c.ink, on), `ink ${at}`).toBeGreaterThan(tone ? 7 : 1);
        if (!tone) break;
        expect(contrast(c.soft, on), `soft ${at}`).toBeGreaterThan(4.5);
        expect(contrast(c.strong, on), `strong ${at}`).toBeGreaterThan(4.5);
      }
      expect(contrast(c.on, c.strong), `button ${at}`).toBeGreaterThan(4.5);
    }
  });
  it('white letters stand on the dark colour of a chapter opening', () => {
    for (const tone of tones) {
      const c = pageColours(tone, 'warm');
      expect(contrast('#ffffff', c.deep), tone).toBeGreaterThan(5.5);
      expect(contrast(c.glow, c.deep), tone).toBeGreaterThan(4.5);
    }
  });
  it('gives every genre a design, and a book the same one each time', () => {
    for (const g of LEARN_GENRE_IDS) {
      const b = { id: `x-${g}`, title: 'A Book', text: '', genres: [g] };
      expect(pageDesign(b, 'book')).toEqual(pageDesign(b, 'book'));
      expect(pageDesign(b, 'book').motif).toBeTruthy();
      expect(pageDesign(b, 'ocean').scene).toBe('ocean');
    }
  });
  it('shows only quiet things in a book about grave matters', () => {
    const b = {
      id: 'g1',
      title: 'A history of the famine',
      text: 'Famine, deaths',
      genres: ['children'],
    };
    for (let n = 0; n < 30; n++) expect(learnChapterArt(b, n)).not.toContain('teddy');
  });
  it('turns the pictures from chapter to chapter', () => {
    const b = { id: 'c1', title: 'A Book', text: '', genres: ['adventure'] };
    expect(learnChapterArt(b, 0)[0]).not.toBe(learnChapterArt(b, 1)[0]);
    expect(learnChapterArt(b, 3)).toEqual(learnChapterArt(b, 3));
  });
  it('knows which scripts take a big first letter', () => {
    expect(dropsCap(`“The ${'lamp '.repeat(40)}`)).toBe(true);
    expect(dropsCap('रमज़ान के पूरे तीस रोज़ों के बाद ईद आयी है। '.repeat(5))).toBe(false);
    expect(dropsCap('Short.')).toBe(false);
  });
  it('puts small pictures beside long paragraphs only, and not too many', () => {
    const long = { t: 'p', s: ['x'.repeat(600)] };
    const spots = pictureSpots([...Array.from({ length: 30 }, () => long), { t: 'p', s: ['end'] }]);
    expect(spots.length).toBeGreaterThan(1);
    expect(spots.length).toBeLessThan(6);
    expect(
      pictureSpots(Array.from({ length: 200 }, () => ({ t: 'p', s: ['x'.repeat(90)] }))),
    ).toEqual([]);
  });
});
