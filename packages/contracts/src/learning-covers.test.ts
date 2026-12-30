import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LEARN_GENRE_IDS, type LearnBookInput } from './learning-books.js';
import { LEARN_COLLECTIONS, LEARN_GREAT_BOOKS } from './learning-read.js';
import { LEARN_ART, LEARN_SCENES, learnCover, learnCoverKey, learnNewsArt } from './learning-covers.js'; // prettier-ignore

const read = (name: string) => {
  const file = new URL(`../../../apps/api/assets/learning/${name}.json.gz`, import.meta.url);
  return JSON.parse(gunzipSync(readFileSync(file)).toString()) as {
    books: { id: string; book: LearnBookInput }[];
  };
};
const { books } = read('books');
const { books: world } = read('library');
const cover = (id: string, title: string, text = '', genres: LearnBookInput['genres'] = ['fiction']) => learnCover({ id, title, text, genres }); // prettier-ignore

describe('book covers', () => {
  it('puts only quiet things beside a people, a faith or a grave matter', () => {
    const quiet = ['openbook', 'books', 'scroll', 'quill', 'candle', 'dove', 'column', 'lamp', 'sunrise', 'lantern', 'scales', 'gate', 'envelope', 'tree']; // prettier-ignore
    for (let i = 0; i < 40; i++)
      for (const [title, text] of [
        ['A Life', 'African Americans, Biography'],
        ['Jewish History', ''],
        ['Elephants and Slavery', 'Indigenous peoples'],
      ] as const) {
        const c = cover(`x${i}`, title, text, ['culture']);
        expect([c.hero, ...c.side].filter((a) => !quiet.includes(a))).toEqual([]);
      }
    const n = learnNewsArt({ id: 'n1', title: 'Rape survivors ask for justice', cats: ['world'] });
    expect([n.hero, ...n.side].filter((a) => !quiet.includes(a))).toEqual([]);
  });
  it('gives every book of the first library a cover of its own', () => {
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const { id, book } of books) {
      const key = learnCoverKey(learnCover({ id, ...book }));
      if (seen.has(key)) twice.push(`${id} = ${seen.get(key)}`);
      seen.set(key, id);
    }
    expect(twice).toEqual([]);
  });
  it('is the same every time and never puts one thing on a cover twice', () => {
    for (const { id, book } of books.slice(0, 500)) {
      const c = learnCover({ id, ...book });
      expect(learnCover({ id, ...book })).toEqual(c);
      expect(new Set([c.hero, ...c.side]).size).toBe(1 + c.side.length);
    }
  });
  it('shows what the title names before what the subjects or the genre say', () => {
    expect(['chest', 'ship', 'island']).toContain(cover('a', 'The Treasure of the Sierra').hero);
    expect(['violin', 'note', 'piano']).toContain(cover('b', 'Études', 'About: Music, Instruction.').hero); // prettier-ignore
    expect(['stethoscope', 'heartbeat', 'pills']).toContain(cover('c', 'Clinical nursing', '', ['health']).hero); // prettier-ignore
  });
  it('uses every object and scene somewhere, so nothing is shipped for nothing', () => {
    const arts = new Set<string>();
    const scenes = new Set<string>();
    for (const { id, book } of [...books, ...world]) {
      const c = learnCover({ id, ...book });
      [c.hero, ...c.side].forEach((a) => arts.add(a));
      scenes.add(c.scene);
    }
    expect(LEARN_ART.filter((a) => !arts.has(a))).toEqual([]);
    expect(LEARN_SCENES.filter((s) => !scenes.has(s))).toEqual([]);
    for (const g of LEARN_GENRE_IDS) expect(cover('x', 'Untitled', '', [g]).hero).toBeTruthy();
  });
  it('gives the great books of India covers of their own, Hindi and English side by side', () => {
    const all = new Map([...books, ...world].map((b) => [b.id, b.book]));
    const shelf = LEARN_GREAT_BOOKS.books;
    expect(LEARN_COLLECTIONS[0]).toBe(LEARN_GREAT_BOOKS);
    expect(shelf.filter((id) => !all.has(id))).toEqual([]);
    expect(shelf.slice(0, 10).map((id) => all.get(id)!.lang)).toEqual(['hi', 'en', 'hi', 'en', 'hi', 'en', 'hi', 'en', 'hi', 'en']); // prettier-ignore
    const covers = shelf.map((id) => learnCover({ id, ...all.get(id)! }));
    expect(new Set(covers.map((c) => `${c.scene} ${c.tone}`)).size).toBe(shelf.length);
    const quiet = ['rath', 'shankh', 'dhanush', 'pothi', 'lotus'];
    expect(covers.filter((c) => !quiet.includes(c.hero))).toEqual([]);
  });
  it('gives news without a picture one that fits', () => {
    expect(['telescope', 'planet', 'moonstar']).toContain(learnNewsArt({ id: 'n', title: 'New stars found', cats: ['space'] }).hero); // prettier-ignore
  });
});
