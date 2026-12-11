import { describe, expect, it } from 'vitest';
import { findLinks, linkDomain, linkHref, splitLinks } from './links.js';

describe('links in messages', () => {
  it('finds http, https and www links and trims trailing punctuation', () => {
    expect(findLinks('See https://example.com/a?b=1. And www.test.org, ok?')).toEqual([
      'https://example.com/a?b=1',
      'https://www.test.org/',
    ]);
  });
  it('splits text around links', () => {
    expect(splitLinks('go to https://x.io now')).toEqual([
      { text: 'go to ' },
      { text: 'https://x.io', href: 'https://x.io/' },
      { text: ' now' },
    ]);
  });
  it('keeps text without links as one span', () => {
    expect(splitLinks('hello')).toEqual([{ text: 'hello' }]);
    expect(splitLinks('')).toEqual([{ text: '' }]);
  });
  it('ignores other schemes and repeats', () => {
    expect(linkHref('javascript:alert(1)')).toBeNull();
    expect(findLinks('https://a.com https://a.com')).toEqual(['https://a.com/']);
    expect(findLinks(null)).toEqual([]);
  });
  it('closes a link before a bracket', () => {
    expect(findLinks('(see https://a.com/x)')).toEqual(['https://a.com/x']);
  });
  it('shows the domain without www', () => {
    expect(linkDomain('https://www.example.com/x')).toBe('example.com');
  });
});
