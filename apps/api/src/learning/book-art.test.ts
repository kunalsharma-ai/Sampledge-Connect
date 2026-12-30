import { describe, expect, it } from 'vitest';
import { learnQuotes, learnWhoWhen, type LearnBlock } from '@sampledge/contracts';
import { PhotoPlacer, drawingFits, readersArt, type NamedPhoto, type PartArt } from './book-art.js';
import { readBook } from './book-text.js';

const p = (s: string): LearnBlock => ({ t: 'p', s: [s] });
const FILL = p('The road went on between green fields and low walls, and nobody met them for hours. '.repeat(9)); // prettier-ignore
const photo = (key: string, more: Partial<NamedPhoto>): NamedPhoto => ({ key, kind: 'place', en: [], w: 900, h: 600, alt: key, caption: key, credit: 'Somebody', licence: 'Public domain', link: '', ...more }); // prettier-ignore
const list = [
  photo('paris', { en: ['Paris'], hi: ['पेरिस'], not: ['mythology'] }),
  photo('homer', {
    kind: 'person',
    en: ['Homer'],
    hi: ['होमर'],
    with: 'Iliad|poet',
    without: 'dog|कुत्ता',
  }),
  photo('lion', { kind: 'thing', en: ['lion', 'lions'] }),
  photo('krishna', { kind: 'person', en: ['Krishna'], wait: 'A god' }),
];
const at = (blocks: LearnBlock[], book = { lang: 'en', genres: ['fiction'] }, art: PartArt[] = [], what?: 'caption') =>
  [...new PhotoPlacer(list).place(book, [{ n: 0, blocks, art }], new Set()).values()].flat().map((a) => what ? a[what] : `${a.pic}@${a.after}${a.state === 'on' ? '' : '?'}`); // prettier-ignore
const long = (s: string) =>
  p(`${s} ${'It was late in the year and the days were short. '.repeat(4)}`);

describe('pictures of what a paragraph names', () => {
  it('stand after the paragraph that is about it, once in a book', () => {
    const text = [FILL, long('They came to Paris at night.'), FILL, FILL, FILL, FILL, long('He was in Paris again.'), long('Paris slept.'), FILL]; // prettier-ignore
    expect(at(text)).toEqual(['photo-paris@1']);
    // Said twice in passing, it is not what the chapter is about; twice in one paragraph, it is.
    expect(at(text.filter((_, i) => i !== 7))).toEqual([]);
    expect(at([FILL, long('To Paris! To Paris!'), FILL])).toEqual(['photo-paris@1']);
    expect(at([FILL, long('पेरिस, हाँ पेरिस।'), FILL], { lang: 'hi', genres: [] }, [], 'caption')).toEqual(['पेरिस']); // prettier-ignore
  });
  it('are left out where the name is somebody else', () => {
    const man = [FILL, long('Paris smiled.'), FILL, long('Paris wept.'), FILL];
    expect(at(man)).toEqual([]);
    const city = [FILL, long('They went to Paris.'), long('Paris!'), FILL, FILL];
    expect(at(city, { lang: 'en', genres: ['mythology'] })).toEqual([]);
    expect(at([FILL, long('Homer, the farmer.'), long('Homer again.'), FILL])).toEqual([]);
    expect(at([FILL, long('Homer the poet, Homer!'), FILL])).toEqual(['photo-homer@1']); // prettier-ignore
    expect(at([FILL, long('Homer the poet, and Homer the dog.'), FILL])).toEqual([]);
    expect(at([FILL, long('होमर और होमर कुत्ता।'), FILL], { lang: 'hi', genres: [] })).toEqual([]);
    // Words that only contain it.
    expect(at([FILL, long('In Parisian streets.'), long('to Paris-Plage'), FILL])).toEqual([]);
  });
  it('need more than a comparison when it is an animal or a thing', () => {
    expect(at([FILL, long('Brave as a lion.'), long('A lion heart.'), long('The lion.'), FILL])).toEqual([]); // prettier-ignore
    expect(at([FILL, long('The lion saw the other lions.'), long('The lion slept.'), FILL])).toEqual(['photo-lion@1']); // prettier-ignore
  });
  it('wait for the team where somebody could be hurt by a wrong one', () => {
    expect(at([FILL, long('Krishna spoke and Krishna smiled.'), FILL])).toEqual(['photo-krishna@1?']); // prettier-ignore
  });
  it('keep away from other pictures, from the opening and from the end', () => {
    const text = [
      FILL,
      long('They came to Paris; Paris at night.'),
      long('In Paris it rained.'),
      FILL,
    ];
    const near = { after: 2, state: 'on' } as PartArt;
    expect(at(text, undefined, [near])).toEqual([]);
    expect(at([long('To Paris, Paris.'), FILL, long('To Paris, Paris.')])).toEqual([]);
  });
  it('reach a reader only when they are shown and their size is known', () => {
    const a = { ...list[0]!, id: 'x', pic: 'x', kind: 'photo', after: 3, state: 'on', why: 'y', hand: true } as unknown as PartArt; // prettier-ignore
    const seen = readersArt([a, { ...a, id: 'b', state: 'wait' }, { ...a, id: 'c', w: 0 }, { ...a, id: 'd', after: 1 }]); // prettier-ignore
    expect(seen.map((x) => x.id)).toEqual(['d', 'x']);
    expect(seen[0]).not.toHaveProperty('why');
    expect(seen[0]).not.toHaveProperty('hand');
  });
  it('an ornament is not a drawing', () => {
    expect([drawingFits(374, 550), drawingFits(600, 90), drawingFits(150, 150)]).toEqual([true, false, false]); // prettier-ignore
  });
});

describe('the drawings a book was printed with', () => {
  const line = '<p>The little boat went over the quiet water in the morning light.</p>';
  const html = (body: string) =>
    `<!DOCTYPE html><html><body><header id="pg-header"><p>Illustrator: Hugh Thomson</p></header>${body}</body></html>`; // prettier-ignore
  const fig = (src: string, cap = '') =>
    `<div class="figcenter"><img src="images/${src}" alt="" width="374"><div class="caption"><p>${cap}</p><p>[<i>Copyright 1894 by George Allen.</i>]</p></div></div>`; // prettier-ignore
  const book = readBook(html(`<h2>Chapter 1</h2>${fig('i_1.jpg', '“When the Party entered”')}${line.repeat(80)}<p>by starting the <i>idea</i> of his</p>${fig('i_2.jpg')}<p>being gone to London.</p><h2>Chapter 2</h2>${line.repeat(60)}${fig('cover.jpg')}${fig('map_1.png')}<p>One.</p>${fig('i_3.jpg')}<p>and two.</p>`), 'en'); // prettier-ignore
  it('stand where the printer put them, without covers and maps', () => {
    expect(book.drawnBy).toBe('Hugh Thomson');
    expect(book.parts.map((x) => x.pics!.map((y) => [y.src, y.after]))).toEqual([[['images/i_1.jpg', -1], ['images/i_2.jpg', 80]], [['images/i_3.jpg', 60]]]); // prettier-ignore
    expect(book.parts[0]!.pics![0]!.caption).toBe('“When the Party entered”');
  });
  it('no longer cut a paragraph in two, and every letter keeps its place', () => {
    const b = book.parts[0]!.blocks[80]!;
    expect(b.s).toEqual(['by starting the ', 'idea', ' of his being gone to London.']);
    // A sentence that ended stays a paragraph of its own.
    expect(book.parts[1]!.blocks.at(-2)!.s.join('')).toBe('One.');
  });
});

describe('cards of a chapter', () => {
  const wise = 'A generous heart is always the greatest fortune a good man can have in this world.';
  it('print a line of the text itself, and none in a language without rules', () => {
    const blocks = [FILL, FILL, FILL, FILL, FILL, p(`He went home. ${wise} It rained.`), FILL, FILL, FILL]; // prettier-ignore
    const q = learnQuotes(blocks, 'en');
    expect(q).toEqual([{ after: 5, text: wise }]);
    expect(blocks[5]!.s[0]).toContain(q[0]!.text);
    expect(learnQuotes(blocks, 'fr')).toEqual([]);
    expect(learnQuotes(blocks, 'en', new Set([5, 6]))[0]?.after).not.toBe(5);
  });
  it('name people and years, not numbers of soldiers', () => {
    const t = p('Here Mr. Darcy met Napoleon in 1805, and in 1500 men the war of 1812 lived on. There Mr. Darcy wrote to Napoleon, and Mr. Darcy and Napoleon and Elizabeth and Elizabeth and Elizabeth spoke.'); // prettier-ignore
    const f = learnWhoWhen([t], 'en');
    expect(f.years.map((y) => y.year)).toEqual([1805, 1812]);
    expect(f.names.sort()).toEqual(['Elizabeth', 'Mr. Darcy', 'Napoleon']);
    expect(learnWhoWhen([p('भारत में सन् १८५७ और 1947 ई. में')], 'hi').years.map((y) => y.year)).toEqual([1857, 1947]); // prettier-ignore
  });
});
