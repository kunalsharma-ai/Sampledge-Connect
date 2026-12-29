import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { LearnFace } from '@sampledge/contracts';
import { coverTitle, fit } from './cover-type';

const file = new URL('../../../api/assets/learning/books.json.gz', import.meta.url);
const { books } = JSON.parse(gunzipSync(readFileSync(file)).toString()) as {
  books: { id: string; book: { title: string } }[];
};
const FACES: LearnFace[] = ['classic', 'elegant', 'roman', 'bold', 'modern', 'playful'];

describe('letters of a cover', () => {
  it('fits every title of the first library, in every face, without losing the size to read it', () => {
    const bad: string[] = [];
    for (const { id, book } of books)
      for (const face of FACES) {
        const t = fit(face, coverTitle(book.title), 68, 38, 15);
        if (!t.lines.length || t.lines.length * t.step > 38.01 || t.size < 4) bad.push(`${id} ${face} ${t.size}`); // prettier-ignore
      }
    expect(bad).toEqual([]);
    // 5,374 titles in six faces: a slow machine needs longer than the usual five seconds.
  }, 60_000);
});
