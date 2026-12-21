import { describe, expect, it } from 'vitest';
import {
  clearFormatting,
  insertLink,
  normalizeLinkUrl,
  parseBlocks,
  parseFormatting,
  stripFormatting,
  toggleFormatting,
  toggleLines,
} from './formatting.js';

describe('parseFormatting', () => {
  it('reads bold and italic', () => {
    expect(parseFormatting('a **b** _c_ *d*')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', italic: true },
      { text: ' ' },
      { text: 'd', italic: true },
    ]);
  });
  it('combines them', () => {
    expect(parseFormatting('**_both_**')).toEqual([{ text: 'both', bold: true, italic: true }]);
  });
  it('leaves ordinary text alone', () => {
    for (const t of ['2 * 3 * 4', 'snake_case_name', '** not bold **', 'a*b*c', 'x_y_z', '**'])
      expect(parseFormatting(t)).toEqual([{ text: t }]);
  });
  it('strips markers for previews', () => {
    expect(stripFormatting('Hi **team**, _please_ read')).toBe('Hi team, please read');
  });
});

describe('toggleFormatting', () => {
  it('wraps a selection', () => {
    expect(toggleFormatting('say hello now', 4, 9, '**')).toEqual({
      text: 'say **hello** now',
      start: 6,
      end: 11,
    });
  });
  it('unwraps a wrapped selection', () => {
    expect(toggleFormatting('say **hello** now', 6, 11, '**')).toEqual({
      text: 'say hello now',
      start: 4,
      end: 9,
    });
  });
  it('inserts a pair at the caret', () => {
    expect(toggleFormatting('ab', 1, 1, '_')).toEqual({ text: 'a__b', start: 2, end: 2 });
  });
  it('keeps spaces outside', () => {
    expect(toggleFormatting('hello world', 0, 6, '_').text).toBe('_hello_ world');
  });
});

describe('rich text', () => {
  it('reads underline, strike, highlight, code and links', () => {
    expect(parseFormatting('++u++ ~~s~~ ==h== `c **x**` [site](https://a.example/p)')).toEqual([
      { text: 'u', underline: true },
      { text: ' ' },
      { text: 's', strike: true },
      { text: ' ' },
      { text: 'h', highlight: true },
      { text: ' ' },
      { text: 'c **x**', code: true },
      { text: ' ' },
      { text: 'site', href: 'https://a.example/p' },
    ]);
  });
  it('nests styles', () => {
    expect(parseFormatting('**~~both~~**')).toEqual([{ text: 'both', bold: true, strike: true }]);
  });
  it('leaves look-alikes alone', () => {
    for (const t of [
      'a == b == c',
      'C++ and C++',
      'x==y==z',
      'i++ ++j',
      '[a](javascript:alert(1))',
    ])
      expect(parseFormatting(t)).toEqual([{ text: t }]);
  });
  it('splits lists and quotes', () => {
    expect(parseBlocks('Hi\n- one\n* two\n1. a\n2. b\n> q1\n> q2\nbye')).toEqual([
      { kind: 'text', text: 'Hi' },
      { kind: 'bullets', items: ['one', 'two'] },
      { kind: 'numbers', start: 1, items: ['a', 'b'] },
      { kind: 'quote', text: 'q1\nq2' },
      { kind: 'text', text: 'bye' },
    ]);
    expect(parseBlocks('*not a list*')).toEqual([{ kind: 'text', text: '*not a list*' }]);
  });
  it('strips everything for previews', () => {
    expect(stripFormatting('> **Note**\n- ++one++\n- [two](https://x.example)')).toBe(
      'Note\n• one\n• two',
    );
  });
  it('toggles lines', () => {
    expect(toggleLines('a\nb', 0, 3, 'bullets').text).toBe('- a\n- b');
    expect(toggleLines('- a\n- b', 0, 7, 'bullets').text).toBe('a\nb');
    expect(toggleLines('a\nb', 0, 3, 'numbers').text).toBe('1. a\n2. b');
    expect(toggleLines('x\nhello', 3, 3, 'quote').text).toBe('x\n> hello');
  });
  it('inserts links and normalizes them', () => {
    expect(insertLink('see docs', 4, 8, 'https://d.example').text).toBe(
      'see [docs](https://d.example)',
    );
    expect(normalizeLinkUrl('d.example/x')).toBe('https://d.example/x');
    expect(normalizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('not a link')).toBeNull();
  });
  it('clears formatting', () => {
    expect(clearFormatting('- **a** ~~b~~', 0, 0).text).toBe('a b');
    expect(clearFormatting('[x](https://y.example)', 0, 0).text).toBe('x (https://y.example)');
  });
  it('toggles new markers', () => {
    expect(toggleFormatting('a b', 2, 3, '~~').text).toBe('a ~~b~~');
  });
});

describe('messageLinks', () => {
  it('reads link targets and bare links without the markers around them', async () => {
    const { messageLinks } = await import('./formatting.js');
    expect(messageLinks('**[agenda](https://a.example/x)** and see https://b.example/y.')).toEqual([
      'https://a.example/x',
      'https://b.example/y',
    ]);
    expect(messageLinks('- ~~www.c.example~~')).toEqual(['https://www.c.example/']);
    expect(messageLinks(null)).toEqual([]);
  });
});
