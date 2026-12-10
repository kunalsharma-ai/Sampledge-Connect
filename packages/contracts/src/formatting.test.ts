import { describe, expect, it } from 'vitest';
import { parseFormatting, stripFormatting, toggleFormatting } from './formatting.js';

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
