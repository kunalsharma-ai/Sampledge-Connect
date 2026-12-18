import { describe, expect, it } from 'vitest';
import { cleanCopiedText, countWords, isSelectAllKey } from './select-all';

const key = (over: Partial<KeyboardEvent>) =>
  ({
    key: 'a',
    code: 'KeyA',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...over,
  }) as KeyboardEvent;

describe('isSelectAllKey', () => {
  it('matches Ctrl+A and ⌘A', () => {
    expect(isSelectAllKey(key({ ctrlKey: true }))).toBe(true);
    expect(isSelectAllKey(key({ metaKey: true, key: 'A' }))).toBe(true);
  });
  it('matches on non-Latin keyboard layouts by key position', () => {
    expect(isSelectAllKey(key({ ctrlKey: true, key: 'ф' }))).toBe(true);
  });
  it('ignores plain A and other combinations', () => {
    expect(isSelectAllKey(key({}))).toBe(false);
    expect(isSelectAllKey(key({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSelectAllKey(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isSelectAllKey(key({ ctrlKey: true, key: 'c', code: 'KeyC' }))).toBe(false);
  });
});

describe('cleanCopiedText', () => {
  it('trims lines, squeezes spaces and empty lines', () => {
    expect(cleanCopiedText('  Calls \n\n\n\n Kabir   Mehta\u00a0 \r\n Missed · Video \n\n')).toBe(
      'Calls\n\nKabir Mehta\nMissed · Video',
    );
  });
  it('keeps tabs between table cells', () => {
    expect(cleanCopiedText('Name\tTime \nOm \t 1:15 PM')).toBe('Name\tTime\nOm\t1:15 PM');
  });
});

describe('countWords', () => {
  it('counts words', () => {
    expect(countWords('')).toBe(0);
    expect(countWords(' Missed · Video\n11:38 AM ')).toBe(5);
  });
});
