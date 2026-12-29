import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LEARN_GENRE_IDS, type LearnBookInput } from './learning-books.js';
import { LEARN_ART, LEARN_SCENES, learnCover, learnCoverKey, learnNewsArt } from './learning-covers.js'; // prettier-ignore

const file = new URL('../../../apps/api/assets/learning/books.json.gz', import.meta.url);
const { books } = JSON.parse(gunzipSync(readFileSync(file)).toString()) as {
  books: { id: string; book: LearnBookInput }[];
};
const cover = (id: string, title: string, text = '', genres: LearnBookInput['genres'] = ['fiction']) => learnCover({ id, title, text, genres }); // prettier-ignore

describe('book covers', () => {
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
    for (const { id, book } of books) {
      const c = learnCover({ id, ...book });
      [c.hero, ...c.side].forEach((a) => arts.add(a));
      scenes.add(c.scene);
    }
    expect(LEARN_ART.filter((a) => !arts.has(a))).toEqual([]);
    expect(LEARN_SCENES.filter((s) => !scenes.has(s))).toEqual([]);
    for (const g of LEARN_GENRE_IDS) expect(cover('x', 'Untitled', '', [g]).hero).toBeTruthy();
  });
  it('gives news without a picture one that fits', () => {
    expect(['telescope', 'planet', 'moonstar']).toContain(learnNewsArt({ id: 'n', title: 'New stars found', cats: ['space'] }).hero); // prettier-ignore
  });
});
