import { describe, expect, it } from 'vitest';
import { isFileType } from './files.js';
import { SearchQuerySchema, fileTypeNamed, parseSearchOperators } from './search.js';
import { searchSuggestions } from './search-suggestions.js';

const from = {
  recent: ['budget 2026', 'germany quota', 'Budget from:ravi'],
  people: ['Ravi Kumar', 'Olga Novak', 'Mia Chen'],
  places: ['#fieldwork-germany', 'Bid team', 'Ravi Kumar'],
  now: new Date(2026, 11, 23, 12),
};
const values = (raw: string) => searchSuggestions(raw, from).map((s) => s.value);

describe('Find suggestions', () => {
  it('offers recent searches, people and chats for a word', () => {
    expect(values('bud')).toEqual(['budget 2026', 'Budget from:ravi']);
    expect(values('quota rav')).toEqual(['quota from:"Ravi Kumar" ', 'quota in:"Ravi Kumar" ']);
    expect(values('germ')).toEqual(['germany quota', 'in:fieldwork-germany ']);
    expect(values('')).toEqual([]);
  });

  it('completes a filter, also inside an open quote', () => {
    expect(values('quota from:kum')).toEqual(['quota from:"Ravi Kumar" ']);
    expect(values('in:"bid t')).toEqual(['in:"Bid team" ']);
    expect(values('type:s')).toEqual(['type:spreadsheet ']);
    expect(values('has:')).toContain('has:link ');
    expect(values('after:')[0]).toBe('after:2026-12-16 ');
    // A finished filter needs no help.
    expect(values('from:"Ravi Kumar" ')).toEqual([]);
  });

  it('a filter with no value yet searches for nothing', () => {
    expect(parseSearchOperators('quota from:').text).toBe('quota');
    expect(parseSearchOperators('in:"').text).toBe('');
  });

  it('what it offers is understood by the search', () => {
    const picked = parseSearchOperators('quota from:"Ravi Kumar" in:"Bid team" type:pdf');
    expect(picked).toMatchObject({
      text: 'quota',
      from: 'Ravi Kumar',
      in: 'Bid team',
      fileType: 'pdf',
    });
  });
});

describe('file types', () => {
  it('knows the words people use and leaves unknown ones in the text', () => {
    expect(fileTypeNamed('PDFs')).toBe('pdf');
    expect(fileTypeNamed('photos')).toBe('image');
    expect(fileTypeNamed('excel')).toBe('spreadsheet');
    expect(parseSearchOperators('type:unknown quota')).toMatchObject({
      text: 'type:unknown quota',
      fileType: null,
    });
    expect(SearchQuerySchema.parse({ fileType: 'pdf' }).fileType).toBe('pdf');
  });

  it('goes by MIME type or file name', () => {
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    expect(isFileType({ mimeType: docx }, 'document')).toBe(true);
    expect(isFileType({ mimeType: xlsx }, 'spreadsheet')).toBe(true);
    expect(isFileType({ mimeType: xlsx }, 'document')).toBe(false);
    const plain = { mimeType: 'application/octet-stream', fileName: 'Deck.PPTX' };
    expect(isFileType(plain, 'presentation')).toBe(true);
    expect(isFileType(plain, 'pdf')).toBe(false);
  });
});
