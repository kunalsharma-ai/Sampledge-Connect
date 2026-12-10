import { describe, expect, it } from 'vitest';
import { EMOJI_GROUPS, searchEmoji } from './emoji.js';
import { EMOJI_KEYWORDS } from './emoji-keywords.js';

describe('emoji search', () => {
  it('has words for every emoji in the picker', () => {
    for (const g of EMOJI_GROUPS) for (const e of g.emojis) expect(EMOJI_KEYWORDS[e]).toBeTruthy();
  });
  it('finds by name, common words and country', () => {
    expect(searchEmoji('thumbs up')[0]).toBe('👍');
    expect(searchEmoji('lol')).toContain('😂');
    expect(searchEmoji('india')).toContain('🇮🇳');
    expect(searchEmoji('pizz')).toContain('🍕');
    expect(searchEmoji('')).toEqual([]);
    expect(searchEmoji('zzqx')).toEqual([]);
  });
});
