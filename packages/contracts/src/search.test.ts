import { describe, expect, it } from 'vitest';
import {
  matchRanges,
  messageHas,
  messageSnippet,
  parseSearchOperators,
  searchTerms,
  snippetAround,
} from './search.js';

describe('search helpers', () => {
  it('splits terms and keeps quoted phrases', () => {
    expect(searchTerms('Budget "Q4 quota" budget')).toEqual(['budget', 'q4 quota']);
  });

  it('merges overlapping match ranges', () => {
    expect(matchRanges('Budget budgets', ['budget', 'dget'])).toEqual([
      [0, 6],
      [7, 13],
    ]);
  });

  it('cuts a snippet around the first match and re-bases ranges', () => {
    const text = `${'x '.repeat(200)}the quota is 400 ${'y '.repeat(200)}`;
    const { snippet, matches } = snippetAround(text, ['quota'], 80);
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    const [a, b] = matches[0]!;
    expect(snippet.slice(a, b)).toBe('quota');
  });

  it('parses operators and leaves the rest as text', () => {
    expect(
      parseSearchOperators('quota from:@ravi in:#fieldwork-uk has:file after:2026-10-01 foo:bar'),
    ).toEqual({
      text: 'quota foo:bar',
      from: 'ravi',
      in: 'fieldwork-uk',
      hasFile: true,
      fileType: null,
      has: null,
      before: null,
      after: '2026-10-01',
    });
    expect(parseSearchOperators('from:"Ravi Kumar" sheet').from).toBe('Ravi Kumar');
  });

  it('parses has:link, has:image, has:gif and has:voice', () => {
    expect(parseSearchOperators('has:links deck').has).toBe('link');
    expect(parseSearchOperators('has:photos').has).toBe('image');
    expect(parseSearchOperators('has:gif').has).toBe('gif');
    expect(parseSearchOperators('has:voice').has).toBe('voice');
    expect(parseSearchOperators('has:nothing').text).toBe('has:nothing');
  });

  it('tests a message against each has filter', () => {
    const img = { mimeType: 'image/png' };
    const voice = { mimeType: 'audio/webm', recording: 'voice' };
    expect(messageHas({ content: { text: 'see www.acme.com' } }, 'link')).toBe(true);
    expect(messageHas({ content: { text: 'no link here.' } }, 'link')).toBe(false);
    expect(messageHas({ attachments: [img] }, 'image')).toBe(true);
    expect(messageHas({ attachments: [img], metadata: { gif: {} } }, 'image')).toBe(false);
    expect(messageHas({ metadata: { gif: {} } }, 'gif')).toBe(true);
    expect(messageHas({ attachments: [voice] }, 'voice')).toBe(true);
    expect(messageHas({ attachments: [voice] }, 'file')).toBe(true);
    expect(messageHas({ text: 'https://x.io' }, 'link')).toBe(true);
  });

  it('builds message snippets without formatting markers', () => {
    const r = messageSnippet('**[Agenda](https://x.io/agenda)** for tomorrow', ['agenda']);
    expect(r.snippet).not.toContain('**');
    expect(r.snippet).not.toContain('](');
    expect(r.snippet.slice(r.matches[0]![0], r.matches[0]![1]).toLowerCase()).toBe('agenda');
  });
});
